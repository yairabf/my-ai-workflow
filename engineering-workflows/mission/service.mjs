import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { changeMission, findMission, identity } from './controller.mjs'
import { InputError, openStore } from './store.mjs'
import { startMission, registeredTracker, startRecords } from './start-issue.mjs'
import { completion } from './lifecycle.mjs'
import { mergeSummary, approveMerge } from './merge-decision.mjs'
import { currentRegression } from './regression.mjs'
import { effectiveApproval } from './approval-settings.mjs'
import { callTool, tools } from './tools.mjs'

const pack = fileURLToPath(new URL('../../', import.meta.url))
const builder = fileURLToPath(new URL('../builder-plan.mjs', import.meta.url))
const automatic = new Set(['preparation','investigation','planning','implementation','repair','review','delivery','delivery-head-changed','regression'])
const invalid = message => new InputError(message, 'invalid_input')
const sha = /^[0-9a-f]{40}$/

export function configuration(path) {
  const config = JSON.parse(readFileSync(path, 'utf8'))
  config.repository = identity(config.repository, 1).repository
  if (!Number.isSafeInteger(config.projectId) || config.projectId < 1 ||
      typeof config.state !== 'string' || resolve(config.state) !== config.state ||
      basename(config.state) !== 'mission-state' || !/^ew-[a-z0-9-]+$/.test(basename(dirname(config.state))) ||
      ![config.runner, config.writer, config.reader].every(name => typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name)) ||
      !sha.test(config.packRevision)) throw invalid('Invalid server project registration.')
  return config
}

const approval = {
  name:'approve_plan', description:'Approve the exact pending plan for this registered project.',
  inputSchema:{type:'object', additionalProperties:false, required:['repository','issue','plan','expectedRevision'],
    properties:{...tools[0].inputSchema.properties, plan:{type:'string'}}},
}
delete approval.inputSchema.properties.markdown
const retry = {
  name: 'retry_mission', description: 'Authorize a fresh attempt after diagnosing an exhausted worker failure.',
  inputSchema: {type: 'object', additionalProperties: false, required: ['repository','issue','expectedRevision','failureId'],
    properties: {...tools[1].inputSchema.properties, expectedRevision:{type:'integer'}, failureId:{type:'string'}}},
}
const submission = {
  ...tools[0],
  inputSchema: {...tools[0].inputSchema, required:['repository','markdown','requestId'], properties: {...tools[0].inputSchema.properties,
    requestId: {type:'string'}, conversationId: {type:'string'}}},
}
const mergeApproval = {
  name:'approve_merge', description:'Authorize the current verified PR head using its decision evidence ID.',
  inputSchema:{type:'object', additionalProperties:false, required:['repository','issue','expectedRevision','head','evidenceId'],
    properties:{...tools[1].inputSchema.properties, expectedRevision:{type:'integer'}, head:{type:'string'}, evidenceId:{type:'string'}}},
}
const continuation = {
  name:'continue_repair', description:'Authorize continuation of a deliberately paused repair after resolving its blocker.',
  inputSchema:{type:'object', additionalProperties:false, required:['repository','issue','expectedRevision','head','blockerFile','resolution'],
    properties:{...tools[1].inputSchema.properties, expectedRevision:{type:'integer'}, head:{type:'string'}, blockerFile:{type:'string'}, resolution:{type:'string'}}},
}
export const serviceTools = [submission, tools[1], approval, retry, mergeApproval, continuation]

function repairBlocker(mission) {
  const note = mission.notes.at(-1)
  return mission.stage === 'repair-paused' && note?.kind === 'repair-blocked' ? note : null
}

function current(config) {
  const store = openStore(config.state, pack, true)
  const revision = store.revisions()[0]
  if (!revision) return {store}
  const saved = store.read(revision)
  if (saved.mission.repository !== config.repository || saved.mission.projectId !== config.projectId)
    throw invalid('The active mission belongs to another registration.')
  return {store, ...saved}
}

export function jobId(mission) {
  return [mission.projectId,mission.number,mission.startedRevision].join('-')
}

function checkpoint(config, mission) {
  const path = join(config.state,'job-'+jobId(mission)+'.json')
  return {path, data:existsSync(path) ? JSON.parse(readFileSync(path,'utf8')) : {}}
}

function save(path, data) {
  const temp = path+'.'+randomUUID()
  writeFileSync(temp, JSON.stringify(data), {flag:'wx', mode:0o600})
  renameSync(temp,path)
}

function conversations(store, mission) {
  const started = store.read(mission.startedRevision)
  const ids = new Set()
  for (const record of startRecords(store)) {
    if (record.previous + 1 === started.revision && record.submission === started.request && record.conversationId)
      ids.add(record.conversationId)
  }
  return [...ids].sort()
}

function runnable(store, mission) {
  if (automatic.has(mission.stage)) return true
  if (mission.stage === 'approval') return effectiveApproval(store, mission, 'plan').allowed
  if (mission.stage === 'delivered' && !completion(store, mission))
    return true
  return false
}

export function serviceCall(config, tool, args, tracker = registeredTracker(config)) {
  if (!args || typeof args !== 'object' || Array.isArray(args) ||
      Object.keys(args).some(k=>!Object.hasOwn(tool.inputSchema.properties,k)) ||
      tool.inputSchema.required?.some(k=>!Object.hasOwn(args,k))) throw invalid('Expected the advertised arguments.')
  if (args.repository !== undefined && args.repository !== config.repository) throw invalid('Outside the registered repository.')
  const {store,mission} = current(config)
  if (tool.name === 'mission_status') {
    const status = callTool(config.state,tool,args,config.repository)
    const record = findMission(store,identity(status.repository,status.issue))
    const found = record.saved
    const candidate = found.mission.candidates.at(-1)
    const regression = candidate?.regression?.at(-1)
    const delivery = found.mission.delivery.at(-1)
    const review = candidate?.reviews.at(-1)
    const currentDelivery = Boolean(candidate && delivery?.head === candidate.sha && !delivery.changed)
    status.regression = regression ?? null
    status.conversationIds = conversations(store,found.mission)
    status.pendingDecision = record.current && status.stage === 'approval' ? {
      kind:'plan', revision:found.revision, plan:status.planFile, markdown:status.pendingPlan,
    } : null
    status.ci = currentDelivery ? delivery.ci : null
    status.verification = {
      head: candidate?.sha ?? null, review: review?.verdict ?? null,
      ci: status.ci, deliveryCurrent: currentDelivery,
      regressionCurrent: currentRegression(found.mission),
    }
    if (record.current) {
      const summary = mergeSummary(found.mission, found.revision)
      if (summary) {
        status.pendingDecision = summary
        status.nextAction = 'Revalidate live merge readiness for ' + summary.pr + ' at ' + summary.head + '.'
      }
    }
    const blocked = record.current && repairBlocker(found.mission)
    if (blocked) status.pendingDecision = {kind:'continue_repair', revision:found.revision,
      head:candidate.sha, blockerFile:blocked.file, diagnosis:blocked.diagnosis}
    status.completion = completion(store,found.mission)
    if (status.completion) {
      status.pendingDecision = null
      status.nextAction = 'Confirmed merge: ' + status.completion.mergeCommit
    }
    const job = checkpoint(config,found.mission).data
    const paused = !status.completion && job.revision === found.revision && job.failures >= 3
    const pending = !record.current ? null : paused ? job.error : automatic.has(status.stage) ? null : status.nextAction
    return {...status,jobId:jobId(found.mission),activeRole:record.current && runnable(store,found.mission) && !paused ? status.stage : null,
      pendingNotification:pending, blocker:paused ? job.error : !record.current || status.completion ? null :
        ['investigation-waiting','planning-waiting','review-blocked','repair-paused','regression-blocked'].includes(status.stage) ? status.nextAction : null, worker:job}
  }
  const previous = args.expectedRevision === undefined ? 0 : args.expectedRevision
  if (tool.name === 'submit_mission') {
    const result = startMission(config, store, args, previous, tracker)
    return {...result,jobId:jobId(store.read(result.revision).mission)}
  }
  const key = identity(config.repository,args.issue,config.projectId)
  if (tool.name === 'approve_merge') {
    if (!mission || mission.number !== key.number || completion(store, mission)) throw invalid('Specify the active unmerged ticket.')
    approveMerge(store, mission, store.revisions()[0], args)
    return {revision:previous,jobId:jobId(mission)}
  }
  if (tool.name === 'continue_repair') {
    const blocked = mission && repairBlocker(mission)
    if (!blocked || mission.number !== key.number || store.revisions()[0] !== previous ||
        mission.candidates.at(-1).sha !== args.head || blocked.file !== args.blockerFile ||
        typeof args.resolution !== 'string' || !args.resolution.trim()) throw invalid('Refresh the paused repair decision and supply its resolution.')
    const document = `https://github.com/${mission.repository}/issues/${mission.number}\n\n**Retained commit:** ${args.head}\n**Blocker:** ${blocked.file}\n\n## Resolution\n\n${args.resolution}`
    const result = changeMission(store,'record',['continue',document],previous,true)
    return {...result,jobId:jobId(mission)}
  }
  if (tool.name === 'retry_mission') {
    if (!mission || key.number !== mission.number || store.revisions()[0] !== previous) throw invalid('Refresh the active mission revision.')
    const {path,data} = checkpoint(config,mission)
    if (data.failureId !== args.failureId || data.revision !== previous || data.failures < 3) throw invalid('Refresh the exhausted failure identifier.')
    // The worker consumes each grant once. A replay cannot reset a subsequent failure.
    try { writeFileSync(path + '.retry-' + data.failureId, '', {flag:'wx', mode:0o600}) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
    return {revision:previous,jobId:jobId(mission)}
  }
  if (!mission || mission.number !== key.number || !/^plan-[0-9a-f]{64}\.md$/.test(args.plan))
    throw invalid('Specify the pending plan for the current ticket.')
  const result = changeMission(store,'approve',[args.plan],previous,true)
  return {...result,jobId:jobId(mission)}
}

// Invoked only inside the project's server-owned runner under an OS flock.
// The controller can restart independently while an active invocation keeps the lock.
export function tick(config, execute=execFileSync) {
  const {store,mission,revision}=current(config)
  if (!mission || !runnable(store,mission)) return
  const {path,data}=checkpoint(config,mission)
  const granted = data.failureId && existsSync(path + '.retry-' + data.failureId)
  if (data.revision === revision && !granted && (data.nextAttempt > Date.now() || data.failures >= 3)) return
  const failures=data.revision===revision && !granted ? data.failures ?? 0 : 0
  const run={revision,failures,stage:mission.stage,approvedPlan:mission.plans.at(-1)?.approved ?? null}
  save(path,run)
  try {
    execute(process.execPath,[builder,'run',config.repository,String(mission.number)],{
      encoding:'utf8',maxBuffer:8*1024*1024,stdio:['ignore','ignore','pipe'],env:{...process.env,EW_BUILDER_WRITER:config.writer,EW_BUILDER_READER:config.reader,
        EW_BUILDER_NAMESPACE:basename(dirname(config.state)),EW_SERVICE_STATE:config.state,EW_PACK_REVISION:config.packRevision},
    })
    const latest = current(config)
    save(path,{revision:latest.revision,stage:latest.mission.stage,failures:0,
      approvedPlan:latest.mission.plans.at(-1)?.approved ?? null,nextAttempt:Date.now()+10000})
  } catch(error) {
    const latest=current(config)
    const failure=join(config.state,'failure-'+latest.revision+'.md')
    save(path,{revision:latest.revision,stage:latest.mission.stage,failures:(latest.revision===revision?failures:0)+1,
      failureId:randomUUID(),error:existsSync(failure)?readFileSync(failure,'utf8'):String(error.stderr || error.message).trim().slice(-2500),nextAttempt:Date.now()+10000})
  }
}

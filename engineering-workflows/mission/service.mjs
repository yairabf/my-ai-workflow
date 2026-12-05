import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { changeMission, findMission, identity } from './controller.mjs'
import { digest, InputError, normalizeMarkdown, openStore, publish } from './store.mjs'
import { createTaskIssue, registeredTracker } from './start-issue.mjs'
import { mergeSummary, manualMergeAllowed, approveMerge } from './merge-decision.mjs'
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
  inputSchema: {...tools[0].inputSchema, required:['repository','markdown'], properties: {...tools[0].inputSchema.properties,
    requestId: {type:'string'}, conversationId: {type:'string'}}},
}
const mergeApproval = {
  name:'approve_merge', description:'Authorize the current verified PR head using its decision evidence ID.',
  inputSchema:{type:'object', additionalProperties:false, required:['repository','issue','expectedRevision','head','evidenceId'],
    properties:{...tools[1].inputSchema.properties, expectedRevision:{type:'integer'}, head:{type:'string'}, evidenceId:{type:'string'}}},
}
export const serviceTools = [submission, tools[1], approval, retry, mergeApproval]

function reserveRequest(config,store,args) {
  const text = normalizeMarkdown(args.markdown)
  const valid = value => typeof value === 'string' && value.trim() && value.length <= 512
  if (!valid(args.requestId) || (args.conversationId !== undefined && !valid(args.conversationId)))
    throw invalid('Invalid request or conversation identifier.')
  if (args.issue !== undefined) identity(config.repository,args.issue,config.projectId)
  const id = digest(JSON.stringify([config.projectId,args.requestId]))
  const name = 'request-'+id+'.json'
  const fingerprint = digest(JSON.stringify([args.issue ?? null,text,args.conversationId ?? null]))
  if (args.issue === undefined && existsSync(join(store.root,'start-'+id+'.json')) && !existsSync(join(store.root,'create-'+id+'.json')))
    throw invalid('Conflicting reuse of start request identifier.')
  if (args.issue !== undefined && existsSync(join(store.root,'create-'+id+'.json')))
    throw invalid('Conflicting reuse of start request identifier.')
  publish(store.root,name,JSON.stringify(fingerprint))
  if (JSON.parse(readFileSync(join(store.root,name),'utf8')) !== fingerprint)
    throw invalid('Conflicting reuse of start request identifier.')
}

function submitRequest(config, store, key, args, previous) {
  const text = normalizeMarkdown(args.markdown)
  if (args.requestId === undefined) {
    if (args.conversationId !== undefined) throw invalid('Conversation association requires a request identifier.')
    return changeMission(store,'submit',[key,text],previous,true)
  }
  if (!Number.isSafeInteger(previous) || previous < 0 || previous >= Number.MAX_SAFE_INTEGER) throw invalid('Invalid expected revision.')
  for (const value of [args.requestId, ...(args.conversationId === undefined ? [] : [args.conversationId])]) {
    if (typeof value !== 'string' || !value.trim() || value.length > 512) throw invalid('Invalid request or conversation identifier.')
  }
  const name = 'start-'+digest(JSON.stringify([config.projectId,args.requestId]))+'.json'
  const path = join(store.root,name)
  const fingerprint = digest(JSON.stringify([key,text,args.conversationId ?? null]))
  const requested = {fingerprint,previous,submission:digest(JSON.stringify(['submit',key,text])),conversationId:args.conversationId ?? null}
  publish(store.root,name,JSON.stringify(requested))
  const saved = JSON.parse(readFileSync(path,'utf8'))
  if (saved.fingerprint !== fingerprint) throw invalid('Conflicting reuse of start request identifier.')
  return changeMission(store,'submit',[key,text],saved.previous,true)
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
  for (const name of readdirSync(store.root)) {
    if (!/^start-[0-9a-f]{64}\.json$/.test(name)) continue
    const record = JSON.parse(readFileSync(join(store.root,name),'utf8'))
    if (record.previous + 1 === started.revision && record.submission === started.request && record.conversationId)
      ids.add(record.conversationId)
  }
  return [...ids].sort()
}

function completion(store, mission) {
  const delivery = mission.delivery.at(-1), candidate = mission.candidates.at(-1)
  if (mission.stage !== 'delivered' || !delivery || delivery.changed || delivery.head !== candidate?.sha) return null
  const path = join(store.root, mission.file + '-complete-' + delivery.file + '.json')
  if (!existsSync(path)) return null
  const receipt = JSON.parse(readFileSync(path, 'utf8'))
  if (receipt.role !== 'complete' || receipt.startedRevision !== mission.startedRevision ||
      receipt.head !== candidate.sha || !/^[0-9a-f]{40,64}$/.test(receipt.mergeCommit ?? '')) return null
  return {pr:delivery.pr, head:receipt.head, mergeCommit:receipt.mergeCommit,
    authority:receipt.mergeAuthority, file:receipt.file, markdown:readFileSync(store.artifact(receipt.file),'utf8')}
}

function runnable(store, mission, revision) {
  if (automatic.has(mission.stage)) return true
  if (mission.stage === 'approval') return effectiveApproval(store, mission, 'plan').allowed
  if (mission.stage === 'delivered' && !completion(store, mission))
    return manualMergeAllowed(store, mission, revision) || (mission.failedRepairs < 2 && effectiveApproval(store, mission, 'merge').allowed)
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
    status.completion = completion(store,found.mission)
    if (status.completion) {
      status.pendingDecision = null
      status.nextAction = 'Confirmed merge: ' + status.completion.mergeCommit
    }
    const job = checkpoint(config,found.mission).data
    const paused = !status.completion && job.revision === found.revision && job.failures >= 3
    const pending = !record.current ? null : paused ? job.error : automatic.has(status.stage) ? null : status.nextAction
    return {...status,jobId:jobId(found.mission),activeRole:record.current && runnable(store,found.mission,found.revision) && !paused ? status.stage : null,
      pendingNotification:pending, blocker:paused ? job.error : !record.current || status.completion ? null :
        ['investigation-waiting','planning-waiting','review-blocked','repair-paused','regression-blocked'].includes(status.stage) ? status.nextAction : null, worker:job}
  }
  const previous = args.expectedRevision === undefined ? 0 : args.expectedRevision
  if (tool.name === 'submit_mission') {
    if (!Number.isSafeInteger(previous) || previous < 0 || previous >= Number.MAX_SAFE_INTEGER)
      throw invalid('Invalid expected revision.')
    if (args.requestId !== undefined) reserveRequest(config,store,args)
    const created = args.issue === undefined ? createTaskIssue(config,store,args,previous,tracker) : null
    const issue = created?.issue ?? args.issue
    const key = identity(config.repository,issue,config.projectId)
    const result = submitRequest(config,store,key,args,created?.previous ?? previous)
    return {...result,jobId:jobId(store.read(result.revision).mission)}
  }
  const key = identity(config.repository,args.issue,config.projectId)
  if (tool.name === 'approve_merge') {
    if (!mission || mission.number !== key.number || completion(store, mission)) throw invalid('Specify the active unmerged ticket.')
    approveMerge(store, mission, store.revisions()[0], args)
    return {revision:previous,jobId:jobId(mission)}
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
  if (!mission || !runnable(store,mission,revision)) return
  const {path,data}=checkpoint(config,mission)
  const granted = data.failureId && existsSync(path + '.retry-' + data.failureId)
  if (data.revision === revision && !granted && (data.nextAttempt > Date.now() || data.failures >= 3)) return
  const failures=data.revision===revision && !granted ? data.failures ?? 0 : 0
  const run={revision,failures,stage:mission.stage,approvedPlan:mission.plans.at(-1)?.approved ?? null}
  save(path,run)
  try {
    execute(process.execPath,[builder,manualMergeAllowed(store,mission,revision) ? 'complete' : 'run',config.repository,String(mission.number)],{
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

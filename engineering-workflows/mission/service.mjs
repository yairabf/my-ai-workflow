import {activeClaim,claimTurn,ownsTurn,releaseTurn,startTurn,updateEligibility} from './execution-queue.mjs'
import {mergeState} from './private-completion.mjs'
import {isDirectPi,isPlanningStage,privateDeliveryStage,privatePi,supportsDispatchStage} from './pi-runtime.mjs'
import {privateStage} from './private-stage.mjs'
import {initializationGaps} from './initialization-runtime.mjs'
import {initializeProject,initializationTool} from './project-initialization.mjs'
import {planStage,planningRegistration} from './pi-planning.mjs'
import {registerProject} from './project-registration.mjs'
import {inspectProject} from './project-inspection.mjs'
import {runPlanningFixture} from './fixtures/direct-docker-planning.mjs'
import { issueUrl } from '../builder-project.mjs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, renameSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { activeMissions, changeMission, findMission, identity, planDecision, scopedStore } from './controller.mjs'
import { InputError, openStore } from './store.mjs'
import { startMission, registeredTracker, registeredGh, startRecords, admissions, intakePending, reserveMission } from './start-issue.mjs'
import { completion } from './lifecycle.mjs'
import { mergeSummary, savedMergeApproval, approveMerge, deliveryConfiguration } from './merge-decision.mjs'
import { effectiveApproval } from './approval-settings.mjs'
import { currentRegression } from './regression.mjs'
import { field, needsReviewEvidence, needsRepairDiagnosis, repairPause } from './transitions.mjs'
import { statusFor, tools } from './tools.mjs'

const pack = fileURLToPath(new URL('../../', import.meta.url))
const builder = fileURLToPath(new URL('../builder-plan.mjs', import.meta.url))
const automatic = new Set(['preparation','investigation','planning','implementation','repair','review','delivery','delivery-head-changed','regression'])
const stale = message => new InputError(message,'stale_revision')
const invalid = message => new InputError(message, 'invalid_input')
const sha = /^[0-9a-f]{40}$/

const direct = config => config.adapter === 'direct-docker-planning-fixture'

export function configuration(path) {
  const config = JSON.parse(readFileSync(path, 'utf8'))
  if (!Object.hasOwn(config,'maxConcurrentExecutions')) config.maxConcurrentExecutions = 2
  if (!Number.isSafeInteger(config.maxConcurrentExecutions) || config.maxConcurrentExecutions < 1)
    throw invalid('maxConcurrentExecutions must be a positive safe integer.')
  if (Object.hasOwn(config,'clientPermissions') && (!Array.isArray(config.clientPermissions) ||
      config.clientPermissions.some(value=>!['read','submit','decide'].includes(value))))
    throw invalid('Invalid registered client permissions.')
  config.repository = identity(config.repository, 1).repository
  if (!Number.isSafeInteger(config.projectId) || config.projectId < 1 ||
      typeof config.state !== 'string' || resolve(config.state) !== config.state ||
      basename(config.state) !== 'mission-state' || !/^ew-[a-z0-9-]+$/.test(basename(dirname(config.state))) ||
      (config.adapter !== undefined && !direct(config) && !isDirectPi(config)) ||
      (isDirectPi(config) ? !planningRegistration(config) : direct(config) ? typeof config.image !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(config.image) : ![config.runner, config.writer, config.reader].every(name => typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name))) ||
      typeof config.packRevision !== 'string' || !sha.test(config.packRevision)) throw invalid('Invalid server project registration.')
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
  name:'continue_repair', description:'Authorize one further paused repair after reviewing its outstanding evidence.',
  inputSchema:{type:'object', additionalProperties:false, required:['repository','issue','expectedRevision','head','blockerFile','resolution'],
    properties:{...tools[1].inputSchema.properties, expectedRevision:{type:'integer'}, head:{type:'string'}, blockerFile:{type:'string'}, resolution:{type:'string'}}},
}
const advisoryResolution = {
  name:'resolve_advisory', description:'Record an owner disposition for the current blocking advisory evidence, or refresh it.',
  inputSchema:{type:'object', additionalProperties:false, required:['repository','issue','expectedRevision','head','pr','fingerprint','resolution'],
    properties:{...tools[1].inputSchema.properties, expectedRevision:{type:'integer'}, head:{type:'string'}, pr:{type:'string'}, fingerprint:{type:'string'}, resolution:{type:'string'}, refresh:{type:'boolean'}}},
}
export const serviceTools = [submission, tools[1], approval, retry, mergeApproval, continuation, advisoryResolution]

const inspectTool = {name:'inspect_project', description:'Inspect the registered checkout and preparation settings.',
  inputSchema:{type:'object', additionalProperties:false, properties:{}}}
const registerTool = {name:'register_project', description:'Verify and register a checkout under the configured project root.',
  inputSchema:{type:'object', additionalProperties:false, properties:{checkout:{type:'string'}}}}

export function projectServiceTools(config, operator) {
  if (!config.projectRoot) return serviceTools
  return [...serviceTools, inspectTool, ...(operator ? [registerTool, initializationTool] : [])]
}

function advisoryDecision(mission, revision) {
  const delivery = mission.delivery.at(-1)
  const pending = delivery?.outcome === undefined ? delivery?.advisoryDecision === true : delivery.outcome === 'decision'
  if (mission.stage !== 'delivery' || !pending || delivery.changed ||
      delivery.head !== mission.candidates.at(-1)?.sha || delivery.advisory !== 'Pending') return null
  return {kind:'resolve_advisory', revision, head:delivery.head, pr:delivery.pr,
    fingerprint:delivery.advisoryEvidence, authority:'owner'}
}

function builderEnvironment(config) {
  return {...process.env,EW_BUILDER_WRITER:config.writer,EW_BUILDER_READER:config.reader,
    EW_BUILDER_NAMESPACE:basename(dirname(config.state)),EW_SERVICE_STATE:config.state,EW_PACK_REVISION:config.packRevision}
}

function resolveAdvisory(config, mission, revision, args, execute) {
  if (typeof args.resolution !== 'string' || (!args.refresh && !args.resolution.trim())) throw invalid('Supply a resolution.')
  const decision = advisoryDecision(mission, revision)
  if (!decision || revision !== args.expectedRevision || decision.head !== args.head ||
      decision.pr !== args.pr || decision.fingerprint !== args.fingerprint) throw stale('Refresh the blocking advisory decision and supply its supporting evidence.')
  if (deliveryPrerequisite(mission)) throw invalid(deliveryPrerequisite(mission))
  const invoke = (...operands) => execute(process.execPath,[builder,...operands, String(revision)],{
    encoding:'utf8',env:builderEnvironment(config),stdio:['ignore','pipe','pipe']})
  const target = [config.repository,String(mission.number)]
  if (args.refresh) return invoke('refresh-delivery',...target)
  const dir = mkdtempSync(join(tmpdir(),'ew-advisory-'))
  try {
    const path = join(dir,'disposition.md')
    const document = `${issueUrl(mission)}\n\n**PR:** ${decision.pr}\n**Head:** ${decision.head}\n**Advisory review:** Resolved\n**Advisory evidence:** ${decision.fingerprint}\n\n## Evidence\n\n${args.resolution}`
    writeFileSync(path,document,{mode:0o600})
    invoke('delivery',...target,path)
  } finally { rmSync(dir,{recursive:true,force:true}) }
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

const checkpointReadErrors = new Set(['EACCES','EPERM','EIO','EISDIR','ENOTDIR'])
const nonnegativeInteger = value => Number.isSafeInteger(value) && value >= 0
const checkpointOwner = value => typeof value==='string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)
const checkpointTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value))

function validCheckpointFields(data) {
  if (!nonnegativeInteger(data.revision) || !data.revision) return false
  const optional = (field,valid) => !Object.hasOwn(data,field) || valid(data[field])
  return optional('owner',checkpointOwner) &&
    optional('finishedOwner',value=>checkpointOwner(value) && data.finishedAt && !data.owner &&
      nonnegativeInteger(data.finishedRevision) && data.finishedRevision>0 && data.finishedRevision<=data.revision) &&
    (!Object.hasOwn(data,'finishedRevision') || Boolean(data.finishedOwner)) &&
    optional('failureId',value=>typeof value==='string' && /^[a-zA-Z0-9_-]+$/.test(value)) &&
    optional('failures',nonnegativeInteger) && optional('nextAttempt',nonnegativeInteger) &&
    ['startedAt','finishedAt'].every(field=>optional(field,checkpointTime)) &&
    ['roleBlocked','deliveryRefreshBlocked','verificationFailed'].every(field=>optional(field,value=>typeof value==='boolean')) &&
    optional('preparationBlocker',value=>typeof value==='string') &&
    (!data.owner || (data.startedAt && !data.finishedAt && !data.failureId && !data.roleBlocked)) &&
    (!(data.roleBlocked || data.failures>=3) || Boolean(data.failureId))
}

function finishedClaim(data,claim) {
  return data.finishedOwner===claim.owner && data.finishedRevision===claim.revision
}

export function readWorkerCheckpoint(config,store,key,claim=privatePi(config) ? activeClaim(store,key) : null) {
  const path = join(config.state,'job-'+key+'.json')
  const invalid = {path,data:{},problem:'The worker checkpoint for job '+key+' is unreadable. Restore its valid saved state and confirm ownership before resuming.'}
  const unresolved = {path,data:{},problem:'The worker checkpoint for job '+key+' does not establish the current claim. Restore matching ownership evidence before resuming.'}
  const scoped = privatePi(config)
  let data
  try {
    if (scoped && !lstatSync(path).isFile()) return invalid
    data = JSON.parse(readFileSync(path,'utf8'))
  } catch (error) {
    if (error.code==='ENOENT') return claim && claim.started!==false ? unresolved : {path,data:{}}
    if (scoped && (error instanceof SyntaxError || checkpointReadErrors.has(error.code))) return invalid
    throw error
  }
  if (!data || typeof data!=='object' || Array.isArray(data)) return invalid
  if (scoped) {
    if (!validCheckpointFields(data)) return invalid
    if (data.owner ? !claim || claim.started===false || data.owner!==claim.owner || data.revision!==claim.revision :
        claim && claim.started!==false && !finishedClaim(data,claim)) return unresolved
    try {
      const {mission} = store.readMetadata(data.revision)
      if (jobId(mission)!==key || mission.repository!==config.repository) return invalid
    } catch (error) {
      if (error instanceof InputError || error.code==='ENOENT' || checkpointReadErrors.has(error.code)) return invalid
      throw error
    }
  }
  return {path,data}
}

function checkpoint(config,store,mission) {
  return readWorkerCheckpoint(config,store,jobId(mission))
}

function queueMutation(config,store,action) {
  return privatePi(config) ? updateEligibility(store,()=>eligibleTurns(config,store),action) : action()
}

export function reserveServiceMission(config,store,args,revision) {
  return queueMutation(config,store,()=>reserveMission(config,store,args,revision))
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

function registeredPlanDecision(config, store, mission) {
  return planDecision(store, mission, true, (...args) => registeredGh(config, ...args))
}

function deliveryPrerequisite(mission) {
  return ['delivery','delivered','regression'].includes(mission.stage) ? deliveryConfiguration(mission, true).blocker : null
}

function runnable(config, store, mission, decision) {
  if (!supportsDispatchStage(config,mission.stage) || deliveryPrerequisite(mission) || advisoryDecision(mission)) return false
  if (automatic.has(mission.stage) || needsReviewEvidence(mission) || needsRepairDiagnosis(mission)) return true
  if (mission.stage === 'approval') return decision?.allowed === true
  if (mission.stage === 'delivered' && !completion(store, mission))
    return true
  return false
}

export function checkMissionPreparation(config,missionBase = 'upstream') {
  const report = inspectProject(config,{confirmation:false,missionBase})
  if (!report.observedDefaultBranch) throw invalid('Restore the registered checkout identity before preparing a mission.')
  const gaps = initializationGaps(config,report,isDirectPi(config))
  if (gaps.length) throw new InputError(gaps.map(({input,action}) => input+': '+action).join('\n'),'preparation_required')
}

function requiresPreparation(store,config,mission) {
  const start = store.readMetadata(mission.startedRevision)
  return admissions(store,config).some(entry => entry.request.requiresPreparation &&
    (privatePi(config) ? startRecords(store,entry.id).some(attempt =>
      attempt.previous+1 === start.revision && attempt.submission === start.request) :
      entry.previous+1 === start.revision))
}

export function serviceCall(config, tool, args, tracker = registeredTracker(config), execute = execFileSync, selectedRecord) {
  if (!args || typeof args !== 'object' || Array.isArray(args) ||
      Object.keys(args).some(k=>!Object.hasOwn(tool.inputSchema.properties,k)) ||
      tool.inputSchema.required?.some(k=>!Object.hasOwn(args,k))) throw invalid('Expected the advertised arguments.')
  if (args.repository !== undefined && args.repository !== config.repository) throw invalid('Outside the registered repository.')
  if (tool === initializationTool) return initializeProject(config,args)
  if (tool === registerTool || tool === inspectTool) {
    try { return tool === registerTool ? registerProject(config, args.checkout) : inspectProject(config) }
    catch (error) {
      if (error instanceof InputError) throw error
      if (error.code || error.status != null) throw invalid('Cannot access the configured checkout, Git or registry. Verify paths, permissions and tool availability.')
      throw invalid(error.message)
    }
  }
  if (isDirectPi(config) && !(privatePi(config) && ['approve_plan','continue_repair','approve_merge'].includes(tool.name) ||
      tool.name === 'mission_status' || tool.name === 'retry_mission' ||
      tool.name === 'submit_mission' && args.issue !== undefined)) throw invalid('Planning supports existing issues, status and retry only.')
  if (direct(config) && !(tool.name === 'mission_status' || tool.name === 'submit_mission' && args.issue !== undefined)) throw invalid('Fixture supports existing issues and status only.')
  let {store,mission} = (selectedRecord && tool.name==='mission_status') || privatePi(config)
    ? {store:openStore(config.state,pack,true)} : current(config)
  if (privatePi(config) && tool.name !== 'submit_mission' && args.issue !== undefined) {
    const found = selectedRecord ?? findMission(store,identity(config.repository,args.issue))
    mission = found.saved.mission
    const revision = found.saved.revision
    if (mission.projectId !== config.projectId || mission.repository !== config.repository)
      throw invalid('Outside the registered repository.')
    store = scopedStore(store,mission)
    if (tool.name !== 'mission_status' &&
        (store.revisions()[0] !== revision || !activeMissions(openStore(config.state,pack,false),config)
          .some(saved => saved.mission.startedRevision === mission.startedRevision))) throw stale('Refresh the selected mission.')
  }
  const mutation = privatePi(config) ? {mission} : undefined
  const writeStore = mutation && mission ? openStore(config.state,pack,false) : store
  if (tool.name === 'mission_status') {
    const record = selectedRecord ?? findMission(store,Object.keys(args).length ? identity(args.repository,args.issue) : null)
    const status = statusFor(store,record.saved,record.current,config.repository)
    const found = record.saved
    const candidate = found.mission.candidates.at(-1)
    const regression = candidate?.regression?.at(-1)
    const delivery = found.mission.delivery.at(-1)
    const review = candidate?.reviews.at(-1)
    const {data:diagnostic,problem:checkpointProblem} = checkpoint(config,store,found.mission)
    const privateRefresh = privatePi(config) && privateDeliveryStage(found.mission.stage)
    const refreshBlocked = privateRefresh && (checkpointProblem || diagnostic.revision === found.revision &&
      (diagnostic.roleBlocked || diagnostic.preparationBlocker || diagnostic.deliveryRefreshBlocked))
    const currentDelivery = Boolean(candidate && delivery?.head === candidate.sha && !delivery.changed &&
      !refreshBlocked && !(privateRefresh && deliveryPrerequisite(found.mission)))
    status.regression = regression ?? null
    status.conversationIds = conversations(store,found.mission)
    const plan = record.current && status.stage === 'approval' ? registeredPlanDecision(config,store,found.mission) : null
    status.pendingDecision = plan && !plan.allowed && !plan.operational ? {
      kind:'plan', revision:found.revision, plan:status.planFile, markdown:status.pendingPlan, reason:plan.reason,
    } : null
    if (plan && !plan.allowed) status.nextAction = plan.reason + ' ' + status.nextAction
    status.ci = currentDelivery ? delivery.ci : null
    if (delivery?.receipt) {
      status.deliveryReceipt = delivery.receipt
      status.deliveryVerdict = currentDelivery && delivery.outcome === 'ready' ? 'Pass' : 'Blocked'
      if (currentDelivery && delivery.blocker) status.nextAction = delivery.blocker
    }
    status.verification = {
      head: candidate?.sha ?? null, review: review?.verdict ?? null,
      ci: status.ci, deliveryCurrent: currentDelivery,
      regressionCurrent: currentRegression(found.mission),
    }
    const merged = privatePi(config) && mergeState(store,found.mission)
    const handedOff = privatePi(config) && status.stage === 'regression'
    const prerequisite = record.current &&
      !completion(store,found.mission) && deliveryPrerequisite(found.mission)
    if (!merged && !refreshBlocked && !handedOff && record.current && !prerequisite && !completion(store,found.mission)) {
      const summary = mergeSummary(found.mission, found.revision, true)
      if (summary) {
        status.mergeApproval = savedMergeApproval(store,found.mission,summary)
        if (privateRefresh && !status.mergeApproval && found.mission.failedRepairs < 2 &&
            effectiveApproval(store,found.mission,'merge').allowed) {
          status.automaticMerge = true
          status.nextAction = 'Revalidate the project grant and live evidence before merging.'
        } else if (status.mergeApproval) {
          status.nextAction = 'Merge approved. Awaiting builder revalidation for ' + summary.pr + ' at ' + summary.head + '.'
        } else {
          status.pendingDecision = summary
          status.nextAction = 'Revalidate live merge readiness for ' + summary.pr + ' at ' + summary.head + '.'
        }
      }
    }
    const advisory = record.current && !prerequisite && advisoryDecision(found.mission,found.revision)
    if (advisory) {
      status.pendingDecision = advisory
      status.nextAction = 'Resolve or refresh blocking advisory evidence for ' + advisory.pr + ' at ' + advisory.head + '.'
    }
    const resolutionBlocker = record.current && found.mission.stage === 'delivery' && found.mission.delivery.at(-1)?.resolutionBlocker
    if (resolutionBlocker) status.nextAction = resolutionBlocker
    if (prerequisite) status.nextAction = prerequisite
    const blocked = record.current && repairPause(found.mission)
    if (blocked && (privatePi(config) || !found.mission.automaticRepairDiagnosis)) {
      status.pendingDecision = {kind:'continue_repair', revision:found.revision, ...blocked}
      if (privatePi(config)) status.nextAction = blocked.diagnosis +
        ' Human decision required. Review the evidence before using continue_repair to authorize one more repair.'
    }
    status.completion = completion(store,found.mission)
    if (status.completion) {
      status.pendingDecision = null
      status.nextAction = 'Confirmed merge: ' + status.completion.mergeCommit
    }
    if (record.current && status.stage === 'review-blocked') {
      status.nextAction = needsReviewEvidence(found.mission)
        ? 'Collect the missing evidence on the reviewed candidate and resubmit it for independent review.'
        : field(readFileSync(store.artifact(review.file), 'utf8'), 'Verdict')
    }
    if (handedOff && currentDelivery) status.nextAction = 'Run formal regression for '+candidate.sha+'.'
    if (merged) {
      status.pendingDecision = null
      status.nextAction = 'Reconcile the prior merge request without reissuing it.'
      if (merged.merge) {
        status.mergeReceipt = merged.receipt
        status.verification.failure = diagnostic.verificationFailure ?? null
        status.mergeCommit = merged.merge.mergeCommit
        status.verification.postMerge = status.completion ? 'verified' :
          diagnostic.revision === found.revision && diagnostic.verificationFailed ?
            'merged_verification_failed' : 'merged_pending_verification'
        if (!status.completion) {
          status.stage = status.verification.postMerge
          status.nextAction = 'Verify the complete regression recipe on '+status.mergeCommit+'.'
        } else status.nextAction = 'Verified merge '+status.mergeCommit+'.'
      }
    }
    if (status.stage === 'regression-blocked' && regression?.blocker)
      status.nextAction = regression.blocker+'. Inspect '+regression.file+'.'
    const job = {}
    for (const field of ['revision','stage','failures','roleBlocked','failureId','startedAt','finishedAt','nextAttempt','approvedPlan','receipt']) {
      if (Object.hasOwn(diagnostic,field)) job[field]=diagnostic[field]
    }
    const failureMessage='Worker failed. Ask the operator to inspect the stored diagnostics.'
    if (diagnostic.error) job.error=diagnostic.privateAction ?? failureMessage
    if (diagnostic.privateAction && diagnostic.revision === found.revision) status.nextAction = job.error
    if (status.lastFailure!==null) status.lastFailure=failureMessage
    const paused = !status.completion && job.revision === found.revision && (job.roleBlocked || job.failures >= 3)
    const preparationBlocker = diagnostic.revision === found.revision && diagnostic.preparationBlocker
    if (preparationBlocker) status.nextAction = preparationBlocker
    if (checkpointProblem && record.current && !status.completion) status.nextAction = checkpointProblem
    const changedPrivateHead = privatePi(config) && found.mission.stage==='delivery-head-changed'
    const operationalBlocker = changedPrivateHead || preparationBlocker || prerequisite || (currentDelivery && delivery?.blocker) || resolutionBlocker || plan?.operational || advisory ||
      (status.stage === 'review-blocked' && !needsReviewEvidence(found.mission)) ||
      (status.stage === 'repair-paused' && (privatePi(config) || !needsRepairDiagnosis(found.mission))) ||
      ['investigation-waiting','planning-waiting','regression-blocked'].includes(status.stage)
    const blocker = !record.current || status.completion ? null : checkpointProblem ?? (paused ? job.error : operationalBlocker ? status.nextAction : null)
    const pending = !record.current ? null : blocker ??
      ((automatic.has(status.stage) && !advisory || needsReviewEvidence(found.mission) || needsRepairDiagnosis(found.mission) || plan?.allowed || status.mergeApproval || status.automaticMerge || merged && !paused) ? null : status.nextAction)
    return {...status,jobId:jobId(found.mission),activeRole: status.pendingDecision?.kind !== 'merge' && record.current && runnable(config,store,found.mission,plan) && !paused && !preparationBlocker && !checkpointProblem ? status.stage : null,
      pendingNotification:pending, blocker, worker:job}
  }
  const previous = args.expectedRevision === undefined ? 0 : args.expectedRevision
  if (tool.name === 'submit_mission') {
    if (config.projectRoot) checkMissionPreparation(config)
    const result = queueMutation(config,store,()=>startMission(config,store,args,previous,tracker))
    return {...result,jobId:jobId(store.read(result.revision).mission)}
  }
  const key = identity(config.repository,args.issue,config.projectId)
  if (tool.name === 'resolve_advisory') {
    if (!mission || mission.number !== key.number) throw invalid('Specify the active ticket.')
    resolveAdvisory(config,mission,store.revisions()[0],args,execute)
    return {revision:current(config).revision,jobId:jobId(mission)}
  }
  if (tool.name === 'approve_merge') {
    if (!mission || mission.number !== key.number || completion(store, mission)) throw invalid('Specify the active unmerged ticket.')
    const prerequisite = deliveryPrerequisite(mission)
    if (prerequisite) throw invalid(prerequisite)
    if (privatePi(config)) {
      const {data,problem} = checkpoint(config,store,mission)
      if (problem) throw new InputError(problem,'checkpoint_unreadable')
      if (mergeState(store,mission) || !mission.delivery.at(-1)?.receipt || data.revision === previous && (data.roleBlocked || data.deliveryRefreshBlocked))
        throw stale('Refresh live delivery before approving a merge.')
      if (previous !== store.revisions()[0]) throw stale('Refresh the current merge revision.')
    }
    queueMutation(config,writeStore,()=>approveMerge(store,mission,store.revisions()[0],args,true))
    return {revision:previous,jobId:jobId(mission)}
  }
  if (tool.name === 'continue_repair') {
    if (typeof args.resolution !== 'string' || !args.resolution.trim()) throw invalid('Refresh the paused repair decision and supply its resolution.')
    const blocked = mission && repairPause(mission)
    if (!blocked || mission.number !== key.number || store.revisions()[0] !== previous ||
        blocked.head !== args.head || blocked.blockerFile !== args.blockerFile) throw stale('Refresh the paused repair decision and supply its resolution.')
    const document = `${issueUrl(mission)}\n\n**Retained commit:** ${args.head}\n**Blocker:** ${blocked.blockerFile}\n\n## Resolution\n\n${args.resolution}`
    const result = queueMutation(config,writeStore,()=>changeMission(writeStore,'record',['continue',document],previous,true,undefined,mutation))
    return {...result,jobId:jobId(mission)}
  }
  if (tool.name === 'retry_mission') {
    if (!mission || key.number !== mission.number || store.revisions()[0] !== previous) throw invalid('Refresh the active mission revision.')
    return queueMutation(config,writeStore,()=>{
      const {path,data,problem} = checkpoint(config,store,mission)
      if (problem) throw new InputError(problem,'checkpoint_unreadable')
      if (data.failureId !== args.failureId || data.revision !== previous || !data.roleBlocked && data.failures < 3) throw stale('Refresh the exhausted failure identifier.')
      // The worker consumes each grant once. A replay cannot reset a subsequent failure.
      try { writeFileSync(path + '.retry-' + data.failureId, '', {flag:'wx', mode:0o600}) }
      catch (error) { if (error.code !== 'EEXIST') throw error }
      return {revision:previous,jobId:jobId(mission)}
    })
  }
  if (!mission || mission.number !== key.number || !/^plan-[0-9a-f]{64}\.md$/.test(args.plan))
    throw invalid('Specify the pending plan for the current ticket.')
  if (requiresPreparation(store,config,mission))
    checkMissionPreparation(config,field(readFileSync(store.artifact(mission.ready.file),'utf8'),'Starting commit'))
  const result = queueMutation(config,writeStore,()=>changeMission(writeStore,'approve',[args.plan],previous,true,undefined,mutation))
  return {...result,jobId:jobId(mission)}
}

export function eligibleTurns(config,store) {
  const arrivals = admissions(store,config).filter(entry => {
    if (!intakePending(store,entry)) return false
    const path = join(store.root,'intake-'+entry.id+'.error.json')
    return !existsSync(path) || (JSON.parse(readFileSync(path,'utf8')).nextAttempt ?? 0) <= Date.now()
  }).sort((a,b)=>(a.sequence ?? 0)-(b.sequence ?? 0) || a.previous-b.previous)
  const active = activeMissions(store,config).reverse().flatMap(({mission,revision}) => {
    const {path,data,problem} = checkpoint(config,store,mission)
    if (problem) return []
    const retryId = authorizedRetry(path,data,revision)
    if (data.revision===revision && !retryId &&
        (data.nextAttempt>Date.now() || data.roleBlocked || data.failures>=3)) return []
    return runnable(config,store,mission) ?
      [{key:jobId(mission),revision,...(retryId && {retryId})}] : []
  })
  return [...arrivals.map(entry=>({key:'intake-'+entry.id,revision:entry.previous})),...active]
}

function authorizedRetry(path,data,revision) {
  if (data.revision===revision && (data.roleBlocked || data.failures>=3) &&
      data.failureId && existsSync(path+'.retry-'+data.failureId)) return data.failureId
}

export function tick(config, execute=execFileSync, tracker=registeredTracker(config), dispatchPrivate=privateStage) {
  if (privatePi(config)) {
    const store = openStore(config.state,pack,true)
    const claim = claimTurn(store,config.maxConcurrentExecutions ?? 2,()=>eligibleTurns(config,store))
    if (!claim) return
    return Promise.resolve().then(()=>{
      if (claim.key.startsWith('intake-')) {
        const entry = admissions(store,config).find(item=>'intake-'+item.id===claim.key)
        if (entry && intakePending(store,entry)) intake(config,store,entry,tracker)
        return
      }
      const selected = activeMissions(store,config).find(saved=>jobId(saved.mission)===claim.key && saved.revision===claim.revision)
      if (selected) return tickMission(config,{store,...selected},execute,dispatchPrivate,claim)
    }).finally(()=>releaseTurn(store,claim,held=>{
      if (held.key.startsWith('intake-')) return true
      const {data,problem} = readWorkerCheckpoint(config,store,held.key,held)
      return !problem && (held.started===false || finishedClaim(data,held))
    }))
  }
  const initial = current(config)
  const {store,revision} = initial
  const waiting=admissions(store,config).find(entry=>entry.previous===(revision ?? 0) && intakePending(store,entry))
  if (waiting) return intake(config,store,waiting,tracker)
  return tickMission(config,initial,execute,dispatchPrivate)
}

function intake(config,store,waiting,tracker) {
  try {
    if (waiting.request.requiresPreparation) checkMissionPreparation(config)
    if (waiting.request.issue!==undefined) tracker.verifyIssue(waiting.request.issue)
    startMission(config,store,waiting.request,waiting.previous,tracker)
  }
  catch (error) {
    const message=error instanceof InputError ? error.message : 'Builder intake failed. Check the trusted tracker connection.'
    save(join(store.root,'intake-'+waiting.id+'.error.json'),{message,updatedAt:new Date().toISOString(),nextAttempt:Date.now()+10000})
    if (error.code==='issue_rejected') save(join(store.root,'intake-'+waiting.id+'.rejected'),{message})
  }
}

function tickMission(config,{store:sharedStore,mission,revision},execute,dispatchPrivate,claim) {
  const store = claim ? scopedStore(sharedStore,mission) : sharedStore
  const latest = () => claim ? sharedStore.read(store.revisions()[0]) : current(config)
  if (!mission) return
  if (!supportsDispatchStage(config,mission.stage)) return
  const postPlan = !isPlanningStage(mission.stage)
  const {path,data,problem}=checkpoint(config,store,mission)
  if (problem) return
  const granted = claim ? authorizedRetry(path,data,revision) : data.failureId && existsSync(path+'.retry-'+data.failureId)
  if (claim && claim.retryId!==granted) return
  const paused = data.revision === revision && !granted &&
    (data.nextAttempt > Date.now() || data.roleBlocked || data.failures >= 3)
  if (paused && !data.preparationBlocker) return
  const decision = mission.stage === 'approval' ? registeredPlanDecision(config,store,mission) : null
  const preparedAdmission = requiresPreparation(store,config,mission)
  if (preparedAdmission && ['approval','implementation','repair','delivery'].includes(mission.stage)) {
    const currentBlocker = data.revision === revision && data.preparationBlocker
    if (mission.stage === 'approval' && !decision.allowed && !currentBlocker) return
    try { checkMissionPreparation(config,field(readFileSync(store.artifact(mission.ready.file),'utf8'),'Starting commit')) } catch (error) {
      if (!(error instanceof InputError)) throw error
      if (data.preparationBlocker !== error.message || data.revision !== revision)
        save(path,{...data,revision,preparationBlocker:error.message,nextAttempt:Date.now()+10000})
      return
    }
    if (currentBlocker) {
      delete data.preparationBlocker
      save(path,data)
    }
  }
  if (paused || !runnable(config,store,mission,decision)) {
    if (claim && !paused) save(path,{...data,revision,nextAttempt:Date.now()+10000})
    return
  }
  const failures=data.revision===revision && !granted ? data.failures ?? 0 : 0
  const run={revision,failures,startedAt:new Date().toISOString(),stage:mission.stage,approvedPlan:mission.plans.at(-1)?.approved ?? null}
  if (claim) {
    if (!startTurn(sharedStore,claim,held=>!readWorkerCheckpoint(config,sharedStore,held.key,held).problem)) return
    run.owner = claim.owner
    if (privateDeliveryStage(mission.stage) && data.revision === revision &&
        (data.roleBlocked || data.deliveryRefreshBlocked)) run.deliveryRefreshBlocked = true
  }
  save(path,run)
  const ownsCheckpoint = () => !claim || ownsTurn(sharedStore,claim) &&
    checkpoint(config,store,mission).data.owner === run.owner
  const finishedClaimFields = claim ? {finishedOwner:claim.owner,finishedRevision:claim.revision} : {}
  function advanced(resultRevision) {
    // A decision may have advanced this mission since the worker saved its result.
    const observed = claim ? sharedStore.read(resultRevision ?? revision) : latest()
    const delay = privatePi(config) && privateDeliveryStage(observed.mission.stage) && observed.mission.delivery.at(-1)?.receipt
      ? 60000 : 10000
    if (!ownsCheckpoint()) return
    save(path,{...finishedClaimFields,finishedAt:new Date().toISOString(),revision:observed.revision,stage:observed.mission.stage,failures:0,
      approvedPlan:observed.mission.plans.at(-1)?.approved ?? null,nextAttempt:Date.now()+delay})
  }
  function failed(error) {
    const observed=latest()
    const failure=join(config.state,'failure-'+observed.revision+'.md')
    const failureRecord = {...finishedClaimFields,finishedAt:new Date().toISOString(),revision:observed.revision,stage:observed.mission.stage,failures:(observed.revision===revision?failures:0)+1,
      failureId:randomUUID(),error:existsSync(failure)?readFileSync(failure,'utf8'):String(error.stderr || error.message).trim().slice(-2500),nextAttempt:Date.now()+10000}
    if (isDirectPi(config)) {
      if (privatePi(config) && postPlan) {
        if (mergeState(store,mission)?.merge) {
          failureRecord.verificationFailed = true
          failureRecord.verificationFailure = error.verificationFailure
        }
        failureRecord.error = error.privateAction ?? 'Check the private handoff and current mission revision.'
        failureRecord.privateAction = failureRecord.error
      }
      if (error.roleBlocked) failureRecord.roleBlocked = true
      failureRecord.receipt = store.saveArtifact('failure-receipt',JSON.stringify({jobId:jobId(mission),...failureRecord}))
    }
    if (ownsCheckpoint()) save(path,failureRecord)
  }
  if (isDirectPi(config)) {
    const owns = () => !claim || store.revisions()[0] === revision && ownsCheckpoint()
    const operation = postPlan
      ? dispatchPrivate(config,mission,store,revision,run.owner,owns)
      : planStage(config,mission,store)
    return operation.then(payload => {
      if (!owns()) return
      const result = payload && changeMission(sharedStore,'record',payload,revision,true,
        (...args) => registeredGh(config,...args),claim ? {mission} : undefined)
      advanced(result?.revision)
    }).catch(error => {
      if (owns()) failed(error)
    })
  }
  try {
    if (direct(config)) runPlanningFixture(config,store,mission,revision)
    else {
      execute(process.execPath,[builder,'run',config.repository,String(mission.number)],{
        encoding:'utf8',maxBuffer:8*1024*1024,stdio:['ignore','ignore','pipe'],env:builderEnvironment(config),
      })
    }
    advanced()
  } catch (error) { failed(error) }
}

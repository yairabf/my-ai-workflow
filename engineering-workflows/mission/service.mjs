import { diagnosisOnly, requireNative, externalStore, requireNativeIntake } from './external-restriction.mjs'
import {activeClaim,claimTurn,ownsTurn,releaseTurn,startTurn,updateEligibility} from './execution-queue.mjs'
import {interruptedWait,operationName,canGrantRetry,externalIntervention,activeIntakeScope,githubReadExecutor,ExternalRecovery,externalRetryDelays,intakeReadScope,missionExternalHistory,publicHistory,readRecovery,recordRecovery,runExternalRead} from './recovery-state.mjs'
import {mergeState} from './private-completion.mjs'
import {isDirectPi,isPlanningStage,privateDeliveryStage,privatePi,supportsDispatchStage} from './pi-runtime.mjs'
import {privateStage} from './private-stage.mjs'
import {authenticatedSmoke,initializationGaps} from './initialization-runtime.mjs'
import {initializeProject,initializationTool} from './project-initialization.mjs'
import {planStage,planningRegistration} from './pi-planning.mjs'
import {registerProject} from './project-registration.mjs'
import {inspectProject} from './project-inspection.mjs'
import {runPlanningFixture} from './fixtures/direct-docker-planning.mjs'
import { issueUrl } from '../builder-project.mjs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, renameSync, writeFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { activeMissions, changeMission, findMission, identity, planDecision, scopedStore } from './controller.mjs'
import { InputError, openStore } from './store.mjs'
import { startMission, registeredTracker, registeredGh, startRecords, admissions, intakePending, reserveMission } from './start-issue.mjs'
import { completion } from './lifecycle.mjs'
import { mergeSummary, savedMergeApproval, approveMerge, deliveryConfiguration } from './merge-decision.mjs'
import { effectiveApproval } from './approval-settings.mjs'
import { currentRegression } from './regression.mjs'
import { field, needsReviewEvidence, needsRepairDiagnosis, repairPause, trustedClassification } from './transitions.mjs'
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
  externalRetryDelays(config.externalRetry)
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
    properties:{...tools[1].inputSchema.properties, expectedRevision:{type:'integer'}, head:{type:'string'}, blockerFile:{type:'string'}, resolution:{type:'string'}, budgetDecision:{type:'string',enum:['extend','reset','redirect']}}},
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
  return optional('owner',checkpointOwner) && optional('resumeFrom',checkpointOwner) &&
    optional('cleanupOwners',value=>Array.isArray(value) && value.every(checkpointOwner)) &&
    optional('finishedOwner',value=>checkpointOwner(value) && data.finishedAt && !data.owner &&
      nonnegativeInteger(data.finishedRevision) && data.finishedRevision>0 && data.finishedRevision<=data.revision) &&
    (!Object.hasOwn(data,'finishedRevision') || Boolean(data.finishedOwner)) &&
    optional('failureId',value=>typeof value==='string' && /^[a-zA-Z0-9_-]+$/.test(value)) &&
    optional('failures',nonnegativeInteger) && optional('nextAttempt',nonnegativeInteger) &&
    ['startedAt','finishedAt'].every(field=>optional(field,checkpointTime)) &&
    ['roleBlocked','deliveryRefreshBlocked','verificationFailed','deploymentBlocked','externalBlocked'].every(field=>optional(field,value=>typeof value==='boolean')) &&
    optional('externalOperation',value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value)) &&
    optional('preparationBlocker',value=>typeof value==='string') &&
    (!data.owner || (data.startedAt && !data.finishedAt && !data.failureId && !data.roleBlocked)) &&
    (!(data.roleBlocked || data.failures>=3) || Boolean(data.failureId))
}

function externalScope(mission,revision,operation) {
  return [mission.projectId,mission.startedRevision,revision,mission.stage,operation]
}

function externalStatus(store,mission,data,path) {
  if (!data.externalOperation) return null
  try {
    const {events} = readRecovery(store,externalScope(mission,data.revision,data.externalOperation))
    const last = events.at(-1)
    const granted=last?.outcome==='blocked' && authorizedRetry(path,data,data.revision)===last.failureId
    const outcome=granted ? 'retry_granted' : last?.outcome
    return {stage:mission.stage,category:'external_api',operation:operationName(events),operationId:data.externalOperation,
      state:outcome==='waiting' || outcome==='retry_granted' && last.nextAttempt>Date.now() ?
        'waiting_for_external_service' : outcome,
      attempts:events.filter(event=>event.outcome==='started').length,history:publicHistory(events),
      reason:last?.reason ?? null,nextRetryAt:last?.nextAttempt ?? null,
      intervention:granted ? null : externalIntervention(last)}
  } catch (error) {
    if (!(error instanceof InputError)) throw error
    return {state:'blocked',intervention:'Restore the saved GitHub recovery history.'}
  }
}

function workerRecoveryHistory(store,mission) {
  const entries = []
  for (const name of readdirSync(store.root)) {
    if (!/^(?:failure|recovery)-receipt-[a-f0-9]{64}\.md$/.test(name)) continue
    let receipt
    try { receipt = JSON.parse(readFileSync(store.artifact(name),'utf8')) }
    catch (error) {
      if (error instanceof InputError || error instanceof SyntaxError) continue
      throw error
    }
    if (receipt?.jobId !== jobId(mission)) continue
    const failed = name.startsWith('failure-')
    entries.push({
      category:'worker',revision:receipt.revision,stage:receipt.stage,receipt:name,
      history:[{outcome:failed?'failed':receipt.outcome,time:Date.parse(receipt.finishedAt),
        ...(failed && {reason:'worker_failed'})}],
    })
  }
  return entries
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
      if (data.externalBlocked && data.externalOperation && !data.failureId) {
        const scope=externalScope(mission,data.revision,data.externalOperation)
        const last=readRecovery(store,scope).events.at(-1)
        if (canGrantRetry(last)) data.failureId=last.failureId
      }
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
  writeFileSync(temp, JSON.stringify(data), {flag:'wx', mode:0o600,flush:true})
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
  if (diagnosisOnly(mission,store)) return false
  if (!supportsDispatchStage(config,mission.stage) || deliveryPrerequisite(mission) || advisoryDecision(mission)) return false
  if (automatic.has(mission.stage) || needsReviewEvidence(mission) || needsRepairDiagnosis(mission)) return true
  if (mission.stage === 'approval') return decision?.allowed === true
  if (mission.stage === 'delivered' && !completion(store, mission))
    return true
  return false
}

export function checkMissionPreparation(config,missionBase = 'upstream',execute) {
  const report = inspectProject(config,{confirmation:false,missionBase,execute})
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
    if (diagnosisOnly(found.mission,store)) return {...status,jobId:jobId(found.mission),activeRole:null,pendingDecision:null,blocker:'External CI diagnosis only.'}
    const candidate = found.mission.candidates.at(-1)
    const regression = candidate?.regression?.at(-1)
    const delivery = found.mission.delivery.at(-1)
    const review = candidate?.reviews.at(-1)
    const {path:checkpointPath,data:diagnostic,problem:checkpointProblem} = checkpoint(config,store,found.mission)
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
    if (blocked) {
      const diagnosis = ({
        'developer-blocker':'The developer reported a repair blocker.',
        'ci-budget-exhausted':'CI run already reserved or automatic CI repair limit reached.',
        'review-budget-exhausted':'Blocking review limit reached.',
        'repair-budget-exhausted':'Automatic repair budget exhausted.',
        'delivery-classification':'Independent review confirmed blocking PR findings.',
      })[blocked.cause] ?? 'Repair is paused.'
      if (blocked.cause === 'review-budget-exhausted' || privatePi(config) || !found.mission.automaticRepairDiagnosis) {
        status.pendingDecision = {kind:'continue_repair', revision:found.revision, ...blocked, diagnosis}
        status.nextAction = diagnosis +
          (blocked.cause === 'review-budget-exhausted'
            ? ' Use continue_repair with budgetDecision extend, reset or redirect and a resolution.'
            : ' Human decision required. Inspect the saved evidence before using continue_repair to authorize one more repair.')
      } else if (!needsRepairDiagnosis(found.mission)) {
        status.nextAction = diagnosis + ' Inspect the saved repair evidence.'
      }
    }
    status.completion = completion(store,found.mission)
    if (status.completion) {
      status.pendingDecision = null
      status.nextAction = 'Confirmed merge: ' + status.completion.mergeCommit
    }
    if (record.current && status.stage === 'review-blocked') {
      if (trustedClassification(found.mission)) {
        status.nextAction = (status.repair.diagnosis ?? 'Independent delivery review needs more evidence.') +
          ' Inspect the saved review for this candidate.'
      } else {
        status.nextAction = needsReviewEvidence(found.mission)
          ? 'Collect the missing evidence on the reviewed candidate and resubmit it for independent review.'
          : 'Independent review is blocked. Inspect the saved review for this candidate.'
      }
    }
    if (handedOff && currentDelivery) status.nextAction = 'Run formal regression for '+candidate.sha+'.'
    if (merged) {
      status.pendingDecision = null
      status.nextAction = 'Reconcile the prior merge request without reissuing it.'
      if (merged.merge) {
        status.mergeReceipt = merged.receipt
        status.verification.failure = diagnostic.verificationFailure ?? null
        status.mergeCommit = merged.merge.mergeCommit
        status.verification.postMerge = 'merged_pending_verification'
        if (status.completion) status.verification.postMerge = 'verified'
        else if (diagnostic.revision === found.revision && diagnostic.verificationFailed)
          status.verification.postMerge = diagnostic.deploymentBlocked ? 'merged_deployment_blocked' : 'merged_verification_failed'
        if (!status.completion) {
          status.stage = status.verification.postMerge
          status.nextAction = status.stage === 'merged_deployment_blocked'
            ? 'Verify the deployment and health check on '+status.mergeCommit+'.'
            : 'Verify the complete regression recipe on '+status.mergeCommit+'.'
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
    const recovery = diagnostic.revision === found.revision && externalStatus(store,found.mission,diagnostic,checkpointPath)
    const externalWait = recovery?.state === 'waiting_for_external_service'
    if (externalWait) {
      status.stage = 'waiting_for_external_service'
      status.nextAction = 'Wait for the scheduled GitHub retry.'
    }
    if (recovery?.state==='retry_granted') status.nextAction = 'Wait for the authorized GitHub retry.'
    if (recovery?.intervention) status.nextAction = recovery.intervention
    const paused = !status.completion && job.revision === found.revision &&
      (job.roleBlocked || diagnostic.externalBlocked || externalWait || job.failures >= 3)
    const preparationBlocker = diagnostic.revision === found.revision && diagnostic.preparationBlocker
    if (preparationBlocker) status.nextAction = preparationBlocker
    if (checkpointProblem && record.current && !status.completion) status.nextAction = checkpointProblem
    const changedPrivateHead = privatePi(config) && found.mission.stage==='delivery-head-changed'
    const operationalBlocker = changedPrivateHead || preparationBlocker || prerequisite || (currentDelivery && delivery?.blocker) || resolutionBlocker || plan?.operational || advisory ||
      (status.stage === 'review-blocked' && !needsReviewEvidence(found.mission)) ||
      (status.stage === 'repair-paused' && (privatePi(config) || !needsRepairDiagnosis(found.mission))) ||
      ['investigation-waiting','planning-waiting','regression-blocked'].includes(status.stage)
    const blocker = !record.current || status.completion ? null : checkpointProblem ?? (paused && !externalWait && recovery?.state!=='retry_granted' ? job.error ?? status.nextAction : operationalBlocker ? status.nextAction : null)
    const pending = !record.current ? null : blocker ??
      ((automatic.has(status.stage) && !advisory || needsReviewEvidence(found.mission) || needsRepairDiagnosis(found.mission) || plan?.allowed || status.mergeApproval || status.automaticMerge || merged && !paused) ? null : status.nextAction)
    const recoveryHistory = privatePi(config) ?
      [...missionExternalHistory(store,found.mission),...workerRecoveryHistory(store,found.mission)]
        .sort((left,right)=>left.history[0].time-right.history[0].time) : []
    return {...status,jobId:jobId(found.mission),...(recoveryHistory.length && {recoveryHistory}),activeRole: status.pendingDecision?.kind !== 'merge' && record.current && runnable(config,store,found.mission,plan) && !paused && !preparationBlocker && !checkpointProblem ? status.stage : null,
      pendingNotification:pending, blocker, worker:job,...(recovery && {recovery})}
  }
  requireNative(mission,store)
  const previous = args.expectedRevision === undefined ? 0 : args.expectedRevision
  if (tool.name === 'submit_mission') {
    requireNativeIntake(store)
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
    const budget = blocked.cause === 'review-budget-exhausted'
    if (budget ? !['extend','reset','redirect'].includes(args.budgetDecision) : args.budgetDecision !== undefined)
      throw invalid('Use extend, reset or redirect only for exhausted review budgets.')
    const decision = budget ? `**Decision revision:** ${previous}\n**Budget decision:** ${args.budgetDecision}\n` : ''
    const document = `${issueUrl(mission)}\n\n${decision}**Retained commit:** ${args.head}\n**Blocker:** ${blocked.blockerFile}\n\n## Resolution\n\n${args.resolution}`
    const result = queueMutation(config,writeStore,()=>changeMission(writeStore,'record',['continue',document],previous,true,undefined,mutation))
    return {...result,jobId:jobId(mission)}
  }
  if (tool.name === 'retry_mission') {
    if (!mission || key.number !== mission.number || store.revisions()[0] !== previous) throw invalid('Refresh the active mission revision.')
    // Verify the renewed mount outside the shared queue lock. Recheck
    // the exact failure under the lock before publishing the one-use grant.
    const prior=checkpoint(config,store,mission)
    if (prior.data.piRenewal) {
      const {role,choice}=prior.data.piRenewal
      if (prior.data.failureId!==args.failureId || prior.data.revision!==previous ||
          authorizedRetry(prior.path,prior.data,previous)) throw stale('Refresh the Pi renewal failure.')
      authenticatedSmoke(config,{[role]:choice})
    }
    return queueMutation(config,writeStore,()=>{
      const {path,data,problem} = checkpoint(config,store,mission)
      if (problem) throw new InputError(problem,'checkpoint_unreadable')
      if (!data.failureId || data.failureId !== args.failureId || data.revision !== previous || !data.roleBlocked && !data.externalBlocked && data.failures < 3) throw stale('Refresh the exhausted failure identifier.')
      if (data.externalBlocked) {
        const scope=externalScope(mission,previous,data.externalOperation)
        const last=readRecovery(store,scope).events.at(-1)
        if (!canGrantRetry(last) || last.failureId!==args.failureId || (last.nextAttempt ?? 0)!==data.nextAttempt)
          throw stale('Refresh the blocked GitHub operation before retrying.')
      }
      if (data.piRenewal && (prior.data.failureId!==data.failureId || !prior.data.piRenewal ||
          store.revisions()[0]!==previous || authorizedRetry(path,data,previous)))
        throw stale('Refresh the Pi renewal failure.')
      // The worker consumes each grant once. A replay cannot reset a subsequent failure.
      try { writeFileSync(path + '.retry-' + data.failureId, '', {flag:'wx', mode:0o600}) }
      catch (error) {
        if (error.code !== 'EEXIST') throw error
        if (data.externalBlocked) throw stale('This external retry was already authorized.')
      }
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

export function eligibleTurns(config,store,recovered=new Set()) {
  if (externalStore(store)) return []
  const arrivals = admissions(store,config).filter(entry => {
    if (!intakePending(store,entry)) return false
    let read
    try { read = readRecovery(store,activeIntakeScope(store,config,entry)).events.at(-1) }
    catch (error) {
      if (error instanceof InputError) return false
      throw error
    }
    if (read?.outcome === 'blocked') return false
    if (read?.outcome === 'waiting') return read.nextAttempt <= Date.now()
    if (read?.outcome === 'retry_granted') return !(read.nextAttempt>Date.now())
    const path = join(store.root,'intake-'+entry.id+'.error.json')
    return !existsSync(path) || (JSON.parse(readFileSync(path,'utf8')).nextAttempt ?? 0) <= Date.now()
  }).sort((a,b)=>(a.sequence ?? 0)-(b.sequence ?? 0) || a.previous-b.previous)
  const active = activeMissions(store,config).reverse().flatMap(({mission,revision}) => {
    if (diagnosisOnly(mission,store)) return []
    const key = jobId(mission)
    const {path,data,problem} = recovered.has(key) ? readWorkerCheckpoint(config,store,key,null) : checkpoint(config,store,mission)
    if (problem) return []
    // Readiness can journal a wait even before startTurn publishes an owner.
    // Restore both preflight and role outcomes before assigning capacity.
    if (recovered.has(key)) {
      let wait
      try { wait=interruptedWait(store,mission,revision) }
      catch (error) {
        if (!(error instanceof InputError) && !checkpointReadErrors.has(error.code)) throw error
        const action='Restore the saved GitHub recovery history.'
        save(path,{...data,revision,externalBlocked:true,error:action,privateAction:action})
        return []
      }
      if (wait) {
        Object.assign(data,{revision,stage:mission.stage,...externalWait(wait)})
        save(path,data)
      }
    }
    const retryId = authorizedRetry(path,data,revision)
    if (data.revision===revision && data.externalBlocked && data.nextAttempt>Date.now()) return []
    if (data.revision===revision && !retryId &&
        (data.nextAttempt>Date.now() || data.roleBlocked || data.externalBlocked || data.failures>=3)) return []
    return runnable(config,store,mission) ?
      [{key:jobId(mission),revision,...(retryId && {retryId})}] : []
  })
  return [...arrivals.map(entry=>({key:'intake-'+entry.id,revision:entry.previous})),...active]
}

function authorizedRetry(path,data,revision) {
  if (data.revision===revision && (data.roleBlocked || data.externalBlocked || data.failures>=3) &&
      data.failureId && existsSync(path+'.retry-'+data.failureId)) return data.failureId
}

function reclaimExitedTurn(config,store,held) {
  if (held.key.startsWith('intake-')) {
    const entry = admissions(store,config).find(item=>'intake-'+item.id===held.key)
    // Private intake verifies an existing issue and replays its local publication.
    return entry?.request.issue !== undefined
  }
  const current = readWorkerCheckpoint(config,store,held.key,held)
  if (!current.problem && finishedClaim(current.data,held)) return true
  if (current.problem) {
    // Role dispatch follows publication of the owned checkpoint. An earlier
    // unowned checkpoint means the process stopped before entering the role.
    const previous = readWorkerCheckpoint(config,store,held.key,null)
    return !previous.problem && !previous.data.owner
  }
  const {mission} = store.read(held.revision)
  const disposable = isPlanningStage(mission.stage) || privateDeliveryStage(mission.stage)
  if (!disposable && !['implementation','repair','review','review-blocked'].includes(mission.stage)) return false
  const directory = join(store.root,'private-'+held.key)
  const result = join(directory,'result-'+held.revision+'.json')
  const saved = lstatSync(result,{throwIfNoEntry:false})?.isFile()
  const {owner,startedAt,...checkpoint} = current.data
  const attempt = lstatSync(join(directory,owner+'.json'),{throwIfNoEntry:false})
  const resumeFrom = !disposable && !saved && (attempt ? owner : checkpoint.resumeFrom)
  const cleanupOwners = disposable || ['implementation','repair'].includes(mission.stage) ? [...new Set([...(checkpoint.cleanupOwners ?? []),owner])] : null
  const receipt = store.saveArtifact('recovery-receipt',JSON.stringify({
    jobId:held.key,owner,startedAt,finishedAt:new Date().toISOString(),
    revision:held.revision,stage:mission.stage,
    outcome:saved ? 'resume_saved_result' : 'resume_interrupted_role',
  }))
  save(current.path,{
    ...checkpoint,...(resumeFrom && {resumeFrom}),...(cleanupOwners && {cleanupOwners}),receipt,finishedOwner:held.owner,
    finishedRevision:held.revision,finishedAt:new Date().toISOString(),
  })
  return true
}

export function tick(config, execute=execFileSync, tracker=registeredTracker(config), dispatchPrivate=privateStage) {
  if (privatePi(config)) {
    const store = openStore(config.state,pack,true)
    if (externalStore(store)) return
    const claim = claimTurn(store,config.maxConcurrentExecutions ?? 2,
      recovered=>eligibleTurns(config,store,recovered),held=>reclaimExitedTurn(config,store,held))
    if (!claim) return
    return Promise.resolve().then(()=>{
      if (externalStore(store)) return
      if (claim.key.startsWith('intake-')) {
        const entry = admissions(store,config).find(item=>'intake-'+item.id===claim.key)
        if (entry && intakePending(store,entry) && startTurn(store,claim,()=>true))
          intake(config,store,entry,tracker)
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
  if (externalStore(store)) return
  const waiting=admissions(store,config).find(entry=>entry.previous===(revision ?? 0) && intakePending(store,entry))
  if (waiting) return intake(config,store,waiting,tracker)
  return tickMission(config,initial,execute,dispatchPrivate)
}

function intake(config,store,waiting,tracker) {
  try {
    if (waiting.request.requiresPreparation) {
      const execute=privatePi(config) ? githubReadExecutor(execFileSync,(_operation,read)=>
        runExternalRead(store,intakeReadScope(config,waiting,'readiness'),config.externalRetry,read)) : undefined
      checkMissionPreparation(config,'upstream',execute)
    }
    if (waiting.request.issue!==undefined) {
      const verify = () => tracker.verifyIssue(waiting.request.issue)
      if (privatePi(config)) runExternalRead(store,intakeReadScope(config,waiting),config.externalRetry,verify)
      else verify()
    }
    startMission(config,store,waiting.request,waiting.previous,tracker)
  }
  catch (error) {
    if (error instanceof ExternalRecovery) return
    const message=error instanceof InputError ? error.message : 'Builder intake failed. Check the trusted tracker connection.'
    save(join(store.root,'intake-'+waiting.id+'.error.json'),{message,updatedAt:new Date().toISOString(),nextAttempt:Date.now()+10000})
    if (error.code==='issue_rejected') save(join(store.root,'intake-'+waiting.id+'.rejected'),{message})
  }
}

function externalWait({event,scope}) {
  return {
    finishedAt:new Date().toISOString(),externalOperation:scope.at(-1),
    externalBlocked:event.outcome==='blocked',nextAttempt:event.nextAttempt ?? 0,
    ...(canGrantRetry(event) && {failureId:event.failureId}),
  }
}

function tickMission(config,{store:sharedStore,mission,revision},execute,dispatchPrivate,claim) {
  const store = claim ? scopedStore(sharedStore,mission) : sharedStore
  const latest = () => claim ? sharedStore.read(store.revisions()[0]) : current(config)
  if (!mission || diagnosisOnly(mission,store)) return
  if (!supportsDispatchStage(config,mission.stage)) return
  const postPlan = !isPlanningStage(mission.stage)
  const {path,data,problem}=checkpoint(config,store,mission)
  if (problem) return
  const granted = claim ? authorizedRetry(path,data,revision) : data.failureId && existsSync(path+'.retry-'+data.failureId)
  if (claim && claim.retryId!==granted) return
  const paused = data.revision === revision && !granted &&
    (data.nextAttempt > Date.now() || data.roleBlocked || data.externalBlocked || data.failures >= 3)
  if (paused && !data.preparationBlocker) return
  const decision = mission.stage === 'approval' ? registeredPlanDecision(config,store,mission) : null
  if (granted && data.externalBlocked && data.externalOperation) {
    const scope = externalScope(mission,revision,data.externalOperation)
    const history = readRecovery(store,scope)
    const last = history.events.at(-1)
    if (canGrantRetry(last) && last.failureId===granted)
      recordRecovery(store,scope,history,{outcome:'retry_granted',time:Math.max(Date.now(),last.time),failureId:granted,...(last.nextAttempt && {nextAttempt:last.nextAttempt})})
  }
  const failures=data.revision===revision && (!granted || data.externalBlocked) ? data.failures ?? 0 : 0
  const preparedAdmission = requiresPreparation(store,config,mission)
  if (preparedAdmission && ['approval','implementation','repair','delivery'].includes(mission.stage)) {
    const currentBlocker = data.revision === revision && data.preparationBlocker
    if (mission.stage === 'approval' && !decision.allowed && !currentBlocker) return
    const readiness=claim ? githubReadExecutor(execFileSync,(operation,read,label)=>
      runExternalRead(store,externalScope(mission,revision,operation),config.externalRetry,read,Date.now,label)) : undefined
    try {
      checkMissionPreparation(config,field(readFileSync(store.artifact(mission.ready.file),'utf8'),'Starting commit'),readiness)
    } catch (error) {
      if (claim && error instanceof ExternalRecovery) {
        if (ownsTurn(sharedStore,claim) && store.revisions()[0]===revision)
          save(path,{revision,stage:mission.stage,failures,...externalWait(error),
            ...(data.revision===revision && {cleanupOwners:data.cleanupOwners,resumeFrom:data.resumeFrom})})
        return
      }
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
  const run={revision,failures,startedAt:new Date().toISOString(),stage:mission.stage,approvedPlan:mission.plans.at(-1)?.approved ?? null}
  if (claim) {
    if (!startTurn(sharedStore,claim,held=>!readWorkerCheckpoint(config,sharedStore,held.key,held).problem)) return
    run.owner = claim.owner
    if (data.revision===revision && data.resumeFrom) run.resumeFrom = data.resumeFrom
    if (data.revision===revision && data.cleanupOwners) run.cleanupOwners = data.cleanupOwners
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
    if (run.stage === "planning" && observed.revision === revision)
      return failed(Object.assign(new Error("Planning finished without a plan or clarification. Check planner output before retrying."),{missingPlan:true}))
    const delay = privatePi(config) && privateDeliveryStage(observed.mission.stage) && observed.mission.delivery.at(-1)?.receipt
      ? 60000 : 10000
    if (!ownsCheckpoint()) return
    save(path,{...finishedClaimFields,finishedAt:new Date().toISOString(),revision:observed.revision,stage:observed.mission.stage,failures:0,
      approvedPlan:observed.mission.plans.at(-1)?.approved ?? null,nextAttempt:Date.now()+delay})
  }
  function failed(error) {
    if (claim && error instanceof ExternalRecovery) {
      if (!ownsCheckpoint()) return
      save(path,{
        ...finishedClaimFields,revision,stage:mission.stage,failures,
        ...externalWait(error),
        cleanupOwners:[...new Set([...(run.cleanupOwners ?? []),run.owner])],
        resumeFrom:error.resumeFrom ?? run.resumeFrom,
      })
      return
    }
    const observed=latest()
    const failure=join(config.state,'failure-'+observed.revision+'.md')
    const failureRecord = {...finishedClaimFields,finishedAt:new Date().toISOString(),revision:observed.revision,stage:observed.mission.stage,failures:(observed.revision===revision?failures:0)+1,
      failureId:randomUUID(),error:!error.missingPlan && existsSync(failure)?readFileSync(failure,'utf8'):String(error.stderr || error.message).trim().slice(-2500),nextAttempt:Date.now()+10000}
    if (isDirectPi(config)) {
      if (privatePi(config) && postPlan) {
        if (mergeState(store,mission)?.merge) {
          failureRecord.verificationFailed = true
          if (error.deploymentBlocked) failureRecord.deploymentBlocked = true
          failureRecord.verificationFailure = error.verificationFailure
        }
        failureRecord.error = error.privateAction ?? 'Check the private handoff and current mission revision.'
        failureRecord.privateAction = failureRecord.error
      }
      if (error.roleBlocked) failureRecord.roleBlocked = true
      if (error.code==='pi_expired') {
        failureRecord.roleBlocked=true
        failureRecord.piRenewal={role:error.piRole,choice:error.piChoice}
        failureRecord.error=failureRecord.privateAction='Ask the trusted Pi credential owner to renew the registered login. Retry this failure to verify the new login before resuming.'
      }
      failureRecord.receipt = store.saveArtifact('failure-receipt',JSON.stringify({jobId:jobId(mission),...failureRecord}))
    }
    if ((run.resumeFrom || error.resumeFrom) && observed.revision===revision) {
      const roleReceipt = join(store.root,'private-'+jobId(mission),run.owner+'.json')
      failureRecord.resumeFrom = existsSync(roleReceipt) ? run.owner : run.resumeFrom
    }
    if (claim && observed.revision===revision) {
      // Ordinary teardown exceptions need the same producer identity as a
      // killed supervisor, including a session published just before cleanup.
      failureRecord.cleanupOwners=[...new Set([...(run.cleanupOwners ?? []),run.owner])]
    }
    if (ownsCheckpoint()) save(path,failureRecord)
  }
  if (isDirectPi(config)) {
    const owns = () => !claim || store.revisions()[0] === revision && ownsCheckpoint()
    const operation = postPlan
      ? dispatchPrivate(config,mission,store,revision,run.owner,owns,run.resumeFrom,run.cleanupOwners)
      : planStage(config,mission,store,run.owner,revision,run.cleanupOwners,owns)
    return operation.then(payload => {
      if (!owns()) return
      const result = payload && changeMission(sharedStore,'record',payload,revision,true,
        (...args) => registeredGh(config,...args),{...(claim && {mission}),privateDispatch:privatePi(config)})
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

import { requireNative } from './external-restriction.mjs'
import {execFileSync} from 'node:child_process'
import {ExternalRecovery,githubReadExecutor,runExternalRead} from './recovery-state.mjs'
import {readFileSync} from 'node:fs'
import {cleanupDisposableRole} from './private-workspace.mjs'
import {implementationApproval} from './implementation-approval.mjs'
import {inspectProject} from './project-inspection.mjs'
import {initializationGaps,runtimeSnapshot} from './initialization-runtime.mjs'
import {publicationEnvironment} from './private-delivery.mjs'
import {advanceDelivery} from './private-completion.mjs'
import {field,issueUrl,matchesDeliveryDiagnosis,repairEvidence} from './transitions.mjs'
import {checkEvidence,currentRequiredChecks,deliveryFailureEvidence,verificationObservation} from '../builder/check-evidence.mjs'
import {blockingReviewEvidence,observeDeliveryAdvisory} from '../builder/advisory.mjs'
import {requireInput} from './store.mjs'
import {privateDeliveryStage,privatePi} from './pi-runtime.mjs'

export async function privateStage(config,mission,store,revision,owner,owns,resumeFrom,cleanupOwners = []) {
  requireNative(mission,store)
  let action = 'Refresh the current mission and verify the human plan approval and owner.'
  try {
    const check = () => {
      requireNative(mission,store)
      requireInput(privatePi(config) && owner && owns() && config.projectId === mission.projectId &&
        config.repository === mission.repository, action)
      return implementationApproval(store,revision,store.read(revision).mission)
    }
    const approval = check()
    if (cleanupOwners.length) {
      action = 'Confirm teardown of interrupted disposable containers before resuming.'
      for (const prior of cleanupOwners) cleanupDisposableRole(prior)
    }
    action = 'Restore the pinned checkout, manual approval settings and authenticated Pi execution confirmation.'
    const read = name => readFileSync(store.artifact(name),'utf8')
    const ready = read(mission.ready.file)
    const base = field(ready,'Starting commit')
    const retryRead = (operation,read,label) => runExternalRead(store,
      [mission.projectId,mission.startedRevision,revision,mission.stage,operation],config.externalRetry,read,Date.now,label)
    const execute = githubReadExecutor(execFileSync,(operation,read,label)=>{
      check()
      return retryRead(operation,read,label)
    })
    const runtime = () => {
      const report = inspectProject(config,{confirmation:false,missionBase:base,execute})
      requireInput(report.registration.checkout === mission.ready.checkout && report.baseCommit === base &&
        !initializationGaps(config,report,true).length,action)
      return runtimeSnapshot(config,report)
    }
    const settings = runtime()
    const guard = () => {
      const current = check()
      const latest = runtime()
      requireInput(current.digest === approval.digest && current.decisionRevision === approval.decisionRevision &&
        (!settings.deliveryConfirmed || latest.deliveryConfirmed) &&
        latest.executionId === settings.executionId && latest.deliveryId === settings.deliveryId,action)
    }
    const context = {config,mission,store,revision,owner,approval,base,settings,guard,read,ready,resumeFrom,cleanupOwners}
    const {runPrivateRole, summarizePrivateDelivery} = await import('./private-role.mjs')
    const deliveryExecute = githubReadExecutor(execFileSync,(operation,read,label)=>{
      guard()
      return retryRead(operation,read,label)
    })
    const payload = await dispatchPrivateStage(context,summarizePrivateDelivery,deliveryExecute,runPrivateRole)
    guard()
    return payload
  } catch (error) {
    throw privateStageFailure(error,action)
  }
}

export async function dispatchPrivateStage(ctx,summarize,execute,runRole,regress) {
  const {mission} = ctx
  requireNative(mission,ctx.store)
  const candidate = mission.candidates.at(-1)
  const observation = mission.delivery.at(-1)
  if (mission.stage === 'repair') {
    let refresh = candidate.repairFailure === 'regression' || (candidate.repairFailure === 'delivery' && observation?.failure)
      ? checkRepairObservation(ctx,execute,candidate,observation) : null
    const review = candidate.reviews.at(-1)
    if (!refresh && review.verdict === 'Changes requested' && repairEvidence(candidate) === review.file &&
      ![review.repairFocus].flat().every(focus=>focus?.path)) {
      refresh = ['repair-review',[issueUrl(mission),'**Candidate:** '+candidate.sha,
        '**Review:** '+review.file,'**Repair round:** '+mission.round].join('\n')]
    }
    if (refresh) {
      if (ctx.resumeFrom) {
        const {revokeInterruptedRepair} = await import('./private-role.mjs')
        revokeInterruptedRepair(ctx,candidate)
      }
      return refresh
    }
  }
  return privateDeliveryStage(mission.stage)
    ? advanceDelivery(ctx,summarize,execute,regress)
    : runRole(ctx)
}

function checkRepairObservation(ctx,execute,candidate,observation) {
  const {mission,settings} = ctx
  const receipt = JSON.parse(ctx.read(observation.receipt))
  const review = candidate.reviews.at(-1)
  const action = 'Reconcile the exact reviewed PR and repair evidence.'
  requireInput(observation.head === candidate.sha && receipt.candidate === candidate.sha &&
    receipt.pr === observation.pr,action)
  if (candidate.repairFailure === 'delivery') {
    requireInput(matchesDeliveryDiagnosis(review,observation.failure) &&
      review.failureClassification === 'Product' && review.file === repairEvidence(candidate),action)
  }
  const gh = (...args) => execute('gh',args,{env:publicationEnvironment(),encoding:'utf8',timeout:120000,maxBuffer:32*1024*1024})
  const live = JSON.parse(gh('pr','view',observation.pr,'-R',mission.repository,'--json',
    'url,state,headRefOid,headRefName,baseRefName,statusCheckRollup'))
  requireInput(live.url === observation.pr && live.state === 'OPEN' && live.headRefOid === candidate.sha &&
    live.headRefName === receipt.branch && live.baseRefName === mission.ready.base,action)
  if (candidate.repairFailure === 'regression') return null
  const host = currentRequiredChecks(gh,mission.repository,observation.pr,receipt.branch,mission.ready.base)
  const mode = settings.settings.review
  const advisory = mode === 'blocking'
    ? observeDeliveryAdvisory(gh,mission.repository,observation.pr,candidate.sha,live.statusCheckRollup,mode) : null
  let current
  if (Object.hasOwn(observation.failure,'blockingEvidence')) {
    const policy = settings.settings
    const checks = live.statusCheckRollup
    const required = host.checks
    const {failure:requiredFailure} = verificationObservation(checks,required,policy.ci.checks,policy)
    current = matchesDeliveryDiagnosis(review,deliveryFailureEvidence({
      head:candidate.sha,checks,required,policy,requiredFailure,hostPolicyDigest:host.policyDigest,
      blockingEvidence:blockingReviewEvidence(advisory,mode),
    }))
  } else {
    current = checkEvidence(candidate.sha,live.statusCheckRollup,host.checks,settings.settings) === observation.verificationEvidence &&
      (mode !== 'blocking' || advisory?.fingerprint === receipt.advisoryEvidence?.fingerprint)
  }
  if (settings.deliveryId === receipt.policy && host.policyDigest === receipt.hostPolicyDigest && current) return null
  ctx.guard()
  return ['repair-refresh',[issueUrl(mission),'**Candidate:** '+candidate.sha,
    '**Observation:** '+observation.file,'**Repair round:** '+mission.round].join('\n')]
}

export function privateStageFailure(error,action) {
  if (error instanceof ExternalRecovery || error.code==='pi_expired') return error
  return Object.assign(new Error(error.privateAction ?? action),{roleBlocked:true,resumeFrom:error.resumeFrom,
    deploymentBlocked:error.deploymentBlocked,verificationFailure:error.verificationFailure,privateAction:error.privateAction ?? action})
}

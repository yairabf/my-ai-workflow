import {execFileSync} from 'node:child_process'
import {ExternalRecovery,githubReadExecutor,runExternalRead} from './recovery-state.mjs'
import {readFileSync} from 'node:fs'
import {cleanupDisposableRole} from './private-workspace.mjs'
import {implementationApproval} from './implementation-approval.mjs'
import {inspectProject} from './project-inspection.mjs'
import {initializationGaps,runtimeSnapshot} from './initialization-runtime.mjs'
import {advanceDelivery} from './private-completion.mjs'
import {field} from './transitions.mjs'
import {requireInput} from './store.mjs'
import {privateDeliveryStage,privatePi} from './pi-runtime.mjs'

export async function privateStage(config,mission,store,revision,owner,owns,resumeFrom,cleanupOwners = []) {
  let action = 'Refresh the current mission and verify the human plan approval and owner.'
  try {
    const check = () => {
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
    const payload = privateDeliveryStage(mission.stage)
      ? await advanceDelivery(context,summarizePrivateDelivery,deliveryExecute)
      : await runPrivateRole(context)
    guard()
    return payload
  } catch (error) {
    throw privateStageFailure(error,action)
  }
}

export function privateStageFailure(error,action) {
  if (error instanceof ExternalRecovery || error.code==='pi_expired') return error
  return Object.assign(new Error(error.privateAction ?? action),{roleBlocked:true,resumeFrom:error.resumeFrom,
    verificationFailure:error.verificationFailure,privateAction:error.privateAction ?? action})
}

import {readFileSync} from 'node:fs'
import {implementationApproval} from './implementation-approval.mjs'
import {inspectProject} from './project-inspection.mjs'
import {initializationGaps,runtimeSnapshot} from './initialization-runtime.mjs'
import {advanceDelivery} from './private-completion.mjs'
import {field} from './transitions.mjs'
import {requireInput} from './store.mjs'
import {privateDeliveryStage,privatePi} from './pi-runtime.mjs'

export async function privateStage(config,mission,store,revision,owner,owns) {
  let action = 'Refresh the current mission and verify the human plan approval and owner.'
  try {
    const check = () => {
      requireInput(privatePi(config) && owner && owns() && config.projectId === mission.projectId &&
        config.repository === mission.repository, action)
      return implementationApproval(store,revision,store.read(revision).mission)
    }
    const approval = check()
    action = 'Restore the pinned checkout, manual approval settings and authenticated Pi execution confirmation.'
    const read = name => readFileSync(store.artifact(name),'utf8')
    const ready = read(mission.ready.file)
    const base = field(ready,'Starting commit')
    const runtime = () => {
      const report = inspectProject(config,{confirmation:false,missionBase:base})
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
    const context = {config,mission,store,revision,owner,approval,base,settings,guard,read,ready}
    const {runPrivateRole, summarizePrivateDelivery} = await import('./private-role.mjs')
    const payload = privateDeliveryStage(mission.stage)
      ? await advanceDelivery(context,summarizePrivateDelivery)
      : await runPrivateRole(context)
    guard()
    return payload
  } catch (error) {
    throw Object.assign(new Error(error.privateAction ?? action),{roleBlocked:true,verificationFailure:error.verificationFailure,privateAction:error.privateAction ?? action})
  }
}

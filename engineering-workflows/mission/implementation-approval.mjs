import {readFileSync} from 'node:fs'
import {digest, requireInput} from './store.mjs'
import {missionRevisions} from './controller.mjs'
import {field} from './transitions.mjs'

function sameMission(left, right) {
  return ['projectId', 'repository', 'number', 'startedRevision'].every(key => left[key] === right[key])
}

export function implementationApproval(store, revision, mission) {
  const plan = mission.plans.at(-1)
  const decision = plan?.humanDecisionRevision
  const rejected = 'Approve the exact current plan through the registered human decision before granting workspace writes.'
  requireInput(Number.isSafeInteger(decision) && decision >= mission.startedRevision && decision < revision &&
    plan.authority === 'Human decision', rejected)
  const pending = store.read(decision).mission
  const approvedRevision = missionRevisions(store,mission).filter(value=>value>decision && value<=revision).at(-1)
  requireInput(approvedRevision, rejected)
  const approved = store.read(approvedRevision)
  const expected = digest(JSON.stringify(['approve',plan.file,decision]))
  const legacy = approvedRevision===decision+1 && approved.request===digest(JSON.stringify(['approve',plan.file]))
  requireInput(sameMission(pending, mission) && sameMission(approved.mission, mission) &&
    pending.stage === 'approval' && pending.plans.at(-1)?.file === plan.file &&
    approved.mission.stage === 'implementation' &&
    (approved.request === expected || legacy) &&
    approved.mission.plans.at(-1)?.approved === plan.approved, rejected)
  store.artifact(plan.file)
  const bytes = readFileSync(store.artifact(plan.approved))
  requireInput(field(bytes.toString('utf8'), 'Approved revision') === plan.file, rejected)
  return {decisionRevision: decision, plan: plan.file, approved: plan.approved, digest: digest(bytes)}
}

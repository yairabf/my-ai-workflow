import {readFileSync} from 'node:fs'
import {digest, requireInput} from './store.mjs'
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
  const approved = store.read(decision + 1)
  requireInput(sameMission(pending, mission) && sameMission(approved.mission, mission) &&
    pending.stage === 'approval' && pending.plans.at(-1)?.file === plan.file &&
    approved.mission.stage === 'implementation' &&
    approved.request === digest(JSON.stringify(['approve', plan.file])) &&
    approved.mission.plans.at(-1)?.approved === plan.approved, rejected)
  store.artifact(plan.file)
  const bytes = readFileSync(store.artifact(plan.approved))
  requireInput(field(bytes.toString('utf8'), 'Approved revision') === plan.file, rejected)
  return {decisionRevision: decision, plan: plan.file, approved: plan.approved, digest: digest(bytes)}
}

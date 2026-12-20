import {readFileSync} from 'node:fs'
import {basename} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {requireNative} from './external-restriction.mjs'
import {implementationApproval} from './implementation-approval.mjs'
import {digest, requireInput} from './store.mjs'
import {field} from './transitions.mjs'

const scopes = ['execution', 'corrections', 'publication']
const identity = ['projectId', 'repository']
const assignment = [...identity, 'issue', 'missionId', 'base']
const rejected = 'Combined authority requires matching project policy and an exact current human plan decision.'

function exact(record, fields) {
  return record && Object.keys(record).length === fields.length && fields.every(key => Object.hasOwn(record, key))
}

// The host authenticates the human decision and supplies the trusted current
// policy. This verifies their scope only. Release still requires a passing
// independent review for the exact head and a separate host eligibility check.
export function b1Grant({store, revision, mission, policy, decision, subject}) {
  requireInput(exact(policy, [...identity, ...scopes]) &&
    exact(decision, [...assignment, 'decisionRevision', 'planDigest', ...scopes]) &&
    identity.every(key => policy[key] === subject?.[key]) &&
    assignment.every(key => decision[key] === subject?.[key]) &&
    decision.execution === true && scopes.every(key => typeof policy[key] === 'boolean' &&
      typeof decision[key] === 'boolean' && (!decision[key] || policy[key])), rejected)
  requireInput(mission.privatePlan === true && store.revisions()[0] === revision && isDeepStrictEqual(store.read(revision).mission, mission) &&
    ['implementation', 'review', 'repair', 'delivery'].includes(mission.stage) &&
    Number.isSafeInteger(subject.projectId) && subject.projectId > 0 &&
    identity.every(key => mission[key] === subject[key]) && mission.number === subject.issue &&
    basename(store.root) === subject.missionId && /^[a-f0-9]{40}$/.test(subject.base), rejected)
  requireNative(mission, store)
  const approval = implementationApproval(store, revision, mission)
  const planDigest = digest(readFileSync(store.artifact(approval.plan)))
  const readiness = readFileSync(store.artifact(mission.ready.file), 'utf8')
  requireInput(approval.decisionRevision === decision.decisionRevision && planDigest === decision.planDigest &&
    field(readiness, 'Starting commit') === subject.base, rejected)
  return Object.freeze({decisionRevision: approval.decisionRevision, planDigest, approvalDigest: approval.digest,
    execution: true, corrections: decision.corrections, publication: decision.publication})
}

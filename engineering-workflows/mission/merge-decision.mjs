import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { digest, publish, InputError } from './store.mjs'
import { currentRegression } from './regression.mjs'
import { readDeliverySettings } from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import { ready } from '../.agents/skills/workflow-pr/scripts/delivery-gates.mjs'

export function mergeSummary(mission, revision) {
  const candidate = mission.candidates.at(-1), delivery = mission.delivery.at(-1)
  const review = candidate?.reviews.at(-1), regression = candidate?.regression?.at(-1)
  if (mission.stage !== 'delivered' || !delivery || !delivery.verificationEvidence || delivery.changed || candidate?.sha !== delivery.head ||
      review?.verdict !== 'Pass' || !currentRegression(mission)) return null
  const policy = readDeliverySettings(mission.ready.checkout)
  if (!ready(policy, delivery.ci, delivery.advisory)) return null
  return {kind:'merge', revision, pr:delivery.pr, head:candidate.sha, review:review.file,
    delivery:delivery.file, ci:delivery.ci, regression:regression.file,
    evidenceId:digest(JSON.stringify([mission.startedRevision, revision, candidate, delivery, policy]))}
}

function decisionName(mission, revision, evidenceId) {
  const identity = `merge-decision-${mission.startedRevision}-${revision}`
  return `${identity}${evidenceId ? '-'+evidenceId : ''}.json`
}

export function manualMergeAllowed(store, mission, revision) {
  const summary = mergeSummary(mission, revision)
  if (!summary) return false
  return [summary.evidenceId, null].some(id => {
    const file = join(store.root, decisionName(mission, revision, id))
    return existsSync(file) && readFileSync(file,'utf8') === summary.evidenceId
  })
}

export function approveMerge(store, mission, revision, args) {
  const summary = mergeSummary(mission, revision)
  if (!summary || args.expectedRevision !== revision || args.head !== summary.head || args.evidenceId !== summary.evidenceId ||
      store.revisions()[0] !== revision) throw new InputError('Refresh the current verified merge decision.', 'invalid_input')
  publish(store.root, decisionName(mission, revision, summary.evidenceId), summary.evidenceId)
  if (!manualMergeAllowed(store, mission, revision)) throw new InputError('Conflicting merge decision.', 'invalid_input')
}

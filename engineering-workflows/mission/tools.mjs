import { diagnosisOnly } from './external-restriction.mjs'
import { fileURLToPath } from 'node:url'
import { readFileSync, realpathSync, lstatSync } from 'node:fs'
import { changeMission, findMission, identity } from './controller.mjs'
import { digest, InputError, normalizeMarkdown, openStore } from './store.mjs'
import { join } from 'node:path'
import { nextAction } from './status.mjs'
import { freshCoderRequest, currentDeliveryDiagnosis, remainingRepairs, repairPause } from './transitions.mjs'

const pack = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
const ticket = {
  repository: { type: 'string', description: 'GitHub owner/repo' },
  issue: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
}
export const tools = [
  {
    name: 'submit_mission', description: 'Save a mission for the operator to run.',
    inputSchema: {
      type: 'object', required: ['repository', 'issue', 'markdown'], additionalProperties: false,
      properties: { ...ticket, markdown: { type: 'string' },
        expectedRevision: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 1 } },
    },
  },
  {
    name: 'mission_status', description: 'Read current progress, or look up a ticket by repository and issue.',
    inputSchema: { type: 'object', properties: ticket, additionalProperties: false,
      oneOf: [{ maxProperties: 0 }, { required: ['repository', 'issue'] }] },
  },
]

export function callTool(state, tool, args, scope = null) {
  const submit = tool.name === 'submit_mission'
  if (!args || typeof args !== 'object' || Array.isArray(args) ||
      Object.keys(args).some(key => !Object.hasOwn(tool.inputSchema.properties, key)))
    throw new InputError('Expected the advertised tool arguments.', 'invalid_input')
  let key
  if (submit || Object.keys(args).length) {
    if (typeof args.repository !== 'string' || !Number.isSafeInteger(args.issue))
      throw new InputError('Supply repository and a positive integer issue together.', 'invalid_input')
    key = identity(args.repository, args.issue)
  }
  if (scope && (submit || (key && key.repository !== scope)))
    throw new InputError('Request is outside the configured repository scope.', 'invalid_input')
  if (submit) {
    const text = normalizeMarkdown(args.markdown)
    const store = openStore(state, pack, true)
    const { revision } = changeMission(store, 'submit', [key, text],
      args.expectedRevision === undefined ? 0 : args.expectedRevision)
    return { revision }
  }
  const store = openStore(state, pack, false)
  const { saved, current } = findMission(store, key)
  return statusFor(store,saved,current,scope)
}

export function statusFor(store,{mission,revision},current,scope) {
  if (scope && mission.repository !== scope)
    throw new InputError('Request is outside the configured repository scope.', 'invalid_input')
  const failure = join(store.root, 'failure-' + revision + '.md')
  const plan = mission.plans.at(-1)
  const candidate = mission.candidates.at(-1)
  const delivery = mission.delivery.at(-1)
  const observation = currentDeliveryDiagnosis(mission)
  const activeRepair = ['repair','repair-paused'].includes(mission.stage)
  const fresh = freshCoderRequest(mission)
  const classification = mission.repairRefresh && mission.stage === 'delivery' && delivery?.outcome === 'classify'
    ? null : observation?.classification ?? (activeRepair && candidate?.repairFailure ? 'Product' : null)
  const diagnosis = (repairPause(mission) ? 'Repair is paused for an operator decision.' : null) ?? ({
    Product:'Independent verification confirmed a product defect.',
    Infrastructure:'Independent diagnosis identified a CI infrastructure failure.',
    Resolved:'Independent diagnosis corroborated the current findings.',
    Ambiguous:mission.stage === 'review-blocked' ? 'Independent diagnosis needs more evidence.' : null,
  })[classification] ?? null
  return {
    repository: mission.repository, issue: mission.number, revision, stage: mission.stage,
    nextAction: diagnosisOnly(mission,store) ? 'External CI diagnosis only. Inspect the current external decision.' : nextAction(mission, current),
    ...(mission.externalCI && {externalCI:{diagnosisOnly:true,decision:mission.externalCI.decision,reason:mission.externalCI.reason,subject:mission.externalCI.digest,failure:mission.externalCI.failure,run:mission.externalCI.run}}),
    pendingPlan: mission.stage === 'approval' ? readFileSync(store.artifact(mission.plans.at(-1).file), 'utf8') : null,
    prUrl: delivery?.pr ?? null,
    planFile: plan?.file ?? null,
    approvedPlan: plan?.approved ?? null,
    repair: {
      freshCoder: fresh && {...fresh,findings:fresh.findings?.map(({id,severity})=>({reference:digest(id),severity}))},
      blockingRounds: mission.blockingRounds ?? 0,
      blockingLimit: mission.blockingLimit ?? 10,
      advisoryRounds: mission.advisoryRounds ?? 0,
      ciRepairRounds: mission.ciRepairRuns?.length ?? 0,
      ciRepairLimit: delivery?.ciRepairLimit ?? null,
      remainingCiAttempts: mission.failedRepairs >= 2 ? 0 : Math.min(remainingRepairs(mission),
        Math.max(0,(delivery?.ciRepairLimit ?? Infinity) - (mission.ciRepairRuns?.length ?? 0))),
      number: mission.round ?? 0,
      remainingAutomaticAttempts: mission.failedRepairs >= 2 ? 0 : remainingRepairs(mission),
      classification,
      failedChecks: classification && observation ? observation.failure.checks.map(check=>check.name) : [],
      diagnosis,
      candidates: mission.candidates.map(item=>({
        sha:item.sha, repair:item.round ?? 0, review:item.reviews.at(-1)?.verdict ?? null,
        regression:item.regression?.at(-1)?.outcome ?? null, failureSource:item.repairFailure ?? null,
      })),
    },
    candidateHead: candidate?.sha ?? null,
    reviewFile: candidate?.reviews.at(-1)?.file ?? null,
    deliveryFile: delivery?.file ?? null,
    lastFailure: lstatSync(failure, {throwIfNoEntry: false})?.isFile() ? readFileSync(failure, 'utf8') : null,
  }
}

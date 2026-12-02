import { readRecipe } from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'

export function currentRegression(mission) {
  try {
    const {revision} = readRecipe(mission.ready.checkout)
    const candidate = mission.candidates.at(-1), delivery = mission.delivery.at(-1)
    const result = candidate?.regression?.at(-1)
    return Boolean(result?.validated === true && result?.outcome === 'Pass' && result.recipe === revision && result.head === candidate.sha &&
      result.head === delivery?.head && result.pr === delivery.pr && !delivery.changed)
  } catch { return false }
}

const nonempty = value => typeof value === 'string' && Boolean(value.trim())

export function validateRegressionEvidence(recipe, head, outcome, evidence) {
  const check = (condition, message) => { if (!condition) throw new Error('Regression evidence: ' + message) }
  check(evidence?.head === head && nonempty(evidence.environment) && nonempty(evidence.artifact), 'exact head, environment and artifact required')
  check(nonempty(evidence.cleanup?.actions), 'cleanup actions required')
  if (outcome === 'Blocked') {
    check(nonempty(evidence.reason), 'blocking reason required')
    return
  }
  check(evidence.cleanup.status === 'Passed', 'cleanup must pass')
  check(Array.isArray(evidence.results), 'structured results required')
  const results = evidence.results
  check(new Set(results.map(r => r.id)).size === results.length, 'duplicate requirement')
  for (const result of results) {
    const required = recipe.requirements.find(r => r.id === result.id)
    check(required && result.command === required.command && result.expected === required.expected && nonempty(result.observed), 'requirement command and observations must match recipe')
    check(result.head === head && result.artifact === evidence.artifact && result.environment === evidence.environment, 'result identity mismatch')
    check(Number.isInteger(result.exit) && ['Passed','Failed'].includes(result.status), 'completed result required')
    if (result.source === 'CI') {
      check(nonempty(result.url) && nonempty(result.equivalence) && result.conclusion === 'SUCCESS' && result.status === 'Passed', 'equivalent completed CI run required')
    } else check(result.source === 'Local' && evidence.cleanCheckout === head, 'clean local checkout required')
    if (result.status === 'Passed') check(result.exit === 0, 'passing result must exit zero')
  }
  if (outcome === 'Pass') check(recipe.requirements.every(r => results.some(a => a.id === r.id && a.status === 'Passed')), 'missing passing coverage')
  else check(results.some(r => r.status === 'Failed' && r.source === 'Local' && nonempty(r.reproduction) && Number.isInteger(r.repeatExit) && r.repeatExit === r.exit), 'reproduced product failure required')
}

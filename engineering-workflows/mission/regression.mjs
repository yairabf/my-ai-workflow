import { corroborationMismatch } from './regression-corroboration.mjs'
import { readRecipe } from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'

export function currentRegression(mission) {
  try {
    const {revision} = readRecipe(mission.ready.checkout)
    const candidate = mission.candidates.at(-1), delivery = mission.delivery.at(-1)
    const result = candidate?.regression?.at(-1)
    return Boolean(result?.validated === true && result.corroborated === true && result.executionVersion === 3 && result?.outcome === 'Pass' && result.recipe === revision && result.head === candidate.sha &&
      result.head === delivery?.head && result.pr === delivery.pr && !delivery.changed)
  } catch { return false }
}

export function parseRegressionEvidence(document) {
  const sections = document.split(/^## Evidence[ \t]*\r?$/m)
  if (sections.length !== 2) throw new Error('Regression handoff requires exactly one Evidence heading.')
  try {
    const evidence = JSON.parse(sections[1].trim())
    if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) throw new Error()
    return evidence
  } catch {
    throw new Error('Regression Evidence must be one raw JSON object, without prose or code fences.')
  }
}

const nonempty = value => typeof value === 'string' && Boolean(value.trim())

export function validateRegressionEvidence(recipe, head, outcome, evidence, receipt) {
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
    const label = `requirement ${JSON.stringify(result.id)}: `
    check(required && result.command === required.command && result.expected === required.expected, label + 'command or expected result mismatch')
    check(nonempty(result.observed) || (result.observed === '' && result.source === 'Local' && result.status === 'Passed' && result.exit === 0), label + 'invalid output observation')
    check(result.head === head && result.artifact === evidence.artifact && result.environment === evidence.environment, label + 'result identity mismatch')
    check(Number.isInteger(result.exit) && ['Passed','Failed'].includes(result.status), label + 'completed result required')
    if (result.source === 'CI') {
      check(result.status === 'Passed' && result.exit === 0 && receipt?.cleaned === true &&
        recipe.ciWorkflow && receipt.head === head && receipt.artifact === evidence.artifact && receipt.environment === evidence.environment && receipt.ci?.some(record => ['id','command','expected','observed','head','artifact','environment','exit','status','url'].every(key => record[key] === result[key])),
        label + 'CI equivalence is not independently corroborated; execute the requirement locally or report Blocked')
    } else {
      check(result.source === 'Local' && evidence.cleanCheckout === head, label + 'clean local checkout required')
      const mismatch = corroborationMismatch(result, evidence, receipt)
      check(!mismatch, label + 'local execution is not independently corroborated: ' + mismatch)
    }
    if (result.status === 'Passed') check(result.exit === 0, label + 'passing result must exit zero')
    else check(nonempty(result.reproduction) && result.repeatExit === result.exit, label + 'invalid repeated failure')
  }
  if (outcome === 'Pass') check(recipe.requirements.every(r => results.some(a => a.id === r.id && a.status === 'Passed')), 'missing passing coverage')
  else check(results.some(r => r.status === 'Failed' && r.source === 'Local' && nonempty(r.reproduction) && Number.isInteger(r.repeatExit) && r.repeatExit === r.exit), 'reproduced product failure required')
}

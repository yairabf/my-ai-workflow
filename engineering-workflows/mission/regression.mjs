import { readRecipe } from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'

export function currentRegression(mission) {
  try {
    const {revision} = readRecipe(mission.ready.checkout)
    const candidate = mission.candidates.at(-1), delivery = mission.delivery.at(-1)
    const result = candidate?.regression?.at(-1)
    return Boolean(result?.outcome === 'Pass' && result.recipe === revision && result.head === candidate.sha &&
      result.head === delivery?.head && result.pr === delivery.pr && !delivery.changed)
  } catch { return false }
}

export const roles = [
  'initiate', 'investigate', 'plan', 'implement',
  'review', 'pr', 'regression', 'complete',
]

// Lineup order is supplied by the provider-specific catalog, from premium
// to economical. Account availability is a separate list of exact IDs.
export function proposeModels(provider, lineup, available) {
  if (typeof provider !== 'string' || !provider.trim()) {
    throw new Error('A provider identifier is required.')
  }
  if (!Array.isArray(lineup) || lineup.some(id => typeof id !== 'string' || !id.trim()) ||
      new Set(lineup).size !== lineup.length) {
    throw new Error('Expected an ordered lineup of unique model identifiers.')
  }
  if (!Array.isArray(available) || available.some(id => typeof id !== 'string')) {
    throw new Error('Expected available model identifiers.')
  }

  const eligible = lineup.slice(1).filter(id => available.includes(id))
  if (!eligible.length) throw new Error('No eligible model is available.')
  const economical = eligible.at(-1)
  const strongest = eligible[0]
  const thirdRanked = eligible.find(id => lineup.indexOf(id) >= 2) ?? strongest
  const balancedRank = Math.max(1, lineup.length - 2)
  const balanced = eligible.find(id => lineup.indexOf(id) >= balancedRank) ?? strongest
  const defaults = {
    initiate: economical,
    investigate: strongest,
    plan: strongest,
    implement: thirdRanked,
    review: balanced,
    pr: economical,
    regression: balanced,
    complete: economical,
  }
  return Object.fromEntries(roles.map(role => [
    role, { provider, model: defaults[role] },
  ]))
}

// Explicit, conservative allowlists: a new model must be classified before use.
// Provider runtime identifiers differ even when the underlying models match.
const openai = [
  'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna',
]
const anthropic = [
  'claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5',
]

export const lineups = Object.freeze({
  openai,
  'openai-codex': openai,
  anthropic,
})

export function eligibleModels(provider) {
  return (typeof provider === 'string' && Object.hasOwn(lineups, provider) ? lineups[provider] : []).slice(1)
}

export function proposedChoices(provider, available) {
  return proposeModels(provider, Object.hasOwn(lineups, provider) ? lineups[provider] : [], available)
}

export function validateChoices(choices) {
  if (!choices || typeof choices !== 'object' || Array.isArray(choices)) {
    throw new Error('Model choices must contain all eight workflow roles.')
  }
  const unknown = Object.keys(choices).find(role => !roles.includes(role))
  if (unknown) throw new Error('Unknown model role: ' + unknown + '.')
  for (const role of roles) {
    const choice = choices[role]
    if (!choice || !eligibleModels(choice.provider).includes(choice.model)) {
      throw new Error('Invalid or ineligible model choice for ' + role + '.')
    }
  }
  return Object.fromEntries(roles.map(role => [role, {provider: choices[role].provider, model: choices[role].model}]))
}

export function candidatesFor(role, choice, available) {
  if (!roles.includes(role) || !choice || !eligibleModels(choice.provider).includes(choice.model)) {
    throw new Error('Invalid model choice for ' + role + '. Reopen Initiate model settings.')
  }
  const models = [choice.model, ...eligibleModels(choice.provider).filter(id => id !== choice.model)]
  return available === undefined ? models : models.filter(id => available.includes(id))
}

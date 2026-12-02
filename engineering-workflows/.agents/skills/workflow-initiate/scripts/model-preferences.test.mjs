import assert from 'node:assert/strict'
import { test } from 'node:test'
import { proposeModels, roles } from './model-preferences.mjs'

test('proposes all eight roles from an eligible provider lineup', () => {
  const lineup = ['premium', 'strong', 'third', 'balanced', 'economical']
  const preferences = proposeModels('example', lineup, lineup)
  assert.deepEqual(Object.keys(preferences), roles)
  assert.equal(preferences.plan.model, 'strong')
  assert.equal(preferences.investigate.model, 'strong')
  assert.equal(preferences.implement.model, 'third')
  assert.equal(preferences.review.model, 'balanced')
  assert.equal(preferences.regression.model, 'balanced')
  for (const role of ['initiate', 'pr', 'complete']) {
    assert.equal(preferences[role].model, 'economical')
  }
})

test('excludes premium and unknown identifiers even when preferred ranks are unavailable', () => {
  const lineup = ['premium', 'strong', 'third', 'economical']
  const preferences = proposeModels('example', lineup, ['premium', 'unknown', 'economical'])
  assert.ok(Object.values(preferences).every(choice => choice.model === 'economical'))
  assert.throws(() => proposeModels('example', lineup, ['premium']), /No eligible model/)
})

test('known provider lineups exclude premium and unknown tiers', async () => {
  const { proposedChoices, eligibleModels, candidatesFor, validateChoices } = await import('./model-preferences.mjs')
  const openai = ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']
  const choices = proposedChoices('openai-codex', openai)
  assert.equal(choices.plan.model, 'gpt-6.2-sol')
  assert.equal(choices.implement.model, 'gpt-6.1-terra')
  assert.equal(choices.review.model, 'gpt-6.1-terra')
  assert.equal(choices.complete.model, 'gpt-6-luna')
  assert.deepEqual(validateChoices(choices), choices)
  assert.deepEqual(candidatesFor('plan', choices.plan, openai.slice(2)), openai.slice(2))
  assert.deepEqual(candidatesFor('plan', choices.plan, [openai[0]]), [])
  assert.throws(() => proposedChoices('openai-codex', [openai[0]]), /No eligible/)
  const claude = ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']
  assert.deepEqual(eligibleModels('anthropic'), claude.slice(1))
  assert.equal(proposedChoices('anthropic', claude).plan.model, claude[1])
  assert.equal(proposedChoices('anthropic', claude).implement.model, claude[2])
  assert.equal(proposedChoices('anthropic', claude).review.model, claude[2])
  assert.equal(proposedChoices('anthropic', claude).complete.model, claude[3])
  assert.ok(Object.values(proposedChoices('anthropic', [claude[1]])).every(choice => choice.model === claude[1]))
  assert.throws(() => proposedChoices('anthropic', [claude[0]]), /No eligible/)
  assert.throws(() => validateChoices({...choices,plan:{provider:'anthropic',model:claude[0]}}), /plan/)
  assert.throws(() => validateChoices({...choices, plan: {provider: 'openai-codex', model: openai[0]}}), /plan/)
})

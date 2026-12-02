import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proposedChoices } from './model-preferences.mjs'
import { settingsPath } from './model-settings.mjs'
import { fileURLToPath } from 'node:url'

test('Initiate settings entry point handles legacy, confirmation, edit, reopen, cancellation and failed save', t => {
  const root = mkdtempSync(join(tmpdir(), 'ew-model-settings-'))
  t.after(() => rmSync(root, {recursive: true, force: true}))
  execFileSync('git', ['init', '-q', root])
  const script = fileURLToPath(new URL('./model-settings.mjs', import.meta.url))
  const cli = (command, args = [], input) => execFileSync(process.execPath, [script, command, root, ...args], {input, encoding:'utf8', stdio:['pipe','pipe','pipe']}).trim()
  assert.equal(cli('show'), 'null')
  const available = ['gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']
  const proposed = JSON.parse(cli('propose', ['openai-codex', ...available]))
  assert.deepEqual(proposed, proposedChoices('openai-codex', available))
  // Cancel before saving.
  assert.equal(cli('show'), 'null')
  cli('save', [], JSON.stringify(proposed))
  const edited = {...proposed, plan: {provider:'openai-codex', model:'gpt-6.1-terra'}}
  cli('save', [], JSON.stringify(edited))
  assert.deepEqual(JSON.parse(cli('show')), edited)
  assert.throws(() => cli('save', [], JSON.stringify({...edited, plan:{provider:'openai-codex',model:'gpt-6.2-astra'}})))
  assert.throws(() => cli('save', [], JSON.stringify({...edited,plan:{provider:['openai-codex'],model:'gpt-6.1-terra'}})), error => /plan/.test(error.stderr))
  assert.deepEqual(JSON.parse(cli('show')), edited)
  assert.throws(() => cli('guard',['plan','openai-codex','gpt-6.2-astra',...available]), error => /Relaunch/.test(error.stderr))
  assert.deepEqual(JSON.parse(cli('guard',['plan','openai-codex','gpt-6.1-terra',...available])).selected,edited.plan)
  const plan = ['plan','openai-codex']
  const preferred = proposed.plan.model
  const fallback = 'gpt-6.1-terra'
  cli('save', [], JSON.stringify(proposed))
  assert.throws(() => cli('guard',[...plan,fallback,...available]), /Command failed/)
  const confirmed = JSON.parse(cli('guard',[...plan,fallback,...available,'--failed',preferred]))
  assert.equal(confirmed.fallback,true)
  assert.deepEqual(confirmed.failedSelections,[preferred])
  assert.throws(() => cli('guard',[...plan,fallback,...available,'--failed','gpt-6.2-astra']), /Command failed/)
  assert.throws(() => cli('guard',[...plan,'gpt-6-luna',...available,'--failed',fallback,preferred]), /Command failed/)
  assert.throws(() => cli('guard',[...plan,'gpt-6.2-astra',...available,'--failed',preferred]), /Command failed/)
  assert.throws(() => cli('guard',[...plan,fallback]), /Command failed/)
  assert.equal(JSON.parse(cli('guard',[...plan,fallback,'--failed',preferred])).fallback,true)
  cli('save', [], JSON.stringify(edited))
  const path = settingsPath(root)
  const prior = readFileSync(path, 'utf8')
  mkdirSync(path + '.lock')
  assert.throws(() => cli('save', [], JSON.stringify(proposed)))
  assert.equal(readFileSync(path, 'utf8'), prior)
})

test('native discovery distinguishes sign-in, retry, unsupported, premium-only and unexpected failures', async () => {
  const {discoverModels} = await import('./model-settings.mjs')
  const provider = 'openai-codex'
  const responses = [
    {status:0,stdout:'No models available. Use /login to log into a provider'},
    {status:0,stdout:'provider model context\nopenai-codex gpt-6.2-sol 1M'},
    {status:0,stdout:'provider model context\nopenai-codex gpt-6.2-astra 1M'},
    {status:1,stderr:'Unknown option'},
    {status:1,stderr:'Unexpected runtime failure'},
  ]
  const discover = () => discoverModels('pi',provider,'.',() => responses.shift())
  assert.deepEqual(discover(),{status:'authentication-required'})
  // Operator performs native sign-in, then repeats discovery.
  assert.deepEqual(discover(),{status:'available',available:['gpt-6.2-sol']})
  assert.deepEqual(discover(),{status:'empty-eligible',available:[]})
  assert.deepEqual(discover(),{status:'unsupported'})
  assert.throws(discover,/discovery failed/)
  assert.deepEqual(discoverModels('opencode','anthropic','.',() => ({status:0,stdout:'anthropic/claude-sonnet-5-5\nanthropic/claude-haiku-5-5'})),{status:'available',available:['claude-sonnet-5-5','claude-haiku-5-5']})
})

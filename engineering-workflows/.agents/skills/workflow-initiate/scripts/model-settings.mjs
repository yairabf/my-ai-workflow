import { execFileSync, spawnSync } from 'node:child_process'
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { eligibleModels, proposedChoices, validateChoices, candidatesFor } from './model-preferences.mjs'

export function settingsPath(checkout) {
  const git = (...args) => execFileSync('git', ['-C', checkout, 'rev-parse', ...args], {encoding: 'utf8'}).trim()
  if (realpathSync(git('--show-toplevel')) !== realpathSync(checkout)) throw new Error('Use the checkout root.')
  return resolve(checkout, git('--git-path', 'ai-workflow-models.json'))
}

export function readChoices(checkout) {
  const path = settingsPath(checkout)
  try {
    if (!lstatSync(path).isFile()) throw new Error('Expected a regular settings file.')
    const saved = JSON.parse(readFileSync(path, 'utf8'))
    if (saved.schemaVersion !== 1) throw new Error('Unsupported model settings version.')
    return validateChoices(saved.choices)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw new Error('Cannot read model settings at ' + path + ': ' + error.message)
  }
}

export function saveChoices(checkout, choices) {
  choices = validateChoices(choices)
  const path = settingsPath(checkout)
  const lock = path + '.lock'
  mkdirSync(lock)
  try {
    if (lstatSync(path, {throwIfNoEntry: false}) && !lstatSync(path).isFile()) throw new Error('Expected a regular settings file.')
    const temporary = join(lock, 'settings.json')
    writeFileSync(temporary, JSON.stringify({schemaVersion: 1, choices}, null, 2) + '\n', {flag: 'wx', mode: 0o600})
    renameSync(temporary, path)
  } finally {
    rmSync(join(lock, 'settings.json'), {force: true})
    rmdirSync(lock)
  }
}

export function discoverModels(harness, provider, checkout, command = spawnSync) {
  const specs = {
    pi: ['pi', '--list-models'],
    opencode: ['opencode', '--pure', 'models', provider],
  }
  if (!Object.hasOwn(specs, harness)) return {status: 'unsupported'}
  const [binary, ...args] = specs[harness]
  const result = command(binary, args, {cwd: checkout, encoding: 'utf8', timeout: 30000})
  if (result.error?.code === 'ENOENT') return {status:'unsupported'}
  if (result.error) throw new Error('Model discovery failed: ' + result.error.code)
  const output = (result.stdout ?? '').replace(/\x1b\[[0-9;]*m/g, '')
  const diagnostic = output + '\n' + (result.stderr ?? '')
  if (/no models available.*(?:login|log in)|not authenticated|authentication required|not logged in/i.test(diagnostic))
    return {status:'authentication-required'}
  if (result.status !== 0) {
    if (/unknown (?:command|option)|not supported/i.test(diagnostic)) return {status:'unsupported'}
    throw new Error('Model discovery failed. Inspect the runtime diagnostics separately.')
  }
  const ids = harness === 'pi'
    ? output.split('\n').map(line => line.trim().split(/\s+/)).filter(parts => parts[0] === provider).map(parts => parts[1])
    : output.split('\n').map(line => line.trim()).filter(line => line.startsWith(provider + '/')).map(line => line.slice(provider.length + 1))
  const available = eligibleModels(provider).filter(id => ids.includes(id))
  return {status: available.length ? 'available' : 'empty-eligible', available}
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [command, target, provider, ...models] = process.argv.slice(2)
    if (command === 'show' && target) console.log(JSON.stringify(readChoices(target), null, 2))
    else if (command === 'save' && target) saveChoices(target, JSON.parse(readFileSync(0, 'utf8')))
    else if (command === 'discover' && target && provider && models.length === 1) console.log(JSON.stringify(discoverModels(provider, models[0], target)))
    else if (command === 'resolve' && target && provider) {
      const choice = readChoices(target)?.[provider]
      const candidates = candidatesFor(provider, choice, models.length ? models : undefined)
      if (!candidates.length) throw new Error('No eligible model is available for ' + provider + '. Sign in or change the project model choices, then resume.')
      console.log(JSON.stringify({requested:choice, candidates:candidates.map(model => ({provider:choice.provider,model}))}, null, 2))
    }
    else if (command === 'guard' && target && provider && models.length >= 2) {
      const choice = readChoices(target)?.[provider]
      const [currentProvider, currentModel, ...selection] = models
      const separator = selection.indexOf('--failed')
      const available = separator < 0 ? selection : selection.slice(0, separator)
      const failed = separator < 0 ? [] : selection.slice(separator + 1)
      const candidates = candidatesFor(provider, choice, available.length ? available : undefined)
      if (currentProvider !== choice.provider ||
          failed.some((id, index) => candidates[index] !== id) ||
          candidates[failed.length] !== currentModel)
        throw new Error('Current model is not the selected eligible candidate for ' + provider + '. Relaunch before role work.')
      console.log(JSON.stringify({requested:choice,selected:{provider:currentProvider,model:currentModel},fallback:choice.model !== currentModel,failedSelections:failed}))
    }
    else if (command === 'eligible' && provider) console.log(JSON.stringify(eligibleModels(provider)))
    else if (command === 'propose' && target && provider) console.log(JSON.stringify(proposedChoices(provider, models), null, 2))
    else throw new Error('Usage: model-settings.mjs show|save|eligible|propose|discover|resolve|guard CHECKOUT [PROVIDER or HARNESS] [MODEL_IDS or PROVIDER...]')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

import { readFileSync, writeFileSync, renameSync, mkdirSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { settingsPath } from './model-settings.mjs'

const path = checkout => join(dirname(settingsPath(checkout)), 'ai-workflow-regression.json')
const populated = value => typeof value === 'string' && Boolean(value.trim())
export function validateRecipe(recipe) {
  if (!recipe || !['runtime','dependencies','build','environment','readiness','fixtures','cleanup','ci'].every(key => populated(recipe[key])) ||
      (recipe.ciWorkflow !== undefined && !populated(recipe.ciWorkflow)) ||
      !Array.isArray(recipe.requirements) || !recipe.requirements.length ||
      !recipe.requirements.every(r => populated(r.id) && populated(r.command) && populated(r.expected)) ||
      new Set(recipe.requirements.map(r => r.id)).size !== recipe.requirements.length)
    throw new Error('Invalid regression recipe. Reopen Initiate and specify tests, smoke scenarios and environment.')
  return recipe
}
export function readRecipe(checkout) {
  const recipe = validateRecipe(JSON.parse(readFileSync(path(checkout), 'utf8')))
  return {recipe, revision: createHash('sha256').update(JSON.stringify(recipe)).digest('hex')}
}
export function saveRecipe(checkout, recipe) {
  validateRecipe(recipe)
  const target = path(checkout), lock = target + '.lock'
  mkdirSync(lock)
  try {
    writeFileSync(join(lock, 'recipe'), JSON.stringify(recipe, null, 2), {mode: 0o600, flag: 'wx'})
    renameSync(join(lock, 'recipe'), target)
  } finally { rmSync(lock, {recursive: true, force: true}) }
  return readRecipe(checkout)
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [command, checkout] = process.argv.slice(2)
    if (!['show','save'].includes(command)) throw new Error('Use show or save CHECKOUT.')
    console.log(JSON.stringify(command === 'save' ? saveRecipe(checkout, JSON.parse(readFileSync(0, 'utf8'))) : readRecipe(checkout)))
  } catch (error) { console.error('Regression preparation required: ' + error.message); process.exitCode = 1 }
}

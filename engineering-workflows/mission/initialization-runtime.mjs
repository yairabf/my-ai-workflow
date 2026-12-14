import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,lstatSync,mkdirSync,realpathSync,rmdirSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {manualPlanAction,approvalChoices,readApprovalSettings,saveApprovalSettings} from './approval-settings.mjs'
import {readChoices,saveChoices} from '../.agents/skills/workflow-initiate/scripts/model-settings.mjs'
import {readDeliverySettings,saveDeliverySettings} from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import {readRecipe,saveRecipe} from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'
import {containsPath,InputError,publish} from './store.mjs'

export function initializationDirectory(config) {
  const path = join(config.state,'project-initialization',String(config.projectId))
  let current = path
  while (!lstatSync(current,{throwIfNoEntry:false})) current = dirname(current)
  const physical = realpathSync(current)
  if (physical !== resolve(current) || !lstatSync(current).isDirectory() || containsPath(realpathSync(config.projectRoot), physical))
    throw invalid('Restore the trusted initialization directory outside the project root.')
  return path
}
const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const invalid = message => new InputError(message,'invalid_input')
const smoke = fileURLToPath(new URL('./initialization-smoke.mjs',import.meta.url))

export function authenticatedSmoke(config,choices) {
  try {
    return JSON.parse(execFileSync(process.execPath,[smoke],{encoding:'utf8',
      input:JSON.stringify({config,choices}),stdio:['pipe','pipe','pipe']}))
  } catch {
    throw invalid('Authenticated role smoke failed. Verify the registered Pi environment, provider login and model selections.')
  }
}

export function runtimeSnapshot(config,report) {
  const {checkout} = report.registration
  const root = initializationDirectory(config)
  function read(action) {
    try { return action() } catch { return null }
  }
  const models = read(() => readChoices(checkout))
  const settings = read(() => readDeliverySettings(checkout))
  const recipe = read(() => readRecipe(checkout))
  const permissions = read(() => approvalChoices({root:config.state},config.repository,config.projectId))
  const grants = read(() => readApprovalSettings({root:config.state},config.repository,config.projectId))
  const pin = {revision:config.packRevision,release:config.packRelease ?? null,adapter:config.adapter ?? 'registered-builder',
    image:config.image ?? null,piImage:config.piImage ?? null,reader:config.reader ?? null,authVolume:config.authVolume ?? null}
  const executionId = fingerprint([config.projectId,pin,models])
  const deliveryId = fingerprint([config.projectId,settings,recipe?.revision,grants,report.observedDefaultBranch])
  const evidencePath = join(root,'execution-'+executionId+'.json')
  const executionEvidence = existsSync(evidencePath) ? JSON.parse(readFileSync(evidencePath,'utf8')) : null
  const deliveryConfirmed = existsSync(join(root,'delivery-'+deliveryId+'.json'))
  return {models,settings,recipe,permissions,pin,executionId,deliveryId,executionEvidence,deliveryConfirmed,
    mergeMethod:'squash',readOnlyPlanning:config.adapter==='direct-docker-pi-planning'}
}

export function prepareRuntime(config,report,action,expected,value) {
  const directory = initializationDirectory(config)
  if (!action) {
    const runtime = runtimeSnapshot(config,report)
    return {runtime,settingsDigest:fingerprint([runtime.executionId,runtime.deliveryId])}
  }
  const lock = join(directory,'runtime.lock')
  try { mkdirSync(lock) } catch (error) {
    if (error.code !== 'EEXIST') throw error
    throw invalid('Runtime preparation is in progress. Retry after it finishes. After an interrupted process, verify it has stopped before clearing runtime.lock.')
  }
  try { return changeRuntime(config,report,action,expected,value,directory) }
  finally { rmdirSync(lock) }
}

function changeRuntime(config,report,action,expected,value,directory) {
  const runtime = runtimeSnapshot(config,report)
  const id = fingerprint([runtime.executionId,runtime.deliveryId])
  if (expected !== id) throw invalid('Runtime settings changed. Inspect the current settings before confirming.')
  if (action.startsWith('save-')) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('Provide the confirmed settings object.')
    const checkout = report.registration.checkout
    if (action === 'save-models') saveChoices(checkout,value)
    else if (action === 'save-delivery') saveDeliverySettings(checkout,value)
    else if (action === 'save-recipe') saveRecipe(checkout,value)
    else if (action === 'save-permissions') saveApprovalSettings({root:config.state},config.repository,value,config.projectId)
    else throw invalid('Unknown settings operation.')
    return {action:'Inspect and confirm the updated runtime settings.'}
  }
  if (action === 'install') {
    // Use the pin-checked installer in a child process to keep MCP stdout clean.
    const script = fileURLToPath(new URL('./initialization-install.mjs',import.meta.url))
    try { execFileSync(process.execPath,[script,report.registration.checkout,config.packRevision],{stdio:'pipe'}) }
    catch { throw invalid('The pinned installer could not prepare this checkout. Inspect installation conflicts and restore the selected revision.') }
    return {action:'Inspect the installed workflow and confirm the updated runtime settings.'}
  }
  if (action === 'confirm-execution') {
    if (!report.execution.ready || !runtime.models) throw invalid('Resolve execution readiness gaps before the authenticated role smoke.')
    if (!runtime.executionEvidence) {
      const evidence = authenticatedSmoke(config,runtime.models)
      publish(directory,'execution-'+runtime.executionId+'.json',JSON.stringify(evidence))
    }
  } else if (action === 'confirm-delivery') {
    if (!report.delivery.ready || !runtime.permissions) throw invalid('Resolve delivery, approval and regression settings through Initiate.')
    publish(directory,'delivery-'+runtime.deliveryId+'.json',JSON.stringify({permissions:runtime.permissions,mergeMethod:runtime.mergeMethod}))
  } else throw invalid('Unknown runtime preparation action.')
  return {runtime:runtimeSnapshot(config,report),settingsDigest:id,readiness:report}
}

export function initializationGaps(config,report,planning) {
  const runtime = runtimeSnapshot(config,report)
  const gaps = [...report.knowledge.missing,...report.execution.missing]
  if (!runtime.executionEvidence) gaps.push({input:'authenticated role smoke',action:'Confirm execution through initialize_project.'})
  if (planning && runtime.permissions?.plan !== false) gaps.push({input:'plan approval',action:manualPlanAction})
  if (!planning) {
    gaps.push(...report.delivery.missing)
    if (!runtime.deliveryConfirmed) gaps.push({input:'delivery confirmation',action:'Confirm delivery through initialize_project.'})
  }
  return gaps
}

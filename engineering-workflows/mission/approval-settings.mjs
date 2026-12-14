import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import {acquireProcessLock} from './process-lock.mjs'
import { InputError } from './store.mjs'
import { join } from 'node:path'

export const manualPlanAction = 'Set plan approval to manual for direct Pi planning.'

const gates = ['plan', 'merge']
const token = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)

function settingsFile(store, repository, projectId) {
  if (!/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/.test(repository)) throw new Error('Invalid project identity.')
  if (projectId !== undefined && (!Number.isSafeInteger(projectId) || projectId <= 0))
    throw new InputError('Invalid resolved project ID.')
  return join(store.root, projectId === undefined ? 'approval-' + encodeURIComponent(repository) + '.json' :
    'approval-project-' + projectId + '.json')
}

export function readApprovalSettings(store, repository, projectId) {
  const path = settingsFile(store, repository, projectId)
  try {
    if (!lstatSync(path).isFile()) throw new Error('Expected a regular settings file.')
    const settings = JSON.parse(readFileSync(path, 'utf8'))
    if (settings.version !== 1 || gates.some(gate =>
      !(settings[gate] == null || token(settings[gate]))))
      throw new Error('Invalid approval settings.')
    return {plan: settings.plan ?? null, merge: settings.merge ?? null}
  } catch (error) {
    if (error.code === 'ENOENT') return {plan: null, merge: null}
    throw new InputError('Cannot read approval settings at ' + path + ': ' + error.message)
  }
}

export function withApprovalLock(store, repository, action, projectId) {
  const lock = settingsFile(store, repository, projectId) + '.lock'
  const release = acquireProcessLock(lock)
  if (!release) throw new InputError('Approval settings are locked at ' + lock + '. Check the active operation before retrying.')
  let temporary
  try {
    temporary = mkdtempSync(lock+'.stage-')
    return action(temporary)
  } finally {
    try { if (temporary) rmSync(temporary,{recursive:true,force:true}) }
    finally { release() }
  }
}

export function saveApprovalSettings(store, repository, choices, projectId) {
  if (!choices || Object.keys(choices).length !== 2 || gates.some(gate => typeof choices[gate] !== 'boolean'))
    throw new InputError('Expected boolean plan and merge choices.')
  const path = settingsFile(store, repository, projectId)
  return withApprovalLock(store, repository, lock => {
    const previous = readApprovalSettings(store, repository, projectId)
    const settings = {version: 1}
    for (const gate of gates) settings[gate] = choices[gate] ? previous[gate] ?? randomUUID() : null
    const temporary = join(lock, 'settings.json')
    writeFileSync(temporary, JSON.stringify(settings) + '\n', {flag: 'wx', mode: 0o600, flush: true})
    renameSync(temporary, path)
    return {plan: choices.plan, merge: choices.merge}
  }, projectId)
}

export function approvalChoices(store, repository, projectId) {
  const settings = readApprovalSettings(store, repository, projectId)
  return {plan: Boolean(settings.plan), merge: Boolean(settings.merge)}
}

// A grant is an uninterrupted generation of permission, not a boolean snapshot.
export function effectiveApproval(store, mission, gate) {
  try {
    const current = readApprovalSettings(store, mission.repository, mission.projectId)[gate]
    const captured = mission.approvalGrants?.[gate]
    if (captured != null && !token(captured)) return {allowed: false, reason: 'Invalid captured approval grant. Inspect the saved mission state.'}
    if (!token(captured)) return { allowed: false, reason: mission.approvalGrants?.problem ??
      'Human decision required: no grant at mission start.' }
    if (current !== captured) return { allowed: false, reason: 'Human decision required: the original grant was revoked.' }
    return { allowed: true, grant: captured }
  } catch (error) {
    return { allowed: false, reason: error.message }
  }
}

export function captureApprovalSettings(store, repository, projectId) {
  try {
    return readApprovalSettings(store, repository, projectId)
  } catch (error) {
    return {plan: null, merge: null, problem: error.message}
  }
}


// A remote project name can be reused. No automatic gate may use a captured
// grant unless the current GitHub repository still has the captured stable ID.
export function resolvedApprovalProject(mission, gh = (...args) => execFileSync('gh', args, {
  encoding:'utf8', stdio:['ignore','pipe','pipe'], env:{...process.env,GH_PROMPT_DISABLED:'1'},
}).trim()) {
  if (!Number.isSafeInteger(mission.projectId) || mission.projectId <= 0)
    return {allowed:false, reason:'Human decision required: no resolved repository ID at mission start.'}
  try {
    const project = JSON.parse(gh('api','repos/' + mission.repository,'--hostname','github.com','--jq','{id,full_name}'))
    if (project.id !== mission.projectId || project.full_name?.toLowerCase() !== mission.repository)
      return {allowed:false, operational:true, reason:'Repository identity changed: verify the registered GitHub project before automatic approval.'}
    return {allowed:true}
  } catch {
    return {allowed:false, operational:true, reason:'Cannot verify the resolved GitHub repository identity; check registered writer access before automatic approval.'}
  }
}

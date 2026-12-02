import { InputError } from '../mission/store.mjs'
import { isAdvisory } from './advisory.mjs'

export function parseVerificationChecks(value) {
  let names
  try { names = JSON.parse(value) } catch { throw new InputError('Verification checks must be a JSON array of exact check names.') }
  if (!Array.isArray(names) || !names.length || new Set(names).size !== names.length ||
      names.some(name => typeof name !== 'string' || !name.trim() || name !== name.trim() ||
        isAdvisory({name}) || name === 'Verify (project CI or setup required)'))
    throw new InputError('Name the actual project verification checks, not advisory or setup placeholder jobs.')
  return names
}

export function verificationPassed(checks, names) {
  if (!Array.isArray(checks) || !Array.isArray(names) || !names.length) return false
  try { parseVerificationChecks(JSON.stringify(names)) } catch { return false }
  return names.every(name => {
    const matches = checks.filter(check => (check.name ?? check.context) === name)
    return matches.length && matches.every(check => (check.conclusion || check.state || check.status) === 'SUCCESS')
  })
}

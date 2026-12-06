import { digest } from '../mission/store.mjs'
import { isAdvisory } from './advisory.mjs'

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]))
  return value
}

export function checkEvidence(head, checks, required, policy) {
  const sorted = records => records.map(record => JSON.stringify(canonical(record))).sort()
  return digest(JSON.stringify([head, Array.isArray(checks) ? sorted(checks.filter(c => !isAdvisory(c))) : null,
    Array.isArray(required) ? sorted(required) : null, canonical(policy)]))
}

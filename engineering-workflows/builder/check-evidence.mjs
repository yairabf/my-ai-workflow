import { evaluateCI, requiredCheckFailed } from '../.agents/skills/workflow-pr/scripts/delivery-gates.mjs'
import { verificationPassed } from './verification.mjs'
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

// gh pr checks uses exit 1 for failures and 8 for pending checks, even
// when it has returned a complete JSON observation.
export function requiredChecks(gh, repo, pr, branch, base) {
  let output
  try { output = gh('pr', 'checks', pr, '--repo', repo, '--required', '--json', 'name,state,bucket') }
  catch (error) {
    // gh reports a successful lookup with no required checks on stderr.
    if (branch && error.status === 1 && !error.stdout?.trim() &&
        error.stderr?.trim() === `no required checks reported on the '${branch}' branch`) {
      // An unreported check may still be required by base branch protection.
      const path = 'repos/' + repo
      const ref = encodeURIComponent(base)
      const target = JSON.parse(gh('api', path + '/branches/' + ref))
      const rules = JSON.parse(gh('api', '--paginate', '--slurp', path + '/rules/branches/' + ref + '?per_page=100'))
      if (target.name === base && target.protected === false &&
          Array.isArray(rules) && rules.length && rules.every(page => Array.isArray(page) && !page.length)) return []
      throw new Error('Cannot confirm an unprotected base with no active rules. Refresh host required checks.')
    }
    if (![1, 8].includes(error.status) || !error.stdout?.trim()) throw new Error('Host required-check observation unavailable. Check repository access and CI configuration.')
    output = error.stdout
  }
  let records
  try { records = JSON.parse(output) } catch { throw new Error('Host required-check observation is not valid JSON. Refresh CI evidence.') }
  if (!Array.isArray(records) || records.some(c => !c?.name || !c.state || !['pass','fail','pending','skipping','cancel'].includes(c.bucket)))
    throw new Error('Invalid host required-check observation. Refresh CI evidence.')
  return records
}

export function verificationObservation(checks, required, names, policy) {
  // Legacy projects without named checks have informational CI only;
  // readiness still requires an explicit disposition naming verification jobs.
  const legacy = !policy && !names
  const inferred = legacy && Array.isArray(checks) ? checks.filter(c => !isAdvisory(c) &&
    (c.conclusion || c.state || c.status) === 'SUCCESS').map(c => c.name ?? c.context) : names
  const ci = evaluateCI(checks, inferred)
  if (legacy) return {ci:ci === 'Unavailable' ? 'Pending' : ci, failure:false}
  if (policy?.ci.mode === 'non-blocking') return {ci, failure:false}
  if (!Array.isArray(required)) throw new Error('Host required-check observation unavailable. Refresh CI evidence.')
  const requiredNames = [...(names ?? []), ...required.map(c => c.name)]
  const failure = requiredCheckFailed(checks, requiredNames) || required.some(c => ['fail','cancel'].includes(c.bucket))
  if (failure) return {ci:'Failed', failure}
  if (ci === 'Failed') throw new Error('CI failed outside configured or host-required checks. Confirm project CI policy before proceeding.')
  if (required.some(c => c.bucket === 'skipping' || c.bucket === 'pass' && c.state !== 'SUCCESS'))
    throw new Error('Host required checks did not report SUCCESS. Confirm required CI configuration.')
  if (ci === 'Unavailable') throw new Error('CI rollup unavailable. Restore current check observations before proceeding.')
  const passed = ci === 'Passed' && verificationPassed(checks, names) &&
    (policy || required.length > 0) && required.every(c => c.bucket === 'pass' && c.state === 'SUCCESS')
  return {ci:passed ? 'Passed' : 'Pending', failure:false}
}

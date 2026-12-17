import { ExternalRecovery } from '../mission/recovery-state.mjs'
import { checkName, checkResult, evaluateCI, requiredCheckFailed } from '../.agents/skills/workflow-pr/scripts/delivery-gates.mjs'
import { verificationPassed } from './verification.mjs'
import { digest } from '../mission/store.mjs'
import { isAdvisory } from './advisory.mjs'

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]))
  return value
}

export function checkEvidence(head, checks, required, policy, includeAdvisory = false) {
  const sorted = records => records.map(record => JSON.stringify(canonical(record))).sort()
  return digest(JSON.stringify([head, Array.isArray(checks) ? sorted(includeAdvisory ? checks : checks.filter(c => !isAdvisory(c))) : null,
    Array.isArray(required) ? sorted(required) : null, canonical(policy)]))
}

export function deliveryFailureEvidence({head,checks,required,policy,requiredFailure,hostPolicyDigest,blockingEvidence}) {
  const requiredNames = [...(policy?.ci.checks ?? []), ...(required ?? []).map(item=>item.name)]
  const failedRollup = requiredFailure ? (checks ?? []).filter(check=>requiredCheckFailed([check],requiredNames)) : []
  const failedRequired = requiredFailure ? (required ?? []).filter(check=>['fail','cancel'].includes(check.bucket)) : []
  const failedChecks = [...new Set([...failedRollup.map(checkName),...failedRequired.map(check=>check.name)])].sort()
  const failed = failedChecks.map(name=>({
    name, results:[...new Set([
      ...failedRollup.filter(check=>checkName(check) === name).map(checkResult),
      ...failedRequired.filter(check=>check.name === name).map(check=>check.state),
    ])].sort(),
  }))
  if (!failed.length && !blockingEvidence) return null
  // The logical failure uses check names and the blocking findings. The
  // separate run digest limits a verdict to the concrete failed CI runs.
  return {id:digest(JSON.stringify([head,failed,blockingEvidence,failed.length ? hostPolicyDigest : null])),
    checks:failed, blockingEvidence,
    ...(failed.length && {
      runEvidence:checkEvidence(head,failedRollup,failedRequired),
      ...(policy?.ci && {legacyRunEvidence:checkEvidence(head,failedRollup,failedRequired,
        {mode:policy.ci.mode,checks:policy.ci.checks})}),
    })}
}

// gh pr checks uses exit 1 for failures and 8 for pending checks, even
// when it has returned a complete JSON observation.
export function requiredChecks(gh, repo, pr) {
  let output
  try { output = gh('pr', 'checks', pr, '--repo', repo, '--required', '--json', 'name,state,bucket,link,startedAt,completedAt') }
  catch (error) {
    if (error instanceof ExternalRecovery) throw error
    if (![1, 8].includes(error.status) || !error.stdout?.trim()) throw new Error('Host required-check observation unavailable. Check repository access and CI configuration.')
    output = error.stdout
  }
  let records
  try { records = JSON.parse(output) } catch { throw new Error('Host required-check observation is not valid JSON. Refresh CI evidence.') }
  if (!Array.isArray(records) || records.some(c => !c?.name || !c.state || !['pass','fail','pending','skipping','cancel'].includes(c.bucket)))
    throw new Error('Invalid host required-check observation. Refresh CI evidence.')
  return records
}

// The CLI can report zero check records while the base still requires checks
// that have not appeared. Resolve the active requirements independently.
export function currentRequiredChecks(gh, repo, pr, branch, base) {
  const path = 'repos/' + repo
  const ref = encodeURIComponent(base)
  const target = JSON.parse(gh('api', path + '/branches/' + ref))
  const pages = JSON.parse(gh('api', '--paginate', '--slurp', path + '/rules/branches/' + ref + '?per_page=100'))
  if (target?.name !== base || typeof target.protected !== 'boolean' ||
      !Array.isArray(pages) || !pages.length || !pages.every(Array.isArray) ||
      pages.flat().some(rule => typeof rule?.type !== 'string' || !rule.type.trim()))
    throw new Error('Cannot verify the active branch rules. Refresh host required checks.')
  const rules = pages.flat().filter(rule => rule.type === 'required_status_checks')
  const checks = rules.flatMap(rule => {
    if (!Array.isArray(rule.parameters?.required_status_checks)) throw new Error('Incomplete required status check rule.')
    return rule.parameters.required_status_checks.map(check => check.context)
  })
  let protection = null
  if (target.protected) {
    try {
      protection = JSON.parse(gh('api', path + '/branches/' + ref + '/protection'))
      if (typeof protection?.url !== 'string' || !protection.url)
        throw new Error('Incomplete branch protection.')
      const required = protection.required_status_checks
      if (required != null) {
        const {contexts, checks: integrations} = required
        if ((contexts !== undefined && !Array.isArray(contexts)) ||
            (integrations !== undefined && !Array.isArray(integrations)) ||
            (contexts === undefined && integrations === undefined)) throw new Error('Incomplete branch protection.')
        checks.push(...(contexts ?? []), ...(integrations ?? []).map(check => check?.context))
      }
    } catch (error) {
      if (error instanceof ExternalRecovery) throw error
      if (error.status !== 1 || !/Branch not protected \(HTTP 404\)/.test(error.stderr ?? ''))
        throw new Error('Classic branch protection unavailable. Refresh host required checks.')
    }
  }
  if (checks.some(name => typeof name !== 'string' || !name)) throw new Error('Invalid required check context.')
  const cli = (...args) => {
    try { return gh(...args) }
    catch (error) {
      if (error.status === 1 && !error.stdout?.trim() &&
          error.stderr?.trim() === `no required checks reported on the '${branch}' branch`) return '[]'
      throw error
    }
  }
  const observed = requiredChecks(cli, repo, pr)
  for (const name of new Set(checks)) {
    if (!observed.some(check => check.name === name)) observed.push({name, state:'PENDING', bucket:'pending'})
  }
  return {checks:observed, policyDigest:digest(JSON.stringify(canonical([pages.flat(),protection])))}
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

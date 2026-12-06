const failed = ['FAILURE','ERROR','CANCELLED','TIMED_OUT','ACTION_REQUIRED','STALE','STARTUP_FAILURE']
export const checkName = check => check.name ?? check.context
export const checkResult = check => check.conclusion || check.state || check.status
export const reviewCheck = check => checkName(check) === 'OpenCodeReview (advisory)'

export function requiredCheckEvidence(checks, names) {
  if (!Array.isArray(names)) return ['Required checks: unavailable']
  return names.map(name => {
    if (!Array.isArray(checks)) return name+': unavailable'
    const matches = checks.filter(check => !reviewCheck(check) && checkName(check) === name)
    return name+': '+(matches.length ? matches.map(checkResult).join(', ') : 'missing')
  })
}

export function requiredCheckFailed(checks, names) {
  return Array.isArray(checks) && Array.isArray(names) && checks.some(check =>
    !reviewCheck(check) && names.includes(checkName(check)) && failed.includes(checkResult(check)))
}

export function evaluateCI(checks, names) {
  if (!Array.isArray(checks)) return 'Unavailable'
  const jobs = checks.filter(check => !reviewCheck(check))
  if (jobs.some(check => failed.includes(checkResult(check)))) return 'Failed'
  if (!Array.isArray(names) || !names.length) return 'Pending'
  const verified = names.every(name => {
    const matches = jobs.filter(check => checkName(check) === name)
    return matches.length && matches.every(check => checkResult(check) === 'SUCCESS')
  })
  return verified && jobs.every(check => ['SUCCESS','SKIPPED','NEUTRAL'].includes(checkResult(check))) ? 'Passed' : 'Pending'
}

export function ready(policy, ci, advisory) {
  return (policy?.ci.mode === 'non-blocking' || ci === 'Passed') &&
    (policy && policy.review !== 'blocking' || advisory === 'Resolved')
}

// The caller supplies observations collected outside the Regression session.
export function corroborationMismatch(result, evidence, receipt) {
  if (!receipt || receipt.head !== evidence.head || receipt.artifact !== evidence.artifact ||
      receipt.environment !== evidence.environment || receipt.cleaned !== true || receipt.clean !== true ||
      typeof receipt.sessionId !== 'string' || result.source !== 'Local') return 'receipt identity or cleanup mismatch'
  const attempts = receipt.commands?.filter(entry => entry.command === result.command) ?? []
  if (!attempts.length) return 'command mismatch or missing execution'
  const identified = attempts.filter(entry => entry.sessionId === receipt.sessionId && entry.sourceHead === receipt.head && entry.finalHead === receipt.head)
  if (!identified.length) return 'execution identity mismatch'
  const exited = identified.filter(entry => entry.exit === result.exit)
  if (!exited.length) return 'exit status mismatch'
  const matching = exited.filter(entry => typeof entry.output === 'string' &&
    (result.observed === '' ? entry.output === '' : entry.output.includes(result.observed)))
  if (!matching.length) return 'output excerpt mismatch'
  if (matching.length < (result.status === 'Failed' ? 2 : 1)) return 'missing repeated execution'
  return null
}

export function corroborates(result, evidence, receipt) {
  return corroborationMismatch(result, evidence, receipt) === null
}

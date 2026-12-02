// The caller supplies observations collected outside the Regression session.
export function corroborates(result, evidence, receipt) {
  if (!receipt || receipt.head !== evidence.head || receipt.artifact !== evidence.artifact ||
      receipt.environment !== evidence.environment || receipt.cleaned !== true) return false
  const attempts = receipt.commands?.filter(entry => entry.command === result.command) ?? []
  const matching = attempts.filter(entry => entry.sourceHead === receipt.head && entry.exit === result.exit &&
    typeof entry.output === 'string' && entry.output.includes(result.observed))
  return result.source === 'Local' && receipt.clean === true &&
    matching.length >= (result.status === 'Failed' ? 2 : 1)
}

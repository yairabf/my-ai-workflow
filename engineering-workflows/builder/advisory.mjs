import { ExternalRecovery } from '../mission/recovery-state.mjs'
import { digest } from '../mission/store.mjs'
import { advisoryEvidence, isAdvisory } from '../.agents/skills/workflow-pr/scripts/advisory-evidence.mjs'

export {advisoryEvidence,isAdvisory}

export function blockingReviewEvidence(observed, mode) {
  if (mode !== 'blocking' || !observed) return null
  const threads = observed.threads.filter(thread=>!thread.isResolved)
    .map(({id,isOutdated,viewerCanResolve})=>({id,isOutdated,viewerCanResolve}))
  if (!observed.findings.length && !threads.length) return null
  const fingerprints = rows=>rows.map(row=>digest(JSON.stringify(row))).sort()
  return digest(JSON.stringify([
    fingerprints(observed.findings),
    fingerprints(observed.summaryRuns ?? []),
    fingerprints(threads),
  ]))
}

export function observeDeliveryAdvisory(gh, repository, pr, head, checks, mode) {
  if (mode === 'skip') return null
  try {
    return advisoryEvidence(gh, repository, pr, head, checks)
  } catch (error) {
    if (mode !== 'advisory' || error instanceof ExternalRecovery) throw error
    return null
  }
}

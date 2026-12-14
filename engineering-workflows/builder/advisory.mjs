import { ExternalRecovery } from '../mission/recovery-state.mjs'
import { advisoryEvidence, isAdvisory } from '../.agents/skills/workflow-pr/scripts/advisory-evidence.mjs'

export {advisoryEvidence,isAdvisory}

export function observeDeliveryAdvisory(gh, repository, pr, head, checks, mode) {
  if (mode === 'skip') return null
  try {
    return advisoryEvidence(gh, repository, pr, head, checks)
  } catch (error) {
    if (mode !== 'advisory' || error instanceof ExternalRecovery) throw error
    return null
  }
}

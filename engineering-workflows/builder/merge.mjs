import { checkEvidence } from './check-evidence.mjs'
import { requireNoUncertainResolution } from './thread-resolution.mjs'
import { manualMergeAllowed } from '../mission/merge-decision.mjs'
import { currentRegression } from '../mission/regression.mjs'
import { readDeliverySettings, confirmedConnection } from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import { ready } from '../.agents/skills/workflow-pr/scripts/delivery-gates.mjs'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { digest } from '../mission/store.mjs'
import { join } from 'node:path'
import { effectiveApproval, withApprovalLock, resolvedApprovalProject } from '../mission/approval-settings.mjs'
import { advisoryEvidence, isAdvisory } from './advisory.mjs'
import { verificationPassed } from './verification.mjs'

const fields = 'url,state,baseRefName,headRefName,headRefOid,headRepositoryOwner,headRepository,isCrossRepository,isDraft,mergeStateStatus,statusCheckRollup,mergedAt,mergeCommit'
const host = (...args) => execFileSync('gh', args, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: {...process.env, GH_PROMPT_DISABLED: '1', GH_HOST: 'github.com'},
}).trim()

function identity(mission, delivery, candidate, live) {
  const [owner, repo] = mission.repository.split('/')
  return live.url === delivery.pr &&
    live.baseRefName === mission.ready.base && live.headRefName === candidate.branch &&
    live.isCrossRepository === false && live.headRepositoryOwner?.login?.toLowerCase() === owner &&
    live.headRepository?.name?.toLowerCase() === repo && live.headRefOid === candidate.sha
}

export class ChangedMergeHead extends Error {
  constructor(live) {
    super('PR head changed. Fresh review required.')
    this.head = live.headRefOid
  }
}

function requireIdentity(mission, delivery, candidate, live) {
  if (identity(mission, delivery, candidate, live)) return
  if (identity(mission, delivery, {...candidate, sha: live.headRefOid}, live) &&
      /^[a-f0-9]{40,64}$/.test(live.headRefOid ?? '') && live.state === 'OPEN') throw new ChangedMergeHead(live)
  throw new Error('PR identity changed. Refresh delivery for fresh review.')
}

function confirmed(live) {
  return live.state === 'MERGED' && Boolean(live.mergedAt) && /^[a-f0-9]{40,64}$/.test(live.mergeCommit?.oid ?? '')
}

const result = check => check.conclusion || check.state || check.status
function passing(live, required, verificationChecks, configured = false) {
  const checks = live.statusCheckRollup?.filter(c => !isAdvisory(c))
  return live.state === 'OPEN' && !live.isDraft && live.mergeStateStatus === 'CLEAN' &&
    verificationPassed(checks, verificationChecks) &&
    checks.every(c => ['SUCCESS','SKIPPED','NEUTRAL'].includes(result(c))) &&
    Array.isArray(required) && (configured || required.length > 0) && required.every(c => c.bucket === 'pass' && c.state === 'SUCCESS')
}

function attemptPath(store, mission, delivery) {
  return join(store.root, mission.file + '-merge-' + digest((mission.startedRevision ?? 'legacy') + ':' + delivery.pr + ':' + delivery.head) + '.json')
}

export function hasMergeAttempt(store, mission) {
  const delivery = mission.delivery.at(-1)
  return Boolean(delivery && existsSync(attemptPath(store, mission, delivery)))
}

// This runs in the trusted writer. Roles never receive host credentials or a
// merge tool, and the host enforces the exact head and normal protections.
export function mergeReviewedPR(store, saved, gh = host) {
  requireNoUncertainResolution(store)
  const {mission, revision} = saved
  const delivery = mission.delivery.at(-1)
  const candidate = mission.candidates.at(-1)
  const policy = mission.ready.checkout ? readDeliverySettings(mission.ready.checkout) : null
  if (policy && (policy.connection !== 'cli' || policy.repository.toLowerCase() !== mission.repository ||
      policy.base !== mission.ready.base || !confirmedConnection(mission.ready.checkout,policy)))
    throw new Error('Manual delivery required. Confirm connection and destination in Initiate.')
  if (mission.stage !== 'delivered' || !delivery || delivery.changed ||
      !ready(policy,delivery.ci,delivery.advisory) ||
      candidate?.sha !== delivery.head || candidate.reviews.at(-1)?.verdict !== 'Pass')
    throw new Error('Waiting for a passing delivery of the independently reviewed head.')
  if (!currentRegression(mission)) throw new Error('Current passing regression evidence required before merge.')
  const observe = () => JSON.parse(gh('pr', 'view', delivery.pr, '--repo', mission.repository, '--json', fields))
  const path = attemptPath(store, mission, delivery)
  const readAttempt = () => existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
  const outcomePath = path + '.confirmed.json'
  const finish = live => {
    const attempt = readAttempt()
    if (!attempt) return {live, authority: 'Human merge observed'}
    if (!existsSync(outcomePath))
      return {live, authority: 'Merge observed; attribution uncertain after ' + attempt.authority + ' request'}
    const outcome = JSON.parse(readFileSync(outcomePath, 'utf8'))
    if (outcome.head !== candidate.sha || outcome.pr !== delivery.pr ||
        outcome.revision !== attempt.revision || outcome.authority !== attempt.authority ||
        outcome.projectId !== mission.projectId ||
        outcome.mergeCommit !== live.mergeCommit.oid)
      throw new Error('Recorded merge outcome differs from the live host. Inspect it before completing.')
    return {live, authority: attempt.authority}
  }
  if (mission.projectId !== undefined) {
    const project = resolvedApprovalProject(mission, gh)
    if (!project.allowed) throw new Error(project.reason)
  }
  let live = observe()
  requireIdentity(mission, delivery, candidate, live)
  if (confirmed(live)) return finish(live)
  return withApprovalLock(store, mission.repository, () => {
    const manual = manualMergeAllowed(store, mission, revision)
    const decision = effectiveApproval(store, mission, 'merge')
    if (!manual && !decision.allowed) throw new Error(decision.reason + ' Waiting for confirmed human merge.')
    if (!manual && mission.failedRepairs >= 2) throw new Error('Automatic repair budget exhausted. Human merge decision required.')
    if (readAttempt()) throw new Error('Prior merge request is not confirmed. Inspect the live PR before proceeding manually.')
    const required = policy?.ci.mode === 'non-blocking' ? null : JSON.parse(gh('pr', 'checks', delivery.pr, '--repo', mission.repository, '--required', '--json', 'name,state,bucket'))
    live = observe()
    requireIdentity(mission, delivery, candidate, live)
    if (!policy && !delivery.verificationChecks?.length) throw new Error('Project verification check names are missing. Record the expected verification jobs before advance merge.')
    const checksReady = policy?.ci.mode === 'non-blocking'
      ? live.state === 'OPEN' && !live.isDraft
      : passing(live, required, policy ? policy.ci.checks : delivery.verificationChecks, Boolean(policy))
    if (!checksReady) throw new Error('Live required checks, review or branch protections are not ready for merge.')
    if (!policy || policy.review === 'blocking') {
      if (!delivery.advisoryEvidence) throw new Error('Advisory disposition has no live evidence fingerprint. Refresh delivery and record a current disposition.')
      const advisory = advisoryEvidence(gh, mission.repository, delivery.pr, candidate.sha, live.statusCheckRollup)
      if (!advisory.ready || advisory.fingerprint !== delivery.advisoryEvidence ||
          (policy && !advisory.completedReview))
        throw new Error('Advisory evidence changed. Refresh delivery and record a current disposition.')
    }
    if (delivery.verificationEvidence !== checkEvidence(candidate.sha, live.statusCheckRollup, required, policy))
      throw new Error('Required verification evidence changed or missing. Refresh delivery and renew authorization.')
    const project = resolvedApprovalProject(mission, gh)
    if (!project.allowed) throw new Error(project.reason)
    if (policy && (JSON.stringify(readDeliverySettings(mission.ready.checkout)) !== JSON.stringify(policy) || !confirmedConnection(mission.ready.checkout,policy)))
      throw new Error('Delivery settings changed. Refresh before merging.')
    if (store.revisions()[0] !== revision) throw new Error('Mission revision changed before merge. Resume first.')
    if (manual && !manualMergeAllowed(store, mission, revision)) throw new Error('Manual merge decision is stale.')
    const authority = manual ? 'Human exact-head decision' : 'Advance project grant ' + decision.grant
    writeFileSync(path, JSON.stringify({authority, revision, mission: mission.file, repository: mission.repository,
      base: mission.ready.base, projectId: mission.projectId, pr: delivery.pr, head: candidate.sha}), {flag: 'wx', mode: 0o600, flush: true})
    try {
      gh('pr', 'merge', delivery.pr, '--repo', mission.repository, '--match-head-commit', candidate.sha, '--squash')
    } catch {
      // The host may have accepted the request before the response was lost.
      live = observe()
      requireIdentity(mission, delivery, candidate, live)
      if (confirmed(live)) return finish(live)
      throw new Error('Merge refused or outcome uncertain. Check the live PR; no automatic retry will be issued.')
    }
    live = observe()
    requireIdentity(mission, delivery, candidate, live)
    if (!confirmed(live))
      throw new Error('Merge not yet confirmed. Resume Complete to reconcile the host result.')
    // Only a successful request followed by this exact observed host merge
    // establishes attribution. A lost/refused response remains uncertain.
    writeFileSync(outcomePath, JSON.stringify({authority, revision, projectId: mission.projectId, pr: delivery.pr,
      head: candidate.sha, mergeCommit: live.mergeCommit.oid}), {flag: 'wx', mode: 0o600, flush: true})
    return finish(live)
  }, mission.projectId)
}

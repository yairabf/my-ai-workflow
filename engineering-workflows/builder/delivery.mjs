import { requireNative } from '../mission/external-restriction.mjs'
import { issueUrl } from '../builder-project.mjs'
import { checkEvidence, currentRequiredChecks, deliveryFailureEvidence, requiredChecks, verificationObservation } from './check-evidence.mjs'
import { resolveVerifiedThreads, requireNoUncertainResolution, uncertainResolutions, reconcileResolution, resolutionJournal } from './thread-resolution.mjs'
import { deliveryConfiguration } from '../mission/merge-decision.mjs'
import { confirmedConnection, deliveryEligibility } from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import { ready, requiredCheckEvidence } from '../.agents/skills/workflow-pr/scripts/delivery-gates.mjs'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { deliveryDiagnosisAllowed, field, matchesDeliveryDiagnosis, matchesTicket, observedBlockingFindings } from '../mission/transitions.mjs'
import { digest } from '../mission/store.mjs'
import { join } from 'node:path'
import { advisoryEvidence, blockingReviewEvidence, observeDeliveryAdvisory } from './advisory.mjs'
import { parseVerificationChecks } from './verification.mjs'

export function manualDelivery(m, policy = deliveryConfiguration(m, m.projectId !== undefined).policy) {
  if (!policy && m.projectId !== undefined) return {kind:'manual',document:
    'Manual delivery required. Assisted handoff. Confirm project delivery settings in Initiate, including CI verification policy and review policy, then resume this job.'}
  if (!policy || (!deliveryEligibility(m,policy) && confirmedConnection(m.ready.checkout,policy))) return null
  const candidate = m.candidates.at(-1)
  const review = candidate.reviews.at(-1)
  if (review.verdict !== 'Pass') throw new Error('Delivery requires a passing review.')
  return {kind:'manual',document:[
    'Manual delivery required. Assisted handoff. Confirm connection and project identity in Initiate.',
    'Destination: '+policy.host+'/'+policy.repository,
    'Target branch: '+policy.base,
    'Reviewed commit: '+candidate.sha,
    'Review: '+review.file,
    'Test evidence: '+candidate.evidence,
    'Publish the reviewed commit, open the PR, inspect required checks and obtain merge approval.'
  ].join('\n')}
}

// Historical resolution is not proof that the correction survives a new head.
export function findingDispositions(m, findings, fingerprint, blockingEvidence) {
  const previous = m.delivery.at(-1)
  const candidate = m.candidates.at(-1)
  const review = candidate.reviews.at(-1)
  const diagnosis = review?.deliveryFailure && m.delivery.findLast(entry=>entry.file === review.observation && entry.head === candidate.sha)
  const diagnosisValid = !review?.deliveryFailure || matchesDeliveryDiagnosis(review,diagnosis?.failure) &&
    deliveryDiagnosisAllowed(review.failureClassification,diagnosis.failure,observedBlockingFindings(diagnosis),review.findings)
  return findings.map(f => {
    const evidence = digest(JSON.stringify(f))
    const prior = previous?.findings?.find(item => item.evidence === evidence)
    const summary = f.kind === 'OpenCodeReview summary'
    const classified = !summary || (review?.blockingClassification
      ? review.blockingClassification === blockingEvidence
      : review?.classification === fingerprint && Boolean(fingerprint))
    const fresh = prior && review?.observation === previous.file && review?.findings?.includes(evidence)
    const carried = prior && previous.head === candidate.sha &&
      prior.verifiedReview === review?.file && prior.verifiedHead === candidate.sha
    const corroborated = diagnosisValid && classified && review?.verdict === 'Pass' && (fresh || carried)
    const addressed = m.candidates.some(c => c.sha === prior?.addressed && c.reviews.at(-1)?.verdict === 'Pass') ? prior.addressed : null
    return {evidence, ...(summary ? {kind:f.kind} : {}), addressed: addressed ?? (corroborated ? candidate.sha : null),
      verifiedHead: corroborated ? candidate.sha : null, verifiedReview: corroborated ? review.file : null}
  })
}

function deliveryOutcome({policy, ci, advisory, observed, findings, head, candidate, disposition, requiredFailure}) {
  if (head !== candidate) return {state:'changed'}
  const blocking = !policy || policy.review === 'blocking'
  const unverified = findings?.filter(f => f.verifiedHead !== candidate) ?? []
  if (blocking && unverified.some(f => f.kind === 'OpenCodeReview summary')) {
    if (disposition) throw new Error('Independent summary classification required before disposition.')
    return {state:'classify'}
  }
  if ((policy?.ci.mode !== 'non-blocking' && requiredFailure) ||
      (blocking && advisory !== 'Resolved' && unverified.length)) return {state:'repair'}
  if (policy?.review === 'blocking' && observed?.openThreads) return {state:'wait', resolutionBlocked:true}
  const resolved = !disposition && policy?.review === 'blocking' && observed?.ready &&
    observed.completedReview && findings?.length > 0 && !unverified.length
  return {state:ready(policy, ci, resolved ? 'Resolved' : advisory) ? 'ready' : 'wait', resolved}
}

export function publishCandidate(m, store, bundle, disposition, trusted) {
  requireNative(m,store)
  const journals = uncertainResolutions(store)
  if (journals.length && (disposition || !m.candidates?.length)) requireNoUncertainResolution(store)
  if (disposition) matchesTicket(m, disposition)
  const c = m.candidates.at(-1)
  const review = c.reviews.at(-1)
  if (review.verdict !== 'Pass') throw new Error('Delivery requires a passing review.')
  const policy = deliveryConfiguration(m, m.projectId !== undefined).policy
  if (trusted && JSON.stringify(policy) !== JSON.stringify(trusted.policy))
    throw new Error('Delivery policy changed. Refresh the verified settings.')
  const manual = trusted ? null : manualDelivery(m,policy)
  if (manual) {
    requireNoUncertainResolution(store)
    return manual
  }
  const cwd = mkdtempSync(join(tmpdir(), 'ew-deliver-'))
  const exec = (bin, args) => {
    try {
      return (trusted?.execute ?? execFileSync)(bin, args, {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...(trusted?.env ?? process.env), GH_PROMPT_DISABLED: '1', GH_HOST: 'github.com', GIT_TERMINAL_PROMPT: '0' },
      }).trim()
    } catch (error) {
      if (bin === 'gh' && (trusted || args[0] === 'pr' && args[1] === 'checks')) throw error
      if (error.status == null && error.code !== 'ENOENT') throw error
      throw new Error(bin+' delivery command failed. Check account access and repository state before resuming.')
    }
  }
  const gh = (...args) => exec('gh', args)
  const git = (...args) => exec('git', args)
  const mutate = (operation, old, command) => {
    trusted?.beforeWrite(operation, old)
    return command()
  }
  const repo = m.repository
  const remote = 'https://github.com/' + repo + '.git'
  const branch = c.branch
  if (branch !== 'workflow/issue-' + m.number) throw new Error('Unexpected delivery branch.')
  const read = (name) => readFileSync(store.artifact(name), 'utf8')
  const summary = (candidate) =>
    [
      'Reviewed commit: ' + candidate.sha,
      read(m.plans.at(-1).approved),
      read(candidate.evidence),
      read(candidate.reviews.at(-1).file),
    ].join('\n\n')
  const prFields =
    'body,url,headRefOid,headRefName,headRepositoryOwner,headRepository,baseRefName,isDraft,state,statusCheckRollup'
  const previous = m.delivery.at(-1)
  try {
    const listed = trusted ? trusted.listPRs(gh, branch, prFields) : JSON.parse(
      gh('pr', 'list', '-R', repo, '--head', branch, '--base', m.ready.base, '--state', 'all', '--json', prFields),
    )
    const matches = listed.filter(
      (pr) =>
        pr.headRepositoryOwner?.login?.toLowerCase() === repo.split('/')[0] &&
        pr.headRepository?.name?.toLowerCase() === repo.split('/')[1] &&
        pr.url.toLowerCase().startsWith('https://github.com/' + repo + '/pull/'),
    )
    let pr = previous ? matches.find((p) => p.url === previous.pr) : matches[0]
    if (m.stage === 'delivered' && pr?.state === 'MERGED' && pr.headRefOid === c.sha)
      return {kind:'merged'}
    if ((previous && !pr) || matches.length > 1 || (pr && pr.state !== 'OPEN'))
      throw new Error('Reconcile the existing PR before continuing.')
    if (!previous && pr && pr.headRefOid !== c.sha)
      throw new Error('An existing PR has a different head. Confirm its ownership before resuming.')
    if (journals.length && !pr) requireNoUncertainResolution(store)
    if (!disposition && pr && previous && previous.head === pr.headRefOid && c.sha !== previous.head) {
      // A repair reviewed after the prior publication may move its branch
      // forward, even during uncertainty recovery. The journal still gates
      // thread mutations and readiness until fresh current-head corroboration.
      // A head changed on GitHub follows the fresh-review path below.
      const earlier = m.candidates.slice(0, -1).some((record) => record.sha === previous.head)
      if (earlier) {
        trusted?.verifyPR(pr,branch,previous.head)
        git('init', '--bare', '-q', '.')
        git('fetch', '--no-tags', bundle, 'HEAD')
        if (git('rev-parse', 'FETCH_HEAD') !== c.sha) throw new Error('Bundle differs from the reviewed commit.')
        git('merge-base', '--is-ancestor', previous.head, c.sha)
        mutate('push', previous.head, () => git(
          '-c',
          'credential.helper=!gh auth git-credential',
          'push',
          '--force-with-lease=refs/heads/' + branch + ':' + previous.head,
          remote,
          c.sha + ':refs/heads/' + branch,
        ))
        pr = JSON.parse(gh('pr', 'view', pr.url, '--json', prFields))
      }
    }
    if (!pr) {
      git('init', '--bare', '-q', '.')
      git('fetch', '--no-tags', bundle, 'HEAD')
      if (git('rev-parse', 'FETCH_HEAD') !== c.sha) throw new Error('Bundle differs from the reviewed commit.')
      const ref = 'refs/heads/' + branch
      const existing = git('-c', 'credential.helper=!gh auth git-credential', 'ls-remote', '--refs', remote, ref)
      if (existing && existing.split(/\s/)[0] !== c.sha)
        throw new Error('Remote branch has a different head. Reconcile before publishing.')
      if (!existing)
        mutate('push', null, () => git(
          '-c',
          'credential.helper=!gh auth git-credential',
          'push',
          '--force-with-lease=' + ref + ':',
          remote,
          c.sha + ':' + ref,
        ))
      const body = join(cwd, 'body.md')
      writeFileSync(body, summary(c))
      const url = mutate('create-pr', c.sha, () => gh(
        'pr',
        'create',
        '-R',
        repo,
        '--base',
        m.ready.base,
        '--head',
        branch,
        '--title',
        'Implement issue #' + m.number,
        '--body-file',
        body,
      ))
      pr = JSON.parse(gh('pr', 'view', url, '--json', prFields))
    }
    if (!trusted && previous && pr.headRefOid === c.sha && (previous.head !== c.sha || previous.changed)) {
      const latest = summary(c)
      if (!pr.body.includes(latest)) {
        const prior = m.candidates
          .slice(0, -1)
          .findLast(
            (candidate) => candidate.reviews.at(-1)?.verdict === 'Pass' && pr.body.includes(summary(candidate)),
          )
        const updated = prior ? pr.body.replace(summary(prior), () => latest) : latest + '\n\n' + pr.body
        const body = join(cwd, 'body.md')
        writeFileSync(body, updated)
        gh('pr', 'edit', pr.url, '--body-file', body)
      }
    }
    trusted?.verifyPR(pr, branch)
    let checks = pr.statusCheckRollup
    let advisory = 'Pending'
    let verificationChecks = policy ? policy.ci.checks : previous?.head === pr.headRefOid ? previous.verificationChecks : undefined
    const head = gh('pr', 'view', pr.url, '--json', 'headRefOid', '--jq', '.headRefOid')
    if (head !== pr.headRefOid)
      throw new Error('PR changed during status lookup. Resume to collect current evidence.')
    let observed = null
    let advisoryUnavailable = false
    if (head === c.sha && policy?.review !== 'skip') {
      observed = observeDeliveryAdvisory(gh, repo, pr.url, head, checks, policy?.review)
      advisoryUnavailable = !observed
    }
    if (policy?.review === 'blocking' && observed && !observed.completedReview)
      observed.ready = false
    let recovery = false
    if (journals.length && head === c.sha) {
      if (!observed || policy?.review !== 'blocking') requireNoUncertainResolution(store)
      const reconciled = reconcileResolution(journals, observed, head, previous, review)
      recovery = reconciled.required
      observed = {...observed, findings:reconciled.findings}
    }
    if (!trusted && !recovery && !disposition && policy?.review === 'blocking' && observed &&
        (previous?.head !== head || previous.advisoryEvidence === observed.fingerprint)) {
      const observeCurrent = () => {
        const live = JSON.parse(gh('pr', 'view', pr.url, '--json', prFields))
        if (live.headRefOid !== head || live.state !== 'OPEN')
          throw new Error('PR changed during thread resolution. Refresh delivery.')
        checks = live.statusCheckRollup
        return advisoryEvidence(gh, repo, pr.url, head, checks)
      }
      observed = resolveVerifiedThreads(gh, observeCurrent,
        observed, findingDispositions(m, observed.findings, observed.fingerprint), head, review.file,
        store.root && (thread => resolutionJournal(store,review.file,thread)))
      if (!observed.completedReview) observed.ready = false
    }
    const fingerprint = observed?.fingerprint
    const evidenceHeading = '\n\n### Operator evidence\n\n'
    let operatorEvidence
    if (disposition && head === c.sha) {
      if (field(disposition, 'PR') !== pr.url || field(disposition, 'Head') !== head)
        throw new Error('Advisory disposition must identify the current ticket, PR and head.')
      advisory = field(disposition, 'Advisory review')
      if (!policy && /^\*\*Verification checks:\*\*/m.test(disposition))
        verificationChecks = parseVerificationChecks(field(disposition, 'Verification checks'))
      const marker = '\n## Evidence\n'
      const offset = disposition.indexOf(marker)
      if (offset >= 0) operatorEvidence = disposition.slice(offset + marker.length).trim()
      if (!['Pending', 'Resolved'].includes(advisory) || !operatorEvidence)
        throw new Error('Missing advisory disposition or evidence.')
      if (advisory === 'Resolved' && (!policy || policy.review === 'blocking')) {
        if (!policy && !verificationChecks) throw new Error('Record the project verification checks as a JSON array of exact check names.')
        if (!observed?.ready) throw new Error('Advisory check is not ready. Resolve current findings before recording a disposition.')
        if (field(disposition, 'Advisory evidence') !== fingerprint)
          throw new Error('Advisory evidence changed since the disposition. Refresh delivery and inspect current findings.')
      }
    } else if (previous?.head === head && previous.advisory === 'Resolved' && previous.advisoryEvidence && verificationChecks) {
      if (observed?.ready && fingerprint === previous.advisoryEvidence) {
        advisory = 'Resolved'
        const prior = read(previous.file)
        const offset = prior.indexOf(evidenceHeading)
        operatorEvidence = offset >= 0 ? prior.slice(offset + evidenceHeading.length).trim() : 'See saved disposition in ' + previous.file
      }
    }
    if (policy?.review === 'skip') advisory = 'Skipped'
    else if (policy?.review === 'advisory') advisory = 'Advisory'
    const observeRequired = () => trusted
      ? currentRequiredChecks(gh, repo, pr.url, branch, m.ready.base)
      : {checks:requiredChecks(gh, repo, pr.url)}
    const hostEvidence = head === c.sha && (trusted || policy?.ci.mode !== 'non-blocking' && (policy || verificationChecks))
      ? observeRequired() : null
    const required = hostEvidence?.checks ?? null
    const {ci, failure:requiredFailure} = head !== c.sha ? {ci:'Pending', failure:false} :
      verificationObservation(checks, required, verificationChecks, policy)
    const blockingEvidence = trusted ? blockingReviewEvidence(observed,policy?.review) : null
    const findings = observed ? findingDispositions(m, observed.findings, fingerprint, blockingEvidence) : undefined
    if (recovery) advisory = 'Pending'
    const decision = recovery ? {state:'classify'} : deliveryOutcome({policy, ci, advisory, observed, findings, head, candidate:c.sha,
      disposition, requiredFailure})
    const failure = trusted && ['repair','classify'].includes(decision.state) && !recovery
      ? deliveryFailureEvidence({head,checks,required,policy,requiredFailure,hostPolicyDigest:hostEvidence?.policyDigest,blockingEvidence}) : null
    const classified = matchesDeliveryDiagnosis(review,failure) &&
      deliveryDiagnosisAllowed(review.failureClassification,failure,
        policy?.review === 'blocking' ? findings : [],review.findings)
    const diagnose = failure && !classified
    let blockedReason = null
    if (trusted && decision.state !== 'ready') {
      if (diagnose) blockedReason = 'Current blocking evidence requires independent diagnosis.'
      else if (decision.state === 'repair') blockedReason = 'Required checks or review findings remain blocked.'
      else if (decision.state === 'classify') blockedReason = 'Current review evidence requires independent classification.'
      else if (decision.resolutionBlocked) blockedReason = 'Open review threads need a trusted resolution.'
      else blockedReason = 'Required CI or review evidence is pending.'
    }
    let outcome = decision
    if (diagnose) outcome = {state:'classify'}
    else if (trusted && decision.state === 'repair') outcome = {state:'wait'}
    if (outcome.resolved) {
      advisory = 'Resolved'
      operatorEvidence = 'Current independent classification: '+review.file+'; no open review threads.'
    }
    let verificationEvidence
    if (required !== null || outcome.state === 'ready') {
      const latestHost = trusted && hostEvidence ? observeRequired() : hostEvidence
      const latestRequired = latestHost?.checks ?? null
      const live = JSON.parse(gh('pr', 'view', pr.url, '--json', prFields))
      trusted?.verifyPR(live, branch)
      if (live.headRefOid !== head || latestHost?.policyDigest !== hostEvidence?.policyDigest ||
          checkEvidence(head, live.statusCheckRollup, latestRequired, policy) !== checkEvidence(head, checks, required, policy))
        throw new Error('Verification evidence changed during delivery. Refresh delivery.')
      if (trusted && policy.review !== 'skip' &&
          observeDeliveryAdvisory(gh, repo, pr.url, head, live.statusCheckRollup, policy.review)?.fingerprint !== fingerprint)
        throw new Error('Advisory evidence changed during delivery. Refresh delivery.')
      if (trusted || outcome.state === 'ready') verificationEvidence = checkEvidence(head, checks, required, policy)
    }
    const document = [
      issueUrl(m),
      '**PR:** ' + pr.url,
      '**Head:** ' + head,
      '**CI:** ' + ci,
      ...(verificationEvidence ? ['**Verification evidence:** ' + verificationEvidence] : []),
      ...(verificationChecks?.length ? ['**Verification checks:** ' + JSON.stringify(verificationChecks)] : []),
      '**Advisory review:** ' + advisory,
      ...(policy ? ['**CI policy:** '+policy.ci.mode] : []),
      '**Delivery outcome:** '+outcome.state,
      ...(hostEvidence?.policyDigest ? ['**Host policy evidence:** '+hostEvidence.policyDigest] : []),
      '**Delivery readiness:** '+(outcome.state === 'ready' ? 'Pass':'Pending'),
      ...(blockedReason ? ['**Delivery blocker:** '+blockedReason] : []),
      ...(fingerprint ? ['**Advisory evidence:** ' + fingerprint] : []),
      ...(recovery ? ['**Thread resolution recovery:** Required'] : []),
      ...(outcome.resolutionBlocked ? ['**Thread resolution blocker:** Registered writer cannot resolve all corroborated open threads. Restore permission and refresh delivery.'] : []),
      ...(outcome.state === 'decision' ? ['**Advisory decision:** Required'] : []),
      ...(findings ? ['**Finding dispositions:** ' + JSON.stringify(findings)] : []),
      '## Evidence',
      ...(policy ? ['CI observation: '+ci,...requiredCheckEvidence(checks,verificationChecks)] : []),
      ...(observed || advisoryUnavailable ? [
        ...(observed?.openThreads ? ['Resolve open PR review threads before recording merge readiness.'] : []),
        'Review observation: '+(advisoryUnavailable ? 'Unavailable' : observed?.completedReview ? 'Completed' : 'Pending'),
        ...(observed?.findings ?? []).map(finding => JSON.stringify(finding)),
      ] : []),
      ...(required ?? []).map(c => 'Host required: '+c.name+': '+c.state+' ('+c.bucket+')'),
      ...(checks ?? []).map(
        (x) =>
          (x.name ?? x.context) +
          ': ' +
          (x.conclusion || x.state || x.status) +
          ' ' +
          (x.detailsUrl || x.targetUrl || ''),
      ),
    ].join('\n\n')
    return {
      resolutionJournals: !recovery && head === c.sha ? uncertainResolutions(store) : [],
      kind: ({changed:'head-changed', classify:'delivery-review', repair:'delivery-repair'})[outcome.state] ?? 'delivery',
      ...(trusted && {
        pr:pr.url, head, required, checks, advisory, reason:blockedReason, outcome:outcome.state,
        failure: diagnose ? failure : undefined,
        infrastructure: classified && review.failureClassification === 'Infrastructure',
        hostPolicyDigest:hostEvidence?.policyDigest,
        advisoryEvidence:observed && {fingerprint,completed:observed.completedReview,
          workflows:observed.snapshot.workflows,
          openThreads:observed.threads.filter(thread => !thread.isResolved).map(thread => thread.id)},
      }),
      document: document + (operatorEvidence
        ? evidenceHeading + operatorEvidence
        : policy?.review === 'skip' || policy?.review === 'advisory' ? '' : '\n\nReview advisory findings for this head and record their disposition with the current advisory evidence fingerprint before merging.'),
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

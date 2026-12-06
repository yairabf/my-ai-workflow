import { readDeliverySettings, confirmedConnection } from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import { evaluateCI, ready, requiredCheckEvidence } from '../.agents/skills/workflow-pr/scripts/delivery-gates.mjs'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { field, matchesTicket } from '../mission/transitions.mjs'
import { join } from 'node:path'
import { prDescription, revisionComment } from './pr-description.mjs'
import { advisoryEvidence, isAdvisory } from './advisory.mjs'
import { parseVerificationChecks, verificationPassed } from './verification.mjs'

export function manualDelivery(m, policy = m.ready.checkout ? readDeliverySettings(m.ready.checkout) : null) {
  if (!policy || (policy.connection === 'cli' && policy.repository.toLowerCase() === m.repository &&
      policy.base === m.ready.base && confirmedConnection(m.ready.checkout,policy))) return null
  const candidate = m.candidates.at(-1)
  const review = candidate.reviews.at(-1)
  if (review.verdict !== 'Pass') throw new Error('Delivery requires a passing review.')
  return {kind:'manual',document:[
    'Manual delivery required. Confirm connection and project identity in Initiate.',
    'Destination: '+policy.host+'/'+policy.repository,
    'Target branch: '+policy.base,
    'Reviewed commit: '+candidate.sha,
    'Review: '+review.file,
    'Test evidence: '+candidate.evidence,
    'Publish the reviewed commit, open the PR, inspect required checks and obtain merge approval.'
  ].join('\n')}
}

export function publishCandidate(m, store, bundle, disposition) {
  if (disposition) matchesTicket(m, disposition)
  const c = m.candidates.at(-1)
  const review = c.reviews.at(-1)
  if (review.verdict !== 'Pass') throw new Error('Delivery requires a passing review.')
  const policy = m.ready.checkout ? readDeliverySettings(m.ready.checkout) : null
  const manual = manualDelivery(m,policy)
  if (manual) return manual
  const cwd = mkdtempSync(join(tmpdir(), 'ew-deliver-'))
  const exec = (bin, args) => {
    try {
      return execFileSync(bin, args, {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_HOST: 'github.com', GIT_TERMINAL_PROMPT: '0' },
      }).trim()
    } catch (error) {
      if (error.status == null && error.code !== 'ENOENT') throw error
      throw new Error(bin+' delivery command failed. Check account access and repository state before resuming.')
    }
  }
  const gh = (...args) => exec('gh', args)
  const git = (...args) => exec('git', args)
  const repo = m.repository
  const remote = 'https://github.com/' + repo + '.git'
  const branch = c.branch
  if (branch !== 'workflow/issue-' + m.number) throw new Error('Unexpected delivery branch.')
  const read = (name) => readFileSync(store.artifact(name), 'utf8')
  const handoff = () => c.file ? read(c.file) : ''
  const prFields =
    'body,url,headRefOid,headRefName,headRepositoryOwner,headRepository,baseRefName,isDraft,state,statusCheckRollup'
  const previous = m.delivery.at(-1)
  try {
    const listed = JSON.parse(
      gh('pr', 'list', '-R', repo, '--head', branch, '--base', m.ready.base, '--state', 'all', '--json', prFields),
    )
    const matches = listed.filter(
      (pr) =>
        pr.headRepositoryOwner?.login?.toLowerCase() === repo.split('/')[0] &&
        pr.headRepository?.name?.toLowerCase() === repo.split('/')[1] &&
        pr.url.toLowerCase().startsWith('https://github.com/' + repo + '/pull/'),
    )
    let pr = previous ? matches.find((p) => p.url === previous.pr) : matches[0]
    if ((previous && !pr) || matches.length > 1 || (pr && pr.state !== 'OPEN'))
      throw new Error('Reconcile the existing PR before continuing.')
    if (!previous && pr && pr.headRefOid !== c.sha)
      throw new Error('An existing PR has a different head. Confirm its ownership before resuming.')
    if (!disposition && pr && previous && previous.head === pr.headRefOid && c.sha !== previous.head) {
      // A repair reviewed after the prior publication may move its branch
      // forward. A head changed on GitHub follows the fresh-review path below.
      const earlier = m.candidates.slice(0, -1).some((record) => record.sha === previous.head)
      if (earlier) {
        git('init', '--bare', '-q', '.')
        git('fetch', '--no-tags', bundle, 'HEAD')
        if (git('rev-parse', 'FETCH_HEAD') !== c.sha) throw new Error('Bundle differs from the reviewed commit.')
        git('merge-base', '--is-ancestor', previous.head, c.sha)
        git(
          '-c',
          'credential.helper=!gh auth git-credential',
          'push',
          '--force-with-lease=refs/heads/' + branch + ':' + previous.head,
          remote,
          c.sha + ':refs/heads/' + branch,
        )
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
        git(
          '-c',
          'credential.helper=!gh auth git-credential',
          'push',
          '--force-with-lease=' + ref + ':',
          remote,
          c.sha + ':' + ref,
        )
      const body = join(cwd, 'body.md')
      const base = m.ready.file && /^\*\*Starting commit:\*\* ([a-f0-9]{40,64})$/m.exec(read(m.ready.file))?.[1]
      const files = base ? git('diff', '--name-only', base + '...' + c.sha) : git('show', '--format=', '--name-only', c.sha)
      const description = prDescription(m, handoff(), git('show', '-s', '--format=%s', c.sha), files.split('\n').filter(Boolean))
      writeFileSync(body, description.body)
      const url = gh(
        'pr',
        'create',
        '-R',
        repo,
        '--base',
        m.ready.base,
        '--head',
        branch,
        '--title',
        description.title,
        '--body-file',
        body,
      )
      pr = JSON.parse(gh('pr', 'view', url, '--json', prFields))
    }
    if (previous && pr.headRefOid === c.sha && (previous.head !== c.sha || previous.changed)) {
      const marker = '<!-- workflow-revision:' + c.sha + ' -->'
      const number = pr.url.split('/').at(-1)
      const recorded = gh('api', '--paginate', 'repos/' + repo + '/issues/' + number + '/comments',
        '--jq', '.[] | select(.body | endswith("' + marker + '")) | .id')
      if (!recorded) {
        const body = join(cwd, 'revision.md')
        writeFileSync(body, revisionComment(handoff(), c.sha))
        gh('pr', 'comment', pr.url, '--body-file', body)
      }
    }
    const checks = pr.statusCheckRollup
    const results = (checks ?? [])
      .filter(check => !isAdvisory(check))
      .map((check) => check.conclusion || check.state || check.status)
      .filter((result) => !['SKIPPED', 'NEUTRAL'].includes(result))
    let ci = results.some((x) => ['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STALE', 'STARTUP_FAILURE'].includes(x))
      ? 'Failed'
      : results.length && results.every((x) => x === 'SUCCESS')
        ? 'Passed'
        : 'Pending'
    let advisory = 'Pending'
    let verificationChecks = policy ? policy.ci.checks : previous?.head === pr.headRefOid ? previous.verificationChecks : undefined
    const head = gh('pr', 'view', pr.url, '--json', 'headRefOid', '--jq', '.headRefOid')
    if (head !== pr.headRefOid)
      throw new Error('PR changed during status lookup. Resume to collect current evidence.')
    let observed = null
    let advisoryUnavailable = false
    if (head === c.sha && policy?.review !== 'skip') {
      try {
        observed = advisoryEvidence(gh, repo, pr.url, head, checks)
      } catch (error) {
        if (policy?.review !== 'advisory') throw error
        advisoryUnavailable = true
      }
    }
    if (policy?.review === 'blocking' && observed && !observed.completedReview)
      observed.ready = false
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
        if (!observed.ready) throw new Error('Advisory check is not ready. Resolve current findings before recording a disposition.')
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
    if (policy) {
      ci = evaluateCI(checks,verificationChecks)
      if (policy.review === 'skip') advisory = 'Skipped'
      else if (policy.review === 'advisory') advisory = 'Advisory'
    } else if (ci === 'Passed' && verificationChecks && !verificationPassed(checks, verificationChecks)) ci = 'Pending'
    const document = [
      'https://github.com/' + repo + '/issues/' + m.number,
      '**PR:** ' + pr.url,
      '**Head:** ' + head,
      '**CI:** ' + ci,
      ...(verificationChecks?.length ? ['**Verification checks:** ' + JSON.stringify(verificationChecks)] : []),
      '**Advisory review:** ' + advisory,
      ...(policy ? ['**CI policy:** '+policy.ci.mode, '**Delivery readiness:** '+(ready(policy,ci,advisory) ? 'Pass':'Pending')] : []),
      ...(fingerprint ? ['**Advisory evidence:** ' + fingerprint] : []),
      '## Evidence',
      ...(policy ? ['CI observation: '+ci,...requiredCheckEvidence(checks,verificationChecks)] : []),
      ...(policy?.review === 'advisory' ? [
        'Review observation: '+(advisoryUnavailable ? 'Unavailable' : observed?.completedReview ? 'Completed' : 'Pending'),
        ...(observed?.findings ?? []).map(finding => JSON.stringify(finding)),
      ] : []),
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
      kind: head !== c.sha && previous ? 'head-changed' : 'delivery',
      document: document + (operatorEvidence
        ? evidenceHeading + operatorEvidence
        : policy?.review === 'skip' || policy?.review === 'advisory' ? '' : '\n\nReview advisory findings for this head and record their disposition with the current advisory evidence fingerprint before merging.'),
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

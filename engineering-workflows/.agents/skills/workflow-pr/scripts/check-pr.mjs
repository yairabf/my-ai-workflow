#!/usr/bin/env node
import { readDeliverySettings, confirmedConnection } from '../../workflow-initiate/scripts/delivery-settings.mjs'
import { evaluateCI, ready, requiredCheckEvidence } from './delivery-gates.mjs'
import { advisoryEvidence } from './advisory-evidence.mjs'
import { execFileSync } from 'node:child_process'

const [repo, number, base, branch, sha, advisory, ...required] = process.argv.slice(2)
if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !/^[1-9]\d*$/.test(number ?? '') ||
    !base || !branch || !/^[a-f0-9]{40}$/.test(sha ?? '') ||
    !['resolved', 'pending', 'findings'].includes(advisory)) {
  console.error('Usage: check-pr.mjs OWNER/REPO PR BASE BRANCH REVIEWED_SHA resolved|pending|findings [CHECK_NAME ...]')
  process.exit(2)
}

const gh = (...args) => execFileSync('gh', args, {encoding:'utf8',stdio:['ignore','pipe','pipe'],
  env:{...process.env,GH_HOST:'github.com',GH_PROMPT_DISABLED:'1'}})
function inspect(pr, policy) {
  if (pr.baseRefName !== base || pr.headRefName !== branch || pr.isCrossRepository ||
      pr.headRepositoryOwner?.login?.toLowerCase() !== repo.split('/')[0].toLowerCase() ||
      pr.headRepository?.name?.toLowerCase() !== repo.split('/')[1].toLowerCase() ||
      pr.headRefOid !== sha) return 'Review current head and PR identity'
  if (pr.state === 'MERGED') return 'Already merged'
  if (pr.state !== 'OPEN' || pr.isDraft) return 'Blocked'
  const ci = evaluateCI(pr.statusCheckRollup,policy ? policy.ci.checks : required)
  if (policy) {
    console.error('CI: '+ci+' ('+policy.ci.mode+') · OpenCodeReview: '+policy.review)
    for (const line of requiredCheckEvidence(pr.statusCheckRollup,policy.ci.checks)) console.error(line)
  }
  if ((policy?.ci.mode !== 'non-blocking' && ci === 'Failed') ||
      ((!policy || policy.review === 'blocking') && advisory === 'findings')) return 'Diagnose and repair'
  if (policy?.review === 'blocking' && advisory === 'resolved') {
    const observed = advisoryEvidence(gh,repo,pr.url,sha,pr.statusCheckRollup)
    if (!observed.ready || !observed.completedReview) return 'Pending'
  }
  if (!ready(policy,ci,advisory === 'resolved' ? 'Resolved' : 'Pending')) return 'Pending'
  return 'Pass'
}

try {
  const policy = readDeliverySettings(process.cwd())
  if (policy && (policy.connection !== 'cli' || policy.repository.toLowerCase() !== repo.toLowerCase() ||
      policy.base !== base || !confirmedConnection(process.cwd(),policy))) throw new Error('Confirm delivery connection in Initiate; manual handoff required.')
  const fields = 'url,state,isDraft,baseRefName,headRefName,isCrossRepository,headRepositoryOwner,headRepository,headRefOid,statusCheckRollup'
  const pr = JSON.parse(gh('pr','view',number,'--repo',repo,'--json',fields))
  const decision = inspect(pr, policy)
  console.log(decision)
  if (!['Pass', 'Already merged'].includes(decision)) process.exitCode = 1
} catch (error) {
  console.error('Cannot verify PR. Confirm GitHub access and delivery settings in Initiate.')
  process.exitCode = 2
}

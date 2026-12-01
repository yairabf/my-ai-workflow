#!/usr/bin/env node
import { execFileSync } from 'node:child_process'

const [repo, number, base, branch, sha, advisory, ...required] = process.argv.slice(2)
if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !/^[1-9]\d*$/.test(number ?? '') ||
    !base || !branch || !/^[a-f0-9]{40}$/.test(sha ?? '') ||
    !['resolved', 'pending', 'findings'].includes(advisory)) {
  console.error('Usage: check-pr.mjs OWNER/REPO PR BASE BRANCH REVIEWED_SHA resolved|pending|findings [CHECK_NAME ...]')
  process.exit(2)
}

function inspect(pr) {
  if (pr.baseRefName !== base || pr.headRefName !== branch || pr.isCrossRepository ||
      pr.headRepositoryOwner?.login?.toLowerCase() !== repo.split('/')[0].toLowerCase() ||
      pr.headRepository?.name?.toLowerCase() !== repo.split('/')[1].toLowerCase() ||
      pr.headRefOid !== sha) return 'Review current head and PR identity'
  if (pr.state === 'MERGED') return 'Already merged'
  if (pr.state !== 'OPEN' || pr.isDraft) return 'Blocked'
  const checks = (pr.statusCheckRollup ?? []).filter(c => (c.name ?? c.context) !== 'OpenCodeReview (advisory)')
  const result = c => c.conclusion || c.state || c.status
  const failed = ['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STALE', 'STARTUP_FAILURE']
  if (checks.some(c => failed.includes(result(c))) || advisory === 'findings') return 'Diagnose and repair'
  const verified = required.length && required.every(name => {
    const matches = checks.filter(c => (c.name ?? c.context) === name)
    return matches.length && matches.every(c => result(c) === 'SUCCESS')
  })
  if (!verified || advisory !== 'resolved' ||
      checks.some(c => !['SUCCESS', 'NEUTRAL', 'SKIPPED'].includes(result(c)))) return 'Pending'
  return 'Pass'
}

try {
  const fields = 'state,isDraft,baseRefName,headRefName,isCrossRepository,headRepositoryOwner,headRepository,headRefOid,statusCheckRollup'
  const pr = JSON.parse(execFileSync('gh', ['pr', 'view', number, '--repo', repo, '--json', fields], { encoding: 'utf8' }))
  const decision = inspect(pr)
  console.log(decision)
  if (!['Pass', 'Already merged'].includes(decision)) process.exitCode = 1
} catch (error) {
  console.error('Cannot verify PR: ' + error.message)
  process.exitCode = 2
}

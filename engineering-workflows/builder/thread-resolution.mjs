import { existsSync, writeFileSync, unlinkSync, readdirSync } from 'node:fs'
import { digest } from '../mission/store.mjs'

export function requireNoUncertainResolution(store) {
  if (store.root && readdirSync(store.root).some(name => /^thread-resolution-[a-f0-9]{64}\.json$/.test(name)))
    throw new Error('Previous thread resolution is uncertain. Reconcile the current PR and obtain fresh independent corroboration before proceeding.')
}

export function resolveVerifiedThreads(gh, observe, initial, dispositions, head, journal) {
  if (journal && existsSync(journal)) throw new Error('Previous thread resolution is uncertain. Independently corroborate the current PR before retrying delivery.')
  let current = initial
  for (const thread of initial.threads.filter(t => !t.isResolved)) {
    const findings = initial.findings.filter(f => f.thread === thread.id)
    if (!findings.length || findings.length !== thread.comments.nodes.length ||
        !findings.every(f => dispositions.some(d => d.evidence === digest(JSON.stringify(f)) && d.verifiedHead === head))) continue
    const before = observe()
    if (before.fingerprint !== current.fingerprint) throw new Error('Review evidence changed before thread resolution. Refresh delivery.')
    const target = before.threads.find(t => t.id === thread.id)
    if (target?.viewerCanResolve !== true) continue
    if (!journal) throw new Error('Thread resolution requires durable mission state.')
    writeFileSync(journal, JSON.stringify({head, thread:thread.id, fingerprint:before.fingerprint}), {flag:'wx', mode:0o600, flush:true})
    const response = JSON.parse(gh('api','graphql','-f',
      'query=mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{id isResolved}}}', '-f','id='+thread.id))
    const resolved = response.data?.resolveReviewThread?.thread
    if (response.errors?.length || resolved?.id !== thread.id || resolved.isResolved !== true)
      throw new Error('Thread resolution uncertain. Refresh delivery and independently corroborate current findings.')
    const after = observe()
    const expected = structuredClone(before.snapshot)
    expected.threads.find(t => t.id === thread.id).isResolved = true
    if (JSON.stringify(expected) !== JSON.stringify(after.snapshot))
      throw new Error('Review evidence changed during thread resolution. Refresh delivery and independently corroborate current findings.')
    unlinkSync(journal)
    current = after
  }
  return current
}

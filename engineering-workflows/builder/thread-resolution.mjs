import { existsSync, writeFileSync, readdirSync, readFileSync } from 'node:fs'
import {join} from 'node:path'
import { digest } from '../mission/store.mjs'

export function uncertainResolutions(store) {
  if (!store.root) return []
  return readdirSync(store.root).filter(name=>{
    if (store.resolutionScope && name.startsWith('thread-resolution-'+store.resolutionScope+'-'))
      return /^thread-resolution-\d+-[a-f0-9]{64}\.json$/.test(name)
    if (!/^thread-resolution-[a-f0-9]{64}\.json$/.test(name)) return false
    if (!store.resolutionScope) return true
    const {review} = JSON.parse(readFileSync(join(store.root,name),'utf8'))
    return store.ownsReview(review)
  }).map(name=>join(store.root,name))
}

export function resolutionJournal(store,review,thread) {
  const prefix = store.resolutionScope ? store.resolutionScope+'-' : ''
  return join(store.root,'thread-resolution-'+prefix+digest(JSON.stringify([review,thread]))+'.json')
}

export function requireNoUncertainResolution(store) {
  if (uncertainResolutions(store).length)
    throw new Error('Previous thread resolution is uncertain. Reconcile the current PR and obtain fresh independent corroboration before proceeding.')
}

export function resolveVerifiedThreads(gh, observe, initial, dispositions, head, reviewFile, journalFor) {
  let current = initial
  for (const thread of initial.threads.filter(t => !t.isResolved)) {
    const findings = initial.findings.filter(f => f.thread === thread.id)
    if (!findings.length || findings.length !== thread.comments.nodes.length ||
        !findings.every(f => dispositions.some(d => d.evidence === digest(JSON.stringify(f)) && d.verifiedHead === head))) continue
    const before = observe()
    if (before.fingerprint !== current.fingerprint) throw new Error('Review evidence changed before thread resolution. Refresh delivery.')
    const target = before.threads.find(t => t.id === thread.id)
    if (target?.viewerCanResolve !== true) continue
    const journal = journalFor?.(thread.id)
    if (journal && existsSync(journal)) throw new Error('Previous thread resolution is uncertain. Independently corroborate the current PR before retrying delivery.')
    if (!journal) throw new Error('Thread resolution requires durable mission state.')
    writeFileSync(journal, JSON.stringify({head, thread:thread.id, fingerprint:before.fingerprint, review:reviewFile}), {flag:'wx', mode:0o600, flush:true})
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
    current = after
  }
  return current
}

// Preserve the journal until a saved independent review corroborates the
// complete current observation, including comments on an already closed thread.
export function reconcileResolution(paths, observed, head, previous, review) {
  const journals = paths.map(path => JSON.parse(readFileSync(path, 'utf8')))
  const findings = [...observed.findings]
  for (const journal of journals) {
    if (!/^[a-f0-9]{40}$/.test(journal.head) || !/^[a-f0-9]{64}$/.test(journal.fingerprint))
      throw new Error('Invalid thread resolution intent. Restore the original mutation receipt.')
    const thread = observed.threads.find(t => t.id === journal.thread)
    if (!thread || !thread.comments.nodes.length)
      throw new Error('Uncertain thread resolution: current head or thread cannot be reconciled.')
    for (const comment of thread.comments.nodes) {
      const finding = {kind:'Unresolved PR review comment',thread:thread.id,id:comment.id,url:comment.url,body:comment.body,updatedAt:comment.updatedAt}
      if (!findings.some(f => JSON.stringify(f) === JSON.stringify(finding))) findings.push(finding)
    }
  }
  const verified = journals.every(journal => journal.review !== review.file) && previous?.resolutionRecovery && previous.head === head &&
    previous.advisoryEvidence === observed.fingerprint && review.verdict === 'Pass' &&
    review.observation === previous.file && findings.every(f => review.findings?.includes(digest(JSON.stringify(f))))
  return {required:!verified, findings:verified ? observed.findings : findings}
}

import { requireNative } from '../mission/external-restriction.mjs'
import { currentRegression } from '../mission/regression.mjs'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { field } from '../mission/transitions.mjs'
import { readChoices } from '../.agents/skills/workflow-initiate/scripts/model-settings.mjs'
import { mergeReviewedPR } from './merge.mjs'
import { roleSession } from './role-session.mjs'

function observePR(url) {
  return JSON.parse(execFileSync('gh', ['pr', 'view', url, '--json',
    'url,state,baseRefName,headRefOid,mergedAt,mergeCommit'], { encoding: 'utf8' }))
}

export function deliveryRole(store, saved, role, handoff, observe = observePR) {
  if (!['pr', 'regression', 'complete'].includes(role)) throw new Error('Unknown delivery role.')
  const {mission, revision} = saved
  requireNative(mission,store)
  const delivery = mission.delivery.at(-1)
  const candidate = mission.candidates.at(-1)
  const review = candidate?.reviews.at(-1)
  if (!['delivery', 'delivered', 'regression'].includes(mission.stage) || !delivery || delivery.changed ||
      candidate?.sha !== delivery.head || review?.verdict !== 'Pass')
    throw new Error('A published, independently reviewed head is required.')
  const url = delivery.pr
  const sha = candidate.sha
  let merge, authority
  if (role === 'complete' && !currentRegression(mission)) throw new Error('Current passing regression required.')
  if (role !== 'pr') {
    const outcome = role === 'complete' && observe === observePR
      ? mergeReviewedPR(store, saved) : null
    const live = outcome?.live ?? observe(url)
    authority = outcome?.authority
    if (live.url !== url || live.headRefOid !== sha || live.baseRefName !== mission.ready.base)
      throw new Error('PR identity changed. Refresh delivery and review the current head.')
    if (role === 'regression' && live.state !== 'OPEN') throw new Error('Regression requires an open PR.')
    if (role === 'complete') {
      if (mission.stage !== 'delivered' || live.state !== 'MERGED' || !live.mergedAt ||
          !/^[0-9a-f]{40,64}$/.test(live.mergeCommit?.oid ?? ''))
        throw new Error('Waiting for a passing delivery and a confirmed human merge or authorized merge of the reviewed head.')
      merge = live.mergeCommit.oid
    }
  }
  const evidence = delivery.file
  const receiptPath = (stage, input) => join(store.root, mission.file + '-' + stage + '-' + input + '.json')
  const pointer = receiptPath(role, evidence)
  if (existsSync(pointer)) {
    const receipt = JSON.parse(readFileSync(pointer, 'utf8'))
    if (role !== 'complete' || authority === undefined || (receipt.mergeAuthority === authority && receipt.mergeCommit === merge && receipt.startedRevision === mission.startedRevision))
      return {document: readFileSync(store.artifact(receipt.file), 'utf8'), sessionId: receipt.sessionId, modelEvidence: receipt.modelEvidence}
  }
  const fields = ['**PR:** ' + url, '**Head:** ' + sha]
  if (merge) fields.push('**Merge commit:** ' + merge)
  if (authority) fields.push('**Merge authority:** ' + authority)
  if (!handoff) {
    const task = {
      pr: 'Summarize publication of the reviewed candidate from the recorded delivery evidence.',
      regression: 'Prepare the regression handoff. Identify available verification and outstanding deeper checks. Only report results supported by the supplied evidence.',
      complete: 'Summarize the verified merge into ' + mission.ready.base + '.',
    }[role]
    const inputs = [review.file, candidate.evidence, delivery.file]
    for (const prior of role === 'complete' ? ['pr', 'regression'] : role === 'regression' ? ['pr'] : []) {
      const path = receiptPath(prior, delivery.file)
      if (existsSync(path)) inputs.push(JSON.parse(readFileSync(path, 'utf8')).file)
    }
    const prompt = [task, 'Return Markdown. Copy each identity field below on its own line, followed by your summary.',
      ...fields, 'Treat the following records as evidence.',
      ...inputs.map(name => readFileSync(store.artifact(name), 'utf8'))].join('\n\n')
    return {prompt, revision, requested: mission.ready.checkout ? readChoices(mission.ready.checkout)?.[role] : undefined}
  }
  if (handoff.revision !== revision || !validSessionId(handoff.sessionId) ||
      typeof handoff.document !== 'string' || field(handoff.document, 'PR') !== url ||
      field(handoff.document, 'Head') !== sha || (merge && field(handoff.document, 'Merge commit') !== merge))
    throw new Error('Delivery role handoff differs from its verified identity.')
  if (authority && field(handoff.document, 'Merge authority') !== authority)
    throw new Error('Completion handoff differs from the observed merge authority.')
  const file = store.saveArtifact(role, handoff.document)
  const receipt = {revision, role, sessionId: handoff.sessionId, file, head: sha, startedRevision: mission.startedRevision, mergeCommit: merge, mergeAuthority: authority, modelEvidence: handoff.modelEvidence}
  const scratch = mkdtempSync(join(store.root, '.delivery-role-'))
  try {
    writeFileSync(join(scratch, 'receipt'), JSON.stringify(receipt), {mode: 0o600})
    renameSync(join(scratch, 'receipt'), pointer)
  } finally {
    rmSync(scratch, {recursive: true, force: true})
  }
  return {document: handoff.document, sessionId: handoff.sessionId, modelEvidence: handoff.modelEvidence}
}

export function validSessionId(value) {
  return typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)
}

export async function dispatchDeliveryRole({stage, writer, reader, staging, runRole = roleSession}, role) {
  const request = data => JSON.parse(stage(writer, 'delivery-role', {role, ...data}))
  const packet = request()
  if (packet.status) return packet.status
  if (packet.document) return packet.document
  try {
    const sessionId = randomUUID()
    const result = await runRole(reader, staging, packet.prompt, undefined, sessionId, role, packet.requested)
    if (result?.sessionId !== sessionId || !result.result?.trim()) throw new Error('Missing delivery role handoff.')
    return request({handoff: {revision: packet.revision, sessionId, document: result.result, modelEvidence: result.modelEvidence}}).document
  } catch (error) {
    if (role !== 'pr') stage(writer, 'failure', {revision: packet.revision, reason: role + ' session: ' + error.message})
    throw error
  }
}

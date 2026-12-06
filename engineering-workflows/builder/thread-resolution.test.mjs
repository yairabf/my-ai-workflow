import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { requireNoUncertainResolution } from './thread-resolution.mjs'
import { publishCandidate } from './delivery.mjs'
import { mergeReviewedPR } from './merge.mjs'

test('uncertain thread mutation blocks refresh, disposition and merge regardless of current review', t => {
  const root = mkdtempSync(join(tmpdir(), 'ew-thread-journal-'))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  const store = {root}
  requireNoUncertainResolution(store)
  writeFileSync(join(root, 'thread-resolution-'+'a'.repeat(64)+'.json'), '{}')
  assert.throws(() => publishCandidate({}, store), /thread resolution is uncertain/)
  assert.throws(() => publishCandidate({}, store, null, 'disposition'), /thread resolution is uncertain/)
  assert.throws(() => mergeReviewedPR(store, {}), /thread resolution is uncertain/)
})

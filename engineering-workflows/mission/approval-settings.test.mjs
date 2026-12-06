import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { approvalChoices, readApprovalSettings, saveApprovalSettings } from './approval-settings.mjs'

test('project approval settings are independent, default off, and invalidate revoked grants', () => {
  const root = mkdtempSync(join(tmpdir(), 'ew-approval-'))
  const store = {root}
  try {
    const repository = 'example/project'
    assert.deepEqual(approvalChoices(store, repository), {plan: false, merge: false})
    for (const plan of [false, true]) {
      for (const merge of [false, true]) {
        saveApprovalSettings(store, repository, {plan, merge})
        assert.deepEqual(approvalChoices(store, repository), {plan, merge})
      }
    }
    const original = readApprovalSettings(store, repository)
    saveApprovalSettings(store, repository, {plan: false, merge: true})
    saveApprovalSettings(store, repository, {plan: true, merge: true})
    const current = readApprovalSettings(store, repository)
    assert.notEqual(current.plan, original.plan)
    assert.equal(current.merge, original.merge)
    assert.deepEqual(approvalChoices(store, 'example/other'), {plan: false, merge: false})
    assert.throws(() => saveApprovalSettings(store, repository, {plan: 'true', merge: true}))
  } finally {
    rmSync(root, {recursive: true, force: true})
  }
})

test('mission grant snapshots survive restart, but never acquire a later or reissued grant', async t => {
  const { effectiveApproval } = await import('./approval-settings.mjs')
  const { openStore } = await import('./store.mjs')
  const { changeMission } = await import('./controller.mjs')
  for (const plan of [false, true]) for (const merge of [false, true]) {
    const root = mkdtempSync(join(tmpdir(), 'ew-grant-'))
    t.after(() => rmSync(root, {recursive: true, force: true}))
    const state = join(root, 'state')
    const repository = 'example/project'
    let store = openStore(state, process.cwd(), true)
    saveApprovalSettings(store, repository, {plan, merge})
    changeMission(store, 'submit', [{repository, number: 1}, 'Mission'], 0)
    store = openStore(state, process.cwd(), false)
    const mission = store.read(1).mission
    for (const gate of ['plan', 'merge']) {
      assert.equal(effectiveApproval(store, mission, gate).allowed, {plan, merge}[gate])
    }
    saveApprovalSettings(store, repository, {plan: false, merge: false})
    for (const gate of ['plan', 'merge']) assert.equal(effectiveApproval(store, mission, gate).allowed, false)
    saveApprovalSettings(store, repository, {plan: true, merge: true})
    for (const gate of ['plan', 'merge']) assert.equal(effectiveApproval(store, mission, gate).allowed, false)
    assert.equal(effectiveApproval(store, {repository}, 'merge').allowed, false)
  }
})

test('default project identity resolver invokes the tracker CLI', async t => {
  const { resolvedApprovalProject } = await import('./approval-settings.mjs')
  const { writeFileSync } = await import('node:fs')
  const root = mkdtempSync(join(tmpdir(), 'ew-resolver-'))
  const previous = process.env.PATH
  t.after(() => { process.env.PATH = previous; rmSync(root, {recursive:true, force:true}) })
  process.env.PATH = root
  writeFileSync(join(root, 'gh'), '#!/bin/sh\nprintf \'%s\\n\' \'{"id":101,"full_name":"example/project"}\'\n', {mode:0o700})
  assert.deepEqual(resolvedApprovalProject({repository:'example/project',projectId:101}), {allowed:true})
  assert.equal(resolvedApprovalProject({repository:'example/project',projectId:102}).allowed,false)
})

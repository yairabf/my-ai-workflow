import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {changeMission, identity} from './controller.mjs'
import {digest, openStore} from './store.mjs'
import {b1Grant} from './b1-grant.mjs'

function fixture(t) {
  const tmp = mkdtempSync(join(tmpdir(), 'ew-grant-'))
  t.after(() => rmSync(tmp, {recursive: true, force: true}))
  const checkout = join(tmp, 'checkout')
  mkdirSync(checkout)
  const subject = {projectId: 42, repository: 'example/demo', issue: 7, missionId: randomUUID(), base: 'a'.repeat(40)}
  const store = openStore(join(tmp, subject.missionId), fileURLToPath(new URL('../../', import.meta.url)), true)
  const doc = text => 'https://github.com/example/demo/issues/7\n\n' + text + '\n'
  changeMission(store, 'submit', [identity(subject.repository, subject.issue, subject.projectId), 'Test the parser'], 0)
  changeMission(store, 'record', ['ready', doc('**Checkout:** ' + checkout + '\n**Base branch:** main\n**Starting commit:** ' + subject.base + '\n\n## Readiness\n\nReady')], 1)
  changeMission(store, 'record', ['brief', doc('## Mission\n\nParser\n\n## Repository context\n\nCLI\n\n## Verified findings\n\nMissing tests')], 2)
  const plan = doc('## Mission and evidence\n\n' + store.read(3).mission.brief +
    '\n\n## Planned changes\n\nParser\n\n## Acceptance criteria\n\nStable\n\n## Verification\n\nTests\n**Required unit tests:** ["node --test"]\n\n## Human approval\n\n**Decision:** Pending')
  changeMission(store, 'record', ['plan', plan], 3, false, undefined, {privateDispatch: true})
  assert.equal(store.read(4).mission.privatePlan, true)
  changeMission(store, 'approve', [store.read(4).mission.plans.at(-1).file], 4)
  const policy = {projectId: subject.projectId, repository: subject.repository, execution: true, corrections: true, publication: true}
  const decision = {...subject, ...policy, decisionRevision: 4, planDigest: digest(plan)}
  return {store, revision: 5, mission: store.read(5).mission, subject, policy, decision}
}

test('an exact human decision never inherits additional project privileges', t => {
  const f = fixture(t)
  const grant = b1Grant({...f, decision: {...f.decision, publication: false}})
  assert.deepEqual(grant, {decisionRevision: 4, planDigest: f.decision.planDigest,
    approvalDigest: f.mission.plans.at(-1).approved.slice(-67, -3), execution: true, corrections: true, publication: false})
  assert.ok(Object.isFrozen(grant))
  assert.deepEqual(f.store.revisions(), [5,4,3,2,1])
  for (const scope of ['execution', 'corrections', 'publication']) {
    assert.throws(() => b1Grant({...f, policy: {...f.policy, [scope]: false}}))
    assert.throws(() => b1Grant({...f, decision: {...f.decision, [scope]: 'true'}}))
  }
  assert.throws(() => b1Grant({...f, policy: undefined}))
  assert.throws(() => b1Grant({...f, decision: {...f.decision, merge: true}}))
})

test('subject, policy and human approval must agree with the current EW attempt', t => {
  const f = fixture(t)
  for (const [key, value] of Object.entries({projectId: 41, repository: 'other/demo', issue: 8,
    missionId: randomUUID(), base: 'b'.repeat(40), decisionRevision: 3, planDigest: 'c'.repeat(64)})) {
    const decision = {...f.decision, [key]: value}
    assert.throws(() => b1Grant({...f, decision}))
    if (key in f.subject) {
      const subject = {...f.subject, [key]: value}
      const policy = key in f.policy ? {...f.policy, [key]: value} : f.policy
      assert.throws(() => b1Grant({...f, decision, subject, policy}))
    }
  }
  assert.throws(() => b1Grant({...f, policy: {...f.policy, projectId: 43}}))
  assert.throws(() => b1Grant({...f, revision: 4, mission: f.store.read(4).mission}))
  assert.throws(() => b1Grant({...f, mission: {...f.mission, stage: 'delivery'}}))
  writeFileSync(join(f.store.root, 'external-ci-1.json'), '{}')
  assert.throws(() => b1Grant(f), /diagnosis/)
})

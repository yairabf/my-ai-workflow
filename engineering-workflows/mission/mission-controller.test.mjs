import { implementationApproval } from './implementation-approval.mjs'
import { saveRecipe } from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'
import { openStore as fixtureStore } from './store.mjs'
import { callTool, tools } from './tools.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {cli, issue, commits, fixture, implementation, review} from './fixtures/mission-fixture.mjs'

function confirmCompletion(f, head) {
  const store = fixtureStore(f.state,process.cwd(),false)
  const {mission} = store.read(f.revision)
  const file = store.saveArtifact('complete','Confirmed merge fixture')
  writeFileSync(join(store.root,mission.file+'-complete-'+mission.delivery.at(-1).file+'.json'),JSON.stringify({
    role:'complete',startedRevision:mission.startedRevision,head,mergeCommit:commits[1],mergeAuthority:'Human merge observed',file}))
}

function recordRegressionFixture(f, head, outcome = 'Pass') {
  const passed = outcome === 'Pass'
  assert.equal(spawnSync('git',['init','-q',f.target]).status,0)
  const requirement = {id:'help',command:'node cli.mjs --help',expected:'option'}
  const {revision} = saveRecipe(f.target,{runtime:'Node 22',dependencies:'none',build:'none',environment:'fixture',readiness:'none',fixtures:'none',cleanup:'remove fixture',ci:'none',requirements:[requirement]})
  const session = '12345678-1234-4234-8234-123456789abc'
  const evidence = {head,artifact:head,environment:'fixture',cleanCheckout:head,cleanup:{status:'Passed',actions:'removed fixture'},results:[{...requirement,head,artifact:head,environment:'fixture',source:'Local',status:passed?'Passed':'Failed',exit:passed?0:1,observed:passed?'option':'missing',...(!passed?{repeatExit:1,reproduction:'Repeated same command'}:{})}]}
  const document = ['**Head:** '+head,'**PR:** https://github.com/example/demo/pull/8','**Recipe:** '+revision,'**Session:** '+session,'**Outcome:** '+outcome,'## Evidence',JSON.stringify(evidence)].join('\n\n')
  const store = fixtureStore(f.state,process.cwd(),false)
  const file = store.saveArtifact('stage-output',issue+'\n\n'+document+'\n')
  writeFileSync(join(f.state,'session-'+session+'.json'),JSON.stringify({sessionId:session,repository:'example/demo',number:7,revision:f.revision,stage:'regression',file,execution:{head,artifact:head,environment:'fixture',clean:true,cleaned:true,sessionId:session,commands:Array.from({length:passed?1:2},()=>({command:requirement.command,sourceHead:head,finalHead:head,sessionId:session,exit:passed?0:1,output:passed?'option':'missing'}))},modelEvidence:{selected:{provider:'fixture',model:'fixture'}}}))
  f.record('regression',document,passed?'delivered':'repair')
}

function prepare(f, submitted = false) {
  if (!submitted) f.accept(f.submit, 'preparation')
  f.record('ready', f.setup, 'investigation')
  return investigate(f)
}

function investigate(f) {
  f.record('brief', '# Investigation brief\n\n## Mission\n\nCLI help.\n\n## Repository context\n\nmain.\n\n## Verified findings\n\nThe help omits the option.', 'planning')
  f.record('clarification', '# Clarification\n\nHelp must list the option value.', 'planning')
  return [
    '# Implementation plan',
    '## Mission and evidence\n\nUse ' + f.saved('brief') + '.',
    '## Planned changes\n\nUpdate help.',
    '## Acceptance criteria\n\nHelp lists the option.',
    '## Verification\n\nRun the CLI help command.',
    '## Human approval\n\n**Decision:** Pending',
  ].join('\n\n')
}

function filename(output, label) {
  const match = output.match(new RegExp('^' + label + ': (.+)$', 'm'))
  assert.ok(match, output)
  return match[1].split('/').at(-1)
}

function deliver(commit, ci, advisory) {
  return [
    '# GitHub delivery',
    '**PR:** https://github.com/example/demo/pull/8',
    '**Head:** ' + commit,
    '**CI:** ' + ci,
    '**Verification evidence:** ' + 'a'.repeat(64),
    '**Advisory review:** ' + advisory,
    '## Evidence\n\nFixture check results.',
  ].join('\n\n')
}

test('EW-01 requires current investigation evidence and criteria before plan approval', (t) => {
  const f = fixture(t)
  f.accept(f.submit, 'preparation')
  f.record('ready', f.setup, 'investigation')
  f.reject('brief', '# Brief\n## Mission\nHelp\n## Repository context\nmain\n## Verified findings\n', /Verified findings/)
  const plan = investigate(f)
  const current = f.saved('brief')
  const stale = 'brief-' + 'a'.repeat(64) + '.md'
  f.reject('plan', plan.replace('Help lists the option.', ''), /Acceptance criteria/)
  for (const evidence of ['no citation', stale, current + ' and ' + stale]) {
    f.reject('plan', plan.replace(current, evidence), /investigation brief/)
  }
  const first = filename(f.record('plan', plan, 'approval'), 'Pending plan')
  const revised = plan.replace(current, current + ' and ' + current).replace('Update help.', 'Document the option.')
  const second = filename(f.record('plan', revised, 'approval'), 'Pending plan')
  assert.notEqual(first, second)
  const result = f.raw(['--at', String(f.revision), 'approve', first])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /current pending plan/)
  f.accept(['approve', second], 'implementation')
})

test('recovers the same mission, rejects competing creation, and ignores an interrupted transition', async (t) => {
  const f = fixture(t)
  const run = (args) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, '--state', f.state, ...args], { stdio: 'ignore' })
    child.on('error', reject)
    child.on('close', resolve)
  })
  const second = ['submit', 'example/other', '7', f.file('Goal: other mission.')]
  const winners = await Promise.all([run(f.submit), run(second)])
  assert.deepEqual(winners.toSorted(), [0, 1])
  const firstMission = winners[0] === 0 ? f.submit : second
  const first = f.raw(['status', firstMission[1], '7'])
  assert.match(first.stdout, /preparation · revision 1/)
  const replay = f.raw(firstMission)
  assert.equal(replay.status, 0, replay.stderr)
  assert.match(replay.stdout, /Already accepted at revision 1/)
  assert.match(f.raw(['status']).stdout, /preparation · revision 1/)
  assert.equal(f.raw(['--at', '1', ...second]).status, 1)

  const hook = join(f.dir, 'interrupt.mjs')
  writeFileSync(hook, `
    import fs from 'node:fs'
    import { syncBuiltinESMExports } from 'node:module'
    const link = fs.linkSync
    fs.linkSync = (source, destination) => {
      if (destination.endsWith('/mission-2.json')) process.exit(79)
      return link(source, destination)
    }
    syncBuiltinESMExports()
  `)
  const ready = f.setup.replace('Initiate verified.',
    'Initiate verified for https://github.com/' + firstMission[1] + '/issues/7.')
  const args = ['--at', '1', 'record', 'ready', f.file(ready)]
  assert.equal(f.raw(args, ['--import', hook]).status, 79)
  assert.match(f.raw(['status']).stdout, /preparation · revision 1/)
  assert.match(f.raw(args).stdout, /investigation · revision 2/)
  assert.match(f.raw(args).stdout, /Already accepted at revision 2/)
  writeFileSync(join(f.state, 'mission-2.json'), '{broken')
  assert.match(f.raw(['status']).stderr, /Invalid mission state at revision 2/)
})

test('implementation approval binds saved plan bytes and the human decision revision', (t) => {
  const f = fixture(t)
  const plan = prepare(f)
  const pending = filename(f.record('plan', plan, 'approval'), 'Pending plan')
  const store = fixtureStore(f.state, process.cwd(), false)
  const decision = f.revision
  assert.throws(() => implementationApproval(store, decision, store.read(decision).mission), /human decision/)
  const approved = filename(f.accept(['approve', pending], 'implementation'), 'Approved plan')
  const {mission} = store.read(f.revision)
  assert.deepEqual(implementationApproval(store, f.revision, mission), {
    decisionRevision: decision, plan: pending, approved, digest: approved.slice(14, -3),
  })
  assert.throws(() => implementationApproval(store, f.revision, {...mission, number: mission.number + 1}), /human decision/)
  writeFileSync(join(f.state, approved), 'changed')
  assert.throws(() => implementationApproval(store, f.revision, mission), /handoff was changed/)
})

test('EW-10 requires approval of the current revision and fresh review when the PR head changes', (t) => {
  const f = fixture(t)
  const statusTool = tools.find(tool => tool.name === 'mission_status')
  const status = (args = {}) => callTool(f.state, statusTool, args)
  const plan = prepare(f)
  const draft = filename(f.record('plan', plan, 'approval'), 'Pending plan')
  assert.equal(status().pendingPlan, readFileSync(join(f.state, draft), 'utf8'))
  f.record('plan-feedback', 'Clarify the example.', 'planning')
  const restoredPlanning = f.raw(['status']).stdout
  assert.equal(filename(restoredPlanning, 'Plan draft to revise'), draft)
  assert.match(restoredPlanning, /Plan feedback:/)
  assert.match(restoredPlanning, /Investigation brief:/)
  assert.equal(filename(f.record('plan', plan, 'approval'), 'Pending plan'), draft)
  f.record('plan-feedback', 'Revise the example now.', 'planning')
  const pending = filename(f.record('plan', plan.replace('Update help.', 'Update help and clarify it.'), 'approval'), 'Pending plan')
  f.reject('candidate', implementation(f, pending, commits[0]), /during approval/)
  f.accept(['approve', pending], 'implementation')
  const firstApproval = f.saved('approved-plan')
  const revised = filename(f.record('plan', plan.replace('Update help.', 'Update help and its example.'), 'approval'), 'Pending plan')
  assert.match(f.raw(['--at', String(f.revision), 'approve', pending]).stderr, /current pending plan/)
  assert.equal(status().approvedPlan, null)
  assert.equal(status().pendingPlan, readFileSync(join(f.state, revised), 'utf8'))
  const approved = filename(f.accept(['approve', revised], 'implementation'), 'Approved plan')
  assert.equal(status().pendingPlan, null)
  assert.notEqual(approved, firstApproval)
  assert.match(readFileSync(join(f.state, approved), 'utf8'), /\*\*Decision:\*\* Approved/)
  assert.match(f.raw(['status']).stdout, new RegExp(approved))
  f.reject('candidate', implementation(f, firstApproval, commits[0]), /current approved plan/)
  const ambiguous = firstApproval + ' (also ' + approved + ')'
  f.reject('candidate', implementation(f, ambiguous, commits[0]), /exactly one approved plan/)
  for (const base of ['main', 'refs/heads/main']) {
    f.reject('candidate', implementation(f, approved, commits[0]).replace('**Branch:** feature/help', '**Branch:** ' + base), /dedicated branch/)
  }
  const alias = join(f.dir, 'checkout-alias')
  symlinkSync(f.target, alias, 'dir')
  for (const checkout of [f.target, f.target + '/.', alias]) {
    f.reject('candidate', implementation(f, approved, commits[0]).replace(f.worktree, checkout), /dedicated implementation worktree/)
  }
  const input = f.record('candidate', implementation(f, approved, commits[0]), 'review')
  const evidence = filename(input, 'Test evidence')
  assert.doesNotMatch(readFileSync(join(f.state, evidence), 'utf8'), /Private developer notes/)
  f.reject('review', review(approved, commits[1], 'Pass — fixture passed'), /exact current candidate SHA/)
  f.reject('review', review(ambiguous, commits[0], 'Pass — fixture passed'), /exactly one approved plan/)
  f.record('review', review(approved, commits[0], 'Pass — fixture passed'), 'delivery')
  f.record('delivery', deliver(commits[0], 'Failed', 'Pending'), 'delivery')
  f.record('delivery', deliver(commits[1], 'Passed', 'Resolved'), 'delivery-head-changed')
  f.reject('delivery', deliver(commits[0], 'Passed', 'Resolved'), /during delivery-head-changed/)
  f.reject('candidate', implementation(f, approved, commits[2]), /newly reported PR head/)
  f.record('head-changed', deliver(commits[0], 'Passed', 'Resolved'), 'delivery-head-changed')
  f.reject('candidate', implementation(f, approved, commits[1]), /newly reported PR head/)
  const returned = f.record('candidate', implementation(f, approved, commits[0]), 'review')
  assert.doesNotMatch(returned, /Review \(Pass\)/)
  f.record('review', review(approved, commits[0], 'Pass — reviewed the returned head'), 'delivery')
  f.record('head-changed', deliver(commits[1], 'Pending', 'Pending'), 'delivery-head-changed')
  f.record('head-changed', deliver(commits[2], 'Pending', 'Pending'), 'delivery-head-changed')
  f.reject('candidate', implementation(f, approved, commits[1]), /newly reported PR head/)
  f.record('candidate', implementation(f, approved, commits[2]), 'review')
  f.reject('delivery', deliver(commits[2], 'Passed', 'Resolved'), /during review/)
  f.reject('review', review(approved, commits[0], 'Pass — fixture passed'), /exact current candidate SHA/)
  f.record('review', review(approved, commits[2], 'Pass — reviewed the new head'), 'delivery')
  f.reject('delivery', deliver(commits[0], 'Passed', 'Resolved'), /superseded candidate SHA/)
  f.record('delivery', deliver(commits[2], 'Passed', 'Resolved'), 'regression')
  assert.match(f.raw(['status']).stdout, /CI: Passed · Advisory review: Resolved/)
  f.record('head-changed', deliver(commits[0], 'Passed', 'Resolved'), 'delivery-head-changed')
  f.reject('delivery', deliver(commits[0], 'Passed', 'Resolved'), /during delivery-head-changed/)
  f.record('candidate', implementation(f, approved, commits[0]), 'review')
  f.record('head-changed', deliver(commits[1], 'Pending', 'Pending'), 'delivery-head-changed')
  f.record('candidate', implementation(f, approved, commits[1]), 'review')
  const blocked = f.record('review', review(approved, commits[1], '**Blocked** — need verification'), 'review-blocked')
  assert.match(blocked, /Unsuccessful repairs: 0/)
  f.record('head-changed', deliver(commits[0], 'Pending', 'Pending'), 'delivery-head-changed')
  f.reject('review', review(approved, commits[1], 'Pass — superseded head'), /during delivery-head-changed/)
  const freshReview = f.record('candidate', implementation(f, approved, commits[0]), 'review')
  assert.doesNotMatch(freshReview, /Review \(Pass\)/)
  assert.match(freshReview, /Unsuccessful repairs: 0/)
  const freshDelivery = f.record('review', review(approved, commits[0], 'Pass — reviewed the returning head'), 'delivery')
  assert.doesNotMatch(freshDelivery, /CI: Passed/)
  f.record('delivery', deliver(commits[0], 'Passed', 'Resolved'), 'regression')
  recordRegressionFixture(f, commits[0])
  const delivered = status()
  assert.equal(delivered.prUrl, 'https://github.com/example/demo/pull/8')
  confirmCompletion(f, commits[0])
  f.accept(['submit', 'example/new', '7', f.file('New goal.')], 'preparation')
  const historical = status({ repository: 'example/demo', issue: 7 })
  assert.deepEqual(historical, { ...delivered, nextAction: 'Historical record. Run status for the current mission.' })
  assert.match(f.raw(['status', 'example/demo', '7']).stdout, /Historical record/)
})

// Persist an older registered mission without the service-owned repair diagnosis setting.
async function legacyRepairMission(f, config) {
  const {changeMission, identity} = await import('./controller.mjs')
  const store = fixtureStore(f.state, process.cwd(), true)
  const result = changeMission(store, 'submit', [identity(config.repository, 7, config.projectId), 'Show a fixture option.'], 0)
  return {...result, jobId:config.projectId + '-7-' + result.revision}
}

for (const mode of ['legacy', 'private']) test(mode + ' preserves blocked reviews and counts only completed unsuccessful repairs', async (t) => {
  const f = fixture(t)
  const {serviceCall,serviceTools,tick} = await import('./service.mjs')
  const config = {state:f.state,repository:'example/demo',projectId:101}
  const tool = name => serviceTools.find(t => t.name === name)
  if (mode === 'private') execFileSync('git', ['init', '-q', f.target])
  const start = mode === 'legacy' ? await legacyRepairMission(f, config) :
    serviceCall(config,tool('submit_mission'),{repository:config.repository,issue:7,requestId:'private-pause',markdown:'Show a fixture option.'})
  if (mode === 'private') config.adapter = 'direct-docker-pi-private'
  f.syncRevision(start.revision)
  const pending = filename(f.record('plan', prepare(f,true), 'approval'), 'Pending plan')
  const approved = filename(f.accept(['approve', pending], 'implementation'), 'Approved plan')
  f.record('candidate', implementation(f, approved, commits[0]), 'review')
  let output = f.record('review', review(approved, commits[0], '**Changes requested** — add the confirmed missing example; coverage evidence is also missing'), 'repair')
  assert.match(output, /Unsuccessful repairs: 0/)
  for (const round of [1, 2]) {
    const requested = filename(output, 'Outstanding findings')
    const repair = f.record('repair', implementation(f, approved, commits[round],
      '## Repair details\n\nFollowing ' + requested + ' for ' + commits[round - 1] + '.'), 'review')
    const repairReference = filename(repair, 'Repair handoff reference')
    const details = '## Repair review\n\nReviewed ' + repairReference + ' for ' + requested + '.'
    if (round === 1) {
      const blockedReport = review(approved, commits[round], 'Blocked — need help output', details)
      const blocked = f.record('review', blockedReport, 'review-blocked')
      assert.match(blocked, /Unsuccessful repairs: 0/)
      const {needsReviewEvidence} = await import('./transitions.mjs')
      const {roleInputs} = await import('../builder/mission-role.mjs')
      const store = fixtureStore(f.state, process.cwd(), false)
      const mission = () => store.read(f.revision).mission
      assert.equal(needsReviewEvidence(mission()), true)
      assert.match(roleInputs(mission(), store), /need help output/)
      f.record('worker-evidence', '**Candidate:** ' + commits[round] + '\n\n## Evidence\nPartial help output attached.', 'review')
      assert.match(roleInputs(mission(), store), /Partial help output attached/)

      const stillBlocked = f.record('review', blockedReport, 'review-blocked')
      assert.match(stillBlocked, /Unsuccessful repairs: 0/)
      assert.equal(needsReviewEvidence(mission()), false)
      const blockedStatus = serviceCall(config,tool('mission_status'),{})
      assert.equal(blockedStatus.activeRole, null)
      assert.match(blockedStatus.blocker, /Inspect the saved review/)
      assert.doesNotMatch(JSON.stringify(blockedStatus), /need help output/)
      tick(config, () => assert.fail('An unresolved evidence blocker dispatched a developer'))

      f.record('evidence', '**Candidate:** ' + commits[round] + '\n\nHelp output attached.', 'review')
      assert.equal((f.raw(['status']).stdout.match(/Review \(Blocked\)/g) ?? []).length, 2)
    }
    const body = f.file(review(approved, commits[round], 'Changes requested — example still missing', details))
    const at = String(f.revision)
    output = f.accept(['record', 'review', body], round === 1 ? 'repair' : 'repair-paused')
    assert.match(output, new RegExp('Unsuccessful repairs: ' + round))
    assert.match(f.raw(['--at', at, 'record', 'review', body]).stdout, /Already accepted/)
  }
  assert.match(output, new RegExp('Repair 1 candidate: ' + commits[1]))
  assert.match(output, new RegExp('Repair 2 candidate: ' + commits[2]))
  assert.match(output, /Outstanding findings/)
  f.reject('repair', implementation(f, approved, commits[3]), /during repair-paused/)
  const status = serviceCall(config,tool('mission_status'),{})
  const decision = status.pendingDecision
  assert.equal(decision.kind,'continue_repair')
  assert.equal(decision.cause,'repair-budget-exhausted')
  assert.equal(decision.blockerFile,filename(output,'Outstanding findings'))
  if (mode === 'private') {
    assert.equal(fixtureStore(f.state,process.cwd(),false).read(f.revision).mission.automaticRepairDiagnosis,true)
    assert.match(status.nextAction,/Human decision required.*continue_repair/)
    assert.equal(status.blocker,status.nextAction)
  }
  assert.match(status.blocker,/Automatic repair budget exhausted/)
  assert.equal(status.activeRole,null)
  tick(config,()=>assert.fail('Exhausted repair ran'))
  const args = {repository:config.repository,issue:7,expectedRevision:decision.revision,head:decision.head,blockerFile:decision.blockerFile,resolution:'Operator authorizes one more repair.'}
  for (const mismatch of [{expectedRevision:decision.revision-1},{head:commits[1]},{blockerFile:'wrong'},{resolution:' '}])
    assert.throws(()=>serviceCall(config,tool('continue_repair'),{...args,...mismatch}),/Refresh/)
  const resumed = serviceCall(config,tool('continue_repair'),args)
  assert.equal(resumed.jobId,start.jobId)
  assert.throws(()=>serviceCall(config,tool('continue_repair'),args),/Refresh/)
  f.syncRevision(resumed.revision)
  const {mission} = fixtureStore(f.state,process.cwd(),false).read(resumed.revision)
  assert.equal(mission.stage,'repair')
  assert.equal(mission.failedRepairs,2)
  assert.equal(mission.round,3)
  assert.equal(mission.candidates.at(-1).worktree,f.worktree)
  assert.equal(mission.plans.at(-1).approved,approved)
  f.record('repair',implementation(f,approved,commits[3],'## Repair details\n\n'+decision.blockerFile+' '+decision.head),'review')
})

test('resumes investigation only with an answer to its saved question', t => {
  const f = fixture(t)
  f.accept(f.submit, 'preparation')
  f.record('ready', f.setup, 'investigation')
  f.record('investigation-question', '## Findings\nNo application code.\n## Question\nWhich cloud?\n## Why it matters\nThe deployment target changes the plan.', 'investigation-waiting')
  f.reject('brief', 'premature brief', /during investigation-waiting/)
  const question = f.saved('investigation-question')
  f.reject('investigation-answer', '## Answer\nAzure', /current investigation question/)
  const status = f.record('investigation-answer', question + '\n## Answer\nAzure', 'investigation')
  assert.ok(status.includes('Operator answer:'))
})

test('planner questions survive restart and resume with the linked operator answer', async t => {
  const {validatedKind} = await import('../builder/drive.mjs')
  const {roleInputs} = await import('../builder/mission-role.mjs')
  const {openStore} = await import('./store.mjs')
  const f = fixture(t)
  const plan = prepare(f)
  const question = '## Question\nShould help show examples?\n## Why it matters\nThis changes scope.'
  const kind = validatedKind({kind:'plan'}, null, issue+'\n'+question, issue)
  const status = f.record(kind, question, 'planning-waiting')
  const name = filename(status, 'Planner question')
  assert.match(f.raw(['status']).stdout, /planning-waiting/)
  f.reject('plan', plan, /during planning-waiting/)
  f.reject('clarification', '## Answer\nInclude examples.', /current planning question/)
  f.record('clarification', name+'\r\n## Answer\r\nInclude examples.', 'planning')
  const store = openStore(f.state, process.cwd(), false)
  const inputs = roleInputs(store.read(f.revision).mission,store)
  assert.ok(inputs.includes('Should help show examples?') && inputs.includes('Include examples.'))
  const pending = filename(f.record('plan', plan, 'approval'), 'Pending plan')
  f.accept(['approve', pending], 'implementation')
  const mission = store.read(f.revision).mission
  const developerInputs = roleInputs(mission, store)
  for (const evidence of [mission.ready.file, mission.brief, pending, mission.plans.at(-1).approved, 'Include examples.'])
    assert.ok(developerInputs.includes(evidence), evidence)
})

test('builder records identical CI evidence after fresh review and deduplicates later refreshes', async t => {
  const { deliver: builderDelivery } = await import('../builder/mission-role.mjs')
  const f = fixture(t)
  const initialized = spawnSync('git',['init','-q',f.target],{encoding:'utf8'})
  assert.equal(initialized.status,0,initialized.stderr)
  const pending = filename(f.record('plan', prepare(f), 'approval'), 'Pending plan')
  const approved = filename(f.accept(['approve', pending], 'implementation'), 'Approved plan')
  f.record('candidate', implementation(f, approved, commits[0]), 'review')
  f.record('review', review(approved, commits[0], 'Pass — verified'), 'delivery')
  const evidence = deliver(commits[1], 'Passed', 'Resolved')
  f.record('head-changed', evidence, 'delivery-head-changed')
  f.record('candidate', implementation(f, approved, commits[1]), 'review')
  f.record('review', review(approved, commits[1], 'Pass — verified again'), 'delivery')
  const publish = () => ({ kind: 'delivery', document: readFileSync(join(f.state, f.saved('delivery')), 'utf8') })
  const refresh = revision => builderDelivery(f.dir, {repository:'example/demo', number:7}, {revision}, publish)
  const status = refresh(f.revision)
  assert.match(status, /PR: https:\/\/github.com\/example\/demo\/pull\/8/)
  assert.match(status, /CI: Passed · Advisory review: Resolved/)
  assert.match(status, /Next: .*Regression/)
  assert.throws(() => refresh(f.revision + 1), /Mission changed before delivery/)
})

test('resuming an approved empty repository revisits investigation and approval on its initial commit', async t => {
  const { execFileSync } = await import('node:child_process')
  const { missionPacket } = await import('../builder/mission-role.mjs')
  const { openStore } = await import('./store.mjs')
  const f = fixture(t)
  const key = { repository: 'example/demo', number: 7 }
  const git = (...args) => execFileSync('git', args, { cwd: f.target, encoding: 'utf8' }).trim()
  git('init', '-qb', 'main')
  f.setup += '\n**Starting commit:** unborn'
  const pending = filename(f.record('plan', prepare(f), 'approval'), 'Pending plan')
  f.accept(['approve', pending], 'implementation')
  const packet = () => missionPacket(f.dir, key)
  assert.throws(packet, /Initialize and publish branch main/)
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-qm', 'Initialize')
  const head = git('rev-parse', 'HEAD')
  const next = packet()
  assert.equal(next.stage, 'investigation')
  assert.equal(next.base, head)
  assert.equal(next.revision, f.revision + 1)
  assert.equal(packet().revision, next.revision)
  assert.equal(execFileSync('git', ['-C', next.workspace, 'rev-parse', 'HEAD'], {encoding:'utf8'}).trim(), head)
  const store = openStore(f.state, process.cwd(), false)
  const { mission } = store.read(next.revision)
  assert.deepEqual(mission.plans, [])
  assert.equal(mission.brief, undefined)
  assert.ok(next.prompt.includes('Help must list the option value.'))
  assert.equal(f.raw(['approve', pending, '--at', String(next.revision)]).status, 1)
  assert.ok(store.read(f.revision).mission.plans[0].approved)
  const original = store.read(f.revision).mission
  const oldBrief = readFileSync(store.artifact(original.brief), 'utf8')
  const oldPlan = readFileSync(store.artifact(pending), 'utf8')
  const submitAt = (revision, ...args) => {
    const result = f.raw(['--at', String(revision), ...args])
    assert.equal(result.status, 0, result.stderr)
    return result.stdout
  }
  submitAt(next.revision, 'record', 'brief', f.file(oldBrief + '\nInspected ' + head))
  const newBrief = store.read(next.revision + 1).mission.brief
  const awaiting = submitAt(next.revision + 1, 'record', 'plan', f.file(oldPlan.replace(original.brief, newBrief)))
  const newPlan = filename(awaiting, 'Pending plan')
  assert.notEqual(newPlan, pending)
  assert.match(submitAt(next.revision + 2, 'approve', newPlan), / · implementation · /)
})

test('inline submission and CLI retry share the original revision', async t => {
  const { changeMission, identity } = await import('./controller.mjs')
  const { normalizeMarkdown, openStore } = await import('./store.mjs')
  const f = fixture(t)
  const store = openStore(f.state, fileURLToPath(new URL('../../', import.meta.url)), true)
  const text = readFileSync(f.submit[3], 'utf8').replaceAll('\n', '\r\n')
  const result = changeMission(store, 'submit', [identity('Example/Demo', 7), normalizeMarkdown(text)], 0)
  assert.equal(result.revision, 1)
  assert.match(f.raw(f.submit).stdout, /Already accepted at revision 1/)
  assert.deepEqual(store.revisions(), [1])
})

test('complete can retrieve a confirmed ticket after another mission starts', async t => {
  const f = fixture(t)
  const initialized = spawnSync('git', ['init', '-q', f.target], {encoding:'utf8'})
  assert.equal(initialized.status, 0, initialized.stderr)
  const {saveChoices} = await import('../.agents/skills/workflow-initiate/scripts/model-settings.mjs')
  const {proposedChoices} = await import('../.agents/skills/workflow-initiate/scripts/model-preferences.mjs')
  const choices = proposedChoices('openai-codex', ['gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna'])
  saveChoices(f.target, choices)
  const pending = filename(f.record('plan', prepare(f), 'approval'), 'Pending plan')
  const approved = filename(f.accept(['approve', pending], 'implementation'), 'Approved plan')
  f.record('candidate', implementation(f, approved, commits[0]), 'review')
  f.record('review', review(approved, commits[0], 'Pass — verified'), 'delivery')
  f.record('delivery', deliver(commits[0], 'Passed', 'Resolved'), 'regression')
  recordRegressionFixture(f, commits[0])
  confirmCompletion(f, commits[0])
  const next = join(f.dir, 'next.md')
  writeFileSync(next, 'https://github.com/example/demo/issues/8\n\nAnother mission.')
  f.accept(['submit', 'example/demo', '8', next], 'preparation')
  const observed = {url: 'https://github.com/example/demo/pull/8', state: 'MERGED', headRefOid: commits[0],
    baseRefName: 'main', headRefName: 'feature/help', isCrossRepository: false, headRepositoryOwner: {login: 'example'}, headRepository: {name: 'demo'}, mergedAt: '2026-12-02T00:00:00Z', mergeCommit: {oid: commits[1]}}
  writeFileSync(join(f.dir, 'gh'), '#!/bin/sh\necho ' + "'" + JSON.stringify(observed) + "'\n", {mode: 0o700})
  const stage = fileURLToPath(new URL('../builder/stage.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [stage, 'delivery-role', f.dir, 'example/demo', '7'], {
    input: JSON.stringify({role:'complete'}), encoding: 'utf8', env: {...process.env, PATH: f.dir + ':' + process.env.PATH},
  })
  assert.equal(result.status, 0, result.stderr)
  const packet = JSON.parse(result.stdout)
  assert.equal(packet.document, 'Confirmed merge fixture')
})

test('advance plan decisions bind to the current plan and pause without readiness or effective authority', t => {
  const f = fixture(t)
  const choices = join(f.dir, 'choices.json')
  writeFileSync(choices, JSON.stringify({plan: true, merge: false}))
  assert.equal(f.raw(['approvals-save', 'example/demo', '7', choices]).status, 0)
  assert.deepEqual(JSON.parse(f.raw(['approvals-show', 'example/demo', '7']).stdout), {plan: true, merge: false})
  const draft = prepare(f)
  const pending = f.record('plan', draft, 'approval')
  assert.match(pending, /readiness must be confirmed/)
  f.record('plan-feedback', 'Confirm scope and verification.', 'planning')
  const ready = draft + '\n\n**Plan readiness:** Scoped and unambiguous'
  const result = f.record('plan', ready, 'implementation')
  const approved = filename(result, 'Approved plan')
  assert.match(readFileSync(join(f.state, approved), 'utf8'), /Approval authority:\*\* Advance project grant/)
  writeFileSync(choices, JSON.stringify({plan: false, merge: false}))
  assert.equal(f.raw(['approvals-save', 'example/demo', '7', choices]).status, 0)
  writeFileSync(choices, JSON.stringify({plan: true, merge: false}))
  assert.equal(f.raw(['approvals-save', 'example/demo', '7', choices]).status, 0)
  const replacement = f.record('plan', ready.replace('Update help.', 'Update option help.'), 'approval')
  assert.match(replacement, /original grant was revoked/)
})

test('all four setup combinations enforce plan approval at mission start; late grants and malformed settings pause', t => {
  for (const plan of [false, true]) for (const merge of [false, true]) {
    const f = fixture(t)
    const choices = join(f.dir, 'choices.json')
    writeFileSync(choices, JSON.stringify({plan, merge}))
    assert.equal(f.raw(['approvals-save', 'example/demo', '7', choices]).status,0)
    const draft = prepare(f) + '\n\n**Plan readiness:** Scoped and unambiguous'
    if (!plan) {
      writeFileSync(choices, JSON.stringify({plan:true,merge}))
      assert.equal(f.raw(['approvals-save', 'example/demo', '7', choices]).status,0)
    }
    const status = f.record('plan', draft, plan ? 'implementation' : 'approval')
    assert.match(status, plan ? /Approved plan:/ : /no grant at mission start/)
  }
  const f = fixture(t)
  const draft = prepare(f) + '\n\n**Plan readiness:** Scoped and unambiguous'
  writeFileSync(join(f.state,'approval-example%2Fdemo.json'), '{invalid')
  assert.match(f.record('plan',draft,'approval'), /Cannot read approval settings/)
})


test('advance approval accepts literal markup but pauses for actual template placeholders', t => {
  for (const replacement of ['Update the `<button>` accessible name.', '<change in build order, with affected files or areas>']) {
    const f = fixture(t)
    const choices = join(f.dir, 'choices.json')
    writeFileSync(choices, JSON.stringify({plan:true,merge:false}))
    assert.equal(f.raw(['approvals-save','example/demo','7',choices]).status,0)
    const plan = prepare(f).replace('Update help.',replacement) + '\n\n**Plan readiness:** Scoped and unambiguous'
    const placeholder = replacement.startsWith('<change')
    const status = f.record('plan',plan,placeholder ? 'approval' : 'implementation')
    assert.match(status,placeholder ? /readiness must be confirmed/ : /Plan approval authority: Advance project grant/)
  }
})

test('builder regression demonstrations through packet, capture and controller result', async t => {
  const {drive} = await import('../builder/drive.mjs')
  const {install} = await import('../install.mjs')
  const {saveChoices} = await import('../.agents/skills/workflow-initiate/scripts/model-settings.mjs')
  const {proposedChoices} = await import('../.agents/skills/workflow-initiate/scripts/model-preferences.mjs')
  const {currentRegression} = await import('./regression.mjs')
  const {mergeReviewedPR} = await import('../builder/merge.mjs')
  const f = fixture(t)
  const git = (cwd,...args) => execFileSync('git',args,{cwd,encoding:'utf8'}).trim()
  git(f.target,'init','-q','-b','main')
  install(f.target, commits[4])
  for (const root of ['.agents','.claude']) assert.ok(existsSync(join(f.target,root,'skills/workflow-regression/SKILL.md')))
  const choices = proposedChoices('openai-codex',['gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna'])
  saveChoices(f.target,choices)
  const requirement = {id:'help',command:'node cli.mjs',expected:'option'}
  const recipe = {runtime:process.version,dependencies:'none',build:'none',environment:'fixture',readiness:'none',fixtures:'none',cleanup:'remove fixture',ci:'none',requirements:[requirement]}
  const {revision:recipeId} = saveRecipe(f.target,recipe)
  git(f.worktree,'init','-q','-b','feature/help')
  const commit = text => {
    writeFileSync(join(f.worktree,'cli.mjs'),text)
    git(f.worktree,'add','.')
    git(f.worktree,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture')
    return git(f.worktree,'rev-parse','HEAD')
  }
  const a = commit('console.log("option")')
  f.setup += '\n**Starting commit:** '+a
  const approved = filename(f.accept(['approve',filename(f.record('plan',prepare(f),'approval'),'Pending plan')],'implementation'),'Approved plan')
  const store = fixtureStore(f.state,process.cwd(),false)
  const saved = () => store.read(store.revisions()[0])
  const stagePath = fileURLToPath(new URL('../builder/stage.mjs',import.meta.url))
  const stage = (op,data) => execFileSync(process.execPath,[stagePath,op,f.dir,'example/demo','7'],{encoding:'utf8',input:JSON.stringify(data ?? {} )}).trim()
  const sessions = new Set()
  async function regress(outcome, expectedStage, fault) {
    let packet, removed = false
    const attempt = drive({root:f.dir,source:f.dir,writer:'writer',reader:'reader',
      stage(_writer,op,data) {
        if (op === 'packet') {
          if (packet) return '{}'
          packet = JSON.parse(stage(op))
          assert.equal(packet.kind,'regression')
          assert.deepEqual(packet.requested,choices.regression)
          // Replace Docker transport with a local detached clone of the packet source.
          git(f.dir,'clone','-q','--no-local',packet.reviewSource,packet.workspace)
          git(packet.workspace,'checkout','-q','--detach',packet.candidate)
          return JSON.stringify({...packet,reviewSource:undefined})
        }
        return stage(op,data)
      },
      docker(args) {
        if (args[0] === 'inspect' || args[0] === 'run') return 'fixture-box'
        if (args[0] === 'rm') {
          if (fault === 'cleanup' && !removed) {removed = true; throw Error('Interrupted cleanup')}
          removed = true; return ''
        }
        if (args.includes('git')) return git(packet.workspace,...args.slice(args.indexOf('git')+1))
        if (args.includes('sh')) return 'fixture'
        if (args.includes('rm')) {rmSync(args.at(-1),{recursive:true,force:true}); return ''}
        if (args.includes('test')) {assert.ok(!existsSync(args.at(-1))); return ''}
        throw Error('Unexpected fixture operation '+args)
      },
      runRole(_reader,_staging,_prompt,_box,sessionId,role,requested,observe) {
        assert.equal(role,'regression')
        assert.deepEqual(requested,choices.regression)
        assert.ok(!sessions.has(sessionId)); sessions.add(sessionId)
        const head = packet.candidate
        const evidence = {head,artifact:head,environment:'fixture',cleanCheckout:head,cleanup:{status:'Passed',actions:'No role-owned resources require separate cleanup'},results:[]}
        if (outcome === 'Blocked') evidence.reason = 'Required fixture unavailable'
        else {
          const attempts = outcome === 'Pass' ? 1 : 2
          for (let i=0;i<attempts;i++) {
            const run = spawnSync(process.execPath,['cli.mjs'],{cwd:packet.workspace,encoding:'utf8'})
            const output = run.stdout.trim()
            assert.equal(run.status,outcome === 'Pass' ? 0 : 1)
            observe({sessionId,command:requirement.command,sourceHead:git(packet.workspace,'rev-parse','HEAD'),finalHead:git(packet.workspace,'rev-parse','HEAD'),exit:run.status,output})
            if (!i) evidence.results.push({...requirement,head,artifact:head,environment:'fixture',source:'Local',status:run.status ? 'Failed':'Passed',exit:run.status,observed:output,...(run.status ? {repeatExit:1,reproduction:'Repeated same command'}:{})})
          }
        }
        return {sessionId,modelEvidence:{selected:requested},result:[issue,'**Head:** '+head,'**PR:** https://github.com/example/demo/pull/8','**Recipe:** '+recipeId,'**Session:** '+sessionId,'**Outcome:** '+outcome,'## Evidence',(fault === 'malformed' ? 'Unexpected prose\n' : '')+JSON.stringify(evidence)].join('\n\n')}
      },
    })
    if (fault) {
      await assert.rejects(attempt, /Interrupted cleanup|Builder operation failed/)
      assert.equal(saved().mission.stage,'regression')
      assert.ok(!existsSync(join(f.state,'role-result-'+saved().revision)))
      assert.ok(!existsSync(packet.workspace))
      return packet.workspace
    }
    await attempt
    assert.ok(removed && !existsSync(packet.workspace) && existsSync(f.worktree))
    assert.equal(saved().mission.stage,expectedStage)
    f.syncRevision(saved().revision)
  }
  f.record('candidate',implementation(f,approved,a),'review')
  f.record('review',review(approved,a,'Pass - verified'),'delivery')
  f.record('delivery',deliver(a,'Passed','Resolved'),'regression')
  const interrupted = await regress('Pass','regression','cleanup')
  const malformed = await regress('Pass','regression','malformed')
  assert.notEqual(interrupted,malformed)
  sessions.clear()
  await regress('Pass','delivered')
  assert.ok(currentRegression(saved().mission))
  saveRecipe(f.target,{...recipe,cleanup:'changed cleanup requirement'})
  assert.equal(currentRegression(saved().mission),false)
  saveRecipe(f.target,recipe)
  assert.ok(currentRegression(saved().mission))
  const b = commit('console.log("missing"); process.exit(1)')
  f.record('head-changed',deliver(b,'Pending','Pending'),'delivery-head-changed')
  f.record('candidate',implementation(f,approved,b),'review')
  f.record('review',review(approved,b,'Pass - verified'),'delivery')
  f.record('delivery',deliver(b,'Passed','Resolved'),'regression')
  assert.equal(currentRegression(saved().mission),false)
  assert.throws(()=>mergeReviewedPR(store,saved(),()=>assert.fail('host contacted')), /passing delivery/)
  await regress('Product failure','repair')
  const failure = saved().mission.candidates.at(-1).regression.at(-1).file
  const c = commit('console.log("option");')
  f.record('repair',implementation(f,approved,c,'## Repair details\n\n'+failure+' '+b),'review')
  const repaired = saved().mission.candidates.at(-1)
  assert.equal(repaired.requestedBy.file,failure)
  f.record('review',review(approved,c,'Pass - verified','## Repair review\n\n'+repaired.file+' '+failure),'delivery')
  f.record('delivery',deliver(c,'Passed','Resolved'),'regression')
  assert.equal(currentRegression(saved().mission),false)
  await regress('Blocked','regression-blocked')
  assert.equal(currentRegression(saved().mission),false)
  assert.equal(JSON.parse(stage('packet')).kind,undefined)
  const blocked = saved().mission.candidates.at(-1).regression.at(-1)
  const beforeRetry = saved().mission
  const paused = await drive({reader:'reader',writer:'writer',
    docker(args) { assert.equal(args[0],'inspect'); return 'fixture-image' },
    stage(_writer,op,data) { return stage(op,data) },
    runRole() { assert.fail('Blocked regression dispatched without operator decision') },
  })
  assert.match(paused,/regression-blocked/)
  f.record('delivery',deliver(c,'Passed','Resolved'),'regression-blocked')
  f.reject('continue','No resolution field', /Resolution/)
  const resolution = '**Resolution:** Required fixture restored.'
  const stale = f.raw(['--at',String(f.revision-1),'record','continue',f.file(resolution)])
  assert.notEqual(stale.status,0)
  f.record('continue',resolution,'regression')
  f.reject('continue',resolution,/during regression/)
  assert.equal(saved().mission.round,beforeRetry.round)
  assert.equal(saved().mission.failedRepairs,beforeRetry.failedRepairs)
  await regress('Pass','delivered')
  assert.ok(currentRegression(saved().mission))
  const history = saved().mission.candidates.at(-1).regression
  assert.deepEqual(history.at(-2),blocked)
  assert.equal(history.at(-1).head,c)
  assert.notEqual(history.at(-1).session,blocked.session)
  assert.equal(sessions.size,4)
  for (const session of sessions) {
    const receipt = JSON.parse(readFileSync(join(f.state,'session-'+session+'.json'),'utf8'))
    assert.equal(receipt.execution.sessionId,session)
    assert.equal(receipt.execution.cleaned,true)
    assert.deepEqual(receipt.modelEvidence.selected,choices.regression)
  }
  assert.equal(saved().mission.candidates[0].regression[0].outcome,'Pass')
  // A late CI failure must reopen even an already approved delivered mission.
  const {mergeSummary, approveMerge, manualMergeAllowed} = await import('./merge-decision.mjs')
  const prior = mergeSummary(saved().mission,saved().revision)
  approveMerge(store,saved().mission,saved().revision,{...prior,expectedRevision:prior.revision})
  assert.ok(manualMergeAllowed(store,saved().mission,saved().revision))
  const refresh = JSON.parse(stage('packet'))
  assert.equal(refresh.kind,'delivery')
  assert.equal(refresh.refresh,true)
  f.record('delivery-repair',deliver(c,'Failed','Resolved'),'repair')
  assert.equal(mergeSummary(saved().mission,saved().revision),null)
  assert.equal(manualMergeAllowed(store,saved().mission,saved().revision),false)
  const lateFailure = saved().mission.delivery.at(-1).file
  const d = commit('console.log("option"); // late CI repair')
  f.record('repair',implementation(f,approved,d,'## Repair details\n\n'+lateFailure+' '+c),'review')
  const lateRepair = saved().mission.candidates.at(-1)
  f.record('review',review(approved,d,'Pass - verified','## Repair review\n\n'+lateRepair.file+' '+lateFailure),'delivery')
  f.record('delivery',deliver(d,'Passed','Resolved'),'regression')
  assert.equal(currentRegression(saved().mission),false)
  await regress('Pass','delivered')
  const next = mergeSummary(saved().mission,saved().revision)
  assert.equal(next.pr,prior.pr)
  assert.equal(next.head,d)
  assert.equal(manualMergeAllowed(store,saved().mission,saved().revision),false)
  assert.throws(()=>approveMerge(store,saved().mission,saved().revision,{...prior,expectedRevision:prior.revision}),/Refresh/)
  approveMerge(store,saved().mission,saved().revision,{...next,expectedRevision:next.revision})
  assert.ok(manualMergeAllowed(store,saved().mission,saved().revision))
})

test('published failures request repair on the same branch and require fresh review', async t => {
  const f = fixture(t)
  f.setup += '\n**Starting commit:** '+commits[4]
  execFileSync('git',['init','-q',f.target])
  const skill = '.agents/skills/thermo-nuclear-code-quality-review/SKILL.md'
  mkdirSync(join(f.target,skill,'..'),{recursive:true})
  writeFileSync(join(f.target,skill),'Fixture review instructions')
  f.record('plan', prepare(f), 'approval')
  const approved = filename(f.accept(['approve', f.saved('plan')], 'implementation'), 'Approved plan')
  const [a,b] = commits
  f.record('candidate', implementation(f,approved,a), 'review')
  f.record('review', review(approved,a,'Pass - verified'), 'delivery')
  const finding = 'f'.repeat(64)
  f.record('delivery-review', deliver(a,'Passed','Pending') + '\n**Advisory evidence:** ' + 'e'.repeat(64) + '\n**Finding dispositions:** ' + JSON.stringify([{kind:'OpenCodeReview summary',evidence:finding,addressed:null,verifiedHead:null,verifiedReview:null}]), 'review')
  const {missionPacket,roleInputs} = await import('../builder/mission-role.mjs')
  const classificationStore = fixtureStore(f.state,process.cwd(),false)
  assert.match(roleInputs(classificationStore.read(f.revision).mission,classificationStore),new RegExp(finding))
  const packet = missionPacket(f.dir,{repository:'example/demo',number:7})
  assert.equal(packet.kind,'review')
  assert.equal(packet.candidate,a)
  assert.match(packet.prompt,/Classify every saved OpenCodeReview summary/)
  assert.match(packet.prompt,new RegExp(finding))
  f.record('review', review(approved,a,'Pass - classified summary') + '\n**Corroborated findings:** ' + JSON.stringify([finding]), 'delivery')
  f.record('delivery-repair', deliver(a,'Failed','Pending'), 'repair')
  const store = fixtureStore(f.state,process.cwd(),false)
  const evidence = store.read(f.revision).mission.delivery.at(-1).file
  f.record('repair', implementation(f,approved,b,'## Repair details\n\n'+evidence+' '+a), 'review')
  f.reject('delivery', deliver(b,'Passed','Resolved'), /during review/)
  const repaired = store.read(f.revision).mission.candidates.at(-1)
  f.record('review', review(approved,b,'Pass - verified','## Repair review\n\n'+repaired.file+' '+evidence), 'delivery')
  f.record('delivery-review',deliver(b,'Passed','Pending')+'\n**Thread resolution recovery:** Required\n**Advisory evidence:** '+'e'.repeat(64)+'\n**Finding dispositions:** '+JSON.stringify([{evidence:finding,addressed:null,verifiedHead:null,verifiedReview:null}]),'review')
  assert.match(missionPacket(f.dir,{repository:'example/demo',number:7}).prompt,/Reconcile the uncertain thread mutation/)
  const recoveryReview = review(approved,b,'Pass - reconciled','## Repair review\n\n'+repaired.file+' '+evidence)+'\n**Corroborated findings:** '
  f.reject('review',recoveryReview+'[]',/requires corroboration/)
  f.record('review',recoveryReview+JSON.stringify([finding]),'delivery')
  f.record('delivery', deliver(b,'Passed','Resolved'), 'regression')
  assert.equal(store.read(f.revision).mission.delivery.at(-1).pr,'https://github.com/example/demo/pull/8')
})

test('no-change repair blocker persists its diagnosis and requires authorized continuation', async t => {
  const f = fixture(t)
  const {serviceCall,serviceTools,tick} = await import('./service.mjs')
  const config = {state:f.state,repository:'example/demo',projectId:101}
  const tool = name => serviceTools.find(t => t.name === name)
  const start = await legacyRepairMission(f, config)
  f.syncRevision(start.revision)
  const pending = filename(f.record('plan', prepare(f,true), 'approval'), 'Pending plan')
  const approved = filename(f.accept(['approve', pending], 'implementation'), 'Approved plan')
  f.record('candidate', implementation(f, approved, commits[0]), 'review')
  f.record('review', review(approved, commits[0], 'Changes requested — investigate missing evidence'), 'repair')
  const blocker = implementation(f, approved, commits[0]).replace('**Candidate commit** —', '**Retained commit:**') + '\n**Repair blocker:** Need CI logs before deciding on a correction.'
  const paused = f.record('repair-blocked', blocker, 'repair-paused')
  assert.match(paused, /Need CI logs before deciding on a correction/)
  assert.match(f.raw(['status']).stdout, /Need CI logs before deciding on a correction/)
  f.reject('repair', implementation(f, approved, commits[1]), /during repair-paused/)
  const status = serviceCall(config,tool('mission_status'),{})
  assert.equal(status.jobId,start.jobId)
  assert.match(status.blocker,/developer reported a repair blocker/)
  assert.doesNotMatch(JSON.stringify(status),/Need CI logs/)
  const decision = status.pendingDecision
  assert.equal(decision.kind,'continue_repair')
  assert.equal(decision.cause,'developer-blocker')
  tick(config,()=>assert.fail('Paused repair ran'))
  const args = {repository:config.repository,issue:7,expectedRevision:decision.revision,head:decision.head,blockerFile:decision.blockerFile,resolution:'Operator supplies CI logs.'}
  for (const mismatch of [{expectedRevision:decision.revision-1},{head:commits[1]},{blockerFile:'wrong'},{resolution:' '}])
    assert.throws(()=>serviceCall(config,tool('continue_repair'),{...args,...mismatch}),/Refresh/)
  const resumed = serviceCall(config,tool('continue_repair'),args)
  assert.equal(resumed.jobId,start.jobId)
  assert.throws(()=>serviceCall(config,tool('continue_repair'),args),/Refresh/)
  const {mission} = fixtureStore(f.state,process.cwd(),false).read(resumed.revision)
  assert.equal(mission.stage,'repair')
  assert.equal(mission.candidates.at(-1).worktree,f.worktree)
  assert.equal(mission.plans.at(-1).approved,approved)
  assert.equal(mission.notes.at(-2).file,decision.blockerFile)
  const {roleInputs} = await import('../builder/mission-role.mjs')
  const store = fixtureStore(f.state,process.cwd(),false)
  assert.ok(roleInputs(mission,store).includes(decision.blockerFile))
  const continuation = mission.notes.at(-1).file
  f.syncRevision(resumed.revision)
  const repair = mission.candidates.at(-1).reviews.at(-1).file
  f.record('repair', implementation(f,approved,commits[1],'## Repair details\n\n'+repair+' '+commits[0]),'review')
  const revised = store.read(f.revision).mission.candidates.at(-1)
  f.record('review',review(approved,commits[1],'Changes requested - new concern','## Repair review\n\n'+revised.file+' '+repair),'repair')
  const nextInputs = roleInputs(store.read(f.revision).mission,store)
  assert.ok(!nextInputs.includes(decision.blockerFile))
  assert.ok(!nextInputs.includes(continuation))
})


test('delivery finding origin survives an intervening independent review repair', async t => {
  const {findingDispositions} = await import('../builder/delivery.mjs')
  const f = fixture(t)
  const pending = filename(f.record('plan', prepare(f), 'approval'), 'Pending plan')
  const approved = filename(f.accept(['approve', pending], 'implementation'), 'Approved plan')
  const [a,b,c] = commits
  const store = fixtureStore(f.state,process.cwd(),false)
  const saved = () => store.read(f.revision).mission
  const finding = {kind:'Unresolved PR review comment',id:'one',body:'missing example'}
  f.record('candidate',implementation(f,approved,a),'review')
  f.record('review',review(approved,a,'Pass - verified'),'delivery')
  const initial = findingDispositions(saved(),[finding])
  f.record('delivery-repair',deliver(a,'Failed','Pending')+'\n**Finding dispositions:** '+JSON.stringify(initial),'repair')
  const origin = saved().delivery.at(-1).file
  f.record('repair',implementation(f,approved,b,'## Repair details\n\n'+origin+' '+a),'review')
  f.record('review',review(approved,b,'Changes requested - missing fixture','## Repair review\n\n'+saved().candidates.at(-1).file+' '+origin),'repair')
  const request = saved().candidates.at(-1).reviews.at(-1).file
  f.record('repair',implementation(f,approved,c,'## Repair details\n\n'+request+' '+b),'review')
  assert.equal(findingDispositions(saved(),[finding])[0].addressed,null)
  const candidate = saved().candidates.at(-1)
  assert.deepEqual(candidate.requestedBy,{sha:b,file:request})
  assert.deepEqual(candidate.deliveryOrigin,{sha:a,file:origin})
  f.record('review',review(approved,c,'Pass - verified','## Repair review\n\n'+candidate.file+' '+request)+'\n**Corroborated findings:** '+JSON.stringify([initial[0].evidence]),'delivery')
  const fixed = findingDispositions(saved(),[finding])
  assert.equal(fixed[0].addressed,c)
  f.record('delivery',deliver(c,'Passed','Pending')+'\n**Finding dispositions:** '+JSON.stringify(fixed),'delivery')
  assert.deepEqual(findingDispositions(saved(),[finding]),fixed)
  const summary = {kind:'OpenCodeReview summary',body:'No findings'}
  const fingerprint = 'f'.repeat(64)
  const findings = [finding,summary]
  const observe = () => deliver(c,'Passed','Pending')+'\n**Advisory evidence:** '+fingerprint+'\n**Finding dispositions:** '+JSON.stringify(findingDispositions(saved(),findings,fingerprint))
  f.record('delivery-review',observe(),'review')
  const hashes = saved().delivery.at(-1).findings.map(f=>f.evidence)
  f.record('review',review(approved,c,'Pass - confirmed correction and clean summary','## Repair review\n\n'+candidate.file+' '+request)+'\n**Corroborated findings:** '+JSON.stringify(hashes),'delivery')
  const current = saved()
  const latest = current.candidates.at(-1).reviews.at(-1)
  const verified = findingDispositions(current,findings,fingerprint)
  assert.deepEqual(verified.map(f=>f.verifiedHead),[c,c])
  assert.deepEqual(verified.map(f=>f.verifiedReview),[latest.file,latest.file])
  assert.equal(findingDispositions(current,findings,'e'.repeat(64))[1].verifiedHead,null)
  const missing = structuredClone(current)
  missing.candidates.at(-1).reviews.at(-1).findings = [hashes[1]]
  assert.equal(findingDispositions(missing,findings,fingerprint)[0].verifiedHead,null)
  missing.candidates.at(-1).reviews.at(-1).observation = 'stale'
  assert.equal(findingDispositions(missing,findings,fingerprint)[1].verifiedHead,null)
  f.record('delivery',observe(),'delivery')
  assert.deepEqual(findingDispositions(saved(),findings,fingerprint),verified)
  assert.equal(findingDispositions(saved(),[{...finding,body:'changed'}])[0].addressed,null)
})


test('addressed findings survive an unrelated regression repair without granting readiness', async t => {
  const {findingDispositions} = await import('../builder/delivery.mjs')
  const {currentRegression} = await import('./regression.mjs')
  const {mergeSummary} = await import('./merge-decision.mjs')
  const f = fixture(t)
  const approved = filename(f.accept(['approve', filename(f.record('plan',prepare(f),'approval'),'Pending plan')],'implementation'),'Approved plan')
  const [a,b,c] = commits
  const store = fixtureStore(f.state,process.cwd(),false)
  const saved = () => store.read(f.revision).mission
  const finding = {kind:'Unresolved PR review comment',id:'one',body:'missing example'}
  const delivery = (head,ci,advisory) => deliver(head,ci,advisory)+'\n**Finding dispositions:** '+JSON.stringify(findingDispositions(saved(),[finding]))
  f.record('candidate',implementation(f,approved,a),'review')
  f.record('review',review(approved,a,'Pass - verified'),'delivery')
  f.record('delivery-repair',delivery(a,'Passed','Pending'),'repair')
  const origin = saved().delivery.at(-1).file
  f.record('repair',implementation(f,approved,b,'## Repair details\n\n'+origin+' '+a),'review')
  f.record('review',review(approved,b,'Pass - verified','## Repair review\n\n'+saved().candidates.at(-1).file+' '+origin)+'\n**Corroborated findings:** '+JSON.stringify(saved().delivery.at(-1).findings.map(f=>f.evidence)),'delivery')
  f.record('delivery',delivery(b,'Passed','Resolved'),'regression')
  assert.equal(saved().delivery.at(-1).findings[0].addressed,b)
  recordRegressionFixture(f,b,'Product failure')
  const failure = saved().candidates.at(-1).regression.at(-1).file
  f.record('repair',implementation(f,approved,c,'## Repair details\n\n'+failure+' '+b),'review')
  assert.equal(saved().candidates.at(-1).deliveryOrigin,undefined)
  f.record('review',review(approved,c,'Pass - verified','## Repair review\n\n'+saved().candidates.at(-1).file+' '+failure)+'\n**Corroborated findings:** '+JSON.stringify(saved().delivery.at(-1).findings.map(f=>f.evidence)),'delivery')
  f.record('delivery',delivery(c,'Pending','Pending'),'delivery')
  assert.equal(saved().delivery.at(-1).findings[0].addressed,b)
  assert.equal(mergeSummary(saved(),f.revision),null)
  f.record('delivery',delivery(c,'Passed','Resolved'),'regression')
  assert.equal(currentRegression(saved()),false)
  assert.equal(mergeSummary(saved(),f.revision),null)
})

test('repair pause derives authorization evidence for delivery and regression exhaustion', async () => {
  const {repairPause} = await import('./transitions.mjs')
  for (const candidate of [
    {sha:commits[0],reviews:[{file:'review',verdict:'Pass'}],deliveryRepair:'delivery'},
    {sha:commits[0],reviews:[{file:'review',verdict:'Pass'}],regression:[{file:'regression',outcome:'Product failure'}]},
  ]) {
    const mission = {stage:'repair-paused',failedRepairs:2,candidates:[candidate],notes:[]}
    assert.deepEqual(repairPause(mission),{
      cause:'repair-budget-exhausted',head:candidate.sha,
      blockerFile:candidate.deliveryRepair ?? 'regression',
      diagnosis:'Automatic repair budget exhausted; review the outstanding findings.',
    })
    assert.equal(repairPause({...mission,stage:'repair'}),null)
  }
})

test('summary-only observation uses independent review before repair or readiness', async t => {
  const {findingDispositions} = await import('../builder/delivery.mjs')
  const f = fixture(t)
  const approved = filename(f.accept(['approve', filename(f.record('plan',prepare(f),'approval'),'Pending plan')],'implementation'),'Approved plan')
  const [a,b] = commits
  const store = fixtureStore(f.state,process.cwd(),false)
  const saved = () => store.read(f.revision).mission
  const fingerprint = 'a'.repeat(64)
  const summary = {kind:'OpenCodeReview summary',body:'Missing null handling'}
  const observation = (head, finding, fingerprint) => deliver(head,'Passed','Pending')+'\n**Advisory evidence:** '+fingerprint+'\n**Finding dispositions:** '+JSON.stringify(findingDispositions(saved(),[finding],fingerprint))
  f.record('candidate',implementation(f,approved,a),'review')
  f.record('review',review(approved,a,'Pass - verified'),'delivery')
  f.record('delivery-review',observation(a,summary,fingerprint),'review')
  f.record('review',review(approved,a,'Changes requested - confirmed null handling defect'),'repair')
  const request = saved().candidates.at(-1).reviews.at(-1).file
  f.record('repair',implementation(f,approved,b,'## Repair details\n\n'+request+' '+a),'review')
  const details = '## Repair review\n\n'+saved().candidates.at(-1).file+' '+request
  f.record('review',review(approved,b,'Pass - corrected',details),'delivery')
  const clean = {...summary,body:'No findings'}
  const nextFingerprint = 'b'.repeat(64)
  f.record('delivery-review',observation(b,clean,nextFingerprint),'review')
  const hashes = saved().delivery.at(-1).findings.map(f=>f.evidence)
  f.record('review',review(approved,b,'Pass - clean summary',details)+'\n**Corroborated findings:** '+JSON.stringify(hashes),'delivery')
  assert.equal(findingDispositions(saved(),[clean],nextFingerprint)[0].verifiedHead,b)
  assert.equal(findingDispositions(saved(),[clean],fingerprint)[0].verifiedHead,null)
  f.record('delivery',observation(b,clean,nextFingerprint),'delivery')
  assert.equal(saved().delivery.at(-1).findings[0].verifiedHead,b)
  f.record('delivery-review',observation(b,summary,fingerprint),'review')
  f.record('review',review(approved,b,'Blocked - scope decision needed',details),'review-blocked')
})

test('unresolved evidence goes back to the developer with original delivery findings and a bounded repair budget', async t => {
  const f = fixture(t)
  const {missionPacket, roleInputs} = await import('../builder/mission-role.mjs')
  execFileSync('git', ['init', '-q', f.target])
  f.setup += '\n**Starting commit:** ' + commits[4]
  const plan = filename(f.record('plan', prepare(f), 'approval'), 'Pending plan')
  const approved = filename(f.accept(['approve', plan], 'implementation'), 'Approved plan')
  const store = fixtureStore(f.state, process.cwd(), false)
  const mission = () => store.read(f.revision).mission
  const current = () => mission().candidates.at(-1)
  const stagePath = fileURLToPath(new URL('../builder/stage.mjs', import.meta.url))
  const stage = (op, data) => execFileSync(process.execPath, [stagePath, op, f.dir, 'example/demo', '7'],
    {encoding:'utf8', input:JSON.stringify(data)}).trim()

  f.record('candidate', implementation(f, approved, commits[0]), 'review')
  f.record('review', review(approved, commits[0], 'Pass - verified'), 'delivery')
  f.record('delivery-repair', deliver(commits[0], 'Failed', 'Pending'), 'repair')
  const originalFinding = mission().delivery.at(-1).file
  let request = originalFinding
  for (const round of [1, 2]) {
    const head = commits[round]
    f.record('repair', implementation(f, approved, head, '## Repair details\n' + request + ' ' + commits[round-1]), 'review')
    assert.equal(current().deliveryOrigin.file, originalFinding)
    const report = review(approved, head, 'Blocked - missing a reproducible check', '## Repair review\n' + current().file + ' ' + request)
    f.record('review', report, 'review-blocked')
    const packet = missionPacket(f.dir, {repository:'example/demo', number:7})
    assert.equal(packet.kind, 'worker-evidence')
    assert.equal(packet.readonly, true)
    assert.equal(packet.reviewSource, f.worktree)

    if (round === 1) {
      const sessionId = '2916eb4c-9550-4edb-aebb-d472cceeaa13'
      const capture = stage('capture', {revision:f.revision, sessionId, document:issue + '\nInvalid handoff'})
      f.reject('worker-evidence', 'Invalid handoff', /Evidence/)
      stage('failure', {revision:f.revision, reason:'Missing evidence section'})
      assert.equal(existsSync(join(f.state, 'role-result-' + f.revision)), false)
      assert.ok(existsSync(store.artifact(capture)))
      assert.ok(existsSync(join(f.state, 'session-' + sessionId + '.json')))
    }
    f.record('worker-evidence', '**Candidate:** ' + head + '\n## Evidence\nObserved the failure on the reviewed commit.', 'review')
    f.record('review', report.replace('Blocked - missing', 'Changes requested - missing'), round === 1 ? 'repair' : 'repair-paused')
    request = current().reviews.at(-1).file
    assert.equal(mission().failedRepairs, round)
    if (round === 2) {
      const diagnosisInputs = roleInputs(mission(), store)
      assert.ok(diagnosisInputs.includes(originalFinding))
      assert.ok(diagnosisInputs.includes(current().requestedBy.file))
      assert.match(diagnosisInputs, /Observed the failure on the reviewed commit/)
      assert.match(diagnosisInputs, /Help must list the option value/)
    }
    if (round === 1) {
      const inputs = roleInputs(mission(), store)
      assert.match(inputs, /missing a reproducible check/)
      assert.match(inputs, /Observed the failure on the reviewed commit/)
    }
  }
})

test('builder dispatches evidence collection, fresh review and developer repair on the same mission', async t => {
  const {drive} = await import('../builder/drive.mjs')
  const f = fixture(t)
  const branch = 'workflow/issue-7'
  f.worktree = join(f.dir, 'role-workspaces', 'developer')
  mkdirSync(f.worktree, {recursive:true})
  const git = (cwd, ...args) => execFileSync('git', args, {cwd,encoding:'utf8'}).trim()
  git(f.target, 'init', '-q')
  const thermo = join(f.target, '.agents/skills/thermo-nuclear-code-quality-review')
  mkdirSync(thermo, {recursive:true})
  writeFileSync(join(thermo, 'SKILL.md'), 'Check the candidate against its plan.')
  git(f.worktree, 'init', '-q', '-b', branch)
  function commit(message) {
    writeFileSync(join(f.worktree, 'cli.mjs'), 'console.log(' + JSON.stringify(message) + ')\n')
    git(f.worktree, 'add', 'cli.mjs')
    git(f.worktree, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', message)
    return git(f.worktree, 'rev-parse', 'HEAD')
  }
  const base = commit('initial')
  const head = commit('original candidate')
  f.setup += '\n**Starting commit:** ' + base
  const plan = filename(f.record('plan', prepare(f), 'approval'), 'Pending plan')
  const approved = filename(f.accept(['approve', plan], 'implementation'), 'Approved plan')
  const handoff = (sha, details) => implementation(f, approved, sha, details).replace('feature/help', branch)
  f.record('candidate', handoff(head), 'review')
  const blocked = review(approved, head, 'Blocked - missing CLI evidence').replace(commits[4],base)
  f.record('review', blocked, 'review-blocked')
  const store = fixtureStore(f.state, process.cwd(), false)
  const saved = () => store.read(store.revisions()[0]).mission
  const bin = join(f.dir, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\necho \'{"login":"fixture","id":42}\'\n', {mode:0o700})
  const stagePath = fileURLToPath(new URL('../builder/stage.mjs', import.meta.url))
  let packet, repaired
  const sessions = new Set()
  const kinds = []
  await drive({root:f.dir, source:f.dir, reader:'reader', writer:'writer',
    stage(_writer, op, data) {
      if (op === 'packet' && repaired && saved().stage === 'review') return '{}'
      const result = execFileSync(process.execPath, [stagePath, op, f.dir, 'example/demo', '7'], {
        encoding:'utf8', input:JSON.stringify(data ?? {}), env:{...process.env,PATH:bin + ':' + process.env.PATH},
      }).trim()
      if (op !== 'packet') return result
      packet = JSON.parse(result)
      kinds.push(packet.kind)
      if (packet.reviewSource) {
        assert.equal(packet.readonly, true)
        git(f.dir, 'clone', '-q', '--no-local', packet.reviewSource, packet.workspace)
        git(packet.workspace, 'checkout', '-q', '--detach', packet.candidate)
        return JSON.stringify({...packet,reviewSource:undefined})
      }
      return result
    },
    docker(args) {
      if (['inspect','run','rm'].includes(args[0])) return 'local-box'
      if (args[2] === 'git') return git(packet.workspace,...args.slice(3))
      if (args[2] === 'sh') return 'local test environment'
      if (args[2] === 'rm') {rmSync(args.at(-1),{recursive:true,force:true}); return ''}
      if (args[2] === 'test') {assert.equal(existsSync(args.at(-1)),false); return ''}
      assert.fail('Unexpected container request ' + args.join(' '))
    },
    runRole(_reader, _staging, prompt, _box, sessionId, role, _requested, observe) {
      assert.ok(!sessions.has(sessionId)); sessions.add(sessionId)
      let result
      if (role === 'investigate') {
        assert.match(prompt, /missing CLI evidence/)
        const output = execFileSync(process.execPath, ['cli.mjs'], {cwd:packet.workspace, encoding:'utf8'}).trim()
        observe({sessionId,command:'node cli.mjs',exit:0,output,sourceHead:head,finalHead:head})
        result = '**Candidate:** ' + head + '\n\n## Evidence\nCLI returned ' + output
      } else if (role === 'review') {
        assert.match(prompt, /CLI returned original candidate/)
        assert.match(prompt, /Blocked - missing CLI evidence/)
        assert.match(prompt, /## Builder observations/)
        assert.match(prompt, /"output":"original candidate"/)
        result = blocked.replace('Blocked - missing CLI evidence', 'Changes requested - missing CLI evidence fixture')
      } else {
        assert.equal(role, 'implement')
        assert.equal(packet.workspace, f.worktree)
        assert.match(prompt, /missing CLI evidence/)
        assert.match(prompt, /CLI returned original candidate/)
        const request = saved().candidates.at(-1).reviews.at(-1).file
        repaired = commit('repaired candidate')
        result = handoff(repaired, '## Repair details\n' + request + ' ' + head)
          .replace('**Candidate commit** — ', '**Candidate commit:** ')
      }
      return {sessionId,result:issue + '\n\n' + result}
    },
  })
  assert.deepEqual(kinds, ['worker-evidence','review','repair'])
  assert.equal(sessions.size, 3)
  const candidate = saved().candidates.at(-1)
  assert.equal(candidate.sha,repaired)
  assert.equal(candidate.requestedBy.sha,head)
  assert.equal(saved().stage,'review')
})

test('new manual-gate jobs investigate a failed repair without asking for another approval', async t => {
  const {serviceCall, serviceTools} = await import('./service.mjs')
  const {missionPacket, roleInputs} = await import('../builder/mission-role.mjs')
  for (const outcome of ['Repair', 'Blocked']) {
    const f = fixture(t)
    execFileSync('git', ['init', '-q', f.target])
    f.setup += '\n**Starting commit:** ' + commits[4]
    const config = {state:f.state, repository:'example/demo', projectId:101}
    const [submit, status] = serviceTools
    f.syncRevision(serviceCall(config, submit, {repository:config.repository, issue:7,
      requestId:'diagnose', markdown:'Show a fixture option.'}).revision)
    const plan = filename(f.record('plan', prepare(f, true), 'approval'), 'Pending plan')
    const approved = filename(f.accept(['approve', plan], 'implementation'), 'Approved plan')
    const head = commits[0]
    f.record('candidate', implementation(f, approved, head), 'review')
    f.record('review', review(approved, head, 'Changes requested - required smoke test fails'), 'repair')
    const blocked = ['**Target:** example/demo', '**Branch:** feature/help', '**Worktree:** ' + f.worktree,
      '**Approved plan:** ' + approved, '**Retained commit:** ' + head, '**Repair blocker:** missing fixture'].join('\n')
    f.record('repair-blocked', blocked, 'repair-paused')
    const waiting = serviceCall(config, status, {})
    assert.equal(waiting.pendingDecision, null)
    assert.equal(waiting.pendingNotification, null)
    assert.ok(waiting.activeRole)
    const packet = missionPacket(f.dir, {repository:config.repository, number:7})
    assert.equal(packet.kind, 'repair-diagnosis')
    assert.equal(packet.readonly, true)
    assert.match(packet.prompt, /missing fixture/)
    const store = fixtureStore(f.state, process.cwd(), false)
    const blocker = store.read(f.revision).mission.notes.at(-1).file
    const details = outcome === 'Repair' ? '## Next correction\nGenerate the fixture from the checked-in sample.' :
      '## Blocker details\nUpstream sample unavailable.'
    const report = ['**Candidate:** ' + head, '**Blocker:** ' + blocker, '**Outcome:** ' + outcome,
      '## Evidence\nThe smoke command failed with missing fixture.', details].join('\n\n')
    f.reject('repair-diagnosis', report.replace(head, commits[4]), /current repair diagnosis/)
    f.record('repair-diagnosis', report, outcome === 'Repair' ? 'repair' : 'repair-paused')
    if (outcome === 'Repair') {
      assert.match(roleInputs(store.read(f.revision).mission, store), /Generate the fixture/)
      f.record('repair-blocked', blocked.replace('missing fixture', 'external sample unavailable'), 'repair-paused')
      const latest = store.read(f.revision).mission.notes.at(-1)
      f.record('continue', '**Retained commit:** ' + head + '\n**Blocker:** ' + latest.file +
        '\n## Resolution\nUse the newly available sample.', 'repair')
      const resumed = roleInputs(store.read(f.revision).mission, store)
      assert.doesNotMatch(resumed, /Generate the fixture/)
      assert.match(resumed, /Use the newly available sample/)
    } else {
      const stopped = serviceCall(config, status, {})
      assert.equal(stopped.pendingDecision, null)
      assert.equal(stopped.activeRole, null)
      assert.match(stopped.blocker, /Inspect the saved repair evidence/)
      assert.doesNotMatch(JSON.stringify(stopped), /Upstream sample unavailable/)
    }
  }
})

test('private dispatch blocks missing runtime proof once and keeps planning-only jobs stopped', async t => {
  const f = fixture(t)
  const {serviceCall,serviceTools,tick} = await import('./service.mjs')
  const config = {state:f.state,repository:'example/demo',projectId:101,adapter:'direct-docker-pi-planning'}
  const start = await legacyRepairMission(f,config)
  f.syncRevision(start.revision)
  const pending = filename(f.record('plan',prepare(f,true),'approval'),'Pending plan')
  const approval = serviceTools.find(tool=>tool.name==='approve_plan')
  const args = {repository:config.repository,issue:7,expectedRevision:f.revision,plan:pending}
  assert.throws(()=>serviceCall(config,approval,args),/existing issues/)
  config.adapter='direct-docker-pi-private'
  assert.throws(()=>serviceCall(config,approval,{...args,expectedRevision:f.revision-1}),/State advanced/)
  const accepted = serviceCall(config,approval,args)
  const replay = serviceCall(config,approval,args)
  assert.equal(replay.revision,accepted.revision)
  const status = ()=>serviceCall(config,serviceTools[1],{repository:config.repository,issue:7})
  await tick(config,()=>assert.fail('Legacy dispatch'))
  const blocked=status()
  assert.equal(blocked.worker.roleBlocked,true)
  assert.match(blocked.nextAction,/pinned checkout/)
  await tick(config,()=>assert.fail('Unapproved retry'))
  assert.equal(status().worker.failureId,blocked.worker.failureId)
})

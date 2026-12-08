import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkoutReview, copyBundle, drive, validatedKind } from './drive.mjs'
import { roleInputs } from './mission-role.mjs'

function temporary(t) {
  const root = mkdtempSync(join(tmpdir(), 'ew-check-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

test('reviews committed files even when the developer directory contains local edits and ignored files', (t) => {
  const root = temporary(t)
  const git = (args) =>
    execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }).trim()
  git(['init', '-q'])
  writeFileSync(join(root, '.gitignore'), 'generated\n')
  writeFileSync(join(root, 'app'), 'committed')
  git(['add', '.'])
  git(['-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit', '-qm', 'Initial'])
  const sha = git(['rev-parse', 'HEAD'])
  writeFileSync(join(root, 'app'), 'changed')
  writeFileSync(join(root, 'generated'), 'leftover')
  const staging = join(root, 'writer staging')
  mkdirSync(staging, { mode: 0o700 })
  copyBundle('developer', 'writer', staging, (bin, args, options) => {
    assert.equal(bin, 'docker')
    if (args[1] === 'developer') {
      assert.deepEqual(args.slice(0, 3), ['exec', 'developer', 'git'])
      return execFileSync('git', args.slice(3), { ...options, cwd: root })
    }
    assert.deepEqual(args.slice(0, 4), ['exec', '-i', 'writer', 'sh'])
    return execFileSync('sh', args.slice(4), options)
  })
  const bundle = join(staging, 'candidate.bundle')
  assert.equal(statSync(bundle).mode & 0o777, 0o600)
  const workspace = join(root, 'review')
  checkoutReview(git, workspace, bundle, sha)
  assert.equal(readFileSync(join(workspace, 'app'), 'utf8'), 'committed')
  assert.equal(existsSync(join(workspace, 'generated')), false)
  assert.equal(git(['-C', workspace, 'rev-parse', 'HEAD']), sha)
})

test('an incomplete transfer leaves the previous writer bundle intact and identifies the failing step', (t) => {
  const staging = temporary(t)
  const bundle = join(staging, 'candidate.bundle')
  writeFileSync(bundle, 'previous')
  assert.throws(() => copyBundle('developer', 'writer', staging, (_bin, args, options) => {
    if (args[1] === 'developer') return writeFileSync(options.stdio[1], 'complete')
    // A disconnected stdin can look like a successful short read to cat.
    return execFileSync('sh', args.slice(4), { input: 'short' })
  }), /Cannot write the candidate Git bundle in writer staging/)
  assert.equal(readFileSync(bundle, 'utf8'), 'previous')
  assert.equal(existsSync(join(staging, 'candidate.partial')), false)
})

test('investigation requires documented findings with evidence and the starting revision', () => {
  const url = 'https://github.com/test/demo/issues/1',
    base = 'a'.repeat(40)
  const p = { kind: 'brief', base }
  const brief = [
    url,
    '## Mission',
    'Test',
    '## Repository context',
    base,
    '## Verified findings',
    '- **Finding:** No tests\n  - **Evidence:** git ls-files returned no files.',
    '## Assumptions',
    'None',
    '## Open questions and evidence gaps',
    'None',
    '## Skipped checks',
    'None',
  ].join('\n')
  assert.equal(validatedKind(p, null, brief, url), 'brief')
  for (const bad of [brief.replace(base, 'unknown'), brief.replace('**Evidence:**', '**Unverified:**')])
    assert.throws(() => validatedKind(p, null, bad, url))
})

test('repair receives saved operator instructions', (t) => {
  const root = temporary(t),
    store = { artifact: (name) => join(root, name) }
  for (const name of ['mission', 'approved', 'candidate', 'review', 'decision'])
    writeFileSync(store.artifact(name), name === 'decision' ? 'Keep the older schema' : name)
  const prompt = roleInputs(
    {
      stage: 'repair',
      file: 'mission',
      notes: [{ kind: 'continue', file: 'decision', repair: 'review' }],
      plans: [{ approved: 'approved' }],
      candidates: [{ file: 'candidate', reviews: [{ file: 'review' }] }],
    },
    store,
  )
  assert.match(prompt, /Keep the older schema/)
})

test('failed workspace launch records the revision and cleans the scratch directory', async () => {
  const calls = []
  const docker = (args) => {
    calls.push(args)
    if (args[0] === 'run') throw Error('launch failed')
    return 'image'
  }
  const stage = (_writer, op, data) => {
    calls.push([op, data])
    return JSON.stringify({
      workspace: '/root/role-workspaces/session/checkout',
      scratch: true,
      kind: 'brief',
      stage: 'investigation',
      revision: 2,
    })
  }
  await assert.rejects(drive({ docker, stage, writer: 'writer', root: '/root', source: '/host' }), /launch failed/)
  assert.deepEqual(calls.at(-1), ['exec', 'writer', 'rm', '-rf', '--', '/root/role-workspaces/session'])
  assert.deepEqual(calls.at(-2), ['failure', { revision: 2, reason: 'launch failed' }])
})

test('unchanged PR refresh needs no workspace container or bundle', async () => {
  const calls = []
  const result = await drive({
    docker: (args) => {
      calls.push(args[0])
      return 'image'
    },
    stage: (_writer, op) =>
      op === 'packet' ? JSON.stringify({kind: 'delivery', refresh: true, revision: 9})
        : op === 'delivery-role' ? JSON.stringify({document: 'Existing PR handoff'}) : JSON.stringify({status: 'delivery status', stage: 'delivery', revision: 9}),
  })
  assert.equal(result, 'delivery status')
  assert.deepEqual(calls, ['inspect'])
})

test('planner must complete the template and name the saved investigation brief', () => {
  const url = 'https://github.com/example/demo/issues/7',
    briefName = 'brief-' + 'a'.repeat(64) + '.md'
  const template = readFileSync(
    new URL('../.agents/skills/workflow-plan/references/implementation-plan.md', import.meta.url),
    'utf8',
  )
  const incomplete = template
    .replace(/<original file or source reference and target repository>/, url)
    .replace(/<file reference and inspected revision, if known>/, briefName)
  const p = { kind: 'plan', briefName }
  assert.throws(() => validatedKind(p, null, incomplete, url), /placeholders/)
  const complete = incomplete.replace(/<[^<>]+>/g, 'Document the repository test command.')
  assert.equal(validatedKind(p, null, complete, url), 'plan')
  assert.throws(() => validatedKind(p, null, complete.replace(briefName, 'brief.md'), url), /reference the brief/)
})

test('operator reconciles a rejected captured handoff at the same revision before resume', async (t) => {
  const { openStore } = await import('../mission/store.mjs')
  const { fileURLToPath } = await import('node:url')
  const root = temporary(t),
    url = 'https://github.com/example/demo/issues/7'
  const store = openStore(join(root, 'mission-state'), process.cwd(), true)
  const artifact = (kind) => store.saveArtifact(kind, url + '\n' + kind)
  const approved = artifact('approved-plan'),
    sha = 'a'.repeat(40),
    branch = 'workflow/issue-7'
  const workspace = join(root, 'role-workspaces', 'implementation')
  const stage = (op, data) =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('./stage.mjs', import.meta.url)), op, root, 'example/demo', '7'],
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], input: JSON.stringify(data) },
    ).trim()
  store.save(1, 'a'.repeat(64), {
    repository: 'example/demo',
    number: 7,
    file: artifact('mission'),
    stage: 'implementation',
    notes: [],
    plans: [{ file: artifact('plan'), approved }],
    candidates: [],
    delivery: [],
    failedRepairs: 0,
    round: 0,
    brief: artifact('brief'),
    ready: { file: artifact('ready'), base: 'main', checkout: root },
  })
  assert.throws(() => stage('capture', {revision: 1, document: url}), /launch identity/)
  stage('capture', { revision: 1, document: url, sessionId: '12345678-0000-4000-8000-000000000001' })
  const packet = {
    kind: 'candidate',
    workspace,
    branch,
    base: 'b'.repeat(40),
    stage: 'implementation',
    revision: 1,
    url,
  }
  const run = () =>
    drive({
      writer: 'writer',
      root,
      source: '/host',
      docker: (args) => (args.includes('rev-parse') ? sha : args.includes('branch') ? branch : ''),
      stage: (_writer, op, data) => {
        if (op === 'packet') {
          if (store.revisions()[0] === 2) return '{}'
          const name = readFileSync(join(store.root, 'role-result-1'), 'utf8')
          return JSON.stringify({ ...packet, captured: readFileSync(store.artifact(name), 'utf8') })
        }
        if (op === 'resume') return store.read(2).mission.stage
        return stage(op, data)
      },
    })
  await assert.rejects(run(), /Candidate commit/)
  const document = [
    url,
    '**Target:** example/demo',
    '**Approved plan:** ' + approved,
    '**Branch:** ' + branch,
    '**Worktree:** ' + workspace,
    '**Candidate commit:** ' + sha,
    '## Verification',
    'Tests passed.',
  ].join('\n')
  assert.throws(() => stage('operator', { command: 'recover-handoff', revision: 2, document }), /current revision/)
  stage('operator', { command: 'recover-handoff', revision: 1, document })
  assert.equal(await run(), 'review')
})

test('recovers a second changed head and cleans scratch storage on packet failure', async (t) => {
  const { openStore } = await import('../mission/store.mjs')
  const { fileURLToPath } = await import('node:url')
  const { readdirSync, mkdirSync } = await import('node:fs')
  const root = temporary(t)
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  git('init', '-qb', 'main')
  const commit = (title) => {
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', title, '--allow-empty')
    return git('rev-parse', 'HEAD')
  }
  const original = commit('original'),
    first = commit('first'),
    latest = commit('second')
  git('update-ref', 'refs/pull/1/head', latest)
  const config = join(root, 'gitconfig')
  git('config', '--file', config, 'url.' + root + '.insteadOf', 'https://github.com/example/demo.git')
  const bin = join(root, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\necho ' + latest + '\n', { mode: 0o700 })
  const store = openStore(join(root, 'mission-state'), process.cwd(), true)
  const art = (k) => store.saveArtifact(k, k)
  const ready = store.saveArtifact('ready', '**Starting commit:** ' + original)
  store.save(1, 'a'.repeat(64), {
    stage: 'delivery-head-changed',
    repository: 'example/demo',
    number: 7,
    file: art('mission'),
    brief: art('brief'),
    plans: [{ file: art('plan'), approved: art('approved-plan') }],
    ready: { file: ready, base: 'main', checkout: root },
    notes: [],
    round: 0,
    failedRepairs: 0,
    candidates: [
      {
        file: art('candidate'),
        sha: original,
        evidence: art('checks'),
        reviews: [],
        round: 0,
        branch: 'workflow/issue-7',
      },
    ],
    delivery: [
      { file: art('delivery'), head: first, pr: 'https://github.com/example/demo/pull/1', changed: true },
    ],
  })
  const run = (op) =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('./stage.mjs', import.meta.url)), op, root, 'example/demo', '7'],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PATH: bin + ':' + process.env.PATH, GIT_CONFIG_GLOBAL: config },
      },
    )
  // No Thermo skill in this fixture. The packet fails after recording the correct review target.
  assert.throws(() => run('packet'))
  const saved = store.read(3)
  assert.equal(saved.mission.stage, 'review')
  assert.equal(saved.mission.candidates.at(-1).sha, latest)
  assert.equal(saved.mission.delivery.at(-1).head, latest)
  assert.match(run('resume'), /Last failed attempt:[\s\S]*thermo/i)
  const sessions = readdirSync(join(root, 'role-workspaces', ready))
  assert.equal(sessions.length, 1)
  assert.match(sessions[0], /^pr-head-/)
})

test('builder sends normalized Windows Markdown for disposition, recovery and clarification', async t => {
  const {fileURLToPath} = await import('node:url')
  const root = temporary(t)
  const input = join(root, 'operator.md')
  const document = 'https://github.com/example/demo/issues/7\n\n## Evidence\nBoth tests passed.\n'
  writeFileSync(input, document.replaceAll('\n','\r\n'))
  writeFileSync(join(root, 'docker'), `#!/usr/bin/env node
const args=process.argv.slice(2)
if(args[0]==='inspect') console.log(JSON.stringify([{Type:'bind',RW:args.at(-1)==='writer',Source:'/host',Destination:'/projects'}]))
else if(args.includes('mktemp')) console.log('/tmp/ew-builder.fixture')
else if(args.includes('operator')) process.stdout.write(require('node:fs').readFileSync(0))
`, {mode:0o700})
  for (const action of ['delivery','recover-handoff','clarification']) {
    const output = execFileSync(process.execPath,[fileURLToPath(new URL('../builder-plan.mjs',import.meta.url)),
      action,'example/demo','7',input,'3'],{encoding:'utf8',env:{...process.env,EW_BUILDER_WRITER:'writer',
        EW_BUILDER_READER:'reader',PATH:root+':'+process.env.PATH}})
    assert.equal(JSON.parse(output).document,document)
  }
})

test('unchanged implementation and repair commits require a fresh developer session on retry', async () => {
  for (const kind of ['candidate', 'repair']) {
    const branch = 'workflow/issue-7', workspace = '/root/role-workspaces/implementation'
    const requested = {provider:'openai-codex',model:'gpt-6.1-terra'}
    const packet = { kind, stage: kind === 'repair' ? 'repair' : 'implementation', branch, workspace,
      revision: 3, base: 'b'.repeat(40), candidate: 'c'.repeat(40), role:'implement', requested }
    let head = kind === 'repair' ? packet.candidate : packet.base
    const ids = new Set()
    let recorded = false
    const run = () => drive({
      root: '/root', source: '/host',
      docker: args => args.includes('rev-parse') ? head : args.includes('branch') ? branch : '',
      stage: (_writer, op, data) => {
        if (op === 'packet') return JSON.stringify(recorded ? {} : packet)
        if (op === 'capture') packet.captured = data.document
        if (op === 'result') recorded = true
        return op
      },
      runRole: (_reader, _staging, _prompt, _box, sessionId, role, choice) => {
        assert.equal(role,'implement')
        assert.deepEqual(choice,requested)
        assert.ok(!ids.has(sessionId))
        ids.add(sessionId)
        if (ids.size === 2) head = 'd'.repeat(40)
        const result = ['**Candidate commit:** ' + head, '**Branch:** ' + branch, '**Worktree:** ' + workspace].join('\n')
        return {result, sessionId}
      },
    })
    await assert.rejects(run(), /No new candidate commit/)
    assert.equal(recorded, false)
    assert.ok(packet.captured)
    assert.equal(await run(), 'resume')
    assert.equal(ids.size, 2)
    assert.equal(recorded, true)
  }
})

test('workspace reports the exit status for passing and failing commands with identical verbose logs', async t => {
  const { roleSession } = await import('./role-session.mjs')
  const root = temporary(t)
  // Stand in for the reader's Pi session and the workspace Docker invocation.
  writeFileSync(join(root, 'docker'), `#!/bin/sh
case "$3" in
  reader)
    if [ "$4" = sh ]; then cat >/dev/null; exit 0; fi
    printf '{"command":"run"}\\n'
    IFS= read -r reply
    node -e 'console.log(JSON.stringify({result:JSON.parse(process.argv[1]).output,sessionId:process.argv[2]==="wrong"?"unrelated":process.argv[2]}))' "$reply" "$7"
    ;;
  sh)
    node -e 'process.stdout.write("x".repeat(25000))'
    exit "$2"
    ;;
esac
`, { mode: 0o700 })
  const previousPath = process.env.PATH
  t.after(() => { process.env.PATH = previousPath })
  process.env.PATH = root + ':' + previousPath
  await assert.rejects(roleSession('reader', root, 'Check identity', '0', 'wrong'), /session identity/)
  for (const code of ['0', '1']) {
    const output = await roleSession('reader', root, 'Run the checks', code, 'test-session')
    assert.equal(output.sessionId, 'test-session')
    assert.equal(output.result, 'exit ' + code + '\n[output truncated]\n' + 'x'.repeat(24000))
  }
})

test('a PR session failure reports the publication revision and the original reason', async () => {
  let failure
  const stage = (_writer, op, data) => {
    if (op === 'packet') return JSON.stringify({kind: 'delivery', refresh: true, revision: 9})
    if (op === 'deliver') return JSON.stringify({status: 'delivered', stage: 'delivered', revision: 10})
    if (op === 'delivery-role') return JSON.stringify({prompt: 'Publication evidence', revision: 10})
    if (op === 'failure') failure = data
  }
  await assert.rejects(drive({docker: () => 'image', stage, runRole: () => { throw Error('reader unavailable') }}),
    /pr at revision 10: reader unavailable/)
  assert.deepEqual(failure, {revision: 10, reason: 'PR session: reader unavailable'})
})

test('run dispatches Complete only after an eligible passing delivery and resumes a pending merge attempt', async () => {
  const { drive } = await import('./drive.mjs')
  const roles = []
  const run = (resume, autoMerge) => drive({
    docker:() => 'reader-image',
    stage:(_writer, op, data) => {
      if (op === 'packet') return JSON.stringify(resume ? {kind:'complete',revision:10} : {kind:'delivery',refresh:true,revision:9})
      if (op === 'deliver') return JSON.stringify({status:'passing delivery',stage:'delivered',revision:10,autoMerge})
      if (op === 'delivery-role') {
        roles.push(data.role)
        return JSON.stringify({document:data.role + ' handoff'})
      }
      throw new Error('Unexpected operation ' + op)
    },
  })
  assert.equal(await run(false,false),'passing delivery')
  assert.deepEqual(roles,['pr'])
  roles.length = 0
  assert.equal(await run(false,true),'complete handoff')
  assert.deepEqual(roles,['pr','complete'])
  roles.length = 0
  assert.equal(await run(true,false),'complete handoff')
  assert.deepEqual(roles,['complete'])
})

test('remote approvals can revoke both captured permissions while the mission run lock remains held', async t => {
  const {fileURLToPath} = await import('node:url')
  const {openStore} = await import('../mission/store.mjs')
  const {readApprovalSettings,effectiveApproval,resolvedApprovalProject} = await import('../mission/approval-settings.mjs')
  const dir=temporary(t), root=join(dir,'ew-remote'), repo='example/demo'
  const stagePath=fileURLToPath(new URL('./stage.mjs',import.meta.url))
  const builder=fileURLToPath(new URL('../builder-plan.mjs',import.meta.url))
  const identityFile=join(dir,'repo-id.json')
  writeFileSync(identityFile,'42')
  writeFileSync(join(dir,'gh'),`#!/usr/bin/env node
const endpoint=process.argv.find(arg=>arg.startsWith('repos/example/demo'))
const id=JSON.parse(require('node:fs').readFileSync(${JSON.stringify(identityFile)},'utf8'))
console.log(JSON.stringify(endpoint==='repos/example/demo'?{id,full_name:'example/demo'}:
 {number:7,html_url:'https://github.com/example/demo/issues/7',title:'Fixture',body:'Mission'}))
`,{mode:0o700})
  writeFileSync(join(dir,'docker'),`#!/usr/bin/env node
const args=process.argv.slice(2),cp=require('node:child_process'),fs=require('node:fs')
if(args[0]==='inspect') {console.log(JSON.stringify([{Type:'bind',RW:args.at(-1)==='writer',Source:${JSON.stringify(dir)},Destination:${JSON.stringify(dir)}}]));process.exit(0)}
if(args.includes('mktemp')) {console.log('/tmp/ew-builder.fixture');process.exit(0)}
const i=args.findIndex(a=>a.endsWith('/builder/stage.mjs'))
if(i<0) process.exit(0)
const result=cp.spawnSync(process.execPath,[${JSON.stringify(stagePath)},...args.slice(i+1)],{input:fs.readFileSync(0),encoding:'utf8',env:process.env})
process.stdout.write(result.stdout);process.stderr.write(result.stderr);process.exit(result.status)
`,{mode:0o700})
  const env={...process.env,PATH:dir+':'+process.env.PATH,EW_BUILDER_WRITER:'writer',EW_BUILDER_READER:'reader'}
  const choices=join(dir,'choices.json')
  const save=(plan,merge)=>{
    writeFileSync(choices,JSON.stringify({plan,merge}))
    return JSON.parse(execFileSync(process.execPath,[builder,'approvals-save',repo,'7',choices],{env,encoding:'utf8'}))
  }
  assert.deepEqual(save(true,true),{plan:true,merge:true})
  const store=openStore(join(root,'mission-state'),process.cwd(),false)
  const checkout=join(root,'projects','42'),runDir=join(root,'tickets','42','7','run-fixture')
  mkdirSync(checkout,{recursive:true});mkdirSync(runDir,{recursive:true})
  execFileSync('git',['init','-q','-b','main',checkout])
  const url='https://github.com/example/demo/issues/7'
  writeFileSync(join(runDir,'mission.md'),url+'\n\nFixture mission.')
  execFileSync(process.execPath,[stagePath,'ready',root,repo,'7'],
    {env,encoding:'utf8',input:JSON.stringify({id:42,checkout,runDir,url})})
  const mission=store.read(2).mission
  assert.equal(mission.projectId,42)
  assert.ok(effectiveApproval(store,mission,'plan').allowed && effectiveApproval(store,mission,'merge').allowed)
  writeFileSync(identityFile,'99')
  assert.deepEqual(JSON.parse(execFileSync(process.execPath,[builder,'approvals-show',repo,'7'],{env,encoding:'utf8'})),{plan:false,merge:false})
  assert.equal(resolvedApprovalProject(mission,(...args)=>execFileSync('gh',args,{env,encoding:'utf8'})).allowed,false)
  assert.deepEqual(readApprovalSettings(store,repo,99),{plan:null,merge:null})
  // The active mission still has unchanged original grant tokens. The real
  // remote record path must leave its new plan pending for a replacement repo.
  const control=fileURLToPath(new URL('../mission-controller.mjs',import.meta.url))
  const brief=join(dir,'brief.md')
  writeFileSync(brief,url+'\n\n## Mission\n\nFixture mission.\n\n## Repository context\n\nFixture.\n\n## Verified findings\n\nFixture evidence.')
  execFileSync(process.execPath,[control,'--state',store.root,'record','brief',brief,'--at','2'],{env,encoding:'utf8'})
  const briefName=store.read(3).mission.brief
  const plan=[url,'## Mission and evidence','Use '+briefName+'.','## Planned changes','Fixture change.','## Acceptance criteria','Fixture criterion.','## Verification','Run fixture check.','## Human approval','**Decision:** Pending','**Plan readiness:** Scoped and unambiguous'].join('\n\n')
  const result=execFileSync(process.execPath,[stagePath,'result',root,repo,'7'],
    {env,encoding:'utf8',input:JSON.stringify({kind:'plan',revision:3,document:plan})})
  assert.match(result,/identity changed/)
  assert.equal(store.read(4).mission.stage,'approval')
  writeFileSync(identityFile,'42')
  const lock=op=>execFileSync(process.execPath,[stagePath,op,root,repo,'7'],{env,encoding:'utf8'})
  lock('lock')
  try {
    assert.deepEqual(save(false,false),{plan:false,merge:false})
    assert.ok(existsSync(join(root,'mission-run.lock')))
    assert.equal(effectiveApproval(store,mission,'plan').allowed,false)
    assert.equal(effectiveApproval(store,mission,'merge').allowed,false)
    assert.deepEqual(save(true,true),{plan:true,merge:true})
    assert.equal(effectiveApproval(store,mission,'plan').allowed,false)
    assert.equal(effectiveApproval(store,mission,'merge').allowed,false)
  } finally {lock('unlock')}
})

test('regression capture uses adapter observations, not returned handoff commands', async () => {
  const head = 'a'.repeat(40)
  let captured
  const packet = {kind:'regression', stage:'regression', role:'regression', revision:1,
    workspace:'/root/role-workspaces/run/checkout', candidate:head, prompt:'verify', scratch:true}
  await drive({root:'/root', source:'/source', writer:'writer', reader:'reader',
    docker(args) {
      if (args.includes('rev-parse')) return head
      if (args.includes('status')) return ''
      return 'fixture'
    },
    stage(_writer, action, data) {
      if (action === 'packet') return JSON.stringify(captured ? {} : packet)
      if (action === 'capture') captured = data
      return ''
    },
    runRole(_reader, _staging, _prompt, _box, sessionId, _role, _requested, observe) {
      observe({sessionId, command:'actual', sourceHead:head, finalHead:head, exit:1, output:'failure'})
      return {sessionId, result:'handoff', commands:[{command:'fabricated',exit:0}]}
    },
  })
  assert.equal(captured.execution.cleaned,true)
  assert.equal(captured.execution.sessionId,captured.sessionId)
  assert.deepEqual(captured.execution.commands.map(r => [r.command,r.exit]), [['actual',1]])
})

test('scratch preflight distinguishes environment failure from a candidate check failure', async (t) => {
  const { scratchProbe } = await import('./drive.mjs')
  const root = temporary(t)
  const probe = path => execFileSync('sh', ['-c', scratchProbe, 'scratch-probe', path], {stdio:'pipe'})
  probe(root)
  for (const restricted of [true, false]) {
    let failure, dispatched = false
    const head = 'a'.repeat(40)
    await assert.rejects(drive({root:'/root', source:'/source', writer:'writer', reader:'reader',
      docker(args) {
        if (args.includes(scratchProbe)) {
          if (restricted) throw Object.assign(new Error('Permission denied'), {status:126})
          return probe(root)
        }
        if (args.includes('rev-parse')) return head
        if (args.includes('status')) return ''
        return 'fixture'
      },
      stage(_writer, action, data) {
        if (action === 'packet') return JSON.stringify({kind:'regression', stage:'regression', revision:1,
          workspace:'/root/role-workspaces/run/checkout', candidate:head, scratch:true})
        if (action === 'failure') failure = data.reason
        return ''
      },
      runRole() {
        dispatched = true
        execFileSync('sh', ['-c', 'exit 126'])
      },
    }), restricted ? /Verification environment unavailable/ : /Builder operation failed with exit 126/)
    assert.equal(dispatched, !restricted)
    assert.match(failure, restricted ? /fixture probe failed \(exit 126\)/ : /^Builder operation failed with exit 126$/)
  }
})

test('blocked repair retains a clean candidate without requiring a new commit', () => {
  const p = {kind:'repair',candidate:'a'.repeat(40),branch:'workflow/issue-7',workspace:'/work'}
  const document = `**Retained commit:** ${p.candidate}\n**Branch:** ${p.branch}\n**Worktree:** ${p.workspace}\n**Repair blocker:** Need required CI logs.`
  const git = command => ({'rev-parse':p.candidate,status:'',branch:p.branch})[command]
  assert.equal(validatedKind(p,git,document),'repair-blocked')
  assert.throws(()=>validatedKind(p,command=>command==='status'?' M file':git(command),document),/retained candidate workspace/)
})

for (const classification of ['clean', 'actionable', 'blocked']) {
  test(`delivery classification dispatches Reviewer and follows the ${classification} path`, async () => {
    const base = 'a'.repeat(40), original = 'b'.repeat(40), revised = 'c'.repeat(40)
    const branch = 'workflow/issue-7', workspace = '/root/role-workspaces/implementation'
    const pr = 'https://github.com/example/demo/pull/8', approved = 'approved-plan.md'
    let state = 'delivery', head = original, revision = 9, observed = false, workspaceHead
    const calls = []
    const result = await drive({
      root: '/root', source: '/host', writer: 'writer', reader: 'reader',
      docker(args) {
        if (args.includes('rev-parse')) return workspaceHead
        if (args.includes('branch')) return branch
        if (args.includes('status')) return ''
        return 'fixture'
      },
      stage(_writer, op, data) {
        if (op === 'packet') {
          if (state === 'review-blocked') return '{}'
          workspaceHead = head
          const kind = state === 'review' ? 'review' : state === 'repair' ? 'repair' : 'delivery'
          return JSON.stringify({kind, stage: state, revision, base, candidate: head, branch, workspace,
            refresh: kind === 'delivery', role: kind === 'repair' ? 'implement' : kind,
            prompt: `${pr} ${approved} saved summary observation ${original}`})
        }
        if (op === 'deliver') {
          assert.equal(state, 'delivery')
          assert.equal(data.revision, revision)
          calls.push(`delivery:${head}`)
          if (!observed) { observed = true; state = 'review'; revision++ }
          return JSON.stringify({stage: state, revision, status: 'Human-readable publication status', autoMerge: false})
        }
        if (op === 'capture') return ''
        if (op === 'result') {
          assert.equal(data.revision, revision++)
          if (data.kind === 'repair') {
            assert.equal(state, 'repair')
            head = revised
            state = 'review'
          } else {
            assert.equal(data.kind, 'review')
            state = data.document.includes('Changes requested') ? 'repair' :
              data.document.includes('Blocked') ? 'review-blocked' : 'delivery'
          }
          return state
        }
        if (op === 'delivery-role') {
          assert.equal(state, 'delivery')
          assert.equal(data.role, 'pr')
          calls.push('pr')
          return JSON.stringify({document: 'PR handoff'})
        }
        if (op === 'resume') return state
        throw Error('Unexpected operation: ' + op)
      },
      runRole(_reader, _staging, prompt, _box, sessionId, role) {
        assert.ok(prompt.includes(pr) && prompt.includes(approved) && prompt.includes(original))
        calls.push(`${role}:${head}`)
        if (role === 'implement') {
          workspaceHead = revised
          return {sessionId, result: `**Candidate commit:** ${revised}\n**Branch:** ${branch}\n**Worktree:** ${workspace}`}
        }
        assert.equal(role, 'review')
        const verdict = head === revised || classification === 'clean' ? 'Pass' :
          classification === 'blocked' ? 'Blocked' : 'Changes requested'
        return {sessionId, result: `**Base commit:** ${base}\n**Verdict:** ${verdict}`}
      },
    })
    const expected = [`delivery:${original}`, `review:${original}`]
    if (classification === 'actionable') expected.push(`implement:${original}`, `review:${revised}`)
    if (classification !== 'blocked') expected.push(`delivery:${classification === 'actionable' ? revised : original}`, 'pr')
    assert.deepEqual(calls, expected)
    assert.equal(result, classification === 'blocked' ? 'review-blocked' : 'Human-readable publication status')
  })
}

test('evidence and diagnosis packets contain only a bounded summary of builder observations', async () => {
  const head = 'c'.repeat(40)
  async function run(kind, document, observations) {
    const packet = {kind, stage: kind === 'worker-evidence' ? 'review-blocked' : 'repair-paused',
      workspace:'/root/role-workspaces/checkout', candidate:head, revision:9, scratch:true, prompt:'Investigate.'}
    let captured
    await drive({root:'/root',source:'/host',writer:'writer',reader:'reader',
      docker(args) {
        if (args.includes('rev-parse')) return head
        if (args.includes('status')) return ''
        return 'fixture'
      },
      stage(_writer, action, data) {
        if (action === 'packet') return JSON.stringify(captured ? {} : packet)
        if (action === 'capture') captured = data
        return ''
      },
      runRole(_reader, _staging, _prompt, _box, sessionId, _role, _requested, observe) {
        for (const observation of observations) observe({sessionId, sourceHead:head, finalHead:head, ...observation})
        return {sessionId, result:document}
      },
    })
    return captured
  }
  const report = '## Evidence\nChecked the retained candidate.'
  const heading = '\n\n## Builder observations\n'
  const short = {command:'node --version', exit:0, output:'v24.0.0'}
  const noisy = {command:'🌎'.repeat(3000), exit:1, output:'\u0000🌎'.repeat(9000)}
  for (const kind of ['worker-evidence','repair-diagnosis']) {
    await assert.rejects(run(kind, report + heading + '{"commands":[{"exit":0}]}', [short]), /reserved Builder observations/)
    const observations = [short, ...Array(60).fill(noisy)]
    const captured = await run(kind, report, observations)
    const [roleText, json] = captured.document.split(heading)
    assert.equal(roleText, report)
    assert.ok(Buffer.byteLength(heading + json) <= 8192)
    const summary = JSON.parse(json)
    assert.equal(summary.sessionId, captured.sessionId)
    assert.equal(summary.commands[0].output, short.output)
    assert.equal(summary.commands[0].outputOmittedBytes, 0)
    assert.ok(summary.commands.length < 16, 'escaped output exhausts the byte limit before the count limit')
    assert.equal(summary.commands.length + summary.omittedCommands, observations.length)
    const truncated = summary.commands[1]
    assert.equal(Buffer.byteLength(truncated.output) + truncated.outputOmittedBytes, Buffer.byteLength(noisy.output))
    assert.equal(Buffer.byteLength(truncated.command) + truncated.commandOmittedBytes, Buffer.byteLength(noisy.command))
    assert.equal(captured.execution.commands.length, observations.length)
    assert.equal(captured.execution.commands.at(-1).output, noisy.output)
  }
  const many = await run('worker-evidence', report, Array(30).fill(short))
  const summary = JSON.parse(many.document.split(heading)[1])
  assert.equal(summary.commands.length, 16)
  assert.equal(summary.omittedCommands, 14)
})

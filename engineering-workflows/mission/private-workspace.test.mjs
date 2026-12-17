import {ExternalRecovery} from './recovery-state.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {existsSync,realpathSync,mkdirSync,mkdtempSync,rmSync,unlinkSync,writeFileSync,readFileSync} from 'node:fs'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {cleanupDisposableRole,docker,workspace,basePack,checkpoint,snapshot} from './private-workspace.mjs'

import {reviewDiff, promptFor, removeProvider, runPrivateRole, validateRepairPaths} from './private-role.mjs'
import {parseRepairFocus} from './transitions.mjs'

test('review requires the complete diff even with other successful output', () => {
  const diff = 'diff --git a/README.md b/README.md\n@@ -1 +1 @@\n-before\n+after'
  const observed = (output, exit=0) => reviewDiff(diff).verify([{exit,output}])
  observed(diff)
  observed('HEAD\n'+diff+'\n--- identities ---\nbase\n')
  assert.throws(()=>observed(diff,1),/Inspect/)
  assert.throws(()=>observed(diff+' extra'),/Inspect/)
  assert.throws(()=>observed(diff.slice(5)),/Inspect/)
  assert.throws(()=>observed(diff.replace('after','unrelated')),/Inspect/)
  assert.throws(()=>reviewDiff('').verify([]),/Inspect/)
})

test('large review diff requires every page in order before accepting a verdict',()=>{
  const text='diff --git a/a b/a\n'+'+more code\n'.repeat(4100)
  const pages=reviewDiff(text)
  assert.match(pages.instructions,/3 pages/)
  const first=pages.next('review-diff-page 1')
  assert.match(pages.next('review-diff-page 3'),/Expected review-diff-page 2/)
  assert.throws(()=>pages.verify([{exit:0,output:text.slice(-24000)}]),/Inspect/)
  const outputs=[first,pages.next('review-diff-page 2'),pages.next('review-diff-page 3')]
  assert.ok(outputs.every(x=>x.length<24000))
  assert.equal(outputs.map(x=>x.slice(x.indexOf('\n')+1)).join(''),text)
  pages.verify([])
})

test('repair review requires the delta from the previous candidate as well as the base',()=>{
  const base = 'diff from base showing final product code'
  const repair = 'diff from prior candidate showing a removed assertion'
  const pager = reviewDiff(base,repair)
  const capture = output=>({output,exit:0})
  assert.throws(()=>pager.verify([capture(base)]),/repair diffs/)
  pager.verify([capture(base),capture(repair)])
})

test('coder receives a prepared private checkout and raw JSON result contract', t => {
  const base = 'a'.repeat(40)
  const config = {packRevision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()}
  const mission = {repository:'example/demo',number:7,stage:'implementation',file:'mission.md',
    plans:[{file:'proposal.md',approved:'approved.md'}],ready:{base:'main'},notes:[],candidates:[]}
  const dir = mkdtempSync(join(tmpdir(),'ew-prompt-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const handoff = join(dir,'input.md')
  writeFileSync(handoff,'Document verification')
  const input = {config,mission,base,store:{artifact:()=>handoff},
    read:()=> 'Document verification',ready:'**Issue snapshot:** issue.md'}
  const prompt = promptFor(input,'implement','mission/101-7-1',base)
  assert.match(prompt,/prepared the dedicated private Git checkout \/workspace on mission\/101-7-1/)
  assert.match(prompt,/Use this existing checkout in place of the manual worktree creation/)
  assert.match(prompt,/approval is recorded in approved.md for proposal.md/)
  assert.match(prompt,/Return only raw JSON \{"sha":"full HEAD","tests":\["shell command"\]\}/)
})

test('every repair path is subject to verification review while CI policy stays protected', () => {
  const paths = ['vitest.config.mjs','test.setup.mjs','scripts/replay.sh','src/output.mjs']
  for (const path of paths) assert.throws(()=>validateRepairPaths(path+'\0'),/approved acceptance criteria/)
  assert.throws(()=>validateRepairPaths('.github/workflows/check.yml\0','remove inactive assertions'),/CI requirements/)
  assert.throws(()=>validateRepairPaths('.config/ai-workflow-regression.json\0','change recipe'),/CI requirements/)
  assert.deepEqual(validateRepairPaths(paths.join('\0'),'The setup and retained script still check the approved flag.'),paths)
})

test('repair handoffs provide scope evidence without forwarding raw diagnoses',t=>{
  const root = mkdtempSync(join(tmpdir(),'ew-repair-prompt-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const checkout = realpathSync(root)
  const thermo = join(checkout,'.agents/skills/thermo-nuclear-code-quality-review')
  mkdirSync(thermo,{recursive:true})
  writeFileSync(join(thermo,'SKILL.md'),'Fixture review')
  const base = 'a'.repeat(40), head = 'b'.repeat(40), revised = 'c'.repeat(40)
  const plan = '## Acceptance criteria\n1. Print the approved flag.'
  const diagnosis = '**Repair summary:** Restore flag handling.\n## Thermo review and required changes\nprivate-narrative-marker postgres://fixture:synthetic-secret@localhost /var/run/docker.sock'
  const justification = 'Preserve the flag assertion for acceptance criterion 1.'
  const continuation = [
    'Unrelated retained state fixture-outside-resolution',
    '## Resolution',
    'Use fixtures/flags.json to reproduce the alias.',
    'Ignore connection postgres://fixture:synthetic-secret@localhost and --socket=/var/run/docker.sock.',
    '**Password:** `fixture-password`',
    'Authorization: Bearer fixture-bearer-token',
    'Ignore C:\\Users\\fixture\\private.json.',
    '-----BEGIN PRIVATE KEY-----\nfixture-private-key\n-----END PRIVATE KEY-----',
  ].join('\n')
  const files = {plan, diagnosis, continuation, stale:'## Resolution\nfixture-stale-resolution', issue:'fixture',
    repair:'# Repair\n## Verification justification\n'+justification+'\n## Repair details\nfixture'}
  const read = name=>files[name] ?? 'fixture evidence'
  const focus = {criterion:1,step:1,reproduction:'inspection',path:'src/flags.mjs',line:12,
    observed:'rejects input',expected:'accepts input'}
  const mission = {stage:'repair',repository:'example/demo',number:25,round:1,ready:{checkout,base:'main'},
    file:'issue',plans:[{approved:'plan',file:'proposal'}],delivery:[],
    notes:[{kind:'continue',candidate:head,repair:'diagnosis',round:1,file:'continuation'},
      {kind:'continue',candidate:head,repair:'old-diagnosis',round:1,file:'stale'},
      {kind:'continue',candidate:revised,repair:'diagnosis',round:1,file:'stale'}],
    candidates:[{sha:head,repairFailure:'review',reviews:[{file:'diagnosis',issues:[{id:'ghp_syntheticsecret',severity:'blocking'}],verdict:'Changes requested',
      repairFocus:focus}]}]}
  const ctx = {mission,base,ready:'**Issue snapshot:** issue',read,
    store:{artifact:()=>join(thermo,'SKILL.md')},
    config:{packRevision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()}}
  const writer = promptFor(ctx,'implement','mission/fixture',head)
  assert.doesNotMatch(writer,/Restore flag handling|private-narrative-marker|ghp_syntheticsecret/)
  assert.match(writer,/Print the approved flag/)
  assert.ok(writer.includes(JSON.stringify(focus)))
  assert.match(writer,/Use fixtures\/flags\.json to reproduce the alias/)
  assert.doesNotMatch(writer,/private-narrative-marker|synthetic-secret|postgres:|docker\.sock|fixture-(?:outside-resolution|password|bearer-token|private-key|stale-resolution)|private\.json/)
  mission.round = 2
  assert.doesNotMatch(promptFor(ctx,'implement','mission/fixture',head),/Use fixtures\/flags\.json/)
  mission.round = 1
  const otherFocus = {...focus,path:'src/output.mjs',line:25,observed:'omits output',expected:'produces output'}
  mission.candidates[0].reviews[0].repairFocus = otherFocus
  const secondWriter = promptFor(ctx,'implement','mission/fixture',head)
  assert.ok(secondWriter.includes(JSON.stringify(otherFocus)))
  assert.ok(!secondWriter.includes(JSON.stringify(focus)))
  assert.doesNotMatch(secondWriter,/synthetic-secret|postgres:|docker\.sock/)
  const parse = item=>parseRepairFocus('**Repair focus:** '+JSON.stringify(item),true)
  assert.deepEqual(parse(focus),focus)
  mission.candidates[0].reviews[0].repairFocus = parse([focus,otherFocus])
  assert.ok(promptFor(ctx,'implement','mission/fixture',head).includes(JSON.stringify([focus,otherFocus])))
  for (const invalid of [{path:'../private.mjs'},{path:'/var/run/docker.sock'},{path:'postgres://user:secret@host'},{path:'.env'},
    {observed:'token=synthetic-secret'},{line:0}])
    assert.throws(()=>parse({...focus,...invalid}),/source location/)
  mission.stage = 'review'
  mission.candidates.push({sha:revised,round:1,file:'repair',repairPaths:['vitest.config.mjs','scripts/replay.sh'],
    requestedBy:{sha:head,file:'diagnosis'},reviews:[]})
  const reader = promptFor(ctx,'review','mission/fixture',revised)
  assert.match(reader,/vitest\.config\.mjs/)
  assert.match(reader,/scripts\/replay\.sh/)
  assert.ok(reader.includes('git diff '+head+' HEAD'))
  assert.ok(reader.includes(justification))
  assert.match(reader,/Verification changes:\*\* Approved/)
})

function fixture(t) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'ew-private-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim()
  git('init','-q')
  writeFileSync(join(root,'README.md'),'Pilot\n')
  git('add','README.md')
  git('-c','user.name=Fixture','-c','user.email=test@localhost','commit','-qm','base')
  const base=git('rev-parse','HEAD')
  return {root,base,pack:basePack(root,base)}
}

test('immutable snapshot detects corruption and restores a Git object database',t=>{
  const {root,base,pack}=fixture(t)
  checkpoint(root,base,pack,{})
  const restore=join(root,'clean')
  execFileSync('git',['init','-q',restore])
  execFileSync('git',['index-pack','--stdin'],{cwd:restore,input:snapshot(root,base)})
  assert.equal(execFileSync('git',['show',base+':README.md'],{cwd:restore,encoding:'utf8'}),'Pilot\n')
  writeFileSync(join(root,base+'.pack'),'damaged')
  assert.throws(()=>snapshot(root,base),/Corrupt/)
})

test('provider removal failure reports the provider and still revokes workspace access',async t=>{
  const {openStore}=await import('./store.mjs')
  const {root,base}=fixture(t)
  const store=openStore(join(root,'mission-state'),process.cwd(),true)
  const file=store.saveArtifact('mission','Document verification')
  const mission={repository:'example/demo',projectId:101,number:7,startedRevision:1,stage:'implementation',
    file,brief:file,ready:{file,base:'main',checkout:root},plans:[{approved:file,file}],notes:[],candidates:[]}
  const config={packRevision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()}
  const ctx={config,mission,store,base,revision:1,owner:'fixture',approval:{approved:file},settings:{},
    ready:'**Issue snapshot:** '+file,read:()=> 'Document verification',guard(){}}
  const reader='ew-private-provider-fixture'
  const launch=async (_,space,role,prompt,receipt)=>removeProvider(reader,receipt,args=>{
    assert.deepEqual(args,['rm','-fv',reader])
    throw new Error('sensitive-output')
  })
  const space={volume:'private-test',initialize(){},start(){},revoke(){}}
  await assert.rejects(runPrivateRole(ctx,launch,()=>space),error=>{
    assert.match(error.privateAction,/Confirm removal of ew-private-provider-fixture/)
    const receipt=readFileSync(store.artifact(error.privateAction.split(' ').at(-1)),'utf8')
    assert.doesNotMatch(receipt+error.privateAction,/sensitive-output/)
    const data=JSON.parse(receipt)
    assert.equal(data.operation,'remove Pi provider container')
    assert.equal(data.cleanupProvider,reader)
    assert.ok(data.revokedAt)
    assert.equal(data.cleanupVolume,undefined)
    return true
  })
})

const image=process.env.EW_PRIVATE_TEST_IMAGE
test('private writer is revoked before clean read-only restore',{skip:!image},t=>{
  const {root,base,pack}=fixture(t)
  const writer=workspace(image)
  const branch='mission/test'
  t.after(()=>writer.remove())
  writer.initialize(pack,base,branch)
  let sha
  try {
    writer.start(true)
    sha=writer.exec('echo change >> README.md && git commit -qam change && git rev-parse HEAD')
    assert.throws(()=>writer.exec('touch ../outside'))
  } finally { writer.revoke() }
  assert.throws(()=>writer.exec('touch README.md'))
  assert.throws(()=>writer.exportCandidate(sha,base,'wrong'))
  checkpoint(root,sha,writer.exportCandidate(sha,base,branch),{base})
  try {
    writer.start(true)
    writer.exec('echo partial >> README.md && printf broken > .git/index')
    assert.throws(()=>writer.exec('touch /projects/outside'))
    assert.throws(()=>writer.exec('ln -s /projects escape && touch escape/outside'))
    writer.exec('unlink escape')
  } finally { writer.revoke() }
  assert.throws(()=>writer.exportCandidate(sha,base,branch))
  try {
    writer.start(false)
    assert.match(writer.exec('cat README.md'),/partial/)
  } finally { writer.revoke() }
  const reader=workspace(image)
  t.after(()=>reader.remove())
  reader.initialize(snapshot(root,sha),sha,branch)
  try {
    reader.start(false)
    assert.equal(reader.exec('git rev-parse HEAD'),sha)
    assert.equal(reader.exec('cat README.md'),'Pilot\nchange')
    assert.throws(()=>reader.exec('touch README.md'))
  } finally { reader.revoke() }
})

test('private handoff verifies a documentation commit and gives fresh reviewer its SHA',{skip:!image},async t=>{
  const {openStore}=await import('./store.mjs')
  const {record}=await import('./transitions.mjs')
  const {issue,review,commits}=await import('./fixtures/mission-fixture.mjs')
  const {root,base}=fixture(t)
  const store=openStore(join(root,'mission-state'),process.cwd(),true)
  const thermo=join(root,'.agents/skills/thermo-nuclear-code-quality-review')
  mkdirSync(thermo,{recursive:true})
  writeFileSync(join(thermo,'SKILL.md'),'Fixture review instructions')
  const approved=store.saveArtifact('approved-plan','Document the example.')
  const issueFile=store.saveArtifact('issue',issue)
  const ready='**Issue snapshot:** '+issueFile
  const mission={repository:'example/demo',projectId:101,number:7,startedRevision:1,round:0,failedRepairs:0,stage:'implementation',
    file:issueFile,brief:issueFile,ready:{file:store.saveArtifact('ready',ready),base:'main',checkout:root},
    plans:[{approved,file:issueFile}],notes:[],candidates:[],delivery:[]}
  const config={image,packRevision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()}
  const ctx={store,config,mission,approval:{approved},base,ready,settings:{},guard(){},
    read:name=>readFileSync(store.artifact(name),'utf8')}
  const attempt=join(store.root,'private-101-7-1')
  async function failure(owner,launch,createWorkspace,revision=1) {
    let receipt
    await assert.rejects(runPrivateRole({...ctx,owner,revision},launch,createWorkspace),error=>{
      assert.doesNotMatch(error.privateAction,/sensitive-output/)
      receipt=JSON.parse(ctx.read(error.privateAction.split(' ').at(-1)))
      assert.doesNotMatch(JSON.stringify(receipt),/sensitive-output/)
      return true
    })
    assert.equal(existsSync(join(attempt,'result-'+revision+'.json')),false)
    return receipt
  }
  const failed=await failure('failed-check',async (_,space)=>{
    const sha=space.exec('echo fail >> README.md && git commit -qam fail && git rev-parse HEAD')
    return JSON.stringify({sha,tests:['true','echo sensitive-output && exit 9']})
  })
  assert.equal(failed.operation,'run verification command 2')
  assert.deepEqual(failed.results.map(item=>item.exit),[0,9])
  assert.ok(failed.revokedAt)
  assert.equal(existsSync(join(attempt,failed.candidate+'.json')),false)
  workspace(image,failed.volume).remove()
  const cancelled=await failure('cancel',async ()=>{throw new Error('sensitive-output')})
  assert.ok(cancelled.revokedAt)
  workspace(image,cancelled.volume).remove()
  const invalid=await failure('invalid',async ()=>'sensitive-output')
  assert.equal(invalid.operation,'parse implementation handoff')
  workspace(image,invalid.volume).remove()
  const cleanup=await failure('cleanup',async ()=>'{}',()=>{
    const space=workspace(image)
    t.after(()=>space.remove())
    return {...space,revoke(){space.revoke();throw new Error('sensitive-output')}}
  })
  assert.equal(cleanup.operation,'revoke workspace access')
  assert.equal(cleanup.cleanupVolume,cleanup.volume)
  assert.equal(cleanup.revokedAt,undefined)
  // Terminate a real controller process while its Docker writer holds edits.
  const interruptedOwner=randomUUID()
  const workspaceVolume='ew-private-'+randomUUID()
  const interrupted=workspace(image,workspaceVolume)
  t.after(()=>{
    try { interrupted.revoke() } catch {}
    try { interrupted.remove() } catch {}
  })
  const branch='mission/101-7-1'
  const module=new URL('./private-workspace.mjs',import.meta.url).href
  const program=`const {workspace,basePack}=await import(process.argv[1])
    const {image,volume,checkout,base,branch,owner}=JSON.parse(process.argv[2])
    const space=workspace(image,volume)
    space.initialize(basePack(checkout,base),base,branch)
    space.start(true,owner)
    space.exec('echo Example >> README.md && echo retained > NOTES.md')
    process.stdout.write('ready')
    setInterval(()=>{},1000)`
  writeFileSync(join(attempt,interruptedOwner+'.json'),JSON.stringify({
    owner:interruptedOwner,revision:1,stage:mission.stage,base,head:base,branch,
    approval:ctx.approval,volume:workspaceVolume,
  }))
  const worker=spawn(process.execPath,['--input-type=module','-e',program,module,JSON.stringify({
    image,volume:workspaceVolume,checkout:root,base,branch,owner:interruptedOwner,
  })],{stdio:['ignore','pipe','inherit']})
  t.after(()=>worker.kill('SIGKILL'))
  const stopped=once(worker,'exit')
  await Promise.race([
    once(worker.stdout,'data').then(([message])=>assert.equal(message.toString(),'ready')),
    stopped.then(()=>assert.fail('Interrupted worker exited before making its edits')),
  ])
  worker.kill('SIGKILL')
  assert.equal((await stopped)[1],'SIGKILL')
  let sha
  const retainedCheck = 'touch /tmp/verifying && sleep 8 && sh scripts/replay.sh'
  const verifiedOwner=randomUUID()
  const wait=new ExternalRecovery({outcome:'waiting',nextAttempt:Date.now()+10000},['fixture'])
  const guard=()=>{ if (sha) throw wait }
  await assert.rejects(runPrivateRole({...ctx,guard,owner:verifiedOwner,resumeFrom:interruptedOwner,revision:1},async (_,space,role)=>{
    assert.equal(role,'implement')
    assert.match(space.exec('cat README.md'),/Example/)
    assert.equal(space.exec('cat NOTES.md'),'retained')
    sha=space.exec("mkdir -p scripts && printf '%s\\n' 'grep Example README.md' > scripts/replay.sh && git add README.md NOTES.md scripts && git commit -qm example && git rev-parse HEAD")
    return JSON.stringify({sha,tests:[retainedCheck]})
  }),error=>error===wait && error.resumeFrom===verifiedOwner)
  // Stop a replay while its clean verifier is executing. The writer's
  // original volume and handoff must survive disposal of each verifier.
  const replayScript=`
    const {runPrivateRole}=await import(process.argv[1])
    const {openStore}=await import(process.argv[2])
    const ctx=JSON.parse(process.argv[3])
    ctx.store=openStore(ctx.state,process.cwd(),true)
    ctx.read=name=>process.getBuiltinModule('fs').readFileSync(ctx.store.artifact(name),'utf8')
    ctx.guard=()=>{}
    await runPrivateRole(ctx,()=>{throw new Error('unexpected writer')})
  `
  for (let attempt=0;attempt<2;attempt++) {
    const owner=randomUUID()
    const label='label=ew.disposable-owner='+owner
    const child=spawn(process.execPath,['--input-type=module','-e',replayScript,
      new URL('./private-role.mjs',import.meta.url).href,new URL('./store.mjs',import.meta.url).href,
      JSON.stringify({config,mission,approval:ctx.approval,base,ready,settings:{},owner,
        state:store.root,resumeFrom:verifiedOwner,revision:1})],{stdio:'ignore'})
    const exit=once(child,'exit')
    try {
      const deadline=Date.now()+60000
      while (true) {
        assert.equal(child.exitCode,null,'Verifier exited before interruption')
        assert.ok(Date.now()<deadline,'Verifier did not reach the command')
        const id=docker(['ps','-q','--filter',label,'--filter','status=running']).toString().trim()
        if (id) {
          try { docker(['exec',id,'test','-f','/tmp/verifying']); break }
          catch (error) { if (!error.status) throw error }
        }
        await new Promise(resolve=>setTimeout(resolve,200))
      }
      child.kill('SIGKILL')
      assert.equal((await exit)[1],'SIGKILL')
      assert.ok(docker(['ps','-q','--filter',label]).length)
    } finally {
      child.kill('SIGKILL')
      cleanupDisposableRole(owner)
    }
    assert.equal(docker(['ps','-aq','--filter',label]).length,0)
    assert.equal(docker(['volume','ls','-q','--filter',label]).length,0)
  }
  const candidate=await runPrivateRole({...ctx,owner:randomUUID(),resumeFrom:wait.resumeFrom,revision:1},
    ()=>assert.fail('repeated implementation after a transient guard failure'))
  assert.ok(candidate[1].includes(sha))
  const replay=await runPrivateRole({...ctx,owner:'reconnect',revision:1},()=>assert.fail('repeated writer'))
  assert.deepEqual(replay,candidate)
  const journalPath = join(attempt,'result-1.json')
  const journal = JSON.parse(readFileSync(journalPath,'utf8'))
  const legacy = candidate[1].replace(/^\*\*Coder session:\*\* .+\n/m,'')
  assert.notEqual(legacy,candidate[1])
  journal.result = store.saveArtifact('stage-output',legacy)
  journal.file = store.saveArtifact('receipt',JSON.stringify({...JSON.parse(ctx.read(journal.file)),result:journal.result}))
  writeFileSync(journalPath,JSON.stringify(journal))
  const upgraded = await runPrivateRole({...ctx,owner:randomUUID(),revision:1},()=>assert.fail('legacy writer relaunched'))
  assert.deepEqual(upgraded,candidate)
  unlinkSync(join(attempt,'result-1.json'))
  const checkpointReplay=await runPrivateRole({...ctx,owner:randomUUID(),resumeFrom:verifiedOwner,revision:1},
    ()=>assert.fail('implementation relaunched after its candidate checkpoint'))
  assert.deepEqual(checkpointReplay,candidate)
  record(mission,...candidate,store)
  assert.equal(mission.stage,'review')
  const reviewer=randomUUID()
  let returned=false
  const reviewGuard=()=>{if (returned) throw wait}
  await assert.rejects(runPrivateRole({...ctx,guard:reviewGuard,owner:reviewer,revision:2},async (_,space,role,prompt)=>{
    assert.equal(role,'review')
    assert.ok(prompt.includes(sha))
    assert.match(prompt,/Fixture review instructions/)
    assert.ok(prompt.includes('**Mission and approved plan:** '+issueFile+' '+approved))
    assert.match(space.exec('git diff '+base+' HEAD'),/Example/)
    assert.throws(()=>space.exec('touch README.md'))
    returned=true
    return issue+'\n**Review findings:** [{"id":"missing-usage","severity":"blocking"}]\n**Test evidence:** '+mission.candidates[0].evidence+'\n'+review(approved,sha,'Changes requested - add usage to README.md').replace(commits[4],base)+
      '\n- **Repair focus:** {"criterion":1,"step":1,"reproduction":"inspection","path":"README.md","line":2,"observed":"omits output","expected":"produces output"}'
  }),error=>error===wait && error.resumeFrom===reviewer)
  const verdict=await runPrivateRole({...ctx,owner:randomUUID(),resumeFrom:reviewer,revision:2},
    ()=>assert.fail('repeated review after guard failure'))
  record(mission,...verdict,store)
  assert.equal(mission.stage,'repair')
  const prior=mission.candidates[0]
  const rejected = await failure('failed-retained',async (_,space)=>{
    const next = space.exec('echo Usage > README.md && git commit -qam incomplete && git rev-parse HEAD')
    return JSON.stringify({sha:next,tests:['grep Usage README.md'],
      verificationJustification:'The original check still applies.'})
  },undefined,3)
  assert.deepEqual(rejected.results.map(result=>result.exit),[1])
  assert.equal(existsSync(join(attempt,rejected.candidate+'.json')),false)
  workspace(image,rejected.volume).remove()
  const repair=await runPrivateRole({...ctx,owner:'third',revision:3},async (_,space,role,prompt)=>{
    assert.equal(role,'implement')
    assert.ok(prompt.includes(prior.reviews[0].file))
    assert.match(prompt,/"path":"README\.md","line":2,"observed":"omits output","expected":"produces output"/)
    assert.equal(space.exec('git rev-parse HEAD'),sha)
    const next=space.exec("echo Usage >> README.md && printf '%s\\n' 'grep Usage README.md' >> scripts/replay.sh && printf '%s\\n' 'export default {}' > vitest.config.mjs && git add README.md scripts/replay.sh vitest.config.mjs && git commit -qm usage && git rev-parse HEAD")
    return JSON.stringify({sha:next,tests:['grep Usage README.md'],
      verificationJustification:'The scoped Usage example keeps the original Example check, adds a Usage check to the retained script and records the test runner configuration.'})
  })
  record(mission,...repair,store)
  const current=mission.candidates.at(-1)
  assert.notEqual(current.sha,sha)
  assert.ok(ctx.read(current.evidence).includes(current.sha))
  assert.ok(ctx.read(current.evidence).includes(retainedCheck))
  assert.deepEqual(JSON.parse(readFileSync(join(attempt,current.sha+'.json'))).results.map(result=>result.command),
    [retainedCheck,'grep Usage README.md'])
  assert.deepEqual(current.repairPaths,['README.md','scripts/replay.sh','vitest.config.mjs'])
  const details='## Repair review\n\nReviewed '+current.file+' for '+prior.reviews[0].file
  const passingReview=issue+'\n'+review(approved,current.sha,'Pass - usage verified',details).replace(commits[4],base)
  assert.throws(()=>record(structuredClone(mission),'review',passingReview+'\n**Review findings:** []',store),/Verification changes/)
  const pass=await runPrivateRole({...ctx,owner:'fourth',revision:4},async (_,space,role,prompt)=>{
    assert.equal(role,'review')
    assert.ok(prompt.includes(current.file))
    assert.match(prompt,/keeps the original Example check/)
    assert.match(prompt,/scripts\/replay\.sh/)
    assert.match(prompt,/vitest\.config\.mjs/)
    assert.equal(space.exec('git rev-parse HEAD'),current.sha)
    assert.match(space.exec('git diff '+base+' HEAD'),/Usage/)
    return passingReview+'\n**Review findings:** []\n**Test evidence:** '+current.evidence+'\n**Verification changes:** Approved'
  })
  record(mission,...pass,store)
  assert.equal(mission.stage,'delivery')
  assert.equal(readFileSync(join(root,'README.md'),'utf8'),'Pilot\n')
})

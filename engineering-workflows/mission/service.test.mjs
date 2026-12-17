import assert from 'node:assert/strict'
import test from 'node:test'
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {serviceTools,serviceCall,tick} from './service.mjs'

test('server submissions replay once and bounded failures remain visible after reconnect', t => {
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit,status,approve]=serviceTools
  const request={repository:config.repository,issue:7,requestId:'fixture-start',markdown:'Document the supported installation command.'}
  assert.throws(()=>serviceCall(config,submit,{...request,repository:'other/project'}))
  const first=serviceCall(config,submit,request)
  const replay=serviceCall(config,submit,request)
  assert.equal(first.jobId,replay.jobId)
  assert.equal(replay.replay,true)
  assert.throws(()=>serviceCall(config,approve,{repository:config.repository,issue:7,plan:'unknown',expectedRevision:1}))
  let called=0
  tick(config,()=>{called++;throw new Error('Verification environment unavailable')})
  tick(config,()=>{called++})
  const observed=serviceCall(config,status,{repository:config.repository,issue:7})
  assert.equal(called,1)
  assert.equal(observed.jobId,first.jobId)
  assert.equal(observed.worker.failures,1)
  assert.match(observed.worker.error,/stored diagnostics/)
  const path = join(config.state,'job-'+first.jobId+'.json')
  for (let i=0;i<2;i++) {
    const worker = JSON.parse(readFileSync(path,'utf8'))
    writeFileSync(path,JSON.stringify({...worker,nextAttempt:0}))
    tick(config,()=>{throw new Error('Fixture remains unavailable')})
  }
  const {worker} = serviceCall(config,status,{repository:config.repository,issue:7})
  assert.equal(worker.failures,3)
  const paused = serviceCall(config,status,{})
  assert.equal(paused.activeRole,null)
  assert.equal(paused.blocker,paused.worker.error)
  assert.equal(paused.pendingNotification,paused.worker.error)
  tick(config,()=>assert.fail('exhausted job ran'))
  const retry = serviceTools.find(tool=>tool.name==='retry_mission')
  const grant = {repository:config.repository,issue:7,expectedRevision:1,failureId:worker.failureId}
  assert.throws(()=>serviceCall(config,retry,{...grant,failureId:'stale'}))
  serviceCall(config,retry,grant)
  serviceCall(config,retry,grant)
  tick(config,()=>{called++})
  assert.equal(called,2)
  assert.throws(()=>serviceCall(config,retry,grant))
})

test('registered starts require a valid persistent request identifier in both modes', t => {
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit]=serviceTools
  const tracker={create(){assert.fail('Unexpected issue creation')},find(){assert.fail('Unexpected reconciliation')}}
  for (const mode of [{issue:7},{}]) {
    const request={repository:config.repository,markdown:'Document installation.',...mode}
    assert.throws(()=>serviceCall(config,submit,request,tracker),/advertised arguments/)
    for (const requestId of [undefined,null,0,'','  ','x'.repeat(513)])
      assert.throws(()=>serviceCall(config,submit,{...request,requestId},tracker),/Invalid request/)
  }
  const accepted=serviceCall(config,submit,{repository:config.repository,issue:7,markdown:'Document installation.',requestId:'valid'},tracker)
  assert.equal(accepted.revision,1)
})

test('identified existing-ticket submission preserves its original revision across reconnect', t => {
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit]=serviceTools
  const request={repository:config.repository,issue:7,markdown:'Document installation.',requestId:'start-1',conversationId:'chat-1'}
  const first=serviceCall(config,submit,request)
  const replay=serviceCall(config,submit,{...request,expectedRevision:first.revision})
  assert.equal(replay.jobId,first.jobId)
  assert.equal(replay.replay,true)
  assert.deepEqual(serviceCall(config,serviceTools[1],{}).conversationIds,['chat-1'])
  assert.throws(()=>serviceCall(config,submit,{...request,markdown:'Different task'}),/Conflicting reuse/)
  assert.throws(()=>serviceCall(config,submit,{...request,conversationId:'chat-2'}),/Conflicting reuse/)
})

test('plain-language start reconciles interrupted creation without a second POST', t => {
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit,status]=serviceTools
  const request={repository:config.repository,markdown:'Document installation.',requestId:'plain-1',conversationId:'chat-1'}
  let posts=0, body, visible=false
  const tracker={create(title,value){posts++;body=value;throw new Error('connection lost')},find(marker){assert.ok(body.includes(marker));return visible?[17]:[]}}
  assert.throws(()=>serviceCall(config,submit,request,tracker),/outcome uncertain/)
  assert.throws(()=>serviceCall(config,submit,request,tracker),/outcome uncertain/)
  assert.throws(()=>serviceCall(config,submit,{...request,issue:17},tracker),/Conflicting reuse/)
  assert.throws(()=>serviceCall(config,submit,{...request,markdown:'Different'},tracker),/Conflicting reuse/)
  assert.throws(()=>serviceCall(config,submit,{...request,requestId:'other'},tracker),/owns project admission/)
  assert.throws(()=>serviceCall(config,submit,{...request,requestId:'existing',issue:99},tracker),/owns project admission/)
  visible=true
  const first=serviceCall(config,submit,{...request,expectedRevision:1},tracker)
  const replay=serviceCall(config,submit,{...request,expectedRevision:first.revision},tracker)
  assert.equal(posts,1)
  assert.equal(replay.jobId,first.jobId)
  assert.equal(replay.replay,true)
  const observed=serviceCall(config,status,{})
  assert.equal(observed.issue,17)
  assert.deepEqual(observed.conversationIds,['chat-1'])
})

test('overlapping plain-language starts cannot both create an issue', t => {
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit]=serviceTools
  const request={repository:config.repository,markdown:'Document installation.',requestId:'plain-2'}
  let posts=0
  const tracker={create(){
    posts++
    assert.throws(()=>serviceCall(config,submit,request,tracker),/outcome uncertain/)
    assert.throws(()=>serviceCall(config,submit,{...request,requestId:'distinct'},tracker),/owns project admission/)
    assert.throws(()=>serviceCall(config,submit,{...request,requestId:'existing',issue:99},tracker),/owns project admission/)
    return 18
  },find(){return []}}
  const first=serviceCall(config,submit,request,tracker)
  assert.equal(serviceCall(config,submit,request,tracker).jobId,first.jobId)
  assert.equal(posts,1)
})

test('saved delivery evidence for an earlier head is not current verification', async t => {
  const {openStore,digest}=await import('./store.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit,status]=serviceTools
  serviceCall(config,submit,{repository:config.repository,issue:7,requestId:'fixture-start',markdown:'Document installation.'})
  const store=openStore(config.state,process.cwd(),false)
  const {mission}=store.read(1)
  const artifact=store.saveArtifact('fixture','Saved verification fixture')
  const head='a'.repeat(40)
  Object.assign(mission,{stage:'delivered',ready:{file:artifact,base:head,checkout:dir},brief:artifact,
    plans:[{file:artifact,approved:artifact}],candidates:[{file:artifact,evidence:artifact,sha:head,round:0,
      reviews:[{file:artifact,verdict:'Pass'}]}],delivery:[{file:artifact,head:'b'.repeat(40),ci:'Passed'}]})
  store.save(2,digest('fixture'),mission)
  const observed=serviceCall(config,status,{})
  assert.equal(observed.verification.head,head)
  assert.equal(observed.verification.deliveryCurrent,false)
  assert.equal(observed.verification.regressionCurrent,false)
  assert.equal(observed.ci,null)
  assert.equal(observed.pendingDecision,null)
  mission.delivery[0].head=head
  mission.delivery[0].changed=true
  store.save(3,digest('changed fixture'),mission)
  assert.equal(serviceCall(config,status,{}).verification.deliveryCurrent,false)
  mission.delivery[0].changed=false
  store.save(4,digest('current fixture'),mission)
  const matching=serviceCall(config,status,{})
  assert.equal(matching.ci,'Passed')
  assert.equal(matching.verification.deliveryCurrent,true)
  assert.equal(matching.pendingDecision,null)
})

test('completion status requires a receipt for the current job and candidate', async t => {
  const {openStore,digest}=await import('./store.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit,status]=serviceTools
  serviceCall(config,submit,{repository:config.repository,issue:7,requestId:'fixture-start',markdown:'Document installation.'})
  const store=openStore(config.state,process.cwd(),false)
  const {mission}=store.read(1)
  const artifact=store.saveArtifact('fixture','Saved verification fixture')
  const report=store.saveArtifact('complete','Confirmed merge report')
  const head='a'.repeat(40), mergeCommit='b'.repeat(40)
  const pr='https://github.com/example/project/pull/8'
  Object.assign(mission,{stage:'delivered',ready:{file:artifact,base:head,checkout:dir},brief:artifact,
    plans:[{file:artifact,approved:artifact}],candidates:[{file:artifact,evidence:artifact,sha:head,round:0,
      reviews:[{file:artifact,verdict:'Pass'}]}],delivery:[{file:artifact,head,pr,ci:'Passed'}]})
  store.save(2,digest('fixture'),mission)
  const path=join(store.root,mission.file+'-complete-'+artifact+'.json')
  const receipt={role:'complete',startedRevision:mission.startedRevision,head,mergeCommit,file:report,mergeAuthority:'Human'}
  const observe=()=>serviceCall(config,status,{})
  assert.equal(observe().completion,null)
  for (const invalid of [{startedRevision:99},{head:mergeCommit},{mergeCommit:null},{role:'pr'}]) {
    writeFileSync(path,JSON.stringify({...receipt,...invalid}))
    assert.equal(observe().completion,null)
  }
  writeFileSync(path,JSON.stringify(receipt))
  const observed=observe()
  assert.deepEqual(observed.completion,{pr,head,mergeCommit,authority:'Human',file:report,markdown:'Confirmed merge report'})
  assert.equal(observed.pendingDecision,null)
  assert.equal(observed.blocker,null)
  assert.deepEqual(observe().completion,observed.completion)
})

test('registered tracker refuses creation and reconciliation on a changed repository identity', async t => {
  const {registeredTracker}=await import('./start-issue.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-tracker-'))
  const previous=process.env.PATH
  t.after(()=>{process.env.PATH=previous;rmSync(dir,{recursive:true,force:true})})
  process.env.PATH=dir
  writeFileSync(join(dir,'docker'),`#!/bin/sh
case "$5" in
  repos/example/project) printf '%s\\n' '{"id":102,"full_name":"example/project"}' ;;
  *) exit 99 ;;
esac
`,{mode:0o700})
  const tracker=registeredTracker({repository:'example/project',projectId:101,writer:'writer'})
  assert.throws(()=>tracker.create('Task','Body'),/identity changed/)
  assert.throws(()=>tracker.find('marker'),/identity changed/)
})

for (const mode of ['manual','configured','writer']) test(`exact human plan approval with ${mode} authority`, async t => {
  const automatic=mode !== 'manual'
  const {saveApprovalSettings}=await import('./approval-settings.mjs')
  const {openStore,digest}=await import('./store.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit,status,approve]=serviceTools
  const request={repository:config.repository,issue:7,markdown:'Document installation.',requestId:'initial',conversationId:'chat-1'}
  const store=openStore(config.state,process.cwd(),true)
  saveApprovalSettings(store,config.repository,{plan:automatic,merge:false},config.projectId)
  const oldPath=process.env.PATH
  config.writer='writer'
  writeFileSync(join(dir,'gh'), '#!/bin/sh\nexit 99\n', {mode:0o700})
  writeFileSync(join(dir,'docker'), `#!/bin/sh
[ "$1 $2 $3 $4 $5" = "exec writer gh api repos/example/project" ] || exit 99
printf '%s\\n' '{"id":101,"full_name":"example/project"}'
`, {mode:0o700})
  process.env.PATH=dir+':'+oldPath
  t.after(()=>{process.env.PATH=oldPath})
  const first=serviceCall(config,submit,request)
  const {mission}=store.read(first.revision)
  const head='a'.repeat(40)
  const artifact=store.saveArtifact('fixture','**Starting commit:** '+head)
  const plan=store.saveArtifact('plan','# Implementation plan\n\n**Decision:** Pending\n')
  Object.assign(mission,{stage:'approval',ready:{file:artifact,base:head,checkout:dir},brief:artifact,plans:[{file:plan}]})
  store.save(2,digest('pending plan fixture'),mission)
  const observed=serviceCall({...config},status,{})
  assert.equal(observed.jobId,first.jobId)
  assert.deepEqual(observed.conversationIds,['chat-1'])
  assert.equal(observed.activeRole,null)
  assert.deepEqual(observed.pendingDecision,{kind:'plan',revision:2,plan,markdown:observed.pendingPlan,reason:observed.pendingDecision.reason})
  assert.match(observed.pendingDecision.reason,automatic ? /plan scope/ : /no grant/)
  assert.match(observed.pendingNotification,automatic ? /plan scope/ : /no grant/)
  tick({...config},()=>assert.fail('worker ran before approval'))
  if (mode === 'manual') {
    // Exercise a prepared admission whose registered checkout is currently unavailable.
    const registered = {...config,projectRoot:mkdtempSync(join(dir,'projects-'))}
    const admission = join(store.root,'admission-0-99.json')
    writeFileSync(admission,JSON.stringify({previous:0,request:{...request,projectId:101,requiresPreparation:true}}))
    const path = join(store.root,'job-'+first.jobId+'.json')
    const idle = JSON.stringify({revision:2,failures:0})
    writeFileSync(path,idle)
    for (let i=0;i<2;i++) tick(registered,()=>assert.fail('idle approval dispatched'))
    assert.equal(readFileSync(path,'utf8'),idle)
    writeFileSync(path,JSON.stringify({revision:2,preparationBlocker:'previous diagnostic'}))
    tick(registered,()=>assert.fail('blocked approval dispatched'))
    assert.match(JSON.parse(readFileSync(path,'utf8')).preparationBlocker,/Register the verified checkout/)
    assert.throws(()=>serviceCall(registered,approve,{repository:config.repository,issue:7,plan,expectedRevision:2}),/Register the verified checkout/)
    rmSync(admission)
  }
  if (mode === 'writer') {
    const readyPlan=store.saveArtifact('plan','# Implementation plan\n\n**Decision:** Pending\n**Plan readiness:** Scoped and unambiguous\n')
    mission.plans=[{file:readyPlan}]
    store.save(3,digest('ready plan fixture'),mission)
    const docker=join(dir,'docker')
    const valid=readFileSync(docker,'utf8')
    for (const [script,diagnostic] of [['#!/bin/sh\nexit 1\n',/check registered writer access/],
      [valid.replace('101','102'),/identity changed/]]) {
      writeFileSync(docker,script)
      const blocked=serviceCall(config,status,{})
      assert.equal(blocked.activeRole,null)
      assert.equal(blocked.pendingDecision,null)
      assert.match(blocked.blocker,diagnostic)
      tick(config,()=>assert.fail('worker ran without repository identity'))
    }
    writeFileSync(docker,valid)
    assert.equal(serviceCall(config,status,{}).activeRole,'approval')
    assert.equal(serviceCall(config,status,{}).pendingDecision,null)
    const {changeMission}=await import('./controller.mjs')
    tick(config,()=>{
      // Model the writer process, where gh is available locally.
      writeFileSync(join(dir,'gh'),valid.replace(/^\[.*\] \|\| exit 99$/m,''))
      try { changeMission(store,'advance-plan',[readyPlan],3,true) }
      finally { writeFileSync(join(dir,'gh'),'#!/bin/sh\nexit 99\n') }
    })
    const advanced=serviceCall(config,status,{})
    assert.equal(advanced.stage,'implementation')
    assert.match(store.read(4).mission.plans.at(-1).authority,/Advance project grant/)
    return
  }
  const decision={repository:config.repository,issue:7,plan,expectedRevision:2}
  assert.throws(()=>serviceCall(config,approve,{...decision,expectedRevision:1}),/State advanced/)
  assert.throws(()=>serviceCall(config,approve,{...decision,plan:'plan-'+'b'.repeat(64)+'.md'}),/current pending plan/)
  serviceCall(config,approve,decision)
  const approved=serviceCall({...config},status,{})
  assert.equal(approved.jobId,first.jobId)
  assert.equal(approved.stage,'implementation')
  assert.equal(approved.pendingDecision,null)
  let calls=0
  tick({...config},()=>{calls++})
  assert.equal(calls,1)
  assert.equal(serviceCall(config,submit,request).jobId,first.jobId)
})

for (const stage of ['implementation','repair']) test(stage+' checks preparation only when retry is eligible', async t => {
  const {openStore,digest} = await import('./store.mjs')
  const dir = mkdtempSync(join(tmpdir(),'ew-retry-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const config = {state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const request = {repository:config.repository,issue:7,markdown:'Document installation.',requestId:'paused'}
  const first = serviceCall(config,serviceTools[0],request)
  const store = openStore(config.state,process.cwd(),true)
  const {mission} = store.read(first.revision)
  mission.stage = stage
  const base = 'a'.repeat(40)
  const file = store.saveArtifact('fixture','**Starting commit:** '+base)
  mission.ready = {file,base,checkout:dir}
  mission.brief = file
  mission.plans = [{file,approved:file}]
  if (stage === 'repair') mission.candidates = [{file,evidence:file,sha:base,round:0,reviews:[{file}]}]
  store.save(2,digest('paused '+stage),mission)
  config.projectRoot = mkdtempSync(join(dir,'projects-'))
  writeFileSync(join(store.root,'admission-0-99.json'),JSON.stringify({
    previous:0,request:{...request,projectId:101,requiresPreparation:true}
  }))
  const path = join(store.root,'job-'+first.jobId+'.json')
  const poll = () => tick(config,()=>assert.fail('dispatched without a registered checkout'))
  for (const pause of [{nextAttempt:Date.now()+60000},{roleBlocked:true},{failures:3}]) {
    const checkpoint = JSON.stringify({revision:2,failureId:'paused',...pause})
    writeFileSync(path,checkpoint)
    poll()
    poll()
    assert.equal(readFileSync(path,'utf8'),checkpoint)
  }
  const retry = serviceTools.find(tool => tool.name === 'retry_mission')
  serviceCall(config,retry,{repository:config.repository,issue:7,expectedRevision:2,failureId:'paused'})
  poll()
  assert.match(JSON.parse(readFileSync(path,'utf8')).preparationBlocker,/Register the verified checkout/)
})

test('a deliberately new start can reuse the same task after confirmed completion', async t => {
  const {openStore,digest}=await import('./store.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit,status]=serviceTools
  const request={repository:config.repository,markdown:'Document installation.',requestId:'first'}
  let posts=0
  const tracker={create(){return 20+(++posts)},find(){assert.fail('Unexpected reconciliation')}}
  const first=serviceCall(config,submit,request,tracker)
  const store=openStore(config.state,process.cwd(),false)
  const {mission}=store.read(first.revision)
  const artifact=store.saveArtifact('fixture','Saved verification fixture')
  const head='a'.repeat(40)
  Object.assign(mission,{stage:'delivered',ready:{file:artifact,base:head,checkout:dir},brief:artifact,
    plans:[{file:artifact,approved:artifact}],candidates:[{file:artifact,evidence:artifact,sha:head,round:0,
      reviews:[{file:artifact,verdict:'Pass'}]}],delivery:[{file:artifact,head,pr:'https://github.com/example/project/pull/8',ci:'Passed'}]})
  store.save(2,digest('delivered fixture'),mission)
  const next={...request,requestId:'second',expectedRevision:2}
  assert.throws(()=>serviceCall(config,submit,next,tracker),/finish the active mission/)
  assert.throws(()=>serviceCall(config,submit,{...next,issue:99,requestId:'existing'},tracker),/already active/)
  assert.equal(posts,1)
  assert.equal(serviceCall(config,status,{}).jobId,first.jobId)
  assert.equal(serviceCall(config,submit,request,tracker).jobId,first.jobId)
  assert.equal(serviceCall(config,status,{}).activeRole,null)
  const report=store.saveArtifact('complete','Confirmed merge report')
  writeFileSync(join(store.root,mission.file+'-complete-'+artifact+'.json'),JSON.stringify({
    role:'complete',startedRevision:mission.startedRevision,head,mergeCommit:'b'.repeat(40),file:report}))
  const second=serviceCall(config,submit,next,tracker)
  assert.notEqual(second.jobId,first.jobId)
  assert.equal(serviceCall(config,status,{}).issue,22)
  assert.equal(serviceCall(config,submit,next,tracker).jobId,second.jobId)
  assert.equal(serviceCall(config,submit,request,tracker).jobId,first.jobId)
  assert.equal(posts,2)
})

test('stale existing-issue request recovers after confirmed completion', async t => {
  const {openStore,digest}=await import('./store.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit,status]=serviceTools
  const request={repository:config.repository,markdown:'Document installation.',requestId:'first'}
  let posts=0
  const tracker={create(){return 20+(++posts)},find(){assert.fail('Unexpected reconciliation')}}
  const first=serviceCall(config,submit,request,tracker)
  const store=openStore(config.state,process.cwd(),false)
  const {mission}=store.read(first.revision)
  const artifact=store.saveArtifact('fixture','Saved verification fixture')
  const head='a'.repeat(40)
  Object.assign(mission,{stage:'delivered',ready:{file:artifact,base:head,checkout:dir},brief:artifact,
    plans:[{file:artifact,approved:artifact}],candidates:[{file:artifact,evidence:artifact,sha:head,round:0,
      reviews:[{file:artifact,verdict:'Pass'}]}],delivery:[{file:artifact,head,pr:'https://github.com/example/project/pull/8',ci:'Passed'}]})
  store.save(2,digest('delivered fixture'),mission)
  const next={...request,requestId:'second',expectedRevision:2}
  assert.throws(()=>serviceCall(config,submit,next,tracker),/finish the active mission/)
  assert.throws(()=>serviceCall(config,submit,{...next,issue:99,requestId:'existing'},tracker),/already active/)
  assert.equal(posts,1)
  assert.equal(serviceCall(config,status,{}).jobId,first.jobId)
  assert.equal(serviceCall(config,submit,request,tracker).jobId,first.jobId)
  assert.equal(serviceCall(config,status,{}).activeRole,null)
  const report=store.saveArtifact('complete','Confirmed merge report')
  writeFileSync(join(store.root,mission.file+'-complete-'+artifact+'.json'),JSON.stringify({
    role:'complete',startedRevision:mission.startedRevision,head,mergeCommit:'b'.repeat(40),file:report}))
  const stale={...next,issue:99,requestId:'stale-existing',conversationId:'chat-retry',expectedRevision:0}
  assert.throws(()=>serviceCall(config,submit,stale,tracker),/State advanced/)
  const second=serviceCall(config,submit,{...stale,expectedRevision:2},tracker)
  assert.notEqual(second.jobId,first.jobId)
  assert.equal(serviceCall(config,status,{}).issue,99)
  assert.deepEqual(serviceCall(config,status,{}).conversationIds,['chat-retry'])
  assert.equal(serviceCall(config,submit,stale,tracker).jobId,second.jobId)
  assert.equal(serviceCall(config,submit,request,tracker).jobId,first.jobId)
  assert.equal(posts,1)
})

test('invalid start revisions do not reserve request identifiers or create issues', t => {
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit]=serviceTools
  const request={repository:config.repository,markdown:'Invalid submission',requestId:'start'}
  let posts=0
  const tracker={create(){posts++;return 23},find(){assert.fail('Unexpected reconciliation')}}
  for (const expectedRevision of [null,-1,0.5,'0',Number.MAX_SAFE_INTEGER]) {
    assert.throws(()=>serviceCall(config,submit,{...request,expectedRevision},tracker),/Invalid expected revision/)
  }
  assert.equal(posts,0)
  const result=serviceCall(config,submit,{...request,markdown:'Document installation.',expectedRevision:0},tracker)
  assert.equal(result.revision,1)
  assert.equal(posts,1)
})

test('controller resumes a delivered mission for observation even after merge grant revocation', async t => {
  const {openStore,digest}=await import('./store.mjs')
  const {saveApprovalSettings}=await import('./approval-settings.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const store=openStore(config.state,process.cwd(),true)
  saveApprovalSettings(store,config.repository,{plan:false,merge:true},config.projectId)
  serviceCall(config,serviceTools[0],{repository:config.repository,issue:7,requestId:'fixture-start',markdown:'Document installation.'})
  const {mission}=store.read(1)
  const {saveDeliverySettings}=await import('../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs')
  const policy={remote:'origin',host:'github.com',repository:config.repository,account:'owner',connection:'cli',base:'main',ci:{mode:'blocking',checks:['Verify']},review:'blocking'}
  const artifact=store.saveArtifact('fixture','Saved verification fixture')
  const head='a'.repeat(40)
  Object.assign(mission,{stage:'delivered',ready:{file:artifact,base:'main',checkout:dir},brief:artifact,
    plans:[{file:artifact,approved:artifact}],candidates:[{file:artifact,evidence:artifact,sha:head,round:0,
      reviews:[{file:artifact,verdict:'Pass'}]}],delivery:[{file:artifact,head,pr:'https://github.com/example/project/pull/8',ci:'Passed'}]})
  store.save(2,digest('delivered fixture'),mission)
  const {execFileSync}=await import('node:child_process')
  execFileSync('git',['init','-q',dir])
  saveDeliverySettings(dir,policy)
  let calls=0
  tick(config,(_command,args)=>{assert.equal(args[1],'run');calls++})
  assert.equal(calls,1)
  saveApprovalSettings(store,config.repository,{plan:false,merge:false},config.projectId)
  store.save(3,digest('later revision'),mission)
  tick(config,(_command,args)=>assert.equal(args[1],'run'))
})

test('manual merge decision is bound to the saved verification revision', async t => {
  const {openStore,digest}=await import('./store.mjs')
  const {saveRecipe}=await import('../.agents/skills/workflow-initiate/scripts/regression-settings.mjs')
  const {execFileSync}=await import('node:child_process')
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  execFileSync('git',['init','-q',dir])
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit,status]=serviceTools
  const approve=serviceTools.find(tool=>tool.name==='approve_merge')
  serviceCall(config,submit,{repository:config.repository,issue:7,requestId:'fixture-start',markdown:'Document installation.'})
  const store=openStore(config.state,process.cwd(),false)
  const {mission}=store.read(1)
  const {saveDeliverySettings}=await import('../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs')
  const policy={remote:'origin',host:'github.com',repository:config.repository,account:'owner',connection:'cli',base:'main',ci:{mode:'blocking',checks:['Verify']},review:'blocking'}
  const artifact=store.saveArtifact('fixture','Saved verification fixture')
  const head='a'.repeat(40), pr='https://github.com/example/project/pull/8'
  const {revision}=saveRecipe(dir,{runtime:'Node 22',dependencies:'none',build:'none',environment:'fixture',
    readiness:'none',fixtures:'isolated',cleanup:'remove fixture',ci:'none',requirements:[{id:'smoke',command:'node smoke.mjs',expected:'ready'}]})
  Object.assign(mission,{stage:'delivered',ready:{file:artifact,base:'main',checkout:dir},brief:artifact,
    plans:[{file:artifact,approved:artifact}],candidates:[{file:artifact,evidence:artifact,sha:head,round:0,
      reviews:[{file:artifact,verdict:'Pass'}],regression:[{file:artifact,validated:true,corroborated:true,executionVersion:3,outcome:'Pass',recipe:revision,head,pr}]}],
    delivery:[{file:artifact,head,pr,ci:'Passed',advisory:'Resolved',verificationEvidence:'a'.repeat(64)}]})
  store.save(2,digest('delivered fixture'),mission)
  const missing=serviceCall(config,status,{})
  const blocked=()=>{
    const observed=serviceCall(config,status,{})
    assert.equal(observed.jobId,missing.jobId)
    assert.equal(observed.revision,2)
    assert.equal(observed.verification.head,head)
    assert.match(observed.blocker,/Initiate/)
    assert.equal(observed.pendingNotification,observed.blocker)
    assert.equal(observed.activeRole,null)
    assert.equal(observed.pendingDecision,null)
    tick(config,()=>assert.fail('Unavailable policy dispatched'))
    assert.throws(()=>serviceCall(config,approve,{repository:config.repository,issue:7,expectedRevision:2,head,evidenceId:'old'}),/Initiate/)
  }
  blocked()
  const settingsFile=join(dir,'.git','ai-workflow-delivery.json')
  writeFileSync(settingsFile,'not json')
  blocked()
  writeFileSync(settingsFile,JSON.stringify({version:99,settings:policy}))
  blocked()
  assert.throws(()=>saveDeliverySettings(dir,policy),/Cannot read delivery settings/)
  saveDeliverySettings(dir,{...policy,completion:{mode:'merge-only'}})
  for (const incompatible of [{connection:'manual'}, {connection:'mcp',connectionRef:'host'},
    {connection:'skill',connectionRef:'delivery'}, {repository:'other/project'}, {base:'other'}]) {
    saveDeliverySettings(dir,{...policy,...incompatible})
    blocked()
  }
  saveDeliverySettings(dir,{...policy,review:'advisory'})
  tick(config,(_command,argv)=>assert.equal(argv[1],'run'))
  // Refresh the worker checkpoint interval before the next simulated tick.
  rmSync(join(store.root,'job-'+serviceCall(config,status,{}).jobId+'.json'))
  const decision=serviceCall(config,status,{}).pendingDecision
  const args={repository:config.repository,issue:7,expectedRevision:2,head,evidenceId:decision.evidenceId}
  assert.throws(()=>serviceCall(config,approve,{...args,head:'b'.repeat(40)}),/Refresh/)
  assert.throws(()=>serviceCall(config,approve,{...args,evidenceId:'stale'}),/Refresh/)
  serviceCall(config,approve,args)
  serviceCall(config,approve,args)
  const {manualMergeAllowed}=await import('./merge-decision.mjs')
  const prefix=`merge-decision-${mission.startedRevision}-2`
  const original=join(store.root,`${prefix}-${decision.evidenceId}.json`)
  const legacy=join(store.root,`${prefix}.json`)
  assert.equal(readFileSync(original,'utf8'),decision.evidenceId)
  assert.ok(manualMergeAllowed(store,mission,2,true))
  // Simulate a decision saved before evidence-specific filenames were introduced.
  writeFileSync(legacy,decision.evidenceId)
  rmSync(original)
  assert.ok(manualMergeAllowed(store,mission,2,true))
  serviceCall(config,approve,args)
  rmSync(settingsFile)
  blocked()
  assert.equal(manualMergeAllowed(store,mission,2,true),false)
  saveDeliverySettings(dir,policy)
  const refreshed=serviceCall(config,status,{}).pendingDecision
  assert.equal(refreshed.revision,2)
  assert.equal(refreshed.head,head)
  assert.notEqual(refreshed.evidenceId,decision.evidenceId)
  assert.equal(manualMergeAllowed(store,mission,2,true),false)
  assert.throws(()=>serviceCall(config,approve,args),/Refresh/)
  const renewed={...args,evidenceId:refreshed.evidenceId}
  serviceCall(config,approve,renewed)
  serviceCall(config,approve,renewed)
  assert.ok(manualMergeAllowed(store,mission,2,true))
  assert.equal(readFileSync(legacy,'utf8'),decision.evidenceId)
  assert.equal(readFileSync(original,'utf8'),decision.evidenceId)
  assert.equal(readFileSync(join(store.root,`${prefix}-${refreshed.evidenceId}.json`),'utf8'),refreshed.evidenceId)
  let calls=0
  tick(config,(_command,argv)=>{
    assert.equal(argv[1],'run');calls++
    throw Error('Live required checks, review or branch protections are not ready for merge.')
  })
  assert.equal(calls,1)
  // A merge-boundary rejection must resume through delivery observation, not
  // retry Complete directly. Simulate expiry of the existing worker backoff.
  const checkpoint=join(store.root,'job-'+serviceCall(config,status,{}).jobId+'.json')
  const failed=JSON.parse(readFileSync(checkpoint,'utf8'))
  assert.equal(failed.failures,1)
  writeFileSync(checkpoint,JSON.stringify({...failed,nextAttempt:0}))
  tick(config,(_command,argv)=>{
    assert.equal(argv[1],'run')
    store.save(3,digest('new evidence'),mission)
  })
  assert.equal(JSON.parse(readFileSync(checkpoint,'utf8')).failures,0)
  assert.throws(()=>serviceCall(config,approve,args),/Refresh/)
  // A completion receipt left by a successful merge survives controller restart,
  // even when the last worker checkpoint recorded an exhausted failure.
  const mergeCommit='c'.repeat(40)
  const report=store.saveArtifact('complete',`Confirmed merge ${mergeCommit}`)
  const pointer=join(store.root,mission.file+'-complete-'+artifact+'.json')
  writeFileSync(pointer,JSON.stringify({role:'complete',startedRevision:mission.startedRevision,
    head:'b'.repeat(40),mergeCommit,file:report}))
  assert.equal(serviceCall(config,status,{}).completion,null)
  writeFileSync(pointer,JSON.stringify({role:'complete',startedRevision:mission.startedRevision,
    head,mergeCommit,file:report}))
  writeFileSync(join(store.root,'job-'+serviceCall(config,status,{}).jobId+'.json'),
    JSON.stringify({revision:3,failures:3,error:'Previous worker failure'}))
  writeFileSync(settingsFile,'invalid after completion')
  const completed=serviceCall({...config},status,{})
  assert.equal(completed.completion.mergeCommit,mergeCommit)
  assert.equal(completed.completion.head,head)
  assert.equal(completed.pendingDecision,null)
  assert.equal(completed.blocker,null)
  assert.equal(completed.activeRole,null)
  assert.match(completed.pendingNotification,/Confirmed merge/)
  tick(config,()=>assert.fail('completed mission dispatched again'))
})

test('submission resumes after the issue receipt but before the mission revision is saved', async t => {
  const {openStore,digest,publish}=await import('./store.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const request={repository:config.repository,markdown:'Document installation.',requestId:'interrupted',conversationId:'chat-1'}
  const store=openStore(config.state,process.cwd(),true)
  const id=digest(JSON.stringify([101,request.requestId]))
  publish(store.root,'request-'+id+'.json',JSON.stringify(digest(JSON.stringify([null,request.markdown,'chat-1']))))
  publish(store.root,'create-'+id+'.json',JSON.stringify({fingerprint:digest(JSON.stringify([request.markdown,'chat-1'])),previous:0}))
  publish(store.root,'create-'+id+'.json.issue','17')
  const tracker={create(){assert.fail('Issue already created')},find(){assert.fail('Issue receipt already saved')}}
  const result=serviceCall(config,serviceTools[0],request,tracker)
  assert.equal(result.revision,1)
  assert.equal(serviceCall(config,serviceTools[0],request,tracker).jobId,result.jobId)
  assert.deepEqual(serviceCall(config,serviceTools[1],{}).conversationIds,['chat-1'])
})

test('blocking advisory decisions pause scheduling and use the trusted writer with exact evidence', async t => {
  const {openStore,digest}=await import('./store.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit,status]=serviceTools
  serviceCall(config,submit,{repository:config.repository,issue:7,requestId:'fixture-start',markdown:'Document installation.'})
  const store=openStore(config.state,process.cwd(),false)
  const {mission}=store.read(1)
  const artifact=store.saveArtifact('fixture','Saved verification fixture')
  const head='a'.repeat(40), pr='https://github.com/example/project/pull/8', fingerprint='b'.repeat(64)
  Object.assign(mission,{stage:'delivery',ready:{file:artifact,base:'main',checkout:dir},brief:artifact,
    plans:[{file:artifact,approved:artifact}],candidates:[{file:artifact,evidence:artifact,sha:head,round:0,reviews:[{file:artifact,verdict:'Pass'}]}],
    delivery:[{file:artifact,head,pr,ci:'Passed',advisory:'Pending',advisoryEvidence:fingerprint,advisoryDecision:false}]})
  store.save(2,digest('incomplete'),mission)
  const {execFileSync}=await import('node:child_process')
  const {saveDeliverySettings}=await import('../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs')
  execFileSync('git',['init','-q',dir])
  const missing=serviceCall(config,status,{})
  assert.match(missing.blocker,/Initiate/)
  assert.equal(missing.pendingNotification,missing.blocker)
  assert.equal(missing.activeRole,null)
  tick(config,()=>assert.fail('Missing policy must not dispatch delivery'))
  const policy={remote:'origin',host:'github.com',repository:config.repository,
    account:'owner',connection:'cli',base:'main',ci:{mode:'blocking',checks:['Verify']},review:'blocking'}
  const {deliver}=await import('../builder/mission-role.mjs')
  for (const mismatch of [{connection:'manual'}, {repository:'other/project'}, {base:'other'}]) {
    saveDeliverySettings(dir,{...policy,...mismatch})
    const blocked=serviceCall(config,status,{})
    assert.match(blocked.blocker,/Initiate/)
    assert.equal(blocked.pendingNotification,blocked.blocker)
    assert.equal(blocked.jobId,missing.jobId)
    assert.equal(blocked.revision,2)
    assert.equal(blocked.activeRole,null)
    for (let i=0;i<2;i++) tick(config,()=>assert.fail('Incompatible policy dispatched'))
    assert.match(deliver(dir,{repository:config.repository,number:7},{revision:2},
      ()=>assert.fail('Incompatible policy reached publisher')), /Manual delivery required/)
    assert.equal(store.revisions()[0],2)
  }
  saveDeliverySettings(dir,policy)
  const configured=serviceCall(config,status,{})
  assert.equal(configured.jobId,missing.jobId)
  assert.equal(configured.revision,missing.revision)
  assert.equal(configured.blocker,null)
  assert.equal(serviceCall(config,status,{}).activeRole,'delivery')
  mission.delivery[0].advisoryDecision=true
  store.save(3,digest('ready'),mission)
  assert.equal(serviceCall(config,status,{}).pendingDecision.kind,'resolve_advisory')
  tick(config,()=>assert.fail('legacy decision awaiting owner'))
  mission.delivery[0].outcome='wait'
  mission.delivery[0].resolutionBlocker='Restore permission for verified thread.'
  store.save(4,digest('waiting'),mission)
  const waiting=serviceCall(config,status,{})
  assert.equal(waiting.blocker,mission.delivery[0].resolutionBlocker)
  assert.equal(waiting.pendingNotification,waiting.blocker)
  assert.equal(waiting.nextAction,waiting.blocker)
  assert.equal(serviceCall(config,status,{}).pendingDecision,null)
  assert.equal(serviceCall(config,status,{}).activeRole,'delivery')
  let dispatched = false
  tick(config,()=>{ dispatched = true })
  assert.equal(dispatched,true)
  delete mission.delivery[0].resolutionBlocker
  delete mission.delivery[0].advisoryDecision
  mission.delivery[0].outcome='decision'
  store.save(5,digest('decision'),mission)
  const observed=serviceCall(config,status,{})
  assert.equal(observed.pendingDecision.kind,'resolve_advisory')
  assert.equal(observed.activeRole,null)
  assert.match(observed.blocker,/blocking advisory/)
  tick(config,()=>assert.fail('decision awaiting owner'))
  const tool=serviceTools.find(t=>t.name==='resolve_advisory')
  const args={repository:config.repository,issue:7,expectedRevision:5,head,pr,fingerprint,resolution:'Inspected current findings.'}
  const reject=()=>assert.fail('stale decision invoked writer')
  for (const change of [{expectedRevision:2},{head:'c'.repeat(40)},{fingerprint:'c'.repeat(64)}])
    assert.throws(()=>serviceCall(config,tool,{...args,...change},undefined,reject))
  serviceCall(config,tool,{...args,refresh:true},undefined,(_node,argv)=>{
    assert.equal(argv[1],'refresh-delivery')
    assert.equal(argv.length,5)
    assert.equal(argv.at(-1),'5')
  })
  serviceCall(config,tool,args,undefined,(_node,argv)=>{
    assert.equal(argv[1],'delivery')
    assert.equal(argv.at(-1),'5')
    assert.match(readFileSync(argv.at(-2),'utf8'),new RegExp(fingerprint))
    mission.delivery[0].advisory='Resolved'
    mission.delivery[0].outcome='ready'
    store.save(6,digest('resolved'),mission)
  })
  const recovered=serviceCall(config,status,{})
  assert.equal(recovered.pendingDecision,null)
  assert.equal(recovered.blocker,null)
  assert.equal(recovered.pendingNotification,null)
})

test('definite tracker rejection releases admission for a new registered request', async t => {
  const {IssueCreationRejected}=await import('./start-issue.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit]=serviceTools
  const request={repository:config.repository,markdown:'Document installation.',requestId:'rejected'}
  let posts=0
  const tracker={create(){posts++;if(posts===1) throw new IssueCreationRejected('Rejected');return 17},find(){assert.fail('No ambiguous creation')}}
  assert.throws(()=>serviceCall(config,submit,{...request,markdown:'bad\0text'},tracker),/Invalid task text/)
  assert.throws(()=>serviceCall(config,submit,request,tracker),/was rejected/)
  assert.throws(()=>serviceCall(config,submit,request,tracker),/was rejected/)
  const next={...request,requestId:'corrected'}
  const first=serviceCall(config,submit,next,tracker)
  assert.equal(serviceCall(config,submit,next,tracker).jobId,first.jobId)
  assert.equal(posts,2)
})

test('registered tracker streams multilingual payloads and releases admission on pre-execution failure', t => {
  const dir=mkdtempSync(join(tmpdir(),'ew-tracker-'))
  const previous=process.env.PATH
  t.after(()=>{process.env.PATH=previous;rmSync(dir,{recursive:true,force:true})})
  process.env.PATH=dir
  const docker=join(dir,'docker'), payload=join(dir,'payload.json')
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101,writer:'writer'}
  const [submit]=serviceTools
  const request={repository:config.repository,markdown:'界'.repeat(50000),requestId:'first'}
  const install = mode => writeFileSync(docker,`#!${process.execPath}
const fs=require('node:fs');
const args=process.argv.slice(2);
if(args[0]==='exec' && args[1]==='writer' && args[4]==='repos/example/project') {
  if (${mode==='missing'}) fs.unlinkSync(${JSON.stringify(docker)});
  console.log(JSON.stringify({id:101,full_name:'example/project'}));
} else if(args.join(' ') === 'exec -i writer gh api repos/example/project/issues --hostname github.com --method POST --input -') {
  fs.writeFileSync(${JSON.stringify(payload)},fs.readFileSync(0));
  if (${mode==='ambiguous'}) process.exit(1);
  console.log('{"number":17}');
} else process.exit(99);
`,{mode:0o700})
  install('missing')
  assert.throws(()=>serviceCall(config,submit,request),/was rejected/)
  assert.throws(()=>serviceCall(config,submit,request),/was rejected/)
  install('success')
  const next={...request,requestId:'corrected'}
  const accepted=serviceCall(config,submit,next)
  assert.equal(serviceCall(config,submit,next).jobId,accepted.jobId)
  const sent=JSON.parse(readFileSync(payload,'utf8'))
  assert.equal(sent.title,'界'.repeat(120))
  assert.ok(sent.body.startsWith(request.markdown+'\n\n<!-- ew-start:'))
  const other={...config,state:join(dir,'other-state')}
  install('ambiguous')
  assert.throws(()=>serviceCall(other,submit,request),/outcome uncertain/)
  assert.throws(()=>serviceCall(other,submit,next),/owns project admission/)
})

test('registered writer connection failure exhausts retries and recovers on the same job', async t => {
  const {openStore,digest}=await import('./store.mjs')
  const {execFileSync}=await import('node:child_process')
  const {saveDeliverySettings}=await import('../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs')
  const {deliver}=await import('../builder/mission-role.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-project-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit,status]=serviceTools
  const first=serviceCall(config,submit,{repository:config.repository,issue:7,requestId:'connection',markdown:'Document installation.'})
  const store=openStore(config.state,process.cwd(),false)
  const {mission}=store.read(1)
  const artifact=store.saveArtifact('fixture','Verification fixture')
  const head='a'.repeat(40)
  Object.assign(mission,{stage:'delivery',ready:{file:artifact,base:'main',checkout:dir},brief:artifact,
    plans:[{file:artifact,approved:artifact}],candidates:[{file:artifact,evidence:artifact,sha:head,round:0,reviews:[{file:artifact,verdict:'Pass'}]}]})
  store.save(2,digest('delivery'),mission)
  execFileSync('git',['init','-q',dir])
  saveDeliverySettings(dir,{remote:'origin',host:'github.com',repository:config.repository,account:'owner',connection:'cli',base:'main',ci:{mode:'blocking',checks:['Verify']},review:'blocking'})
  const guidance=deliver(dir,{repository:config.repository,number:7},{revision:2},()=>assert.fail('Unconfirmed writer published'))
  assert.match(guidance,/^Manual delivery required/)
  const module=new URL('../builder/drive.mjs',import.meta.url).href
  const run=(registered,output)=>execFileSync(process.execPath,['--input-type=module','-e',`
    import {drive} from ${JSON.stringify(module)};
    console.log(await drive({registered:${registered},docker:()=> 'image',stage:(_w,op)=>{
      if(op==='packet') return JSON.stringify({kind:'delivery',refresh:true,revision:2});
      if(op==='deliver') return JSON.stringify({status:${JSON.stringify(output)},revision:2,stage:'repair-paused'});
      if(op==='failure') return 'Failure recorded';
      throw Error(op);
    }}));`],{encoding:'utf8',stdio:['ignore','pipe','pipe']})
  assert.equal(run(false,guidance).trim(),guidance)
  const path=join(config.state,'job-'+first.jobId+'.json')
  for(let i=0;i<3;i++) {
    tick(config,()=>run(true,guidance))
    const observed=serviceCall(config,status,{})
    assert.equal(observed.worker.failures,i+1)
    assert.match(JSON.parse(readFileSync(path,'utf8')).error,/trusted writer connection.*Initiate/)
    assert.doesNotMatch(observed.worker.error,/Destination:/)
    writeFileSync(path,JSON.stringify({...observed.worker,nextAttempt:0}))
  }
  const paused=serviceCall(config,status,{})
  assert.equal(paused.jobId,first.jobId)
  assert.equal(paused.revision,2)
  assert.equal(paused.activeRole,null)
  assert.equal(paused.blocker,paused.pendingNotification)
  tick(config,()=>assert.fail('Exhausted delivery dispatched'))
  const retry=serviceTools.find(tool=>tool.name==='retry_mission')
  serviceCall(config,retry,{repository:config.repository,issue:7,expectedRevision:2,failureId:paused.worker.failureId})
  const {confirmedConnection,readDeliverySettings}=await import('../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs')
  execFileSync('git',['-C',dir,'remote','add','origin','https://github.com/example/project.git'])
  writeFileSync(join(dir,'gh'),`#!/bin/sh
case "$*" in
  *'/rules/branches/'*) echo '[]';;
  *'/protection'*) echo '{}';;
  *'repos/example/project'*) echo '{"permissions":{"push":true}}';;
  *'user'*) echo owner;;
  *) exit 1;;
esac
`,{mode:0o700})
  const previousPath=process.env.PATH
  try {
    process.env.PATH=dir+':'+previousPath
    assert.equal(confirmedConnection(dir,readDeliverySettings(dir)),true)
    tick(config,()=>run(true,'Delivery observed'))
  } finally { process.env.PATH=previousPath }
  const recovered=serviceCall(config,status,{})
  assert.equal(recovered.jobId,first.jobId)
  assert.equal(recovered.worker.failures,0)
  assert.equal(recovered.blocker,null)
  assert.equal(store.read(2).mission.candidates.at(-1).sha,head)
})

test('builder reconciles an acknowledged request after losing its creation receipt', async t=>{
  const {clientCall}=await import('./client-access.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-intake-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const request={repository:config.repository,requestId:'reconcile',markdown:'Check installation.'}
  const submit=clientCall(config,false,'submit_mission',request)
  const selector={missionId:submit.missionId}
  const status=()=>clientCall(config,false,'mission_status',selector)
  let creates=0, posted
  const tracker={create(title,body){creates++;posted=body;throw Error('response lost')},
    find(marker){assert.ok(posted.includes(marker));return [47]}}
  assert.equal(status().stage,'admitted')
  tick(config,undefined,tracker)
  assert.equal(status().stage,'blocked')
  tick(config,undefined,tracker)
  assert.equal(status().issue,47)
  assert.equal(status().jobId,'101-47-1')
  assert.equal(creates,1)
  assert.equal(clientCall(config,false,'submit_mission',request).missionId,submit.missionId)
  const artifact=status().artifacts[0]
  assert.equal(clientCall(config,false,'get_mission_artifact',{...selector,artifactId:artifact}).digest,artifact.slice(-67,-3))
  for (const artifactId of ['../registration.json','plan-'+'c'.repeat(64)+'.md'])
    assert.throws(()=>clientCall(config,false,'get_mission_artifact',{...selector,artifactId}))
  for (const name of ['mission_status','list_missions','get_mission_artifact','approve_plan','retry_mission','resolve_advisory','approve_merge','continue_repair'])
    assert.throws(()=>clientCall({...config,clientPermissions:['submit']},false,name,selector),{code:'denied'})
})

test('existing-issue intake verifies the registered issue before running the builder', async t=>{
  const {clientCall}=await import('./client-access.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-existing-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const request={repository:config.repository,issue:12,requestId:'existing',markdown:'Check the documented command.'}
  const accepted=clientCall(config,false,'submit_mission',request)
  let runs=0
  tick(config,()=>runs++,{verifyIssue(issue){assert.equal(issue,12);throw Error('Wrong project')}})
  const status=clientCall(config,false,'mission_status',{missionId:accepted.missionId})
  assert.equal(runs,0)
  assert.equal(accepted.jobId,null)
  assert.equal(status.jobId,null)
  assert.equal(status.stage,'blocked')
  assert.equal(status.revision,0)
  tick(config,()=>runs++,{verifyIssue(issue){assert.equal(issue,12)}})
  assert.equal(runs,0)
  const recovered=clientCall(config,false,'submit_mission',request)
  assert.equal(recovered.jobId,'101-12-1')
  assert.equal(recovered.missionId,accepted.missionId)
})

test('artifact reads bind to a mission and revision and verify the returned bytes',async t=>{
  const {clientCall}=await import('./client-access.mjs')
  const {digest,openStore}=await import('./store.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-evidence-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const submit=clientCall(config,false,'submit_mission',{repository:config.repository,issue:7,requestId:'artifact',markdown:'Document the steps.'})
  const store=openStore(config.state,process.cwd(),false)
  tick(config,undefined,{verifyIssue(issue){assert.equal(issue,7)}})
  const legacy=store.read(1).mission
  const other=store.saveArtifact('mission','Separate historical mission')
  store.save(2,digest('historical copy'),{...legacy,startedRevision:2,file:other})
  const tool=(name,args)=>clientCall(config,false,name,args)
  const {missions}=tool('list_missions',{})
  assert.equal(missions.length,2)
  assert.throws(()=>tool('mission_status',{}),{code:'ambiguous_mission'})
  const current=tool('mission_status',{repository:config.repository,issue:7})
  assert.notEqual(current.missionId,submit.missionId)
  const read=args=>tool('get_mission_artifact',{missionId:submit.missionId,...args})
  assert.equal(read({artifactId:legacy.file}).revision,1)
  assert.throws(()=>read({artifactId:other}),{code:'missing_mission'})
  assert.throws(()=>read({artifactId:other,revision:2}),{code:'missing_mission'})
  assert.throws(()=>clientCall({...config,projectId:102},false,'get_mission_artifact',
    {missionId:submit.missionId,artifactId:legacy.file}),{code:'missing_mission'})
  writeFileSync(join(config.state,legacy.file),'corrupt')
  assert.throws(()=>read({artifactId:legacy.file}),/was changed/)
  assert.equal(tool('get_mission_artifact',{missionId:current.missionId,artifactId:other}).markdown,'Separate historical mission')
})

test('one polling snapshot serves every subscribed selector',async t=>{
  const {pollStatuses,clientCall}=await import('./client-access.mjs')
  const fs=(await import('node:fs')).default
  const {syncBuiltinESMExports}=await import('node:module')
  const dir=mkdtempSync(join(tmpdir(),'ew-poll-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const accepted=clientCall(config,false,'submit_mission',{repository:config.repository,issue:7,requestId:'poll',markdown:'Check the guide.'})
  const read=fs.readFileSync
  let admissionsRead=0, startsRead=0
  const spy=t.mock.method(fs,'readFileSync',function(path,...args){
    if (String(path).endsWith('/admission-0.json')) admissionsRead++
    if (String(path).endsWith('/mission-1.json')) startsRead++
    return read.call(this,path,...args)
  })
  syncBuiltinESMExports()
  try {
    const status=pollStatuses(config,false)
    assert.equal(status({}).missionId,accepted.missionId)
    assert.equal(status({missionId:accepted.missionId}).stage,'admitted')
    assert.equal(admissionsRead,1)
    tick(config,undefined,{verifyIssue(){}})
    const {openStore,digest}=await import('./store.mjs')
    const store=openStore(config.state,process.cwd(),false)
    store.save(2,digest('later revision'),store.read(1).mission)
    startsRead=0
    const {missions}=clientCall(config,false,'list_missions',{})
    assert.equal(startsRead,1)
    assert.deepEqual(missions.map(m=>[m.missionId,m.requestId,m.revision]),[[accepted.missionId,'poll',2]])
    assert.throws(()=>pollStatuses({...config,clientPermissions:[]},false),{code:'denied'})
  } finally {
    spy.mock.restore()
    syncBuiltinESMExports()
  }
})

test('private delivery refresh blocks stale readiness at the regression handoff', async t => {
  const {execFileSync}=await import('node:child_process')
  const {openStore,digest}=await import('./store.mjs')
  const {saveDeliverySettings}=await import('../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-private-refresh-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101,adapter:'direct-docker-pi-private'}
  execFileSync('git',['init','-q',dir])
  saveDeliverySettings(dir,{remote:'origin',host:'github.com',repository:config.repository,
    account:'fixture',connection:'cli',base:'main',ci:{mode:'blocking',checks:['Verify']},review:'skip'})
  const store=openStore(config.state,process.cwd(),true)
  const artifact=store.saveArtifact('fixture','Recorded fixture evidence')
  const head='a'.repeat(40)
  store.save(1,digest('private delivery handoff'),{projectId:101,repository:config.repository,number:7,
    startedRevision:1,round:0,failedRepairs:0,file:artifact,notes:[],stage:'regression',
    ready:{file:artifact,base:'main',checkout:dir},brief:artifact,plans:[{file:artifact,approved:artifact}],
    candidates:[{file:artifact,evidence:artifact,sha:head,round:0,reviews:[{file:artifact,verdict:'Pass'}]}],
    delivery:[{file:artifact,receipt:artifact,head,pr:'https://github.com/example/project/pull/8',ci:'Passed',outcome:'ready'}]})
  const status=()=>serviceCall(config,serviceTools[1],{})
  assert.equal(status().deliveryVerdict,'Pass')
  // The fixture has no approved plan grant. The refresh reaches the private
  // guard, which stops the worker before any external command can run.
  await tick(config)
  const blocked=status()
  assert.equal(blocked.stage,'regression')
  assert.equal(blocked.worker.roleBlocked,true)
  assert.equal(blocked.deliveryVerdict,'Blocked')
  assert.equal(blocked.verification.deliveryCurrent,false)
  assert.equal(blocked.pendingDecision,null)
  assert.match(blocked.blocker,/approval and owner/)
  const {mission} = store.read(1)
  mission.stage = 'regression-blocked'
  mission.candidates[0].regression = [{outcome:'Blocked',file:artifact,blocker:'Failed regression phase: fixtures'}]
  store.save(2,digest('blocked regression'),mission)
  assert.equal(status().blocker,'Failed regression phase: fixtures. Inspect '+artifact+'.')
})

test('EW-02 missing plan exhausts three attempts and requires an explicit retry', async t => {
  const {openStore,digest}=await import('./store.mjs')
  const dir=mkdtempSync(join(tmpdir(),'ew-planning-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const config={state:join(dir,'mission-state'),repository:'example/project',projectId:101}
  const [submit,status]=serviceTools
  const ticket={repository:config.repository,issue:7}
  const job=serviceCall(config,submit,{...ticket,requestId:'missing-plan',markdown:'Document installation.'})
  const store=openStore(config.state,process.cwd(),false)
  const {mission}=store.read(1)
  const brief=store.saveArtifact('brief','Verified installation instructions')
  Object.assign(mission,{stage:'planning',brief,ready:{file:brief,base:'main',checkout:dir}})
  store.save(2,digest('planning'),mission)
  const path=join(config.state,'job-'+job.jobId+'.json')
  let attempts=0
  writeFileSync(join(config.state,'failure-2.md'),'Previous attempt failed.')
  const missing=()=>{attempts++}
  for(let i=1;i<=3;i++) {
    tick(config,missing)
    tick(config,missing)
    assert.equal(attempts,i)
    const worker=JSON.parse(readFileSync(path,'utf8'))
    assert.equal(worker.failures,i)
    assert.match(worker.error,/Planning finished without a plan/)
    writeFileSync(path,JSON.stringify({...worker,nextAttempt:0}))
  }
  tick(config,missing)
  assert.equal(attempts,3)
  const paused=serviceCall(config,status,ticket)
  assert.equal(paused.stage,'planning')
  assert.ok(paused.blocker)
  const retry=serviceTools.find(tool=>tool.name==='retry_mission')
  const grant={...ticket,expectedRevision:2,failureId:paused.worker.failureId}
  assert.throws(()=>serviceCall(config,retry,{...grant,expectedRevision:1}))
  serviceCall(config,retry,grant)
  tick(config,missing)
  assert.equal(attempts,4)
  assert.equal(serviceCall(config,status,ticket).worker.failures,1)
  assert.deepEqual(store.read(2).mission.plans,[])
  assert.throws(()=>serviceCall(config,retry,grant))
})

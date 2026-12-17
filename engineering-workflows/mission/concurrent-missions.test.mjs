import assert from 'node:assert/strict'
import {execFile,execFileSync,spawn} from 'node:child_process'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import test from 'node:test'
import {promisify} from 'node:util'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {setTimeout} from 'node:timers/promises'
import {clientCall} from './client-access.mjs'
import {activeMissions,changeMission,scopedStore} from './controller.mjs'
import {claimTurn,executionQueue,ownsTurn,releaseTurn,startTurn} from './execution-queue.mjs'
import {runExternalRead} from './recovery-state.mjs'
import {implementationApproval} from './implementation-approval.mjs'
import {configuration,tick} from './service.mjs'
import {digest,openStore} from './store.mjs'
import {authorityFor,mergeAfterRefresh} from './private-completion.mjs'
import {approveMerge,mergeSummary} from './merge-decision.mjs'
import {saveRecipe} from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'
import {saveDeliverySettings} from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import {basePack,docker,workspace} from './private-workspace.mjs'
import {captureApprovalSettings,saveApprovalSettings,effectiveApproval} from './approval-settings.mjs'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(),'ew-concurrency-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const config = {adapter:'direct-docker-pi-private',repository:'example/project',projectId:101,
    state:join(root,'mission-state'),clientPermissions:['read','submit','decide']}
  const store = openStore(config.state,process.cwd(),true)
  return {config,store,root}
}

test('concurrent intake preserves request identities, latest mission revisions and shared revocation',async t=>{
  const {config,store} = fixture(t)
  const request = issue=>({repository:config.repository,issue,requestId:'request-'+issue,markdown:'Edit the shared file for issue '+issue})
  const submit = args=>clientCall(config,false,'submit_mission',args)
  saveApprovalSettings(store,config.repository,{plan:false,merge:true},config.projectId)
  const first = submit(request(7))
  const second = submit(request(8))
  assert.notEqual(first.missionId,second.missionId)
  assert.equal(submit(request(7)).missionId,first.missionId)
  assert.throws(()=>submit({...request(7),requestId:'duplicate'}),{code:'active_mission'})
  assert.throws(()=>submit({...request(7),markdown:'Conflicting task'}),{code:'invalid_input'})
  const {missions} = clientCall(config,false,'mission_status',{})
  assert.deepEqual(missions.map(item=>[item.issue,item.queuePosition]).sort(),[[7,1],[8,2]])
  assert.equal(missions.find(item=>item.issue===7).title,request(7).markdown)
  const tracker={verifyIssue(){}}
  await tick(config,undefined,tracker)
  await tick(config,undefined,tracker)
  const one = clientCall(config,false,'mission_status',{missionId:first.missionId})
  const two = clientCall(config,false,'mission_status',{missionId:second.missionId})
  assert.equal(one.revision,1)
  assert.equal(two.revision,2)
  assert.equal(submit(request(7)).revision,1)
  assert.throws(()=>clientCall({...config,clientPermissions:['submit']},false,'mission_status',{}))
  assert.throws(()=>clientCall(config,false,'retry_mission',{expectedRevision:1,failureId:'irrelevant'}))
  const active = activeMissions(store,config)
  assert.equal(active.length,2)
  const older = store.read(1).mission
  assert.throws(()=>changeMission(store,'record',['unknown',''],2,true,undefined,{mission:older}),{code:'stale_revision'})
  for (const {mission} of active) assert.equal(effectiveApproval(store,mission,'merge').allowed,true)
  saveApprovalSettings(store,config.repository,{plan:false,merge:false},config.projectId)
  for (const {mission} of active) assert.equal(effectiveApproval(store,mission,'merge').allowed,false)
})

test('an exhausted intake read remains diagnosable and authorizes one retry',async t=>{
  const {config} = fixture(t)
  config.externalRetry = {version:1,delaysSeconds:[]}
  const request = {repository:config.repository,issue:7,requestId:'recovery-7',markdown:'Check issue 7.'}
  const {missionId} = clientCall(config,false,'submit_mission',request)
  const lookup = () => clientCall(config,false,'mission_status',{missionId})
  const tracker = {verifyIssue(){ throw Object.assign(new Error('synthetic secret'),{code:'ETIMEDOUT'}) }}
  await tick(config,undefined,tracker)
  const failed = lookup()
  assert.equal(failed.stage,'blocked')
  assert.equal(failed.recovery.operation,'verify_issue')
  assert.equal(failed.recovery.history.at(-1).operation,'verify_issue')
  assert.equal(failed.recovery.history.at(-1).reason,'network_failure')
  assert.equal(JSON.stringify(failed).includes('synthetic secret'),false)
  const args = {missionId,expectedRevision:failed.revision,failureId:failed.recovery.failureId}
  assert.throws(()=>clientCall({...config,clientPermissions:['read']},false,'retry_mission',args))
  clientCall(config,false,'retry_mission',args)
  assert.throws(()=>clientCall(config,false,'retry_mission',args),{code:'stale_revision'})
  await tick(config,undefined,{verifyIssue(){}})
  const resumed = lookup()
  assert.equal(resumed.revision,1)
  assert.equal(resumed.recovery.state,'succeeded')
  assert.ok(resumed.recovery.history.some(event=>event.reason==='network_failure'))
})

test('two independent intake processes cannot reserve the same ticket',async t=>{
  const {config} = fixture(t)
  const access = new URL('./client-access.mjs',import.meta.url).href
  const program = `const {clientCall}=await import(process.argv[1])
    const config=JSON.parse(process.argv[2])
    try {
      const result=clientCall(config,false,'submit_mission',{repository:config.repository,issue:7,
        requestId:process.argv[3],markdown:'Edit the shared file.'})
      process.stdout.write(JSON.stringify({missionId:result.missionId}))
    } catch (error) {
      if (error.code!=='active_mission') throw error
      process.stdout.write(JSON.stringify({code:error.code}))
    }`
  const invoke = id=>promisify(execFile)(process.execPath,
    ['--input-type=module','-e',program,access,JSON.stringify(config),id])
  const answers = (await Promise.all([invoke('first'),invoke('second')]))
    .map(result=>JSON.parse(result.stdout))
  assert.equal(answers.filter(item=>item.missionId).length,1)
  assert.equal(answers.filter(item=>item.code==='active_mission').length,1)
})

test('a human plan decision remains usable across interleaved revisions',async t=>{
  const {config,store,root} = fixture(t)
  const file = store.saveArtifact('mission','Fixture')
  const plan = store.saveArtifact('plan','# Plan\n\n**Decision:** Pending')
  const pending = {projectId:config.projectId,repository:config.repository,number:1,startedRevision:1,
    file,stage:'approval',ready:{file,base:'main',checkout:root},brief:file,
    plans:[{file:plan}],notes:[],candidates:[],delivery:[],round:0,failedRepairs:0}
  store.save(1,digest('pending'),pending)
  store.save(2,digest('sibling'),{...pending,number:2,startedRevision:2})
  const approved = clientCall(config,false,'approve_plan',{repository:config.repository,issue:1,
    expectedRevision:1,plan})
  assert.equal(approved.revision,3)
  assert.equal(implementationApproval(store,3,store.read(3).mission).decisionRevision,1)
  assert.equal(store.read(2).mission.stage,'approval')
  assert.throws(()=>clientCall(config,false,'approve_plan',{repository:config.repository,issue:1,
    expectedRevision:1,plan}),{code:'stale_revision'})
})

test('durable FIFO, configured capacity, release and stale owners',async t=>{
  const {config,store} = fixture(t)
  const candidates = ['a','b','c','d'].map(key=>({key,revision:1}))
  const claim = capacity=>claimTurn(store,capacity,()=>candidates)
  const first = claim(1)
  assert.equal(first.key,'a')
  assert.equal(claim(1),null)
  const second = claim(2)
  assert.equal(second.key,'b')
  assert.equal(claim(2),null)
  const restarted = openStore(config.state,process.cwd(),false)
  assert.deepEqual(executionQueue(restarted).turns.map(turn=>turn.key),['a','b','c','d'])
  await releaseTurn(restarted,first)
  assert.equal(ownsTurn(store,first),false)
  candidates.splice(0,1)
  candidates.push({key:'e',revision:1})
  const third = claim(3)
  assert.equal(third.key,'c')
  assert.equal(claim(3).key,'d')
  assert.equal(claim(3),null)
  await releaseTurn(store,second)
  candidates.splice(0,1)
  assert.equal(claim(3).key,'e')
  await releaseTurn(store,third)
})

test('reclaims an exited claim in order and fences the superseded owner',async t=>{
  const {store} = fixture(t)
  const entry = new URL('./execution-queue.mjs',import.meta.url).href
  const candidates = ['first','second'].map(key=>({key,revision:1}))
  const program = `const {claimTurn}=await import(process.argv[1])
    const store={root:process.argv[2]}
    const candidates=JSON.parse(process.argv[3])
    process.stdout.write(JSON.stringify(claimTurn(store,1,()=>candidates)))`
  const result = await promisify(execFile)(process.execPath,
    ['--input-type=module','-e',program,entry,store.root,JSON.stringify(candidates)])
  const prior = JSON.parse(result.stdout)
  const replacement = claimTurn(store,1,()=>candidates,()=>false)
  assert.equal(replacement.key,prior.key)
  assert.equal(replacement.sequence,prior.sequence)
  assert.notEqual(replacement.owner,prior.owner)
  assert.equal(ownsTurn(store,prior),false)
  assert.equal(await releaseTurn(store,prior),false)
  assert.equal(claimTurn(store,1,()=>candidates),null)
})

test('independent processes share the same capacity and admission claims',async t=>{
  const {config,store} = fixture(t)
  const entry = new URL('./execution-queue.mjs',import.meta.url).href
  const program = `const {claimTurn}=await import(process.argv[1])
    const store={root:process.argv[2]}
    const candidates=[{key:'one',revision:1},{key:'two',revision:2},{key:'three',revision:3}]
    const claim=claimTurn(store,2,()=>candidates)
    process.stdout.write(JSON.stringify(claim?.key ?? null))`
  const attempt = () => promisify(execFile)(process.execPath,['--input-type=module','-e',program,entry,config.state])
  const results = await Promise.all(Array.from({length:8},attempt))
  const claims = results.map(result=>JSON.parse(result.stdout)).filter(Boolean)
  assert.equal(new Set(claims).size,claims.length)
  assert.ok(claims.length<=2)
  while (executionQueue(store).turns.filter(turn=>turn.owner).length<2) await attempt()
  assert.deepEqual(executionQueue(store).turns.map(turn=>[turn.key,Boolean(turn.owner)]),
    [['one',true],['two',true],['three',false]])
})

function implementationFixture(store,config,root,issue) {
  if (!existsSync(join(root,'.git'))) execFileSync('git',['init','-q',root])
  const file=store.saveArtifact('mission','Fixture implementation '+issue)
  store.save(issue,digest(file),{projectId:config.projectId,repository:config.repository,number:issue,
    startedRevision:issue,file,stage:'implementation',ready:{file,base:'main',checkout:root},brief:file,
    notes:[],plans:[{file,approved:file}],candidates:[],delivery:[],round:0,failedRepairs:0})
  return 'job-'+config.projectId+'-'+issue+'-'+issue
}

test('a killed worker releases its turn through the restarted service',async t=>{
  const {config,store,root}=fixture(t)
  config.maxConcurrentExecutions=1
  const first=implementationFixture(store,config,root,1)
  implementationFixture(store,config,root,2)
  const service=new URL('./service.mjs',import.meta.url).href
  const program=`const {tick}=await import(process.argv[1])
    const config=JSON.parse(process.argv[2])
    await tick(config,undefined,{},async (_config,mission)=>{
      process.stdout.write(String(mission.number))
      await new Promise(()=>setInterval(()=>{},1000))
    })`
  const worker=spawn(process.execPath,['--input-type=module','-e',program,service,JSON.stringify(config)],
    {stdio:['ignore','pipe','inherit']})
  t.after(()=>worker.kill('SIGKILL'))
  const closed=once(worker,'exit')
  await Promise.race([
    once(worker.stdout,'data').then(([chunk])=>assert.equal(chunk.toString(),'1')),
    closed.then(()=>assert.fail('Worker exited before dispatch')),
  ])
  const orphan=executionQueue(store).turns.find(turn=>turn.owner)
  assert.ok(orphan.started)
  assert.equal(tick(config,undefined,{},async()=>assert.fail('live worker duplicated')),undefined)
  worker.kill('SIGKILL')
  assert.equal((await closed)[1],'SIGKILL')
  const observed=[]
  const resume=async (_config,mission,_store,_revision,owner,owns,_resumeFrom,cleanupOwners)=>{
    if (mission.number===1) assert.deepEqual(cleanupOwners,[orphan.owner])
    assert.ok(owns())
    assert.notEqual(owner,orphan.owner)
    assert.equal(await releaseTurn(store,orphan,()=>true),false)
    observed.push(mission.number)
  }
  await tick(config,undefined,{},resume)
  await tick(config,undefined,{},resume)
  assert.deepEqual(observed,[1,2])
  const checkpoint=JSON.parse(readFileSync(join(store.root,first+'.json'),'utf8'))
  assert.notEqual(checkpoint.finishedOwner,orphan.owner)
  assert.ok(readdirSync(store.root).some(file=>file.startsWith('recovery-receipt-')))
})

test('external backoff carries the completed role owner into the next tick', async t=>{
  const {config,store,root}=fixture(t)
  config.externalRetry={version:1,delaysSeconds:[1]}
  implementationFixture(store,config,root,1)
  const clock=Date.now()
  const now=t.mock.method(Date,'now',()=>clock)
  const scope=[config.projectId,1,1,'implementation','a'.repeat(64)]
  let completed
  await tick(config,undefined,{},async (_config,_mission,_store,_revision,owner)=>{
    completed=owner
    runExternalRead(store,scope,config.externalRetry,()=>{
      throw Object.assign(new Error('Temporary read failure'),{code:'ETIMEDOUT'})
    })
  })
  const job=JSON.parse(readFileSync(join(store.root,'job-'+config.projectId+'-1-1.json'),'utf8'))
  assert.equal(job.failures,0)
  assert.equal(job.nextAttempt,clock+1000)
  assert.deepEqual(executionQueue(store).turns,[])
  assert.equal(tick(config,undefined,{},async()=>assert.fail('dispatched during backoff')),undefined)
  now.mock.mockImplementation(()=>clock+1000)
  let resumed=false
  await tick(config,undefined,{},async (_config,_mission,_store,_revision,owner,_owns,_resumeFrom,cleanupOwners)=>{
    assert.notEqual(owner,completed)
    assert.deepEqual(cleanupOwners,[completed])
    assert.equal(runExternalRead(store,scope,config.externalRetry,()=>true),true)
    resumed=true
  })
  assert.equal(resumed,true)
})

function privateStageFixture(store,config,root,stage) {
  const job=implementationFixture(store,config,root,1)
  const {mission}=store.read(1)
  const file=store.saveArtifact('review','**Verdict:** Blocked - fixture evidence.')
  const sha='a'.repeat(40)
  mission.stage=stage
  mission.automaticRepairDiagnosis=true
  mission.candidates.push({file,evidence:file,sha,round:0,reviews:[{file,verdict:'Blocked'}]})
  if(stage==='delivery-head-changed') mission.delivery.push({file,head:'b'.repeat(40),pr:'https://github.com/example/project/pull/8',changed:true})
  store.save(2,digest(stage),mission)
  return job.slice(4)
}

for(const stage of ['repair-paused','delivery-head-changed']) {
  test('private '+stage+' stays out of the queue while a later intake runs',async t=>{
    const {config,store,root}=fixture(t)
    config.maxConcurrentExecutions=1
    const key=privateStageFixture(store,config,root,stage)
    const pending=clientCall(config,false,'submit_mission',{repository:config.repository,issue:2,
      requestId:'healthy-intake',markdown:'Run the second issue.'})
    const later=clientCall(config,false,'submit_mission',{repository:config.repository,issue:3,
      requestId:'later-intake',markdown:'Run the third issue.'})
    assert.deepEqual(executionQueue(store).turns.map(turn=>turn.key),
      [pending,later].map(item=>'intake-'+item.missionId.slice(2)))
    // Simulate an old queue entry carried over from a runner that admitted this stage.
    const path=join(store.root,'execution-queue.json')
    const queue=executionQueue(store)
    queue.sequence++
    for(const turn of queue.turns) turn.sequence++
    queue.turns.unshift({key,revision:2,owner:null,sequence:1,updatedAt:new Date().toISOString()})
    writeFileSync(path,JSON.stringify(queue))
    const {missions}=clientCall(config,false,'mission_status',{})
    const blocked=missions.find(row=>row.issue===1)
    assert.equal(blocked.status,'blocked')
    assert.equal(blocked.queuePosition,null)
    assert.match(blocked.nextAction,stage==='repair-paused'?/continue_repair/:/fresh review/)
    assert.equal(missions.find(row=>row.issue===2).queuePosition,1)
    const status=clientCall(config,false,'mission_status',{repository:config.repository,issue:1})
    assert.equal(status.activeRole,null)
    const verified=[]
    const tracker={verifyIssue(issue){verified.push(issue)}}
    await tick(config,undefined,tracker)
    assert.deepEqual(verified,[2])
    assert.ok(!executionQueue(store).turns.some(turn=>turn.key===key))
    await tick(config,undefined,tracker)
    assert.deepEqual(verified,[2,3])
    assert.ok(!executionQueue(store).turns.some(turn=>turn.key===key))
    assert.equal(existsSync(join(store.root,'job-'+key+'.json')),false)
  })
}

test('a private review that needs evidence remains eligible',async t=>{
  const {config,store,root}=fixture(t)
  privateStageFixture(store,config,root,'review-blocked')
  const dispatched=[]
  await tick(config,undefined,undefined,async (_,mission)=>{dispatched.push(mission.stage)})
  assert.deepEqual(dispatched,['review-blocked'])
})

test('eligible retries precede later admissions and keep their place across restart',async t=>{
  const {config,store,root}=fixture(t)
  config.maxConcurrentExecutions=1
  const job=implementationFixture(store,config,root,1)
  const failureId='fixture-blocked-attempt'
  writeFileSync(join(store.root,job+'.json'),JSON.stringify({revision:1,roleBlocked:true,failureId}))
  clientCall(config,false,'retry_mission',{repository:config.repository,issue:1,expectedRevision:1,failureId})
  const arrival=clientCall(config,false,'submit_mission',{repository:config.repository,issue:2,
    requestId:'later-admission',markdown:'A later ticket.'})
  const restarted=openStore(config.state,process.cwd(),false)
  assert.deepEqual(executionQueue(restarted).turns.map(turn=>turn.key),
    [job.slice(4),'intake-'+arrival.missionId.slice(2)])
  const observed=[]
  const tracker={verifyIssue(issue){observed.push(['intake',issue])}}
  const dispatch=async (_,mission)=>{ observed.push(['role',mission.number]) }
  await tick(config,undefined,tracker,dispatch)
  await tick(config,undefined,tracker,dispatch)
  assert.deepEqual(observed,[['role',1],['intake',2]])
})

test('a retry acknowledged before claim release keeps its FIFO position across reopen',async t=>{
  const {config,store,root}=fixture(t)
  config.maxConcurrentExecutions=1
  const job=implementationFixture(store,config,root,1)
  const key=job.slice(4)
  const previous=claimTurn(store,1,()=>[{key,revision:1}])
  const failureId='finished-blocked-attempt'
  writeFileSync(join(store.root,job+'.json'),JSON.stringify({revision:1,roleBlocked:true,failureId}))
  const retry=()=>clientCall(config,false,'retry_mission',{repository:config.repository,issue:1,expectedRevision:1,failureId})
  retry()
  const reserved=executionQueue(store).turns.find(turn=>turn.retryId===failureId)
  assert.equal(reserved.owner,null)
  const arrival=clientCall(config,false,'submit_mission',{repository:config.repository,issue:2,
    requestId:'after-authorized-retry',markdown:'A later ticket.'})
  retry()
  const reopened=openStore(config.state,process.cwd(),false)
  const later='intake-'+arrival.missionId.slice(2)
  assert.deepEqual(executionQueue(reopened).turns.map(turn=>[turn.key,turn.sequence,turn.owner]),
    [[key,previous.sequence,previous.owner],[key,reserved.sequence,null],[later,reserved.sequence+1,null]])
  const {missions}=clientCall(config,false,'mission_status',{})
  assert.deepEqual(missions.map(row=>[row.issue,row.queuePosition]).sort(),[[1,1],[2,2]])
  const observed=[]
  const tracker={verifyIssue(issue){observed.push(['intake',issue])}}
  const dispatch=async (_,mission)=>{
    observed.push(['role',mission.number])
    const {turns}=executionQueue(reopened)
    const renewed=turns.find(turn=>turn.owner)
    assert.equal(renewed.sequence,reserved.sequence)
    assert.notEqual(renewed.owner,previous.owner)
    await releaseTurn(reopened,previous)
    assert.equal(ownsTurn(reopened,renewed),true)
  }
  assert.equal(await tick(config,undefined,tracker,dispatch),undefined)
  assert.deepEqual(observed,[])
  await releaseTurn(reopened,previous)
  await tick(config,undefined,tracker,dispatch)
  await tick(config,undefined,tracker,dispatch)
  assert.deepEqual(observed,[['role',1],['intake',2]])
})

test('a plan approved before claim release keeps its FIFO position across reopen',async t=>{
  const {config,store,root}=fixture(t)
  config.maxConcurrentExecutions=1
  const file=store.saveArtifact('mission','Fixture')
  const plan=store.saveArtifact('plan','# Plan\n\n**Decision:** Pending')
  const mission={projectId:config.projectId,repository:config.repository,number:1,startedRevision:1,
    file,stage:'planning',ready:{file,base:'main',checkout:root},brief:file,
    plans:[],notes:[],candidates:[],delivery:[],round:0,failedRepairs:0}
  store.save(1,digest('planning'),mission)
  const key='101-1-1'
  const path=join(store.root,'job-'+key+'.json')
  const previous=claimTurn(store,1,()=>[{key,revision:1}])
  assert.equal(startTurn(store,previous,()=>true),true)
  writeFileSync(path,JSON.stringify({revision:1,owner:previous.owner,startedAt:new Date().toISOString()}))
  // The plan is visible to clients before the planning worker records its completion.
  store.save(2,digest('pending'),{...mission,stage:'approval',plans:[{file:plan}]})
  const approve=()=>clientCall(config,false,'approve_plan',{repository:config.repository,issue:1,expectedRevision:2,plan})
  assert.equal(approve().revision,3)
  const later=clientCall(config,false,'submit_mission',{repository:config.repository,issue:2,
    requestId:'after-plan-approval',markdown:'A later ticket.'})
  assert.throws(approve,{code:'stale_revision'})
  const reopened=openStore(config.state,process.cwd(),false)
  const turns=()=>executionQueue(reopened).turns
  assert.deepEqual(turns().map(turn=>[turn.key,turn.revision,turn.owner,turn.sequence]),
    [[key,1,previous.owner,1],[key,3,null,2],['intake-'+later.missionId.slice(2),later.revision,null,3]])
  const observed=[]
  const tracker={verifyIssue(issue){observed.push(['intake',issue])}}
  const dispatch=async (_,selected,_store,revision,owner)=>{
    observed.push([selected.stage,selected.number,revision])
    assert.notEqual(owner,previous.owner)
    assert.equal(await releaseTurn(reopened,previous),false)
    assert.equal(turns().find(turn=>turn.owner)?.owner,owner)
  }
  const run=()=>tick(config,undefined,tracker,dispatch)
  assert.equal(run(),undefined)
  assert.deepEqual(observed,[])
  writeFileSync(path,JSON.stringify({revision:2,stage:'approval',finishedAt:new Date().toISOString(),
    finishedOwner:previous.owner,finishedRevision:1,nextAttempt:Date.now()+60000}))
  assert.equal(await releaseTurn(reopened,previous,()=>true),true)
  await run()
  const finished=JSON.parse(readFileSync(path,'utf8'))
  assert.equal(finished.finishedRevision,3)
  assert.notEqual(finished.finishedOwner,previous.owner)
  assert.equal(turns().some(turn=>turn.key===key),false)
  await run()
  assert.deepEqual(observed,[['implementation',1,3],['intake',2]])
})

test('status skips stale queue positions for checkpoints that become unreadable',async t=>{
  const {config,store,root}=fixture(t)
  config.maxConcurrentExecutions=1
  const job=implementationFixture(store,config,root,1)
  const key=job.slice(4)
  const path=join(store.root,job+'.json')
  const later=clientCall(config,false,'submit_mission',{repository:config.repository,issue:2,
    requestId:'after-implementation',markdown:'A later ticket.'})
  const overview=()=>clientCall(config,false,'mission_status',{}).missions
  assert.deepEqual(overview().map(row=>[row.issue,row.queuePosition]).sort(),[[1,1],[2,2]])
  const before=executionQueue(store)
  writeFileSync(path,'invalid JSON')
  const status=overview()
  const blocked=status.find(row=>row.issue===1)
  assert.match(blocked.blocker,/checkpoint for job 101-1-1 is unreadable/)
  assert.equal(blocked.queuePosition,null)
  assert.equal(status.find(row=>row.missionId===later.missionId).queuePosition,1)
  assert.deepEqual(executionQueue(store),before)
  const observed=[]
  await tick(config,undefined,{verifyIssue(issue){observed.push(issue)}})
  assert.deepEqual(observed,[2])
  assert.equal(executionQueue(store).turns.some(turn=>turn.key===key),false)
  assert.equal(readFileSync(path,'utf8'),'invalid JSON')
})

test('an unreadable checkpoint blocks its mission and preserves its claim while a sibling runs',async t=>{
  const {config,store,root}=fixture(t)
  const bad=implementationFixture(store,config,root,1)
  implementationFixture(store,config,root,2)
  const running=claimTurn(store,2,()=>[{key:bad.slice(4),revision:1}])
  const damaged='{"private":"do not expose"'
  writeFileSync(join(store.root,bad+'.json'),damaged)
  const {missions}=clientCall(config,false,'mission_status',{})
  const status=missions.find(mission=>mission.issue===1)
  assert.equal(status.status,'blocked')
  assert.match(status.blocker,/checkpoint for job 101-1-1 is unreadable/)
  assert.doesNotMatch(status.blocker,/do not expose/)
  const observed=[]
  await tick(config,undefined,undefined,async (_,mission)=>{ observed.push(mission.number) })
  assert.deepEqual(observed,[2])
  assert.equal(ownsTurn(store,running),true)
  assert.equal(readFileSync(join(store.root,bad+'.json'),'utf8'),damaged)
})

for (const [label,fields] of Object.entries({
  'string revision':{revision:'1'},
  'foreign revision':{revision:2},
  'missing revision':{revision:undefined},
  'invalid owner':{owner:'not-an-owner'},
  'owner on a failure':{owner:'12345678-1234-4234-8234-123456789abc',startedAt:'2026-12-13T12:00:00Z'},
  'unsafe failure identifier':{failureId:'../invalid'},
  'missing failure identifier':{failureId:undefined},
  'invalid blocked flag':{roleBlocked:'true'},
  'invalid retry time':{nextAttempt:'0'},
})) {
  test('invalid checkpoint '+label+' fails closed while a sibling dispatches',async t=>{
    const {config,store,root}=fixture(t)
    const bad=implementationFixture(store,config,root,1)
    implementationFixture(store,config,root,2)
    const held=claimTurn(store,2,()=>[{key:bad.slice(4),revision:1}])
    const damaged=JSON.stringify({revision:1,roleBlocked:true,failureId:'saved-failure',...fields})
    const path=join(store.root,bad+'.json')
    writeFileSync(path,damaged)
    const {missions}=clientCall(config,false,'mission_status',{})
    const status=missions.find(mission=>mission.issue===1)
    assert.equal(status.status,'blocked')
    assert.match(status.blocker,/checkpoint for job 101-1-1 is unreadable/)
    assert.throws(()=>clientCall(config,false,'retry_mission',{repository:config.repository,issue:1,
      expectedRevision:1,failureId:'saved-failure'}),{code:'checkpoint_unreadable'})
    const observed=[]
    await tick(config,undefined,undefined,async (_,mission)=>{ observed.push(mission.number) })
    assert.deepEqual(observed,[2])
    assert.equal(ownsTurn(store,held),true)
    assert.equal(readFileSync(path,'utf8'),damaged)
    // Once the operator has released the old claim, the damage still prevents a new dispatch.
    await releaseTurn(store,held)
    await tick(config,undefined,undefined,async (_,mission)=>{ observed.push(mission.number) })
    assert.deepEqual(observed,[2])
    assert.equal(readFileSync(path,'utf8'),damaged)
  })
}

const otherOwner='12345678-1234-4234-8234-123456789abc'

for (const damage of ['missing','owner','revision','completion']) {
  test('checkpoint damage after dispatch blocks release and allows a sibling: '+damage,async t=>{
    const {config,store,root}=fixture(t)
    const job=implementationFixture(store,config,root,1)
    implementationFixture(store,config,root,2)
    // A second valid revision of issue 1 must not vouch for its running claim.
    const initial=store.read(1)
    store.save(3,digest('later fixture revision'),initial.mission)
    // Give issue 2 the newer revision so issue 1 still dispatches first.
    const sibling=store.read(2)
    store.save(4,digest('later sibling revision'),sibling.mission)
    const path=join(store.root,job+'.json')
    const entered=Promise.withResolvers()
    const finish=Promise.withResolvers()
    const calls=[]
    const dispatch=async (_,mission,_store,_revision,_owner,owns)=>{
      calls.push(mission.number)
      if (mission.number===1 && calls.length===1) {
        entered.resolve(owns)
        await finish.promise
      }
    }
    const first=tick(config,undefined,undefined,dispatch)
    const owns=await entered.promise
    assert.equal(owns(),true)
    const held=executionQueue(store).turns.find(turn=>turn.owner)
    assert.equal(held.started,true)
    const previous=JSON.parse(readFileSync(path,'utf8'))
    if (damage==='missing') rmSync(path)
    else {
      const changed = damage==='owner' ? {...previous,owner:otherOwner} :
        damage==='revision' ? {...previous,revision:1} :
        {revision:held.revision,finishedAt:new Date().toISOString(),finishedOwner:otherOwner,finishedRevision:held.revision}
      writeFileSync(path,JSON.stringify(changed))
    }
    const damaged=existsSync(path) ? readFileSync(path,'utf8') : null
    assert.equal(owns(),false)
    const {missions}=clientCall(config,false,'mission_status',{})
    const status=missions.find(row=>row.issue===1)
    assert.equal(status.status,'blocked')
    assert.match(status.blocker,/checkpoint for job 101-1-1 does not establish the current claim/)
    await tick(config,undefined,undefined,dispatch)
    assert.deepEqual(calls,[1,2])
    finish.resolve()
    await first
    assert.equal(ownsTurn(openStore(config.state,process.cwd(),false),held),true)
    assert.equal(await releaseTurn(store,held),false)
    await tick(config,undefined,undefined,dispatch)
    assert.deepEqual(calls,[1,2])
    assert.equal(existsSync(path) ? readFileSync(path,'utf8') : null,damaged)
    const after=clientCall(config,false,'mission_status',{}).missions.find(row=>row.issue===1)
    assert.equal(after.status,'blocked')
  })
}

test('an orphan running checkpoint blocks dispatch without claiming a slot',async t=>{
  const {config,store,root}=fixture(t)
  const job=implementationFixture(store,config,root,1)
  implementationFixture(store,config,root,2)
  writeFileSync(join(store.root,job+'.json'),JSON.stringify({revision:1,owner:otherOwner,startedAt:new Date().toISOString()}))
  const calls=[]
  await tick(config,undefined,undefined,async (_,mission)=>calls.push(mission.number))
  assert.deepEqual(calls,[2])
  const {missions}=clientCall(config,false,'mission_status',{})
  assert.match(missions.find(row=>row.issue===1).blocker,/does not establish the current claim/)
})

test('a matching failed checkpoint releases its claim and allows an exact retry',async t=>{
  const {config,store,root}=fixture(t)
  config.maxConcurrentExecutions=1
  const job=implementationFixture(store,config,root,1)
  const path=join(store.root,job+'.json')
  const attempted=[]
  const dispatch=async (_,mission,_store,_revision,owner)=>{
    attempted.push(owner)
    if(attempted.length===1) throw Object.assign(new Error('fixture error'),{roleBlocked:true})
  }
  await tick(config,undefined,undefined,dispatch)
  const failed=JSON.parse(readFileSync(path,'utf8'))
  assert.equal(failed.finishedOwner,attempted[0])
  assert.equal(failed.finishedRevision,1)
  assert.deepEqual(executionQueue(store).turns,[])
  clientCall(config,false,'retry_mission',{repository:config.repository,issue:1,expectedRevision:1,
    failureId:failed.failureId})
  await tick(config,undefined,undefined,dispatch)
  const completed=JSON.parse(readFileSync(path,'utf8'))
  assert.equal(attempted.length,2)
  assert.notEqual(attempted[0],attempted[1])
  assert.equal(completed.finishedOwner,attempted[1])
  assert.equal(completed.finishedRevision,1)
  assert.deepEqual(executionQueue(store).turns,[])
})

test('capacity configuration defaults to two and rejects nonpositive or noninteger values',t=>{
  const {config,root} = fixture(t)
  const file = join(root,'registration.json')
  const registration = {...config,state:join(root,'ew-test','mission-state'),
    image:'sha256:'+'a'.repeat(64),piImage:'sha256:'+'b'.repeat(64),packRevision:'a'.repeat(40),
    projectRoot:root,authVolume:'fixture'}
  const load = capacity=>{
    writeFileSync(file,JSON.stringify({...registration,maxConcurrentExecutions:capacity}))
    return configuration(file)
  }
  assert.equal(load(undefined).maxConcurrentExecutions,2)
  for (const valid of [1,3]) assert.equal(load(valid).maxConcurrentExecutions,valid)
  for (const invalid of [null,0,-1,1.5,'2',Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>load(invalid),{code:'invalid_input'})
})

test('overlapping execution isolates edits and a blocked mission releases its slot',async t=>{
  const {config,store,root} = fixture(t)
  const git = (cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim()
  git(root,'init','-q')
  writeFileSync(join(root,'shared'),'base')
  git(root,'add','shared')
  git(root,'-c','user.name=Fixture','-c','user.email=fixture@example.com','commit','-qm','base')
  for (let index=1;index<=3;index++) {
    const file=store.saveArtifact('mission','Fixture '+index)
    store.save(index,digest('fixture '+index),{projectId:config.projectId,repository:config.repository,
      number:index,startedRevision:index,file,stage:'implementation',ready:{file,base:'main',checkout:root},brief:file,notes:[],plans:[{file,approved:file}],candidates:[],delivery:[],round:0,failedRepairs:0})
  }
  const roles = new Map()
  const dispatch = async (_,mission,scoped,revision,owner,owns)=>{
    assert.equal(scoped.revisions()[0],revision)
    assert.ok(owns())
    const dir = join(root,'writer-'+owner)
    git(root,'clone','-q','--no-local',root,dir)
    writeFileSync(join(dir,'shared'),'mission '+mission.number)
    await new Promise(resolve=>roles.set(mission.number,{dir,resolve,owns}))
    assert.ok(owns())
    if (mission.number===1) throw Object.assign(new Error('fixture failure'),{roleBlocked:true})
    return null
  }
  const run = ()=>tick(config,undefined,undefined,dispatch)
  const one = run()
  const two = run()
  assert.equal(run(),undefined)
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual([...roles.keys()],[1,2])
  assert.notEqual(roles.get(1).dir,roles.get(2).dir)
  assert.equal(readFileSync(join(roles.get(1).dir,'shared'),'utf8'),'mission 1')
  assert.equal(readFileSync(join(roles.get(2).dir,'shared'),'utf8'),'mission 2')
  assert.equal(readFileSync(join(root,'shared'),'utf8'),'base')
  roles.get(1).resolve()
  await one
  assert.equal(roles.get(1).owns(),false)
  assert.equal(roles.get(2).owns(),true)
  const three = run()
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(roles.has(3))
  roles.get(2).resolve()
  roles.get(3).resolve()
  await Promise.all([two,three])
})


test('EW-13 two ready PRs refresh their destination inside the merge guard',async t=>{
  const {config,store,root} = fixture(t)
  execFileSync('git',['init','-q',root])
  const target = {remote:'origin',host:'github.com',repository:config.repository,account:'fixture',
    connection:'cli',base:'main',ci:{mode:'blocking',checks:['Verify']},review:'skip'}
  saveDeliverySettings(root,target)
  const recipe = saveRecipe(root,{runtime:'Node',dependencies:'none',build:'none',environment:'isolated',
    readiness:'clean source',fixtures:'none',cleanup:'remove workspace',ci:'local only',
    requirements:[{id:'test',command:'true',expected:'success'}]})
  saveApprovalSettings(store,config.repository,{plan:false,merge:true},config.projectId)
  const startGrants = captureApprovalSettings(store,config.repository,config.projectId)
  const observations = []
  const writes = []
  const content = new Set(['base','intervening edit'])
  let destination = 'd'.repeat(40)
  let currentHead
  let conflict = false
  const gate = Promise.withResolvers()
  function candidate(issue) {
    const head = String(issue).repeat(40)
    const file = store.saveArtifact('fixture','Mission '+issue)
    const pr = 'https://github.com/'+config.repository+'/pull/'+issue
    const regression = {file,head,pr,recipe:recipe.revision,outcome:'Pass',validated:true,corroborated:true,executionVersion:3}
    const mission = {projectId:config.projectId,repository:config.repository,startedRevision:issue,number:issue,file,
      stage:'delivered',ready:{file,base:'main',checkout:root},brief:file,plans:[{file,approved:file}],notes:[],
      candidates:[{sha:head,file,evidence:file,reviews:[{verdict:'Pass',file}],round:0,regression:[regression]}],
      delivery:[{file,head,pr,ci:'Passed',advisory:'Skipped',verificationEvidence:true}],
      round:0,failedRepairs:0,approvalGrants:startGrants}
    assert.ok(store.save(issue,digest(file),mission))
    const ctx = {store:scopedStore(store,mission),mission,revision:issue,guard(){},settings:{settings:target,mergeMethod:'squash'}}
    const summary = mergeSummary(mission,issue,true)
    assert.ok(summary)
    const authority = authorityFor(ctx,summary)
    assert.equal(authority.kind,'Advance project grant')
    assert.throws(()=>authorityFor(ctx,{...summary,head:'f'.repeat(40)}),/Refresh/)
    for (const invalidate of [
      m=>{m.candidates[0].sha='f'.repeat(40)},
      m=>{m.candidates[0].reviews[0].verdict='Blocked'},
      m=>{m.delivery[0].ci='Failed'},
    ]) {
      const changed=structuredClone(mission)
      invalidate(changed)
      assert.equal(mergeSummary(changed,issue,true),null)
      assert.throws(()=>authorityFor({...ctx,mission:changed},summary),/Refresh/)
    }
    const branch = 'workflow/issue-'+issue
    let mergeCommit
    let liveBase
    const gh = (...args)=>{
      if (args.includes('PUT')) {
        assert.ok(args.includes('sha='+head))
        assert.equal(liveBase,destination)
        writes.push(issue)
        content.add('edit '+issue)
        mergeCommit = destination = (issue===1?'a':'b').repeat(40)
        return '{}'
      }
      return JSON.stringify({state:mergeCommit?'closed':'open',draft:false,mergeable:!conflict,mergeable_state:'clean',
        merged:Boolean(mergeCommit),merged_at:'2026-12-14T00:00:00Z',merge_commit_sha:mergeCommit,html_url:pr,
        head:{sha:currentHead ?? head,ref:branch,repo:{id:config.projectId}},
        base:{sha:liveBase,ref:'main',repo:{id:config.projectId}}})
    }
    const run = (pause=false,supplied=authorityFor(ctx,summary) ?? authority)=>mergeAfterRefresh(ctx,async callback=>{
      liveBase = destination
      observations.push([issue,liveBase])
      if (pause) await gate.promise
      return callback({identity:{repository:config.repository,projectId:config.projectId,issue,start:issue,branch,baseBranch:'main'},
        liveBase,gh,authorize:()=>({allow_squash_merge:true})})
    },summary,supplied,file)
    return {run,confirm:()=>{
      assert.equal(authorityFor(ctx,summary),null)
      approveMerge(ctx.store,mission,issue,{...summary,expectedRevision:issue},true)
      assert.equal(authorityFor(ctx,summary).kind,'Human exact-head decision')
      const changed=structuredClone(mission)
      changed.delivery[0].head=changed.candidates[0].sha='f'.repeat(40)
      assert.throws(()=>authorityFor({...ctx,mission:changed},summary),/Refresh/)
    }}
  }
  const first = candidate(1)
  const second = candidate(2)
  const running = first.run(true)
  assert.equal(await second.run(),null)
  assert.deepEqual(writes,[])
  gate.resolve()
  await running
  conflict = true
  await assert.rejects(second.run(),/Recheck PR identity/)
  conflict = false
  currentHead = 'c'.repeat(40)
  await assert.rejects(second.run(),/Recheck PR identity/)
  currentHead = null
  saveApprovalSettings(store,config.repository,{plan:false,merge:false},config.projectId)
  await assert.rejects(second.run(),/Merge authority changed/)
  await assert.rejects(second.run(false,null),/Merge authority changed/)
  assert.deepEqual(writes,[1])
  second.confirm()
  await second.run()
  assert.deepEqual(writes,[1,2])
  assert.deepEqual(observations,[[1,'d'.repeat(40)],...Array.from({length:5},()=>[2,'a'.repeat(40)])])
  assert.deepEqual([...content],['base','intervening edit','edit 1','edit 2'])
})

const image = process.env.EW_PRIVATE_TEST_IMAGE
test('isolated Docker writers overlap, edit one file and release capacity to the next mission',{skip:!image},async t=>{
  const {config,store,root} = fixture(t)
  if (process.env.EW_AT10 === '1') {
    config.repository = 'yairabf/engineering-workflows-pilot'
    config.projectId = 1469162222
  }
  const git = (...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim()
  git('init','-q')
  writeFileSync(join(root,'shared'),'base')
  git('add','shared')
  git('-c','user.name=Fixture','-c','user.email=fixture@example.com','commit','-qm','base')
  const base = git('rev-parse','HEAD')
  const pack = basePack(root,base)
  const writers = []
  const ends = []
  const errors = []
  for (let issue=1;issue<=3;issue++) {
    const file = store.saveArtifact('mission','Fixture '+issue)
    store.save(issue,digest('docker '+issue),{projectId:config.projectId,repository:config.repository,
      number:issue,startedRevision:issue,file,stage:'implementation',ready:{file,base:'main',checkout:root},
      brief:file,notes:[],plans:[{file,approved:file}],candidates:[],delivery:[],round:0,failedRepairs:0})
  }
  const dispatch = async (_,mission,scoped,revision,owner,owns)=>{
    const role = workspace(image)
    const branch = 'mission/'+mission.number
    let started = false
    try {
      role.initialize(pack,base,branch)
      role.start(true)
      started = true
      t.after(()=>role.remove())
      assert.ok(owns())
      const start = Date.now()
      const sha = role.exec('echo mission-'+mission.number+' > shared && git commit -qam edit && git rev-parse HEAD')
      writers.push({role,sha,start,branch,mission:mission.number,session:owner,jobId:[mission.projectId,mission.number,mission.startedRevision].join('-')})
      await new Promise(resolve=>ends.push(resolve))
      assert.ok(owns())
    } catch (error) {
      errors.push(error)
    } finally {
      if (started) role.revoke()
      const writer = writers.find(item=>item.role===role)
      if (writer) writer.end = Date.now()
      else { try { role.remove() } catch {} }
    }
    return null
  }
  const run = ()=>tick(config,undefined,undefined,dispatch)
  const running = [run(),run()]
  assert.equal(run(),undefined)
  try {
    await new Promise(resolve=>setImmediate(resolve))
    if (errors.length) throw errors[0]
    assert.equal(writers.length,2)
    const info = JSON.parse(docker(['inspect',...writers.map(writer=>writer.role.name)]))
    assert.ok(info.every(container=>container.State.Running))
    t.diagnostic(JSON.stringify({repository:config.repository,base,observedAt:new Date().toISOString(),
      workers:info.map((container,index)=>({id:container.Id,mission:writers[index].mission,jobId:writers[index].jobId,
        branch:writers[index].branch,session:writers[index].session,head:writers[index].sha,
        startedAt:container.State.StartedAt,volume:writers[index].role.volume})),queue:executionQueue(store).turns}))
    assert.equal(new Set(info.map(container=>container.Id)).size,2)
    assert.deepEqual(writers.map(({role})=>role.exec('cat shared')),['mission-1','mission-2'])
    assert.equal(readFileSync(join(root,'shared'),'utf8'),'base')
    ends[0]()
    await running[0]
    assert.deepEqual(executionQueue(openStore(config.state,process.cwd(),false)).turns.map(turn=>[turn.key,Boolean(turn.owner)]),
      [[writers[1].jobId,true],[config.projectId+'-3-3',false]])
    running.push(run())
    await new Promise(resolve=>setImmediate(resolve))
    if (errors.length) throw errors[0]
    assert.equal(writers[2]?.mission,3)
    assert.equal(writers[2].role.exec('cat shared'),'mission-3')
    t.diagnostic(JSON.stringify({transition:'third mission claimed released slot',queue:executionQueue(store).turns,
      volume:writers[2].role.volume,container:JSON.parse(docker(['inspect',writers[2].role.name]))[0].Id}))
  } finally {
    ends.forEach(resolve=>resolve())
    await Promise.all(running)
  }
  const [first,second] = writers
  assert.ok(Math.max(first.start,second.start)<Math.min(first.end,second.end))
  for (const {role,sha,branch} of writers) assert.ok(role.exportCandidate(sha,base,branch).length)
})

test('the registered supervisor drains and restarts with queued fixture missions',{skip:process.env.EW_AT10!=='1'},async t=>{
  const {config,root} = fixture(t)
  const image = process.env.EW_PRIVATE_TEST_IMAGE
  const registration = {...config,repository:'yairabf/engineering-workflows-pilot',projectId:1469162222,
    image,piImage:image,packRevision:'a'.repeat(40),authVolume:'fixture-unused',projectRoot:root,
    state:join(root,'ew-at10-restart','mission-state'),maxConcurrentExecutions:2}
  mkdirSync(join(root,'ew-at10-restart'))
  const store = openStore(registration.state,process.cwd(),true)
  const settings = join(root,'registration.json')
  writeFileSync(settings,JSON.stringify(registration))
  for (let issue=1;issue<=3;issue++) {
    const file = store.saveArtifact('mission','Fixture '+issue)
    // Missing human authority deliberately stops the real worker before any
    // provider or tracker call, leaving the scheduler and supervisor intact.
    store.save(issue,digest(file),{projectId:registration.projectId,repository:registration.repository,
      number:issue,startedRevision:issue,file,stage:'implementation',ready:{file,base:'main',checkout:root},
      brief:file,notes:[],plans:[{file,approved:file}],candidates:[],delivery:[],round:0,failedRepairs:0})
  }
  const bin = fileURLToPath(new URL('../mission-service.mjs',import.meta.url))
  async function supervise(issue, action) {
    const child = spawn(process.execPath,[bin,'serve',settings],{stdio:['ignore','ignore','inherit']})
    const closed = once(child,'close')
    const checkpoint = join(store.root,'job-'+registration.projectId+'-'+issue+'-'+issue+'.json')
    let stopped = false
    try {
      for (let attempt=0;attempt<600;attempt++) {
        if (child.exitCode!==null) assert.fail('Disposable supervisor exited before reaching the fixture')
        if (existsSync(checkpoint) && JSON.parse(readFileSync(checkpoint,'utf8')).roleBlocked &&
            !executionQueue(store).turns.some(turn=>turn.key===registration.projectId+'-'+issue+'-'+issue && turn.owner)) {
          child.kill('SIGTERM')
          stopped = true
          const [code] = await closed
          assert.equal(code,0)
          return action(child.pid)
        }
        await setTimeout(25)
      }
      assert.fail('Disposable supervisor did not process the expected queued mission')
    } finally {
      if (!stopped) child.kill('SIGTERM')
      await closed
    }
  }
  const before = await supervise(1,pid=>{
    const turns = executionQueue(store).turns
    assert.deepEqual(turns.map(turn=>[turn.revision,turn.owner]),[[2,null],[3,null]])
    return {pid,turns}
  })
  const after = await supervise(3,pid=>{
    assert.deepEqual(executionQueue(store).turns,[])
    assert.ok(existsSync(join(store.root,'job-'+registration.projectId+'-2-2.json')))
    return {pid,turns:executionQueue(store).turns}
  })
  t.diagnostic(JSON.stringify({transition:'controlled supervisor restart',before,after}))
})

test('an admission with renewed GitHub access requires a single authorized recheck',async t=>{
  const {config,store}=fixture(t)
  const {missionId}=clientCall(config,false,'submit_mission',{
    repository:config.repository,issue:7,requestId:'restore-access',markdown:'Recover the same issue.',
  })
  const status=()=>clientCall(config,false,'mission_status',{missionId})
  let calls=0,renewed=false
  const tracker={verifyIssue(issue){
    assert.equal(issue,7)
    calls++
    if (!renewed) throw Object.assign(new Error('private diagnostic'),{stderr:'gh: bad credentials (HTTP 401)'})
  }}
  await tick(config,undefined,tracker)
  const blocked=status()
  assert.match(blocked.blocker,/credential owner/)
  assert.equal(blocked.recovery.history.at(-1).reason,'access_denied')
  assert.deepEqual(executionQueue(store).turns,[])
  renewed=true
  await tick(config,undefined,tracker)
  assert.equal(calls,1)
  const grant={missionId,expectedRevision:blocked.revision,failureId:blocked.recovery.failureId}
  assert.throws(()=>clientCall({...config,clientPermissions:['read']},false,'retry_mission',grant),{code:'denied'})
  clientCall(config,false,'retry_mission',grant)
  assert.throws(()=>clientCall(config,false,'retry_mission',grant),{code:'stale_revision'})
  await tick(config,undefined,tracker)
  assert.equal(calls,2)
  assert.equal(status().jobId,'101-7-1')
  assert.equal(status().recovery.state,'succeeded')
  assert.ok(status().recovery.history.some(event=>event.reason==='access_denied'))
})

for (const code of [401,403,504]) {
  test('one external grant before dispatch after HTTP '+code,async t=>{
    const {config,store,root}=fixture(t)
    config.externalRetry={version:1,delaysSeconds:[]}
    implementationFixture(store,config,root,1)
    const selector={repository:config.repository,issue:1}
    const status=()=>clientCall(config,false,'mission_status',selector)
    let calls=0,renewed=false
    const scope=[101,1,1,'implementation','b'.repeat(64)]
    const run=()=>tick(config,undefined,{},async ()=>{
      runExternalRead(store,scope,config.externalRetry,()=>{
        calls++
        if (!renewed) throw Object.assign(new Error('failed'),{stderr:'gh: unavailable (HTTP '+code+')'})
      })
    })
    await run()
    const blocked=status()
    assert.equal(blocked.worker.failures,0)
    assert.ok(blocked.worker.failureId)
    if (code!==504) assert.match(blocked.blocker,/credential owner/)
    renewed=true
    await run()
    assert.equal(calls,1)
    const grant={...selector,expectedRevision:blocked.revision,failureId:blocked.worker.failureId}
    const retry=()=>clientCall(config,false,'retry_mission',grant)
    retry()
    assert.throws(retry,{code:'stale_revision'})
    assert.equal(executionQueue(store).turns.length,1)
    await run()
    assert.equal(calls,2)
    assert.equal(status().worker.failures,0)
    assert.equal(status().recoveryHistory[0].history.at(-1).outcome,'succeeded')
    assert.throws(retry,{code:'stale_revision'})
  })
}

test('a granted external retry keeps capacity free until the provider deadline',async t=>{
  const {config,store,root}=fixture(t)
  config.externalRetry={version:1,delaysSeconds:[]}
  implementationFixture(store,config,root,1)
  const selector={repository:config.repository,issue:1}
  let now=Date.now(),calls=0
  t.mock.method(Date,'now',()=>now)
  const run=()=>tick(config,undefined,{},async ()=>{
    runExternalRead(store,[101,1,1,'implementation','c'.repeat(64)],config.externalRetry,()=>{
      if (++calls===1) throw Object.assign(new Error('throttled'),{stdout:'HTTP/2 429\r\nRetry-After: 60\r\n\r\n'})
    })
  })
  await run()
  const blocked=clientCall(config,false,'mission_status',selector)
  const grant=()=>clientCall(config,false,'retry_mission',{...selector,expectedRevision:blocked.revision,
    failureId:blocked.worker.failureId})
  const dir=join(store.root,readdirSync(store.root).find(name=>name.endsWith('-events')))
  const path=join(dir,readdirSync(dir).find(name=>name.endsWith('-1.json')))
  const saved=readFileSync(path)
  writeFileSync(path,JSON.stringify({...JSON.parse(saved),attempts:0}))
  assert.throws(grant,{code:'invalid_recovery'})
  writeFileSync(path,saved)
  grant()
  assert.equal(executionQueue(store).turns.length,0)
  const waiting=clientCall(config,false,'mission_status',selector)
  assert.equal(waiting.stage,'waiting_for_external_service')
  assert.equal(waiting.recovery.intervention,null)
  assert.equal(waiting.recovery.nextRetryAt,now+60000)
  now+=59999
  await run()
  assert.equal(calls,1)
  assert.equal(executionQueue(store).turns.length,0)
  now++
  await run()
  assert.equal(calls,2)
})

for (const phase of ['wait','blocker','preflight wait']) test('orphan restores a journaled '+phase+' before another dispatch',async t=>{
  const exhausted=phase==='blocker'
  const {config,store,root}=fixture(t)
  implementationFixture(store,config,root,1)
  config.externalRetry={version:1,delaysSeconds:exhausted?[]:[60]}
  const program=`
    const {tick}=await import(process.argv[1])
    const {runExternalRead}=await import(process.argv[2])
    const config=JSON.parse(process.argv[3])
    const interrupt=store=>{
      const scope=key=>[101,1,1,'implementation',key.repeat(64)]
      runExternalRead(store,scope('a'),undefined,()=>true)
      try {
        runExternalRead(store,scope('b'),config.externalRetry,()=>{
          throw Object.assign(new Error('lost'),{code:'ETIMEDOUT'})
        },Date.now,'pr_view')
      } catch { process.kill(process.pid,'SIGKILL') }
    }
    if (process.argv[4]==='preflight wait') {
      const {claimTurn}=await import(new URL('./execution-queue.mjs',process.argv[1]))
      const {openStore}=await import(new URL('./store.mjs',process.argv[1]))
      const store=openStore(config.state,process.cwd(),false)
      if (claimTurn(store,1,()=>[{key:'101-1-1',revision:1}])) interrupt(store)
    } else await tick(config,undefined,{},async (_config,mission,store)=>interrupt(store))`
  const worker=spawn(process.execPath,['--input-type=module','-e',program,new URL('./service.mjs',import.meta.url).href,
    new URL('./recovery-state.mjs',import.meta.url).href,JSON.stringify(config),phase],{stdio:'inherit'})
  assert.equal((await once(worker,'exit'))[1],'SIGKILL')
  let calls=0
  const run=()=>tick(config,undefined,{},async()=>{calls++})
  await run()
  assert.equal(calls,0)
  assert.deepEqual(executionQueue(store).turns,[])
  const status=clientCall(config,false,'mission_status',{repository:config.repository,issue:1})
  assert.equal(status.recovery.operation,'pr_view')
  assert.equal(status.recovery.state,exhausted?'blocked':'waiting_for_external_service')
  if (exhausted) {
    assert.ok(status.worker.failureId)
    await run()
    assert.equal(calls,0)
  } else {
    t.mock.method(Date,'now',()=>status.recovery.nextRetryAt)
    await run()
    assert.equal(calls,1)
  }
})

test('a failed disposable teardown retains its producer across an authorized service retry',async t=>{
  const {config,store,root}=fixture(t)
  implementationFixture(store,config,root,1)
  const {deliveryHandoff}=await import('./private-delivery.mjs')
  const {privateStageFailure}=await import('./private-stage.mjs')
  const {planningSessionMatches}=await import('./pi-planning.mjs')
  const input={pr:'https://github.com/example/project/pull/2',candidate:'a'.repeat(40)}
  const run=(mission,owner,launch)=>deliveryHandoff({mission,store,revision:1,owner,settings:{}},'pr',input,launch)
  let producer
  await tick(config,undefined,{},async (_config,mission,_store,_revision,owner)=>{
    producer=owner
    try {
      await run(mission,owner,(_,save)=>{
        save('**PR:** '+input.pr+'\n**Head:** '+input.candidate)
        throw new Error('remove container')
      })
    } catch (error) { throw privateStageFailure(error,'Confirm teardown.') }
  })
  const status=clientCall(config,false,'mission_status',{repository:config.repository,issue:1})
  clientCall(config,false,'retry_mission',{repository:config.repository,issue:1,expectedRevision:1,failureId:status.worker.failureId})
  let cleanup,handoff
  await tick(config,undefined,{},async (_config,mission,_store,_revision,owner,_owns,_resumeFrom,owners)=>{
    cleanup=owners
    handoff=(await run(mission,owner,()=>assert.fail('relaunched saved summary'))).handoff
  })
  assert.deepEqual(cleanup,[producer])
  assert.equal(JSON.parse(readFileSync(store.artifact(handoff))).session,producer)
  const requested={provider:'openai-codex',model:'fixture'}
  assert.equal(planningSessionMatches({session:producer,roleChoice:digest(JSON.stringify(requested))},cleanup,requested),true)
})

test('Pi expiry blocks the mission until a fresh provider mount passes login verification',async t=>{
  const {roleSession}=await import('../builder/role-session.mjs')
  const {config,store,root}=fixture(t)
  implementationFixture(store,config,root,1)
  config.authVolume='renewal-fixture'
  config.piImage='fixture'
  const binary=join(root,'docker')
  const old=process.env.PATH
  process.env.PATH=root+':'+old
  t.after(()=>{process.env.PATH=old})
  writeFileSync(binary,`#!/bin/sh
case "$*" in
  *role-prompt*md) cat >/dev/null ;;
  *pi-session.mjs*) echo '{"failure":"private-marker","expired":true}' ;;
  *renewal-fixture*auth.json*)
    test -f "${root}/renewed" || exit 1
    exec node "${root}/smoke.mjs" ;;
  *) exit 2 ;;
esac`,{mode:0o755})
  writeFileSync(join(root,'smoke.mjs'),`
    import {createInterface} from 'node:readline'
    for await (const line of createInterface({input:process.stdin})) {
      const req=JSON.parse(line)
      const data=req.type==='get_available_models'?{models:[{provider:'openai-codex',id:'gpt-6.2-sol'}]}:
        {provider:req.provider,id:req.modelId}
      console.log(JSON.stringify({type:'response',success:true,id:req.id,data}))
      if (req.type==='prompt') console.log(JSON.stringify({type:'agent_end',messages:[
        {role:'assistant',stopReason:'stop',content:[{type:'text',text:'OK'}]}]}))
    }`)
  let calls=0
  const dispatch=async (...args)=>{
    calls++
    if (calls===1) await roleSession('reader','/tmp','test',null,args[4],'implement',
      {provider:'openai-codex',model:'gpt-6.2-sol'})
  }
  await tick(config,undefined,{},dispatch)
  const status=clientCall(config,false,'mission_status',{repository:config.repository,issue:1})
  assert.match(status.blocker,/trusted Pi credential owner/)
  assert.doesNotMatch(JSON.stringify(status),/private-marker/)
  const grant=()=>clientCall(config,false,'retry_mission',{repository:config.repository,issue:1,expectedRevision:1,failureId:status.worker.failureId})
  assert.throws(grant,/Authenticated role smoke failed/)
  await tick(config,undefined,{},dispatch)
  assert.equal(calls,1)
  writeFileSync(join(root,'renewed'),'ok')
  grant()
  await tick(config,undefined,{},dispatch)
  assert.equal(calls,2)
})

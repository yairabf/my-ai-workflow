import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {chmodSync,mkdtempSync,mkdirSync,readFileSync,rmSync,rmdirSync,writeFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import test from 'node:test'
import {configuration,serviceCall,serviceTools,tick} from './service.mjs'
import {planningHandoff} from './pi-planning.mjs'
import {saveApprovalSettings} from './approval-settings.mjs'
import {openStore,digest} from './store.mjs'

const ticket={repository:'example/demo',issue:7}
const request={...ticket,markdown:'Document the example.',requestId:'fixture-25'}
function setup(t){
  const root=mkdtempSync(join(tmpdir(),'ew-direct-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const state=join(root,'ew-fixture','mission-state')
  mkdirSync(state,{recursive:true})
  const file=join(root,'registration.json')
  writeFileSync(file,JSON.stringify({state,repository:ticket.repository,projectId:101,packRevision:'a'.repeat(40),
    adapter:'direct-docker-planning-fixture',image:process.env.EW_FIXTURE_IMAGE ?? 'sha256:452a97b71465cc1dfb61eddf8e5f3b6f156bab7de21f37d25d8a61eaccc24844'}))
  return {root,state,file,config:configuration(file),store:openStore(state,process.cwd(),true)}
}

test('direct grant checks synthetic repository identity and denies a mismatched ID',t=>{
  const {config,store,root}=setup(t)
  const old=process.env.PATH
  const log=join(root,'forbidden')
  for(const name of ['gh','docker']) writeFileSync(join(root,name),'#!/bin/sh\necho called >> "'+log+'"\nexit 99\n',{mode:0o700})
  process.env.PATH=root
  t.after(()=>{process.env.PATH=old})
  saveApprovalSettings(store,config.repository,{plan:true,merge:false},101)
  const first=serviceCall(config,serviceTools[0],request)
  const {mission}=store.read(first.revision)
  const plan=store.saveArtifact('plan','**Decision:** Pending\n**Plan readiness:** Scoped and unambiguous\n')
  Object.assign(mission,{stage:'approval',ready:{file:plan,base:'a'.repeat(40),checkout:root},brief:plan,plans:[{file:plan}]})
  store.save(2,digest('fixture plan'),mission)
  assert.match(serviceCall(config,serviceTools[1],ticket).blocker,/identity changed/i)
  tick(config)
  assert.equal(store.revisions()[0],2)
  assert.equal(existsSync(log),false)
})

for(const failPlan of [false,true]) test(failPlan?'failed Plan records a worker failure and removes its containers':'disconnected client leaves a supervised fixture waiting for human approval',{skip:process.env.EW_DIRECT_DOCKER_TEST!=='1'},async t=>{
  const {root,state,file,store,config}=setup(t)
  const checkout=join(root,'ew-fixture','checkout')
  mkdirSync(checkout)
  const env={PATH:process.env.PATH,HOME:root,DOCKER_HOST:process.env.DOCKER_HOST,GIT_CONFIG_NOSYSTEM:'1'}
  const bin=join(root,'bin')
  mkdirSync(bin)
  const trace=join(root,'commands')
  const docker=execFileSync('which',['docker'],{encoding:'utf8'}).trim()
  const guard=join(bin,'docker')
  writeFileSync(guard,'#!'+process.execPath+'\n'+`
    const args=process.argv.slice(2)
    const name=args[args.indexOf('--name')+1]
    const expected=['run','-i','--rm','--pull=never','--network=none','--read-only','--cap-drop=ALL','--user','65534:65534','--name',name,'--mount',${JSON.stringify('type=bind,src='+checkout+',dst=/input,readonly')},${JSON.stringify(config.image)},'sh','-ec']
    const allowed=/^ew-role-[0-9a-f-]{36}$/.test(name) && args.length===expected.length+3 && expected.every((value,i)=>args[i]===value) && args.at(-2)==='role'
    const time=Date.now()
    const status=allowed ? require('child_process').spawnSync(${JSON.stringify(docker)},args,{stdio:'inherit'}).status ?? 1 : 91
    require('fs').appendFileSync(${JSON.stringify(trace)},JSON.stringify({time,finished:Date.now(),name,allowed,status})+String.fromCharCode(10))
    process.exit(status)
  `,{mode:0o700})
  writeFileSync(join(bin,'gh'),'#!/bin/sh\nexit 91\n',{mode:0o700})
  env.PATH=bin+':'+env.PATH
  assert.throws(()=>execFileSync(guard,['inspect','openhands-canvas'],{env}),e=>e.status===91)
  assert.equal(JSON.parse(readFileSync(trace)).allowed,false)
  const valid=['run','-i','--rm','--pull=never','--network=none','--read-only','--cap-drop=ALL','--user','65534:65534','--name','ew-role-'+'a'.repeat(36),'--mount','type=bind,src='+checkout+',dst=/input,readonly',config.image,'sh','-ec','true','role','fixture']
  valid.splice(1,0,'--volumes-from','openhands-canvas')
  assert.throws(()=>execFileSync(guard,valid,{env}),e=>e.status===91)
  writeFileSync(trace,'')
  const git=(...args)=>execFileSync('git',args,{cwd:checkout,env,encoding:'utf8'}).trim()
  git('init','-qb','main')
  writeFileSync(join(checkout,'README.md'),failPlan?'No matching marker\n':'Synthetic example\n')
  // The isolated container reads this synthetic fixture as UID 65534 even under umask 077.
  chmodSync(checkout,0o755)
  chmodSync(join(checkout,'README.md'),0o644)
  git('add','README.md')
  git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Base')
  const refs=git('show-ref')
  function client(name,args){
    const msgs=[{id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'fixture',version:'1'}}},
      {method:'notifications/initialized'},{id:2,method:'tools/call',params:{name,arguments:args}}]
    const out=execFileSync(process.execPath,['engineering-workflows/mission-mcp.mjs','--service',file],{env,input:msgs.map(m=>JSON.stringify({jsonrpc:'2.0',...m})).join('\n')+'\n',encoding:'utf8'})
    const result=JSON.parse(out.trim().split('\n').at(-1)).result
    assert.ok(!result.isError,JSON.stringify(result))
    return result.structuredContent
  }
  const ticks=join(root,'ticks')
  const probe=join(root,'probe.cjs')
  writeFileSync(probe,`if(process.argv[2]==='tick')process.on('exit',code=>{if(!code)require('fs').appendFileSync(${JSON.stringify(ticks)},Date.now()+'\\n')})`)
  const lock=join(state,'fixture-tick.lock')
  mkdirSync(lock)
  const worker=spawn(process.execPath,['engineering-workflows/mission-service.mjs','serve',file],{env:{...env,NODE_OPTIONS:'--require='+probe},stdio:'ignore'})
  const closed=once(worker,'close')
  try{
    const first=client('submit_mission',request)
    const exited=Date.now()
    rmdirSync(lock)
    const until=Date.now()+110000
    let status
    while(Date.now()<until){
      await delay(500)
      assert.ok(worker.exitCode===null && worker.signalCode===null)
      const revision=store.revisions()[0]
      if (!revision) continue
      const latest=store.read(revision).mission
      const checkpoint=join(state,'job-'+[latest.projectId,latest.number,latest.startedRevision].join('-')+'.json')
      if(!existsSync(checkpoint)) continue
      const job=JSON.parse(readFileSync(checkpoint))
      if(failPlan && job.failures){
        assert.equal(job.stage,'planning')
        assert.equal(job.failures,1)
        assert.ok(job.failureId)
        status=client('mission_status',ticket)
        assert.equal(status.pendingDecision,null)
        assert.equal(latest.plans.length,0)
        const launches=readFileSync(trace,'utf8').trim().split('\n').map(line=>JSON.parse(line))
        assert.equal(launches.length,2)
        for(const row of launches){
          assert.ok(row.allowed)
          assert.equal(execFileSync(docker,['ps','-aq','--filter','name='+row.name],{env,encoding:'utf8'}).trim(),'')
        }
        break
      }
      assert.equal(job.failures,0,job.error)
      if(latest.stage!=='approval'||job.stage!=='approval'||!job.nextAttempt) continue
      const completed=readFileSync(ticks,'utf8').trim().split('\n').map(Number).filter(time=>time>job.nextAttempt)
      if(completed.length<2) continue
      status=client('mission_status',ticket)
      const replay=client('submit_mission',request)
      assert.equal(first.jobId,null)
      assert.equal(replay.missionId,first.missionId)
      assert.equal(replay.jobId,status.jobId)
      assert.equal(replay.revision,latest.startedRevision)
      assert.ok(replay.replay)
      const again=client('mission_status',ticket)
      assert.deepEqual(again.pendingDecision,status.pendingDecision)
      assert.equal(again.jobId,status.jobId)
      assert.equal(again.activeRole,null)
      assert.equal(again.pendingDecision.kind,'plan')
      assert.ok(again.pendingDecision.revision>first.revision)
      const artifacts=[latest.brief,again.pendingDecision.plan].map(f=>readFileSync(store.artifact(f),'utf8'))
      const briefDigest=digest(artifacts[0])
      assert.equal(latest.brief,'brief-'+briefDigest+'.md')
      assert.ok(artifacts[1].split('\n').includes('Input brief SHA-256: '+briefDigest))
      const roles=artifacts.map(s=>s.match(/Session ([\w-]+) container ([a-f0-9]{12})/).slice(1))
      assert.notEqual(roles[0][0],roles[1][0])
      assert.equal(again.pendingDecision.plan,'plan-'+digest(artifacts[1])+'.md')
      assert.equal(latest.candidates.length,0)
      assert.equal(latest.delivery.length,0)
      assert.equal(git('show-ref'),refs)
      assert.equal(git('status','--porcelain'),'')
      const launches=readFileSync(trace,'utf8').trim().split('\n').map(line=>JSON.parse(line))
      assert.deepEqual(launches.map(row=>row.name),roles.map(([session])=>'ew-role-'+session))
      assert.ok(launches.every(row=>row.allowed && row.status===0 && row.finished>=row.time && row.time>=exited))
      assert.equal(latest.plans.length,1)
      assert.ok(!latest.plans[0].approved)
      assert.equal(again.completion,null)
      assert.equal(again.pendingDecision.markdown,artifacts[1])
      for(const [session] of roles) assert.equal(execFileSync(docker,['ps','-aq','--filter','name=ew-role-'+session],{env,encoding:'utf8'}).trim(),'')
      t.diagnostic(JSON.stringify({first,base:git('rev-parse','HEAD'),briefDigest,image:config.image,node:process.version,clientExited:exited,launches,roles,completed,pending:again.pendingDecision.plan,revision:again.pendingDecision.revision}))
      break
    }
    assert.ok(status,'Worker failed to complete two approval ticks')
  }finally{await stopWorker(worker,closed)}
})

test('fixture selection fails closed and preserves legacy registration',t=>{
  const {file,config}=setup(t)
  function select(values){
    writeFileSync(file,JSON.stringify(values))
    return configuration(file)
  }
  assert.throws(()=>select({...config,adapter:'typo'}),/Invalid server project registration/)
  assert.throws(()=>select({...config,image:'node:latest'}),/Invalid server project registration/)
  assert.throws(()=>select({...config,image:[config.image]}),/Invalid server project registration/)
  assert.throws(()=>select({...config,packRevision:[config.packRevision]}),/Invalid server project registration/)
  assert.equal(select({...config,adapter:undefined,runner:'runner',writer:'writer',reader:'reader'}).adapter,undefined)
})

test('missing fixture checkout records worker failure before role dispatch',t=>{
  const {config}=setup(t)
  serviceCall(config,serviceTools[0],request)
  tick(config)
  const status=serviceCall(config,serviceTools[1],ticket)
  assert.equal(status.worker.failures,1)
  assert.ok(status.worker.failureId)
  assert.match(status.worker.error,/stored diagnostics/)
  assert.equal(status.pendingDecision,null)
})

async function stopWorker(worker,closed){
  worker.kill()
  const timer=setTimeout(()=>worker.kill('SIGKILL'),3000)
  try{await closed}finally{clearTimeout(timer)}
}

test('worker cleanup handles an observed early exit',{timeout:5000},async ()=>{
  const worker=spawn(process.execPath,['-e','process.exit(7)'])
  const closed=once(worker,'close')
  await closed
  await stopWorker(worker,closed)
  assert.equal(worker.exitCode,7)
})

test('Pi planning preserves a failed readiness receipt and denies implementation authority',async t=>{
  const {config,file,root,store}=setup(t)
  const projectRoot=join(root,'projects')
  mkdirSync(projectRoot)
  writeFileSync(file,JSON.stringify({...config,projectRoot,adapter:'direct-docker-pi-planning',
    authVolume:'test-provider',piImage:'sha256:'+'b'.repeat(64)}))
  const planning=configuration(file)
  assert.throws(()=>serviceCall(planning,serviceTools[0],request),/Register the verified checkout/)
  // Simulate a previously admitted job whose registration became unavailable.
  const first=serviceCall(config,serviceTools[0],request)
  await tick(planning)
  const status=serviceCall(planning,serviceTools[1],ticket)
  assert.equal(status.jobId,first.jobId)
  assert.equal(status.stage,'preparation')
  assert.match(status.worker.error,/stored diagnostics/)
  const failure=JSON.parse(readFileSync(store.artifact(status.worker.receipt),'utf8'))
  assert.equal(failure.failureId,status.worker.failureId)
  assert.equal(failure.jobId,first.jobId)
  const approval=serviceTools.find(tool=>tool.name==='approve_plan')
  assert.throws(()=>serviceCall(planning,approval,{...ticket,expectedRevision:first.revision,plan:'plan-'+'a'.repeat(64)+'.md'}),/existing issues, status and retry only/)
})

test('direct planning turns role questions into actionable recoverable blockers',()=>{
  for (const investigating of [true,false]) {
    const document = '## Findings\nThe scope differs.\n## Question\nWhich suite is in scope?\n## Why it matters\nIt affects verification.'
    assert.throws(()=>planningHandoff(investigating,'a'.repeat(40),'brief.md',document,'https://example.com'),
      /Role blocked: Which suite is in scope/)
  }
})

test('brief evidence must identify existing base lines or match the observed command result', async ()=>{
  const {checkPlanningEvidence} = await import('./planning-evidence.mjs')
  const verify = evidence => checkPlanningEvidence('\n## Verified findings\n- **Finding:** Reported result\n  - **Evidence:** '+evidence,
    path=>{assert.equal(path,'README.md');return 'first\nsecond\n'},[{exit:0,output:'11 tests passed'}])
  verify('file `README.md` lines 1-2')
  verify('observation 1, exit 0, output "11 tests passed"')
  for (const invalid of ['file `absent.txt` line 1','file `README.md` line 3','absent.txt:12',
    'observation 2, exit 0, output "11 tests passed"','observation 1, exit 0, output "20 tests passed"'])
    assert.throws(()=>verify(invalid))
})

test('trusted issue snapshot retains ticket-only criteria and rejects an unreadable issue', async t=>{
  const {capturePlanningIssue} = await import('./pi-planning.mjs')
  const {config,root,store}=setup(t)
  const old=process.env.PATH
  process.env.PATH=root+':'+old
  t.after(()=>{process.env.PATH=old})
  const gh=join(root,'gh')
  const metadata={id:config.projectId,full_name:ticket.repository}
  const issue={number:ticket.issue,html_url:'https://github.com/'+ticket.repository+'/issues/'+ticket.issue,
    title:'Verify docs',body:'Ticket-only criterion: document CI parity.'}
  writeFileSync(join(root,'repo.json'),JSON.stringify(metadata))
  writeFileSync(join(root,'issue.json'),JSON.stringify(issue))
  writeFileSync(gh,'#!/bin/sh\ncase "$4" in */issues/*) cat issue.json;; *) cat repo.json;; esac\n',{mode:0o700})
  const mission={repository:ticket.repository,number:ticket.issue}
  const ref=capturePlanningIssue(config,mission,root,store)
  assert.match(readFileSync(store.artifact(ref),'utf8'),/Ticket-only criterion: document CI parity/)
  writeFileSync(gh,'#!/bin/sh\ncase "$4" in */issues/*) exit 1;; *) cat repo.json;; esac\n')
  assert.throws(()=>capturePlanningIssue(config,mission,root,store),/GitHub lookup failed/)
})

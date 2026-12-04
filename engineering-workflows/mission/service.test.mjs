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
  const request={repository:config.repository,issue:7,markdown:'Document the supported installation command.'}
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
  assert.match(observed.worker.error,/environment unavailable/)
  const path = join(config.state,'job-'+first.jobId+'.json')
  for (let i=0;i<2;i++) {
    const worker = JSON.parse(readFileSync(path,'utf8'))
    writeFileSync(path,JSON.stringify({...worker,nextAttempt:0}))
    tick(config,()=>{throw new Error('Fixture remains unavailable')})
  }
  const {worker} = serviceCall(config,status,{repository:config.repository,issue:7})
  assert.equal(worker.failures,3)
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

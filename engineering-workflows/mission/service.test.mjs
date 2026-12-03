import assert from 'node:assert/strict'
import test from 'node:test'
import {mkdtempSync,rmSync} from 'node:fs'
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
})

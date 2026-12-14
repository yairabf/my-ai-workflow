import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {acquireProcessLock} from './process-lock.mjs'

test('a killed lock owner is replaced while a live owner cannot be displaced',async t=>{
  const root = mkdtempSync(join(tmpdir(),'ew-lock-'))
  const path = join(root,'worker.lock')
  const module = new URL('./process-lock.mjs',import.meta.url).href
  const script = `const {acquireProcessLock}=await import(process.argv[1])
    if (!acquireProcessLock(process.argv[2])) throw new Error('Expected a lock')
    process.stdout.write('held')
    setInterval(()=>{},1000)`
  const child = spawn(process.execPath,['--input-type=module','-e',script,module,path],{stdio:['ignore','pipe','inherit']})
  t.after(()=>{
    child.kill('SIGKILL')
    rmSync(root,{recursive:true,force:true})
  })
  const exited = once(child,'exit')
  await Promise.race([
    once(child.stdout,'data').then(([chunk])=>assert.equal(chunk.toString(),'held')),
    exited.then(()=>assert.fail('Lock owner exited prematurely')),
  ])
  assert.equal(acquireProcessLock(path),null)
  child.kill('SIGKILL')
  assert.equal((await exited)[1],'SIGKILL')
  const release = acquireProcessLock(path)
  assert.ok(release)
  assert.equal(acquireProcessLock(path),null)
  release()
  const next = acquireProcessLock(path)
  assert.ok(next)
  next()
})

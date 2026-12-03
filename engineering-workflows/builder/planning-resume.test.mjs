import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

test('standalone plan retries only the missing role and a completed run permits a new plan', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ew-plan-resume-'))
  t.after(() => rmSync(dir, {recursive:true,force:true}))
  const root = join(dir,'ew-remote'), checkout = join(root,'projects','42')
  mkdirSync(checkout,{recursive:true})
  const git = (...args) => execFileSync('git',['-C',checkout,...args])
  git('init','-q')
  git('remote','add','origin','https://github.com/example/demo.git')
  mkdirSync(join(checkout,'.engineering-workflows'))
  writeFileSync(join(checkout,'.engineering-workflows','revision.txt'),'b8730d0845328e88ea34b83a487b735cf54c9253')
  const marker = fileURLToPath(new URL('../.agents/skills/workflow-initiate/scripts/marker.mjs',import.meta.url))
  execFileSync(process.execPath,[marker,'record',checkout,'pi'])
  writeFileSync(join(dir,'gh'),`#!/bin/sh
case "$4" in
  repos/example/demo) echo '{"id":42,"full_name":"example/demo"}';;
  *) echo '{"number":7,"html_url":"https://github.com/example/demo/issues/7","title":"Test","body":"Mission"}';;
esac
`,{mode:0o700})
  const stage = fileURLToPath(new URL('./stage.mjs',import.meta.url))
  const log = join(dir,'calls')
  // Route writer requests through the real stage; emulate only Docker transport
  // and the reader's paid role sessions.
  writeFileSync(join(dir,'docker'),`#!${process.execPath}
const fs=require('node:fs'), cp=require('node:child_process')
const args=process.argv.slice(2)
const dir=${JSON.stringify(dir)}, log=${JSON.stringify(log)}, stage=${JSON.stringify(stage)}
if(args[0]==='inspect') {console.log(JSON.stringify([{Type:'bind',RW:args.at(-1)==='writer',Source:dir,Destination:dir}]));process.exit(0)}
if(args.includes('mktemp')) {console.log('/tmp/ew-builder.fixture');process.exit(0)}
const index=args.findIndex(a=>a.endsWith('/builder/stage.mjs'))
if(index<0) process.exit(0)
const op=args[index+1], reader=args.includes('reader'), input=fs.readFileSync(0,'utf8')
if(reader) {
  fs.appendFileSync(log,op+'\\n')
  if(op==='plan' && fs.readFileSync(log,'utf8').split('plan\\n').length===2) {console.error('No eligible model');process.exit(1)}
  const sessionId=({check:'12345678-0000-4000-8000-000000000001',investigate:'12345678-0000-4000-8000-000000000002',plan:'12345678-0000-4000-8000-000000000003'})[op]
  console.log(JSON.stringify({sessionId,document:op+' handoff'}));process.exit(0)
}
const result=cp.spawnSync(process.execPath,[stage,...args.slice(index+1)],{input,encoding:'utf8',env:process.env})
process.stdout.write(result.stdout);process.stderr.write(result.stderr);process.exit(result.status)
`,{mode:0o700})
  const builder=fileURLToPath(new URL('../builder-plan.mjs',import.meta.url))
  const run=()=>spawnSync(process.execPath,[builder,'plan','example/demo','7'],{
    encoding:'utf8',env:{...process.env,PATH:dir+':'+process.env.PATH,EW_PACK_REVISION:'b8730d0845328e88ea34b83a487b735cf54c9253',EW_BUILDER_WRITER:'writer',EW_BUILDER_READER:'reader'}})
  const first=run()
  assert.equal(first.status,1,first.stderr)
  const ticket=join(root,'tickets','42','7')
  const attempt=readdirSync(ticket).find(name=>name.startsWith('run-'))
  const brief=readFileSync(join(ticket,attempt,'investigate-session.json'),'utf8')
  const initiate=readFileSync(join(ticket,attempt,'initiate-session.json'),'utf8')
  const retry=run()
  assert.equal(retry.status,0,retry.stderr)
  assert.equal(retry.stdout.trim(),'plan handoff')
  assert.equal(readFileSync(join(ticket,attempt,'investigate-session.json'),'utf8'),brief)
  assert.equal(readFileSync(join(ticket,attempt,'initiate-session.json'),'utf8'),initiate)
  assert.deepEqual(readFileSync(log,'utf8').trim().split('\n'),['check','investigate','plan','plan'])
  assert.equal(readdirSync(ticket).filter(name=>name.startsWith('run-')).length,1)
  assert.equal(run().status,0)
  assert.equal(readdirSync(ticket).filter(name=>name.startsWith('run-')).length,2)
})

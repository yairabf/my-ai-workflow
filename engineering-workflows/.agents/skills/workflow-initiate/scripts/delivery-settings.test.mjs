import { test } from 'node:test'
import assert from 'node:assert/strict'
import { discover, destination, inspectConnection } from './delivery-settings.mjs'

test('remote discovery uses push URLs and excludes credentials', () => {
  const calls = []
  const targets = discover('.', (binary,args) => {
    calls.push([binary,...args])
    if (args.length === 1) return 'origin\nmirror'
    return args.at(-1) === 'origin' ? 'https://user:secret@github.com/example/demo.git' : 'git@gitlab.com:team/demo.git'
  })
  assert.deepEqual(targets,[{remote:'origin',host:'github.com',repository:'example/demo'},
    {remote:'mirror',host:'gitlab.com',repository:'team/demo'}])
  assert.ok(calls.slice(1).every(args => args.includes('--push')))
  assert.equal(destination('file:///tmp/test'),null)
})

test('connection inspection separates read access, missing CI, and manual delivery', () => {
  const target = {host:'github.com',repository:'example/demo'}
  const run = (_,args) => args.includes('user') ? 'alice' : args.at(-1).includes('/rules/') ? null : '{"permissions":{"push":false}}'
  assert.deepEqual(inspectConnection(target,'main',run),{account:'alice',status:'read',checks:null})
  assert.equal(inspectConnection({...target,host:'gitlab.com'},'main',()=>assert.fail()).status,'manual')
  assert.equal(inspectConnection(target,'main',()=>null).status,'unavailable')
})

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { readDeliverySettings, saveDeliverySettings } from './delivery-settings.mjs'

test('settings persist per checkout, with legacy absence and explicit changes', () => {
  const root = mkdtempSync(join(tmpdir(),'delivery-settings-'))
  try {
    const first = join(root,'first'), second = join(root,'second')
    for (const folder of [first,second]) execFileSync('git',['init','-q',folder])
    const settings = {remote:'origin',host:'github.com',repository:'example/demo',account:'alice',
      connection:'cli',base:'main',ci:{mode:'blocking',checks:['Verify']},review:'blocking'}
    assert.equal(readDeliverySettings(first),null)
    saveDeliverySettings(first,settings)
    assert.deepEqual(readDeliverySettings(first),settings)
    assert.equal(readDeliverySettings(second),null)
    saveDeliverySettings(first,{...settings,review:'skip',ci:{mode:'non-blocking',checks:null}})
    assert.equal(readDeliverySettings(first).review,'skip')
    assert.equal(readDeliverySettings(first).ci.mode,'non-blocking')
    assert.equal(readDeliverySettings(second),null)
    assert.throws(()=>saveDeliverySettings(second,{...settings,connection:'unknown'}),/Invalid/)
  } finally { rmSync(root,{recursive:true,force:true}) }
})

import { evaluateCI, ready } from '../../workflow-pr/scripts/delivery-gates.mjs'

test('observations and configured readiness remain distinct', () => {
  const checks = [{name:'Verify',conclusion:'FAILURE'}, {name:'OpenCodeReview (advisory)',conclusion:'SUCCESS'}]
  const policy = {ci:{mode:'blocking',checks:['Verify']},review:'skip'}
  assert.equal(evaluateCI(checks,policy.ci.checks),'Failed')
  assert.equal(ready(policy,'Failed','Skipped'),false)
  assert.equal(ready({...policy,ci:{mode:'non-blocking'}},'Unavailable','Skipped'),true)
  assert.equal(evaluateCI(null,['Verify']),'Unavailable')
  assert.equal(evaluateCI([{name:'Other',conclusion:'SUCCESS'}],['Verify']),'Pending')
  assert.equal(evaluateCI([{name:'Verify',conclusion:'SUCCESS'}],['Verify']),'Passed')
  assert.equal(ready({...policy,review:'blocking'},'Passed','Pending'),false)
  assert.equal(ready({...policy,review:'advisory'},'Passed','Advisory'),true)
})

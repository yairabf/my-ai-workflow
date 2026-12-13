import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {openStore} from './store.mjs'
import {runRegression} from './private-regression.mjs'

const head = 'a'.repeat(40)
const check = {id:'smoke',command:'node test.js',expected:'ok'}
const pr = 'https://github.com/example/demo/pull/8'
for (const mode of ['Pass','Product failure','Blocked','wrong head','missing command','cleanup','recipe','artifact']) {
  test('isolated regression: '+mode,async t=>{
    const root = mkdtempSync(join(tmpdir(),'ew-regression-'))
    t.after(()=>rmSync(root,{recursive:true,force:true}))
    const store = openStore(root,process.cwd(),true)
    const owner = randomUUID()
    const ctx = {owner,store,config:{image:'fixture'},guard(){},settings:{recipe:{revision:'current',
      recipe:{requirements:[check]}}},mission:{repository:'example/demo',number:25,stage:'regression',delivery:[{pr}]}}
    let removed = false
    const create = ()=>({initialize(){},start(write){assert.equal(write,false)},revoke(){},
      exec:cmd=>cmd.includes('node')?'v24\nLinux':mode==='wrong head'?'other':head,
      remove(){removed=true; if(mode==='cleanup') throw Error('cleanup failed')}})
    const launch = (_,space,execution)=>{
      const failed = mode==='Product failure'
      const exit = failed?1:0
      const observed = failed?'failed':'ok'
      const observation = {sessionId:owner,sourceHead:head,finalHead:head,command:check.command,exit,output:observed}
      if(mode!=='missing command') execution.commands.push(observation)
      if(failed) execution.commands.push(observation)
      const identity = {head,artifact:mode==='artifact'?'other':execution.artifact,environment:execution.environment}
      const evidence = {...identity,cleanCheckout:head,cleanup:{status:'Passed',actions:'none needed'},reason:'gap',
        results:[{...identity,...check,observed,source:'Local',status:failed?'Failed':'Passed',exit,repeatExit:exit,reproduction:'twice'}]}
      return {modelEvidence:{selected:{model:'fixture',provider:'fixture'}},result:[
        'https://github.com/example/demo/issues/25','**PR:** '+pr,'**Head:** '+head,'**Session:** '+owner,
        '**Recipe:** '+(mode==='recipe'?'old':'current'),'**Outcome:** '+(failed || mode==='Blocked'?mode:'Pass'),
        '## Evidence',JSON.stringify(evidence)].join('\n')}
    }
    const result = runRegression(ctx,Buffer.from('pack'),head,false,create,launch)
    if(['Pass','Product failure','Blocked'].includes(mode)) assert.equal((await result)[0],'regression')
    else await assert.rejects(result)
    assert.ok(removed)
    const receipt = JSON.parse(readFileSync(join(root,'session-'+owner+'.json')))
    assert.equal(receipt.execution.cleaned,mode!=='cleanup')
  })
}

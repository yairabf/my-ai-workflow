import {ExternalRecovery} from './recovery-state.mjs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {openStore} from './store.mjs'
import {promptFor,regressionPrompt} from './private-role.mjs'
import {runRegression} from './private-regression.mjs'

const head = 'a'.repeat(40)
const check = {id:'smoke',command:'node test.js',expected:'ok'}
const pr = 'https://github.com/example/demo/pull/8'
for (const merged of [false,true]) for (const mode of ['failed setup','failed cleanup','second malformed','combined','runtime','missing setup','missing cleanup','wrong output','Pass','Product failure','Blocked','wrong head','missing command','cleanup','recipe','artifact']) {
  test((merged?'post-merge':'PR')+' regression: '+mode,async t=>{
    const root = mkdtempSync(join(tmpdir(),'ew-regression-'))
    t.after(()=>rmSync(root,{recursive:true,force:true}))
    const store = openStore(root,process.cwd(),true)
    const owner = randomUUID()
    const ctx = {owner,store,config:{image:'fixture',packRevision:'HEAD'},guard(){},settings:{deliveryConfirmed:true,recipe:{revision:'current',
      recipe:{runtime:mode==='runtime'?'Node 22':'Node 24',environment:'isolated',dependencies:'install',
        build:'build',readiness:'ready',fixtures:'seed',cleanup:'clean',requirements:[check]}}},mission:{repository:'example/demo',number:25,stage:'regression',delivery:[{pr}]}}
    const file = store.saveArtifact('fixture','approved')
    Object.assign(ctx.mission,{file,plans:[{approved:file}],candidates:[{reviews:[{file:store.saveArtifact('review','current review')}]}]})
    ctx.mission.delivery[0].file = store.saveArtifact('delivery','current delivery')
    let removed = false
    const create = ()=>({initialize(){},start(write){assert.equal(write,false)},revoke(){if(mode==='combined') throw Error('private-marker')},
      exec:cmd=>cmd.includes('node')?'v24\nLinux':mode==='wrong head'?'other':head,
      remove(){removed=true; if(mode==='cleanup'||mode==='combined') throw Error('cleanup failed')}})
    const launch = (_,space,execution)=>{
      if (mode==='combined') throw Error('private-marker')
      if (mode==='Pass') {
        const prompt = regressionPrompt(ctx,execution,merged)
        assert.match(prompt,/current review/)
        assert.match(prompt,/current delivery/)
        assert.ok(prompt.includes('"artifact":"'+head+'"'))
      }
      const failed = ['Product failure','failed setup','failed cleanup','second malformed'].includes(mode)
      const exit = failed?1:0
      const observed = failed?'failed':mode==='wrong output'?'unavailable':'ok'
      const observation = {sessionId:owner,sourceHead:head,finalHead:head,command:check.command,exit,output:observed+'\nprivate-marker'}
      for (const command of ['install','build','ready','seed']) {
        if(mode!=='missing setup'||command!=='seed') execution.commands.push({...observation,command,exit:mode==='failed setup'?1:0})
      }
      if(mode!=='missing command') execution.commands.push(observation)
      if(failed) execution.commands.push(observation)
      if(mode!=='missing cleanup') execution.commands.push({...observation,command:'clean',exit:mode==='failed cleanup'?1:0})
      const identity = {head,artifact:mode==='artifact'?'other':execution.artifact,environment:execution.environment}
      const evidence = {...identity,cleanCheckout:head,cleanup:{status:'Passed',actions:'none needed'},reason:'private-marker',blockedPhase:'fixtures',
        results:[{...identity,...check,observed,source:'Local',status:failed?'Failed':'Passed',exit,repeatExit:exit,reproduction:'twice'}]}
      if (mode==='second malformed') {
        ctx.settings.recipe.recipe.requirements.push({...check,id:'other'})
        evidence.results.push({...evidence.results[0],id:'other',repeatExit:'private-marker'})
      }
      return {modelEvidence:{selected:{model:'fixture',provider:'fixture'}},result:[
        'private-marker','https://github.com/example/demo/issues/25','**PR:** '+pr,'**Head:** '+head,'**Session:** '+owner,
        '**Recipe:** '+(mode==='recipe'?'old':'current'),'**Outcome:** '+(failed?'Product failure':mode==='Blocked'?mode:'Pass'),
        '## Evidence',JSON.stringify(evidence)].join('\n')}
    }
    const outage=new ExternalRecovery({outcome:'waiting',nextAttempt:11000},['fixture'])
    if (mode==='Pass') ctx.guard=()=>{
      assert.ok(removed)
      assert.equal(JSON.parse(readFileSync(join(root,'session-'+owner+'.json'))).privateValidated,true)
      throw outage
    }
    const result = runRegression(ctx,Buffer.from('pack'),head,merged,create,launch)
    if (mode==='Pass') {
      await assert.rejects(result,error=>error===outage)
      const resume=guard=>runRegression({...ctx,store:openStore(root,process.cwd(),true),
        owner:randomUUID(),cleanupOwners:[owner],guard},Buffer.from('pack'),head,merged,
        ()=>assert.fail('recreated the workspace'),()=>assert.fail('relaunched regression'))
      await assert.rejects(resume(()=>{throw outage}),error=>error===outage)
      let checked=false
      const [kind,document]=await resume(()=>{checked=true})
      assert.ok(checked)
      assert.equal(kind,'regression')
      assert.ok(document.includes('**Session:** '+owner))
    } else if(['Product failure','Blocked'].includes(mode)) assert.equal((await result)[0],'regression')
    else await assert.rejects(result)
    assert.ok(removed)
    const receipt = JSON.parse(readFileSync(join(root,'session-'+owner+'.json')))
    assert.equal(receipt.execution.cleaned,!['cleanup','combined'].includes(mode))
    if(mode==='Blocked') {
      const document = readFileSync(store.artifact(receipt.file),'utf8')
      assert.match(document,/could not verify fixtures/)
      assert.match(document,/outputDigest/)
    }
    if(mode==='Product failure' && !merged) {
      const candidate = ctx.mission.candidates[0]
      candidate.sha = head
      candidate.regression = [{head,file:receipt.file,outcome:mode,recipe:'current'}]
      Object.assign(ctx.mission,{stage:'repair',notes:[],ready:{file,base:'main'}})
      ctx.read = name=>readFileSync(store.artifact(name),'utf8')
      ctx.ready = '**Issue snapshot:** '+file
      const prompt = promptFor(ctx,'implement','repair',head)
      assert.ok(prompt.includes(JSON.stringify(check)))
      assert.ok(prompt.includes('Reproduced regression on '+head))
    }
    if(mode==='combined') {
      assert.equal(receipt.execution.failure,'run regression session')
      assert.deepEqual(receipt.execution.cleanupFailures,['revoke workspace','remove workspace'])
    }
    for (const name of readdirSync(root)) assert.doesNotMatch(readFileSync(join(root,name),'utf8'),/private-marker/)
  })
}

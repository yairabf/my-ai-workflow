import assert from 'node:assert/strict'
import { test } from 'node:test'
import { selectModel } from './pi-model.mjs'
const provider = 'openai-codex'
const requested = {provider, model:'gpt-6.2-sol'}
const catalog = (...ids) => ({success:true,data:{models: ids.map(id => ({provider,id}))}})
const selected = id => ({success:true,data:{provider,id}})

test('saved model is preferred, missing rank falls back within provider', async () => {
  for (const role of ['initiate','investigate','plan','implement','review','pr','regression','complete']) {
    const evidence = await selectModel(role, requested, async req => req.type === 'get_available_models'
      ? catalog('gpt-6.1-terra','gpt-6-luna') : selected(req.modelId))
    assert.deepEqual(evidence,{requested, selected:{provider,model:'gpt-6.1-terra'},fallback:true})
  }
  const normal = await selectModel('plan', requested, async req => req.type === 'get_available_models'
    ? catalog(requested.model) : selected(req.modelId))
  assert.equal(normal.fallback,false)
})

test('premium-only catalog and exhausted fallback fail before role prompt', async () => {
  await assert.rejects(selectModel('plan', requested, async req => {
    assert.equal(req.type, 'get_available_models')
    return catalog('gpt-6.2-astra')
  }), /No eligible model/)
  const attempts = []
  await assert.rejects(selectModel('implement', requested, async req => {
    if (req.type === 'get_available_models') return {success:false,error:'Unknown command'}
    attempts.push(req.modelId)
    return {success:false,error:'Model not found'}
  }), /No eligible model/)
  assert.deepEqual(attempts,['gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna'])
})

test('unexpected discovery and capability failures do not retry', async () => {
  await assert.rejects(selectModel('plan',requested,async () => ({success:false,error:'Internal error'})), /discovery failed/)
  await assert.rejects(selectModel('plan',requested,async req => req.type === 'get_available_models'
    ? catalog(requested.model) : {success:false,error:'Unknown command'}), /cannot enforce/)
})

test('launcher sends role input only after exact selection and records runtime actual identity', async t => {
  const { mkdtempSync, writeFileSync, rmSync, readFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { runPi } = await import('./pi-model.mjs')
  const dir = mkdtempSync(join(tmpdir(), 'ew-pi-model-'))
  t.after(() => rmSync(dir, {recursive:true,force:true}))
  const script = join(dir, 'runtime.mjs')
  const log = join(dir, 'calls')
  writeFileSync(script, `
import {createInterface} from 'node:readline'
import {appendFileSync} from 'node:fs'
const [log,mode] = process.argv.slice(2)
for await (const line of createInterface({input:process.stdin})) {
  const request = JSON.parse(line)
  appendFileSync(log,request.type+'\\n')
  const output = message => console.log(JSON.stringify(message))
  const reply = data => output({type:'response',id:request.id,success:true,data})
  if(request.type==='get_available_models') reply({models:[{provider:'openai-codex',id: mode === 'premium' ? 'gpt-6.2-astra' : 'gpt-6.1-terra'}]})
  if(request.type==='set_model') reply({provider:request.provider,id:request.modelId})
  if(request.type==='prompt') {
    reply({})
    output({type:'agent_end',messages:[{role:'assistant',provider:'openai-codex',stopReason:['failure','expired'].includes(mode)?'error':'stop',errorMessage:mode==='expired'?'401 token expired':'',content:[{type:'text',text:'completed'}],...(mode==='reported'?{responseModel:'runtime-reported-model'}:{})}]})
  }
}
`)
  const run = mode => runPi({binary:process.execPath,args:[script,log,mode],role:'implement',requested,prompt:'role work'})
  const fallback = await run('reported')
  assert.equal(fallback.result,'completed')
  assert.equal(fallback.modelEvidence.fallback,true)
  assert.deepEqual(fallback.modelEvidence.actual,{status:'reported',provider,model:'runtime-reported-model'})
  const unreported = await run('unreported')
  assert.deepEqual(unreported.modelEvidence.actual,{status:'unavailable'})
  await assert.rejects(run('premium'), /No eligible model/)
  await assert.rejects(run('failure'), /failed after launch/)
  await assert.rejects(run('expired'), {code:'pi_expired',message:/owner renewal/})
  assert.deepEqual(readFileSync(log,'utf8').trim().split('\n'),[
    'get_available_models','set_model','prompt',
    'get_available_models','set_model','prompt',
    'get_available_models',
    'get_available_models','set_model','prompt',
    'get_available_models','set_model','prompt',
  ])
})

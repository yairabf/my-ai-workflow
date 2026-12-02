import { test } from 'node:test'
import assert from 'node:assert/strict'
import { observeCI } from './regression-ci.mjs'

test('CI observations require configured successful exact-head run', () => {
  const repository = 'example/demo', head = 'a'.repeat(40)
  const url = 'https://github.com/example/demo/actions/runs/1'
  const view = {headSha:head,status:'completed',conclusion:'success',workflowName:'Verify',url,attempt:2}
  const evidence = {results:[{source:'CI',url}]}
  const run = overrides => (_,args) => args.includes('--json') ? JSON.stringify({...view,...overrides}) : 'job\tEW_REGRESSION {"id":"smoke","status":"Passed"}'
  assert.deepEqual(observeCI(repository,head,{ciWorkflow:'Verify'},evidence,run({})),[{id:'smoke',status:'Passed',url}])
  for (const change of [{headSha:'other'},{conclusion:'cancelled'},{workflowName:'Other'},{status:'in_progress'}])
    assert.deepEqual(observeCI(repository,head,{ciWorkflow:'Verify'},evidence,run(change)),[])
})

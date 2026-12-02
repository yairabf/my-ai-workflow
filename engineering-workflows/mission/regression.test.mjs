import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateRegressionEvidence } from './regression.mjs'

const head = 'a'.repeat(40)
const requirement = {id:'smoke', command:'node smoke.mjs', expected:'ready'}
const recipe = {requirements:[requirement]}
const result = {...requirement, head, artifact:head, environment:'Node 22', exit:0, status:'Passed', source:'Local', observed:'ready'}
const evidence = {head, artifact:head, environment:'Node 22', cleanCheckout:head, cleanup:{status:'Passed', actions:'Removed fixture'}, results:[result]}

test('complete exact-head evidence is required', () => {
  assert.doesNotThrow(() => validateRegressionEvidence(recipe,head,'Pass',evidence))
  for (const change of [{results:[]},{head:'b'.repeat(40)},{cleanCheckout:'other'},{cleanup:{status:'Blocked',actions:'failed'}}])
    assert.throws(() => validateRegressionEvidence(recipe,head,'Pass',{...evidence,...change}))
  for (const change of [{head:'other'},{artifact:'other'},{exit:1},{command:'other'},{source:'CI',conclusion:'SKIPPED'}])
    assert.throws(() => validateRegressionEvidence(recipe,head,'Pass',{...evidence,results:[{...result,...change}]}))
})

test('blocked and reproducible failure are distinct', () => {
  assert.doesNotThrow(() => validateRegressionEvidence(recipe,head,'Blocked',{...evidence,reason:'runtime unavailable'}))
  const failed = {...result,status:'Failed',exit:1,repeatExit:1,reproduction:'reran command, same error'}
  assert.doesNotThrow(() => validateRegressionEvidence(recipe,head,'Product failure',{...evidence,results:[failed]}))
  assert.throws(() => validateRegressionEvidence(recipe,head,'Product failure',evidence))
})

test('a successful CI conclusion and asserted equivalence alone are insufficient', () => {
  assert.throws(() => validateRegressionEvidence(recipe, head, 'Pass', {
    ...evidence, results:[{...result, source:'CI', url:'https://example.invalid/run/1', equivalence:'same environment', conclusion:'SUCCESS'}],
  }), /not independently corroborated/)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateRegressionEvidence } from './regression.mjs'

const head = 'a'.repeat(40)
const requirement = {id:'smoke', command:'node smoke.mjs', expected:'ready'}
const recipe = {requirements:[requirement]}
const result = {...requirement, head, artifact:head, environment:'Node 22', exit:0, status:'Passed', source:'Local', observed:'ready'}
const evidence = {head, artifact:head, environment:'Node 22', cleanCheckout:head, cleanup:{status:'Passed', actions:'Removed fixture'}, results:[result]}

const receipt = {head,artifact:head,environment:'Node 22',clean:true,cleaned:true,sessionId:'fixture-session',commands:[{command:requirement.command,sourceHead:head,finalHead:head,sessionId:'fixture-session',exit:0,output:'ready'}]}

test('complete exact-head evidence is required', () => {
  assert.doesNotThrow(() => validateRegressionEvidence(recipe,head,'Pass',evidence,receipt))
  for (const change of [{results:[]},{head:'b'.repeat(40)},{cleanCheckout:'other'},{cleanup:{status:'Blocked',actions:'failed'}}])
    assert.throws(() => validateRegressionEvidence(recipe,head,'Pass',{...evidence,...change}))
  for (const change of [{head:'other'},{artifact:'other'},{exit:1},{command:'other'},{source:'CI',conclusion:'SKIPPED'}])
    assert.throws(() => validateRegressionEvidence(recipe,head,'Pass',{...evidence,results:[{...result,...change}]}))
})

test('blocked and reproducible failure are distinct', () => {
  assert.doesNotThrow(() => validateRegressionEvidence(recipe,head,'Blocked',{...evidence,reason:'runtime unavailable'}))
  const failed = {...result,status:'Failed',exit:1,repeatExit:1,reproduction:'reran command, same error'}
  assert.doesNotThrow(() => validateRegressionEvidence(recipe,head,'Product failure',{...evidence,results:[failed]}, {...receipt,commands:[{command:requirement.command,sourceHead:head,finalHead:head,sessionId:'fixture-session',exit:1,output:'ready'},{command:requirement.command,sourceHead:head,finalHead:head,sessionId:'fixture-session',exit:1,output:'ready'}]}))
  assert.throws(() => validateRegressionEvidence(recipe,head,'Product failure',evidence))
})

test('a successful CI conclusion and asserted equivalence alone are insufficient', () => {
  assert.throws(() => validateRegressionEvidence(recipe, head, 'Pass', {
    ...evidence, results:[{...result, source:'CI', url:'https://example.invalid/run/1', equivalence:'same environment', conclusion:'SUCCESS'}],
  }), /not independently corroborated/)
})

test('trusted execution is required and CI must match every recorded field', () => {
  assert.throws(() => validateRegressionEvidence(recipe,head,'Pass',evidence), /not independently corroborated/)
  const ci = {...result,source:'CI',url:'https://github.com/example/demo/actions/runs/1'}
  const configured = {...recipe,ciWorkflow:'Verify'}
  const assessed = {...evidence,results:[ci]}
  const observed = {...receipt,ci:[ci]}
  assert.doesNotThrow(() => validateRegressionEvidence(configured,head,'Pass',assessed,observed))
  for (const change of [{head:'other'},{artifact:'other'},{environment:'other'},{status:'Skipped'},{command:'other'}])
    assert.throws(() => validateRegressionEvidence(configured,head,'Pass',assessed,{...observed,ci:[{...ci,...change}]}))
})

test('local observations must belong to the current session and unchanged source', () => {
  for (const change of [{sessionId:'other'}, {finalHead:'other'}, {output:'different'}, {exit:1}]) {
    assert.throws(() => validateRegressionEvidence(recipe,head,'Pass',evidence,{
      ...receipt,commands:[{...receipt.commands[0],...change}],
    }), /not independently corroborated/)
  }
  for (const change of [{commands:[]}, {cleaned:false}]) {
    assert.throws(() => validateRegressionEvidence(recipe,head,'Pass',evidence,{...receipt,...change}))
  }
})

test('source observations reject untracked and ignored inputs but permit external outputs', async t => {
  const {sourceIdentityCommand} = await import('../builder/role-session.mjs')
  const {execFileSync} = await import('node:child_process')
  const {mkdtempSync, mkdirSync, writeFileSync, rmSync} = await import('node:fs')
  const {tmpdir} = await import('node:os')
  const {join} = await import('node:path')
  const root = mkdtempSync(join(tmpdir(), 'ew-source-'))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  const cwd = join(root, 'source')
  mkdirSync(cwd)
  const git = (...args) => execFileSync('git', args, {cwd, encoding:'utf8'}).trim()
  git('init', '-q')
  writeFileSync(join(cwd, '.gitignore'), 'ignored\n')
  git('add', '.')
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture')
  const sha = git('rev-parse', 'HEAD')
  const identity = () => execFileSync('sh', ['-c', sourceIdentityCommand], {cwd, encoding:'utf8'}).trim()
  const assess = () => validateRegressionEvidence(recipe, sha, 'Pass', {...evidence,head:sha,artifact:sha,cleanCheckout:sha,results:[{...result,head:sha,artifact:sha}]}, {...receipt,head:sha,artifact:sha,commands:[{...receipt.commands[0],sourceHead:identity(),finalHead:identity()}]})
  writeFileSync(join(root, 'output'), 'ready')
  assert.doesNotThrow(assess)
  for (const name of ['untracked', 'ignored']) {
    writeFileSync(join(cwd,name), 'contamination')
    assert.throws(assess, /not independently corroborated/)
    rmSync(join(cwd,name))
  }
  assert.doesNotThrow(assess)
})

test('silent success requires exact empty trusted output and successful execution', () => {
  const silent = {...evidence, results:[{...result, observed:''}]}
  const observed = {...receipt, commands:[{...receipt.commands[0], output:''}]}
  assert.doesNotThrow(() => validateRegressionEvidence(recipe,head,'Pass',silent,observed))
  for (const [change, mismatch] of [[{output:'ready'}, 'output excerpt'], [{exit:1}, 'exit status'], [{command:'other'}, 'command mismatch'], [{sessionId:'other'}, 'execution identity']]) {
    assert.throws(() => validateRegressionEvidence(recipe,head,'Pass',silent,{...observed,commands:[{...observed.commands[0],...change}]}), new RegExp('requirement "smoke":.*'+mismatch))
  }
  assert.throws(() => validateRegressionEvidence(recipe,head,'Pass',silent), /receipt identity/)
})

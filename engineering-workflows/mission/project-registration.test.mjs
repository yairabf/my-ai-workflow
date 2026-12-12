import assert from 'node:assert/strict'
import {execFile, execFileSync} from 'node:child_process'
import {mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {projectServiceTools, serviceCall} from './service.mjs'
import {ticketCheckout} from '../builder-project.mjs'
import {install, sourceRoot, stampPath} from '../install.mjs'
import {proposedChoices} from '../.agents/skills/workflow-initiate/scripts/model-preferences.mjs'
import {saveChoices} from '../.agents/skills/workflow-initiate/scripts/model-settings.mjs'

const run = promisify(execFile)
const script = fileURLToPath(new URL('../mission-mcp.mjs', import.meta.url))
function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ew-register-')))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  const projectRoot = join(root, 'projects')
  mkdirSync(projectRoot)
  const config = {projectRoot, state:join(root,'ew-test','mission-state'), repository:'example/demo', projectId:42,
    runner:'runner', reader:'reader', writer:'writer', packRevision:execFileSync('git',['rev-parse','HEAD'],{cwd:sourceRoot,encoding:'utf8'}).trim()}
  const file = join(root,'service.json')
  writeFileSync(file, JSON.stringify(config))
  const bin = join(root,'bin')
  mkdirSync(bin)
  const path = process.env.PATH
  process.env.PATH = bin + ':' + path
  t.after(() => { process.env.PATH = path })
  writeFileSync(join(bin,'gh'), '#!/bin/sh\nif [ "$1" = api ]; then echo \'{"id":42,"full_name":"example/demo","default_branch":"main"}\'; else echo clone >> "' + root + '/clones"; git init -q "$4" && git -C "$4" remote add origin git@github.com:example/demo.git; fi\n', {mode:0o755})
  writeFileSync(join(bin,'pi'), '#!/bin/sh\nexit 0\n', {mode:0o755})
  function call(name, args={}) {
    const tool = projectServiceTools(config,true).find(t => t.name === name)
    return serviceCall(config,tool,args)
  }
  async function client() {
    const lines = [{id:1, method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'test',version:'1'}}},
      {method:'notifications/initialized'}, {id:2,method:'tools/call',params:{name:'register_project',arguments:{}}}]
    const child = run(process.execPath,[script,'--operator-service',file])
    child.child.stdin.end(lines.map(m => JSON.stringify({jsonrpc:'2.0', ...m})).join('\n')+'\n')
    const reply = JSON.parse((await child).stdout.trim().split('\n').at(-1)).result
    assert.ok(!reply.isError, JSON.stringify(reply))
    return reply.structuredContent
  }
  return {root, config, bin, call, client}
}

test('separate operator processes converge on one clone, preserve settings and reject conflicts', async t => {
  const {root, config, bin, client, call} = fixture(t)
  const [a,b] = await Promise.all([client(),client()])
  assert.deepEqual(a,b)
  assert.equal(readFileSync(join(root,'clones'),'utf8'),'clone\n')
  const checkout = a.checkout
  writeFileSync(join(checkout,'local'), 'keep')
  assert.match(call('register_project', {checkout}).dirtyPaths.join(), /local/)
  const nested = join(checkout,'nested')
  mkdirSync(nested)
  assert.throws(() => call('register_project',{checkout:nested}), /Conflicting checkout/)
  assert.throws(() => call('register_project',{checkout:root}), /inside/)
  symlinkSync(root,join(config.projectRoot,'escape'))
  assert.throws(() => call('register_project',{checkout:join(config.projectRoot,'escape')}))
  assert.ok(!projectServiceTools(config,false).some(tool => tool.name === 'register_project'))
  assert.ok(!projectServiceTools({...config,projectRoot:undefined},true).some(tool => tool.name === 'inspect_project'))
  const registry = join(root,'.workflow-registrations','42.json')
  const before = readFileSync(registry)
  execFileSync('git',['-C',checkout,'remote','set-url','origin','https://github.com/foreign/demo'])
  assert.throws(() => call('register_project'),/another repository/)
  assert.deepEqual(readFileSync(registry),before)
  assert.equal(readFileSync(join(checkout,'local'),'utf8'),'keep')
  writeFileSync(join(bin,'gh'),'#!/bin/sh\necho \'{"id":43,"full_name":"example/demo","default_branch":"main"}\'\n',{mode:0o755})
  assert.throws(() => call('register_project'),/identity/)
})

test('existing checkout is adopted in place and readiness identifies individual changes without repairs', t => {
  const {root, config, call, bin} = fixture(t)
  const checkout = join(config.projectRoot,'existing')
  execFileSync('git',['init','-q',checkout])
  execFileSync('git',['-C',checkout,'remote','add','origin','https://github.com/example/demo.git'])
  mkdirSync(join(checkout,'nested'))
  assert.throws(() => call('register_project',{checkout:join(checkout,'nested')}),/another repository/)
  assert.equal(call('register_project',{checkout}).checkout,checkout)
  assert.equal(ticketCheckout(root,{id:42,repository:config.repository}), checkout)
  install(checkout,config.packRevision)
  const choices = proposedChoices('openai',['gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna'])
  saveChoices(checkout,choices)
  const ref = '.agents/skills/workflow-initiate/references/preparation.md'
  const original = readFileSync(join(checkout,ref))
  writeFileSync(join(checkout,ref),'modified locally')
  writeFileSync(join(checkout,stampPath),'a'.repeat(40))
  const graphify = join(checkout,'.agents/skills/graphify')
  mkdirSync(join(graphify,'references'), {recursive:true})
  writeFileSync(join(graphify,'SKILL.md'),'---\nname: graphify\n---\n')
  writeFileSync(join(graphify,'references/extraction-spec.md'),'available')
  const report = call('inspect_project')
  for (const input of [ref, stampPath, 'plan model openai/' + choices.plan.model])
    assert.ok(report.execution.missing.some(gap => gap.input === input),input)
  assert.deepEqual(report.delivery.missing.map(g => g.input),['approved delivery settings and connection','regression recipe'])
  assert.deepEqual(call('inspect_project'),report)
  assert.match(report.execution.missing.find(gap => gap.input.endsWith('/graphify')).observed, /references\/query\.md/)
  writeFileSync(join(graphify,'references/query.md'),'available')
  assert.ok(call('inspect_project').execution.evidence.includes('.agents/skills/graphify'))
  assert.equal(readFileSync(join(checkout,ref),'utf8'),'modified locally')
  writeFileSync(join(checkout,ref), original)
  writeFileSync(join(checkout,stampPath),config.packRevision)
  assert.ok(call('inspect_project').execution.evidence.includes(ref))
  writeFileSync(join(bin,'git'),'#!/bin/sh\nexit 127\n',{mode:0o755})
  assert.match(call('inspect_project').execution.missing[0].input,/Git/)
  const file = join(root,'.workflow-registrations','42.json')
  writeFileSync(file,'{"version":999}')
  assert.throws(() => call('inspect_project'),/explicitly migrate/)
  assert.equal(readFileSync(file,'utf8'),'{"version":999}')
})

test('retry adopts a verified clone left before record publication and preserves an incomplete checkout', t => {
  const {root, config, call} = fixture(t)
  const checkout = join(config.projectRoot,'42')
  mkdirSync(checkout)
  writeFileSync(join(checkout,'existing'), 'operator data')
  assert.throws(() => call('register_project'), /usable Git checkout/)
  assert.equal(readFileSync(join(checkout,'existing'),'utf8'),'operator data')
  execFileSync('git',['init','-q',checkout])
  execFileSync('git',['-C',checkout,'remote','add','origin','ssh://git@github.com/example/demo.git'])
  assert.throws(() => call('register_project'), /Unfinished clone/)
  assert.equal(readFileSync(join(checkout,'existing'),'utf8'),'operator data')
  execFileSync('git',['-C',checkout,'-c','user.name=Test','-c','user.email=test@example.com','commit','--allow-empty','-qm','Fixture'])
  assert.equal(call('register_project').checkout, checkout)
  assert.throws(() => readFileSync(join(root,'clones')), {code:'ENOENT'})
})

test('an unborn leftover is reusable when GitHub confirms the upstream is empty', t => {
  const {config, bin, call} = fixture(t)
  const checkout = join(config.projectRoot, '42')
  execFileSync('git', ['init','-q',checkout])
  execFileSync('git', ['-C',checkout,'remote','add','origin','git@github.com:example/demo.git'])
  const gh = join(bin, 'gh')
  writeFileSync(gh, readFileSync(gh,'utf8').replace('if [', 'if [ "$4" = graphql ]; then echo true; exit; fi\nif ['))
  assert.equal(call('register_project').checkout, checkout)
})

test('inspection reports a changed default branch and registration detects local submodule edits', t => {
  const {root, bin, call} = fixture(t)
  const {checkout} = call('register_project')
  const sub = join(root, 'library')
  const git = (cwd, ...args) => execFileSync('git', ['-C',cwd,'-c','user.name=Test','-c','user.email=test@example.com', ...args], {stdio:'ignore'})
  execFileSync('git',['init','-q',sub])
  git(sub,'commit','--allow-empty','-qm','Library')
  git(checkout,'-c','protocol.file.allow=always','submodule','add',sub,'library')
  git(checkout,'commit','-qm','Track library')
  writeFileSync(join(checkout,'library','local'),'keep')
  assert.match(call('register_project').dirtyPaths.join(), /library/)
  const gh = join(bin,'gh')
  writeFileSync(gh,readFileSync(gh,'utf8').replace('"main"', '"trunk"'))
  assert.equal(call('register_project').observedDefaultBranch,'trunk')
  const report = call('inspect_project')
  assert.equal(report.observedDefaultBranch,'trunk')
  assert.ok(report.delivery.missing.some(item => item.input === 'GitHub default branch' && item.observed === 'trunk'))
})

test('post-fetch leftover requires checkout completion before automatic publication', t => {
  const {root, config, call} = fixture(t)
  const upstream = join(root, 'upstream')
  const checkout = join(config.projectRoot, '42')
  execFileSync('git', ['init','-q',upstream])
  writeFileSync(join(upstream,'tracked.txt'),'tracked')
  execFileSync('git', ['-C',upstream,'add','tracked.txt'])
  execFileSync('git', ['-C',upstream,'-c','user.name=Test','-c','user.email=test@example.com','commit','-qm','Fixture'])
  execFileSync('git', ['clone','--quiet','--no-checkout',upstream,checkout])
  execFileSync('git', ['-C',checkout,'remote','set-url','origin','git@github.com:example/demo.git'])
  assert.throws(() => call('register_project'), /Automatic recovery found tracked changes/)
  assert.throws(() => readFileSync(join(root,'.workflow-registrations','42.json')), {code:'ENOENT'})
  assert.throws(() => readFileSync(join(checkout,'tracked.txt')), {code:'ENOENT'})
  execFileSync('git', ['-C',checkout,'restore','--source=HEAD','--staged','--worktree','.'])
  assert.equal(call('register_project').checkout,checkout)
})

test('direct Pi readiness accepts the approved fallback and reports an empty eligible catalog', t => {
  const {config,bin,call} = fixture(t)
  const {checkout} = call('register_project')
  config.adapter = 'direct-docker-pi-planning'
  saveChoices(checkout,proposedChoices('openai-codex',['gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna']))
  const docker = join(bin,'docker')
  writeFileSync(docker,'#!/bin/sh\necho "openai-codex gpt-6.1-terra"\n',{mode:0o755})
  assert.ok(call('inspect_project').execution.evidence.includes('plan model openai-codex/gpt-6.1-terra'))
  writeFileSync(docker,'#!/bin/sh\necho "openai-codex unknown-model"\n')
  assert.ok(call('inspect_project').execution.missing.some(gap => gap.input === 'plan model openai-codex/gpt-6.2-sol'))
})

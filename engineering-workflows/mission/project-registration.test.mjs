import {createHash} from 'node:crypto'
import {prerequisites} from '../prerequisites.mjs'
import {saveApprovalSettings} from './approval-settings.mjs'
import {clientCall} from './client-access.mjs'
import {initializeProject} from './project-initialization.mjs'
import {saveDeliverySettings} from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import assert from 'node:assert/strict'
import {execFile, execFileSync} from 'node:child_process'
import {existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {promisify} from 'node:util'
import test from 'node:test'
import {fileURLToPath} from 'node:url'
import {projectServiceTools, serviceCall, tick} from './service.mjs'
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
  writeFileSync(join(bin,'docker'),'#!/bin/sh\n[ "$1 $2 $3" = "exec reader pi" ]\n',{mode:0o755})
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

test('direct Docker Pi readiness accepts the approved fallback and reports an empty eligible catalog', t => {
  const {config,bin,call} = fixture(t)
  const {checkout} = call('register_project')
  config.adapter = 'direct-docker-pi-planning'
  saveChoices(checkout,proposedChoices('openai-codex',['gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna']))
  const executable = join(bin,'docker')
  writeFileSync(executable,'#!/bin/sh\necho "openai-codex gpt-6.1-terra"\n',{mode:0o755})
  assert.ok(call('inspect_project').execution.evidence.includes('plan model openai-codex/gpt-6.1-terra'))
  writeFileSync(executable,'#!/bin/sh\necho "openai-codex unknown-model"\n')
  assert.ok(call('inspect_project').execution.missing.some(gap => gap.input === 'plan model openai-codex/gpt-6.2-sol'))
})

test('registered Pi readiness follows the configured reader when host and reader disagree', t => {
  const {config,bin,call} = fixture(t)
  const {checkout} = call('register_project')
  config.reader = 'custom-reader'
  saveChoices(checkout,proposedChoices('openai-codex',['gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna']))
  const host = join(bin,'pi')
  const docker = join(bin,'docker')
  writeFileSync(host,'#!/bin/sh\nexit 1\n')
  writeFileSync(docker,'#!/bin/sh\n[ "$1 $2 $3" = "exec custom-reader pi" ] || exit 1\necho "openai-codex gpt-6.1-terra"\n',{mode:0o755})
  const ready = call('inspect_project').execution
  assert.ok(ready.evidence.includes('pi'))
  assert.ok(ready.evidence.includes('plan model openai-codex/gpt-6.1-terra'))
  writeFileSync(host,'#!/bin/sh\necho "openai-codex gpt-6.2-sol"\n')
  writeFileSync(docker,'#!/bin/sh\nexit 1\n')
  const missing = call('inspect_project').execution.missing
  assert.ok(missing.some(gap => gap.input === 'pi'))
  assert.ok(missing.some(gap => gap.input === 'model discovery'))
})

test('registered project knowledge is classified from document contents without modifying the checkout', t => {
  const {call} = fixture(t)
  const {checkout} = call('register_project')
  const inspect = () => call('inspect_project').knowledge
  const empty = inspect()
  assert.equal(Object.keys(empty.areas).length,12)
  assert.ok(Object.values(empty.areas).every(area => area.status === 'missing'))
  const file = join(checkout,'handbook.md')
  writeFileSync(file,'## Audience\nOperators\n## Architecture\nTBD\n')
  const partial = inspect()
  assert.deepEqual(partial.areas.users,{status:'ready',paths:['handbook.md']})
  assert.equal(partial.areas.architecture.status,'incomplete')
  const complete = Object.keys(empty.areas).map(area =>
    '## '+area+'\n'+(area === 'stack' ? 'runtime = Node.js' : 'Established project '+area)
  ).join('\n')
  writeFileSync(file,complete)
  assert.equal(inspect().ready,true)
  writeFileSync(join(checkout,'deployment.md'),'## Stack\nruntime = Python\n')
  const conflicting = inspect()
  assert.deepEqual(conflicting.areas.stack,{status:'conflicting',paths:['deployment.md','handbook.md']})
  assert.deepEqual(inspect(),conflicting)
  assert.equal(readFileSync(file,'utf8'),complete)
})

test('operator preparation resumes saved answers and previews pinned templates offline', t => {
  const {call,config} = fixture(t)
  const {checkout} = call('register_project')
  assert.ok(!projectServiceTools(config,false).some(tool => tool.name === 'initialize_project'))
  const instructions = '# Existing instructions\nKeep project conventions.'
  writeFileSync(join(checkout,'AGENTS.md'),instructions)
  let progress = call('initialize_project')
  assert.equal(progress.source.version,'1.17.0')
  assert.equal(progress.source.revision,'4815081ef113aaebae829446c4ac526eebefb129')
  for (const gap of progress.questions) {
    const args = {area:gap.input,answer:'Confirmed '+gap.input,expectedRevision:progress.revision}
    progress = call('initialize_project',args)
    assert.deepEqual(call('initialize_project'),progress)
    assert.throws(() => call('initialize_project',args),/latest revision/)
  }
  assert.equal(progress.stage,'preview')
  assert.ok(!Object.hasOwn(progress.files,'AGENTS.md'))
  assert.match(progress.files['blueprint/context/project-overview.md'],/blueprint:source-hash [0-9a-f]{64}/)
  assert.match(progress.files['blueprint/build-plan.md'],/1\. Confirmed roadmap/)
  assert.equal(readFileSync(join(checkout,'AGENTS.md'),'utf8'),instructions)
})

test('publication retries recover the exact branch and PR and recheck current authority', t => {
  const {config,call,bin} = fixture(t)
  const registration = call('register_project')
  const {checkout} = registration
  writeFileSync(join(bin,'gh'),`#!/bin/sh
case "$*" in
  *".login"*) echo operator ;;
  *"/protection"*) echo '{}' ;;
  *"/rules/branches/"*) echo '[]' ;;
  *) echo '{"id":42,"full_name":"example/demo","default_branch":"main","permissions":{"push":true}}' ;;
esac
`,{mode:0o755})
  saveDeliverySettings(checkout,{remote:'origin',host:'github.com',repository:config.repository,account:'operator',connection:'cli',base:'main',ci:{mode:'blocking',checks:['Verify']},review:'advisory'})
  const git = (...args) => execFileSync('git',['-C',checkout,...args],{encoding:'utf8'}).trim()
  git('config','user.name','Fixture')
  git('config','user.email','fixture@example.com')
  writeFileSync(join(checkout,'guide.md'),'## Purpose\n\nTrack maintenance.\n')
  function advanceBase(message) {
    git('add','-A')
    git('commit','-qm',message)
    git('update-ref','refs/remotes/origin/main','HEAD')
    return git('rev-parse','HEAD')
  }
  let base = advanceBase('Partial project knowledge')
  const tree='b'.repeat(40),expected='c'.repeat(40),head='d'.repeat(40)
  let branch,pr,prWrites=0,refWrites=0
  const api=(_checkout,method,path) => {
    const route=path.slice(('repos/'+config.repository).length)
    if (method==='GET') {
      if (route==='/git/ref/heads/main') return {object:{sha:base}}
      if (route.startsWith('/git/ref/heads/')) return branch && {object:{sha:branch}}
      if (route==='/git/commits/'+base) return {tree:{sha:tree}}
      if (route==='/git/commits/'+head) return {tree:{sha:expected},parents:[{sha:base}]}
      if (route.startsWith('/git/trees/')) return {tree:[]}
      if (route === '/pulls/17') return pr
      if (route.startsWith('/pulls?')) return pr ? [pr] : []
    } else {
      if (route==='/git/trees') return {sha:expected}
      if (route==='/git/commits') return {sha:head}
      if (route==='/git/refs') {branch=head;refWrites++;throw Error('response lost')}
      if (route==='/pulls') {
        prWrites++
        pr={state:'open',number:17,base:{ref:'main',repo:{id:42}},head:{sha:head,repo:{id:42}}}
        throw Error('response lost')
      }
    }
    assert.fail(method+' '+route)
  }
  let preview = call('initialize_project')
  for (const {input} of preview.questions)
    preview = call('initialize_project',{area:input,answer:'Confirmed '+input,expectedRevision:preview.revision})
  assert.equal(preview.stage,'preview')
  const approve = proposal => initializeProject(config,{approveDigest:proposal.digest,expectedRevision:proposal.revision},undefined,api)
  const first = approve(preview)
  assert.equal(first.pr.number,17)
  const receipt = join(config.state,'project-initialization',String(config.projectId),'published-'+preview.revision+'.json')
  rmSync(receipt)
  assert.throws(() => initializeProject(config,{approveDigest:preview.digest,expectedRevision:preview.revision},
    () => ({...config,clientPermissions:[]}),api),{code:'denied'})
  assert.deepEqual(approve(preview),first)
  assert.deepEqual([refWrites,prWrites],[1,1])
  pr.state = 'closed'
  rmSync(receipt)
  const closed = approve(preview)
  assert.equal(closed.stage,'closed')
  assert.match(closed.action,/Reopen/)
  const inspect = () => initializeProject(config,{},undefined,api)
  assert.deepEqual(inspect(),closed)
  pr.state = 'open'
  assert.deepEqual(inspect(),first)
  pr.state = 'closed'
  pr.merged_at = '2026-12-13T00:00:00Z'
  assert.equal(inspect().stage,'merged')
  assert.deepEqual([refWrites,prWrites],[1,1])
  const decisions = join(checkout,'blueprint/initialization-decisions.md')
  mkdirSync(dirname(decisions),{recursive:true})
  writeFileSync(decisions,preview.files['blueprint/initialization-decisions.md'])
  base = advanceBase('Merge project decisions')
  assert.equal(call('initialize_project').stage,'runtime')
  rmSync(decisions)
  base = advanceBase('Remove project decisions')
  assert.throws(() => approve(preview),{code:'stale_revision'})
  const replacement = call('initialize_project')
  assert.equal(replacement.stage,'preview')
  assert.equal(replacement.baseCommit,base)
  assert.match(replacement.diff,/Confirmed roadmap/)
  assert.ok(replacement.revision > preview.revision)
  assert.notEqual(replacement.digest,preview.digest)
  assert.throws(() => approve(preview),{code:'stale_revision'})
  assert.deepEqual([refWrites,prWrites],[1,1])
  branch = pr = undefined
  assert.equal(approve(replacement).pr.digest,replacement.digest)
  assert.deepEqual([refWrites,prWrites],[2,2])
})

test('read-only planning resumes its admitted mission after authenticated runtime preparation while delivery is pending', t => {
  const {config,bin,call} = fixture(t)
  const {checkout} = call('register_project')
  Object.assign(config,{adapter:'direct-docker-pi-planning',image:'sha256:'+'a'.repeat(64),piImage:'sha256:'+'b'.repeat(64),authVolume:'test-pi'})
  const args = {repository:config.repository,issue:12,requestId:'prepare',markdown:'Inspect project documentation.'}
  mkdirSync(dirname(config.state),{recursive:true})
  const submit = () => clientCall(config,false,'submit_mission',args)
  const pending = submit()
  assert.equal(pending.stage,'blocked')
  let issueChecks = 0
  const tracker = {verifyIssue() { issueChecks++ }}
  tick(config,undefined,tracker)
  assert.equal(issueChecks,0)
  assert.throws(() => clientCall(config,false,'initialize_project',{}),{code:'denied'})
  install(checkout,config.packRevision)
  for (const skill of prerequisites) {
    const directory = join(checkout,skill.perHarness ? '.pi/skills' : '.agents/skills',skill.id)
    mkdirSync(directory,{recursive:true})
    writeFileSync(join(directory,'SKILL.md'),'---\nname: '+skill.id+'\n---\n')
    for (const file of skill.requiredFiles) {
      mkdirSync(dirname(join(directory,file)),{recursive:true})
      writeFileSync(join(directory,file),'fixture')
    }
  }
  const models = ['gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna']
  saveChoices(checkout,proposedChoices('openai-codex',models))
  writeFileSync(join(bin,'graphify'),'#!/bin/sh\nexit 0\n',{mode:0o755})
  writeFileSync(join(bin,'docker'),`#!/usr/bin/env node
const models = ${JSON.stringify(models)}
if (!process.argv.includes('rpc')) {
  console.log(models.map(id=>'openai-codex '+id).join('\\n'))
} else {
  require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
    const q=JSON.parse(line)
    const emit=data=>console.log(JSON.stringify(data))
    if(q.type==='get_available_models') emit({type:'response',id:q.id,success:true,data:{models:models.map(id=>({id,provider:'openai-codex'}))}})
    if(q.type==='set_model') emit({type:'response',id:q.id,success:true,data:{id:q.modelId,provider:q.provider}})
    if(q.type==='prompt') emit({type:'agent_end',messages:[{role:'assistant',content:[{type:'text',text:'OK'}]}]})
  })
}
`,{mode:0o755})
  execFileSync('git',['-C',checkout,'config','user.name','Fixture'])
  execFileSync('git',['-C',checkout,'config','user.email','fixture@example.com'])
  const areas = Object.keys(call('inspect_project').knowledge.areas)
  writeFileSync(join(checkout,'guide.md'),areas.map(area=>'## '+area+'\n\nConfirmed '+area).join('\n\n'))
  const runtime = call('initialize_project',{runtimeAction:'inspect'})
  assert.equal(runtime.readiness.execution.authenticatedSmokeTest,'unverified')
  assert.throws(()=>call('initialize_project',{runtimeAction:'confirm-execution',settingsDigest:'stale'}),/changed/)
  const confirmed = call('initialize_project',{runtimeAction:'confirm-execution',settingsDigest:runtime.settingsDigest})
  assert.equal(confirmed.readiness.execution.authenticatedSmokeTest,'verified')
  assert.equal(confirmed.readiness.delivery.ready,false)
  const git = (...args) => execFileSync('git',['-C',checkout,...args])
  git('commit','--allow-empty','-qm','Initial base')
  git('update-ref','refs/remotes/origin/main','HEAD')
  tick(config,undefined,tracker)
  assert.equal(issueChecks,0)
  git('add','guide.md')
  git('commit','-qm','Confirm project knowledge')
  git('update-ref','refs/remotes/origin/main','HEAD')
  const setAutomatic = plan => saveApprovalSettings({root:config.state},config.repository,{plan,merge:false},config.projectId)
  setAutomatic(true)
  tick(config,undefined,tracker)
  assert.equal(issueChecks,0)
  assert.equal(submit().stage,'blocked')
  setAutomatic(false)
  tick(config,undefined,{verifyIssue() { issueChecks++; setAutomatic(true) }})
  const stillWaiting = submit()
  assert.equal(stillWaiting.stage,'blocked')
  assert.equal(stillWaiting.missionId,pending.missionId)
  setAutomatic(false)
  tick(config,undefined,tracker)
  assert.equal(issueChecks,2)
  const resumed = submit()
  assert.equal(resumed.missionId,pending.missionId)
  assert.equal(resumed.issue,12)
  assert.ok(resumed.jobId)
})

test('existing confirmed plans produce a missing overview with the Blueprint source fingerprint', t => {
  const {config,call} = fixture(t)
  const {checkout} = call('register_project')
  const original = '# Project Plan\n\n## Problem\n\nTrack maintenance.\n\n## Deployment\n\nOffline workstation.\n'
  const build = '# Build Plan\n\n- [x] 1. **Inspect** - report open repairs\n'
  mkdirSync(join(checkout,'blueprint'))
  writeFileSync(join(checkout,'blueprint/project-plan.md'),original)
  writeFileSync(join(checkout,'blueprint/build-plan.md'),build)
  let result = call('initialize_project')
  const other = {...config,projectId:43}
  assert.throws(()=>clientCall(other,true,'initialize_project',{}),/Register the verified checkout/)
  const first = result.questions[0].input
  assert.throws(()=>call('initialize_project',{area:first,expectedRevision:0,answer:'api_key=abcdefghijklmnopqrstuvw'}),/credential material/)
  for (const gap of result.questions) result = call('initialize_project',{area:gap.input,answer:'Confirmed '+gap.input,expectedRevision:result.revision})
  const hash = createHash('sha256').update(original+'\0'+build.replace('[x]','[ ]')).digest('hex')
  assert.ok(result.files['blueprint/context/project-overview.md'].includes('<!-- blueprint:source-hash '+hash+' -->'))
  for (const file of ['blueprint/project-plan.md','blueprint/build-plan.md']) assert.ok(!Object.hasOwn(result.files,file))
  const approved = {approveDigest:result.digest,expectedRevision:result.revision}
  const directory = join(config.state,'project-initialization',String(config.projectId))
  const before = readdirSync(directory).sort()
  const marker = Buffer.from('synthetic:fixture-only').toString('base64')
  for (const header of ['Authorization: Basic ', 'proxy-AUTHORIZATION: Bearer ']) {
    writeFileSync(join(checkout,'blueprint/project-plan.md'),original+header+marker+'\n')
    for (const args of [{},approved]) {
      assert.throws(() => call('initialize_project',args), error =>
        /credential material/.test(error.message) && !error.message.includes(marker))
    }
    assert.deepEqual(readdirSync(directory).sort(),before)
    for (const file of before.filter(name => name.startsWith('preview-')))
      assert.equal(readFileSync(join(directory,file),'utf8').includes(marker),false)
  }
  writeFileSync(join(checkout,'blueprint/project-plan.md'),original+'Additional requirement.\n')
  assert.throws(()=>call('initialize_project',approved),{code:'stale_revision'})
  const refreshed = call('initialize_project')
  assert.notEqual(refreshed.digest,result.digest)
  assert.ok(refreshed.revision > result.revision)
  assert.throws(()=>clientCall({...config,clientPermissions:['read']},true,'initialize_project',{approveDigest:refreshed.digest,expectedRevision:refreshed.revision}),{code:'denied'})
})

test('delivery settings require current authority and digest and preserve model preferences', t => {
  const {call,config} = fixture(t)
  const {checkout} = call('register_project')
  const choices=proposedChoices('openai',['gpt-6.2-sol','gpt-6.1-terra','gpt-6-luna'])
  saveChoices(checkout,choices)
  const inspect=()=>call('initialize_project',{runtimeAction:'inspect'})
  const initial=inspect()
  const recipe={runtime:'node',dependencies:'none',build:'inapplicable',environment:'offline',readiness:'node --version',
    fixtures:'sample',cleanup:'temporary directory',ci:'local',requirements:[{id:'sample',command:'node check.mjs',expected:'exit 0'}]}
  const save={runtimeAction:'save-recipe',settingsDigest:initial.settingsDigest,value:recipe}
  assert.throws(()=>clientCall({...config,clientPermissions:['read']},true,'initialize_project',save),{code:'denied'})
  call('initialize_project',save)
  const after=inspect()
  assert.deepEqual(after.runtime.recipe.recipe,recipe)
  assert.deepEqual(after.runtime.models,initial.runtime.models)
  assert.notEqual(after.settingsDigest,initial.settingsDigest)
  assert.throws(()=>call('initialize_project',save),/changed/)
  assert.equal(after.readiness.delivery.ready,false)
})

test('adoption proposes only missing knowledge for a project with equivalent documentation', t => {
  const {call} = fixture(t)
  const {checkout} = call('register_project')
  writeFileSync(join(checkout,'handbook.md'),'# Handbook\n\n## Purpose\nTrack repairs.\n\n## Audience\nMechanics.\n')
  let result = call('initialize_project')
  assert.ok(result.questions.every(gap => !['purpose','users'].includes(gap.input)))
  for (const gap of result.questions) result = call('initialize_project',{area:gap.input,answer:'Confirmed '+gap.input,expectedRevision:result.revision})
  assert.deepEqual(Object.keys(result.files),['blueprint/initialization-decisions.md'])
  assert.ok(!result.files['blueprint/initialization-decisions.md'].includes('Track repairs.'))
})

test('an accepted roadmap survives an existing custom backlog and a missing project plan', t => {
  const {call} = fixture(t)
  const {checkout} = call('register_project')
  mkdirSync(join(checkout,'blueprint'))
  writeFileSync(join(checkout,'stack-a.md'),'## Stack\nruntime = Node\n')
  writeFileSync(join(checkout,'stack-b.md'),'## Stack\nruntime = Python\n')
  const backlog = '# Backlog\n\nPreserve custom sequencing.\n'
  writeFileSync(join(checkout,'blueprint/build-plan.md'),backlog)
  let proposal = call('initialize_project')
  const roadmap = 'Add inventory lookup. Done when an operator can find an item by code.'
  for (const gap of proposal.questions) {
    proposal = call('initialize_project',{expectedRevision:proposal.revision,area:gap.input,
      answer:gap.input === 'roadmap' ? roadmap : 'Confirmed '+gap.input})
  }
  for (const [path,body] of Object.entries(proposal.files)) {
    mkdirSync(dirname(join(checkout,path)),{recursive:true})
    writeFileSync(join(checkout,path),body)
  }
  assert.equal(readFileSync(join(checkout,'blueprint/build-plan.md'),'utf8'),backlog)
  assert.ok(readFileSync(join(checkout,'blueprint/project-plan.md'),'utf8').includes(roadmap))
  assert.equal(call('inspect_project').knowledge.areas.roadmap.status,'ready')
  assert.equal(call('inspect_project').knowledge.areas.stack.status,'ready')
})

test('a runtime decision leaves a later database conflict unresolved until its own decision is applied', t => {
  const {call} = fixture(t)
  const {checkout} = call('register_project')
  const guide = (file,runtime,database) => writeFileSync(join(checkout,file),
    '## Stack\nRuntime = '+runtime+'\n'+(database ? 'Database = '+database+'\n' : ''))
  guide('one.md','Node')
  guide('two.md','Python')
  const path = 'blueprint/initialization-decisions.md'
  mkdirSync(join(checkout,'blueprint'))
  let result = call('initialize_project')
  for (const gap of result.questions) result = call('initialize_project',{area:gap.input,expectedRevision:result.revision,
    answer:gap.conflict ? 'Node' : 'Confirmed '+gap.input})
  const first = result.files[path]
  writeFileSync(join(checkout,path),first)
  assert.equal(call('inspect_project').knowledge.areas.stack.status,'ready')
  guide('one.md','Node','PostgreSQL')
  guide('two.md','Python','SQLite')
  const knowledge = call('inspect_project').knowledge
  assert.equal(knowledge.ready,false)
  assert.equal(knowledge.areas.stack.status,'conflicting')
  result = call('initialize_project')
  const [database] = result.questions
  assert.equal(result.questions.length,1)
  assert.equal(database.conflict.key,'database')
  result = call('initialize_project',{area:database.input,answer:'PostgreSQL',expectedRevision:result.revision})
  assert.ok(result.files[path].startsWith(first))
  writeFileSync(join(checkout,path),result.files[path])
  assert.equal(call('inspect_project').knowledge.areas.stack.status,'ready')
  guide('two.md','Python','MySQL')
  assert.equal(call('inspect_project').knowledge.areas.stack.status,'conflicting')
})

test('sensitive conflicts stay out of inspection, initialization and stored preparation errors', t => {
  const {call,config} = fixture(t)
  const {checkout} = call('register_project')
  const markers = ['fixture-left','fixture-right','ghp_'+'synthetic'.repeat(4)]
  const basic = Buffer.from('synthetic:fixture-only').toString('base64')
  const writeGuide = (file,password,endpoint,header) => writeFileSync(join(checkout,file),
    '## Stack\nPassword = '+password+'\nEndpoint = '+endpoint+'\nHeader = '+header+'\n')
  writeGuide('one.md',markers[0],markers[2],'Basic '+basic)
  writeGuide('two.md',markers[1],'local','fixture-other-header')
  function assertSafe(value) {
    const text = JSON.stringify(value)
    for (const marker of [...markers,basic,'fixture-other-header']) assert.equal(text.includes(marker),false)
    assert.match(text,/one\.md/)
  }
  const inspect = () => clientCall(config,false,'inspect_project',{})
  const report = inspect()
  assertSafe(report)
  const questions = call('initialize_project').questions
  assertSafe(questions)
  const sensitive = questions.filter(gap => gap.conflict)
  assert.equal(sensitive.length,3)
  for (const gap of sensitive) assert.deepEqual(gap.conflict.options,[])
  const password = gaps => gaps.find(gap => gap.conflict?.key === 'password')
  markers.push('fixture-replacement')
  writeGuide('two.md',markers[3],'local','fixture-other-header')
  assert.notEqual(password(inspect().knowledge.missing).input,password(questions).input)

  const git = (...args) => execFileSync('git',['-C',checkout,...args])
  git('add','one.md','two.md')
  git('-c','user.name=Fixture','-c','user.email=fixture@example.com','commit','-qm','Fixture knowledge')
  git('update-ref','refs/remotes/origin/main','HEAD')
  mkdirSync(dirname(config.state),{recursive:true})
  const pending = clientCall(config,false,'submit_mission',{repository:config.repository,issue:12,
    requestId:'sensitive-conflict',markdown:'Inspect project documentation.'})
  assert.equal(pending.stage,'blocked')
  assertSafe(pending.blocker)
  tick(config)
  const errors = readdirSync(config.state).filter(path => /^intake-.*\.error\.json$/.test(path))
  assert.equal(errors.length,1)
  assertSafe(JSON.parse(readFileSync(join(config.state,errors[0]),'utf8')).message)
})

test('builder CLI opens an existing ticket with the default executor',t=>{
  const {root,bin,call}=fixture(t)
  const {checkout}=call('register_project')
  writeFileSync(join(bin,'gh'),'#!/bin/sh\ncase "$*" in\n' +
    '  *issues/7*) echo \'{"number":7,"html_url":"https://github.com/example/demo/issues/7","title":"Pilot","body":"Example"}\' ;;\n'+
    '  *) echo \'{"id":42,"full_name":"example/demo","default_branch":"main"}\' ;;\nesac\n')
  const builder=fileURLToPath(new URL('../builder-project.mjs',import.meta.url))
  const result=JSON.parse(execFileSync(process.execPath,[builder,root,'example/demo','7']))
  assert.equal(result.checkout,checkout)
  assert.equal(result.title,'Pilot')
})

test('registered readiness outage observes retry deadlines and stops after exhaustion',async t=>{
  const {config,bin,call,root}=fixture(t)
  call('register_project')
  config.adapter='direct-docker-pi-private'
  mkdirSync(dirname(config.state),{recursive:true})
  config.externalRetry={version:1,delaysSeconds:[1]}
  const submit=()=>clientCall(config,false,'submit_mission',{repository:config.repository,
    issue:7,requestId:'readiness',markdown:'Verify readiness.'})
  const log=join(root,'calls')
  writeFileSync(join(bin,'gh'),'#!/bin/sh\necho call >> "'+log+'"\necho "gh: unavailable (HTTP 504)" >&2\nexit 1\n')
  const {missionId}=submit()
  assert.equal(existsSync(log),false)
  const start=Date.now()
  let now=start
  t.mock.method(Date,'now',()=>now)
  const run=()=>tick(config,undefined,{verifyIssue(){assert.fail('readiness failed')}})
  const status=()=>clientCall(config,false,'mission_status',{missionId})
  await run()
  assert.equal(status().recovery.operation,'readiness')
  assert.equal(status().recovery.history.at(-1).operation,'readiness')
  assert.equal(status().recovery.nextRetryAt,start+1000)
  assert.equal(submit().missionId,missionId)
  now+=999
  await run()
  assert.equal(readFileSync(log,'utf8'),'call\n')
  now++
  await run()
  assert.equal(status().stage,'blocked')
  assert.equal(status().recovery.attempts,2)
  now+=60000
  assert.equal(submit().missionId,missionId)
  await run()
  assert.equal(readFileSync(log,'utf8'),'call\ncall\n')
  const blocked=status()
  clientCall(config,false,'retry_mission',{missionId,expectedRevision:blocked.revision,
    failureId:blocked.recovery.failureId})
  await run()
  assert.equal(status().recovery.nextRetryAt,now+1000)
  assert.equal(readFileSync(log,'utf8'),'call\ncall\ncall\n')
})

test('private execution inspection skips unbudgeted delivery probes on initialized checkouts',async t=>{
  const {inspectProject}=await import('./project-inspection.mjs')
  const {initializationDirectory}=await import('./initialization-runtime.mjs')
  const {config,call,bin,root}=fixture(t)
  const {checkout}=call('register_project')
  config.adapter='direct-docker-pi-private'
  mkdirSync(initializationDirectory(config),{recursive:true})
  saveDeliverySettings(checkout,{remote:'origin',host:'github.com',repository:config.repository,
    account:'operator',connection:'cli',base:'main',ci:{mode:'blocking',checks:['Verify']},review:'advisory'})
  const log=join(root,'untracked-probes')
  writeFileSync(join(bin,'gh'),'#!/bin/sh\necho call >> "'+log+'"\necho "gh: throttled (HTTP 429)" >&2\nexit 1\n')
  writeFileSync(join(bin,'docker'),'#!/bin/sh\nexit 0\n',{mode:0o755})
  let calls=0
  const execute=(bin,args,options)=>{
    if (bin!=='gh') return execFileSync(bin,args,options)
    calls++
    return JSON.stringify({id:42,full_name:config.repository,default_branch:'main'})
  }
  const report=inspectProject(config,{confirmation:false,missionBase:'upstream',execute})
  assert.equal(report.observedDefaultBranch,'main')
  assert.equal(calls,1)
  assert.equal(existsSync(log),false)
})

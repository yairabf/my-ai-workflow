import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import {configuration,tick as intakeTick} from './service.mjs'

const script = name => fileURLToPath(new URL('../' + name, import.meta.url))
const ticket = { repository: 'example/demo', issue: 7 }
const submission = { ...ticket, markdown: 'Inspect the fixture command.\r\nPreserve this instruction.' }
const request = (method, params, id) => ({ jsonrpc: '2.0', method, params, id })
const call = (name, args) => request('tools/call', { name, arguments: args }, 3)
const initialize = request('initialize', { protocolVersion: '2025-06-18', capabilities: {},
  clientInfo: { name: 'fixture', version: '1' } }, 1)

function fixture(t, scope = [], registered = false) {
  const root = mkdtempSync(join(tmpdir(), 'ew-mcp-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const state = join(root, ...(registered ? ['ew-fixture'] : []), 'mission-state')
  const config = join(root, 'registration.json')
  if (registered) mkdirSync(join(root, 'ew-fixture'))
  if (registered) writeFileSync(config, JSON.stringify({repository:ticket.repository, projectId:42, state,
    runner:'runner', writer:'writer', reader:'reader', packRevision:'a'.repeat(40)}))
  function session(...requests) {
    const lines = [initialize, request('notifications/initialized'), ...requests].map(msg => JSON.stringify(msg))
    return new Promise((resolve, reject) => {
      const child = execFile(process.execPath, [script('mission-mcp.mjs'), ...(registered ? ['--service', config] : ['--state', state, ...scope])], (err, stdout) => {
        if (err) return reject(err)
        try {
          const replies = stdout.trim().split('\n').map(line => JSON.parse(line))
          assert.deepEqual(replies.shift().result.capabilities, registered ? { tools: {}, resources:{subscribe:true} } : { tools: {} })
          resolve(replies)
        } catch (cause) { reject(cause) }
      })
      child.stdin.end(lines.join('\n') + '\n')
    })
  }
  async function tool(name, args) {
    const [reply] = await session(call(name, args))
    assert.deepEqual(JSON.parse(reply.result.content[0].text), reply.result.structuredContent)
    return reply.result
  }
  const verifyTicket=()=>intakeTick(configuration(config),undefined,{verifyIssue(issue){assert.equal(issue,ticket.issue)}})
  return { root, state, session, tool, verifyTicket }
}

test('discovers both tools and classifies protocol, input and store errors', async t => {
  const f = fixture(t)
  const [list, unknown] = await f.session(request('tools/list', {}, 2), call('approve', {}))
  assert.deepEqual(list.result.tools.map(t => t.name), ['submit_mission', 'mission_status'])
  assert.equal(unknown.error.code, -32602)
  const malformed = await f.session(request('tools/list', { cursor: 7 }, 4),
    call('mission_status', []), call('mission_status', null), call(7, {}))
  assert.equal(malformed.length, 4)
  for (const reply of malformed) assert.equal(reply.error.code, -32602)
  for (const args of [{ issue: 7 }, { repository: 'a/b' }, { state: '/private/path' }]) {
    assert.equal((await f.tool('mission_status', args)).structuredContent.code, 'invalid_input')
  }
  assert.equal((await f.tool('mission_status', {})).structuredContent.code, 'missing_mission')
  assert.equal(existsSync(f.state), false)
  for (const markdown of ['  ', '\ud800', null]) {
    assert.equal((await f.tool('submit_mission', { ...submission, markdown })).structuredContent.code, 'invalid_input')
  }
  writeFileSync(f.state, 'private fixture')
  const failed = await f.tool('mission_status', {})
  assert.equal(failed.isError, true)
  assert.equal(failed.structuredContent.code, 'internal_failure')
  assert.ok(!JSON.stringify(failed).includes(f.root))
})

test('concurrent client processes accept one distinct submission, replay after restart, and block another mission', async t => {
  const f = fixture(t)
  const requests = [submission, { ...submission, issue: 8 }]
  const replies = await Promise.all(requests.map(args => f.tool('submit_mission', args)))
  assert.deepEqual(replies.map(r => r.structuredContent.code ?? 'accepted').sort(), ['accepted', 'stale_revision'])
  const winner = requests[replies.findIndex(r => !r.isError)]
  assert.deepEqual((await f.tool('submit_mission', winner)).structuredContent, { revision: 1 })
  assert.equal((await f.tool('submit_mission', { ...winner, expectedRevision: 1 })).structuredContent.code, 'active_mission')
  assert.equal((await f.tool('mission_status', { ...ticket, issue: 9 })).structuredContent.code, 'missing_mission')
  const status = (await f.tool('mission_status', {})).structuredContent
  assert.equal(status.stage, 'preparation')
  assert.equal(status.revision, 1)
  assert.equal(status.issue, winner.issue)
  const output = execFileSync(process.execPath, [script('mission-controller.mjs'), '--state', f.state, 'status'], { encoding: 'utf8' })
  assert.match(output, /preparation · revision 1/)
})

test('separate builder run moves an MCP submission from preparation into the investigator packet', async t => {
  const f = fixture(t)
  assert.deepEqual((await f.tool('submit_mission', submission)).structuredContent, { revision: 1 })
  const stage = (op, payload) => execFileSync(process.execPath,
    [script('builder/stage.mjs'), op, f.root, ticket.repository, String(ticket.issue)],
    { encoding: 'utf8', input: payload && JSON.stringify(payload) })
  assert.equal(stage('resume').trim(), '')
  const checkout = join(f.root, 'checkout')
  execFileSync('git', ['init', '-q', '-b', 'main', checkout])
  const runDir = join(f.root, 'tickets', '42', '7', 'run-fixture')
  mkdirSync(runDir, { recursive: true })
  const url = 'https://github.com/example/demo/issues/7'
  const sessionId = '12345678-0000-4000-8000-000000000001'
  const preparation = 'Fresh preparation checked the catalog.'
  writeFileSync(join(runDir, 'initiate-session.json'), JSON.stringify({sessionId, document: preparation}))
  stage('ready', { id: 42, checkout, runDir, url })
  const packet = JSON.parse(stage('packet'))
  assert.equal(packet.kind, 'brief')
  assert.equal(packet.readonly, false)
  assert.equal(packet.scratch, true)
  assert.ok(packet.prompt.includes(preparation))
  assert.ok(packet.prompt.includes(sessionId))
  const handoff = {revision: packet.revision, document: 'Investigator handoff', sessionId: '12345678-0000-4000-8000-000000000002',
    modelEvidence: {requested: {provider:'openai-codex',model:'gpt-6.2-sol'}, selected:{provider:'openai-codex',model:'gpt-6.1-terra'}, fallback:true, actual:{status:'unavailable'}}}
  stage('capture', handoff)
  assert.equal(JSON.parse(stage('packet')).captured, handoff.document)
  const status = stage('operator', {command:'status'})
  assert.match(status, /Model evidence:/)
  assert.match(status, /"fallback":true/)
  assert.match(status, /"status":"unavailable"/)
  assert.throws(() => stage('capture', {...handoff, revision: packet.revision - 1}), /stale role handoff/)
  assert.ok(packet.prompt.includes(submission.markdown.replaceAll('\r\n', '\n')))
  assert.equal((await f.tool('mission_status', ticket)).structuredContent.stage, 'investigation')
  assert.deepEqual((await f.tool('submit_mission', submission)).structuredContent, { revision: 1 })
})

test('repository-scoped status session is read-only and rejects other repositories', async t => {
  const f = fixture(t, ['--status-repository', ticket.repository])
  const input = join(f.root, 'mission.md')
  writeFileSync(input, submission.markdown)
  execFileSync(process.execPath, [script('mission-controller.mjs'), '--state', f.state,
    'submit', ticket.repository, String(ticket.issue), input, '--at', '0'])
  const [list, denied] = await f.session(request('tools/list', {}, 2), call('submit_mission', submission))
  assert.deepEqual(list.result.tools.map(tool => tool.name), ['mission_status'])
  assert.equal(denied.error.code, -32602)
  assert.equal((await f.tool('mission_status', {repository: 'other/repo', issue: 7})).structuredContent.code, 'invalid_input')
  writeFileSync(join(f.state, 'failure-1.md'), 'Fixture failure')
  const status = (await f.tool('mission_status', ticket)).structuredContent
  assert.equal(status.revision, 1)
  assert.equal(status.lastFailure, 'Fixture failure')
  assert.deepEqual((await f.tool('mission_status', {})).structuredContent, status)
})


test('registered transport preserves start identity and conversation across sessions', async t => {
  const f = fixture(t, [], true)
  const [list, idle] = await f.session(request('tools/list', {}, 2),
    request('resources/read', {uri:'ew://mission/status'}, 4))
  assert.deepEqual(list.result.tools.map(tool => tool.name),
    ['submit_mission','mission_status','approve_plan','retry_mission','approve_merge','continue_repair','resolve_advisory','list_missions','get_mission_artifact'])
  assert.equal(JSON.parse(idle.result.contents[0].text).stage, 'idle')
  assert.ok(list.result.tools[0].inputSchema.required.includes('requestId'))
  assert.equal((await f.tool('submit_mission', submission)).structuredContent.code, 'invalid_input')
  const args = {...submission, requestId:'fixture-start', conversationId:'fixture-chat'}
  const first = await f.tool('submit_mission', args)
  assert.equal(first.isError, undefined)
  assert.deepEqual((await f.tool('submit_mission', args)).structuredContent, {...first.structuredContent, replay:true})
  assert.equal(first.structuredContent.jobId,null)
  f.verifyTicket()
  const status = (await f.tool('mission_status', ticket)).structuredContent
  assert.equal(status.jobId,'42-7-1')
  assert.deepEqual(status.conversationIds, ['fixture-chat'])
  assert.equal(status.activeRole, 'preparation')
  const [resource] = await f.session(request('resources/read', {uri:'ew://mission/status'}, 4))
  assert.equal(JSON.parse(resource.result.contents[0].text).jobId, status.jobId)
  assert.equal((await f.tool('submit_mission', {...args, markdown:'Different task'})).structuredContent.code, 'invalid_input')
})

test('concurrent registered clients reserve one plain task before tracker contact', async t => {
  const f=fixture(t,[],true)
  const task={repository:ticket.repository,markdown:'Check the fixture documentation.',requestId:'duplicate'}
  const replies=await Promise.all([f.tool('submit_mission',task),f.tool('submit_mission',task)])
  const [first,second]=replies.map(reply=>reply.structuredContent)
  assert.equal(first.stage,'admitted')
  assert.equal(first.jobId,null)
  assert.equal(first.missionId,second.missionId)
  assert.deepEqual([first.replay,second.replay].sort(),[false,true])
  assert.equal((await f.tool('submit_mission',{...task,requestId:'competitor'})).structuredContent.code,'active_mission')
  const {missions}=(await f.tool('list_missions',{stage:'admitted'})).structuredContent
  assert.deepEqual(missions.map(m=>m.missionId),[first.missionId])
  const [resource]=await f.session(request('resources/read',{uri:'ew://mission/'+first.missionId+'/status'},4))
  assert.equal(JSON.parse(resource.result.contents[0].text).stage,'admitted')
})

test('a connected client loses access when its trusted registration changes', async t => {
  const {spawn}=await import('node:child_process')
  const {readFileSync}=await import('node:fs')
  const {createInterface}=await import('node:readline')
  const f=fixture(t,[],true)
  const file=join(f.root,'registration.json')
  const registration=JSON.parse(readFileSync(file))
  const child=spawn(process.execPath,[script('mission-mcp.mjs'),'--service',file],{stdio:['pipe','pipe','inherit']})
  t.after(()=>child.kill())
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
  const send=message=>child.stdin.write(JSON.stringify(message)+'\n')
  const reply=async message=>{send(message);return JSON.parse((await lines.next()).value)}
  await reply(initialize)
  send(request('notifications/initialized'))
  const result=await reply(call('submit_mission',{...submission,requestId:'auth'}))
  f.verifyTicket()
  const {missionId}=result.result.structuredContent
  const uri='ew://mission/'+missionId+'/status'
  const resource=await reply(request('resources/read',{uri},4))
  const artifactId=JSON.parse(resource.result.contents[0].text).artifacts[0]
  const restrict=permissions=>writeFileSync(file,JSON.stringify({...registration,clientPermissions:permissions}))
  restrict(['submit'])
  for (const msg of [call('mission_status',{missionId}),call('get_mission_artifact',{missionId,artifactId}),
    request('resources/read',{uri},5),request('resources/subscribe',{uri},6),request('resources/list',{},7)]) {
    const response=await reply(msg)
    assert.ok(response.error || response.result?.isError)
    assert.ok(!JSON.stringify(response).includes(submission.markdown.split('\r')[0]))
  }
  restrict(['read'])
  const tools=await reply(request('tools/list',{},8))
  assert.deepEqual(tools.result.tools.map(tool=>tool.name),['mission_status','list_missions','get_mission_artifact'])
  const denied=await reply(call('approve_plan',{missionId,expectedRevision:1,plan:artifactId}))
  assert.equal(denied.result.isError,true)
  assert.equal(denied.result.structuredContent.code,'denied')
  const unknown=await reply(call('no_such_operation',{}))
  assert.equal(unknown.error.code,-32602)
  assert.equal(unknown.error.message,'Unknown tool.')
  writeFileSync(file,JSON.stringify({...registration,projectId:43}))
  assert.ok((await reply(request('resources/read',{uri},9))).error)
  child.stdin.end()
})

test('concurrent decisions consume one pending plan after an advance grant is revoked', async t=>{
  const {openStore,digest}=await import('./store.mjs')
  const {saveApprovalSettings}=await import('./approval-settings.mjs')
  const f=fixture(t,[],true)
  const store=openStore(f.state,process.cwd(),true)
  const settings=plan=>saveApprovalSettings(store,ticket.repository,{plan,merge:false},42)
  settings(true)
  const start=await f.tool('submit_mission',{...submission,requestId:'gate'})
  const {missionId}=start.structuredContent
  f.verifyTicket()
  const mission=store.read(1).mission
  const plan=store.saveArtifact('plan','# Plan\n\n**Decision:** Pending\n**Plan readiness:** Scoped and unambiguous\n')
  const brief=store.saveArtifact('brief','Investigation')
  Object.assign(mission,{stage:'approval',ready:{file:brief,base:'main',checkout:f.root},brief,plans:[{file:plan}]})
  store.save(2,digest('pending manual decision'),mission)
  settings(false)
  const status=(await f.tool('mission_status',{missionId})).structuredContent
  assert.equal(status.pendingDecision.kind,'plan')
  assert.equal(status.activeRole,null)
  const args={missionId,plan,expectedRevision:2}
  const wrong=await f.tool('approve_plan',{...args,plan:brief})
  assert.equal(wrong.structuredContent.code,'stale_revision')
  assert.equal(wrong.structuredContent.currentRevision,2)
  const replies=await Promise.all([f.tool('approve_plan',args),f.tool('approve_plan',args)])
  assert.ok(replies.some(r=>!r.isError))
  assert.equal(store.revisions()[0],3)
  const stale=await f.tool('approve_plan',args)
  assert.equal(stale.structuredContent.code,'stale_revision')
  assert.equal(stale.structuredContent.currentRevision,3)
  assert.equal(store.read(3).mission.stage,'implementation')
})

test('fresh supervisor ticks recover an acknowledged task through the registered tracker',async t=>{
  const {readFileSync}=await import('node:fs')
  const f=fixture(t,[],true)
  const fake=join(f.root,'docker')
  writeFileSync(fake,`#!/usr/bin/env node
const fs=require('node:fs')
const args=process.argv.slice(2)
if (args.includes('repos/example/demo')) console.log(JSON.stringify({id:42,full_name:'example/demo'}))
else if (args.includes('POST')) {
  const payload=JSON.parse(fs.readFileSync(0,'utf8'))
  fs.appendFileSync(process.env.TRACKER_POSTS,JSON.stringify({number:19,body:payload.body})+'\\n')
  process.exit(1)
} else if (args.includes('--paginate')) {
  console.log(JSON.stringify([fs.readFileSync(process.env.TRACKER_POSTS,'utf8').trim().split('\\n').map(JSON.parse)]))
} else process.exit(2)
`,{mode:0o700})
  const posts=join(f.root,'tracker.jsonl')
  const env={...process.env,PATH:f.root+':'+process.env.PATH,TRACKER_POSTS:posts}
  const tick=()=>execFileSync(process.execPath,[script('mission-service.mjs'),'tick',join(f.root,'registration.json')],{env})
  const task={repository:ticket.repository,markdown:'Check the fixture README.',requestId:'lost-response'}
  const {missionId}= (await f.tool('submit_mission',task)).structuredContent
  assert.equal(existsSync(posts),false)
  tick()
  const status=async ()=>(await f.tool('mission_status',{missionId})).structuredContent
  assert.equal((await status()).stage,'blocked')
  assert.equal((await f.tool('submit_mission',{...task,requestId:'competing'})).structuredContent.code,'active_mission')
  tick()
  const found=await status()
  assert.equal(found.jobId,'42-19-1')
  assert.equal(found.stage,'preparation')
  assert.equal(readFileSync(posts,'utf8').trim().split('\n').length,1)
  assert.equal((await f.tool('submit_mission',task)).structuredContent.missionId,missionId)
})

test('registered existing issue intake survives a tracker outage and releases a rejected ticket',async t=>{
  const f=fixture(t,[],true)
  const tracker=join(f.root,'docker')
  writeFileSync(tracker,`#!/bin/sh
case "$5" in
  repos/example/demo) echo '{"id":42,"full_name":"example/demo"}' ;;
  */issues/7) echo '{"number":7,"pull_request":{}}' ;;
  */issues/8) test "$AVAILABLE" = yes || exit 1
    echo '{"number":8,"html_url":"https://github.com/example/demo/issues/8"}' ;;
  *) exit 1 ;;
esac
`,{mode:0o700})
  const run=available=>execFileSync(process.execPath,[script('mission-service.mjs'),'tick',join(f.root,'registration.json')],
    {env:{...process.env,PATH:f.root+':'+process.env.PATH,AVAILABLE:available}})
  const submit=async issue=>(await f.tool('submit_mission',{...submission,issue,requestId:'issue-'+issue})).structuredContent
  const status=async missionId=>(await f.tool('mission_status',{missionId})).structuredContent
  const rejected=await submit(7)
  assert.equal(rejected.jobId,null)
  run('yes')
  assert.equal((await status(rejected.missionId)).stage,'blocked')
  assert.equal(existsSync(join(f.state,'mission-1.json')),false)
  const next=await submit(8)
  assert.equal(next.stage,'admitted')
  run('no')
  assert.equal((await status(next.missionId)).jobId,null)
  assert.equal((await submit(8)).missionId,next.missionId)
  run('yes')
  assert.equal((await status(next.missionId)).jobId,'42-8-1')
  assert.equal((await status(rejected.missionId)).jobId,null)
  const obsolete={missionId:next.missionId,expectedRevision:1}
  for (const [name,args] of [
    ['retry_mission',{failureId:'previous-failure'}],
    ['continue_repair',{head:'a'.repeat(40),blockerFile:'old',resolution:'Rechecked'}],
    ['resolve_advisory',{head:'b'.repeat(40),pr:'old',fingerprint:'c'.repeat(64),resolution:'Rechecked'}]
  ]) {
    const result=await f.tool(name,{...obsolete,...args})
    assert.equal(result.structuredContent.code,'stale_revision')
    assert.equal(result.structuredContent.currentRevision,1)
  }
  assert.equal((await f.tool('retry_mission',{...obsolete,failureId:''})).structuredContent.code,'invalid_input')
  const malformed=await f.tool('continue_repair',{...obsolete,head:'a'.repeat(40),blockerFile:'old',resolution:''})
  assert.equal(malformed.structuredContent.code,'invalid_input')
})

test('a subscription survives temporary catalog and artifact failures on the same connection',async t=>{
  const {spawn}=await import('node:child_process')
  const {readFileSync,utimesSync}=await import('node:fs')
  const {createInterface}=await import('node:readline')
  const {once}=await import('node:events')
  const {setTimeout:delay}=await import('node:timers/promises')
  const f=fixture(t,[],true)
  const accepted=(await f.tool('submit_mission',{...submission,requestId:'poll-recovery'})).structuredContent
  f.verifyTicket()
  const status=(await f.tool('mission_status',{missionId:accepted.missionId})).structuredContent
  const uri='ew://mission/'+accepted.missionId+'/status'
  const child=spawn(process.execPath,[script('mission-mcp.mjs'),'--service',join(f.root,'registration.json')])
  t.after(()=>child.kill())
  const lines=createInterface({input:child.stdout})
  const next=async()=>JSON.parse((await once(lines,'line',{signal:AbortSignal.timeout(12000)}))[0])
  const send=msg=>child.stdin.write(JSON.stringify(msg)+'\n')
  const reply=async msg=>{const response=next();send(msg);return response}
  await reply(initialize)
  send(request('notifications/initialized'))
  assert.deepEqual((await reply(request('resources/subscribe',{uri},4))).result,{})
  assert.equal((await next()).params.uri,uri)
  const revision=join(f.state,'mission-1.json')
  for (const file of [revision,join(f.state,status.artifacts[0])]) {
    const saved=readFileSync(file)
    writeFileSync(file,'temporarily unreadable')
    await delay(2500)
    writeFileSync(file,saved)
    const changed=new Date(Date.now()+1000)
    utimesSync(revision,changed,changed)
    const notification=await next()
    assert.equal(notification.method,'notifications/resources/updated')
    assert.equal(notification.params.uri,uri)
  }
  child.stdin.end()
})

test('a private project status subscription follows changes to the active mission overview',async t=>{
  const {spawn}=await import('node:child_process')
  const {once}=await import('node:events')
  const {createInterface}=await import('node:readline')
  const {claimTurn,executionQueue}=await import('./execution-queue.mjs')
  const {openStore}=await import('./store.mjs')
  const f=fixture(t,[],true)
  const file=join(f.root,'registration.json')
  writeFileSync(file,JSON.stringify({repository:ticket.repository,projectId:42,state:f.state,
    adapter:'direct-docker-pi-private',projectRoot:f.root,authVolume:'fixture',
    image:'sha256:'+'a'.repeat(64),piImage:'sha256:'+'b'.repeat(64),packRevision:'a'.repeat(40)}))
  const child=spawn(process.execPath,[script('mission-mcp.mjs'),'--service',file],{stdio:['pipe','pipe','inherit']})
  t.after(()=>child.kill())
  const lines=createInterface({input:child.stdout})
  const next=async()=>JSON.parse((await once(lines,'line',{signal:AbortSignal.timeout(8000)}))[0])
  const send=msg=>child.stdin.write(JSON.stringify(msg)+'\n')
  const reply=async msg=>{const response=next();send(msg);return response}
  await reply(initialize)
  send(request('notifications/initialized'))
  const uri='ew://mission/status'
  const read=async id=>JSON.parse((await reply(request('resources/read',{uri},id))).result.contents[0].text)
  const updated={jsonrpc:'2.0',method:'notifications/resources/updated',params:{uri}}
  const admit=async issue=>{
    const result=await f.tool('submit_mission',{...submission,issue,requestId:'overview-'+issue})
    assert.equal(result.isError,undefined)
    return result.structuredContent.missionId
  }
  const first=await admit(7)
  assert.equal((await read(4)).missionId,first)
  assert.deepEqual((await reply(request('resources/subscribe',{uri},5))).result,{})
  assert.deepEqual(await next(),updated)

  const overviewUpdate=next()
  const second=await admit(8)
  assert.deepEqual(await overviewUpdate,updated)
  const overview=await read(6)
  const positions=status=>status.missions.map(({issue,status:state,queuePosition})=>[issue,state,queuePosition]).sort()
  assert.deepEqual(overview.missions.map(row=>row.missionId).sort(),[first,second].sort())
  assert.deepEqual(positions(overview),[[7,'queued',1],[8,'queued',2]])

  const queueUpdate=next()
  const store=openStore(f.state,process.cwd(),false)
  const candidates=executionQueue(store).turns.map(({key,revision})=>({key,revision}))
  const claim=claimTurn(store,2,()=>candidates)
  assert.equal(claim.key,'intake-'+first.slice(2))
  assert.deepEqual(await queueUpdate,updated)
  assert.deepEqual(positions(await read(7)),[[7,'running',null],[8,'queued',1]])

  const individual=await reply(request('resources/read',{uri:'ew://mission/'+second+'/status'},8))
  assert.equal(JSON.parse(individual.result.contents[0].text).missionId,second)
  child.stdin.end()
})

test('supervisor retries preflight on the acknowledged task before creating one issue and job',async t=>{
  const {readFileSync,readdirSync}=await import('node:fs')
  const f=fixture(t,[],true)
  const posts=join(f.root,'posts')
  writeFileSync(join(f.root,'docker'),`#!/bin/sh
case "$5" in
  repos/example/demo)
    test "$AVAILABLE" = yes || exit 1
    echo '{"id":42,"full_name":"example/demo"}' ;;
  api)
    test "$2" = -i || exit 2
    cat >/dev/null
    echo POST >> "$POSTS"
    echo '{"number":23}' ;;
  *) exit 3 ;;
esac
`,{mode:0o700})
  const tick=available=>execFileSync(process.execPath,[script('mission-service.mjs'),'tick',join(f.root,'registration.json')],
    {env:{...process.env,PATH:f.root+':'+process.env.PATH,AVAILABLE:available,POSTS:posts}})
  const args={repository:ticket.repository,requestId:'preflight',markdown:'Check the instructions.'}
  const {missionId}=(await f.tool('submit_mission',args)).structuredContent
  const status=async ()=>(await f.tool('mission_status',{missionId})).structuredContent
  tick('no')
  assert.equal((await status()).stage,'blocked')
  assert.equal(existsSync(posts),false)
  assert.ok(!readdirSync(f.state).some(name=>name.startsWith('create-')))
  tick('yes')
  assert.equal((await status()).jobId,'42-23-1')
  const replay=(await f.tool('submit_mission',args)).structuredContent
  assert.equal(replay.missionId,missionId)
  assert.equal(replay.jobId,'42-23-1')
  assert.equal(readFileSync(posts,'utf8'),'POST\n')
  assert.deepEqual(readdirSync(f.state).filter(name=>/^mission-\d+\.json$/.test(name)),['mission-1.json'])
})

test('registered tool and resource status keep worker filesystem diagnostics in operator storage',async t=>{
  const {readFileSync}=await import('node:fs')
  const f=fixture(t,[],true)
  const {missionId}=(await f.tool('submit_mission',{...submission,requestId:'failure-privacy'})).structuredContent
  f.verifyTicket()
  const registered=configuration(join(f.root,'registration.json'))
  const path=join(f.root,'operator-only','private-input')
  const job=join(f.state,'job-42-7-1.json')
  writeFileSync(job,JSON.stringify({revision:1,failures:2}))
  intakeTick(registered,()=>readFileSync(path))
  const raw=JSON.parse(readFileSync(job,'utf8'))
  assert.ok(raw.error.includes(path))
  writeFileSync(join(f.state,'failure-1.md'),raw.error)
  const tool=await f.tool('mission_status',{missionId})
  const [resource]=await f.session(request('resources/read',{uri:'ew://mission/'+missionId+'/status'},8))
  for (const reply of [tool,resource]) assert.ok(!JSON.stringify(reply).includes(f.root))
  for (const status of [tool.structuredContent,JSON.parse(resource.result.contents[0].text)]) {
    assert.equal(status.worker.revision,1)
    assert.equal(status.worker.failureId,raw.failureId)
    assert.match(status.worker.error,/operator/)
    assert.equal(status.blocker,status.worker.error)
    assert.equal(status.pendingNotification,status.worker.error)
    assert.equal(status.lastFailure,status.worker.error)
  }
})

test('merge approval is visible to subscribers, reconnecting clients and update filters before dispatch',async t=>{
  const {spawn}=await import('node:child_process')
  const {once}=await import('node:events')
  const {createInterface}=await import('node:readline')
  const {openStore,digest}=await import('./store.mjs')
  const {saveRecipe}=await import('../.agents/skills/workflow-initiate/scripts/regression-settings.mjs')
  const {saveDeliverySettings}=await import('../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs')
  const f=fixture(t,[],true)
  execFileSync('git',['init','-q',f.root])
  const {missionId}=(await f.tool('submit_mission',{...submission,requestId:'merge-watch'})).structuredContent
  f.verifyTicket()
  const store=openStore(f.state,process.cwd(),false)
  const {mission}=store.read(1)
  const file=store.saveArtifact('fixture','Verified candidate')
  const head='a'.repeat(40), pr='https://github.com/example/demo/pull/8'
  const {revision:recipe}=saveRecipe(f.root,{runtime:'Node',dependencies:'none',build:'none',environment:'fixture',
    readiness:'none',fixtures:'isolated',cleanup:'remove fixture',ci:'none',requirements:[{id:'smoke',command:'node smoke.mjs',expected:'ready'}]})
  const policy={remote:'origin',host:'github.com',repository:ticket.repository,account:'owner',connection:'cli',base:'main',
    ci:{mode:'blocking',checks:['Verify']},review:'blocking'}
  saveDeliverySettings(f.root,policy)
  Object.assign(mission,{stage:'delivered',ready:{file,base:'main',checkout:f.root},brief:file,plans:[{file,approved:file}],
    candidates:[{file,evidence:file,sha:head,round:0,reviews:[{file,verdict:'Pass'}],
      regression:[{file,validated:true,corroborated:true,executionVersion:3,outcome:'Pass',recipe,head,pr}]}],
    delivery:[{file,head,pr,ci:'Passed',advisory:'Resolved',verificationEvidence:'c'.repeat(64)}]})
  store.save(2,digest('verified delivery'),mission)
  const get=async ()=>(await f.tool('mission_status',{missionId})).structuredContent
  const before=await get()
  const {evidenceId}=before.pendingDecision
  const uri='ew://mission/'+missionId+'/status'
  const child=spawn(process.execPath,[script('mission-mcp.mjs'),'--service',join(f.root,'registration.json')])
  t.after(()=>child.kill())
  const lines=createInterface({input:child.stdout})
  const next=async()=>JSON.parse((await once(lines,'line',{signal:AbortSignal.timeout(15000)}))[0])
  const send=msg=>child.stdin.write(JSON.stringify(msg)+'\n')
  const reply=async msg=>{const result=next();send(msg);return result}
  await reply(initialize)
  send(request('notifications/initialized'))
  await reply(request('resources/subscribe',{uri},4))
  assert.equal((await next()).params.uri,uri)
  const updatedSince=new Date(Date.parse(before.updatedAt)+1).toISOString()
  assert.deepEqual((await f.tool('list_missions',{updatedSince})).structuredContent.missions,[])
  const notification=next()
  const approve=()=>f.tool('approve_merge',{missionId,expectedRevision:2,head,evidenceId})
  assert.ok(!(await approve()).isError)
  assert.equal((await notification).params.uri,uri)
  const resource=await reply(request('resources/read',{uri},5))
  const after=await get()
  for(const status of [after,JSON.parse(resource.result.contents[0].text)]) {
    assert.equal(status.revision,2)
    assert.equal(status.pendingDecision,null)
    assert.equal(status.pendingNotification,null)
    assert.equal(status.mergeApproval.evidenceId,evidenceId)
    assert.equal(status.updatedAt,status.mergeApproval.approvedAt)
    assert.match(status.nextAction,/Awaiting builder/)
    assert.equal(status.completion,null)
  }
  const listed=(await f.tool('list_missions',{updatedSince})).structuredContent.missions
  assert.deepEqual(listed.map(m=>[m.missionId,m.updatedAt]),[[missionId,after.updatedAt]])
  assert.ok(!(await approve()).isError)
  assert.equal((await get()).updatedAt,after.updatedAt)
  saveDeliverySettings(f.root,{...policy,review:'advisory'})
  const changed=await get()
  assert.equal(changed.revision,2)
  assert.equal(changed.pendingDecision.kind,'merge')
  assert.notEqual(changed.pendingDecision.evidenceId,evidenceId)
  assert.equal(changed.mergeApproval,null)
  child.stdin.end()
})

test('fresh MCP clients identify separate GitHub reads during wait, exhaustion and recovery',async t=>{
  const {openStore,digest}=await import('./store.mjs')
  const {githubReadExecutor,runExternalRead}=await import('./recovery-state.mjs')
  const f=fixture(t,[],true)
  const file=join(f.root,'registration.json')
  writeFileSync(file,JSON.stringify({repository:ticket.repository,projectId:42,state:f.state,
    adapter:'direct-docker-pi-private',projectRoot:f.root,authVolume:'fixture',
    image:'sha256:'+'a'.repeat(64),piImage:'sha256:'+'b'.repeat(64),packRevision:'a'.repeat(40),
    externalRetry:{version:1,delaysSeconds:[60]}}))
  const config=configuration(file)
  const store=openStore(f.state,process.cwd(),true)
  const artifact=store.saveArtifact('fixture','approved')
  store.save(1,digest(artifact),{...ticket,number:7,projectId:42,startedRevision:1,stage:'implementation',
    file:artifact,ready:{file:artifact,base:'main',checkout:f.root},brief:artifact,notes:[],
    plans:[{file:artifact,approved:artifact}],candidates:[],delivery:[],round:0,failedRepairs:0})
  let now=Date.now(),calls=0
  t.mock.method(Date,'now',()=>now)
  const run=()=>intakeTick(config,undefined,{},async()=>{
    const read=githubReadExecutor(()=>{
      if (++calls<=2 || calls===4) throw Object.assign(new Error('private-marker'),{code:'ETIMEDOUT'})
      return '{}'
    },(operation,action,label)=>runExternalRead(store,[42,1,1,'implementation',operation],
      config.externalRetry,action,Date.now,label))
    read('gh',['pr','view','private-marker'])
    read('git',['ls-remote','private-marker'])
  })
  const status=async()=>{
    const result=await f.tool('mission_status',ticket)
    assert.ok(!result.isError,JSON.stringify(result))
    assert.doesNotMatch(JSON.stringify(result),/private-marker/)
    return result.structuredContent
  }
  await run()
  const waiting=await status()
  assert.equal(waiting.recovery.operation,'pr_view')
  assert.equal(waiting.recovery.state,'waiting_for_external_service')
  now+=60000
  await run()
  const blocked=await status()
  assert.equal(blocked.recovery.state,'blocked')
  assert.equal(blocked.recovery.operationId,waiting.recovery.operationId)
  assert.ok(blocked.recovery.intervention)
  const retry=await f.tool('retry_mission',{...ticket,expectedRevision:1,failureId:blocked.worker.failureId})
  assert.ok(!retry.isError,JSON.stringify(retry))
  await run()
  const branch=await status()
  assert.equal(branch.recovery.operation,'read_branch')
  assert.notEqual(branch.recovery.operationId,waiting.recovery.operationId)
  now+=60000
  await run()
  const recovered=await status()
  assert.deepEqual(recovered.recoveryHistory.map(item=>item.operation),['pr_view','read_branch'])
  assert.ok(recovered.recoveryHistory.every(item=>item.history.at(-1).outcome==='succeeded'))
})

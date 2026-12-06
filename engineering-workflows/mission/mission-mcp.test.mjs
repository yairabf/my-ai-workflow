import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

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
  return { root, state, session, tool }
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
    ['submit_mission','mission_status','approve_plan','retry_mission','approve_merge','continue_repair','resolve_advisory'])
  assert.equal(JSON.parse(idle.result.contents[0].text).stage, 'idle')
  assert.ok(list.result.tools[0].inputSchema.required.includes('requestId'))
  assert.equal((await f.tool('submit_mission', submission)).structuredContent.code, 'invalid_input')
  const args = {...submission, requestId:'fixture-start', conversationId:'fixture-chat'}
  const first = await f.tool('submit_mission', args)
  assert.equal(first.isError, undefined)
  assert.deepEqual((await f.tool('submit_mission', args)).structuredContent, {...first.structuredContent, replay:true})
  const status = (await f.tool('mission_status', ticket)).structuredContent
  assert.equal(status.jobId, first.structuredContent.jobId)
  assert.deepEqual(status.conversationIds, ['fixture-chat'])
  assert.equal(status.activeRole, 'preparation')
  const [resource] = await f.session(request('resources/read', {uri:'ew://mission/status'}, 4))
  assert.equal(JSON.parse(resource.result.contents[0].text).jobId, status.jobId)
  assert.equal((await f.tool('submit_mission', {...args, markdown:'Different task'})).structuredContent.code, 'invalid_input')
})

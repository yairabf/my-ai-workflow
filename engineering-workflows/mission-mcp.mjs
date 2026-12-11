import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { InputError } from './mission/store.mjs'
import { identity } from './mission/controller.mjs'
import { callTool, tools as localTools } from './mission/tools.mjs'

import {configuration,serviceCall,projectServiceTools} from './mission/service.mjs'
const [flag, input, ...extra] = process.argv.slice(2)
const service = ['--service','--operator-service'].includes(flag) ? configuration(input) : null
const state = service?.state ?? input
if ((!service && flag !== '--state') || !state || (service && extra.length) || (extra.length && (extra.length !== 2 || extra[0] !== '--status-repository'))) {
  console.error('Usage: node engineering-workflows/mission-mcp.mjs --state DIR [--status-repository OWNER/REPO]')
  process.exit(1)
}

const scope = extra.length ? identity(extra[1], 1).repository : null
const tools = service ? projectServiceTools(service, flag === '--operator-service') : scope ? localTools.filter(tool => tool.name === 'mission_status') : localTools

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const error = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } })
let phase = 'new'
const resource = {uri:'ew://mission/status',name:'Current project mission',mimeType:'application/json'}
let subscribed = false
let observed = null
function readStatus() {
  try { return serviceCall(service, localTools[1], {}) }
  catch(error) {
    if(error.code === 'missing_mission') return {stage:'idle'}
    throw error
  }
}
const timer = service && setInterval(() => {
  if (!subscribed || phase !== 'ready' || process.stdout.writableNeedDrain) return
  try {
    const status=readStatus()
    const revision=JSON.stringify([status.revision,status.pendingNotification,status.pendingDecision,status.verification,status.completion,status.blocker,status.activeRole,status.worker])
    if (observed !== revision) {
      process.stdout.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/resources/updated',params:{uri:resource.uri}})+'\n')
      observed=revision
    }
  } catch(error) { console.error('Status notification unavailable:',error.message) }
}, 2000)
timer?.unref?.()

function dispatch(line) {
  let message
  try { message = JSON.parse(line) }
  catch { return error(null, -32700, 'Invalid JSON.') }
  if (!object(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string' ||
      (message.id !== undefined && typeof message.id !== 'string' && !Number.isSafeInteger(message.id)))
    return error(null, -32600, 'Invalid request.')

  const { id, method, params } = message
  if (id === undefined) {
    if (method === 'notifications/initialized' && phase === 'initializing') phase = 'ready'
    return
  }
  if (params !== undefined && !object(params)) return error(id, -32602, 'Expected named parameters.')
  let result
  if (method === 'ping') result = {}
  else if (method === 'initialize') {
    if (phase !== 'new') return error(id, -32600, 'Session already initialized.')
    if (typeof params?.protocolVersion !== 'string' || !object(params.capabilities) ||
        typeof params.clientInfo?.name !== 'string' || typeof params.clientInfo?.version !== 'string')
      return error(id, -32602, 'Invalid initialization parameters.')
    phase = 'initializing'
    result = { protocolVersion: '2025-06-18', capabilities: service ? { tools: {}, resources:{subscribe:true} } : { tools: {} },
      serverInfo: { name: 'engineering-workflows-missions', version: '1' } }
  } else if (phase !== 'ready') return error(id, -32600, 'Initialize the session first.')
  else if (service && method === 'resources/list') result = {resources:[resource]}
  else if (service && ['resources/read','resources/subscribe','resources/unsubscribe'].includes(method)) {
    if (params?.uri !== resource.uri) return error(id,-32602,'Unknown project resource.')
    if (method === 'resources/read') {
      try { result={contents:[{uri:resource.uri,mimeType:resource.mimeType,text:JSON.stringify(readStatus())}]} }
      catch { return error(id,-32603,'Cannot read project status.') }
    } else {
      subscribed=method==='resources/subscribe'
      observed=null
      result={}
    }
  }
  else if (method === 'tools/list') {
    if (params?.cursor !== undefined && typeof params.cursor !== 'string')
      return error(id, -32602, 'Expected a string cursor.')
    result = { tools }
  } else if (method === 'tools/call') {
    if (typeof params?.name !== 'string' || (params.arguments !== undefined && !object(params.arguments)))
      return error(id, -32602, 'Expected a tool name and named arguments.')
    const tool = tools.find(entry => entry.name === params?.name)
    if (!tool) return error(id, -32602, 'Unknown tool.')
    let value
    try { value = service ? serviceCall(service,tool,params.arguments ?? {}) : callTool(state, tool, params.arguments === undefined ? {} : params.arguments, scope) }
    catch (cause) {
      const known = cause instanceof InputError && cause.code
      value = { code: known ? cause.code : 'internal_failure',
        message: known ? cause.message : 'Could not access valid mission state. Check the builder store.' }
      result = { isError: true }
    }
    result = { ...result, structuredContent: value, content: [{ type: 'text', text: JSON.stringify(value) }] }
  } else return error(id, -32601, 'Unknown method.')
  return { jsonrpc: '2.0', id, result }
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const reply = dispatch(line)
  if (reply && !process.stdout.write(JSON.stringify(reply) + '\n')) await once(process.stdout, 'drain')
}

import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { InputError } from './mission/store.mjs'
import { identity } from './mission/controller.mjs'
import { callTool, tools as localTools } from './mission/tools.mjs'

import {clientCall,endpoint,pollStatuses,registeredTools} from './mission/client-access.mjs'
import {configuration} from './mission/service.mjs'
const [flag, input, ...extra] = process.argv.slice(2)
const service = ['--service','--operator-service'].includes(flag) ? configuration(input) : null
const state = service?.state ?? input
if ((!service && flag !== '--state') || !state || (service && extra.length) || (extra.length && (extra.length !== 2 || extra[0] !== '--status-repository'))) {
  console.error('Usage: node engineering-workflows/mission-mcp.mjs --state DIR [--status-repository OWNER/REPO]')
  process.exit(1)
}

const scope = extra.length ? identity(extra[1], 1).repository : null
const operator = flag==='--operator-service'
const connection = () => endpoint(input,service,operator)
const local = scope ? localTools.filter(tool => tool.name === 'mission_status') : localTools

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const error = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } })
let phase = 'new'
const resource = {uri:'ew://mission/status',name:'Current project mission',mimeType:'application/json'}
const subscriptions = new Map()
function statusSelector(uri) {
  if (uri===resource.uri) return {}
  const match = typeof uri==='string' && /^ew:\/\/mission\/(m-[a-f0-9]{64})\/status$/.exec(uri)
  if (!match) throw new InputError('Unknown mission resource.','invalid_input')
  return {missionId:match[1]}
}
function readStatus(uri,read) {
  const selector=statusSelector(uri)
  try { return read ? read(selector) : clientCall(connection().config,operator,'mission_status',selector) }
  catch(error) {
    if(error.code === 'missing_mission' && uri===resource.uri) return {stage:'idle'}
    throw error
  }
}
const timer = service && setInterval(() => {
  if (phase !== 'ready' || !subscriptions.size || process.stdout.writableNeedDrain) return
  let read
  try { read=pollStatuses(connection().config,operator) }
  catch (cause) {
    if (cause.code==='denied') subscriptions.clear()
    return
  }
  for (const [uri,observed] of subscriptions) {
    try {
      const status=readStatus(uri,read)
      const statusKey=JSON.stringify(status.missions ?? [status.updatedAt,status.revision,status.stage,
        status.pendingNotification,status.pendingDecision,status.verification,status.completion,
        status.blocker,status.activeRole,status.worker])
      if (observed!==statusKey) {
        if (!connection().tools.some(tool=>tool.name==='mission_status')) { subscriptions.delete(uri); continue }
        process.stdout.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/resources/updated',params:{uri}})+'\n')
        subscriptions.set(uri,statusKey)
      }
    } catch (cause) {
      if (cause.code==='denied') subscriptions.delete(uri)
    }
  }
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
  else if (service && method==='resources/list') {
    const {missions}=clientCall(connection().config,operator,'list_missions',{})
    result={resources:[resource,...missions.map(m=>({uri:'ew://mission/'+m.missionId+'/status',name:m.missionId,mimeType:'application/json'}))]}
  } else if (service && ['resources/read','resources/subscribe','resources/unsubscribe'].includes(method)) {
    const uri=params?.uri
    const status=readStatus(uri)
    if (method==='resources/read') result={contents:[{uri,mimeType:resource.mimeType,text:JSON.stringify(status)}]}
    else {
      if (method==='resources/subscribe') subscriptions.set(uri,null)
      else subscriptions.delete(uri)
      result={}
    }
  }
  else if (method === 'tools/list') {
    if (params?.cursor !== undefined && typeof params.cursor !== 'string')
      return error(id, -32602, 'Expected a string cursor.')
    result = { tools:service ? connection().tools : local }
  } else if (method === 'tools/call') {
    if (typeof params?.name !== 'string' || (params.arguments !== undefined && !object(params.arguments)))
      return error(id, -32602, 'Expected a tool name and named arguments.')
    const tool = (service ? registeredTools(connection().config) : local).find(entry => entry.name === params?.name)
    if (!tool) return error(id, -32602, 'Unknown tool.')
    let value
    try { value = service ? clientCall(connection().config,operator,tool.name,params.arguments ?? {},()=>connection().config) : callTool(state, tool, params.arguments === undefined ? {} : params.arguments, scope) }
    catch (cause) {
      const known = cause instanceof InputError && cause.code
      value = { code: known ? cause.code : 'internal_failure',
        ...(known && cause.currentRevision!==undefined && {currentRevision:cause.currentRevision}),
        message: known ? cause.message : 'Could not access valid mission state. Check the builder store.' }
      result = { isError: true }
    }
    result = { ...result, structuredContent: value, content: [{ type: 'text', text: JSON.stringify(value) }] }
  } else return error(id, -32601, 'Unknown method.')
  return { jsonrpc: '2.0', id, result }
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let reply
  try { reply=dispatch(line) }
  catch {
    let id=null
    try { id=JSON.parse(line).id ?? null } catch {}
    reply=error(id,-32602,'Operation unavailable for this registered connection.')
  }
  if (reply && !process.stdout.write(JSON.stringify(reply) + '\n')) await once(process.stdout, 'drain')
}

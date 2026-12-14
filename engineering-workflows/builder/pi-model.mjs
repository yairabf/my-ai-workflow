import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { candidatesFor } from '../.agents/skills/workflow-initiate/scripts/model-preferences.mjs'

export async function selectModel(role, requested, rpc) {
  if (!requested) throw new Error('Configure model choices for ' + role + ' in Initiate, then resume.')
  const catalog = await rpc({type: 'get_available_models'})
  let available
  if (catalog.success) {
    if (!Array.isArray(catalog.data?.models)) throw new Error('Pi returned an invalid model catalog.')
    available = catalog.data.models.filter(model => model.provider === requested.provider).map(model => model.id)
  } else if (!/unknown command|not supported/i.test(catalog.error ?? '')) {
    throw new Error('Pi model discovery failed. Check the runtime sign-in and configuration.')
  }
  const models = candidatesFor(role, requested, available)
  for (const model of models) {
    const response = await rpc({type: 'set_model', provider: requested.provider, modelId: model})
    if (!response.success) {
      if (/model not found|not available|unavailable|not authorized/i.test(response.error ?? '')) continue
      throw new Error('Pi cannot enforce model selection for ' + role + '. Check runtime capabilities.')
    }
    if (response.data?.provider !== requested.provider || response.data?.id !== model)
      throw new Error('Pi did not confirm the exact selected model for ' + role + '.')
    return {requested, selected: {provider: requested.provider, model}, fallback: model !== requested.model}
  }
  throw new Error('No eligible model is available for ' + role + '. Sign in or change the project model choices, then resume.')
}

// Negotiate selection in the same runtime before sending any role inputs.
export async function runPi({binary, args, cwd, env, prompt, role, requested, sessionId, stdio = ['pipe', 'pipe', 'inherit']}) {
  const child = spawn(binary, [...args, '--mode', 'rpc'], {cwd, env, stdio})
  const lines = createInterface({input: child.stdout})
  const iterator = lines[Symbol.asyncIterator]()
  let id = 0
  const timeout = setTimeout(() => child.kill(), 600000)
  let startupError
  child.on('error', error => { startupError = error })
  child.stdin.on('error', () => {})
  async function receive() {
    const next = await iterator.next()
    if (next.done) throw new Error(startupError ? 'Cannot launch Pi.' : 'Pi ended before completing the role.')
    return JSON.parse(next.value)
  }
  async function rpc(command) {
    const request = String(++id)
    child.stdin.write(JSON.stringify({...command, id: request}) + '\n')
    while (true) {
      const message = await receive()
      if (message.type === 'response' && message.id === request) return message
    }
  }
  try {
    const evidence = await selectModel(role, requested, rpc)
    const request = String(++id)
    child.stdin.write(JSON.stringify({type: 'prompt', id: request, message: 'Trusted builder launcher evidence (verified before role work): ' + JSON.stringify({...evidence,sessionId}) + '\n\n' + prompt}) + '\n')
    let final
    while (true) {
      const event = await receive()
      if (event.type === 'response' && event.id === request && !event.success)
        throw new Error('Pi rejected the role prompt.')
      if (event.type === 'agent_end') {
        final = event.messages?.filter(message => message.role === 'assistant').at(-1)
        // Older Pi emits agent_end alone. Newer Pi reports willRetry and then
        // agent_settled, which includes any automatic retry or follow-up.
        if (event.willRetry !== undefined) continue
      } else if (event.type !== 'agent_settled') continue
      if (event.aborted) throw new Error('Pi role failed after launch; resume through the existing recovery path.')
      if (final?.stopReason === 'error' && /credential.*expired|token.*expired|authentication required|unauthorized|\b401\b/i.test(final.errorMessage ?? ''))
        throw Object.assign(new Error('Provider authentication requires owner renewal. Renew the configured Pi login and retry the same mission.'),{code:'pi_expired'})
      if (!final || ['error', 'aborted'].includes(final.stopReason)) throw new Error('Pi role failed after launch; resume through the existing recovery path.')
      const result = final.content?.filter(part => part.type === 'text').map(part => part.text).join('').trim()
      if (!result) throw new Error('Pi returned no successful role handoff.')
      return {result, modelEvidence: {...evidence, actual: final.responseModel ? {status: 'reported', provider: final.provider, model: final.responseModel} : {status: 'unavailable'}}}
    }
  } finally {
    clearTimeout(timeout)
    lines.close()
    child.kill()
  }
}

import {sourceIdentityCommand} from '../builder/role-session.mjs'
import {digest,publish,requireInput} from './store.mjs'
import {field,issueUrl,matchesTicket} from './transitions.mjs'
import {parseRegressionEvidence,validateRegressionEvidence} from './regression.mjs'
import {workspace} from './private-workspace.mjs'
import {regressionSession} from './private-role.mjs'

async function measure(ctx,pack,execution,merged,create,launch) {
  const space = create(ctx.config.image)
  execution.volume = space.volume
  const failures = execution.cleanupFailures = []
  let started = false, result
  let operation = 'initialize checkout'
  try {
    space.initialize(pack,execution.head,'verification')
    started = true
    operation = 'verify clean checkout'
    space.start(false)
    requireInput(space.exec(sourceIdentityCommand) === execution.head,'Expected a clean pinned checkout.')
    execution.clean = true
    operation = 'measure runtime'
    execution.runtime = space.exec('node --version && uname -sm')
    execution.environment = ctx.config.image+' '+execution.runtime.replaceAll('\n',' ')
    operation = 'run regression session'
    result = await launch(ctx,space,execution,merged)
  } catch (error) {
    execution.failure = operation
    throw error
  } finally {
    if (execution.cleanupProvider) failures.push('remove provider')
    if (started) {
      try { space.revoke(); execution.revoked = true }
      catch { failures.push('revoke workspace') }
    }
    try { space.remove() } catch { failures.push('remove workspace') }
    execution.cleaned = Boolean(execution.revoked && !failures.length)
  }
  requireInput(execution.cleaned,'Workspace cleanup failed.')
  return result
}

function checkCoverage(recipe,execution) {
  const {head,sessionId,runtime,environment} = execution
  const version = /^(?:node(?:\.js)?\s*)?v?(\d+(?:\.\d+){0,2})?$/i.exec(recipe.runtime.trim())
  const actual = runtime.split('\n')[0].replace(/^v/,'')
  requireInput(/^v?\d+(?:\.\d+){0,2}$/.test(actual) && version && (!version[1] || (actual+'.').startsWith(version[1]+'.')),
    'Verify the configured Node runtime.')
  const commands = execution.commands.filter(item=>item.sessionId === sessionId &&
    item.sourceHead === head && item.finalHead === head && item.exit === 0)
  let cursor = 0
  function phase(key) {
    const command = recipe[key]?.trim()
    if (/^(none|inapplicable|not applicable|n\/a)$/i.test(command)) return
    if (key === 'environment' && (/^(isolated|local checkout|offline)$/i.test(command) || command === environment)) return
    if (key === 'readiness' && ['clean','clean source','clean checkout'].includes(command) && execution.clean) return
    if (key === 'cleanup' && /^remove (workspace|checkout)$/i.test(command) && execution.cleaned) return
    const index = commands.findIndex((entry,i)=>i>=cursor && entry.command === command)
    requireInput(index>=0,'Missing verified '+key+' command.')
    cursor = index+1
  }
  for (const key of ['environment','dependencies','build','readiness','fixtures']) phase(key)
  const start = cursor
  for (const {command,expected} of recipe.requirements) {
    const index = commands.findIndex((item,i)=>i>=start && item.command === command &&
      (/^exit 0$/i.test(expected) || item.output.split(/\r?\n/).some(line=>line.trim() === expected)))
    requireInput(index>=0,'Missing passing command or expected output.')
    cursor = Math.max(cursor,index+1)
  }
  phase('cleanup')
}

// Build a new document from validated identities. Never persist free-form role
// prose, raw output, commands, or unexpected fields in the trusted receipt.
function handoff(ctx,receipt,outcome,evidence) {
  const {execution,recipe,sessionId} = receipt
  const {head,artifact,environment} = execution
  const results = outcome === 'Blocked' ? [] : evidence.results.map(item=>({
    requirement:ctx.settings.recipe.recipe.requirements.findIndex(r=>r.id===item.id)+1,
    commandDigest:digest(item.command),expectedDigest:digest(item.expected),observedDigest:digest(item.observed),
    exit:item.exit,status:item.status,...(item.status==='Failed'?{repeatExit:item.repeatExit}:{})
  }))
  const cleanup = {workspace:execution.cleaned,role:outcome==='Blocked'?'unverified':'Passed'}
  return [issueUrl(ctx.mission),'**PR:** '+ctx.mission.delivery.at(-1).pr,'**Head:** '+head,
    '**Recipe:** '+recipe,'**Session:** '+sessionId,'**Outcome:** '+outcome,'## Evidence',
    JSON.stringify({head,artifact,environment,packDigest:execution.packDigest,results,cleanup})].join('\n')
}

export async function runRegression(ctx,pack,head,merged=false,create=workspace,launch=regressionSession) {
  const {owner,store,mission,revision,settings} = ctx
  const execution = {head,artifact:head,packDigest:digest(pack),sessionId:owner,commands:[],cleaned:false}
  const receipt = {sessionId:owner,repository:mission.repository,number:mission.number,revision,
    stage:mission.stage,recipe:settings.recipe.revision,execution,merged,startedAt:new Date().toISOString()}
  try {
    requireInput(settings.deliveryConfirmed,'Confirm delivery before regression.')
    const {result,modelEvidence} = await measure(ctx,pack,execution,merged,create,launch)
    ctx.guard()
    matchesTicket(mission,result)
    const outcome = field(result,'Outcome')
    const selected = modelEvidence?.selected
    requireInput(selected?.model && selected.provider && field(result,'Head') === head &&
      field(result,'Recipe') === receipt.recipe && field(result,'Session') === owner &&
      field(result,'PR') === mission.delivery.at(-1).pr && ['Pass','Blocked','Product failure'].includes(outcome),
    'Regression session identity mismatch.')
    const evidence = parseRegressionEvidence(result)
    validateRegressionEvidence(settings.recipe.recipe,head,outcome,evidence,execution)
    if (outcome === 'Pass') checkCoverage(settings.recipe.recipe,execution)
    const document = handoff(ctx,receipt,outcome,evidence)
    receipt.modelEvidence = {selected:{model:selected.model,provider:selected.provider}}
    Object.assign(receipt,{outcome,privateValidated:true,file:store.saveArtifact('regression',document)})
    return ['regression',document]
  } catch (error) {
    execution.failure ??= execution.cleanupFailures?.length ? 'workspace cleanup' : 'validate regression evidence'
    const details = [execution.failure,...(execution.cleanupFailures ?? [])].join(', ')
    throw Object.assign(error,{privateAction:'Regression blocked. Check '+details+'.'})
  } finally {
    execution.commands = execution.commands.map(({command,exit,output,sourceHead,finalHead})=>({
      commandDigest:digest(command),outputDigest:digest(output),exit,cleanSource:sourceHead===head && finalHead===head}))
    receipt.finishedAt = new Date().toISOString()
    requireInput(publish(store.root,'session-'+owner+'.json',JSON.stringify(receipt)),'Duplicate regression session.')
  }
}

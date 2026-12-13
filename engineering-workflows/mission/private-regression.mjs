import {sourceIdentityCommand} from '../builder/role-session.mjs'
import {digest,publish,requireInput} from './store.mjs'
import {field,matchesTicket} from './transitions.mjs'
import {parseRegressionEvidence,validateRegressionEvidence} from './regression.mjs'
import {workspace} from './private-workspace.mjs'
import {regressionSession} from './private-role.mjs'

async function measure(ctx,pack,execution,merged,create,launch) {
  const space = create(ctx.config.image)
  execution.volume = space.volume
  try {
    space.initialize(pack,execution.head,'verification')
    try {
      space.start(false)
      requireInput(space.exec(sourceIdentityCommand) === execution.head,'Expected a clean pinned checkout.')
      execution.clean = true
      execution.runtime = space.exec('node --version && uname -sm')
      execution.environment = ctx.config.image+' '+execution.runtime.replaceAll('\n',' ')
      return await launch(ctx,space,execution,merged)
    } finally {
      space.revoke()
      execution.revoked = true
    }
  } finally {
    space.remove()
    execution.cleaned = Boolean(execution.revoked && !execution.cleanupProvider)
  }
}

export async function runRegression(ctx,pack,head,merged=false,create=workspace,launch=regressionSession) {
  const {owner,store,mission,revision,settings} = ctx
  const execution = {head,artifact:digest(pack),sessionId:owner,commands:[],cleaned:false}
  const receipt = {sessionId:owner,repository:mission.repository,number:mission.number,revision,
    stage:mission.stage,recipe:settings.recipe.revision,execution,merged,startedAt:new Date().toISOString()}
  try {
    const {result,modelEvidence} = await measure(ctx,pack,execution,merged,create,launch)
    ctx.guard()
    matchesTicket(mission,result)
    const outcome = field(result,'Outcome')
    requireInput(modelEvidence?.selected?.model && modelEvidence.selected.provider &&
      field(result,'Head') === head && field(result,'Recipe') === receipt.recipe &&
      field(result,'Session') === owner && field(result,'PR') === mission.delivery.at(-1).pr &&
      ['Pass','Blocked','Product failure'].includes(outcome),'Regression session identity mismatch.')
    const evidence = parseRegressionEvidence(result)
    validateRegressionEvidence(settings.recipe.recipe,head,outcome,evidence,execution)
    requireInput(evidence.results?.every(item=>item.source === 'Local') || outcome === 'Blocked',
      'Run all required checks locally.')
    Object.assign(receipt,{modelEvidence,outcome,file:store.saveArtifact('regression',result)})
    return ['regression',result]
  } catch (error) {
    throw Object.assign(error,{privateAction:'Regression blocked. Check the pinned source, recipe commands, observations and cleanup.'})
  } finally {
    receipt.finishedAt = new Date().toISOString()
    requireInput(publish(store.root,'session-'+owner+'.json',JSON.stringify(receipt)),'Duplicate regression session.')
  }
}

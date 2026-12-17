import {ExternalRecovery} from '../recovery-state.mjs'
import {prepareRuntime,initializationDirectory} from '../initialization-runtime.mjs'
import {saveRecipe} from '../../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'
import {clientCall} from '../client-access.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {existsSync,mkdirSync,mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {digest} from '../store.mjs'
import {tick} from '../service.mjs'
import {advanceDelivery} from '../private-completion.mjs'
import {runRegression} from '../private-regression.mjs'
import {saveApprovalSettings,captureApprovalSettings} from '../approval-settings.mjs'

export function measured(ctx,pack,head,merged,fail) {
  const cwd = mkdtempSync(join(ctx.store.root,'verification-'))
  const git = (args,input)=>execFileSync('git',args,{cwd,input,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim()
  const create = ()=>({
    initialize(bytes,sha) {
      git(['init','-q'])
      git(['index-pack','--stdin'],bytes)
      git(['checkout','-q','--detach',sha])
    },
    start(write){assert.equal(write,false)},revoke(){},remove(){rmSync(cwd,{recursive:true,force:true})},
    exec:cmd=>cmd.includes('node')?process.version:git(['rev-parse','HEAD'])})
  return runRegression(ctx,pack,head,merged,create,(_,space,execution)=>{
    const [check] = ctx.settings.recipe.recipe.requirements
    const observed = execFileSync('node',['-p',"require('fs').readFileSync('candidate','utf8')"],{cwd,encoding:'utf8'}).trim()
    if (fail === 'product') assert.notEqual(observed,check.expected)
    else assert.equal(observed,check.expected)
    if (merged) assert.equal(readFileSync(join(cwd,'intervening'),'utf8'),'present')
    const identity = {head,artifact:execution.artifact,environment:execution.environment}
    const invocation = {sessionId:ctx.owner,sourceHead:head,finalHead:head,command:check.command,exit:0,output:observed}
    execution.commands.push(invocation)
    if (fail === 'product') execution.commands.push({...invocation})

    const evidence = {...identity,cleanCheckout:head,cleanup:{actions:'fixture removed',status:'Passed'},
      reason:'fixture blocked',results:[{...check,...identity,observed,status:fail === 'product' ? 'Failed' : 'Passed',source:'Local',exit:0,
        ...(fail === 'product' && {repeatExit:0,reproduction:'Repeated the approved command'})}]}
    return {modelEvidence:{selected:{provider:'fixture',model:'test'}},result:[
      'https://github.com/example/demo/issues/25','**PR:** '+ctx.mission.delivery.at(-1).pr,
      '**Head:** '+head,'**Recipe:** '+ctx.settings.recipe.revision,'**Session:** '+ctx.owner,
      '**Outcome:** '+(fail === 'product'?'Product failure':fail?'Blocked':'Pass'),'## Evidence',JSON.stringify(evidence)].join('\n')}
  })
}

export function confirmedRuntime(store,repository,checkout) {
  const config = {state:store.root,projectRoot:checkout,projectId:101,repository}
  const report = {registration:{checkout},observedDefaultBranch:'main',delivery:{ready:true}}
  mkdirSync(initializationDirectory(config),{recursive:true})
  const {settingsDigest} = prepareRuntime(config,report)
  return prepareRuntime(config,report,'confirm-delivery',settingsDigest).runtime
}

export async function exerciseCompletion({ctx,execute,git,upstream,url}) {
  const {store,mission:{repository,ready:{checkout}}} = ctx
  const config = {state:store.root,repository,projectId:101,adapter:'direct-docker-pi-private',image:'offline'}
  ctx = {...ctx}
  const mission = structuredClone(ctx.mission)
  mission.approvalGrants = captureApprovalSettings(store,repository,101)
  const file = store.saveArtifact('fixture','offline')
  Object.assign(mission,{file,brief:file,failedRepairs:0})
  mission.ready.file = mission.plans[0].file = mission.candidates[0].file = file
  mission.candidates[0].round = 0
  const head = mission.candidates[0].sha
  store.save(1,digest('AT-09'),mission)
  const status = ()=>clientCall(config,false,'mission_status',{})
  const path = join(store.root,'job-101-25-1.json')
  let writes = 0, attempts = 0, mergeCommit, conflict = false, race = false
  let squashAllowed = true
  const deploy=ctx.settings.settings.completion?.mode === 'deployment-required'
  let healthy=false
  const remote = (bin,args,options)=>{
    if (bin==='gh' && args[1]?.includes('/deployments?')) {
      assert.ok(deploy)
      return JSON.stringify([{id:8,environment:'production',sha:mergeCommit,created_at:'2026-12-13T01:00:00Z'}])
    }
    if (bin==='gh' && args[1]?.includes('/deployments/8/statuses?'))
      return JSON.stringify([{id:10,state:'success',created_at:'2026-12-13T01:01:00Z'}])
    if (bin==='gh' && args[1]?.startsWith('repos/'+repository+'/commits/'+mergeCommit+'/check-runs?'))
      return JSON.stringify({total_count:1,check_runs:[{id:11,external_id:'deployment:8:status:10',app:{id:9},name:'Probe',head_sha:mergeCommit,
        status:'completed',conclusion:healthy?'success':'failure',started_at:'2026-12-13T01:02:00Z',completed_at:'2026-12-13T01:03:00Z'}]})
    if (bin==='gh' && args[1]==='repos/'+repository) {
      const repo = JSON.parse(execute(bin,args,options))
      return JSON.stringify({...repo,allow_squash_merge:squashAllowed})
    }
    if (bin==='git' && args.includes('fetch'))
      return execFileSync(bin,['fetch','--no-tags',checkout,mergeCommit],options)
    if (args.includes('PUT')) {
      writes++
      assert.ok(args.includes('sha='+head) && args.includes('merge_method=squash'))
      git('-c','user.name=Demo','-c','user.email=demo@example.test','merge','--squash',head)
      git('-c','user.name=Demo','-c','user.email=demo@example.test','commit','-m','Squash')
      mergeCommit = git('rev-parse','HEAD')
      throw Error('Lost response')
    }
    if (args[1]==='repos/'+repository+'/pulls/8') return JSON.stringify({
      html_url:url,state:mergeCommit?'closed':'open',mergeable:!conflict,mergeable_state:'clean',draft:false,
      head:{sha:race?upstream:head,repo:{id:101},ref:'workflow/issue-25'},base:{sha:upstream,repo:{id:101},ref:'main'},
      merged:!!mergeCommit,merged_at:'2026-12-13T00:00:00Z',merge_commit_sha:mergeCommit})
    return execute(bin,args,options)
  }
  let completeCalls=0,interrupt=false
  const summarize = (context,receipt,summary,role,save)=>{
    save('**PR:** '+summary.pr+'\n**Head:** '+summary.head)
    if (role==='complete') {
      completeCalls++
      interrupt=true
    }
  }
  const dispatch = (config,mission,store,revision,owner,owns)=>advanceDelivery({...ctx,config,mission,store,revision,owner,
    guard:()=>{
      assert.ok(owns())
      if (interrupt) {
        interrupt=false
        throw new ExternalRecovery({outcome:'waiting',nextAttempt:Date.now()+10000},[101,1,revision,'delivered','a'.repeat(64)])
      }
    },read:name=>readFileSync(store.artifact(name),'utf8')},summarize,remote,
  (context,pack,sha,merged=false)=>measured(context,pack,sha,merged,merged && ++attempts===1)).catch(error=>{ throw Object.assign(error,{roleBlocked:true}) })
  const step = async()=>{
    if (store.revisions()[0]>1) writeFileSync(path,JSON.stringify({...JSON.parse(readFileSync(path)),nextAttempt:0}))
    await tick(config,undefined,undefined,dispatch)
    return status()
  }
  const first = await step()
  assert.equal(first.stage,'delivered',JSON.stringify(first.worker))
  assert.equal(first.automaticMerge,true)
  saveApprovalSettings(store,repository,{plan:false,merge:false},101)
  const original = ctx.settings
  ctx.settings = confirmedRuntime(store,repository,checkout)
  assert.notEqual(ctx.settings.deliveryId,original.deliveryId)
  const revoked = await step()
  assert.equal(writes,0)
  assert.equal(revoked.pendingDecision?.head,head,JSON.stringify(revoked.worker))
  const before = revoked.pendingDecision
  saveRecipe(checkout,{...original.recipe.recipe,runtime:process.version})
  ctx.settings = confirmedRuntime(store,repository,checkout)
  const changed = await step()
  assert.equal(changed.stage,'regression',JSON.stringify(changed.worker))
  assert.equal(changed.pendingDecision,null)
  const after = await step()
  const summary = after.pendingDecision
  assert.equal(after.regression.recipe,ctx.settings.recipe.revision)
  assert.notEqual(summary.evidenceId,before.evidenceId)
  const decision = {repository,issue:25,head,expectedRevision:summary.revision,evidenceId:summary.evidenceId}
  const approve = args=>clientCall(config,false,'approve_merge',args)
  assert.throws(()=>clientCall({...config,clientPermissions:['read']},false,'approve_merge',decision),
    error=>error.code==='denied')
  assert.throws(()=>approve({...decision,expectedRevision:1}))
  assert.throws(()=>approve({...decision,head:upstream}))
  assert.throws(()=>approve({...decision,evidenceId:before.evidenceId}))
  assert.equal((await step()).pendingDecision.evidenceId,summary.evidenceId)
  approve(decision)
  const interrupted=await step()
  assert.equal(interrupted.worker.failures,0)
  assert.equal(completeCalls,1)
  assert.equal(writes,0)
  const retry = state=>clientCall(config,false,'retry_mission',{repository,issue:25,expectedRevision:summary.revision,failureId:state.worker.failureId})
  conflict = true
  retry(await step())
  conflict = false
  race = true
  retry(await step())
  race = false
  for (const permission of [false,undefined]) {
    squashAllowed = permission
    const denied = await step()
    assert.match(denied.blocker,/permits squash merges/)
    assert.equal(denied.prUrl,url)
    assert.equal(writes,0)
    assert.equal(existsSync(join(store.root,'private-merge-'+mission.startedRevision+'.json')),false)
    retry(denied)
  }
  squashAllowed = true
  assert.equal(writes,0)
  const competingMerge = join(store.root,'merge-project-'+config.projectId+'.lock')
  mkdirSync(competingMerge)
  try {
    const waiting = await step()
    assert.equal(waiting.stage,'delivered')
    assert.equal(writes,0)
  } finally { rmSync(competingMerge,{recursive:true}) }
  const pending = await step()
  assert.equal(completeCalls,1)
  assert.equal(pending.stage,'merged_pending_verification',JSON.stringify(pending.worker))
  assert.notEqual(mergeCommit,head)
  assert.equal(pending.mergeCommit,mergeCommit)
  assert.throws(()=>approve(decision))
  const confirmed = ctx.settings.recipe
  ctx.settings.recipe = {...confirmed,revision:'unconfirmed'}
  ctx.settings.deliveryConfirmed = false
  const unconfirmed = await step()
  assert.equal(unconfirmed.stage,'merged_verification_failed')
  assert.equal(unconfirmed.mergeReceipt,pending.mergeReceipt)
  assert.equal(attempts,0)
  ctx.settings.recipe = confirmed
  ctx.settings.deliveryConfirmed = true
  retry(unconfirmed)
  const failed = await step()
  assert.equal(failed.stage,'merged_verification_failed',JSON.stringify(failed.worker))
  assert.equal(failed.mergeReceipt,pending.mergeReceipt)
  assert.equal(failed.completion,null)
  retry(failed)
  if (deploy) {
    const blocked=await step()
    assert.equal(blocked.stage,'merged_deployment_blocked',JSON.stringify(blocked.worker))
    assert.equal(blocked.completion,null)
    assert.equal(blocked.mergeCommit,mergeCommit)
    assert.equal(writes,1)
    healthy=true
    retry(blocked)
  }
  const verified = await step()
  assert.equal(verified.verification.postMerge,'verified',JSON.stringify(verified.worker))
  assert.equal(verified.completion.head,head)
  assert.equal(verified.completion.mergeCommit,mergeCommit)
  assert.equal(verified.mergeReceipt,pending.mergeReceipt)
  assert.ok(verified.artifacts.includes(failed.verification.failure))
  const {execution} = JSON.parse(verified.completion.markdown)
  const artifact = clientCall(config,false,'get_mission_artifact',{missionId:verified.missionId,artifactId:execution})
  assert.equal(JSON.parse(artifact.markdown).execution.cleaned,true)
  if (deploy) assert.equal(JSON.parse(verified.completion.markdown).deployment.checkId,11)
  assert.equal(attempts,deploy?3:2)
  assert.equal(writes,1)
  saveRecipe(checkout,original.recipe.recipe)
  git('checkout','--detach',upstream)
}

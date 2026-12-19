import { requireNative } from './external-restriction.mjs'
import {isDeepStrictEqual} from 'node:util'
import {ExternalRecovery} from './recovery-state.mjs'
import {field} from './transitions.mjs'
import {currentRegression} from './regression.mjs'
import {runRegression} from './private-regression.mjs'
import {deliveryHandoff,publicationEnvironment,runPrivateDelivery} from './private-delivery.mjs'
import {digest,publish,requireInput} from './store.mjs'
import {mergeSummary,savedMergeApproval} from './merge-decision.mjs'
import {effectiveApproval,withApprovalLock} from './approval-settings.mjs'
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync,readdirSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {requireNoUncertainResolution} from '../builder/thread-resolution.mjs'
import {acquireProcessLock} from './process-lock.mjs'
import {snapshot} from './private-workspace.mjs'

export async function advanceDelivery(ctx,summarize,execute,regress=runRegression) {
  const {mission,settings,guard} = ctx
  requireNative(mission,ctx.store)
  const state = mergeState(ctx.store,mission)
  if (state) {
    if (state.merge) return verifyMerged(ctx,state,regress,execute)
    try { return reconcile(ctx,state.intent,execute) }
    catch (error) {
      throw Object.assign(error,{privateAction:'Unconfirmed merge request. Reconcile the exact remote PR before continuing.'})
    }
  }
  const refresh = callback => runPrivateDelivery(ctx,(file,result,save)=>summarize(ctx,file,result,'pr',save),execute,callback)
  if (mission.stage === 'delivery') {
    const prior = mission.delivery.at(-1)
    const published = prior?.receipt && prior.head === mission.candidates.at(-1)?.sha && !prior.changed
    return refresh(published ? ()=>null : undefined)
  }
  const candidate = mission.candidates.at(-1)
  const delivery = mission.delivery.at(-1)
  requireInput(settings.recipe?.recipe && candidate?.reviews.at(-1)?.verdict === 'Pass' &&
    delivery?.receipt && !delivery.changed && delivery.head === candidate.sha && delivery.outcome === 'ready',
    'Refresh the reviewed PR, delivery and recipe before regression.')
  let subject
  const change = await refresh(current=>{ subject = current })
  if (change) return change
  requireInput(subject?.result.outcome === 'ready' && subject.result.pr === delivery.pr,
    'Refresh the current passing delivery.')
  const summary = mergeSummary(mission,ctx.revision,true)
  if (summary) {
    const authority = authorityFor(ctx,summary)
    if (!authority) return null
    const handoff = await prepareComplete(ctx,summarize,summary,authority,subject.liveBase)
    guard()
    return mergeAfterRefresh(ctx,refresh,summary,authority,handoff)
  }
  requireInput(mission.stage === 'regression' || !currentRegression(mission),
    'Refresh the installed merge gate before completion.')
  const payload = await regress(ctx,subject.pack,candidate.sha)
  guard()
  return refresh(()=>payload)
}

export function mergeAfterRefresh(ctx,refresh,summary,authority,handoff) {
  requireNative(ctx.mission,ctx.store)
  return withMergeGuard(ctx,()=>refresh(current=>requestMerge(ctx,current,summary,authority,handoff)))
}

async function withMergeGuard({store,mission},effect) {
  const lock = join(store.root,'merge-project-'+mission.projectId+'.lock')
  const release = acquireProcessLock(lock)
  if (!release) return null
  try { return await effect() }
  finally { release() }
}

export function authorityFor(ctx,summary) {
  const {mission,store,revision} = ctx
  requireInput(summary && store.revisions()[0] === revision &&
    isDeepStrictEqual(mergeSummary(mission,revision,true),summary),'Refresh the current merge evidence.')
  const manual = savedMergeApproval(store,mission,summary)
  if (manual) return {kind:'Human exact-head decision',approvedAt:manual.approvedAt}
  const automatic = effectiveApproval(store,mission,'merge')
  if (automatic.allowed && mission.failedRepairs < 2)
    return {kind:'Advance project grant',grantDigest:digest(automatic.grant)}
  return null
}

async function prepareComplete(ctx,summarize,summary,authority,liveBase) {
  const delivery = ctx.mission.delivery.at(-1)
  const inputs = [ctx.approval.approved,summary.review,summary.delivery,delivery.receipt,summary.regression]
  const input = {summary,authority,liveBase,evidence:inputs.map(file=>({file,contents:ctx.read(file)}))}
  const {handoff}=await deliveryHandoff(ctx,'complete',input,(receipt,save)=>summarize(ctx,receipt,
    {...summary,document:'Review current delivery, independent review and formal regression. The supervisor alone controls the merge.'},
    'complete',save))
  return handoff
}

const journal = mission => 'private-merge-'+mission.startedRevision
function stored(store,name) {
  const path = join(store.root,name+'.json')
  return existsSync(path) ? JSON.parse(readFileSync(path,'utf8')) : null
}

export function mergeState(store,mission,revision) {
  if (mission.stage !== 'delivered') return null
  const key = journal(mission)
  const intent = stored(store,key)
  if (!intent || revision !== undefined && revision !== intent.revision) return null
  const delivery = mission.delivery.at(-1)
  requireInput(intent.projectId === mission.projectId && intent.repository === mission.repository &&
    intent.issue === mission.number && intent.pr === delivery.pr && intent.head === delivery.head &&
    intent.delivery === delivery.file && intent.start === mission.startedRevision,'Reconcile the existing merge intent before continuing.')
  const receipt = stored(store,key+'-confirmed')
  if (!receipt) return {intent}
  const merge = JSON.parse(readFileSync(store.artifact(receipt.file),'utf8'))
  requireInput(merge.evidenceId === intent.evidenceId && merge.head === intent.head &&
    /^[a-f0-9]{40}$/.test(merge.mergeCommit),'Restore the confirmed merge receipt.')
  return {intent,merge,receipt:receipt.file}
}

function confirmMerge(ctx,intent,gh) {
  const {store,mission} = ctx
  const pr = JSON.parse(gh('api',intent.endpoint))
  requireInput(pr.merged === true && pr.merged_at && pr.html_url?.toLowerCase() === intent.pr.toLowerCase() &&
    pr.base?.repo?.id === intent.projectId && pr.base.ref === intent.baseBranch &&
    pr.head?.repo?.id === intent.projectId && pr.head.sha === intent.head && pr.head.ref === intent.branch &&
    /^[a-f0-9]{40}$/.test(pr.merge_commit_sha),'Merge outcome uncertain. Reconcile this PR without another merge request.')
  const file = store.saveArtifact('merge-receipt',JSON.stringify({...intent,mergeCommit:pr.merge_commit_sha,
    mergedAt:pr.merged_at,observedAt:new Date().toISOString()}))
  requireInput(publish(store.root,journal(mission)+'-confirmed.json',JSON.stringify({file})),
    'Refresh the existing merge receipt.')
}

function requestMerge(ctx,current,summary,authority,handoff) {
  const {mission,store,settings,guard} = ctx
  const {identity,gh,liveBase} = current
  const endpoint = 'repos/'+identity.repository+'/pulls/'+summary.pr.split('/').at(-1)
  return withApprovalLock(store,mission.repository,()=>{
    requireNoUncertainResolution(store)
    const unresolved = readdirSync(store.root).filter(name=>/^private-merge-\d+\.json$/.test(name))
      .some(name=>{
        const pending = JSON.parse(readFileSync(join(store.root,name),'utf8'))
        return pending.projectId===mission.projectId && pending.baseBranch===identity.baseBranch &&
          !existsSync(join(store.root,name.replace(/\.json$/,'-confirmed.json')))
      })
    requireInput(!unresolved,'Reconcile the previous merge on this destination before sending another.')
    const pr = JSON.parse(gh('api',endpoint))
    requireInput(pr.state === 'open' && pr.draft === false && pr.mergeable === true &&
      pr.head?.sha === summary.head && pr.head.repo?.id === mission.projectId && pr.head.ref === identity.branch &&
      pr.base?.sha === liveBase && pr.base.repo?.id === mission.projectId && pr.base.ref === identity.baseBranch &&
      pr.html_url?.toLowerCase() === summary.pr.toLowerCase() && settings.mergeMethod === 'squash' &&
      (pr.mergeable_state === 'clean' || settings.settings.ci.mode === 'non-blocking' && pr.mergeable_state === 'unstable'),
    'Recheck PR identity, merge conflicts, required checks and branch rules.')
    requireInput(current.authorize().allow_squash_merge === true,
      'Confirm the registered repository permits squash merges before retrying.')
    guard()
    requireInput(authority && isDeepStrictEqual(authorityFor(ctx,summary),authority),'Merge authority changed.')
    const intent = {...identity,...summary,authority,handoff,endpoint,liveBase,account:settings.settings.account,
      completion:settings.settings.completion ?? {mode:'merge-only'},
      method:settings.mergeMethod,requestedAt:new Date().toISOString()}
    requireInput(publish(store.root,journal(mission)+'.json',JSON.stringify(intent)),'Reconcile the existing merge request.')
    try {
      gh('api','--method','PUT',endpoint+'/merge','-f','sha='+summary.head,'-f','merge_method='+settings.mergeMethod)
    } catch {
      // A transport error cannot distinguish refusal from a successful remote write.
    }
    confirmMerge(ctx,intent,gh)
    return null
  },mission.projectId)
}

function reconcile(ctx,intent,execute=execFileSync) {
  const gh = (...args)=>execute('gh',[...args,'--hostname','github.com'],{encoding:'utf8',env:publicationEnvironment(),
    timeout:120000,stdio:['ignore','pipe','pipe']})
  confirmMerge(ctx,intent,gh)
  return null
}

// Reconstruct the expected squash tree on the *actual* first parent, including
// any unrelated main changes between the last observation and the host write.
function integratedPack(ctx,merge,execute=execFileSync) {
  const cwd = mkdtempSync(join(tmpdir(),'ew-integration-'))
  const env = publicationEnvironment()
  const options = {cwd,env,stdio:['pipe','pipe','pipe'],timeout:120000,maxBuffer:256*1024*1024}
  const git = (...args)=>execute('git',args,{...options,encoding:'utf8'}).trim()
  const sha = merge.mergeCommit
  try {
    git('init','--bare','-q','.')
    const key = [merge.projectId,merge.issue,merge.start].join('-')
    const pack = snapshot(join(ctx.store.root,'private-'+key),merge.head)
    execute('git',['index-pack','--stdin','--strict'],{...options,input:pack})
    git('-c','credential.helper=!gh auth git-credential','fetch','--no-tags',
      'https://github.com/'+merge.repository+'.git','refs/heads/'+merge.baseBranch)
    git('merge-base','--is-ancestor',sha,'FETCH_HEAD')
    const parent = git('show','-s','--format=%P',sha)
    requireInput(/^[a-f0-9]{40}$/.test(parent),'Expected one squash parent.')
    git('merge-base','--is-ancestor',merge.liveBase,parent)
    requireInput(git('merge-tree','--write-tree',parent,merge.head) === git('rev-parse',sha+'^{tree}'),
      'The merged tree differs from the reviewed integration.')
    const packBytes = execute('git',['pack-objects','--stdout','--revs'],{...options,input:sha+'\n'})
    return {parent,packBytes}
  } finally { rmSync(cwd,{recursive:true,force:true}) }
}

function executionArtifact(store,session) {
  // The supervisor has already replaced raw commands and output with digests.
  const execution = session.execution
  return store.saveArtifact('post-merge-execution',JSON.stringify({execution,recipe:session.recipe,
    outcome:session.outcome,file:session.file,startedAt:session.startedAt,finishedAt:session.finishedAt}))
}

export function deploymentEvidence(merge,read,readStatuses) {
  const policy = merge.completion
  if (!policy || policy.mode === 'merge-only') return
  const repo = 'repos/'+merge.repository
  const sha = merge.mergeCommit
  const {environment,healthCheck,appId} = policy
  requireInput(policy.mode === 'deployment-required' && read(repo).id === merge.projectId,
    'Confirm the deployment repository.')
  const latest = (scanHistory) => {
    const endpoint = repo+'/deployments?environment='+encodeURIComponent(environment)+'&per_page=100'
    let deployments = read(endpoint)
    const [deployment] = deployments
    requireInput(Number.isSafeInteger(deployment?.id) && deployment.sha === sha &&
      deployment.environment === environment && Date.parse(deployment.created_at) >= Date.parse(merge.mergedAt),
      'Waiting for deployment of the merged commit.')
    const [status] = read(repo+'/deployments/'+deployment.id+'/statuses?per_page=1')
    requireInput(Number.isSafeInteger(status?.id) && status.state === 'success' &&
      (status.environment === undefined || status.environment === environment) &&
      Date.parse(status.created_at) >= Date.parse(deployment.created_at),'Waiting for successful deployment.')
    const identity = {deploymentId:deployment.id,statusId:status.id,deployedAt:status.created_at}
    // Check history once, after the health probe, including late reactivations.
    if (!scanHistory) return identity
    // A rollback can reactivate an older deployment without deactivating this one.
    const seen = new Set()
    for (let page=1; ; page++) {
      for (const other of deployments) {
        requireInput(Number.isSafeInteger(other?.id) && !seen.has(other.id) && other.environment === environment,
          'Deployment history changed during verification.')
        seen.add(other.id)
      }
      const ids = deployments.filter(other=>other.id !== deployment.id).map(other=>other.node_id)
      requireInput(ids.every(id=>typeof id === 'string' && id.length),'Missing deployment identity.')
      const nodes = ids.length ? readStatuses(ids) : []
      requireInput(Array.isArray(nodes) && nodes.length === ids.length &&
        nodes.every((node,index)=>node?.id === ids[index] && Object.hasOwn(node,'latestStatus')),
        'Incomplete deployment status history.')
      for (const {latestStatus:prior} of nodes) {
        if (prior === null || prior.state === 'INACTIVE') continue
        requireInput(Date.parse(prior.createdAt) < Date.parse(status.created_at),
          'Another deployment has newer or ambiguous activity. Confirm the active deployment.')
      }
      if (deployments.length < 100) break
      deployments = read(endpoint+'&page='+(page+1))
    }
    return identity
  }
  const deployed = latest(false)
  const endpoint = repo+'/commits/'+sha+'/check-runs?filter=latest&app_id='+appId+
    '&check_name='+encodeURIComponent(healthCheck)+'&per_page=100'
  const externalId = 'deployment:'+deployed.deploymentId+':status:'+deployed.statusId
  function latestHealth() {
    const seen = new Set()
    const matches = []
    let total
    for (let page=1; ; page++) {
      const result = read(endpoint+'&page='+page)
      total ??= result.total_count
      requireInput(Number.isSafeInteger(total) && total >= 0 && result.total_count === total &&
        Array.isArray(result.check_runs) && result.check_runs.length === Math.min(100,total-seen.size),
        'Health check results changed during verification.')
      for (const run of result.check_runs) {
        requireInput(Number.isSafeInteger(run?.id) && !seen.has(run.id),'Invalid or duplicate health check.')
        seen.add(run.id)
        if (run.external_id === externalId && run.name === healthCheck && run.app?.id === appId && run.head_sha === sha)
          matches.push(run)
      }
      if (seen.size === total) break
    }
    requireInput(matches.every(run=>Number.isFinite(Date.parse(run.started_at))),'Waiting for health checks to start.')
    matches.sort((a,b)=>Date.parse(b.started_at)-Date.parse(a.started_at))
    const [check,next] = matches
    requireInput((!next || Date.parse(check.started_at) > Date.parse(next.started_at)) &&
      Number.isSafeInteger(check?.id) && check.head_sha === sha && check.app?.id === appId &&
      check.name === healthCheck && check.status === 'completed' && check.conclusion === 'success' &&
      Date.parse(check.started_at) >= Date.parse(deployed.deployedAt) &&
      Date.parse(check.completed_at) >= Date.parse(check.started_at),'Waiting for a passing post-deployment health check.')
    return {checkId:check.id,checkedAt:check.completed_at}
  }
  const health = latestHealth()
  requireInput(isDeepStrictEqual(latest(true),deployed),'Deployment changed during verification.')
  requireInput(isDeepStrictEqual(latestHealth(),health),'Health check changed during verification.')
  return {...policy,...deployed,sha,...health}
}

export function readDeployment(merge,execute) {
  const request = args=>JSON.parse((execute ?? execFileSync)('gh',['api',...args,'--hostname','github.com'],
    {encoding:'utf8',env:publicationEnvironment(),timeout:120000,stdio:['pipe','pipe','pipe'],maxBuffer:64*1024*1024}))
  return deploymentEvidence(merge,path=>request([path]),ids=>{
    const query = 'query {nodes(ids:'+JSON.stringify(ids)+'){id ... on Deployment{latestStatus{state createdAt}}}}'
    const response = request(['graphql','-f','query='+query])
    requireInput(!response.errors,'Could not verify deployment history.')
    return response.data?.nodes
  })
}

async function verifyMerged(ctx,state,regress,execute) {
  const {store,mission,owner,settings,guard} = ctx
  const {merge,receipt} = state
  const attempt = {mergeReceipt:receipt,head:merge.head,mergeCommit:merge.mergeCommit,
    session:owner,recipe:settings.recipe?.revision,startedAt:new Date().toISOString()}
  let deploymentBlocked = false
  let reason = 'Confirm the current delivery settings and regression recipe in Initiate.'
  try {
    requireInput(settings.deliveryConfirmed && settings.recipe?.recipe,reason)
    guard()
    const policy = merge.completion ?? {mode:'merge-only'}
    reason = 'Restore the completion policy recorded at merge.'
    requireInput(isDeepStrictEqual(settings.settings.completion ?? {mode:'merge-only'},policy),reason)
    const key = journal(mission)+'-regression-'+digest(JSON.stringify([receipt,merge.mergeCommit,attempt.recipe,settings.executionId]))
    const cached = policy.mode === 'deployment-required' && stored(store,key)
    if (cached) {
      reason = 'Restore the passing post-merge regression receipt.'
      requireInput(cached.receipt === receipt && /^[a-f0-9-]{36}$/.test(cached.session),reason)
      attempt.parent = cached.parent
      attempt.session = cached.session
    } else {
      reason = 'Verify the actual squash parent and merged tree.'
      const {parent,packBytes} = integratedPack(ctx,merge,execute)
      attempt.parent = parent
      reason = 'Check post-merge regression results and cleanup.'
      const result = await regress(ctx,packBytes,merge.mergeCommit,true)
      const sessionId = result?.[1] && field(result[1],'Session')
      if (sessionId && ctx.cleanupOwners?.includes(sessionId)) attempt.session = sessionId
    }
    const session = stored(store,'session-'+attempt.session)
    requireInput(session?.merged && session.execution.head === merge.mergeCommit && session.execution.cleaned &&
      session.recipe === attempt.recipe && session.outcome === 'Pass','Post-merge verification did not pass.')
    guard()
    requireInput(settings.deliveryConfirmed && settings.recipe.revision === attempt.recipe,'Refresh recipe confirmation.')
    attempt.regression = session.file
    attempt.execution = executionArtifact(store,session)
    if (policy.mode === 'deployment-required') {
      const evidence = {receipt,parent:attempt.parent,session:attempt.session,execution:attempt.execution,regression:attempt.regression}
      if (cached) requireInput(isDeepStrictEqual(cached,evidence),reason)
      else requireInput(publish(store.root,key+'.json',JSON.stringify(evidence)),'Refresh the verified regression receipt.')
      deploymentBlocked = true
      reason = 'Confirm deployment to '+policy.environment+' and a passing '+policy.healthCheck+' check for '+merge.mergeCommit+'.'
      attempt.deployment = readDeployment(merge,execute)
      deploymentBlocked = false
      guard()
    }
    const file = store.saveArtifact('complete',JSON.stringify({...attempt,finishedAt:new Date().toISOString()}))
    const completion = {role:'complete',startedRevision:mission.startedRevision,head:merge.head,
      mergeCommit:merge.mergeCommit,mergeAuthority:merge.authority.kind,file}
    const name = mission.file+'-complete-'+merge.delivery+'.json'
    requireInput(publish(store.root,name,JSON.stringify(completion)),'Refresh the recorded completion.')
    return null
  } catch (error) {
    if (error instanceof ExternalRecovery || error.code==='pi_expired') throw error
    const session = stored(store,'session-'+attempt.session)
    if (session) {
      attempt.execution = executionArtifact(store,session)
      attempt.regression = session.file
    }
    const file = store.saveArtifact('verification-failure',JSON.stringify({...attempt,reason,finishedAt:new Date().toISOString()}))
    publish(store.root,journal(mission)+'-failed-'+owner+'.json',JSON.stringify({file}))
    throw Object.assign(error,{deploymentBlocked,verificationFailure:file,privateAction:reason+' Retry verification only. Failure evidence: '+file})
  }
}

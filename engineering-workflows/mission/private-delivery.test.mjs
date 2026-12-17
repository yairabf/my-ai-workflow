import {statusFor} from './tools.mjs'
import {serviceCall,serviceTools,tick} from './service.mjs'
import {changeMission} from './controller.mjs'
import {dispatchPrivateStage,privateStageFailure} from './private-stage.mjs'
import {ExternalRecovery} from './recovery-state.mjs'
import {manualDelivery} from '../builder/delivery.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {cpSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {saveDeliverySettings} from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import {currentRequiredChecks} from '../builder/check-evidence.mjs'
import {basePack,checkpoint,docker,workspace} from './private-workspace.mjs'
import {digest,handoffs,openStore} from './store.mjs'
import {record,remainingRepairs,repairEvidence} from './transitions.mjs'
import {deliveryHandoff,runPrivateDelivery} from './private-delivery.mjs'
import {saveRecipe} from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'
import {saveApprovalSettings} from './approval-settings.mjs'
import {confirmedRuntime,exerciseCompletion,measured} from './fixtures/private-completion.mjs'
import {advanceDelivery} from './private-completion.mjs'
import {promptFor,provisionDeliveryReceipt,repairContext} from './private-role.mjs'

test('MCP diagnosis follows the current observation on the same head',t=>{
  const root = mkdtempSync(join(tmpdir(),'ew-status-repair-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const head = 'a'.repeat(40)
  const mission = {repository:'example/demo',number:25,stage:'review',round:0,
    plans:[],notes:[],candidates:[{sha:head,reviews:[{verdict:'Pass',deliveryFailure:'first',failureClassification:'Infrastructure'}]}],
    delivery:[{head,failure:{id:'first',checks:[{name:'Verify'}]}}]}
  const status = ()=>statusFor({root},{mission,revision:1},true,mission.repository).repair
  assert.equal(status().classification,'Infrastructure')
  mission.delivery.push({head,failure:{id:'second',checks:[{name:'Verify Linux'}]}})
  assert.equal(status().classification,'Ambiguous')
  assert.equal(status().diagnosis,null)
  assert.deepEqual(status().failedChecks,['Verify Linux'])
  mission.stage = 'regression'
  mission.delivery.push({head,outcome:'ready'})
  assert.equal(status().classification,null)
  assert.equal(status().diagnosis,null)
  assert.deepEqual(status().failedChecks,[])
})

test('delivery sessions survive teardown failure, bind to approval and reject damaged output',async t=>{
  const root=mkdtempSync(join(tmpdir(),'ew-summary-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const reopen=()=>openStore(root,process.cwd(),true)
  const ctx={store:reopen(),owner:'first',revision:4,approval:{digest:'original'},settings:{executionId:'runtime'},
    mission:{projectId:101,repository:'example/demo',number:25,startedRevision:1,stage:'delivery'}}
  const input={pr:'https://github.com/example/demo/pull/8',candidate:'a'.repeat(40)}
  const document='**PR:** '+input.pr+'\n**Head:** '+input.candidate
  const run=launch=>deliveryHandoff(ctx,'pr',input,launch)
  await assert.rejects(run((_,save)=>{
    save(document)
    throw new Error('interrupted during teardown')
  }),/interrupted during teardown/)
  ctx.store=reopen()
  ctx.owner='resumed'
  const noLaunch=()=>assert.fail('unexpected relaunch')
  const {handoff}=await run(noLaunch)
  assert.equal(JSON.parse(readFileSync(ctx.store.artifact(handoff))).session,'first')
  const file=join(root,readdirSync(root).find(name=>name.startsWith('delivery-session-')))
  const saved=JSON.parse(readFileSync(file))
  writeFileSync(file,JSON.stringify({...saved,output:'{}'}))
  await assert.rejects(run(noLaunch),/Restore the saved delivery session/)
  ctx.approval.digest='revised'
  const revised=await run((_,save)=>save(document))
  assert.notEqual(revised.handoff,handoff)
})

test('manual handoff is visibly assisted',()=>{
  assert.match(manualDelivery({projectId:101},null).document,/^Manual delivery required. Assisted handoff/)
})

test('role provisioning refuses a corrupt or unreadable receipt',()=>{
  const bytes = Buffer.from('trusted observation')
  assert.throws(()=>provisionDeliveryReceipt(()=>Buffer.from('modified'),'fixture-role',bytes),/Cannot verify/)
  assert.throws(()=>provisionDeliveryReceipt(()=>{throw new Error('Unreadable')},'fixture-role',bytes),/Unreadable/)
})

test('required policy reconciliation retains configured and unreported host requirements',()=>{
  const verify = {name:'Verify',state:'SUCCESS',bucket:'pass',link:'https://github.com/example/demo/actions/runs/42/job/21',
    startedAt:'2026-12-14T03:00:00Z',completedAt:'2026-12-14T03:01:00Z'}
  const gh = (cmd,...args) => {
    if (cmd === 'pr') {
      assert.ok(['link','startedAt','completedAt'].every(field=>args.at(-1).split(',').includes(field)))
      return JSON.stringify([verify])
    }
    if (args.includes('--paginate')) return '[[{"type":"required_status_checks","parameters":{"required_status_checks":[{"context":"Version"}]}}],[]]'
    return '{"name":"main","protected":false}'
  }
  assert.deepEqual(currentRequiredChecks(gh,'example/demo','pr','workflow/issue-25','main').checks,[
    verify,
    {name:'Version',state:'PENDING',bucket:'pending'},
  ])
  const empty = (cmd,...args) => {
    if (cmd === 'pr') throw Object.assign(new Error('No observed checks'),{status:1,
      stderr:"no required checks reported on the 'workflow/issue-25' branch"})
    return gh(cmd,...args)
  }
  assert.deepEqual(currentRequiredChecks(empty,'example/demo','pr','workflow/issue-25','main').checks,
    [{name:'Version',state:'PENDING',bucket:'pending'}])
  for (const invalid of ['[null]','[[{}]]','[[null]]']) {
    assert.throws(()=>currentRequiredChecks((cmd,...args)=>args.includes('--paginate')?invalid:gh(cmd,...args),
      'example/demo','pr','workflow/issue-25','main'),/active branch rules/)
  }
  const classic = (cmd,...args) => cmd === 'api' && args.at(-1).endsWith('/protection') ? '{}' :
    cmd === 'api' && args.at(-1).endsWith('/branches/main') ? '{"name":"main","protected":true}' : gh(cmd,...args)
  assert.throws(()=>currentRequiredChecks(classic,'example/demo','pr','workflow/issue-25','main'),
    /Classic branch protection unavailable/)
})

for (const [dockerImage,deploy] of [[null,false],[null,true],[process.env.EW_PRIVATE_TEST_IMAGE,false]]) {
  let title = 'delivery reconciles lost responses with one branch and PR'
  if (dockerImage) title = 'Docker delivery role receives a verified candidate after lost publication responses'
  else if (deploy) title = 'EW-14 merged deployment blocker recovers without another merge'
  test(title,{skip:dockerImage === undefined},async t=>{
    const root = mkdtempSync(join(tmpdir(),'ew-delivery-fixture-'))
    t.after(()=>rmSync(root,{recursive:true,force:true}))
    const checkout = join(root,'repo')
    mkdirSync(checkout)
    const git = (...args) => execFileSync('git',args,{cwd:checkout,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
    git('init','-qb','main')
    git('-c','user.name=Demo','-c','user.email=demo@example.test','commit','--allow-empty','-m','Base')
    const base = git('rev-parse','HEAD')
    writeFileSync(join(checkout,'candidate'),'present')
    git('add','candidate')
    git('-c','user.name=Demo','-c','user.email=demo@example.test','commit','--allow-empty','-m','Reviewed')
    const sha = git('rev-parse','HEAD')
    git('checkout','--detach',base)
    writeFileSync(join(checkout,'intervening'),'present')
    git('add','intervening')
    git('-c','user.name=Demo','-c','user.email=demo@example.test','commit','--allow-empty','-m','Independent main update')
    const upstream = git('rev-parse','HEAD')
    const repository = 'example/demo'
    const publicBranch = 'workflow/issue-25'
    const privateBranch = 'mission/101-25-1'
    const target = {remote:'origin',host:'github.com',repository,account:'fixture',connection:'cli',
      base:'main',ci:{mode:'blocking',checks:['Verify']},review:'skip'}
    assert.throws(()=>saveDeliverySettings(checkout,{...target,completion:{mode:'deployment-required'}}),/completion mode/)
    assert.equal(saveDeliverySettings(checkout,{...target,completion:{mode:'merge-only'}}).completion.mode,'merge-only')
    if (deploy) target.completion={mode:'deployment-required',environment:'production',healthCheck:'Probe',appId:9}
    assert.throws(()=>saveDeliverySettings(checkout,{...target,ci:{...target.ci,repairLimit:-1}}),/Invalid delivery/)
    assert.equal(saveDeliverySettings(checkout,{...target,ci:{...target.ci,repairLimit:0}}).ci.repairLimit,0)
    saveDeliverySettings(checkout,target)
    if (deploy) {
      const {completion,...legacy}=target
      assert.throws(()=>saveDeliverySettings(checkout,{...legacy,connection:'manual'}),/completion mode/)
      assert.deepEqual(saveDeliverySettings(checkout,legacy).completion,completion)
      assert.equal(saveDeliverySettings(checkout,{...legacy,completion:{mode:'merge-only'}}).completion.mode,'merge-only')
      saveDeliverySettings(checkout,target)
    }
    const store = openStore(join(root,'state'),process.cwd(),true)
    const worktree = join(store.root,'private-101-25-1')
    mkdirSync(worktree)
    const approval = {digest:'approved',approved:store.saveArtifact('approved-plan','approved')}
    const recipe = saveRecipe(checkout,{runtime:'Node',dependencies:'none',build:'none',environment:'isolated',
      readiness:'clean source',fixtures:'none',cleanup:'remove workspace',ci:'local only',
      requirements:[{id:'smoke',command:"node -p \"require('fs').readFileSync('candidate','utf8')\"",expected:'present'}]})
    saveApprovalSettings(store,repository,{plan:false,merge:true},101)
    const {deliveryId} = confirmedRuntime(store,repository,checkout)
    checkpoint(worktree,sha,basePack(checkout,sha),{base,branch:privateBranch,approval,deliveryId,
      revokedAt:new Date().toISOString(),results:[{sha,exit:0}]})
    const ctx = {approval,base,store,revision:4,owner:'fixture-owner',
      settings:{deliveryConfirmed:true,settings:target,recipe,mergeMethod:'squash',deliveryId},
      mission:{projectId:101,repository,number:25,startedRevision:1,stage:'delivery',round:0,notes:[],
        ready:{base:'main',checkout},plans:[approval],delivery:[],candidates:[{sha,branch:privateBranch,worktree,
          evidence:store.saveArtifact('checks','Passed tests'),reviews:[{verdict:'Pass',file:store.saveArtifact('review','Pass')}]}]}}
    let allowed = true
    ctx.guard = () => assert.ok(allowed,'Authority revoked')
    const url = 'https://github.com/Example/Demo/pull/8'
    const checks = [{name:'Verify',conclusion:'SUCCESS',detailsUrl:url+'/checks/42'}]
    let ref = '', pr = false, pushes = 0, creates = 0
    let verdict = 'wait'
    let liveTarget = 'main'
    let duplicate = false
    let malformedPRPage = false
    let retargetOnRepairRecheck = false
    let liveHead = sha
    let liveBase = upstream
    let advanceDuringRefresh = false
    let retargetDuringRefresh = false
    let rerunReviewDuringRefresh = false
    let interruptBeforePush = true
    let loseRepairResponse = false
    let raceRepairPush = false
    let hostObservations = 0
    let reviewRun = 1
    let showSummary = true
    let summaryBody = 'Clean review'
    let discussion = 'Ordinary PR discussion'
    let threadBody
    let advanceOnAdvisory = 0
    let changeRulesOnAdvisory = 0
    let requiredContext
    let rerunOnAuth = 0
    const receipts = []
    const live = () => ({url,state:'OPEN',headRefOid:liveHead,headRefName:publicBranch,baseRefName:liveTarget,
      headRepositoryOwner:{login:'example'},headRepository:{name:'demo'},statusCheckRollup:checks})
    const execute = (binary,args,options) => {
      assert.equal(options.env.EW_PRIVATE_SENTINEL,undefined)
      if (binary === 'git' && args.includes('ls-remote')) return ref
      if (binary === 'git' && args.includes('push')) {
        const nextHead = args.at(-1).split(':')[0]
        pushes++
        if (nextHead !== sha) {
          assert.ok(args.includes('--force-with-lease=refs/heads/'+publicBranch+':'+liveHead))
          if (raceRepairPush) {
            raceRepairPush = false
            liveHead = upstream
            ref = liveHead+'\trefs/heads/'+publicBranch
            throw Object.assign(new Error('Leased ref no longer matches.'),{code:'ECONNRESET'})
          }
          liveHead = nextHead
          ref = liveHead+'\trefs/heads/'+publicBranch
          if (loseRepairResponse) {
            loseRepairResponse = false
            throw Object.assign(new Error('Lost repair push response'),{code:'ECONNRESET'})
          }
          return ''
        }
        assert.ok(args.includes('--force-with-lease=refs/heads/'+publicBranch+':'))
        if (interruptBeforePush) {
          interruptBeforePush = false
          throw Object.assign(new Error('Lost push before remote effect'),{code:'ECONNRESET'})
        }
        ref = sha+'\trefs/heads/'+publicBranch
        throw Object.assign(new Error('Lost push response'),{code:'ECONNRESET'})
      }
      if (binary === 'git') return execFileSync(binary,args,options)
      if (args.includes('user')) {
        if (rerunOnAuth && --rerunOnAuth === 0) reviewRun++
        return 'fixture'
      }
      if (args.includes('repos/'+repository)) return JSON.stringify({id:101,full_name:repository,
        permissions:{push:true},default_branch:'main'})
      if (args.some(arg=>arg.startsWith('repos/'+repository+'/pulls?'))) {
        if (malformedPRPage) return '[[{}]]'
        return JSON.stringify([pr ? Array.from({length:duplicate ? 2 : 1},(_,index)=>({
          number:8+index,base:{ref:'main',repo:{id:101}},head:{ref:publicBranch,repo:{id:101}},
        })) : []])
      }
      if (args.some(arg=>arg.includes('/compare/'))) return JSON.stringify({status:'ahead',merge_base_commit:{sha:base}})
      if (args.some(arg=>arg.includes('/rules/branches/'))) {
        hostObservations++
        if (advanceDuringRefresh) {
          liveBase = 'c'.repeat(40)
          advanceDuringRefresh = false
        }
        if (retargetDuringRefresh) {
          liveTarget = 'other'
          retargetDuringRefresh = false
        }
        if (rerunReviewDuringRefresh) {
          reviewRun++
          rerunReviewDuringRefresh = false
        }
        return JSON.stringify([requiredContext ? [{type:'required_status_checks',
          parameters:{required_status_checks:[{context:requiredContext}]}}] : []])
      }
      if (args.some(arg=>arg.endsWith('/branches/main'))) return JSON.stringify({name:'main',protected:false,commit:{sha:liveBase}})
      if (args[1] === 'graphql') {
        if (args.some(arg=>arg.includes('viewer { login }'))) {
          const pullRequest = live()
          pullRequest.headRepository.databaseId = 101
          return JSON.stringify({data:{viewer:{login:'fixture'},repository:{databaseId:101,viewerPermission:'WRITE',
            base:{target:{oid:liveBase}},head:{target:{oid:liveHead}},pullRequest}}})
        }
        const pageInfo = {hasNextPage:false}
        const comments = [{id:'discussion',body:discussion,url:url+'#issuecomment-3',author:{login:'contributor'}}]
        if (showSummary) comments.push(
            {id:'summary',body:summaryBody,url:url+'#issuecomment-1',author:{login:'github-actions'}},
            {id:'marker',body:`<!-- ew-ocr:v1 ${sha} 21 ${reviewRun} -->\nOpenCodeReview summary: ${url}#issuecomment-1`,
              url:url+'#issuecomment-2',author:{login:'github-actions'}},
        )
        const threads = threadBody ? [{id:'thread-25',isResolved:false,isOutdated:false,viewerCanResolve:true,
          comments:{pageInfo,nodes:[{id:'finding-25',body:threadBody,url:url+'#discussion_r25'}]}}] : []
        return JSON.stringify({data:{repository:{pullRequest:{headRefOid:liveHead,
          comments:{pageInfo,totalCount:comments.length,nodes:comments},reviews:{pageInfo,nodes:[]},reviewThreads:{pageInfo,nodes:threads},
        }}}})
      }
      if (args.some(arg=>arg.includes('/actions/workflows/8/runs'))) {
        if (advanceOnAdvisory && --advanceOnAdvisory === 0) liveBase = 'c'.repeat(40)
        if (changeRulesOnAdvisory && --changeRulesOnAdvisory === 0) requiredContext = 'New requirement'
        return JSON.stringify([{
          total_count:1,workflow_runs:[{id:21,run_attempt:reviewRun,status:'completed',conclusion:'success',head_sha:sha,pull_requests:[]}],
        }])
      }
      if (args.some(arg=>arg.includes('/actions/workflows?'))) return JSON.stringify([{
        total_count:1,workflows:[{id:8,name:'OpenCodeReview',path:'.github/workflows/open-code-review.yml'}],
      }])
      if (args[1] === 'create') {
        creates++
        pr = true
        throw Object.assign(new Error('Lost create response'),{code:'ECONNRESET'})
      }
      if (args[1] === 'checks') return '[]'
      if (args.at(-1) === '.headRefOid') return liveHead
      if (args[1] === 'view' && pr) return JSON.stringify(retargetOnRepairRecheck && !args.includes('-R')
        ? {...live(),baseRefName:'other'} : live())
      throw new Error('Unexpected fixture command: '+args.join(' '))
    }
    const summarize = async(receipt,result,save) => {
      const contents = JSON.parse(readFileSync(store.artifact(receipt),'utf8'))
      assert.equal(contents.liveBase,upstream)
      assert.equal(contents.outcome,verdict)
      receipts.push(receipt)
      assert.equal(result.head,sha)
      if (dockerImage && verdict === 'ready') {
        const space = workspace(dockerImage)
        try {
          space.initialize(basePack(checkout,sha),sha,privateBranch)
          space.start(false)
          const bytes = readFileSync(store.artifact(receipt))
          assert.deepEqual(provisionDeliveryReceipt(docker,space.name,bytes),bytes)
          assert.equal(space.exec('stat -c %a /tmp/verified-delivery-receipt'),'444')
          assert.equal(space.exec('git rev-parse HEAD && test ! -e /var/run/docker.sock && test -z "$GH_TOKEN"'),sha)
        } finally {
          try { space.revoke() } finally { space.remove() }
        }
      }
      save('**PR:** '+result.pr+'\n**Head:** '+result.head)
    }
    const preflight = reason => assert.rejects(runPrivateDelivery(ctx,
      ()=>assert.fail('Publication preflight dispatched a role'),
      ()=>assert.fail('Publication preflight ran an external command')),
    error => {
      assert.match(error.privateAction,reason)
      assert.doesNotMatch(error.privateAction,/fixture-sensitive-marker/)
      return true
    })
    ctx.settings.deliveryConfirmed = false
    await preflight(/Confirm trusted delivery settings and the regression recipe in Initiate/)
    ctx.settings.deliveryConfirmed = true
    ctx.mission.candidates[0].branch = 'mission/wrong'
    await preflight(/Restore the independently reviewed private candidate/)
    ctx.mission.candidates[0].branch = privateBranch

    const pack = join(worktree,sha+'.pack')
    const savedPack = readFileSync(pack)
    writeFileSync(pack,'fixture-sensitive-marker')
    await preflight(/Corrupt candidate snapshot/)
    writeFileSync(pack,savedPack)
    const receipt = join(worktree,sha+'.json')
    const savedReceipt = readFileSync(receipt)
    writeFileSync(receipt,'"fixture-sensitive-marker')
    await preflight(/Check the retained candidate snapshot and verification checkpoint/)
    writeFileSync(receipt,savedReceipt)
    malformedPRPage = true
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/Cannot confirm all matching pull request identities/)
    malformedPRPage = false
    assert.equal(pushes+creates,0)
    let clock=Date.now()
    const now=t.mock.method(Date,'now',()=>clock)
    // Drive the lost responses through disconnected supervisor ticks.
    const state=join(root,'scheduled')
    cpSync(store.root,state,{recursive:true})
    const scheduled=openStore(state,process.cwd(),false)
    const mission=structuredClone(ctx.mission)
    const file=scheduled.saveArtifact('fixture','offline')
    Object.assign(mission,{file,brief:file,failedRepairs:0})
    mission.ready.file=mission.plans[0].file=mission.candidates[0].file=file
    Object.assign(mission.candidates[0],{round:0,worktree:join(scheduled.root,'private-101-25-1')})
    scheduled.save(1,digest('fixture'),mission)
    const config={adapter:'direct-docker-pi-private',projectId:101,state,repository}
    let dispatches=0
    const poll=()=>tick(config,undefined,{},async(config,mission,store,revision,owner,owns)=>{
      dispatches++
      try {
        return await advanceDelivery({...ctx,config,mission,store,revision,owner,guard:()=>assert.ok(owns())},
          (_,receipt,result,role,save)=>save('**PR:** '+result.pr+'\n**Head:** '+result.head),execute)
      } catch (error) { throw privateStageFailure(error,error.message) }
    })
    for (const delay of [10000,30000,10000]) {
      await poll()
      const job=JSON.parse(readFileSync(join(state,'job-101-25-1.json')))
      assert.equal(job.nextAttempt,clock+delay,job.error)
      assert.equal(job.failures,0,job.error)
      const before=dispatches
      clock+=delay-1
      await poll()
      assert.equal(dispatches,before)
      clock++
    }
    await poll()
    assert.equal(scheduled.revisions()[0],2,readFileSync(join(state,'job-101-25-1.json'),'utf8'))
    assert.deepEqual([dispatches,pushes,creates],[4,2,1])
    ctx.owner = 'fixture-reconnect'
    allowed = false
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/Authority revoked/)
    allowed = true
    checks[0].conclusion = 'FAILURE'
    showSummary = false
    target.review = 'blocking'
    saveDeliverySettings(checkout,target)
    verdict = 'classify'
    const guard=ctx.guard
    const outage=new ExternalRecovery({outcome:'waiting',nextAttempt:Date.now()+10000},['fixture'])
    ctx.guard=()=>{ if (receipts.length) throw outage }
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),error=>error===outage)
    ctx.guard=guard
    ctx.owner='fixture-resumed'
    const [blockedKind,blocked] = await runPrivateDelivery(ctx,summarize,execute)
    now.mock.restore()
    assert.equal(receipts.length,1)
    assert.equal(blockedKind,'delivery-review')
    const diagnosed = structuredClone(ctx.mission)
    record(diagnosed,blockedKind,blocked,store)
    assert.equal(diagnosed.stage,'review')
    const failedObservation = diagnosed.delivery.at(-1)
    assert.equal(failedObservation.receipt,receipts[0])
    assert.deepEqual(failedObservation.failure.checks,[{name:'Verify',results:['FAILURE']}])
    assert.deepEqual(failedObservation.findings,[])
    assert.equal(failedObservation.failure.blockingEvidence,null)
    assert.throws(()=>record(diagnosed,blockedKind,blocked,store),/during review/)
    const diagnosisReview = (classification,verdict,failure=failedObservation.failure,ids=[])=>[
      'https://github.com/example/demo/issues/25',
      '**Candidate:** '+sha, '**Mission and approved plan:** '+approval.approved,
      '**Target and base:** '+repository, '**Base branch:** main','**Base commit:** '+base,
      '**Verdict:** '+verdict+' - isolated fixture observation','**Failure classification:** '+classification,
      '**Failure evidence:** '+failure.id,
      ...(failure.runEvidence ? ['**Failure run evidence:** '+failure.runEvidence] : []),
      '**Corroborated findings:** '+JSON.stringify(ids),
      '## Acceptance criteria','The candidate must pass Verify.',
      '## Thermo review and required changes','Reproduced the exact failure on the fixture.',
    ].join('\n\n')
    const supervised = {...structuredClone(ctx.mission),failedRepairs:0}
    supervised.candidates.at(-1).coder = 'writer'
    record(supervised,blockedKind,blocked,store)
    assert.equal(supervised.stage,'review')
    const product = [diagnosisReview('Product','Changes requested'),'**Reviewer session:** independent',
      '**Test evidence:** '+supervised.candidates.at(-1).evidence,'**Repair focus:** {"criterion":1,"step":1,"reproduction":"inspection","path":"candidate","line":1,"observed":"fails check","expected":"passes check"}'].join('\n')
    record(supervised,'review',product,store)
    assert.equal(supervised.stage,'repair')
    assert.equal(supervised.ciRepairRuns[0].run,failedObservation.failure.runEvidence)
    const summarizeEvidence = (receipt,result,save)=>save('**PR:** '+result.pr+'\n**Head:** '+result.head)
    function persistedDiagnosis(mission,classification,failure,findings=[]) {
      const saved = structuredClone(mission)
      const reviewFile = store.saveArtifact('review',diagnosisReview(classification,'Pass',failure,findings))
      saved.candidates.at(-1).reviews.push({file:reviewFile,verdict:'Pass',failureClassification:classification,
        deliveryFailure:failure.id,deliveryRunEvidence:failure.runEvidence,findings})
      saved.stage = 'delivery'
      return saved
    }
    assert.throws(()=>record(diagnosed,'review',diagnosisReview('Product','Changes requested').replace(sha,base),store),/exact current candidate/)
    assert.throws(()=>record(diagnosed,'review',diagnosisReview('Resolved','Pass'),store),/Resolved needs blocking findings and no failed CI/)
    assert.equal(diagnosed.stage,'review')
    assert.equal(diagnosed.round,0)
    const staleResolved = persistedDiagnosis(diagnosed,'Resolved',failedObservation.failure)
    for (let poll=0;poll<2;poll++) {
      const retried = await runPrivateDelivery({...ctx,mission:staleResolved},summarizeEvidence,execute)
      assert.equal(retried[0],'delivery-review')
      assert.match(retried[1],/requires independent diagnosis/)
    }
    const ambiguous = structuredClone(diagnosed)
    record(ambiguous,'review',diagnosisReview('Ambiguous','Blocked'),store)
    assert.equal(ambiguous.stage,'review-blocked')
    assert.equal(ambiguous.round,0)
    const infra = structuredClone(diagnosed)
    record(infra,'review',diagnosisReview('Infrastructure','Pass'),store)
    assert.equal(infra.round,0)
    let recovery
    await assert.rejects(runPrivateDelivery({...ctx,mission:infra},
      ()=>assert.fail('infrastructure redispatched diagnosis'),execute),
      error=>{
        recovery=error
        return error instanceof ExternalRecovery && error.event.reason==='ci_infrastructure'
      })
    discussion = 'Edited ordinary PR discussion'
    await assert.rejects(runPrivateDelivery({...ctx,mission:infra},
      ()=>assert.fail('ordinary discussion redispatched diagnosis'),execute),error=>{
      assert.ok(error instanceof ExternalRecovery)
      assert.deepEqual(error.scope,recovery.scope)
      assert.equal(error.event.nextAttempt,recovery.event.nextAttempt)
      return error.event.reason==='ci_infrastructure'
    })
    checks.push({name:'Lint',conclusion:'SUCCESS',detailsUrl:url+'/checks/103'})
    await assert.rejects(runPrivateDelivery({...ctx,mission:infra},
      ()=>assert.fail('an unrelated passing check redispatched diagnosis'),execute),
      error=>error instanceof ExternalRecovery && error.event.reason==='ci_infrastructure')
    checks.pop()
    const mixed = structuredClone(diagnosed)
    mixed.stage = 'delivery'
    threadBody = 'The documented CLI must retain the approved flag.'
    const mixedObservation = await runPrivateDelivery({...ctx,mission:mixed},summarizeEvidence,execute)
    record(mixed,...mixedObservation,store)
    const {failure:mixedFailure,findings:mixedFindings} = mixed.delivery.at(-1)
    assert.ok(mixedFailure.checks.length && mixedFailure.blockingEvidence)
    assert.equal(mixedFindings.length,1)
    const corroborated = mixedFindings.map(finding=>finding.evidence)
    assert.throws(()=>record(mixed,'review',diagnosisReview('Infrastructure','Pass',mixedFailure),store),/corroborate every blocking finding/)
    assert.throws(()=>record(mixed,'review',diagnosisReview('Resolved','Pass',mixedFailure,corroborated),store),/no failed CI/)
    assert.equal(mixed.stage,'review')
    assert.equal(mixed.round,0)
    const mixedBlocked = structuredClone(mixed)
    record(mixedBlocked,'review',diagnosisReview('Ambiguous','Blocked',mixedFailure),store)
    assert.equal(mixedBlocked.stage,'review-blocked')
    record(mixed,'review',diagnosisReview('Infrastructure','Pass',mixedFailure,corroborated),store)
    await assert.rejects(runPrivateDelivery({...ctx,mission:mixed},summarizeEvidence,execute),
      error=>error instanceof ExternalRecovery && error.event.reason==='ci_infrastructure')
    assert.equal(mixed.round,0)
    threadBody = undefined
    target.review = 'advisory'
    showSummary = true
    saveDeliverySettings(checkout,target)
    const advisoryCI = structuredClone(diagnosed)
    advisoryCI.stage = 'delivery'
    record(advisoryCI,...await runPrivateDelivery({...ctx,mission:advisoryCI},summarizeEvidence,execute),store)
    const advisoryObservation = advisoryCI.delivery.at(-1)
    assert.equal(advisoryObservation.advisory,'Advisory')
    assert.equal(advisoryObservation.findings.length,1)
    assert.equal(advisoryObservation.failure.blockingEvidence,null)
    record(advisoryCI,'review',diagnosisReview('Infrastructure','Pass',advisoryObservation.failure),store)
    assert.equal(advisoryCI.stage,'delivery')
    assert.equal(advisoryCI.round,0)
    target.review = 'blocking'
    showSummary = false
    saveDeliverySettings(checkout,target)
    const priorCheck = {...checks[0]}
    checks[0].detailsUrl = url+'/checks/104'
    checks[0].startedAt = '2026-12-14T03:00:00Z'
    const rerunDiagnosis = await runPrivateDelivery({...ctx,mission:infra},summarizeEvidence,execute)
    assert.equal(rerunDiagnosis[0],'delivery-review')
    assert.match(rerunDiagnosis[1],/Current blocking evidence requires independent diagnosis/)
    record(infra,...rerunDiagnosis,store)
    const rerunFailure = infra.delivery.at(-1).failure
    assert.equal(rerunFailure.id,failedObservation.failure.id)
    assert.notEqual(rerunFailure.runEvidence,failedObservation.failure.runEvidence)
    assert.equal(infra.round,0)
    assert.equal(infra.failedRepairs ?? 0,0)
    assert.equal(statusFor(store,{mission:infra,revision:ctx.revision},true,repository).repair.classification,'Ambiguous')
    assert.throws(()=>record(infra,'review',diagnosisReview('Infrastructure','Pass')
      .replace('isolated fixture observation','different wording for the stale diagnosis'),store),/trusted failure/)
    record(infra,'review',diagnosisReview('Product','Changes requested',rerunFailure),store)
    assert.equal(infra.stage,'repair')
    assert.equal(infra.round,1)
    checks[0] = priorCheck
    target.review = 'skip'
    showSummary = true
    saveDeliverySettings(checkout,target)
    record(diagnosed,'review',diagnosisReview('Product','Changes requested'),store)
    assert.equal(diagnosed.stage,'repair')
    assert.equal(diagnosed.round,1)
    assert.throws(()=>record(diagnosed,'review',diagnosisReview('Product','Changes requested'),store),/during repair/)
    assert.match(blocked,/requires independent diagnosis/)
    checks[0].startedAt = '2026-12-13T19:00:00Z'
    await assert.rejects(runPrivateDelivery(ctx,async(receipt,result,save)=>{
      await summarize(receipt,result,save)
      checks[0].startedAt = '2026-12-13T19:05:00Z'
    },execute),/PR evidence changed during the role handoff/)
    const refreshed = await runPrivateDelivery(ctx,summarize,execute)
    assert.equal(refreshed[0],'delivery-review')
    assert.equal(ctx.mission.stage,'delivery')
    checks[0].conclusion = 'SUCCESS'
    verdict = 'ready'
    liveTarget = 'other'
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/PR identity, target or reviewed head changed/)
    liveTarget = 'main'
    duplicate = true
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/Reconcile the existing PR/)
    duplicate = false
    await assert.rejects(runPrivateDelivery(ctx,async(receipt,result,save)=>{
      await summarize(receipt,result,save)
      checks[0].detailsUrl = url+'/checks/43'
    },execute),/PR evidence changed during the role handoff/)
    await assert.rejects(runPrivateDelivery(ctx,async(receipt,result,save)=>{
      await summarize(receipt,result,save)
      advanceDuringRefresh = true
    },execute),/The base changed during the final evidence refresh/)
    liveBase = upstream
    ctx.settings.executionId='retarget-fixture'
    await assert.rejects(runPrivateDelivery(ctx,async(receipt,result,save)=>{
      await summarize(receipt,result,save)
      retargetDuringRefresh = true
    },execute),/PR identity, target or reviewed head changed/)
    liveTarget = 'main'
    const [kind,document] = await runPrivateDelivery(ctx,summarize,execute)
    record(ctx.mission,kind,document,store)
    assert.equal(ctx.mission.stage,'regression')
    assert.ok(handoffs({...ctx.mission,notes:[]}).includes(receipts.at(-1)))
    assert.notEqual(receipts[0],receipts[1])
    assert.equal(JSON.parse(readFileSync(store.artifact(receipts[0]),'utf8')).outcome,'classify')
    assert.equal(kind,'delivery')
    assert.match(document,/Trusted delivery receipt/)
    assert.equal(pushes,2)
    assert.equal(creates,1)
    assert.equal(git('rev-parse','HEAD'),upstream)
    const dispatch = () => advanceDelivery(ctx,()=>assert.fail('unexpected PR handoff'),execute,
      (_,pack,head)=>{ assert.equal(head,sha); assert.deepEqual(pack,savedPack); return ['regression','fixture'] })
    ctx.settings.recipe = {}
    await assert.rejects(dispatch(),/Refresh the reviewed PR/)
    ctx.settings.recipe = recipe
    ctx.mission.candidates[0].reviews[0].verdict = 'Blocked'
    await assert.rejects(dispatch(),/Refresh the reviewed PR/)
    ctx.mission.candidates[0].reviews[0].verdict = 'Pass'
    liveHead = base
    await assert.rejects(dispatch())
    liveHead = sha
    assert.deepEqual(await dispatch(),['regression','fixture'])
    if (!dockerImage) await exerciseCompletion({ctx,execute,git,upstream,url})
    if (deploy) return
    const observationsBeforeNonBlocking = hostObservations
    target.ci.mode = 'non-blocking'
    saveDeliverySettings(checkout,target)
    ctx.mission.stage = 'delivery'
    ctx.mission.delivery = []
    const handoff = (_,result,save)=>save('**PR:** '+result.pr+'\n**Head:** '+result.head)
    const [nonBlockingKind,nonBlockingDocument] = await runPrivateDelivery(ctx,handoff,execute)
    assert.equal(nonBlockingKind,'delivery')
    assert.match(nonBlockingDocument,/Host policy evidence/)
    assert.ok(hostObservations > observationsBeforeNonBlocking)

    target.review = 'blocking'
    saveDeliverySettings(checkout,target)
    const classification = await runPrivateDelivery(ctx,handoff,execute)
    assert.equal(classification[0],'delivery-review')
    record(ctx.mission,...classification,store)
    assert.equal(ctx.mission.stage,'review')
    const review = (verdict,ids)=>[
      'https://github.com/example/demo/issues/25',
      '**Candidate:** '+sha,'**Mission and approved plan:** '+approval.approved,
      '**Target and base:** '+repository,'**Base branch:** main','**Base commit:** '+base,
      '**Verdict:** '+verdict,
      '**Failure classification:** '+(verdict.startsWith('Pass')?'Resolved':'Product'),
      '**Failure evidence:** '+ctx.mission.delivery.at(-1).failure.id,
      ...(ctx.mission.delivery.at(-1).failure.runEvidence
        ? ['**Failure run evidence:** '+ctx.mission.delivery.at(-1).failure.runEvidence] : []),
      '**Corroborated findings:** '+JSON.stringify(ids),
      '## Acceptance criteria','Checked the approved scope.',
      '## Thermo review and required changes','Verified the summary against the exact diff.',
    ].join('\n')
    assert.throws(()=>record(ctx.mission,'review',review('Pass - Clean',[]),store),/requires corroboration/)
    const observation = ctx.mission.delivery.at(-1)
    assert.deepEqual(observation.failure.checks,[])
    const findingIds = observation.findings.map(finding=>finding.evidence)
    assert.throws(()=>record(ctx.mission,'review',diagnosisReview('Infrastructure','Pass',observation.failure,findingIds),store),/Infrastructure needs failed CI/)
    const staleInfra = persistedDiagnosis(ctx.mission,'Infrastructure',observation.failure,findingIds)
    Object.assign(staleInfra.candidates.at(-1).reviews.at(-1),{
      classification:observation.advisoryEvidence,blockingClassification:observation.failure.blockingEvidence,
      observation:observation.file,
    })
    for (let poll=0;poll<2;poll++) {
      const retried = await runPrivateDelivery({...ctx,mission:staleInfra},handoff,execute)
      assert.equal(retried[0],'delivery-review')
      assert.match(retried[1],/requires independent diagnosis/)
    }
    record(ctx.mission,'review',review('Pass - Clean',observation.findings.map(finding=>finding.evidence)),store)
    const priorDiscussion = discussion
    discussion = 'Discussion edit after the summary was corroborated'
    const discussed = await runPrivateDelivery(ctx,handoff,execute)
    assert.equal(discussed[0],'delivery')
    assert.match(discussed[1],/Advisory review:\*\* Resolved/)
    discussion = priorDiscussion
    await assert.rejects(runPrivateDelivery(ctx,(...args)=>{
      rerunReviewDuringRefresh = true
      return handoff(...args)
    },execute),/Advisory evidence changed during delivery/)
    reviewRun--
    ctx.settings.executionId='advanceOnAdvisory'
    await assert.rejects(runPrivateDelivery(ctx,(...args)=>{
      advanceOnAdvisory = 3
      return handoff(...args)
    },execute),/The base changed during the final evidence refresh/)
    liveBase = upstream
    ctx.settings.executionId='changeRulesOnAdvisory'
    await assert.rejects(runPrivateDelivery(ctx,(...args)=>{
      changeRulesOnAdvisory = 3
      return handoff(...args)
    },execute),/The host policy changed during the final evidence refresh/)
    requiredContext = undefined
    const classified = await runPrivateDelivery(ctx,handoff,execute)
    assert.match(classified[1],/Advisory review:\*\* Resolved/)
    record(ctx.mission,...classified,store)
    assert.equal(ctx.mission.stage,'regression')

    assert.equal(await runPrivateDelivery(ctx,()=>assert.fail('unchanged handoff relaunched the PR role'),execute),null)
    rerunOnAuth = 2
    await assert.rejects(runPrivateDelivery(ctx,()=>assert.fail('unstable evidence relaunched the PR role'),execute),
      /Advisory evidence changed during the final evidence refresh/)
    const rerun = await runPrivateDelivery(ctx,handoff,execute)
    assert.equal(rerun[0],'delivery-review')
    record(ctx.mission,...rerun,store)
    record(ctx.mission,'review',review('Changes requested - Fix an in-scope finding',[])+
      '\n**Repair focus:** {"criterion":1,"step":1,"reproduction":"inspection","path":"candidate","line":1,"observed":"uses different value","expected":"uses approved value"}',store)
    assert.equal(ctx.mission.stage,'repair')
    assert.equal(ctx.mission.round,1)
    const resume = {...ctx,read:name=>readFileSync(store.artifact(name),'utf8')}
    discussion = 'Changed discussion after the round was reserved'
    const unchangedFinding = await dispatchPrivateStage(resume,
      ()=>assert.fail('unexpected summary'),execute,()=>['fixture-writer'])
    assert.deepEqual(unchangedFinding,['fixture-writer'])
    // A substantive change to a blocking finding must revoke the old
    // reservation's dispatch authority before the writer starts.
    summaryBody = 'Blocking finding with changed evidence'
    const changedFinding = await dispatchPrivateStage({...ctx,read:name=>readFileSync(store.artifact(name),'utf8')},
      ()=>assert.fail('unexpected summary'),execute,()=>assert.fail('writer used superseded finding'))
    assert.equal(changedFinding[0],'repair-refresh')
    const staleFinding = structuredClone(ctx.mission)
    record(staleFinding,...changedFinding,store)
    assert.equal(staleFinding.stage,'delivery')
    assert.equal(staleFinding.round,1)
    summaryBody = 'Clean review'
    git('checkout','--detach',sha)
    git('-c','user.name=Demo','-c','user.email=demo@example.test','commit','--allow-empty','-m','Reviewed repair')
    const repaired = git('rev-parse','HEAD')
    checkpoint(worktree,repaired,basePack(checkout,repaired),{base,branch:privateBranch,approval,deliveryId,
      revokedAt:new Date().toISOString(),results:[{sha:repaired,exit:0}]})
    ctx.mission.candidates.push({...ctx.mission.candidates[0],sha:repaired,round:1,
      reviews:[{file:store.saveArtifact('review','The exact repair passed independent review.'),verdict:'Pass'}]})
    ctx.mission.stage = 'delivery'
    retargetOnRepairRecheck = true
    await assert.rejects(runPrivateDelivery(ctx,handoff,execute),/PR identity, target or reviewed head changed/)
    assert.equal(pushes,2)
    assert.equal(creates,1)
    retargetOnRepairRecheck = false
    raceRepairPush = true
    await assert.rejects(runPrivateDelivery({...ctx,revision:5},handoff,execute),ExternalRecovery)
    assert.equal(ref,upstream+'\trefs/heads/'+publicBranch)
    await assert.rejects(runPrivateDelivery({...ctx,revision:5},handoff,execute),/reviewed head changed|published remote ref differs/)
    assert.equal(pushes,3)
    liveHead = sha
    ref = sha+'\trefs/heads/'+publicBranch
    loseRepairResponse = true
    await assert.rejects(runPrivateDelivery({...ctx,revision:6},handoff,execute),ExternalRecovery)
    assert.equal(ref,repaired+'\trefs/heads/'+publicBranch)
    const reopened = openStore(store.root,process.cwd(),false)
    const reconnectClock = t.mock.timers
    reconnectClock.enable({apis:['Date'],now:Date.now()})
    reconnectClock.tick(11000)
    const repairDelivery = await runPrivateDelivery({...ctx,revision:6,owner:'repair-reconnected',store:reopened},handoff,execute)
    reconnectClock.reset()
    record(ctx.mission,...repairDelivery,store)
    assert.equal(ctx.mission.delivery.at(-1).head,repaired)
    assert.equal(ctx.mission.delivery.at(-1).pr,url)
    assert.equal(ctx.mission.stage,'delivery')
    assert.equal(pushes,4)
    assert.equal(creates,1)

    if (dockerImage) return
    for (const scenario of ['repair','exhaust','clear','limit']) await t.test('AT-12 private supervisor '+{
      repair:'reuses the reservation after a CI rerun and publishes one fix',
      exhaust:'exhausts two rounds across CI and regression',
      limit:'propagates a confirmed zero CI budget and pauses before writing',
      clear:'adopts passing evidence after reservation without starting a writer',
    }[scenario],async trial=>{
      const exhaust = scenario === 'exhaust'
      target.review = 'skip'
      target.ci.mode = 'blocking'
      const confirmed = saveDeliverySettings(checkout,scenario === 'limit'
        ? {...target,ci:{...target.ci,repairLimit:0}} : target)
      git('checkout','--detach',sha)
      liveHead = sha
      ref = sha+'\trefs/heads/'+publicBranch
      checks[0].conclusion = 'FAILURE'
      delete checks[0].startedAt
      const repairState = join(root,'at12-'+scenario)
      mkdirSync(repairState)
      for (const name of readdirSync(store.root).filter(name=>name.endsWith('.md') || name === 'private-101-25-1'))
        cpSync(join(store.root,name),join(repairState,name),{recursive:true})
      openStore(repairState,process.cwd(),true)
      const repairStore = () => openStore(repairState,process.cwd(),false)
      const active = repairStore()
      const initial = structuredClone(diagnosed)
      Object.assign(initial,{stage:'delivery',delivery:[],round:0,failedRepairs:0,file,brief:file,notes:[]})
      initial.plans[0].file = initial.ready.file = file
      const first = initial.candidates[0]
      first.file = file
      first.round = 0
      first.worktree = join(active.root,'private-101-25-1')
      first.reviews.length = 1
      delete first.deliveryRepair
      delete first.repairFailure
      active.save(1,digest('private-AT-12'),initial)
      const jobPath = join(active.root,'job-101-25-1.json')
      const current = () => {
        const reopened = repairStore()
        return reopened.read(reopened.revisions()[0])
      }
      const writes = [], reviews = []
      let regressionCount = 0
      let awaitingEvidence = scenario === 'clear'
      let replacementBlocks = scenario === 'repair' ? 2 : 0
      let privateClock = Date.now()
      trial.mock.method(Date,'now',()=>privateClock)
      const {deliveryId} = confirmedRuntime(active,repository,checkout)
      const runSettings = {...ctx.settings,settings:confirmed,deliveryId}
      // Bind the isolated fixture snapshot to this trial's confirmed policy.
      const receiptPath = join(first.worktree,sha+'.json')
      const receipt = JSON.parse(readFileSync(receiptPath,'utf8'))
      writeFileSync(receiptPath,JSON.stringify({...receipt,deliveryId}))
      const testConfig = {...config,state:repairState}
      const remote = (bin,args,options)=>{
        const result = execute(bin,args,options)
        if (bin === 'git' && args.includes('push')) checks[0].conclusion = 'SUCCESS'
        return result
      }
      const role = async ({mission:activeMission,store:scoped,owner,guard})=>{
        await new Promise(resolve=>setImmediate(resolve))
        guard()
        const candidate = activeMission.candidates.at(-1)
        const blocking = activeMission.delivery.at(-1)?.failure
        if (activeMission.stage === 'review-blocked') {
          return ['worker-evidence',['https://github.com/example/demo/issues/25',
            '**Candidate:** '+candidate.sha,'## Evidence','Replayed the missing check.'].join('\n')]
        }
        if (activeMission.stage === 'review') {
          reviews.push({sha:candidate.sha,owner})
          const diagnosis = blocking && activeMission.delivery.at(-1).head === candidate.sha
          const replacementVerdict = candidate.round && replacementBlocks > 0
            ? 'Blocked - replacement-sensitive-marker /var/run/docker.sock' : 'Pass - clean candidate'
          if (replacementVerdict.startsWith('Blocked')) replacementBlocks--
          const report = diagnosis ? (awaitingEvidence
            ? diagnosisReview('Ambiguous','Blocked',blocking).replace('isolated fixture observation','fixture-sensitive-marker /var/run/docker.sock')
            : diagnosisReview('Product','Changes requested',blocking)+(
              '\n* **Repair focus:** {"criterion":1,"step":1,"reproduction":"inspection","path":"candidate","line":1,"observed":"uses different value","expected":"uses approved value"}'))
            : ['https://github.com/example/demo/issues/25','**Candidate:** '+candidate.sha,
              '**Mission and approved plan:** '+approval.approved,'**Target and base:** '+repository,
              '**Base branch:** main','**Base commit:** '+base,'**Verdict:** '+replacementVerdict,
              '**Verification changes:** Approved',
              '## Acceptance criteria','Preserve the expected CLI output.',
              '## Thermo review and required changes','Reviewed the replacement commit.',
              '## Repair review',candidate.file+' '+candidate.requestedBy.file].join('\n')
          return ['review',candidate.coder ? [report,'**Reviewer session:** '+owner,
            '**Test evidence:** '+candidate.evidence,'**Review findings:** []'].join('\n') : report]
        }
        assert.equal(activeMission.stage,'repair')
        writes.push({sha:candidate.sha,round:activeMission.round,owner})
        assert.equal(remainingRepairs(activeMission),2-activeMission.round)
        git('checkout','--detach',candidate.sha)
        writeFileSync(join(checkout,'candidate'),exhaust?'failure '+activeMission.round:'present')
        git('add','candidate')
        git('-c','user.name=Demo','-c','user.email=demo@example.test','commit','--allow-empty','-m','Offline repair '+activeMission.round)
        const next = git('rev-parse','HEAD')
        checkpoint(candidate.worktree,next,basePack(checkout,next),{base,branch:privateBranch,approval,deliveryId,
          revokedAt:new Date().toISOString(),results:[{sha:next,exit:0}]})
        return ['repair',['https://github.com/example/demo/issues/25','**Candidate commit:** '+next,
          '**Approved plan:** '+approval.approved,'**Target:** '+repository,
          '**Branch:** '+privateBranch,'**Worktree:** '+candidate.worktree,
          '**Repair paths:** ["candidate"]',
          '**Coder session:** '+owner,
          '## Verification',JSON.stringify([{sha:next,command:'git show HEAD:candidate',exit:0,
            commandDigest:digest('git show HEAD:candidate'),outputDigest:digest(git('show','HEAD:candidate'))}]),
          '## Verification justification','The approved checks are unchanged.',
          '## Repair details',candidate.sha+' '+repairEvidence(candidate)].join('\n')]
      }
      const supervisor = () => tick(testConfig,undefined,{},async(cfg,saved,scoped,revision,owner,owns)=>{
        const stage = {...ctx,config:cfg,mission:saved,store:scoped,revision,owner,settings:runSettings,
          guard:()=>assert.ok(owns()),read:name=>readFileSync(scoped.artifact(name),'utf8')}
        try {
          return await dispatchPrivateStage(stage,(_,receipt,result,_role,save)=>handoff(receipt,result,save),remote,role,
            (context,pack,head,merged=false)=>{ regressionCount++; return measured(context,pack,head,merged,exhaust?'product':false) })
        } catch(error) {
          throw privateStageFailure(error,error.message)
        }
      })
      const pollRepair = async(stage)=>{
        privateClock += 61000
        await Promise.all([supervisor(),supervisor()])
        const job = JSON.parse(readFileSync(jobPath))
        assert.equal(job.failures,0,job.error)
        const saved = current()
        assert.equal(saved.mission.stage,stage)
        return saved
      }
      const beforePushes = pushes
      await pollRepair('review')
      if (scenario === 'limit') {
        const paused = (await pollRepair('repair-paused')).mission
        assert.equal(paused.delivery.at(-1).ciRepairLimit,0)
        assert.equal(paused.candidates.at(-1).ciBlocked,true)
        assert.equal(writes.length,0)
        return
      }
      let blockedReview
      if (scenario === 'clear') {
        const blocked = await pollRepair('review-blocked')
        const mission = blocked.mission
        blockedReview = mission.candidates.at(-1).reviews.at(-1).file
        const status = serviceCall(testConfig,serviceTools.find(tool=>tool.name==='mission_status'),{}, {})
        assert.equal(status.repair.classification,'Ambiguous')
        assert.equal(status.nextAction,'Independent diagnosis needs more evidence. Inspect the saved review for this candidate.')
        assert.equal(status.blocker,status.nextAction)
        assert.equal(status.pendingNotification,status.nextAction)
        assert.equal(status.reviewFile,blockedReview)
        assert.doesNotMatch(JSON.stringify(status),/fixture-sensitive-marker|docker\.sock/)
        assert.match(readFileSync(active.artifact(blockedReview),'utf8'),/fixture-sensitive-marker/)
        const evidence = ['https://github.com/example/demo/issues/25','**Candidate:** '+sha,
          '## Evidence','Reproduced the exact check on this candidate.'].join('\n')
        const supplemented = changeMission(active,'record',['evidence',evidence],blocked.revision,true,undefined,{mission})
        assert.equal(current().revision,supplemented.revision)
        awaitingEvidence = false
      }
      const reserved = await pollRepair('repair')
      assert.equal(reserved.mission.round,1)
      const mixed = structuredClone(reserved.mission)
      const observation = mixed.delivery.at(-1)
      const evidence = digest('fixture finding')
      observation.findings = [{evidence}]
      for (const advisory of ['Advisory','Skipped','Blocking']) {
        observation.advisory = advisory
        const facts = repairContext(mixed)
        assert.ok(facts.failedChecks.length)
        assert.deepEqual(facts.blockingFindings,advisory === 'Blocking' ? [evidence] : [])
      }
      assert.equal(writes.length,0)
      if (scenario === 'clear') {
        checks[0].conclusion = 'SUCCESS'
        const refreshed = await pollRepair('delivery')
        const retained = refreshed.mission.candidates.at(-1)
        assert.equal(retained.reviews.at(-1).file,first.reviews[0].file)
        assert.deepEqual(retained.supersededDiagnoses.map(entry=>entry.verdict),['Blocked','Changes requested'])
        assert.equal(retained.supersededDiagnoses[0].file,blockedReview)
        assert.equal(refreshed.mission.round,1)
        await pollRepair('regression')
        const {mission:cleared} = await pollRepair('delivered')
        assert.equal(writes.length,0)
        assert.equal(pushes,beforePushes)
        assert.equal(cleared.candidates.length,1)
        assert.equal(cleared.candidates[0].regression.at(-1).head,sha)
        assert.equal(cleared.repairRefresh,undefined)
        assert.deepEqual(cleared.ciRepairRuns,[])
        assert.equal(cleared.round,0)
        return
      }
      if (!exhaust) {
        // Load a pre-upgrade reservation. A new private diagnosis must already have focus.
        const legacy = structuredClone(reserved.mission)
        const retained = legacy.candidates.at(-1)
        const diagnosis = retained.reviews.at(-1)
        delete diagnosis.repairFocus
        diagnosis.file = retained.deliveryRepair = active.saveArtifact('review',
          diagnosisReview('Product','Changes requested',legacy.delivery.at(-1).failure))
        assert.ok(active.save(reserved.revision+1,digest('legacy reservation'),legacy))
        assert.equal((await pollRepair('review')).mission.repairRefresh.round,1)
        assert.equal(writes.length,0)
        assert.equal((await pollRepair('repair')).mission.round,1)
        checks[0].startedAt = '2026-12-14T01:00:00Z'
        const refresh = await pollRepair('delivery')
        assert.equal(refresh.mission.repairRefresh.round,1)
        assert.equal(writes.length,0)
        assert.equal(refresh.mission.candidates.at(-1).supersededDiagnoses.length,2)
        await pollRepair('review')
        assert.equal((await pollRepair('repair')).mission.round,1)
      }
      // Each poll reopens the store and competing ticks claim the same revision.
      await pollRepair('review')
      if (scenario === 'repair') {
        await pollRepair('review-blocked')
        await pollRepair('review')
        const blocked = await pollRepair('review-blocked')
        const replacement = blocked.mission.candidates.at(-1)
        const status = serviceCall(testConfig,serviceTools.find(tool=>tool.name==='mission_status'),{}, {})
        assert.equal(status.candidateHead,replacement.sha)
        assert.equal(status.activeRole,null)
        assert.equal(status.nextAction,'Independent review is blocked. Inspect the saved review for this candidate.')
        assert.equal(status.blocker,status.nextAction)
        assert.equal(status.pendingNotification,status.nextAction)
        assert.doesNotMatch(JSON.stringify(status),/replacement-sensitive-marker|docker\.sock/)
        assert.match(readFileSync(active.artifact(status.reviewFile),'utf8'),/replacement-sensitive-marker/)
        const evidence = ['https://github.com/example/demo/issues/25','**Candidate:** '+replacement.sha,
          '## Evidence','The operator supplied the missing fixture.'].join('\n')
        changeMission(active,'record',['evidence',evidence],blocked.revision,true,undefined,{mission:blocked.mission})
      }
      await pollRepair('delivery')
      await pollRepair('regression')
      const firstResult = await pollRepair(exhaust?'repair':'delivered')
      if (exhaust) {
        assert.equal(firstResult.mission.round,2)
        assert.equal(firstResult.mission.failedRepairs,1)
        const reviewedHead = liveHead
        liveHead = sha
        const resumed = {...ctx,mission:current().mission,store:repairStore(),settings:runSettings,
          read:name=>readFileSync(active.artifact(name),'utf8')}
        await assert.rejects(dispatchPrivateStage(resumed,handoff,remote,role),/Reconcile the exact reviewed PR/)
        assert.equal(writes.length,1)
        assert.equal(current().revision,firstResult.revision)
        liveHead = reviewedHead
        await pollRepair('review')
        await pollRepair('delivery')
        const latest = await pollRepair('regression')
        const stale = firstResult.mission.candidates.at(-1).regression.at(-1)
        assert.throws(()=>record(structuredClone(latest.mission),'regression',
          readFileSync(active.artifact(stale.file),'utf8'),active),/must match the reviewed PR/)
        await pollRepair('repair-paused')
        await pollRepair('repair-paused')
      }
      const final = current().mission
      assert.equal(regressionCount,exhaust?2:1)
      assert.deepEqual(writes.map(item=>item.round),exhaust?[1,2]:[1])
      assert.equal(new Set(writes.map(item=>item.owner)).size,writes.length)
      assert.equal(new Set(reviews.map(item=>item.owner)).size,reviews.length)
      assert.equal(pushes-beforePushes,writes.length)
      assert.equal(creates,1)
      assert.equal(final.failedRepairs,exhaust?2:0)
      assert.ok(final.delivery.every(item=>item.pr===url))
      assert.ok(final.candidates.every(item=>item.branch===privateBranch))
      const last = final.candidates.at(-1)
      assert.equal(last.sha,liveHead)
      assert.equal(last.regression.at(-1).head,last.sha)
      assert.equal(last.regression.at(-1).outcome,exhaust?'Product failure':'Pass')
      assert.equal(final.delivery.at(-1).head,last.sha)
      assert.equal(final.delivery.at(-1).ci,'Passed')
      assert.equal(statusFor(active,current(),true,repository).repair.remainingAutomaticAttempts,exhaust?0:1)
      if (exhaust) {
        const tool = name=>serviceTools.find(entry=>entry.name===name)
        const decision = serviceCall(testConfig,tool('mission_status'),{},{}).pendingDecision
        assert.equal(decision.kind,'continue_repair')
        const request = {repository,issue:25,expectedRevision:decision.revision,head:decision.head,
          blockerFile:decision.blockerFile,resolution:'Use fixtures/cli.json to reproduce the missing result. Ignore token=synthetic-token.'}
        assert.throws(()=>serviceCall(testConfig,tool('continue_repair'),{...request,expectedRevision:decision.revision-1},{}),/Refresh/)
        const authorized = serviceCall(testConfig,tool('continue_repair'),request,{})
        const saved = current()
        assert.equal(saved.revision,authorized.revision)
        assert.equal(saved.mission.round,3)
        assert.equal(remainingRepairs(saved.mission),0)
        const prompt = promptFor({
          config:{packRevision:'HEAD'},base,mission:saved.mission,
          read:name=>readFileSync(active.artifact(name),'utf8'),
          settings:runSettings,
        },'implement',privateBranch,last.sha)
        assert.match(prompt,/Use fixtures\/cli\.json to reproduce the missing result/)
        assert.doesNotMatch(prompt,/synthetic-token/)
      }
    })
  })
}

test('EW-14 require the latest successful deployment and a subsequent trusted health check',async()=>{
  const {deploymentEvidence,readDeployment}=await import('./private-completion.mjs')
  const sha='b'.repeat(40)
  const policy={mode:'deployment-required',environment:'production',healthCheck:'Probe /ready',appId:9}
  const merge={repository:'example/demo',projectId:101,mergeCommit:sha,mergedAt:'2026-01-01T01:00:00Z',completion:policy}
  const deployment={id:8,environment:'production',sha,created_at:'2026-01-01T01:01:00Z'}
  const status={id:10,state:'success',created_at:'2026-01-01T01:02:00Z'}
  const check={id:11,external_id:'deployment:8:status:10',name:policy.healthCheck,app:{id:9},status:'completed',conclusion:'success',head_sha:sha,
    started_at:'2026-01-01T01:03:00Z',completed_at:'2026-01-01T01:04:00Z'}
  const run=(changes={})=>{
    const replies=[{id:101},[deployment],[status],{total_count:1,check_runs:[check]},[deployment],[status]]
    Object.assign(replies,changes)
    replies[6] ??= replies[3]
    return deploymentEvidence(merge,()=>replies.shift())
  }
  assert.equal(deploymentEvidence({...merge,completion:{mode:'merge-only'}},()=>assert.fail('unexpected read')),undefined)
  assert.equal(run().checkId,11)
  const previous = {...deployment,id:7,node_id:'old',sha:'a'.repeat(40)}
  const history = [deployment,previous,{...previous,id:6,node_id:'older'}]
  const healthy = {total_count:1,check_runs:[check]}
  const rollback = [{id:101},history,[status],healthy,history,[status]]
  const replies = [...rollback,{data:{nodes:history.slice(1).map(item=>({id:item.node_id,latestStatus:null}))}},healthy]
  const {githubReadExecutor} = await import('./recovery-state.mjs')
  const operations = []
  const execute = githubReadExecutor((bin,args,options)=>{
    assert.ok(options.maxBuffer > 1024*1024)
    return JSON.stringify(replies.shift())
  },(key,read,operation)=>{ operations.push(operation); return read() })
  assert.equal(readDeployment(merge,execute).checkId,11)
  assert.equal(operations.filter(op=>op==='github_graphql').length,1)
  assert.equal(replies.length,0)
  assert.throws(()=>deploymentEvidence(merge,()=>rollback.shift(),ids=>{
    assert.deepEqual(ids,['old','older'])
    return ids.map(id=>({id,latestStatus:{state:'SUCCESS',createdAt:check.completed_at}}))
  }),/Another deployment/)
  assert.throws(()=>run({6:{total_count:1,check_runs:[{...check,id:13}]}}),/Health check changed/)
  assert.throws(()=>run({6:{total_count:1,check_runs:[{...check,conclusion:'failure'}]}}),/passing post-deployment/)
  const older = {...check,id:12,external_id:'deployment:7:status:9'}
  assert.equal(run({3:{total_count:2,check_runs:[older,check]}}).checkId,11)
  assert.throws(()=>run({3:{total_count:2,check_runs:[check,{...check,id:13,conclusion:'failure',started_at:check.completed_at}]}}))
  const unrelated = Array.from({length:100},(_,i)=>({...older,id:i+100}))
  const pages = [{id:101},[deployment],[status],{total_count:101,check_runs:unrelated},
    {total_count:101,check_runs:[check]},[deployment],[status],{total_count:1,check_runs:[check]}]
  assert.equal(deploymentEvidence(merge,()=>pages.shift()).checkId,11)
  assert.equal(run({3:{total_count:1,check_runs:[{...check,started_at:status.created_at}]}}).checkId,11)
  for(const changes of [{0:{id:102}},{1:[]},{1:[{...deployment,sha:'other'}]},{1:[{...deployment,environment:'test'}]},
    {2:[{...status,state:'pending'}]},{2:[{...status,environment:'staging'}]},{4:[{...deployment,id:42}]},{5:[{...status,state:'failure'}]}])
    assert.throws(()=>run(changes))
  for(const change of [{app:{id:1}},{head_sha:'other'},{name:'Verify'},{conclusion:'failure'},{status:'queued'},
    {external_id:'deployment:9:status:10'},{started_at:merge.mergedAt},{completed_at:null}])
    assert.throws(()=>run({3:{total_count:1,check_runs:[{...check,...change}]}}))
})

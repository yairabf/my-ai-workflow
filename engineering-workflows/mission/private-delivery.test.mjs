import {tick} from './service.mjs'
import {privateStageFailure} from './private-stage.mjs'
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
import {record,repairPause} from './transitions.mjs'
import {deliveryHandoff,runPrivateDelivery} from './private-delivery.mjs'
import {saveRecipe} from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'
import {saveApprovalSettings} from './approval-settings.mjs'
import {confirmedRuntime,exerciseCompletion} from './fixtures/private-completion.mjs'
import {advanceDelivery} from './private-completion.mjs'
import {provisionDeliveryReceipt} from './private-role.mjs'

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
  const gh = (cmd,...args) => {
    if (cmd === 'pr') return '[{"name":"Verify","state":"SUCCESS","bucket":"pass"}]'
    if (args.includes('--paginate')) return '[[{"type":"required_status_checks","parameters":{"required_status_checks":[{"context":"Version"}]}}],[]]'
    return '{"name":"main","protected":false}'
  }
  assert.deepEqual(currentRequiredChecks(gh,'example/demo','pr','workflow/issue-25','main').checks,[
    {name:'Verify',state:'SUCCESS',bucket:'pass'},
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

for (const dockerImage of [null,process.env.EW_PRIVATE_TEST_IMAGE]) {
  test(dockerImage ? 'Docker delivery role receives a verified candidate after lost publication responses' :
    'delivery reconciles lost responses with one branch and PR',{skip:dockerImage === undefined},async t=>{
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
    saveDeliverySettings(checkout,target)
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
    let hostObservations = 0
    let reviewRun = 1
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
          liveHead = nextHead
          ref = liveHead+'\trefs/heads/'+publicBranch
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
        return JSON.stringify({data:{repository:{pullRequest:{headRefOid:liveHead,
          comments:{pageInfo,totalCount:2,nodes:[
            {id:'summary',body:'Clean review',url:url+'#issuecomment-1',author:{login:'github-actions'}},
            {id:'marker',body:`<!-- ew-ocr:v1 ${sha} 21 ${reviewRun} -->\nOpenCodeReview summary: ${url}#issuecomment-1`,
              url:url+'#issuecomment-2',author:{login:'github-actions'}},
          ]},reviews:{pageInfo,nodes:[]},reviewThreads:{pageInfo,nodes:[]},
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
    const guard=ctx.guard
    const outage=new ExternalRecovery({outcome:'waiting',nextAttempt:Date.now()+10000},['fixture'])
    ctx.guard=()=>{ if (receipts.length) throw outage }
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),error=>error===outage)
    ctx.guard=guard
    ctx.owner='fixture-resumed'
    const [blockedKind,blocked] = await runPrivateDelivery(ctx,summarize,execute)
    now.mock.restore()
    assert.equal(receipts.length,1)
    record(ctx.mission,blockedKind,blocked,store)
    assert.equal(ctx.mission.stage,'delivery')
    assert.equal(ctx.mission.delivery.at(-1).receipt,receipts[0])
    assert.equal(await runPrivateDelivery(ctx,()=>assert.fail('unchanged observation relaunched the PR role'),execute),null)
    assert.match(blocked,/Blocking CI or review findings require operator intervention/)
    checks[0].startedAt = '2026-12-13T19:00:00Z'
    await assert.rejects(runPrivateDelivery(ctx,async(receipt,result,save)=>{
      await summarize(receipt,result,save)
      checks[0].startedAt = '2026-12-13T19:05:00Z'
    },execute),/PR evidence changed during the role handoff/)
    const refreshed = await runPrivateDelivery(ctx,summarize,execute)
    record(ctx.mission,...refreshed,store)
    assert.notEqual(ctx.mission.delivery.at(-1).receipt,receipts[0])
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
    assert.ok(handoffs({...ctx.mission,notes:[]}).includes(receipts[0]))
    assert.ok(handoffs({...ctx.mission,notes:[]}).includes(receipts.at(-1)))
    assert.notEqual(receipts[0],receipts[1])
    assert.equal(JSON.parse(readFileSync(store.artifact(receipts[0]),'utf8')).outcome,'wait')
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
      '**Corroborated findings:** '+JSON.stringify(ids),
      '## Acceptance criteria','Checked the approved scope.',
      '## Thermo review and required changes','Verified the summary against the exact diff.',
    ].join('\n')
    assert.throws(()=>record(ctx.mission,'review',review('Pass - Clean',[]),store),/requires corroboration/)
    const observation = ctx.mission.delivery.at(-1)
    record(ctx.mission,'review',review('Pass - Clean',observation.findings.map(finding=>finding.evidence)),store)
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
    record(ctx.mission,'review',review('Changes requested - Fix an in-scope finding',[]),store)
    assert.equal(ctx.mission.stage,'repair-paused')
    const decision = repairPause(ctx.mission)
    assert.equal(decision.head,sha)
    assert.equal(decision.cause,'delivery-classification')
    record(ctx.mission,'continue','https://github.com/example/demo/issues/25\n\n## Resolution\nApply the reviewed correction.',store)
    assert.equal(ctx.mission.stage,'repair')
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
    const repairDelivery = await runPrivateDelivery(ctx,handoff,execute)
    record(ctx.mission,...repairDelivery,store)
    assert.equal(ctx.mission.delivery.at(-1).head,repaired)
    assert.equal(ctx.mission.delivery.at(-1).pr,url)
    assert.equal(ctx.mission.stage,'delivery')
    assert.equal(pushes,3)
    assert.equal(creates,1)
  })
}

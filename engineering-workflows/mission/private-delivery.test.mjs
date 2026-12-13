import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {saveDeliverySettings} from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import {currentRequiredChecks} from '../builder/check-evidence.mjs'
import {basePack,checkpoint,docker,workspace} from './private-workspace.mjs'
import {handoffs,openStore} from './store.mjs'
import {record} from './transitions.mjs'
import {runPrivateDelivery} from './private-delivery.mjs'
import {provisionDeliveryReceipt} from './private-role.mjs'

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
  assert.throws(()=>currentRequiredChecks((cmd,...args)=>args.includes('--paginate')?'[null]':gh(cmd,...args),
    'example/demo','pr','workflow/issue-25','main'),/active branch rules/)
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
    git('-c','user.name=Demo','-c','user.email=demo@example.test','commit','--allow-empty','-m','Reviewed')
    const sha = git('rev-parse','HEAD')
    git('checkout','--detach',base)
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
    checkpoint(worktree,sha,basePack(checkout,sha),{base,branch:privateBranch,approval,deliveryId:'policy',
      revokedAt:new Date().toISOString(),results:[{sha,exit:0}]})
    const ctx = {approval,base,store,revision:4,owner:'fixture-owner',
      settings:{deliveryConfirmed:true,settings:target,recipe:{revision:'recipe'},deliveryId:'policy'},
      mission:{projectId:101,repository,number:25,startedRevision:1,stage:'delivery',
        ready:{base:'main',checkout},plans:[approval],delivery:[],candidates:[{sha,branch:privateBranch,worktree,
          evidence:store.saveArtifact('checks','Passed tests'),reviews:[{verdict:'Pass',file:store.saveArtifact('review','Pass')}]}]}}
    let allowed = true
    ctx.guard = () => assert.ok(allowed,'Authority revoked')
    const url = 'https://github.com/example/demo/pull/8'
    const checks = [{name:'Verify',conclusion:'SUCCESS',detailsUrl:url+'/checks/42'}]
    let ref = '', pr = false, pushes = 0, creates = 0
    let verdict = 'wait'
    let liveTarget = 'main'
    let duplicate = false
    let interruptBeforePush = true
    let hostObservations = 0
    const receipts = []
    const live = () => ({url,state:'OPEN',headRefOid:sha,headRefName:publicBranch,baseRefName:liveTarget,
      headRepositoryOwner:{login:'example'},headRepository:{name:'demo'},statusCheckRollup:checks})
    const execute = (binary,args,options) => {
      assert.equal(options.env.EW_PRIVATE_SENTINEL,undefined)
      if (binary === 'git' && args.includes('ls-remote')) return ref
      if (binary === 'git' && args.includes('push')) {
        assert.ok(args.includes('--force-with-lease=refs/heads/'+publicBranch+':'))
        pushes++
        if (interruptBeforePush) {
          interruptBeforePush = false
          throw new Error('Lost push before remote effect')
        }
        ref = sha+'\trefs/heads/'+publicBranch
        throw new Error('Lost push response')
      }
      if (binary === 'git') return execFileSync(binary,args,options)
      if (args.includes('user')) return 'fixture'
      if (args.includes('repos/'+repository)) return JSON.stringify({id:101,full_name:repository,
        permissions:{push:true},default_branch:'main'})
      if (args.some(arg=>arg.startsWith('repos/'+repository+'/pulls?'))) return JSON.stringify([pr ? Array.from({length:duplicate ? 2 : 1},(_,index)=>({
        number:8+index,base:{ref:'main',repo:{id:101}},head:{ref:publicBranch,repo:{id:101}},
      })) : []])
      if (args.some(arg=>arg.includes('/compare/'))) return JSON.stringify({status:'ahead',merge_base_commit:{sha:base}})
      if (args.some(arg=>arg.includes('/rules/branches/'))) {
        hostObservations++
        return '[[]]'
      }
      if (args.some(arg=>arg.endsWith('/branches/main'))) return JSON.stringify({name:'main',protected:false,commit:{sha:upstream}})
      if (args[1] === 'create') {
        creates++
        pr = true
        throw new Error('Lost create response')
      }
      if (args[1] === 'checks') return '[]'
      if (args.at(-1) === '.headRefOid') return sha
      if (args[1] === 'view' && pr) return JSON.stringify(live())
      throw new Error('Unexpected fixture command: '+args.join(' '))
    }
    const summarize = async(receipt,result) => {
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
      return store.saveArtifact('pr',JSON.stringify({receipt,session:ctx.owner,document:'Verified handoff'}))
    }
    ctx.settings.deliveryConfirmed = false
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/Confirm trusted delivery/)
    ctx.settings.deliveryConfirmed = true
    ctx.mission.candidates[0].branch = 'mission/wrong'
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/restore the independently reviewed/)
    ctx.mission.candidates[0].branch = privateBranch
    assert.equal(pushes+creates,0)
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/delivery command failed|Lost push before remote effect/)
    ctx.owner = 'fixture-reconnect'
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/Lost push response/)
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/Lost create response/)
    allowed = false
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/Authority revoked/)
    allowed = true
    checks[0].conclusion = 'FAILURE'
    const [blockedKind,blocked] = await runPrivateDelivery(ctx,summarize,execute)
    record(ctx.mission,blockedKind,blocked,store)
    assert.equal(ctx.mission.stage,'delivery')
    assert.equal(ctx.mission.delivery.at(-1).receipt,receipts[0])
    assert.equal(await runPrivateDelivery(ctx,()=>assert.fail('unchanged observation relaunched the PR role'),execute),null)
    assert.match(blocked,/Blocking CI or review findings require operator intervention/)
    checks[0].conclusion = 'SUCCESS'
    verdict = 'ready'
    liveTarget = 'other'
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/PR identity, target or reviewed head changed/)
    liveTarget = 'main'
    duplicate = true
    await assert.rejects(runPrivateDelivery(ctx,summarize,execute),/Reconcile the existing PR/)
    duplicate = false
    await assert.rejects(runPrivateDelivery(ctx,async(receipt,result)=>{
      const handoff = await summarize(receipt,result)
      checks[0].detailsUrl = url+'/checks/43'
      return handoff
    },execute),/PR evidence changed during the role handoff/)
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
    const observationsBeforeNonBlocking = hostObservations
    target.ci.mode = 'non-blocking'
    saveDeliverySettings(checkout,target)
    ctx.mission.stage = 'delivery'
    ctx.mission.delivery = []
    const [nonBlockingKind,nonBlockingDocument] = await runPrivateDelivery(ctx,
      (receipt)=>store.saveArtifact('pr',JSON.stringify({receipt,session:ctx.owner})),execute)
    assert.equal(nonBlockingKind,'delivery')
    assert.match(nonBlockingDocument,/Host policy evidence/)
    assert.ok(hostObservations > observationsBeforeNonBlocking)

  })
}

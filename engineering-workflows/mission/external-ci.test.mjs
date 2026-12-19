import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openStore, digest } from './store.mjs'
import { record, repairPause, currentDeliveryDiagnosis } from './transitions.mjs'
import { changeMission } from './controller.mjs'
import { inspectExternalCI, admitExternalCI, claimExternalDiagnosis, commitExternalDiagnosis, externalCIStatus, externalDigest, externalCIHost } from './external-ci.mjs'
import { dispatchPrivateStage } from './private-stage.mjs'
import { eligibleTurns } from './service.mjs'
import { reserveMission, startMission } from './start-issue.mjs'
import { runPrivateRole, summarizePrivateDelivery, regressionSession } from './private-role.mjs'
import { runPrivateDelivery, deliveryHandoff } from './private-delivery.mjs'
import { advanceDelivery, mergeAfterRefresh } from './private-completion.mjs'
import { runRegression } from './private-regression.mjs'
import { deliveryRole } from '../builder/delivery-role.mjs'
import { planStage } from './pi-planning.mjs'
import { publishCandidate } from '../builder/delivery.mjs'
import { mergeReviewedPR } from '../builder/merge.mjs'
import { saveDeliverySettings } from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import { implementation, review, commits, issue } from './fixtures/mission-fixture.mjs'

const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])) : value
const envelope = (key,payload) => ({payload,signature:sign(null,Buffer.from(JSON.stringify(canonical(payload))),key.privateKey).toString('base64')})
const publicKey = key=>key.publicKey.export({type:'spki',format:'pem'})
const focus = {criterion:1,step:1,reproduction:'inspection',path:'help.js',line:1,observed:'omits output',expected:'produces output'}
function fixture(t,limit, priorRun=false, verificationChanges=false) {
  const dir=mkdtempSync(join(tmpdir(),'ew-external-ci-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const checkout=join(dir,'checkout'), worktree=join(dir,'external-private'), state=join(dir,'state')
  mkdirSync(checkout)
  const git=(cwd,...args)=>execFileSync('git',['-C',cwd,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
  git(checkout,'init','-b','main'); git(checkout,'config','user.email','fixture@example.test'); git(checkout,'config','user.name','Fixture')
  writeFileSync(join(checkout,'help.js'),'console.log("help")\n'); git(checkout,'add','help.js'); git(checkout,'commit','-m','base')
  const base=git(checkout,'rev-parse','HEAD')
  git(checkout,'worktree','add','-b','feature/help',worktree)
  writeFileSync(join(worktree,'help.js'),'console.log("help option")\n'); git(worktree,'add','help.js'); git(worktree,'commit','-m','candidate')
  const head=git(worktree,'rev-parse','HEAD')
  const command='node help.js', output=execFileSync(process.execPath,['help.js'],{cwd:worktree,encoding:'utf8'})
  assert.match(output,/help option/)
  // Independently materialize the reviewed Git object, outside the writer workspace.
  const readOnly=join(dir,'independent-review'); mkdirSync(readOnly)
  writeFileSync(join(readOnly,'help.js'),git(checkout,'show',head+':help.js')+'\n',{mode:0o400})
  assert.equal(execFileSync(process.execPath,['help.js'],{cwd:readOnly,encoding:'utf8',env:{}}),output)
  assert.equal(git(worktree,'status','--porcelain'),'')
  const policy=saveDeliverySettings(checkout,{remote:'origin',host:'github.com',repository:'example/demo',account:null,connection:'manual',base:'main',ci:{mode:'blocking',checks:['Verify','Lint'],...(limit!==undefined && {repairLimit:limit})},review:'skip'})
  const reopen=()=>openStore(state,process.cwd(),true)
  const store=reopen(), save=(kind,text)=>store.saveArtifact(kind,text)
  let mission={projectId:101,repository:'example/demo',number:7,startedRevision:1,stage:'approval',
    file:save('mission',issue),ready:{file:save('ready',`**Starting commit:** ${base}`),checkout,base:'main'},
    brief:save('brief','fixture'),plans:[{file:save('plan','**Decision:** Pending'),requiredTests:[command]}],
    notes:[],delivery:[],candidates:[],round:0,failedRepairs:0,reviewRounds:6,blockingRounds:6,privatePlan:true}
  store.save(1,digest('start'),mission)
  changeMission(store,'approve',[mission.plans[0].file],1)
  mission=store.read(2).mission
  const testEvidence={command,commandDigest:digest(command),exit:0,sha:head,outputDigest:digest(output)}
  record(mission,'candidate',issue+'\n'+implementation({worktree},mission.plans[0].approved,head)
    .replace('## Verification','**Coder session:** fixture-writer\n## Verification')
    .replace('node cli.mjs --help returned the option.',JSON.stringify([testEvidence]))+
    (verificationChanges?'\n**Verification changes:** ["help.js"]\n## Verification justification\nApproved coverage.':''),store)
  store.save(3,digest('candidate'),mission)
  record(mission,'review',issue+'\n'+review(mission.plans[0].approved,head,'Pass - independently verified').replace(commits[4],base)+
    `\n**Reviewer session:** original-reviewer\n**Test evidence:** ${mission.candidates[0].evidence}\n**Review findings:** []${verificationChanges?'\n**Verification changes:** Approved':''}`,store)
  const candidate=mission.candidates[0]
  const keys=Array.from({length:3},()=>generateKeyPairSync('ed25519'))
  const runs=[{name:'Lint',workflow:3,run:21,attempt:1,job:31,conclusion:'SUCCESS'},
    {name:'Verify',workflow:4,run:22,attempt:2,job:32,conclusion:'FAILURE'}]
  if (priorRun) mission.ciRepairRuns=[{run:priorRun==='different' ? digest('other run') : externalDigest([head,runs.filter(c=>c.conclusion==='FAILURE')]),round:1}]
  store.save(4,digest('review'),mission)
  writeFileSync(join(state,'external-ci-1.json'),JSON.stringify({version:1,host:'FlowRail',projectId:101,repository:mission.repository,issue:7,mission:1,
    diagnosisOnly:true,prNumber:8,headRef:'flowrail/issue-7',baseCommit:base,baseRef:'main',operatorKey:publicKey(keys[0]),observerKey:publicKey(keys[1]),reviewerKey:publicKey(keys[2])}))
  const data={version:1,kind:'observation',host:'FlowRail',projectId:101,repository:mission.repository,issue:7,mission:1,revision:4,
    plan:mission.plans[0].approved,baseCommit:base,baseRef:'main',head,review:candidate.reviews[0].file,reviewRevision:4,
    candidate:candidate.file,testEvidence:candidate.evidence,branch:candidate.branch,workspace:candidate.worktree,policyDigest:externalDigest(policy),
    pr:{number:8,url:'https://github.com/example/demo/pull/8',state:'OPEN',headRepository:mission.repository,baseRepository:mission.repository,headRepositoryId:101,baseRepositoryId:101,
      head,base,baseRef:'main',headRef:'flowrail/issue-7'},privateVerified:true,writerRevoked:true,independentReview:true,handoffVerified:true,
    complete:true,latest:true,diagnosisOnly:true,remoteWrite:false,requiredChecks:['Verify','Lint'],hostPolicyDigest:digest('protected main'),
    checks:runs.map(c=>({...c,...(priorRun && c.conclusion==='SUCCESS' && {run:99,job:100}),head,latest:true}))}
  const observation=(changes={},key=keys[1])=>envelope(key,{...data,observedAt:Date.now(),...changes})
  const authorization=(action,revision,subject,changes={},key=keys[0])=>envelope(key,{version:1,kind:'grant',host:'FlowRail',action,revision,subject,
    issuedAt:Date.now(),expiresAt:Date.now()+60_000,...changes})
  const admission=()=>{const obs=observation();const {subject}=inspectExternalCI(store,obs);return {observation:obs,authorization:authorization('admit',4,subject)}}
  const claim=()=>{const admitted=admitExternalCI(store,admission());return claimExternalDiagnosis(store,{authorization:authorization('diagnose',admitted.revision,admitted.subject),observation:observation({claimRevision:admitted.revision})})}
  const diagnosis=(claimed,classification='Product',changes={},key=keys[2])=>envelope(key,{version:1,kind:'diagnosis',subject:claimed.subject,session:claimed.session,
    revision:claimed.revision,failure:claimed.failure,run:claimed.run,readOnly:true,isolated:true,launched:true,completed:true,credentials:false,remoteWrite:false,reviewer:'fresh-independent-reviewer',
    classification,verdict:{Product:'Changes requested',Infrastructure:'Pass',Ambiguous:'Blocked'}[classification],focus,completedAt:Date.now(),...changes})
  const commit=(claimed,classification,changes={},obsChanges={})=>{
    const receipt=diagnosis(claimed,classification,changes)
    return commitExternalDiagnosis(reopen(),{receipt,observation:observation({session:claimed.session,...obsChanges})})
  }
  return {dir,store,reopen,data,observation,authorization,admission,claim,diagnosis,commit,keys,mission}
}

test('external admission rejects forged, stale, mismatched and incomplete observations or grants without advancing',t=>{
  const f=fixture(t), {store,data}=f
  const changes=[{projectId:102},{repository:'other/demo'},{issue:8},{mission:2},{revision:2},{plan:'wrong'},
    {baseCommit:'a'.repeat(40)},{head:'a'.repeat(40)},{review:'wrong'},{reviewRevision:2},{policyDigest:digest('other')},
    {pr:{...data.pr,headRepository:'fork/demo'}},{pr:{...data.pr,number:9,url:'https://github.com/example/demo/pull/9'}},{pr:{...data.pr,headRepositoryId:102}},{pr:{...data.pr,state:'CLOSED'}},
    {privateVerified:false},{writerRevoked:false},{handoffVerified:false},{diagnosisOnly:false},{remoteWrite:true},
    {complete:false},{latest:false},{observedAt:Date.now()-121_000},{checks:data.checks.slice(1)},
    ...['PENDING','CANCELLED','TIMED_OUT','SUCCESS'].map(conclusion=>({checks:data.checks.map(c=>({...c,conclusion}))})),
    {checks:data.checks.map(c=>({...c,latest:false}))}]
  const valid=f.admission()
  for(const change of changes) assert.throws(()=>admitExternalCI(store,{...valid,observation:f.observation(change)}),undefined,JSON.stringify(change))
  assert.throws(()=>admitExternalCI(store,{...valid,observation:f.observation({},f.keys[2])}),/authority/)
  for(const change of [{action:'diagnose'},{revision:2},{subject:digest('wrong')},{expiresAt:Date.now()-1}])
    assert.throws(()=>admitExternalCI(store,{...valid,authorization:f.authorization('admit',4,valid.authorization.payload.subject,change)}),/grant/)
  assert.throws(()=>admitExternalCI(store,{...valid,authorization:f.authorization('admit',4,valid.authorization.payload.subject,{},f.keys[1])}),/authority/)
  assert.equal(store.revisions()[0],4)
})

for(const [classification,limit,priorRun,decision,stage,reservations] of [
  ['Product',undefined,false,'repair-ready','repair',1],['Product',0,false,'repair-paused','repair-paused',0],
  ['Product',undefined,true,'repair-paused','repair-paused',1],['Product',1,'different','repair-paused','repair-paused',1],['Infrastructure',undefined,false,'inspect-infrastructure','delivery',0],
  ['Ambiguous',undefined,false,'more-evidence','review-blocked',0],
]) test(`external ${classification} ${limit ?? ''} ${priorRun?'duplicate':''} respects EW policy and fences native execution`,async t=>{
  const f=fixture(t,limit,priorRun), claimed=f.claim()
  assert.equal(claimed.launch,true)
  const expected=f.commit(claimed,classification)
  assert.equal(expected.decision,decision)
  const {mission,revision}=f.reopen().read(expected.revision)
  assert.equal(mission.stage,stage); assert.equal(mission.ciRepairRuns?.length ?? 0,reservations)
  assert.equal(mission.reviewRounds,6); assert.equal(mission.blockingRounds,6)
  assert.equal(currentDeliveryDiagnosis(mission).classification,classification)
  if (decision==='repair-paused') assert.equal(repairPause(mission).cause,'ci-budget-exhausted')
  const noEffect=()=>assert.fail('unexpected external effect')
  await assert.rejects(dispatchPrivateStage({mission,store:f.store},noEffect,noEffect,noEffect),/diagnosis only/)
  assert.throws(()=>publishCandidate(mission,f.store),/diagnosis only/)
  assert.throws(()=>mergeReviewedPR(f.store,{mission,revision},noEffect),/diagnosis only/)
  assert.throws(()=>changeMission(f.store,'record',['continue',issue],revision),/diagnosis only/)
  assert.throws(()=>record(mission,'continue',issue,f.store),/diagnosis only/)
  assert.deepEqual(eligibleTurns({},f.store),[])
  assert.throws(()=>reserveMission({},f.store,{},revision),/intake disabled/)
  assert.throws(()=>startMission({},f.store,{},revision,noEffect),/intake disabled/)
  const context={mission,store:f.store}
  await assert.rejects(runPrivateRole(context,noEffect,noEffect),/diagnosis only/)
  await assert.rejects(runPrivateDelivery(context,noEffect,noEffect),/diagnosis only/)
  await assert.rejects(deliveryHandoff(context,'pr',{},noEffect),/diagnosis only/)
  await assert.rejects(advanceDelivery(context,noEffect,noEffect,noEffect),/diagnosis only/)
  assert.throws(()=>mergeAfterRefresh(context,noEffect),/diagnosis only/)
  await assert.rejects(runRegression(context,null,null,false,noEffect,noEffect),/diagnosis only/)
  await assert.rejects(summarizePrivateDelivery(context),/diagnosis only/)
  await assert.rejects(regressionSession(context),/diagnosis only/)
  await assert.rejects(planStage({},mission,f.store),/diagnosis only/)
  assert.throws(()=>deliveryRole(f.store,{mission,revision},'regression',null,noEffect),/diagnosis only/)
  assert.equal(f.reopen().revisions()[0],revision)
})

test('admission, claim and commit race across processes; only one claimant may launch',async t=>{
  const f=fixture(t), input=f.admission()
  const module=new URL('./external-ci.mjs',import.meta.url).href, storage=new URL('./store.mjs',import.meta.url).href
  const runner=`import {externalCIHost} from ${JSON.stringify(module)};import {openStore} from ${JSON.stringify(storage)};const host=externalCIHost(openStore(process.argv[1],process.cwd(),false));console.log(JSON.stringify(host[process.argv[2]](JSON.parse(process.argv[3]))));`
  const call=(operation,request)=>new Promise(resolve=>{const child=spawn(process.execPath,['--input-type=module','-e',runner,f.store.root,operation,JSON.stringify(request)]);let out='';child.stdout.on('data',b=>out+=b);child.on('close',code=>resolve(code===0?JSON.parse(out):null))})
  const race=(operation,request)=>Promise.all([call(operation,request),call(operation,request)])
  const admissions=await race('admit',input)
  const admitted=admissions.find(Boolean)
  assert.equal(admitted.revision,5)
  assert.equal(f.reopen().revisions()[0],5)
  assert.deepEqual(admitExternalCI(f.reopen(),input),admitted)
  const grant={authorization:f.authorization('diagnose',admitted.revision,admitted.subject),observation:f.observation({claimRevision:admitted.revision})}
  const results=await race('claim',grant);assert.equal(results.filter(r=>r?.launch).length,1)
  const claimed=results.find(r=>r?.launch)
  assert.equal(claimExternalDiagnosis(f.reopen(),grant).launch,false)
  const receipt=f.diagnosis(claimed,'Product',{reviewer:claimed.session}), observation=f.observation({session:claimed.session})
  assert.throws(()=>commitExternalDiagnosis(f.reopen(),{receipt:f.diagnosis(claimed,'Product',{},f.keys[1]),observation}),/authority/)
  assert.throws(()=>f.commit(claimed,'Product',{focus:undefined}),/Repair focus/)
  assert.throws(()=>f.commit(claimed,'Product',{focus:{...focus,path:'../secret'}}),/source location/)
  for (const changes of [{failure:digest('wrong')},{run:digest('wrong')},{readOnly:false},{credentials:true},{launched:false},{reviewer:'original-reviewer'},{verdict:'Pass'}])
    assert.throws(()=>f.commit(claimed,'Product',changes))
  assert.throws(()=>f.commit(claimed,'Product',{session:'invented'}),/session/)
  assert.throws(()=>f.commit(claimed,'Product',{}, {pr:{...f.data.pr,head:'a'.repeat(40)}}),/identity/)
  assert.throws(()=>f.commit(claimed,'Product',{}, {checks:f.data.checks.map(c=>({...c,attempt:c.attempt+1}))}),/subject changed/)
  assert.equal(externalCIStatus(f.reopen()).decision,'diagnosis-claimed')
  const commits=await race('commit',{receipt,observation}), committed=commits.find(Boolean)
  assert.equal(committed.revision,7)
  assert.deepEqual(commitExternalDiagnosis(f.reopen(),{receipt,observation}),committed)
  assert.equal(f.reopen().read(committed.revision).mission.ciRepairRuns.length,1)
  assert.equal(f.reopen().revisions()[0],7)
})

test('external checkpoints reject native delivery migration and preserve original verification approval',t=>{
  const f=fixture(t,undefined,false,true), claimed=f.claim()
  assert.equal(f.commit(claimed,'Infrastructure').decision,'inspect-infrastructure')
  const other=fixture(t), {mission}=other.store.read(4)
  mission.delivery.push({file:other.store.saveArtifact('delivery','native observation'),pr:other.data.pr.url,head:other.data.head})
  other.store.save(5,digest('native delivery'),mission)
  const observation=other.observation({revision:5})
  const {subject}=inspectExternalCI(other.store,observation)
  assert.throws(()=>admitExternalCI(other.store,{observation,authorization:other.authorization('admit',5,subject)}),/native delivery history/)
  assert.equal(other.store.revisions()[0],5)
})

test('trusted broker recovers publication interruptions and rejects unauthorized or changed claims',t=>{
  const f=fixture(t), input=f.admission()
  const before=externalCIHost({...f.store,save:()=>{throw Error('interrupted before publication')}})
  const after=externalCIHost({...f.store,save:(...args)=>{f.store.save(...args);throw Error('lost acknowledgement')}})
  assert.throws(()=>before.admit(input),/interrupted before/)
  assert.equal(f.store.revisions()[0],4)
  assert.throws(()=>after.admit(input),/lost acknowledgement/)
  const reopened=externalCIHost(f.reopen()), admitted=reopened.admit(input)
  assert.equal(admitted.decision,'diagnosis-requested')
  const authorization=f.authorization('diagnose',admitted.revision,admitted.subject)
  const observation=f.observation({claimRevision:admitted.revision})
  assert.throws(()=>reopened.claim({authorization:input.authorization,observation}),/grant/)
  assert.throws(()=>reopened.claim({authorization,observation:f.observation({claimRevision:admitted.revision,observedAt:Date.now()-121_000})}),/Fresh/)
  assert.throws(()=>reopened.claim({authorization,observation:f.observation({claimRevision:admitted.revision,checks:f.data.checks.map(c=>({...c,attempt:3}))})}),/subject changed/)
  assert.throws(()=>before.claim({authorization,observation}),/interrupted before/)
  assert.equal(reopened.status().decision,'diagnosis-requested')
  assert.throws(()=>after.claim({authorization,observation}),/lost acknowledgement/)
  const claimed=reopened.claim({authorization,observation})
  assert.equal(claimed.launch,false)
  assert.equal(claimed.decision,'diagnosis-claimed')
  // Simulate inspection of the runtime identified by the saved claim. The
  // supervisor can recover its receipt; it cannot launch again on replay.
  const receipt=f.diagnosis(claimed), final={receipt,observation:f.observation({session:claimed.session})}
  assert.throws(()=>before.commit(final),/interrupted before/)
  assert.equal(reopened.status().decision,'diagnosis-claimed')
  assert.throws(()=>after.commit(final),/lost acknowledgement/)
  const committed=reopened.commit(final)
  assert.equal(committed.decision,'repair-ready')
  assert.equal(f.reopen().read(committed.revision).mission.ciRepairRuns.length,1)
})

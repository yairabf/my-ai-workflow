import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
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
function fixture(t,limit, priorRun=false, verificationChanges=false, withPriorCandidate=false) {
  const dir=mkdtempSync(join(tmpdir(),'ew-external-ci-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const checkout=join(dir,'checkout'), worktree=join(dir,'external-private'), state=join(dir,'state')
  mkdirSync(checkout)
  const git=(cwd,...args)=>execFileSync('git',['-C',cwd,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
  git(checkout,'init','-b','main'); git(checkout,'config','user.email','fixture@example.test'); git(checkout,'config','user.name','Fixture')
  writeFileSync(join(checkout,'help.js'),'console.log("help")\n'); git(checkout,'add','help.js'); git(checkout,'commit','-m','base')
  const base=git(checkout,'rev-parse','HEAD')
  git(checkout,'worktree','add','-b','feature/help',worktree)
  let earlier
  if (withPriorCandidate) {
    writeFileSync(join(worktree,'help.js'),'console.log("help")\n')
    git(worktree,'commit','--allow-empty','-am','earlier candidate')
    earlier={head:git(worktree,'rev-parse','HEAD'),
      output:execFileSync(process.execPath,['help.js'],{cwd:worktree,encoding:'utf8'})}
  }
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
  const candidateDocument=(sha,result,coder,details='')=>issue+'\n'+implementation({worktree},mission.plans[0].approved,sha,details)
    .replace('## Verification','**Coder session:** '+coder+'\n## Verification')
    .replace('node cli.mjs --help returned the option.',JSON.stringify([{command,commandDigest:digest(command),exit:0,sha,outputDigest:digest(result)}]))+
    (verificationChanges?'\n**Verification changes:** ["help.js"]\n## Verification justification\nApproved coverage.':'')
  let reviewRevision=4
  if (earlier) {
    record(mission,'candidate',candidateDocument(earlier.head,earlier.output,'earlier-writer'),store)
    store.save(3,digest('earlier candidate'),mission)
    const first=mission.candidates.at(-1)
    record(mission,'review',issue+'\n'+review(mission.plans[0].approved,earlier.head,'Changes requested - option missing').replace(commits[4],base)+
      `\n**Reviewer session:** earlier-reviewer\n**Test evidence:** ${first.evidence}\n**Review findings:** [{"id":"option-missing","severity":"blocking","suggestion":"Show the help option."}]`,store)
    store.save(4,digest('earlier review'),mission)
    assert.equal(mission.stage,'repair')
    const previousReview=first.reviews.at(-1).file
    record(mission,'repair',candidateDocument(head,output,'fixture-writer','## Repair details\n'+earlier.head+' '+previousReview),store)
    store.save(5,digest('corrected candidate'),mission)
    reviewRevision=6
  } else {
    record(mission,'candidate',candidateDocument(head,output,'fixture-writer'),store)
    store.save(3,digest('candidate'),mission)
  }
  const candidate=mission.candidates.at(-1)
  const repairDetails=earlier?'## Repair review\n'+candidate.file+' '+candidate.requestedBy.file:''
  record(mission,'review',issue+'\n'+review(mission.plans[0].approved,head,'Pass - independently verified',repairDetails).replace(commits[4],base)+
    `\n**Reviewer session:** original-reviewer\n**Test evidence:** ${candidate.evidence}\n**Review findings:** []${verificationChanges?'\n**Verification changes:** Approved':''}`,store)
  const keys=Array.from({length:3},()=>generateKeyPairSync('ed25519'))
  const runs=[{name:'Lint',workflow:3,run:21,attempt:1,job:31,conclusion:'SUCCESS'},
    {name:'Verify',workflow:4,run:22,attempt:2,job:32,conclusion:'FAILURE'}]
  if (priorRun) mission.ciRepairRuns=[{run:priorRun==='different' ? digest('other run') : externalDigest([head,runs.filter(c=>c.conclusion==='FAILURE')]),round:1}]
  store.save(reviewRevision,digest('review'),mission)
  writeFileSync(join(state,'external-ci-1.json'),JSON.stringify({version:1,host:'FlowRail',projectId:101,repository:mission.repository,issue:7,mission:1,
    diagnosisOnly:true,prNumber:8,headRef:'flowrail/issue-7',baseCommit:base,baseRef:'main',operatorKey:publicKey(keys[0]),observerKey:publicKey(keys[1]),reviewerKey:publicKey(keys[2])}))
  const data={version:1,kind:'observation',host:'FlowRail',projectId:101,repository:mission.repository,issue:7,mission:1,revision:reviewRevision,
    plan:mission.plans[0].approved,baseCommit:base,baseRef:'main',head,review:candidate.reviews[0].file,reviewRevision,
    candidate:candidate.file,testEvidence:candidate.evidence,branch:candidate.branch,workspace:candidate.worktree,policyDigest:externalDigest(policy),
    pr:{number:8,url:'https://github.com/example/demo/pull/8',state:'OPEN',headRepository:mission.repository,baseRepository:mission.repository,headRepositoryId:101,baseRepositoryId:101,
      head,base,baseRef:'main',headRef:'flowrail/issue-7'},privateVerified:true,writerRevoked:true,independentReview:true,handoffVerified:true,
    complete:true,latest:true,diagnosisOnly:true,remoteWrite:false,requiredChecks:['Verify','Lint'],hostPolicyDigest:digest('protected main'),
    checks:runs.map(c=>({...c,...(priorRun && c.conclusion==='SUCCESS' && {run:99,job:100}),head,latest:true}))}
  const observation=(changes={},key=keys[1])=>envelope(key,{...data,observedAt:Date.now(),...changes})
  const authorization=(action,revision,subject,changes={},key=keys[0])=>envelope(key,{version:1,kind:'grant',host:'FlowRail',action,revision,subject,
    issuedAt:Date.now(),expiresAt:Date.now()+60_000,...changes})
  const admission=()=>{const obs=observation();const {subject}=inspectExternalCI(store,obs);return {observation:obs,authorization:authorization('admit',reviewRevision,subject)}}
  const claimPending=()=>{const admitted=admitExternalCI(store,admission());return claimExternalDiagnosis(store,{authorization:authorization('diagnose',admitted.revision,admitted.subject),observation:observation({claimRevision:admitted.revision})})}
  const launchRequest=claimed=>{
    const {subject,session,revision}=claimed
    const ticket=envelope(keys[1],{version:1,kind:'launch',subject,session,revision})
    const start=envelope(keys[2],{version:1,kind:'launch-start',subject,session,revision,ticket:externalDigest(ticket),at:Date.now()})
    return {ticket,start}
  }
  const begin=(claimed,host=externalCIHost(reopen()))=>{
    assert.equal(host.beginLaunch(launchRequest(claimed)).launch,true)
    return claimed
  }
  const claim=()=>begin(claimPending())
  const diagnosis=(claimed,classification='Product',changes={},key=keys[2])=>envelope(key,{version:1,kind:'diagnosis',subject:claimed.subject,session:claimed.session,
    revision:claimed.revision,failure:claimed.failure,run:claimed.run,readOnly:true,isolated:true,launched:true,completed:true,credentials:false,remoteWrite:false,reviewer:'fresh-independent-reviewer',
    classification,verdict:{Product:'Changes requested',Infrastructure:'Pass',Ambiguous:'Blocked'}[classification],focus,completedAt:Date.now(),...changes})
  const commit=(claimed,classification,changes={},obsChanges={})=>{
    const receipt=diagnosis(claimed,classification,changes)
    return commitExternalDiagnosis(reopen(),{receipt,observation:observation({session:claimed.session,...obsChanges})})
  }
  return {dir,store,reopen,data,observation,authorization,admission,claim,claimPending,launchRequest,begin,diagnosis,commit,keys,mission}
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
  const race=processRace(f)
  const admissions=await race('admit',input)
  const admitted=admissions.find(Boolean)
  assert.equal(admitted.revision,5)
  assert.equal(f.reopen().revisions()[0],5)
  assert.deepEqual(admitExternalCI(f.reopen(),input),admitted)
  const grant={authorization:f.authorization('diagnose',admitted.revision,admitted.subject),observation:f.observation({claimRevision:admitted.revision})}
  const results=await race('claim',grant);assert.equal(results.filter(r=>r?.launch).length,1)
  const claimed=results.find(r=>r?.launch)
  assert.equal(claimExternalDiagnosis(f.reopen(),grant).launch,false)
  f.begin(claimed)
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
  assert.equal(committed.revision,8)
  assert.deepEqual(commitExternalDiagnosis(f.reopen(),{receipt,observation}),committed)
  assert.equal(f.reopen().read(committed.revision).mission.ciRepairRuns.length,1)
  assert.equal(f.reopen().revisions()[0],8)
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
  assert.equal(claimed.launchState,'unlaunched')
  const resume={authorization:f.authorization('resume-launch',claimed.revision,claimed.subject,{session:claimed.session}),
    observation:f.observation({session:claimed.session,claimRevision:claimed.revision})}
  assert.throws(()=>before.resumeLaunch(resume),/interrupted before/)
  assert.equal(reopened.status().launchState,'unlaunched')
  assert.throws(()=>after.resumeLaunch(resume),/lost acknowledgement/)
  const pending=reopened.status()
  assert.equal(pending.session,claimed.session)
  assert.equal(pending.launchState,'unlaunched')
  const fresh={authorization:f.authorization('resume-launch',pending.revision,pending.subject,{session:pending.session}),
    observation:f.observation({session:pending.session,claimRevision:pending.revision})}
  const ticket=reopened.resumeLaunch(fresh)
  assert.throws(()=>reopened.beginLaunch(f.launchRequest(claimed)),/differs/)
  assert.throws(()=>before.beginLaunch(f.launchRequest(ticket)),/interrupted before/)
  assert.equal(reopened.status().launchState,'unlaunched')
  f.begin(ticket)
  assert.equal(reopened.status().launchState,'started-or-uncertain')
  assert.throws(()=>reopened.beginLaunch(f.launchRequest(ticket)),/already started/)
  assert.throws(()=>reopened.resumeLaunch(fresh),/proven unlaunched/)
  const receipt=f.diagnosis(ticket), final={receipt,observation:f.observation({session:claimed.session})}
  assert.throws(()=>before.commit(final),/interrupted before/)
  assert.equal(reopened.status().decision,'diagnosis-claimed')
  assert.throws(()=>after.commit(final),/lost acknowledgement/)
  const committed=reopened.commit(final)
  assert.equal(committed.decision,'repair-ready')
  assert.equal(f.reopen().read(committed.revision).mission.ciRepairRuns.length,1)
})

function processRace(f) {
  const module=new URL('./external-ci.mjs',import.meta.url).href, storage=new URL('./store.mjs',import.meta.url).href
  const runner=`import {externalCIHost} from ${JSON.stringify(module)};import {openStore} from ${JSON.stringify(storage)};const host=externalCIHost(openStore(process.argv[1],process.cwd(),false));console.log(JSON.stringify(host[process.argv[2]](JSON.parse(process.argv[3]))));`
  const call=(operation,request)=>new Promise(resolve=>{const child=spawn(process.execPath,['--input-type=module','-e',runner,f.store.root,operation,JSON.stringify(request)]);let out='';child.stdout.on('data',b=>out+=b);child.on('close',code=>resolve(code===0?JSON.parse(out):null))})
  return (operation,request,other=request,second=operation)=>Promise.all([call(operation,request),call(second,other)])
}

function recovery(t,limit,priorRun) {
  const f=fixture(t,limit,priorRun), original=f.claim()
  const host=()=>externalCIHost(f.reopen())
  const result={classification:'Infrastructure'}
  const rejected=(changes={},key=f.keys[2])=>({rejection:envelope(key,{
    version:1,kind:'rejection',revision:original.revision,session:original.session,
    subject:original.subject,failure:original.failure,run:original.run,reviewer:'first-reviewer',
    completed:true,unsigned:true,fenced:true,reason:'corroboration-failed',result,
    outputDigest:digest(JSON.stringify(result)),fenceDigest:digest('durable launch and session binding'),
    rejectedAt:Date.now(),...changes})})
  const request=(obs={},scope={},proof={},replay={})=>{
    const state=host().status()
    const recovery=state.rejection?{rejection:state.rejection}:{termination:state.termination}
    const observation=f.observation({session:original.session,claimRevision:original.revision+2,...recovery,
      corroboration:{verified:true,workflow:4,run:22,attempt:2,job:32,step:3,exit:1,
        diagnostic:'ERR_ASSERTION help.js:1',logDigest:digest('CI failure'),commandDigest:digest('test'),
        replay:{head:f.data.head,independent:true,readOnly:true,at:Date.now(),exit:1,
          commandDigest:digest('test'),outputDigest:digest('failure'),diagnostic:'ERR_ASSERTION help.js:1',...replay},
        ...proof},...obs})
    const authorization=f.authorization('replace',original.revision+2,original.subject,{
      ...recovery,observation:externalDigest(observation),...scope})
    return {observation,authorization}
  }
  const completion=(next,classification='Product',changes={})=>{
    const receipt=f.diagnosis(next,classification,{reviewer:'replacement-reviewer',
      evidence:next.context.evidence,evidenceReviewed:true,corroborated:classification!=='Ambiguous',...changes})
    return {receipt,observation:f.observation({session:next.session})}
  }
  return {...f,host,original,rejected,request,completion}
}

test('only a verified rejection of the original unsigned result opens replacement',t=>{
  const f=recovery(t), host=f.host()
  assert.throws(()=>host.replace(f.request()),/No rejected/)
  for (const changes of [{session:'other'},{revision:5},{subject:digest('other')},{failure:'other'},
    {run:'other'},{reviewer:'original-reviewer'},{reviewer:'fixture-writer'},{reviewer:'original-reviewer '},{reviewer:' '},{unsigned:false},
    {completed:false},{fenced:false},{outputDigest:null},{fenceDigest:null},{reason:'unwanted'},
    {result:{classification:'Product'}},{rejectedAt:Date.now()-121000}])
    assert.throws(()=>host.reject(f.rejected(changes)),undefined,JSON.stringify(changes))
  assert.throws(()=>host.reject(f.rejected({},f.keys[0])),/authority/)
  assert.equal(host.status().revision,7)
  const input=f.rejected(), rejected=host.reject(input)
  assert.equal(rejected.decision,'diagnosis-rejected')
  assert.equal(rejected.launch,false)
  assert.deepEqual(f.host().reject(input),rejected)
  assert.throws(()=>host.reject(f.rejected({outputDigest:digest('changed')})),/Conflicting/)
  assert.throws(()=>f.commit(f.original,'Infrastructure'),/No claimed/)
  assert.equal(host.status().revision,8)
  const {mission}=f.reopen().read(8)
  assert.equal(mission.externalCI.session,f.original.session)
  assert.equal(mission.ciRepairRuns,undefined)
  assert.deepEqual(eligibleTurns({},f.store),[])
  assert.throws(()=>changeMission(f.store,'record',['continue',issue],8),/diagnosis only/)
})

test('replacement binds fresh operator grant, failed attempt and independent replay',t=>{
  const f=recovery(t), host=f.host()
  host.reject(f.rejected())
  for (const scope of [{action:'diagnose'},{revision:6},{expiresAt:Date.now()-1},{issuedAt:Date.now()-121000},
    {rejection:digest('other')},{observation:digest('other')},{subject:digest('other')}])
    assert.throws(()=>host.replace(f.request({},scope)))
  for(const obs of [{claimRevision:6},{rejection:digest('other')},{session:'wrong'},{observedAt:Date.now()-121000},
    {corroboration:null},{head:'9'.repeat(40)},{checks:f.data.checks.map(c=>({...c,attempt:3}))}])
    assert.throws(()=>host.replace(f.request(obs)))
  for(const proof of [{verified:false},{run:21},{attempt:3},{job:31},{step:0},{diagnostic:''},{diagnostic:'  '},{logDigest:null},{exit:0}])
    assert.throws(()=>host.replace(f.request({},{},proof)))
  for(const replay of [{head:f.data.baseCommit},{independent:false},{readOnly:false},{outputDigest:null},
    {at:Date.now()-121000},{at:Date.now()+60000},{commandDigest:null},{commandDigest:digest('unrelated')},{exit:-1},{diagnostic:''},{diagnostic:'  '}])
    assert.throws(()=>host.replace(f.request({},{},{},replay)))
  const input=f.request()
  assert.throws(()=>host.replace({...input,authorization:envelope(f.keys[1],input.authorization.payload)}),/authority/)
  assert.throws(()=>host.replace({...input,observation:envelope(f.keys[0],input.observation.payload)}),/authority/)
  assert.equal(host.status().revision,8)
})

for (const [classification,limit,priorRun,decision,slots] of [
  ['Product',undefined,false,'repair-ready',1],['Product',0,false,'repair-paused',0],
  ['Product',undefined,true,'repair-paused',1],['Infrastructure',undefined,false,'inspect-infrastructure',0],
  ['Ambiguous',undefined,false,'more-evidence',0]
]) test('replacement '+classification+' '+decision+' slots '+slots+' preserves fences and accounting',async t=>{
  const f=recovery(t,limit,priorRun), original=f.reopen().read(6).mission.externalCI
  const rejection=f.rejected()
  f.host().reject(rejection)
  const request=f.request(), next=f.begin(f.host().replace(request))
  assert.ok(next.launch && next.revision===9 && next.session!==original.session)
  assert.equal(next.context.evidence,externalDigest(next.context.corroboration))
  assert.equal(next.context.corroboration.replay.exit,1)
  assert.equal(f.host().replace(request).launch,false)
  assert.throws(()=>f.host().replace(f.request({},{},{step:4})),/already/)
  assert.throws(()=>f.commit(f.original,'Product'),/session/)
  assert.throws(()=>f.host().reject(f.rejected({session:next.session,revision:next.revision})),/claimed diagnosis/)
  for (const change of [{reviewer:'first-reviewer'},{reviewer:'original-reviewer'},{reviewer:'fixture-writer'},
    {reviewer:'first-reviewer '},{reviewer:' original-reviewer'},{classification:['Infrastructure'],verdict:'Pass'},
    {evidence:null},{evidenceReviewed:false},{corroborated:false},{session:original.session},{completedAt:Date.now()-121000}])
    assert.throws(()=>f.host().commit(f.completion(next,'Product',change)))
  const input=f.completion(next,classification)
  const done=f.host().commit(input)
  assert.equal(done.decision,decision)
  assert.deepEqual(f.host().commit(input),done)
  assert.equal(f.host().replace(request).launch,false)
  assert.throws(()=>f.commit(f.original,'Infrastructure'))
  const {mission}=f.reopen().read(11)
  assert.equal(mission.ciRepairRuns?.length??0,slots)
  assert.equal(mission.blockingRounds,6)
  assert.equal(mission.reviewRounds,6)
  assert.equal(currentDeliveryDiagnosis(mission).classification,classification)
  const old=mission.externalCI.rejected
  assert.equal(old.claimObservation,original.claimObservation)
  assert.equal(old.diagnosisGrant,original.diagnosisGrant)
  assert.deepEqual(JSON.parse(readFileSync(f.store.artifact(old.file))),rejection.rejection)
  assert.deepEqual(f.reopen().read(6).mission.externalCI,original)
  assert.deepEqual(eligibleTurns({},f.store),[])
  await assert.rejects(dispatchPrivateStage({mission,store:f.store},()=>assert.fail()),/diagnosis only/)
  assert.throws(()=>publishCandidate(mission,f.store),/diagnosis only/)
})

test('replacement restart before publication and lost launch acknowledgement never relaunch',t=>{
  const f=recovery(t)
  const before=externalCIHost({...f.store,save:()=>{throw Error('interrupted')}})
  const after=externalCIHost({...f.store,save:(...args)=>{f.store.save(...args);throw Error('lost reply')}})
  const input=f.rejected()
  assert.throws(()=>before.reject(input),/interrupted/)
  assert.throws(()=>after.reject(input),/lost reply/)
  assert.equal(f.host().reject(input).revision,8)
  const request=f.request()
  assert.throws(()=>before.replace(request),/interrupted/)
  assert.equal(f.host().status().decision,'diagnosis-rejected')
  assert.throws(()=>after.replace(request),/lost reply/)
  const recovered=f.host().replace(request)
  assert.equal(recovered.launch,false)
  assert.deepEqual(recovered,f.host().status())
  assert.equal(recovered.revision,9)
  assert.equal(f.reopen().read(9).mission.ciRepairRuns,undefined)
})

test('competing replacement grants and completion processes yield one launch and one slot',async t=>{
  const f=recovery(t), race=processRace(f)
  f.host().reject(f.rejected())
  const results=await race('replace',f.request(),f.request({},{},{step:4}))
  assert.equal(results.filter(r=>r?.launch).length,1)
  const winner=f.begin(results.find(r=>r?.launch))
  const input=f.completion(winner)
  const commits=await race('commit',input)
  assert.equal(commits.find(Boolean).revision,11)
  assert.equal(f.host().commit(input).launch,false)
  assert.equal(f.reopen().read(11).mission.ciRepairRuns.length,1)
  assert.equal(f.reopen().revisions()[0],11)
})

test('replacement lost commit acknowledgement reconciles only the identical receipt',t=>{
  const f=recovery(t)
  f.host().reject(f.rejected())
  const next=f.begin(f.host().replace(f.request()))
  const input=f.completion(next)
  const after=externalCIHost({...f.store,save:(...args)=>{f.store.save(...args);throw Error('lost reply')}})
  assert.throws(()=>after.commit(input),/lost reply/)
  assert.equal(f.host().commit(input).decision,'repair-ready')
  assert.throws(()=>f.host().commit(f.completion(next,'Infrastructure')),/Conflicting/)
  assert.equal(f.reopen().read(11).mission.ciRepairRuns.length,1)
  assert.equal(f.host().status().revision,11)
})

test('a changed original rejection blocks a late replacement completion',t=>{
  const f=recovery(t)
  f.host().reject(f.rejected())
  const next=f.begin(f.host().replace(f.request()))
  const {rejected}=f.reopen().read(10).mission.externalCI
  writeFileSync(f.store.artifact(rejected.file),'changed')
  assert.throws(()=>f.host().commit(f.completion(next)),/changed/)
  assert.equal(f.reopen().revisions()[0],10)
})

test('an original receipt racing rejection cannot leave two decisions',async t=>{
  const f=recovery(t)
  const race=processRace(f)
  const original={receipt:f.diagnosis(f.original),observation:f.observation({session:f.original.session})}
  const results=await race('reject',f.rejected(),original,'commit')
  assert.equal(results.filter(Boolean).length,1)
  const {mission}=f.reopen().read(8)
  const rejected=mission.externalCI.decision==='diagnosis-rejected'
  assert.equal(Boolean(mission.externalCI.rejected),rejected)
  assert.equal(Boolean(mission.externalCI.receipt),!rejected)
  assert.equal(mission.ciRepairRuns?.length??0,rejected?0:1)
  assert.equal(f.reopen().revisions()[0],8)
})


function terminalRequest(f,claim=f.original,changes={},key=f.keys[2]) {
  return {termination:envelope(key,{
    version:1,kind:'termination',revision:claim.revision,session:claim.session,
    subject:claim.subject,failure:claim.failure,run:claim.run,reviewer:'first-reviewer',
    completed:false,unsigned:true,fenced:true,reason:'runtime-terminated',
    providerStopped:true,workspaceRevoked:true,stage:'receive',code:'provider-stream-ended',
    terminationDigest:digest('confirmed durable termination'),fenceDigest:digest('durable claim and reviewer binding'),
    terminatedAt:Date.now(),attestedAt:Date.now(),...changes})}
}

test('confirmed terminal failure is distinct from an uncertain or completed result',t=>{
  const f=recovery(t), host=f.host()
  assert.throws(()=>host.replace(f.request()),/No rejected/)
  for (const changes of [{providerStopped:false},{workspaceRevoked:false},{fenced:false},{completed:true},
    {terminationDigest:'missing'},{logs:'private'},{stage:'arbitrary'},{code:'secret error'},{session:'other'},
    {reviewer:'fixture-writer'},{attestedAt:Date.now()-121000},{terminatedAt:1}])
    assert.throws(()=>host.terminate(terminalRequest(f,f.original,changes)))
  assert.throws(()=>host.terminate(terminalRequest(f,f.original,{},f.keys[0])),/authority/)
  assert.equal(host.status().revision,7)
  const input=terminalRequest(f)
  const result=host.terminate(input)
  assert.equal(result.decision,'diagnosis-terminated')
  assert.equal(result.launch,false)
  assert.deepEqual(f.host().terminate(input),result)
  assert.throws(()=>f.host().terminate(terminalRequest(f,f.original,{code:'deadline'})),/Conflicting/)
  assert.throws(()=>f.commit(f.original,'Infrastructure'))
  const {mission}=f.reopen().read(8)
  assert.equal(mission.ciRepairRuns?.length??0,0)
  assert.equal(mission.blockingRounds,6)
  assert.equal(mission.externalCI.terminated.claimObservation,f.reopen().read(6).mission.externalCI.claimObservation)
})

test('termination replacement is explicit, restart-safe and single-launch; terminal replacement stops',async t=>{
  const f=recovery(t)
  const race=processRace(f)
  const input=terminalRequest(f)
  const before=externalCIHost({...f.store,save:()=>{throw Error('interrupted')}})
  const after=externalCIHost({...f.store,save:(...args)=>{f.store.save(...args);throw Error('lost acknowledgement')}})
  assert.throws(()=>before.terminate(input),/interrupted/)
  assert.equal(f.host().status().decision,'diagnosis-claimed')
  assert.throws(()=>after.terminate(input),/lost acknowledgement/)
  assert.equal(f.host().terminate(input).decision,'diagnosis-terminated')
  assert.throws(()=>f.host().replace(f.request({},{termination:digest('wrong')})),/bind/)
  assert.throws(()=>f.host().replace(f.request({termination:digest('wrong')})),/fresh observation/)
  const request=f.request()
  const results=await race('replace',request)
  assert.equal(results.filter(x=>x?.launch).length,1)
  const replacement=f.begin(results.find(x=>x?.launch))
  assert.notEqual(replacement.session,f.original.session)
  assert.equal(f.host().replace(request).launch,false)
  assert.throws(()=>f.host().commit(f.completion(replacement,'Product',{reviewer:'first-reviewer'})))
  const terminal=f.host().terminate(terminalRequest(f,replacement,{reviewer:'second-reviewer'}))
  assert.equal(terminal.decision,'diagnosis-terminated')
  assert.equal(f.host().replace(request).launch,false)
  assert.throws(()=>f.host().replace(f.request()),/already been claimed/)
  const {mission}=f.reopen().read(11)
  assert.equal(mission.ciRepairRuns?.length??0,0)
  assert.equal(mission.blockingRounds,6)
  assert.equal(mission.externalCI.terminated.session,f.original.session)
  assert.equal(mission.externalCI.replacement.terminated.session,replacement.session)
})

test('terminal failure races a valid diagnosis without two outcomes or accounting changes',async t=>{
  const f=recovery(t)
  const input=terminalRequest(f)
  const completion={receipt:f.diagnosis(f.original,'Product'),observation:f.observation({session:f.original.session})}
  const results=await processRace(f)('terminate',input,completion,'commit')
  assert.equal(results.filter(Boolean).length,1)
  const {mission}=f.reopen().read(8)
  assert.equal(Boolean(mission.externalCI.receipt),!mission.externalCI.terminated)
  assert.equal(mission.ciRepairRuns?.length??0,mission.externalCI.terminated?0:1)
})

for (const classification of ['Product','Infrastructure','Ambiguous']) test('terminal replacement valid '+classification+' accounts once',t=>{
  const f=recovery(t)
  f.host().terminate(terminalRequest(f))
  const next=f.begin(f.host().replace(f.request()))
  const input=f.completion(next,classification)
  const result=f.host().commit(input)
  assert.deepEqual(f.host().commit(input),result)
  assert.equal(f.reopen().read(11).mission.ciRepairRuns?.length??0,classification==='Product'?1:0)
  assert.equal(f.reopen().read(11).mission.blockingRounds,6)
  assert.equal(f.host().status().launch,false)
})


test('a replacement rejection is retained without granting a second replacement',t=>{
  const f=recovery(t)
  f.host().terminate(terminalRequest(f))
  const request=f.request()
  const next=f.begin(f.host().replace(request))
  const rejected=f.rejected({session:next.session,revision:next.revision,reviewer:'replacement-reviewer'})
  const result=f.host().reject(rejected)
  assert.equal(result.decision,'diagnosis-rejected')
  assert.deepEqual(f.host().reject(rejected),result)
  assert.equal(f.host().replace(request).launch,false)
  assert.equal(f.reopen().read(11).mission.ciRepairRuns?.length??0,0)
  assert.equal(f.reopen().read(11).mission.externalCI.replacement.rejected.session,next.session)
})


test('initial external diagnosis excludes every retained candidate writer and reviewer',t=>{
  const f=fixture(t,undefined,false,false,true)
  const claimed=f.claim()
  const {mission:before}=f.reopen().read(claimed.revision+1)
  assert.equal(before.candidates.length,2)
  const prior=before.candidates[0]
  assert.equal(prior.coder,'earlier-writer')
  assert.equal(prior.reviews[0].reviewer,'earlier-reviewer')
  for (const reviewer of ['earlier-writer','earlier-reviewer','fixture-writer','original-reviewer']) {
    assert.throws(()=>f.commit(claimed,'Product',{reviewer}),/fresh independent reviewer/)
    assert.equal(f.reopen().revisions()[0],claimed.revision+1)
    assert.deepEqual(f.reopen().read(claimed.revision+1).mission,before)
  }
  const accepted=f.commit(claimed,'Product')
  assert.equal(accepted.decision,'repair-ready')
  assert.equal(f.reopen().read(accepted.revision).mission.ciRepairRuns.length,1)
})

function resumeRequest(f,pending,scope={},observation={}) {
  return {authorization:f.authorization('resume-launch',pending.revision,pending.subject,{session:pending.session,...scope}),
    observation:f.observation({session:pending.session,claimRevision:pending.revision,...observation})}
}

test('diagnosis launch start publication has a single winner and a lost response is uncertain',async t=>{
  const f=fixture(t), claim=f.claimPending(), host=externalCIHost(f.reopen())
  assert.equal(host.status().launchState,'unlaunched')
  assert.throws(()=>f.commit(claim,'Product'),/claimed independent session/)
  for (const changes of [{session:'different'},{subject:digest('different')},{revision:2},{expiresAt:1}])
    assert.throws(()=>host.resumeLaunch(resumeRequest(f,claim,changes)))
  assert.throws(()=>host.resumeLaunch(resumeRequest(f,claim,{}, {observedAt:1})),/Fresh/)
  const input=f.launchRequest(claim)
  assert.throws(()=>host.beginLaunch({...input,start:envelope(f.keys[0],input.start.payload)}),/authority/)
  assert.throws(()=>host.beginLaunch({...input,ticket:envelope(f.keys[2],input.ticket.payload)}),/authority/)
  const before=externalCIHost({...f.store,save:()=>{throw Error('before start publication')}})
  assert.throws(()=>before.beginLaunch(input),/before start/)
  assert.equal(host.status().launchState,'unlaunched')
  const after=externalCIHost({...f.store,save:(...args)=>{f.store.save(...args);throw Error('lost start response')}})
  assert.throws(()=>after.beginLaunch(input),/lost start response/)
  const uncertain=host.status()
  assert.equal(uncertain.launchState,'started-or-uncertain')
  assert.equal(uncertain.session,claim.session)
  const results=await processRace(f)('beginLaunch',input)
  assert.deepEqual(results,[null,null])
  assert.throws(()=>host.resumeLaunch(resumeRequest(f,uncertain)),/proven unlaunched/)
  assert.equal(f.reopen().read(uncertain.revision).mission.ciRepairRuns,undefined)
})

test('competing start and resumption can never authorize two reviewer launches',async t=>{
  const f=fixture(t), claim=f.claimPending()
  const results=await processRace(f)('beginLaunch',f.launchRequest(claim),resumeRequest(f,claim),'resumeLaunch')
  assert.equal(results.filter(Boolean).length,1)
  const host=externalCIHost(f.reopen())
  if (results[1]) {
    assert.equal(host.status().launchState,'unlaunched')
    assert.throws(()=>host.beginLaunch(f.launchRequest(claim)),/differs/)
    const ticket=results[1]
    const starts=await processRace(f)('beginLaunch',f.launchRequest(ticket))
    assert.equal(starts.filter(result=>result?.launch).length,1)
    assert.equal(host.status().session,claim.session)
  }
  assert.equal(host.status().launchState,'started-or-uncertain')
  assert.throws(()=>host.resumeLaunch(resumeRequest(f,host.status())),/proven unlaunched/)
})

test('a legacy claimed diagnosis cannot be inferred unlaunched but retains its original receipt path',t=>{
  const f=fixture(t), admitted=admitExternalCI(f.store,f.admission())
  // Create a pre-protocol claim through a synthetic legacy writer, preserving
  // the original mission record shape rather than editing a persisted claim.
  const legacy={...f.store,save:(revision,request,mission)=>{
    for (const field of ['launchProtocol','pendingRevision','launchAuthorizedAt','launchExpiresAt']) delete mission.externalCI[field]
    return f.store.save(revision,request,mission)
  }}
  const claim=claimExternalDiagnosis(legacy,{authorization:f.authorization('diagnose',admitted.revision,admitted.subject),
    observation:f.observation({claimRevision:admitted.revision})})
  const host=externalCIHost(f.reopen())
  assert.equal(host.status().launchState,'legacy-uncertain')
  assert.throws(()=>host.resumeLaunch(resumeRequest(f,claim)),/proven unlaunched/)
  assert.throws(()=>host.beginLaunch(f.launchRequest(claim)),/already started or uncertain/)
  assert.equal(f.commit(claim,'Ambiguous').decision,'more-evidence')
})

test('a replacement can recover a lost unlaunched ticket without another replacement or accounting',t=>{
  const f=recovery(t), host=f.host()
  host.reject(f.rejected())
  const replacement=host.replace(f.request())
  assert.equal(host.status().launchState,'unlaunched')
  const recovered=host.resumeLaunch(resumeRequest(f,replacement))
  assert.equal(recovered.session,replacement.session)
  assert.equal(recovered.context.evidence,replacement.context.evidence)
  assert.deepEqual(recovered.context.corroboration,replacement.context.corroboration)
  assert.throws(()=>host.beginLaunch(f.launchRequest(replacement)),/differs/)
  f.begin(recovered)
  assert.equal(host.status().launchState,'started-or-uncertain')
  const done=host.commit(f.completion(recovered))
  assert.equal(done.decision,'repair-ready')
  assert.equal(f.reopen().read(done.revision).mission.ciRepairRuns.length,1)
  assert.throws(()=>host.resumeLaunch(resumeRequest(f,done)),/proven unlaunched/)
})

test('an expired pending launch requires a fresh explicit resume authorization',t=>{
  const f=fixture(t), admitted=admitExternalCI(f.store,f.admission())
  const expiresAt=Date.now()+60000
  const claim=claimExternalDiagnosis(f.store,{authorization:f.authorization('diagnose',admitted.revision,admitted.subject,{expiresAt}),
    observation:f.observation({claimRevision:admitted.revision})})
  const host=externalCIHost(f.reopen())
  t.mock.method(Date,'now',()=>expiresAt+1)
  assert.throws(()=>host.beginLaunch(f.launchRequest(claim)),/differs/)
  const resumed=host.resumeLaunch(resumeRequest(f,claim))
  f.begin(resumed)
  assert.equal(host.status().launchState,'started-or-uncertain')
})

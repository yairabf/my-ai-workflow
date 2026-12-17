import test from 'node:test'
import assert from 'node:assert/strict'
import {advisoryEvidence,record,remainingRepairs,freshCoderRequest,repairPause} from './transitions.mjs'
import {changeMission} from './controller.mjs'
import {digest} from './store.mjs'
import {issue,implementation,review,commits} from './fixtures/mission-fixture.mjs'

const approved='approved-plan-'+digest('plan')+'.md'
const store={saveArtifact:(kind,text)=>kind+'-'+digest(text)+'.md'}
const check={command:'node --test',commandDigest:digest('node --test'),outputDigest:digest('passed'),exit:0}
function setup() {
  return {repository:'example/demo',number:7,stage:'implementation',plans:[{approved}],ready:{base:'main',checkout:'/tmp/base'},
    candidates:[],delivery:[],notes:[],round:0,failedRepairs:0}
}
function submit(m,kind,text) {
  record(m,kind,issue+'\n'+text,store)
}
function code(m,sha=commits[0],tests=[{...check,sha}],session='coder'+m.candidates.length) {
  const prior=m.candidates.at(-1)
  const repair=m.stage==='repair' || m.stage==='review' && prior.round
  const source=m.stage==='review'?prior.requestedBy:{sha:prior?.sha,file:prior?.reviews.at(-1)?.file}
  const details=repair?'## Repair details\n'+source.sha+' '+source.file:''
  const handoff=implementation({worktree:'/tmp/worktree'},approved,sha,details)
    .replace('## Verification','**Coder session:** '+session+'\n## Verification')
    .replace('node cli.mjs --help returned the option.',JSON.stringify(tests))
  submit(m,repair?'repair':'candidate',handoff)
}

test('EW-03 reject absent, failed, tampered and stale private test results',()=>{
  const m=setup()
  for(const tests of [[],null,[{...check,sha:commits[1]}],...[{exit:1},{command:'true'},{outputDigest:''}].map(change=>[{...check,sha:commits[0],...change}])])
    assert.throws(()=>code(m,commits[0],tests),/test evidence/)
  m.plans[0].requiredTests=['npm test']
  assert.throws(()=>code(m),/test evidence/)
  m.plans[0].requiredTests=['node --test']
  assert.equal(m.candidates.length,0)
  code(m)
  assert.equal(m.stage,'review')
})

function verdict(m,outcome='Pass',extra='') {
  const candidate=m.candidates.at(-1)
  const details=candidate.round?'## Repair review\n'+candidate.file+' '+candidate.requestedBy.file:''
  return review(approved,candidate.sha,outcome+' - inspection',details)+
    '\n**Reviewer session:** reviewer\n**Test evidence:** '+candidate.evidence+'\n'+(extra || '**Review findings:** []')
}

test('EW-04 review binds distinct session, plan, candidate and checks',()=>{
  const m=setup()
  code(m)
  const text=verdict(m)
  for(const value of ['reviewer',approved,commits[0],m.candidates[0].evidence])
    assert.throws(()=>submit(m,'review',text.replace(value,value==='reviewer'?'coder0':'wrong')))
  submit(m,'review',text)
  assert.equal(m.stage,'delivery')
})

const blocking={id:'missing-help',severity:'blocking'}
const advisory={id:'example-format',severity:'non-blocking',suggestion:'Quote the example argument.',focus:1}
function assess(m,items,outcome='Changes requested') {
  const focus={criterion:1,step:1,reproduction:'inspection',path:'help.js',line:1,observed:'omits output',expected:'produces output'}
  submit(m,'review',verdict(m,outcome,'**Review findings:** '+JSON.stringify(items)+'\n**Repair focus:** '+JSON.stringify(focus)))
}

test('Blocked review retains confirmed blockers until evidence becomes available',()=>{
  const m=setup()
  code(m)
  submit(m,'review',verdict(m,'Blocked','**Review findings:** '+JSON.stringify([blocking])))
  assert.equal(m.stage,'review-blocked')
  assert.deepEqual(m.candidates[0].reviews[0].issues,[blocking])
  submit(m,'evidence','**Candidate:** '+commits[0])
  assert.throws(()=>submit(m,'review',verdict(m)),/outstanding blockers/)
  submit(m,'review',verdict(m)+'\n**Resolved blockers:** '+JSON.stringify([digest(blocking.id)]))
  assert.equal(m.stage,'delivery')
})

test('EW-05 mixed findings block approval and preserve advisories',()=>{
  const m=setup()
  code(m)
  for(const items of [[blocking,advisory],[advisory,advisory],[{...blocking,severity:'unknown'}]])
    assert.throws(()=>assess(m,items,'Pass'),/findings/)
  assess(m,[blocking,advisory])
  assert.equal(m.stage,'repair')
  assert.deepEqual(m.candidates[0].reviews[0].issues,[blocking,advisory])
})

test('EW-06 two advisory corrections preserve the third advisory without consuming CI budget',()=>{
  const m=setup()
  for(let index=0;index<3;index++) {
    code(m,commits[index])
    assess(m,[advisory],'Pass')
    assert.equal(m.stage,index<2?'repair':'delivery')
    assert.equal(remainingRepairs(m),2)
  }
  assert.equal(m.round,2)
  assert.deepEqual(m.candidates.at(-1).reviews[0].issues,[advisory])
})

test('EW-07 request a fresh session only after five unchanged blocking sets',()=>{
  const m=setup()
  for(let i=0;i<5;i++) {
    code(m,commits[i])
    assess(m,[blocking])
    assert.equal(m.stage,'repair')
    if(i<4) assert.equal(freshCoderRequest(m),null)
    else {
      assert.deepEqual(freshCoderRequest(m),{plan:approved,candidate:commits[i],
        review:m.candidates[i].reviews[0].file,findings:[blocking]})
      const diagnosed=structuredClone(m)
      diagnosed.candidates[0].repairFailure='delivery'
      assert.ok(freshCoderRequest(diagnosed))
      const progress=structuredClone(m)
      progress.candidates[3].reviews[0].issues.push({...blocking,id:'resolved'})
      assert.equal(freshCoderRequest(progress),null)
      const next="f".repeat(40)
      assert.throws(()=>code(m,next,undefined,"coder4"),/fresh coder/)
      code(m,next)
      assert.throws(()=>code(m,'9'.repeat(40),undefined,'coder4'),/fresh coder/)
      assert.equal(m.stage,"review")
    }
  }
})

function exhausted() {
  const m=setup()
  for(let i=1;i<=10;i++) {
    code(m,digest('candidate-'+i))
    assess(m,[blocking])
    assert.throws(()=>assess(m,[blocking]))
    assert.equal(m.blockingRounds,i)
    assert.equal(m.stage,i===10?'repair-paused':'repair')
    assert.equal(m.failedRepairs,0)
    assert.equal(remainingRepairs(m),2)
  }
  return m
}

test('EW-08 the tenth blocking review pauses without charging duplicate reviews or CI',()=>{
  const m=exhausted()
  assert.equal(repairPause(m).cause,'review-budget-exhausted')
  assert.throws(()=>code(m))
})

test('EW-09 budget decisions bind to revision and blocker, preserve history and reject replay',()=>{
  const original=exhausted()
  const {head,blockerFile}=repairPause(original)
  for(const action of ['extend','reset','redirect']) {
    const m=structuredClone(original)
    const text=[issue,'**Retained commit:** '+head,'**Blocker:** '+blockerFile,
      '**Decision revision:** 24','**Budget decision:** '+action,'## Resolution','Try a different parser within scope.'].join('\n')
    const decide=(doc,revision=24)=>record(m,'continue',doc,store,revision)
    assert.throws(()=>decide(text,25))
    for(const value of [head,blockerFile,action]) assert.throws(()=>decide(text.replace(value,'wrong')))
    const saved=new Map([[24,{mission:structuredClone(m)}]])
    const persistent={...store,revisions:()=>[...saved.keys()].reverse(),read:key=>structuredClone(saved.get(key)),
      readMetadata:key=>saved.get(key),save:(revision,request,mission)=>saved.set(revision,{request,mission})}
    const apply=()=>changeMission(persistent,'record',['continue',text],24)
    assert.equal(apply().revision,25)
    assert.throws(apply,/State advanced/)
    decide(text)
    assert.equal(m.stage,'repair')
    assert.equal(m.notes.at(-1).decision,action)
    assert.equal(m.notes.at(-1).previousRounds,10)
    assert.equal(remainingRepairs(m),2)
    assert.equal(Boolean(freshCoderRequest(m)),action==='redirect')
    assert.throws(()=>decide(text))
    const refreshed = structuredClone(m)
    submit(refreshed,'repair-review','**Candidate:** '+head+'\n**Review:** '+blockerFile+'\n**Repair round:** '+m.round)
    assert.throws(()=>code(refreshed,'9'.repeat(40)),/repair/i)
    const cleared = structuredClone(refreshed)
    assess(cleared,[advisory],'Pass')
    assert.equal(freshCoderRequest(cleared),null)
    const changed = structuredClone(refreshed)
    assess(changed,[{...blocking,id:'different'}])
    assert.equal(changed.stage,'repair-paused')
    assess(refreshed,[blocking,advisory])
    assert.equal(refreshed.stage,'repair')
    assert.equal(refreshed.round,m.round)
    code(m,digest('resumed'))
    assess(m,[blocking])
    assert.equal(m.stage,action==='reset'?'repair':'repair-paused')
  }
})

test('EW-08 initial CI failure after a review correction is not a failed CI repair',()=>{
  const m=setup()
  code(m)
  assess(m,[blocking])
  code(m,commits[1])
  assess(m,[],'Pass')
  observeFailure(m)
  diagnose(m,'Product')
  assert.equal(m.failedRepairs,0)
  assert.equal(remainingRepairs(m),1)
})

test('EW-10 replacing a repair preserves its origin and requires a new review',()=>{
  const m=setup()
  code(m)
  assess(m,[blocking])
  code(m,commits[1])
  const stale=verdict(m)
  code(m,commits[2])
  assert.equal(m.candidates.at(-1).reviewCorrection,true)
  assert.throws(()=>submit(m,'review',stale),/exact current candidate/)
  assert.equal(m.stage,'review')
  assess(m,[],'Pass')
  assert.equal(m.stage,'delivery')
})

function observeFailure(m,run='run-1') {
  const head=m.candidates.at(-1).sha
  m.delivery.push({file:'delivery-'+digest(head+run)+'.md',head,receipt:'trusted',classificationRequired:true,
    failure:{id:digest(head),runEvidence:digest(run),checks:[{name:'Verify',results:['FAILURE']}]}})
  m.stage='review'
}
function diagnose(m,classification,focus=true) {
  const failure=m.delivery.at(-1).failure
  const outcome={Product:'Changes requested',Infrastructure:'Pass',Ambiguous:'Blocked'}[classification]
  const fields=['**Failure evidence:** '+failure.id,'**Failure run evidence:** '+failure.runEvidence,
    '**Failure classification:** '+classification]
  if(focus && classification==='Product') fields.push('**Repair focus:** '+JSON.stringify(focus===true ? {
    criterion:1,step:1,reproduction:'approved-verification',path:'help.js',line:1,observed:'fails check',expected:'passes check'} : focus))
  submit(m,'review',verdict(m,outcome,fields.join('\n')))
}

test('EW-11 private CI failures require an independent diagnosis and a concrete code finding',()=>{
  const m=setup()
  code(m)
  assess(m,[],'Pass')
  assert.throws(()=>submit(m,'delivery-repair',['**Head:** '+commits[0],'**PR:** https://github.com/example/demo/pull/8',
    '**CI:** Failed','**Advisory review:** Pending','## Evidence','Failed check'].join('\n')),/diagnosis/)
  observeFailure(m)
  assert.throws(()=>diagnose(m,'Product',false),/Repair focus/)
  const partial={criterion:1,step:1,reproduction:'inspection'}
  for(const focus of [partial,{...partial,path:'help.js',line:1,observed:'fails check',expected:'fails check'}])
    assert.throws(()=>diagnose(m,'Product',focus),/location and distinct/)
  for(const [classification,stage] of Object.entries({Infrastructure:'delivery',Ambiguous:'review-blocked',Product:'repair'})) {
    const copy=structuredClone(m)
    diagnose(copy,classification)
    assert.equal(copy.stage,stage)
    assert.equal(copy.round,classification==='Product'?1:0)
  }
})

test('EW-12 CI reservations are independent, deduplicated and capped by policy',()=>{
  const m=setup()
  code(m)
  assess(m,[blocking])
  code(m,commits[1])
  assess(m,[],'Pass')
  const fail=run=>{
    observeFailure(m,run)
    m.delivery.at(-1).ciRepairLimit=1
    diagnose(m,'Product')
  }
  const zero=structuredClone(m)
  observeFailure(zero)
  zero.delivery.at(-1).ciRepairLimit=0
  diagnose(zero,'Product')
  assert.equal(zero.stage,'repair-paused')
  assert.equal(zero.round,1)
  submit(zero,'continue','## Resolution\nAuthorize one repair.')
  zero.repairRefresh={round:zero.round,head:commits[1]}
  zero.candidates.at(-1).reviews.pop()
  observeFailure(zero,'refreshed')
  zero.delivery.at(-1).ciRepairLimit=0
  diagnose(zero,'Product')
  assert.equal(zero.stage,'repair')
  assert.deepEqual(zero.ciRepairRuns,[{round:zero.round,run:digest('refreshed'),previousRuns:[digest('run-1')]}])
  fail('first')
  assert.equal(m.stage,'repair')
  assert.equal(m.ciRepairRuns.length,1)
  const round=m.round
  m.repairRefresh={round,head:commits[1]}
  m.candidates.at(-1).reviews.pop()
  const lowered=structuredClone(m)
  observeFailure(lowered)
  lowered.delivery.at(-1).ciRepairLimit=0
  diagnose(lowered,'Product')
  assert.equal(lowered.stage,'repair-paused')
  assert.equal(lowered.round,round)
  submit(lowered,'continue','## Resolution\nAuthorize the reserved repair.')
  assert.equal(lowered.round,round)
  assert.equal(lowered.ciRepairRuns.length,1)
  fail('first')
  assert.equal(m.round,round)
  assert.equal(m.ciRepairRuns.length,1)
  code(m,commits[2])
  assess(m,[],'Pass')
  fail('second')
  assert.equal(m.stage,'repair-paused')
  assert.equal(m.blockingRounds,1)
  assert.equal(m.reviewRounds,1)
  assert.equal(m.ciRepairRuns.length,1)
  assert.equal(repairPause(m).cause,'ci-budget-exhausted')
})

test('A blocking review charges a failed product repair once, then uses review rounds',()=>{
  const m=setup()
  code(m)
  assess(m,[],'Pass')
  observeFailure(m)
  diagnose(m,'Product')
  code(m,commits[1])
  assess(m,[blocking])
  assert.equal(m.failedRepairs,1)
  code(m,commits[2])
  assess(m,[blocking])
  assert.equal(m.failedRepairs,1)
})

test('A mixed review retains unresolved advice across candidates until explicitly resolved',()=>{
  const m=setup()
  code(m)
  assess(m,[blocking,advisory])
  code(m,commits[1])
  assess(m,[],'Pass')
  assert.deepEqual(m.candidates.at(-1).reviews[0].issues,[advisory])
  assert.deepEqual(advisoryEvidence(m),[{reference:digest(advisory.id),focus:m.candidates[0].reviews[0].repairFocus,suggestion:advisory.suggestion}])
  code(m,commits[2])
  submit(m,'review',verdict(m)+'\n**Resolved advisories:** '+JSON.stringify([digest(advisory.id)]))
  assert.equal(m.stage,'delivery')
})

test('Private plan replacements retain the test contract while manual handoffs use Markdown',()=>{
  const m=setup()
  m.privatePlan=true
  m.brief='brief-'+digest('brief')+'.md'
  const replacement=['## Mission and evidence',m.brief,'## Planned changes','Fix help','## Acceptance criteria',
    'Show help','## Verification','Run tests','## Human approval','**Decision:** Pending'].join('\n')
  assert.throws(()=>submit(m,'plan',replacement),/Required unit tests/)
  const handoff=implementation({worktree:'/tmp/worktree'},approved,commits[0])
  assert.throws(()=>submit(m,'candidate',handoff),/test evidence/)
  const manual=setup()
  manual.plans[0].requiredTests=['node --test']
  assert.throws(()=>submit(manual,'candidate',handoff),/Passed unit tests/)
  submit(manual,'candidate',handoff+'\n**Passed unit tests:** ["node --test"]')
  assert.equal(manual.stage,'review')
})

test('Review refresh cannot consume another blocking round for identical findings',()=>{
  const m=setup()
  code(m)
  assess(m,[blocking])
  const file=m.candidates[0].reviews[0].file
  submit(m,'repair-review','**Candidate:** '+commits[0]+'\n**Review:** '+file+'\n**Repair round:** 1')
  assess(m,[blocking,advisory])
  assert.equal(m.blockingRounds,1)
  assert.equal(m.round,1)
  assert.equal(m.stage,'repair')
})

test('Unrelated configured checks do not create another CI run',async()=>{
  const {deliveryFailureEvidence}=await import('../builder/check-evidence.mjs')
  const failure=checks=>deliveryFailureEvidence({head:commits[0],checks:[],requiredFailure:true,
    required:[{name:'Verify',state:'FAILURE',bucket:'fail'}],policy:{ci:{mode:'blocking',checks}}})
  assert.ok(failure(['Verify']).runEvidence)
  assert.equal(failure(['Verify']).runEvidence,failure(['Lint','Verify']).runEvidence)
})

test('A legacy private workspace prevents manual takeover of the candidate',async t=>{
  const {mkdtempSync,mkdirSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const root=mkdtempSync(join(tmpdir(),'ew-legacy-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const mission={...setup(),projectId:101,startedRevision:1}
  mkdirSync(join(root,'private-101-7-1'))
  const saved={...store,root,revisions:()=>[1],read:()=>({mission})}
  const handoff=implementation({worktree:'/tmp/worktree'},approved,commits[0])
  assert.throws(()=>changeMission(saved,'record',['candidate',issue+'\n'+handoff],1),/private supervisor/)
})

test('An operator can abandon optional work only on the exact passing review',()=>{
  const m=setup()
  code(m)
  assess(m,[advisory],'Pass')
  const candidate=m.candidates[0]
  const resolution=['**Candidate:** '+candidate.sha,'**Review:** '+candidate.reviews[0].file,
    '**Repair round:** 1','## Resolution','No safe correction in scope.'].join('\n')
  for (const stage of ['repair','repair-paused']) {
    const copy=structuredClone(m)
    copy.stage=stage
    assert.throws(()=>submit(copy,'skip-advisory',resolution.replace(candidate.sha,commits[1])))
    submit(copy,'skip-advisory',resolution)
    assert.equal(copy.stage,'delivery')
    assert.equal(copy.round,0)
    assert.equal(remainingRepairs(copy),2)
    assert.equal(advisoryEvidence(copy).length,1)
    assert.throws(()=>submit(copy,'skip-advisory',resolution))
  }
  candidate.reviews[0].verdict='Changes requested'
  assert.throws(()=>submit(m,'skip-advisory',resolution))
})

test('Private recovery rechecks the live PR and never imports an unverified SHA',()=>{
  const m=setup()
  m.privatePlan=true
  code(m)
  assess(m,[],'Pass')
  const pr='https://github.com/example/demo/pull/8'
  m.stage='delivery-head-changed'
  m.delivery.push({pr,head:commits[1],changed:true,file:'observation'})
  const doc=[issue,'**Candidate:** '+commits[0],'**Review:** '+m.candidates[0].reviews[0].file,
    '**Observation:** observation','**PR:** '+pr,'## Resolution','Restored approved commit.'].join('\n')
  let saved
  const db={...store,revisions:()=>[1],read:()=>({mission:structuredClone(m)}),save:(rev,key,value)=>{saved=value;return true}}
  const resume=changes=>changeMission(db,'record',['resume-delivery',doc],1,false,()=>JSON.stringify({
    url:pr,state:'OPEN',isCrossRepository:false,headRefName:'workflow/issue-7',headRefOid:commits[0],baseRefName:'main',...changes}))
  for(const changes of [{headRefOid:commits[1]},{state:'CLOSED'},{isCrossRepository:true},{baseRefName:'other'}])
    assert.throws(()=>resume(changes),/Restore the reviewed head/)
  resume({})
  assert.equal(saved.stage,'delivery')
  assert.equal(saved.candidates[0].sha,commits[0])
})

test('Legacy private candidates require independent CI diagnosis and product focus',()=>{
  const m=setup()
  code(m)
  assess(m,[],'Pass')
  m.privatePlan=true
  delete m.candidates[0].coder
  assert.throws(()=>submit(m,'delivery-repair',''),/diagnosis/)
  observeFailure(m)
  assert.throws(()=>diagnose(m,'Product',false),/Repair focus/)
})

test('Catalog ignores stale deployment failures and incomplete failure markers',async()=>{
  const {verificationStage}=await import('./client-access.mjs')
  const worker={revision:4,verificationFailed:true,deploymentBlocked:true}
  assert.equal(verificationStage(worker,5),'merged_pending_verification')
  assert.equal(verificationStage({...worker,verificationFailed:false},4),'merged_pending_verification')
  assert.equal(verificationStage(worker,4),'merged_deployment_blocked')
})

test('Historic CI fingerprints still match only the corresponding failed run',async()=>{
  const {matchesDeliveryDiagnosis}=await import('./transitions.mjs')
  const {checkEvidence,deliveryFailureEvidence}=await import('../builder/check-evidence.mjs')
  const ci={mode:'blocking',checks:['Verify']}
  const required=[{name:'Verify',bucket:'fail',state:'FAILURE',id:1}]
  const failure=deliveryFailureEvidence({head:commits[0],checks:[],required,requiredFailure:true,policy:{ci}})
  const prior={deliveryFailure:failure.id,deliveryRunEvidence:checkEvidence(commits[0],[],required,ci)}
  assert.equal(matchesDeliveryDiagnosis(prior,failure),true)
  required[0].id=2
  assert.equal(matchesDeliveryDiagnosis(prior,deliveryFailureEvidence({head:commits[0],checks:[],required,requiredFailure:true,policy:{ci}})),false)
})

test('Advisory suggestions are associated with a validated location and redacted for the writer',async()=>{
  const {repairContext}=await import('./private-role.mjs')
  const m=setup()
  code(m)
  const item={...advisory,suggestion:'Quote the example value shown at /var/private/example',focus:1}
  assert.throws(()=>assess(m,[{...item,focus:2}],'Pass'),/focus/)
  assess(m,[item],'Pass')
  const [fact]=repairContext(m).advisories
  assert.equal(fact.focus.path,'help.js')
  assert.match(fact.suggestion,/Quote the example/)
  assert.doesNotMatch(fact.suggestion,/var\/private/)
})

test('A private suggestion without actionable context remains advisory',()=>{
  const m=setup()
  code(m)
  assess(m,[{id:'legacy',severity:'non-blocking'}],'Pass')
  assert.equal(m.stage,'delivery')
  assert.equal(m.round,0)
  assert.equal(advisoryEvidence(m).length,1)
})

test('A later reviewer gets every outstanding source report and its matching reference',async t=>{
  const {roleInputs}=await import('../builder/mission-role.mjs')
  const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const root=mkdtempSync(join(tmpdir(),'ew-references-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const m=setup()
  code(m)
  assess(m,[blocking,advisory])
  const source=m.candidates[0].reviews[0].file
  code(m,commits[1])
  const candidate=m.candidates[1]
  candidate.reviews.push({file:'older',verdict:'Blocked',issues:[blocking,advisory],carried:[digest(advisory.id)]},
    {file:'later',verdict:'Blocked',issues:undefined})
  candidate.requestedBy.file='another'
  const text=roleInputs(m,{artifact(name){
    const path=join(root,name)
    writeFileSync(path,'Body of '+name)
    return path
  }})
  for(const file of [source,'older','later']) assert.ok(text.includes('Body of '+file))
  for(const id of [blocking.id,advisory.id]) assert.ok(text.includes(digest(id)))
})

test('An escalated advisory returns with its original focus until explicitly resolved',()=>{
  const m=setup()
  code(m)
  assess(m,[blocking,advisory])
  code(m,commits[1])
  assess(m,[{id:advisory.id,severity:'blocking'}])
  assert.equal(m.stage,'repair')
  code(m,commits[2])
  submit(m,'review',verdict(m))
  assert.equal(m.stage,'repair')
  assert.equal(advisoryEvidence(m)[0].suggestion,advisory.suggestion)
  code(m,commits[3])
  submit(m,'review',verdict(m)+'\n**Resolved advisories:** '+JSON.stringify([digest(advisory.id)]))
  assert.equal(m.stage,'delivery')
  assert.deepEqual(advisoryEvidence(m),[])
})

test('Named manual writers need a different manual reviewer',()=>{
  const m=setup()
  code(m)
  const candidate=m.candidates[0]
  delete candidate.coder
  candidate.manualCoder='writer'
  const text=verdict(m).replace('**Reviewer session:** reviewer','')
  assert.throws(()=>submit(m,'review',text),/distinct session/)
  assert.throws(()=>submit(m,'review',text+'\n**Manual reviewer:** writer'),/distinct session/)
  submit(m,'review',text+'\n**Manual reviewer:** peer')
  assert.equal(m.stage,'delivery')
})

test('Repeating an advisory ID preserves its actionable evidence',()=>{
  const m=setup()
  code(m)
  assess(m,[blocking,advisory])
  const evidence=advisoryEvidence(m)
  code(m,commits[1])
  submit(m,'review',verdict(m,'Pass','**Review findings:** '+JSON.stringify([{id:advisory.id,severity:advisory.severity}])))
  assert.deepEqual(advisoryEvidence(m),evidence)
  assert.equal(m.advisoryRounds,1)
})

test('Damaged concurrent admission leaves proven legacy history usable',async t=>{
  const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {privateHistory}=await import('./controller.mjs')
  const root=mkdtempSync(tmpdir()+'/ew-history-')
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const id=digest('request')
  const history=()=>privateHistory({root,readMetadata:()=>({request:id})},{projectId:1,number:7,startedRevision:2})
  writeFileSync(root+'/concurrent-admission-1.json','{')
  assert.equal(history(),false)
  writeFileSync(root+'/start-'+id+'-1.json',JSON.stringify({submission:id}))
  assert.throws(history,/damaged admission/)
  writeFileSync(root+'/admission-1.json',JSON.stringify({id}))
  assert.throws(history,/damaged admission/)
  writeFileSync(root+'/start-'+digest('another')+'-1.json','{')
  writeFileSync(root+'/concurrent-admission-2.json',JSON.stringify({id}))
  assert.equal(history(),true)
})

test('Structured legacy manual passes identify both sessions',()=>{
  const m=setup()
  code(m)
  delete m.candidates[0].coder
  const text=verdict(m).replace('**Reviewer session:** reviewer','**Manual reviewer:** peer')
  assert.throws(()=>submit(m,'review',text),/Reviewed manual coder/)
  submit(m,'review',text+'\n**Reviewed manual coder:** writer')
  assert.equal(m.stage,'delivery')
})

test('Legacy advisory without an index keeps its original review location',()=>{
  const m=setup()
  code(m)
  const legacy={id:'legacy',severity:'non-blocking'}
  assess(m,[blocking,legacy])
  const evidence=advisoryEvidence(m)
  code(m,commits[1])
  assess(m,[blocking,legacy])
  m.candidates[1].reviews[0].repairFocus.path='other.js'
  assert.deepEqual(advisoryEvidence(m),evidence)
})

test('Legacy private reviews compare the identified writer to the supervisor session',()=>{
  const m=setup()
  code(m)
  m.privatePlan=true
  delete m.candidates[0].coder
  assert.throws(()=>assess(m,[blocking]),/Reviewed manual coder/)
  assert.throws(()=>submit(m,'review',verdict(m)+'\n**Reviewed manual coder:** reviewer'),/distinct session/)
})

test('Changed manual PR heads defer writer identification until review',()=>{
  const m=setup()
  code(m)
  assess(m,[],'Pass')
  delete m.candidates[0].coder
  m.candidates[0].manualCoder='original'
  m.stage='delivery-head-changed'
  m.delivery.push({head:commits[1],changed:true,file:'observation'})
  submit(m,'candidate',implementation({worktree:'/tmp/worktree'},approved,commits[1],''))
  const text=verdict(m).replace('**Reviewer session:** reviewer','**Manual reviewer:** peer')
  assert.throws(()=>submit(m,'review',text),/Reviewed manual coder/)
  submit(m,'review',text+'\n**Reviewed manual coder:** new-writer')
  assert.equal(m.stage,'delivery')
})

test('Partial updates cannot mix evidence across advisory reports',()=>{
  for (const change of [{focus:1},{suggestion:'Different correction'}]) {
    const m=setup()
    code(m)
    assess(m,[blocking,advisory])
    code(m,commits[1])
    assert.throws(()=>assess(m,[{id:advisory.id,severity:advisory.severity,...change}],'Pass'),/together/)
  }
})

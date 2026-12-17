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
const advisory={id:'example-format',severity:'non-blocking'}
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
  assert.deepEqual(zero.ciRepairRuns,[{round:zero.round,run:digest('refreshed')}])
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
  assert.deepEqual(advisoryEvidence(m),[{reference:digest(advisory.id),focus:m.candidates[0].reviews[0].repairFocus}])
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
  submit(manual,'candidate',handoff)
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

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { deliver, recordResult } from './mission-role.mjs'
import { openStore } from '../mission/store.mjs'
import { serviceCall, serviceTools } from '../mission/service.mjs'
import { record } from '../mission/transitions.mjs'
import { requiredChecks, verificationObservation } from './check-evidence.mjs'
import { publishCandidate } from './delivery.mjs'
import { saveDeliverySettings } from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import { saveRecipe } from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'
import { advisoryEvidence } from './advisory.mjs'

// These merge-boundary fixtures represent an already accepted regression record.
function acceptedRegression(mission, checkout) {
  const {revision} = saveRecipe(checkout, {
    runtime:'Node 22', dependencies:'none', build:'none', environment:'fixture',
    readiness:'none', fixtures:'isolated', cleanup:'remove fixture', ci:'none',
    requirements:[{id:'smoke',command:'node smoke.mjs',expected:'ready'}],
  })
  mission.ready.checkout = checkout
  const candidate = mission.candidates.at(-1)
  candidate.regression = [{validated:true,corroborated:true,executionVersion:3,outcome:'Pass',recipe:revision,head:candidate.sha,pr:mission.delivery.at(-1).pr}]
}

const workflowPages = (key, entries) => JSON.stringify([{total_count:entries.length,[key]:entries}])
const detachedWorkflow = {id:123,name:'OpenCodeReview',path:'.github/workflows/open-code-review.yml',state:'active'}
const detachedRun = (overrides = {}) => ({id:456,run_attempt:1,status:'completed',conclusion:'success',
  event:'workflow_run',head_sha:'b'.repeat(40),head_branch:'main',pull_requests:[],updated_at:'2026-12-01',...overrides})
const page = nodes => ({pageInfo:{hasNextPage:false},nodes})
const reviewEvidence = (head, comments = [], threads = []) => ({data:{repository:{pullRequest:{
  headRefOid:head, comments:page(comments), reviews:page([]), reviewThreads:page(threads),
}}}})

test('publishes only the reviewed bundle, recovers the same PR and detects a moved head', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ew-delivery-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'main')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base', '--allow-empty')
  const base = git('rev-parse', 'HEAD')
  git('switch', '-qc', 'workflow/issue-7')
  git(
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.invalid',
    'commit',
    '-qm',
    'candidate',
    '--allow-empty',
  )
  const sha = git('rev-parse', 'HEAD')
  const remote = join(dir, 'remote.git')
  git('init', '--bare', '-q', remote)
  const bundle = join(dir, 'candidate.bundle')
  git('bundle', 'create', bundle, 'HEAD')
  const bin = join(dir, 'bin')
  mkdirSync(bin)
  const gh = join(bin, 'gh')
  const pr = join(dir, 'pr.json')
  const url = 'https://github.com/example/demo/pull/1'
  const details = {
    url,
    baseRefName: 'main',
    headRefOid: sha,
    headRepositoryOwner: { login: 'example' },
    headRepository: { name: 'demo' },
    state: 'OPEN',
    statusCheckRollup: [{ name: 'verify', conclusion: 'SUCCESS' }],
  }
  writeFileSync(
    gh,
    `#!/usr/bin/env node
const fs=require('node:fs')
const args=process.argv.slice(2), path=${JSON.stringify(pr)}, details=${JSON.stringify(details)}
if(args[0]==='api' && args[1]==='repos/example/demo') console.log('{"id":101,"full_name":"example/demo"}')
else if(args[0]==='api' && args[1]==='--hostname'){
  if(args.includes('user')) console.log(process.env.EW_TEST_ACCOUNT || 'alice')
  else if(args.at(-1).includes('/rules/')) console.log('[]')
  else if(args.at(-1).endsWith('/protection')) console.log('{}')
  else console.log('{"permissions":{"push":true}}')
}
else if(args[1]==='list') console.log(fs.existsSync(path)?'['+fs.readFileSync(path,'utf8')+']':'[]')
else if(args[1]==='create'){details.body=fs.readFileSync(args[args.indexOf('--body-file')+1],'utf8');fs.writeFileSync(path,JSON.stringify(details),{flag:'wx'});console.log(details.url)}
else if(args[1]==='edit'){const d=JSON.parse(fs.readFileSync(path));d.body=fs.readFileSync(args[args.indexOf('--body-file')+1],'utf8');fs.writeFileSync(path,JSON.stringify(d))}
else if(args[1]==='checks') {const d=JSON.parse(fs.readFileSync(path)); if(d.requiredOnRefresh){if(d.requiredRead)d.required=d.requiredOnRefresh;d.requiredRead=true;fs.writeFileSync(path,JSON.stringify(d))} const records=d.required||[{name:'verify',state:'SUCCESS',bucket:'pass'}]; console.log(JSON.stringify(records)); if(records.some(c=>c.bucket==='fail'))process.exit(1); if(records.some(c=>c.bucket==='pending'))process.exit(8)}
else if(args[1]==='view'){const d=JSON.parse(fs.readFileSync(path)); if(d.followPush){d.headRefOid=require('node:child_process').execFileSync('git',['--git-dir='+${JSON.stringify(remote)},'rev-parse','refs/heads/workflow/issue-7'],{encoding:'utf8'}).trim();fs.writeFileSync(path,JSON.stringify(d))} console.log(args.includes('--jq')?d.headRefOid:JSON.stringify(d.retargetOnView ? {...d,baseRefName:'release'} : d))}
else if(args[0]==='api' && args[1]==='--paginate'){
  const d=JSON.parse(fs.readFileSync(path)); const isRuns=args.at(-1).includes('/runs?')
  const entries=isRuns?(d.workflowRuns||[]):(d.workflows||[])
  console.log(JSON.stringify([{total_count:entries.length,[isRuns?'workflow_runs':'workflows']:entries}]))
}
else if(args[0]==='api' && args[1]==='graphql'){
  const d=JSON.parse(fs.readFileSync(path)); if(d.reviewUnavailable) process.exit(1); const page=nodes=>({pageInfo:{hasNextPage:false},nodes})
  if(args.some(arg=>arg.startsWith('query=mutation'))){const id=args.find(arg=>arg.startsWith('id=')).slice(3);const thread=d.threads.find(t=>t.id===id);if(!thread.viewerCanResolve)process.exit(1);thread.isResolved=true;d.mutations=(d.mutations||0)+1;fs.writeFileSync(path,JSON.stringify(d));console.log(JSON.stringify({data:{resolveReviewThread:{thread:{id,isResolved:true}}}}));process.exit(0)}
  console.log(JSON.stringify({data:{repository:{pullRequest:{headRefOid:d.headRefOid,comments:page(d.comments||[]),reviews:page([]),reviewThreads:page(d.threads||[])}}}}))
}
else process.exit(1)
`,
    { mode: 0o700 },
  )
  const config = join(dir, 'gitconfig')
  git('config', '--file', config, 'url.' + remote + '.insteadOf', 'https://github.com/example/demo.git')
  const old = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL }
  t.after(() => {
    for (const [key, val] of Object.entries(old)) {
      if (val === undefined) delete process.env[key]
      else process.env[key] = val
    }
  })
  process.env.PATH = bin + ':' + old.PATH
  process.env.GIT_CONFIG_GLOBAL = config
  const m = {
    repository: 'example/demo',
    number: 7,
    ready: { base: 'main' },
    plans: [{ approved: 'approved.md' }],
    delivery: [],
    candidates: [
      {
        sha,
        branch: 'workflow/issue-7',
        evidence: 'checks.md',
        reviews: [{ verdict: 'Pass', file: 'review.md' }],
      },
    ],
  }
  const store = { root: dir, artifact: (name) => join(dir, name) }
  for (const file of ['approved.md', 'checks.md', 'review.md']) writeFileSync(store.artifact(file), file)
  const first = publishCandidate(m, store, bundle)
  assert.equal(first.kind, 'delivery')
  assert.match(first.document, /\*\*CI:\*\* Passed/)
  assert.equal(git('--git-dir=' + remote, 'rev-parse', 'refs/heads/workflow/issue-7'), sha)
  m.delivery.push({ pr: url, head: sha, advisory: 'Pending' })
  assert.deepEqual(publishCandidate(m, store, bundle), first)
  const changed = JSON.parse(readFileSync(pr, 'utf8'))
  changed.statusCheckRollup.push({ name: 'OpenCodeReview (advisory)', status: 'IN_PROGRESS' })
  writeFileSync(pr, JSON.stringify(changed))
  const pendingAdvisory = publishCandidate(m, store, bundle)
  assert.match(pendingAdvisory.document, /\*\*CI:\*\* Passed/)
  assert.match(pendingAdvisory.document, /\*\*Advisory review:\*\* Pending/)
  const disabled = { name: 'Verify (project CI or setup required)', conclusion: 'SKIPPED' }
  changed.statusCheckRollup.push(disabled)
  writeFileSync(pr, JSON.stringify(changed))
  assert.match(publishCandidate(m, store, bundle).document, /CI:\*\* Passed/)
  writeFileSync(pr, JSON.stringify({ ...changed, statusCheckRollup: [disabled] }))
  assert.match(publishCandidate(m, store, bundle).document, /CI:\*\* Pending/)
  const skipped = { name: 'docs only', conclusion: 'SKIPPED' }
  const conditionalCI = (jobs) => {
    writeFileSync(pr, JSON.stringify({ ...changed, statusCheckRollup: [skipped, ...jobs] }))
    return publishCandidate(m, store, bundle).document
  }
  assert.match(conditionalCI([]), /CI:\*\* Pending/)
  assert.match(conditionalCI([{ name: 'target', conclusion: 'SUCCESS' }]), /CI:\*\* Passed/)
  assert.match(conditionalCI([{ name: 'target', status: 'IN_PROGRESS' }]), /CI:\*\* Pending/)
  assert.match(conditionalCI([{ name: 'target', conclusion: 'FAILURE' }]), /CI:\*\* Failed/)
  let operator =
    'https://github.com/example/demo/issues/7\n**PR:** ' +
    url +
    '\n**Head:** ' +
    sha +
    '\n**CI:** Passed\n**Verification checks:** ["verify"]\n**Advisory review:** Resolved\n## Evidence\nChecked findings.'
  changed.statusCheckRollup[0].conclusion = 'FAILURE'
  writeFileSync(pr, JSON.stringify(changed))
  assert.throws(() => publishCandidate(m, store, bundle, operator), /Advisory check is not ready/)
  changed.statusCheckRollup[1] = {name:'OpenCodeReview (advisory)', conclusion:'SUCCESS', detailsUrl:'https://example.invalid/run/1'}
  writeFileSync(pr, JSON.stringify(changed))
  const pendingFingerprint = publishCandidate(m, store, bundle).document.match(/\*\*Advisory evidence:\*\* ([a-f0-9]{64})/)[1]
  assert.throws(() => publishCandidate(m, store, bundle, operator), /Advisory evidence/)
  operator = operator.replace('## Evidence', '**Advisory evidence:** ' + pendingFingerprint + '\n## Evidence')
  const resolved = publishCandidate(m, store, bundle, operator)
  assert.match(resolved.document, /CI:\*\* Failed/)
  const fingerprint = resolved.document.match(/\*\*Advisory evidence:\*\* ([a-f0-9]{64})/)[1]
  m.delivery.push({ pr: url, head: sha, advisory: 'Resolved', advisoryEvidence:fingerprint, verificationChecks:['verify'], file: 'resolved.md' })
  writeFileSync(store.artifact('resolved.md'), resolved.document + '\n')
  assert.deepEqual(publishCandidate(m, store, bundle), {...resolved, kind: 'delivery-repair'})
  changed.statusCheckRollup[0].conclusion = 'SUCCESS'
  writeFileSync(pr, JSON.stringify(changed))
  const refreshed = publishCandidate(m, store, bundle)
  assert.match(refreshed.document, /CI:\*\* Passed/)
  assert.match(refreshed.document, /Checked findings\./)
  const priorChecks = changed.statusCheckRollup
  changed.statusCheckRollup = [{name:'triage-labels',conclusion:'SUCCESS'}, {name:'verify',conclusion:'SKIPPED'}, priorChecks[1]]
  writeFileSync(pr, JSON.stringify(changed))
  assert.match(publishCandidate(m, store, bundle).document, /CI:\*\* Pending/)
  changed.statusCheckRollup = priorChecks
  changed.comments = [{id:'new',body:'New review finding',updatedAt:'2026-12-02'}]
  writeFileSync(pr, JSON.stringify(changed))
  const newFinding = publishCandidate(m, store, bundle)
  assert.match(newFinding.document, /Advisory review:\*\* Pending/)
  assert.doesNotMatch(newFinding.document, /Checked findings\./)
  assert.throws(() => publishCandidate(m, store, bundle, operator), /Advisory evidence changed/)
  delete changed.comments
  changed.statusCheckRollup[1].detailsUrl = 'https://example.invalid/run/2'
  writeFileSync(pr, JSON.stringify(changed))
  assert.match(publishCandidate(m, store, bundle).document, /Advisory review:\*\* Pending/)
  assert.throws(
    () => publishCandidate(m, store, bundle, operator.replace('/issues/7', '/issues/70')),
    /must reference/,
  )
  changed.headRefOid = base
  writeFileSync(pr, JSON.stringify(changed))
  const moved = publishCandidate(m, store, bundle, operator)
  assert.equal(moved.kind, 'head-changed')
  assert.doesNotMatch(moved.document, /Checked findings\./)
  assert.match(moved.document, /Advisory review:\*\* Pending/)
  // The repair push succeeded before the preceding invocation could save its receipt.
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'repair', '--allow-empty')
  const repaired = git('rev-parse', 'HEAD')
  git('push', remote, 'HEAD:refs/heads/workflow/issue-7')
  changed.headRefOid = repaired
  changed.body += '\n\nOperator note.'
  writeFileSync(pr, JSON.stringify(changed))
  writeFileSync(store.artifact('new-checks.md'), 'Repaired checks pass.')
  m.candidates.push({ ...m.candidates[0], sha: repaired, evidence: 'new-checks.md' })
  publishCandidate(m, store, bundle)
  const edited = JSON.parse(readFileSync(pr, 'utf8')).body
  assert.ok(edited.includes('Reviewed commit: ' + repaired) && edited.includes('Repaired checks pass.'))
  assert.ok(edited.includes('Operator note.') && !edited.includes('Reviewed commit: ' + sha))
  git('remote','add','origin','git@github.com:example/demo.git')
  m.ready.checkout = dir
  const settings = {remote:'origin',host:'github.com',repository:'example/demo',account:'alice',
    connection:'cli',base:'main',ci:{mode:'blocking',checks:['verify']},review:'skip'}
  saveDeliverySettings(dir,settings)
  const live = JSON.parse(readFileSync(pr,'utf8'))
  Object.assign(live,{headRefName:'workflow/issue-7',baseRefName:'main',isCrossRepository:false,isDraft:false})
  live.statusCheckRollup = [{name:'verify',conclusion:'FAILURE'}]
  writeFileSync(pr,JSON.stringify(live))
  writeFileSync(pr,JSON.stringify({...live,requiredOnRefresh:[{name:'new-required',state:'PENDING',bucket:'pending'}]}))
  assert.throws(() => publishCandidate(m,store,bundle), /Verification evidence changed/)
  writeFileSync(pr,JSON.stringify({...live,retargetOnView:true}))
  assert.throws(() => publishCandidate(m,store,bundle), /Verification evidence changed/)
  writeFileSync(pr,JSON.stringify(live))
  const blocked = publishCandidate(m,store,bundle)
  assert.equal(blocked.kind,'delivery-repair')
  assert.match(blocked.document,/CI:\*\* Failed/)
  assert.match(blocked.document,/Delivery readiness:\*\* Pending/)
  assert.match(blocked.document,/Advisory review:\*\* Skipped/)
  const gate = fileURLToPath(new URL('../.agents/skills/workflow-pr/scripts/check-pr.mjs',import.meta.url))
  const gateArgs = [gate,'example/demo','1','main','workflow/issue-7',repaired,'pending','verify']
  const runGate = () => execFileSync(process.execPath,gateArgs,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
  assert.throws(runGate,error=>error.status===1 && error.stdout.trim()==='Diagnose and repair')
  for (const [checks,ci] of [
    [[{name:'verify',conclusion:'SUCCESS'},{name:'other',conclusion:'FAILURE'}],'Failed'],
    ...['ERROR','CANCELLED','TIMED_OUT','ACTION_REQUIRED','STALE','STARTUP_FAILURE'].map(conclusion => [[{name:'verify',conclusion}],'Failed']),
    [[{name:'other',conclusion:'FAILURE'}],'Failed'],
    [null,'Unavailable'],
  ]) {
    live.statusCheckRollup=checks
    writeFileSync(pr,JSON.stringify(live))
    if (!checks || checks.some(c=>c.name==='other')) {
      assert.throws(()=>publishCandidate(m,store,bundle), /CI rollup unavailable|CI failed outside/)
      continue
    }
    const observation=publishCandidate(m,store,bundle)
    assert.match(observation.document,new RegExp('CI:\\*\\* '+ci))
    assert.match(observation.document,/Delivery readiness:\*\* Pending/)
    assert.equal(observation.kind, checks?.length === 1 && checks[0].name === 'verify' ? 'delivery-repair' : 'delivery')
  }
  live.statusCheckRollup=[{name:'verify',conclusion:'FAILURE'}]
  writeFileSync(pr,JSON.stringify(live))
  saveDeliverySettings(dir,{...settings,ci:{mode:'non-blocking',checks:null}})
  const nonBlocking = publishCandidate(m,store,bundle)
  assert.equal(nonBlocking.kind,'delivery')
  assert.match(nonBlocking.document,/CI:\*\* Failed/)
  assert.match(nonBlocking.document,/Delivery readiness:\*\* Pass/)
  assert.equal(runGate(),'Pass')
  saveDeliverySettings(dir,{...settings,ci:{mode:'non-blocking',checks:null},review:'advisory'})
  live.threads=[{id:'thread',isResolved:false,isOutdated:false,comments:page([{id:'thread-comment',url:url+'#discussion_r1',body:'Consider checking null handling.'}])}]
  writeFileSync(pr,JSON.stringify(live))
  const advisoryResult=publishCandidate(m,store,bundle)
  assert.equal(advisoryResult.kind,'delivery')
  assert.match(advisoryResult.document,/Consider checking null handling/)
  assert.match(advisoryResult.document,/Delivery readiness:\*\* Pass/)
  const findingHistory = JSON.parse(advisoryResult.document.match(/\*\*Finding dispositions:\*\* (.+)/)[1])
  assert.equal(findingHistory.length,1)
  m.delivery.push({pr:url,head:sha,file:'historical.md',advisory:'Resolved',
    findings:findingHistory.map(f=>({...f,addressed:sha}))})
  saveDeliverySettings(dir,{...settings,review:'blocking'})
  live.statusCheckRollup=[{name:'verify',status:'IN_PROGRESS'}]
  writeFileSync(pr,JSON.stringify(live))
  const unrelatedRepair=publishCandidate(m,store,bundle)
  assert.equal(unrelatedRepair.kind,'delivery-repair')
  assert.match(unrelatedRepair.document,/CI:\*\* Pending/)
  assert.match(unrelatedRepair.document,/Delivery readiness:\*\* Pending/)
  assert.equal(JSON.parse(unrelatedRepair.document.match(/\*\*Finding dispositions:\*\* (.+)/)[1])[0].verifiedHead,null)
  m.delivery.pop()
  saveDeliverySettings(dir,{...settings,ci:{mode:'non-blocking',checks:null},review:'advisory'})
  live.reviewUnavailable=true
  writeFileSync(pr,JSON.stringify(live))
  const unavailable=publishCandidate(m,store,bundle)
  assert.match(unavailable.document,/Review observation: Unavailable/)
  assert.match(unavailable.document,/Delivery readiness:\*\* Pass/)
  live.reviewUnavailable=false
  live.statusCheckRollup=[{name:'verify',conclusion:'SUCCESS'},{name:'OpenCodeReview (advisory)',conclusion:'SUCCESS'}]
  writeFileSync(pr,JSON.stringify(live))
  saveDeliverySettings(dir,{...settings,review:'blocking'})
  const greenWithoutReview=publishCandidate(m,store,bundle)
  assert.match(greenWithoutReview.document,/Delivery readiness:\*\* Pending/)
  assert.doesNotMatch(greenWithoutReview.document,/Advisory decision:/)
  const greenFingerprint=greenWithoutReview.document.match(/Advisory evidence:\*\* ([a-f0-9]{64})/)[1]
  const resolution='https://github.com/example/demo/issues/7\n**PR:** '+url+'\n**Head:** '+repaired+'\n**Advisory review:** Resolved\n**Advisory evidence:** '+greenFingerprint+'\n## Evidence\nObserved green job.'
  assert.throws(()=>publishCandidate(m,store,bundle,resolution),/Advisory check is not ready/)
  gateArgs[6]='resolved'
  assert.throws(runGate,error=>error.status===1 && error.stdout.trim()==='Pending')
  const posted={id:'posted',url:url+'#issuecomment-42',body:'OpenCodeReview completed.'}
  live.threads=[]
  live.comments=[posted,{id:'completion',author:{login:'github-actions'},body:
    '<!-- ew-ocr:v1 '+repaired+' 456 1 -->\nOpenCodeReview summary: '+posted.url}]
  live.workflows=[detachedWorkflow]
  live.workflowRuns=[detachedRun()]
  writeFileSync(pr,JSON.stringify(live))
  saveDeliverySettings(dir,{...settings,review:'advisory'})
  const advisorySummary=publishCandidate(m,store,bundle)
  assert.equal(advisorySummary.kind,'delivery')
  assert.match(advisorySummary.document,/OpenCodeReview completed/)
  saveDeliverySettings(dir,{...settings,review:'blocking'})
  const postedReview=publishCandidate(m,store,bundle)
  assert.equal(postedReview.kind,'delivery-review')
  assert.doesNotMatch(postedReview.document,/Advisory decision:/)
  const postedFingerprint=postedReview.document.match(/Advisory evidence:\*\* ([a-f0-9]{64})/)[1]
  const summaries = JSON.parse(postedReview.document.match(/\*\*Finding dispositions:\*\* (.+)/)[1])
  assert.throws(()=>publishCandidate(m,store,bundle,resolution.replace(greenFingerprint,postedFingerprint)),/Independent summary classification/)
  m.delivery.push({pr:url,head:repaired,file:'summary-observation',advisoryEvidence:postedFingerprint,findings:summaries})
  const candidateReview = m.candidates.at(-1).reviews.at(-1)
  Object.assign(candidateReview,{classification:postedFingerprint,observation:'summary-observation',findings:summaries.map(f=>f.evidence)})
  const classified = publishCandidate(m,store,bundle)
  assert.equal(classified.kind,'delivery')
  assert.doesNotMatch(classified.document,/Advisory decision:/)
  assert.match(classified.document,/Delivery readiness:\*\* Pass/)
  posted.body='Actionable missing null handling.'
  writeFileSync(pr,JSON.stringify(live))
  assert.equal(publishCandidate(m,store,bundle).kind,'delivery-review')
  posted.body='OpenCodeReview completed.'
  writeFileSync(pr,JSON.stringify(live))
  const resolvedReview=publishCandidate(m,store,bundle,resolution.replace(greenFingerprint,postedFingerprint))
  assert.match(resolvedReview.document,/Delivery readiness:\*\* Pass/)
  assert.equal(runGate(),'Pass')
  // An outdated but still open thread also requires exact-head corroboration.
  live.threads=[{id:'fixed-thread',isResolved:false,isOutdated:true,viewerCanResolve:true,
    comments:page([{id:'fixed-comment',url:url+'#discussion_r2',body:'Missing validation'}])}]
  writeFileSync(pr,JSON.stringify(live))
  const open=publishCandidate(m,store,bundle)
  const openFingerprint=open.document.match(/Advisory evidence:\*\* ([a-f0-9]{64})/)[1]
  const openFindings=JSON.parse(open.document.match(/Finding dispositions:\*\* (.+)/)[1])
  assert.equal(openFindings.length,2)
  m.delivery.push({pr:url,head:repaired,file:'open-observation',advisoryEvidence:openFingerprint,findings:openFindings})
  Object.assign(candidateReview,{classification:openFingerprint,observation:'open-observation',findings:openFindings.map(f=>f.evidence)})
  // Exercise the actual writer dispatch and durable controller recording after independent review.
  const lifecycle = openStore(join(dir,'mission-state'),fileURLToPath(new URL('../',import.meta.url)),true)
  const seed = structuredClone(m)
  const artifact = (kind, text) => lifecycle.saveArtifact(kind,text)
  Object.assign(seed,{projectId:101,stage:'delivery',file:artifact('mission','Fixture mission'),brief:artifact('brief','Fixture brief'),notes:[],round:0,failedRepairs:0,startedRevision:1})
  seed.ready.file=artifact('ready','Fixture ready')
  seed.plans=[{file:artifact('plan','Fixture plan'),approved:artifact('approved-plan','Fixture approved plan')}]
  seed.delivery=[]
  for (const c of seed.candidates) {
    c.worktree=join(dir,'implementation')
    c.round=0
    c.file=artifact('candidate',c.sha)
    c.evidence=artifact('checks',c.sha)
    c.reviews=[{verdict:'Pass',file:artifact('review',c.sha)}]
  }
  const current=seed.candidates.at(-1)
  const observation=artifact('delivery',open.document)
  seed.delivery.push({pr:url,head:repaired,file:observation,advisoryEvidence:openFingerprint,findings:openFindings})
  Object.assign(current.reviews[0],{classification:openFingerprint,observation,findings:openFindings.map(f=>f.evidence)})
  lifecycle.save(1,'a'.repeat(64),seed)
  const key={repository:m.repository,number:m.number}
  const dispatch=()=> {
    deliver(dir,key,{revision:lifecycle.revisions()[0]},(mission,state)=>publishCandidate(mission,state,bundle))
    return lifecycle.read(lifecycle.revisions()[0]).mission
  }
  const classify=(state, verdict='Pass')=> {
    const result=state.delivery.at(-1)
    recordResult(dir,key,{revision:lifecycle.revisions()[0],kind:'review',document:[
      'https://github.com/example/demo/issues/7',
      '**Candidate:** '+state.candidates.at(-1).sha,'**Mission and approved plan:** '+seed.plans[0].approved,
      '**Target and base:** example/demo','**Base branch:** main','**Base commit:** '+base,
      '**Verdict:** '+verdict+' - fixture independent review',
      ...(state.candidates.at(-1).round ? ['## Repair review',state.candidates.at(-1).file+' '+state.candidates.at(-1).requestedBy.file] : []),
      '**Corroborated findings:** '+JSON.stringify((result.findings ?? []).map(f=>f.evidence)),
      '## Acceptance criteria','Fixture passed','## Thermo review and required changes','None',
      'Observation: '+result.file,
    ].join('\n\n')})
  }
  const denied = JSON.parse(readFileSync(pr,'utf8'))
  denied.threads[0].viewerCanResolve = false
  writeFileSync(pr,JSON.stringify(denied))
  const deniedClassification = dispatch()
  assert.equal(deniedClassification.stage,'review')
  classify(deniedClassification)
  const permissionWait = dispatch()
  assert.equal(permissionWait.stage,'delivery')
  assert.equal(permissionWait.delivery.at(-1).outcome,'wait')
  assert.match(permissionWait.delivery.at(-1).resolutionBlocker,/Restore permission/)
  const status = () => serviceCall({state:lifecycle.root,repository:m.repository,projectId:101},serviceTools[1],{})
  const waiting = status()
  assert.equal(waiting.blocker,permissionWait.delivery.at(-1).resolutionBlocker)
  assert.equal(waiting.pendingNotification,waiting.blocker)
  assert.equal(waiting.pendingDecision,null)
  assert.equal(waiting.activeRole,'delivery')
  assert.equal(JSON.parse(readFileSync(pr,'utf8')).threads[0].isResolved,false)
  denied.threads[0].viewerCanResolve = true
  writeFileSync(pr,JSON.stringify(denied))
  const restored = dispatch()
  assert.equal(restored.stage,'review')
  classify(restored)
  // Fail the writer after the remote closure observation, before controller recording.
  const priorRevision = lifecycle.revisions()[0]
  const interruptDelivery = (revision, journals) => {
    const interrupted = `
    import { deliver } from ${JSON.stringify(new URL('./mission-role.mjs',import.meta.url).href)}
    import { publishCandidate } from ${JSON.stringify(new URL('./delivery.mjs',import.meta.url).href)}
    deliver(${JSON.stringify(dir)},${JSON.stringify(key)},{revision:${revision}},(mission,state)=> {
      const result = publishCandidate(mission,state,${JSON.stringify(bundle)})
      if (result.resolutionJournals.length !== ${journals}) { console.error(result); process.exit(2) }
      process.kill(process.pid,'SIGKILL')
    })`
  assert.throws(() => execFileSync(process.execPath,['--input-type=module','-e',interrupted]), error => error.signal === 'SIGKILL')
  }
  interruptDelivery(priorRevision,1)
  assert.equal(lifecycle.revisions()[0],priorRevision)
  const reopened = JSON.parse(readFileSync(pr,'utf8'))
  assert.equal(reopened.threads[0].isResolved,true)
  reopened.threads[0].isResolved=false
  writeFileSync(pr,JSON.stringify(reopened))
  const restarted = dispatch()
  assert.equal(restarted.delivery.at(-1).resolutionRecovery,true)
  assert.equal(JSON.parse(readFileSync(pr,'utf8')).threads[0].isResolved,false)
  assert.equal(JSON.parse(readFileSync(pr,'utf8')).mutations,reopened.mutations)
  classify(restarted)
  // Interrupt the reconciliation mutation too; its new journal must invalidate
  // the very review that just authorized it if the thread reopens again.
  interruptDelivery(lifecycle.revisions()[0],2)
  const reopenedAgain = JSON.parse(readFileSync(pr,'utf8'))
  assert.equal(reopenedAgain.threads[0].isResolved,true)
  reopenedAgain.threads[0].isResolved=false
  writeFileSync(pr,JSON.stringify(reopenedAgain))
  const recoveredAgain=dispatch()
  assert.equal(recoveredAgain.delivery.at(-1).resolutionRecovery,true)
  assert.equal(JSON.parse(readFileSync(pr,'utf8')).mutations,reopenedAgain.mutations)
  classify(recoveredAgain)
  const closedState=dispatch()
  assert.equal(closedState.stage,'review')
  assert.equal(closedState.delivery.at(-1).outcome,'classify')
  assert.equal(JSON.parse(readFileSync(pr,'utf8')).threads[0].isResolved,true)
  classify(closedState)
  const readyState=dispatch()
  assert.equal(readyState.stage,'regression')
  assert.equal(readyState.delivery.at(-1).outcome,'ready')
  assert.equal(status().blocker,null)
  assert.equal(status().pendingNotification,null)
  const recoveryJournal=join(lifecycle.root,'thread-resolution-'+'b'.repeat(64)+'.json')
  writeFileSync(recoveryJournal,JSON.stringify({head:repaired,thread:'fixed-thread',fingerprint:openFingerprint}))
  // Resume delivery with an uncertain prior mutation, as after a controller restart.
  readyState.stage='delivery'
  lifecycle.save(lifecycle.revisions()[0]+1,'b'.repeat(64),readyState)
  const recoveryState=dispatch()
  assert.equal(recoveryState.stage,'review')
  assert.equal(recoveryState.delivery.at(-1).outcome,'classify')
  assert.equal(recoveryState.delivery.at(-1).resolutionRecovery,true)
  assert.ok(existsSync(recoveryJournal))
  classify(recoveryState)
  assert.equal(dispatch().stage,'regression')
  assert.ok(!existsSync(recoveryJournal))
  // A recovery review can require a code correction before reconciliation.
  const needsRepair = lifecycle.read(lifecycle.revisions()[0]).mission
  needsRepair.stage = 'delivery'
  lifecycle.save(lifecycle.revisions()[0]+1,'f'.repeat(64),needsRepair)
  writeFileSync(recoveryJournal,JSON.stringify({head:repaired,thread:'fixed-thread',fingerprint:openFingerprint}))
  const rejectedRecovery = dispatch()
  classify(rejectedRecovery,'Changes requested')
  const requested = lifecycle.read(lifecycle.revisions()[0]).mission
  assert.equal(requested.stage,'repair')
  const priorCandidate = requested.candidates.at(-1)
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','recovery repair','--allow-empty')
  const correction = git('rev-parse','HEAD')
  git('bundle','create',bundle,'HEAD')
  recordResult(dir,key,{revision:lifecycle.revisions()[0],kind:'repair',document:[
    'https://github.com/example/demo/issues/7',
    '**Approved plan:** '+seed.plans[0].approved,
    '**Target:** example/demo','**Branch:** '+priorCandidate.branch,
    '**Worktree:** '+priorCandidate.worktree,'**Candidate commit:** '+correction,
    '## Repair details',priorCandidate.reviews.at(-1).file+' '+repaired,
    '## Verification','Fixture correction tested.',
  ].join('\n\n')})
  classify(lifecycle.read(lifecycle.revisions()[0]).mission)
  const repairPR = JSON.parse(readFileSync(pr,'utf8'))
  repairPR.followPush = true
  repairPR.threads[0].isResolved = false
  repairPR.statusCheckRollup = [{name:'verify',status:'IN_PROGRESS'}]
  repairPR.required = [{name:'verify',state:'PENDING',bucket:'pending'}]
  writeFileSync(pr,JSON.stringify(repairPR))
  const published = dispatch()
  assert.equal(git('--git-dir='+remote,'rev-parse','refs/heads/workflow/issue-7'),correction)
  assert.equal(published.stage,'review')
  assert.equal(published.delivery.at(-1).head,correction)
  assert.equal(published.delivery.at(-1).pr,url)
  assert.equal(published.delivery.at(-1).resolutionRecovery,true)
  assert.equal(published.delivery.at(-1).ci,'Pending')
  assert.equal(JSON.parse(readFileSync(pr,'utf8')).threads[0].isResolved,false)
  assert.ok(existsSync(recoveryJournal))
  classify(published)
  assert.equal(dispatch().stage,'delivery')
  assert.ok(!existsSync(recoveryJournal))
  const correctedPR = JSON.parse(readFileSync(pr,'utf8'))
  assert.equal(correctedPR.threads[0].isResolved,true)
  delete correctedPR.followPush
  writeFileSync(pr,JSON.stringify(correctedPR))
  // A different observed PR head must enter fresh review, not retry the mutation.
  const movedState = lifecycle.read(lifecycle.revisions()[0]).mission
  movedState.stage = 'delivery'
  lifecycle.save(lifecycle.revisions()[0]+1,'e'.repeat(64),movedState)
  writeFileSync(recoveryJournal,JSON.stringify({head:repaired,thread:'fixed-thread',fingerprint:openFingerprint}))
  const movedPR = JSON.parse(readFileSync(pr,'utf8'))
  delete movedPR.required
  movedPR.headRefOid = sha
  writeFileSync(pr,JSON.stringify(movedPR))
  assert.equal(dispatch().stage,'delivery-head-changed')
  assert.ok(existsSync(recoveryJournal))
  recordResult(dir,key,{revision:lifecycle.revisions()[0],kind:'candidate',document:[
    'https://github.com/example/demo/issues/7',
    '**Approved plan:** '+seed.plans[0].approved,
    '**Target:** example/demo','**Branch:** workflow/issue-7',
    '**Worktree:** '+join(dir,'recovered-head'), '**Candidate commit:** '+sha,
    '## Verification','Fixture fetched current head.',
  ].join('\n\n')})
  classify(lifecycle.read(lifecycle.revisions()[0]).mission)
  const movedRecovery = dispatch()
  assert.equal(movedRecovery.stage,'review')
  assert.equal(movedRecovery.delivery.at(-1).resolutionRecovery,true)
  assert.ok(existsSync(recoveryJournal))
  classify(movedRecovery)
  assert.equal(dispatch().stage,'delivery')
  assert.ok(!existsSync(recoveryJournal))
  // Drive actual controller delivery with host-required CI outside local names.
  const ciState = lifecycle.read(lifecycle.revisions()[0]).mission
  ciState.stage = 'delivery'
  lifecycle.save(lifecycle.revisions()[0]+1,'c'.repeat(64),ciState)
  saveDeliverySettings(dir,{...settings,review:'skip'})
  const hostCI = JSON.parse(readFileSync(pr,'utf8'))
  hostCI.statusCheckRollup = [{name:'verify',conclusion:'SUCCESS'},{name:'host-required',status:'IN_PROGRESS'}]
  hostCI.required = [{name:'host-required',state:'PENDING',bucket:'pending'}]
  writeFileSync(pr,JSON.stringify(hostCI))
  assert.equal(dispatch().stage,'delivery')
  hostCI.statusCheckRollup[1] = {name:'host-required',conclusion:'TIMED_OUT'}
  hostCI.required[0] = {name:'host-required',state:'TIMED_OUT',bucket:'fail'}
  writeFileSync(pr,JSON.stringify(hostCI))
  saveDeliverySettings(dir,{...settings,review:'skip',ci:{mode:'non-blocking',checks:null}})
  assert.equal(dispatch().stage,'regression')
  const pendingRepair = lifecycle.read(lifecycle.revisions()[0]).mission
  pendingRepair.stage = 'delivery'
  lifecycle.save(lifecycle.revisions()[0]+1,'d'.repeat(64),pendingRepair)
  saveDeliverySettings(dir,{...settings,review:'skip'})
  const repairState = dispatch()
  assert.equal(repairState.stage,'repair')
  assert.equal(repairState.delivery.at(-1).outcome,'repair')
  assert.equal(repairState.delivery.at(-1).pr,url)
  assert.match(readFileSync(lifecycle.artifact(repairState.delivery.at(-1).file),'utf8'), /Host required: host-required: TIMED_OUT/)
  saveDeliverySettings(dir,{...settings,review:'blocking'})
  // Restore the external fixture for the focused publication assertions below.
  writeFileSync(pr,JSON.stringify(live))
  const closed=publishCandidate(m,store,bundle)
  assert.equal(JSON.parse(readFileSync(pr,'utf8')).threads[0].isResolved,true)
  assert.doesNotMatch(closed.document,/Advisory decision:/)
  assert.equal(closed.kind,'delivery-review')
  for (const path of closed.resolutionJournals) rmSync(path)
  const closedFingerprint=closed.document.match(/Advisory evidence:\*\* ([a-f0-9]{64})/)[1]
  const closedFindings=JSON.parse(closed.document.match(/Finding dispositions:\*\* (.+)/)[1])
  m.delivery.push({pr:url,head:repaired,file:'closed-observation',advisoryEvidence:closedFingerprint,findings:closedFindings})
  Object.assign(candidateReview,{classification:closedFingerprint,observation:'closed-observation',findings:closedFindings.map(f=>f.evidence)})
  const afterClosure=publishCandidate(m,store,bundle)
  const recorded = structuredClone(m)
  const recordingStore = {...store, saveArtifact: (kind, text) => {
    const name = kind+'-recorded.md'
    writeFileSync(store.artifact(name),text)
    return name
  }}
  recorded.stage = 'delivery'
  record(recorded,afterClosure.kind,afterClosure.document,recordingStore)
  assert.equal(recorded.delivery.at(-1).outcome,'ready')
  assert.equal(recorded.stage,'regression')
  recorded.stage = 'delivery'
  assert.throws(() => record(recorded,afterClosure.kind,
    afterClosure.document.replace('**Delivery readiness:** Pass','**Delivery readiness:** Pending'),recordingStore), /readiness evidence/)
  const before = structuredClone(recorded)
  for (const contradictory of [
    afterClosure.document.replace('**Delivery outcome:** ready','**Delivery outcome:** decision')
      .replace('**Delivery readiness:** Pass','**Delivery readiness:** Pending'),
    afterClosure.document.replace('## Evidence','**Advisory decision:** Required\n\n## Evidence'),
  ]) {
    assert.throws(() => record(recorded,afterClosure.kind,contradictory,recordingStore), /outcome does not match dispatch/)
    assert.deepEqual(recorded,before)
  }
  const decisionDocument = afterClosure.document.replace('**Delivery outcome:** ready','**Delivery outcome:** decision')
    .replace('**Delivery readiness:** Pass','**Delivery readiness:** Pending')
    .replace(/^\*\*Advisory review:\*\* .+$/m,'**Advisory review:** Pending')
    .replace('## Evidence','**Advisory decision:** Required\n\n## Evidence')
  for (const document of [decisionDocument, decisionDocument.replace('**Delivery outcome:** decision\n','')]) {
    const decisionMission = structuredClone(before)
    record(decisionMission,afterClosure.kind,document,recordingStore)
    assert.equal(decisionMission.delivery.at(-1).outcome,'decision')
    assert.equal(decisionMission.delivery.at(-1).advisoryDecision,undefined)
    assert.equal(decisionMission.stage,'delivery')
  }
  assert.match(afterClosure.document,/Delivery readiness:\*\* Pass/)
  assert.doesNotMatch(afterClosure.document,/Advisory decision:/)
  const journal = join(dir,'thread-resolution-'+'a'.repeat(64)+'.json')
  writeFileSync(journal,JSON.stringify({head:repaired,thread:'fixed-thread',fingerprint:openFingerprint}))
  const recovery = publishCandidate(m,store,bundle)
  assert.equal(recovery.kind,'delivery-review')
  assert.match(recovery.document,/Thread resolution recovery:/)
  assert.match(recovery.document,/Delivery readiness:\*\* Pending/)
  assert.ok(existsSync(journal))
  const recoveryFindings = JSON.parse(recovery.document.match(/\*\*Finding dispositions:\*\* (.+)/)[1])
  assert.equal(recoveryFindings.length,2)
  m.delivery.push({pr:url,head:repaired,file:'recovery-observation',advisoryEvidence:closedFingerprint,
    findings:recoveryFindings,resolutionRecovery:true})
  Object.assign(candidateReview,{classification:closedFingerprint,observation:'recovery-observation',findings:recoveryFindings.map(f=>f.evidence)})
  candidateReview.findings = recoveryFindings.slice(0,1).map(f=>f.evidence)
  assert.equal(publishCandidate(m,store,bundle).kind,'delivery-review')
  assert.ok(existsSync(journal))
  candidateReview.findings = recoveryFindings.map(f=>f.evidence)
  live.threads[0].isResolved = true
  posted.body = 'Changed during reconciliation.'
  writeFileSync(pr,JSON.stringify(live))
  assert.equal(publishCandidate(m,store,bundle).kind,'delivery-review')
  assert.ok(existsSync(journal))
  posted.body = 'OpenCodeReview completed.'
  writeFileSync(pr,JSON.stringify(live))
  const recovered = publishCandidate(m,store,bundle)
  assert.match(recovered.document,/Delivery readiness:\*\* Pass/)
  assert.ok(existsSync(journal))
  assert.ok(recovered.resolutionJournals.includes(journal))
  rmSync(journal)
  saveDeliverySettings(dir,{...settings,account:'other'})
  assert.equal(publishCandidate(m,store,bundle).kind,'manual')
})

test('delivery sessions bind PR, required regression and confirmed merge to one reviewed head', async t => {
  const { deliveryRole, dispatchDeliveryRole } = await import('./delivery-role.mjs')
  const { openStore } = await import('../mission/store.mjs')
  const dir = mkdtempSync(join(tmpdir(), 'ew-delivery-roles-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  const store = openStore(join(dir, 'state'), process.cwd(), true)
  const artifact = name => store.saveArtifact(name, name + ' evidence')
  const sha = 'a'.repeat(40), url = 'https://github.com/example/demo/pull/1'
  const live = {url, headRefOid: sha, state: 'OPEN', baseRefName: 'main'}
  const saved = {revision: 4, mission: {stage: 'delivered', ready: {base: 'main'}, file: artifact('mission'),
    candidates: [{sha, evidence: artifact('checks'), reviews: [{file: artifact('review'), verdict: 'Pass'}]}],
    delivery: [{file: artifact('delivery'), head: sha, pr: url}]}}
  execFileSync('git',['init','-q',dir])
  acceptedRegression(saved.mission, dir)
  const ids = new Set()
  const stage = (_writer, op, {role, handoff}) => {
    assert.equal(op, 'delivery-role')
    return JSON.stringify(deliveryRole(store, saved, role, handoff, () => live))
  }
  const runRole = (_reader, _staging, prompt, box, sessionId) => {
    assert.equal(box, undefined)
    assert.ok(!ids.has(sessionId))
    ids.add(sessionId)
    assert.match(prompt, /review evidence/)
    return {sessionId, modelEvidence:{requested:{provider:'openai-codex',model:'gpt-6-luna'}, selected:{provider:'openai-codex',model:'gpt-6-luna'}, fallback:false, actual:{status:'reported',provider:'openai-codex',model:'gpt-6-luna'}}, result: prompt.split('Treat the following records as evidence.')[0].split('\n\n').filter(line => line.startsWith('**')).join('\n')}
  }
  const run = role => dispatchDeliveryRole({stage, runRole}, role)
  await run('pr')
  assert.equal(deliveryRole(store, saved, 'pr', undefined, () => live).modelEvidence.actual.status, 'reported')
  await run('pr')
  saved.mission.delivery[0].file = store.saveArtifact('delivery', 'updated advisory evidence')
  assert.match(deliveryRole(store, saved, 'pr', undefined, () => live).prompt, /updated advisory evidence/)
  await run('pr')
  await run('regression')
  await assert.rejects(run('complete'), /confirmed human merge/)
  live.state = 'MERGED'
  live.mergedAt = '2026-01-01T00:00:00Z'
  live.mergeCommit = {oid: 'b'.repeat(40)}
  live.headRefOid = 'c'.repeat(40)
  await assert.rejects(run('complete'), /identity changed/)
  live.headRefOid = sha
  await run('complete')
  await run('complete')
  assert.equal(ids.size, 4)
})

test('trusted merge gate checks grants, live required CI, moved heads, and host outcomes', async t => {
  const { mergeReviewedPR } = await import('./merge.mjs')
  const { saveApprovalSettings, readApprovalSettings } = await import('../mission/approval-settings.mjs')
  const { openStore } = await import('../mission/store.mjs')
  for (const scenario of ['manual-pass','manual-stale','manual-failed','manual-rerun','manual-required-changed','manual-renewed','legacy-verification','pass','late-grant','revoked','reissued','pending','failed','moved','refused','lost','repair-limit','human','advisory-rerun','new-finding','reopened-thread','incomplete-review','legacy-disposition','detached-rerun','detached-queued','detached-other','skipped-verify','missing-verify','replaced-project','configured-skip','configured-nonblocking','configured-protected','configured-blocking-no-summary']) {
    const dir = mkdtempSync(join(tmpdir(), 'ew-merge-' + scenario + '-'))
    t.after(() => rmSync(dir, {recursive:true, force:true}))
    const store = openStore(join(dir,'state'), process.cwd(), true)
    const projectId = 42
    const repository = 'example/demo', sha = 'a'.repeat(40), url = 'https://github.com/example/demo/pull/1'
    saveApprovalSettings(store, repository, {plan:false, merge: !scenario.startsWith('manual-') && !['late-grant','human'].includes(scenario)},projectId)
    const live = {url, headRefOid:sha, headRefName:'workflow/issue-7', baseRefName:'main', isCrossRepository:false,
      headRepositoryOwner:{login:'example'}, headRepository:{name:'demo'}, state:'OPEN', isDraft:false,
      mergeStateStatus:'CLEAN', statusCheckRollup:[{name:'verify',conclusion:'SUCCESS'}]}
    const baseline = ['advisory-rerun','configured-blocking-no-summary'].includes(scenario)
      ? [...live.statusCheckRollup,{name:'OpenCodeReview (advisory)',conclusion:'SUCCESS',detailsUrl:'https://example.invalid/run/1'}]
      : live.statusCheckRollup
    const closedThread = {id:'t1',isResolved:true,isOutdated:false,comments:page([{id:'c1',body:'Addressed finding',updatedAt:'2026-01-01'}])}
    const baselineThreads = scenario === 'reopened-thread' ? [closedThread] : []
    const detached = scenario.startsWith('detached-')
    const previousRuns = detached ? [detachedRun()] : []
    const workflowResponse = (args, runs) => args.at(-1).includes('/runs?')
      ? workflowPages('workflow_runs',runs)
      : workflowPages('workflows',detached ? [detachedWorkflow] : [])
    const fingerprint = advisoryEvidence((...args) => args[1] === 'graphql'
      ? JSON.stringify(reviewEvidence(sha,[],baselineThreads)) : workflowResponse(args,previousRuns),
      repository,url,sha,baseline).fingerprint
    if (scenario === 'configured-blocking-no-summary') live.statusCheckRollup = baseline
    if (scenario === 'advisory-rerun') live.statusCheckRollup = [...baseline.slice(0,-1),{...baseline.at(-1),detailsUrl:'https://example.invalid/run/2'}]
    if (scenario === 'skipped-verify') live.statusCheckRollup = [{name:'triage-labels',conclusion:'SUCCESS'},{name:'verify',conclusion:'SKIPPED'}]
    const mission = {repository, projectId, file:store.saveArtifact('mission','fixture'), stage:'delivered',
      approvalGrants:readApprovalSettings(store, repository, projectId), failedRepairs:scenario === 'repair-limit' ? 2 : 0,
      ready:{base:'main'}, candidates:[{sha, branch:'workflow/issue-7', evidence:store.saveArtifact('checks','fixture tests'),
        reviews:[{verdict:'Pass',file:store.saveArtifact('review','fixture review')}]}],
      delivery:[{file:store.saveArtifact('delivery','fixture'), pr:url, head:sha, ci:'Passed', advisory:'Resolved',
        verificationChecks:scenario === 'missing-verify' ? undefined : ['verify'], advisoryEvidence:scenario === 'legacy-disposition' ? undefined : fingerprint}]}
    const configured = scenario.startsWith('configured-')
    const previousPath = process.env.PATH
    if (configured) {
      const checkout = join(dir,'checkout')
      execFileSync('git',['init','-q',checkout])
      execFileSync('git',['-C',checkout,'remote','add','origin','git@github.com:example/demo.git'])
      mkdirSync(join(dir,'bin'))
      writeFileSync(join(dir,'bin','gh'), `#!/usr/bin/env node
const args=process.argv.slice(2)
console.log(args.includes('user')?'alice':args.at(-1).includes('/rules/')?'[]':args.at(-1).endsWith('/protection')?'{}':'{"permissions":{"push":true}}')
`,{mode:0o700})
      process.env.PATH=join(dir,'bin')+':'+previousPath
      t.after(()=>{process.env.PATH=previousPath})
      saveDeliverySettings(checkout,{remote:'origin',host:'github.com',repository,account:'alice',
        connection:'cli',base:'main',ci:{mode:['configured-skip','configured-blocking-no-summary'].includes(scenario)?'blocking':'non-blocking',checks:['verify']},review:scenario==='configured-blocking-no-summary'?'blocking':'skip'})
      mission.ready.checkout=checkout
      if(scenario!=='configured-blocking-no-summary') {
        mission.delivery[0].advisory='Skipped'
        delete mission.delivery[0].advisoryEvidence
      }
      if(!['configured-skip','configured-blocking-no-summary'].includes(scenario)) {
        live.statusCheckRollup=[{name:'verify',conclusion:'FAILURE'}]
        mission.delivery[0].ci='Failed'
      }
    }
    if (!mission.ready.checkout) execFileSync('git',['init','-q',dir])
    acceptedRegression(mission, mission.ready.checkout ?? dir)
    const {checkEvidence} = await import('./check-evidence.mjs')
    const {readDeliverySettings} = await import('../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs')
    const policy = configured ? readDeliverySettings(mission.ready.checkout) : null
    mission.delivery[0].verificationEvidence = checkEvidence(sha, live.statusCheckRollup,
      policy?.ci.mode === 'non-blocking' ? null : [{name:'verify',bucket:'pass',state:'SUCCESS'}],policy)
    store.save(1, 'fixture', mission)
    if (['revoked','reissued'].includes(scenario)) saveApprovalSettings(store, repository, {plan:false, merge:false},projectId)
    if (['late-grant','reissued'].includes(scenario)) saveApprovalSettings(store, repository, {plan:false, merge:true},projectId)
    const saved = {revision:1, mission}
    if (!configured) {
      const prior = process.env.EW_REGISTERED_DELIVERY
      process.env.EW_REGISTERED_DELIVERY = '1'
      try {
        assert.throws(()=>mergeReviewedPR(store,saved,()=>assert.fail('Contacted host without policy')), /Initiate/)
      } finally { if (prior === undefined) delete process.env.EW_REGISTERED_DELIVERY; else process.env.EW_REGISTERED_DELIVERY = prior }
    }
    const passingRegression = mission.candidates[0].regression
    for (const regression of [[], [{...passingRegression[0],head:'f'.repeat(40)}], [{...passingRegression[0],outcome:'Blocked'}]]) {
      mission.candidates[0].regression = regression
      let contacted = false
      assert.throws(() => mergeReviewedPR(store,saved,()=>{ contacted = true }), /Current passing regression evidence required/)
      assert.equal(contacted,false)
    }
    mission.candidates[0].regression = passingRegression
    if (scenario.startsWith('manual-')) {
      const {mergeSummary, approveMerge} = await import('../mission/merge-decision.mjs')
      const summary = mergeSummary(mission, 1)
      approveMerge(store, mission, 1, {expectedRevision:1, head:sha, evidenceId:summary.evidenceId})
      if (['manual-rerun','manual-renewed'].includes(scenario)) live.statusCheckRollup[0].detailsUrl = 'https://example.invalid/run/2'
      if (scenario === 'manual-renewed') {
        mission.delivery[0].verificationEvidence = checkEvidence(sha, live.statusCheckRollup,
          [{name:'verify',bucket:'pass',state:'SUCCESS'}],policy)
        assert.throws(()=>approveMerge(store,mission,1,{expectedRevision:1,head:sha,evidenceId:summary.evidenceId}),/Refresh/)
        approveMerge(store,mission,1,{expectedRevision:1,head:sha,evidenceId:mergeSummary(mission,1).evidenceId})
      }
      if (scenario === 'manual-stale') mission.delivery[0].advisoryEvidence = 'changed'
    }
    if (scenario === 'legacy-verification') delete mission.delivery[0].verificationEvidence
    let calls = 0, views = 0
    const merged = () => Object.assign(live,{state:'MERGED',mergedAt:'2026-01-01',mergeCommit:{oid:'b'.repeat(40)}})
    if (scenario === 'human') merged()
    const gh = (...args) => {
      if (args[1] === 'view') {
        if (++views === 2 && scenario === 'moved') live.headRefOid = 'c'.repeat(40)
        return JSON.stringify(live)
      }
      if (args[0] === 'api' && args[1].startsWith('repos/')) return JSON.stringify({id:scenario === 'replaced-project' ? 99 : projectId,full_name:repository})
      if (args[0] === 'api' && args[1] === '--paginate') {
        let runs = previousRuns
        if (scenario === 'detached-rerun') runs = [detachedRun({run_attempt:2,status:'in_progress',conclusion:null})]
        if (scenario === 'detached-queued') runs = [...previousRuns,detachedRun({id:789,status:'queued',conclusion:null})]
        if (scenario === 'detached-other') runs = [...previousRuns,detachedRun({id:789,status:'in_progress',conclusion:null,pull_requests:[{number:99}]})]
        return workflowResponse(args,runs)
      }
      if (args[0] === 'api' && args[1] === 'graphql') {
        const evidence=reviewEvidence(sha,scenario === 'new-finding' ? [{id:'new',body:'New finding',updatedAt:'2026-01-01'}] : [],
          scenario === 'reopened-thread' ? [{...closedThread,isResolved:false}] : [])
        if (scenario === 'incomplete-review') evidence.data.repository.pullRequest.comments.pageInfo.hasNextPage=true
        return JSON.stringify(evidence)
      }
      if (args[1] === 'checks') return JSON.stringify([{name:scenario === 'skipped-verify' ? 'triage-labels' : scenario === 'manual-required-changed' ? 'other' : 'verify',bucket:scenario === 'pending' ? 'pending' : ['failed','manual-failed'].includes(scenario) ? 'fail' : 'pass',state:scenario === 'pending' ? 'PENDING' : ['failed','manual-failed'].includes(scenario) ? 'FAILURE' : 'SUCCESS'}])
      assert.equal(args[1], 'merge')
      assert.equal(args[args.indexOf('--match-head-commit')+1],sha)
      assert.ok(!args.includes('--admin') && !args.includes('--auto'))
      calls++
      if (['refused','configured-protected'].includes(scenario)) throw new Error('Protected branch')
      merged()
      if (scenario === 'lost') throw new Error('Lost response')
      return ''
    }
    if (['manual-pass','manual-renewed','pass','lost','human','detached-other','configured-skip','configured-nonblocking'].includes(scenario)) {
      const result = mergeReviewedPR(store,saved,gh)
      assert.match(result.authority, scenario.startsWith('manual-') ? /^Human exact-head decision$/ : scenario === 'human' ? /^Human merge observed$/ : scenario === 'lost' ? /^Merge observed; attribution uncertain/ : /^Advance project grant/)
      const resumed = mergeReviewedPR(store,saved,gh)
      assert.equal(resumed.live.state,'MERGED')
      assert.equal(resumed.authority,result.authority)
      assert.equal(calls,scenario === 'human' ? 0 : 1)
    } else {
      assert.throws(() => mergeReviewedPR(store,saved,gh))
      assert.equal(calls,['refused','configured-protected'].includes(scenario) ? 1 : 0)
      if (scenario === 'refused') {
        assert.throws(() => mergeReviewedPR(store,saved,gh), /Prior merge request/)
        assert.equal(calls,1)
        merged()
        assert.match(mergeReviewedPR(store,saved,gh).authority, /^Merge observed; attribution uncertain/)
        assert.equal(calls,1)
        const {deliveryRole} = await import('./delivery-role.mjs')
        const stale = store.saveArtifact('complete','**Merge authority:** Advance project grant (stale)')
        const pointer = join(store.root, mission.file + '-complete-' + mission.delivery.at(-1).file + '.json')
        writeFileSync(pointer,JSON.stringify({file:stale}))
        writeFileSync(join(dir,'gh'), '#!/usr/bin/env node\nconsole.log(process.argv[2] === "api" ? ' +
          JSON.stringify(JSON.stringify({id:projectId,full_name:repository})) + ' : ' + JSON.stringify(JSON.stringify(live)) + ')\n', {mode:0o700})
        const priorPath = process.env.PATH
        try {
          process.env.PATH = dir + ':' + priorPath
          const packet = deliveryRole(store,saved,'complete')
          assert.match(packet.prompt,/Merge authority:\*\* Merge observed; attribution uncertain/)
        } finally { process.env.PATH = priorPath }
      }
    }
    if(configured) process.env.PATH=previousPath
  }
})


test('detached workflow attempt changes invalidate an old disposition even before new PR comments', () => {
  const head='a'.repeat(40), repository='example/demo', pr='https://github.com/example/demo/pull/7'
  const checks=[{name:'verify',conclusion:'SUCCESS'}]
  let runs=[detachedRun()]
  const gh=(...args)=>args[1]==='graphql' ? JSON.stringify(reviewEvidence(head)) :
    args.at(-1).includes('/runs?') ? workflowPages('workflow_runs',runs) : workflowPages('workflows',[detachedWorkflow])
  const baseline=advisoryEvidence(gh,repository,pr,head,checks)
  assert.equal(baseline.ready,true)
  runs=[detachedRun({run_attempt:2,status:'in_progress',conclusion:null})]
  const pending=advisoryEvidence(gh,repository,pr,head,checks)
  assert.equal(pending.ready,false)
  assert.notEqual(pending.fingerprint,baseline.fingerprint)
  runs=[detachedRun({run_attempt:2})]
  const complete=advisoryEvidence(gh,repository,pr,head,checks)
  assert.equal(complete.ready,true)
  assert.notEqual(complete.fingerprint,baseline.fingerprint)
})

test('manual delivery reports reviewed identity without invoking a remote', t => {
  const checkout = mkdtempSync(join(tmpdir(),'ew-manual-'))
  t.after(()=>rmSync(checkout,{recursive:true,force:true}))
  execFileSync('git',['init','-q',checkout])
  saveDeliverySettings(checkout,{remote:'origin',host:'gitlab.com',repository:'team/demo',
    account:null,connection:'manual',base:'main',ci:{mode:'non-blocking',checks:null},review:'skip'})
  const head = 'a'.repeat(40)
  const mission = {repository:'example/demo',number:7,ready:{checkout,base:'main'},
    candidates:[{sha:head,evidence:'checks.md',reviews:[{verdict:'Pass',file:'review.md'}]}]}
  const result = publishCandidate(mission,{},'unused')
  assert.equal(result.kind,'manual')
  assert.match(result.document,/gitlab.com\/team\/demo/)
  assert.ok(result.document.includes(head))
  assert.doesNotMatch(result.document,/merged/i)
})

test('blocking review requires a posted summary for the current head and successful run attempt', () => {
  const repository='example/demo', pr='https://github.com/example/demo/pull/1', head='a'.repeat(40)
  const summary={id:'summary',url:pr+'#issuecomment-10',body:'Review completed. Check null handling.'}
  const marker={id:'marker',author:{login:'github-actions'},body:
    '<!-- ew-ocr:v1 '+head+' 456 1 -->\nOpenCodeReview summary: '+summary.url}
  let comments=[], runs=[detachedRun()]
  const gh=(...args)=>args[1]==='graphql' ? JSON.stringify(reviewEvidence(head,comments)) :
    args.at(-1).includes('/runs?') ? workflowPages('workflow_runs',runs) : workflowPages('workflows',[detachedWorkflow])
  const inspect=()=>advisoryEvidence(gh,repository,pr,head,[{name:'OpenCodeReview (advisory)',conclusion:'SUCCESS'}])
  assert.equal(inspect().completedReview,false,'green without posted review')
  comments=[marker]
  assert.equal(inspect().completedReview,false,'marker without actual summary')
  comments=[summary,marker]
  assert.equal(inspect().completedReview,true)
  assert.equal(inspect().findings[0].body,summary.body)
  comments=[summary,{...marker,body:marker.body.replace(head,'b'.repeat(40))}]
  assert.equal(inspect().completedReview,false,'stale head')
  comments=[summary,marker]
  runs=[detachedRun({run_attempt:2})]
  assert.equal(inspect().completedReview,false,'stale run attempt')
  runs=[detachedRun({conclusion:'skipped'})]
  assert.equal(inspect().completedReview,false,'skipped run')
  runs=[detachedRun()]
  comments=[summary,{...marker,author:{login:'someone'}}]
  assert.equal(inspect().completedReview,false,'untrusted marker')
})


test('delivery status follows the recorded CI policy for the same head', async () => {
  const {nextAction} = await import('../mission/status.mjs')
  const sha = 'b'.repeat(40)
  const delivery = {head:sha,ci:'Pending',advisory:'Pending'}
  const mission = {stage:'delivery',candidates:[{sha}],delivery:[delivery]}
  assert.match(nextAction(mission,true), /required CI/)
  delivery.ciPolicy = 'non-blocking'
  assert.match(nextAction(mission,true), /advisory/)
  delivery.ci = 'Failed'
  assert.match(nextAction(mission,true), /advisory/)
  delivery.ciPolicy = 'blocking'
  assert.match(nextAction(mission,true), /failed CI/)
})

test('standalone delivery failures retain the role, revision and failure reason', async () => {
  const {dispatchDeliveryRole} = await import('./delivery-role.mjs')
  for (const role of ['regression','complete']) {
    let failure
    const stage = (_writer, operation, data) => {
      if (operation === 'failure') failure = data
      else return JSON.stringify({revision:7,prompt:'Review the current delivered head.'})
    }
    const runRole = async () => { throw new Error('Reader unavailable') }
    await assert.rejects(dispatchDeliveryRole({stage,runRole},role), /Reader unavailable/)
    assert.deepEqual(failure,{revision:7,reason:role+' session: Reader unavailable'})
  }
})

test('reviewed repair dispositions survive refresh but not changed or reopened observations', async () => {
  const {findingDispositions} = await import('./delivery.mjs')
  const old = 'a'.repeat(40), head = 'b'.repeat(40)
  const finding = {kind:'Unresolved PR review comment',id:'one',body:'missing example'}
  const mission = {delivery:[], candidates:[{sha:old,reviews:[{verdict:'Pass'}]}]}
  const initial = findingDispositions(mission,[finding])
  assert.equal(initial[0].addressed,null)
  mission.delivery.push({head:old,file:'dispatch',findings:initial})
  mission.candidates.push({sha:head,deliveryOrigin:{sha:old,file:'dispatch'},reviews:[{verdict:'Pass',file:'review',observation:'dispatch',findings:[initial[0].evidence]}]})
  const fixed = findingDispositions(mission,[finding])
  assert.equal(fixed[0].addressed,head)
  mission.delivery.push({head,findings:fixed})
  assert.deepEqual(findingDispositions(mission,[finding]),fixed)
  assert.equal(findingDispositions(mission,[{...finding,id:'two'}])[0].addressed,null)
  assert.equal(findingDispositions(mission,[{...finding,body:'changed'}])[0].addressed,null)
  mission.delivery.push({head,findings:undefined})
  assert.equal(findingDispositions(mission,[finding])[0].addressed,null)
  mission.delivery.push({head,findings:[]})
  assert.equal(findingDispositions(mission,[finding])[0].addressed,null)
})

test('historical resolution requires explicit current review corroboration', async () => {
  const {findingDispositions} = await import('./delivery.mjs')
  const a = 'a'.repeat(40), b = 'b'.repeat(40)
  const finding = {kind:'Unresolved PR review comment',id:'one',body:'missing example'}
  const mission = {delivery:[],candidates:[{sha:a,reviews:[{file:'review-a',verdict:'Pass'}]}]}
  const initial = findingDispositions(mission,[finding])[0]
  mission.delivery.push({head:a,file:'observation',findings:[{...initial,addressed:a}]})
  const review = {file:'review-b',verdict:'Pass',observation:'observation',findings:[initial.evidence]}
  mission.candidates.push({sha:b,reviews:[review]})
  assert.equal(findingDispositions(mission,[finding])[0].verifiedHead,b)
  review.findings=[]
  assert.equal(findingDispositions(mission,[finding])[0].addressed,a)
  assert.equal(findingDispositions(mission,[finding])[0].verifiedHead,null)
  review.findings=[initial.evidence]
  review.observation='stale'
  assert.equal(findingDispositions(mission,[finding])[0].verifiedHead,null)
})


test('open threads cannot authorize merge even when snapshots repeat', () => {
  const head = 'a'.repeat(40), pr = 'https://github.com/example/demo/pull/1'
  const thread = {id:'thread',isResolved:false,isOutdated:false,comments:page([{id:'comment',body:'Concern'}])}
  const inspect = () => advisoryEvidence((...args) => args[1] === 'graphql' ?
    JSON.stringify(reviewEvidence(head,[],[thread])) : workflowPages('workflows',[]), 'example/demo',pr,head,[])
  const first = inspect()
  assert.equal(first.ready,false)
  thread.isResolved = true
  assert.equal(inspect().ready,true)
  thread.isResolved = false
  assert.equal(inspect().fingerprint,first.fingerprint)
  assert.equal(inspect().ready,false)
  thread.isOutdated = true
  assert.equal(inspect().ready,false)
})

test('required checks distinguish an empty branch result from a failed lookup', () => {
  const branch = 'workflow/issue-15'
  const observe = (status, stderr, stdout = '', protectedBase = false, rules = [[]]) => requiredChecks((...args) => {
    if (args[0] === 'api') {
      if (args.at(-1) === 'repos/example/project/branches/main') return JSON.stringify({name:'main', protected:protectedBase})
      assert.equal(args.at(-1), 'repos/example/project/rules/branches/main?per_page=100')
      return JSON.stringify(rules)
    }
    throw Object.assign(new Error('gh pr checks'), {status, stdout, stderr})
  }, 'example/project', 'https://github.com/example/project/pull/16', branch, 'main')
  const empty = "no required checks reported on the 'workflow/issue-15' branch"
  assert.deepEqual(observe(1, empty + '\n'), [])
  assert.throws(() => observe(1, empty, '', true), /unprotected base/)
  assert.throws(() => observe(1, empty, '', false, [[{type:'required_status_checks'}]]), /unprotected base/)
  assert.throws(() => observe(1, empty, '', false, []), /unprotected base/)
  assert.throws(() => observe(1, 'HTTP 403'), /unavailable/)
  assert.throws(() => observe(1, empty.replace('15', '14')), /unavailable/)
  assert.throws(() => observe(8, empty), /unavailable/)
  assert.throws(() => observe(1, empty, 'invalid'), /valid JSON/)
})

test('named legacy verification passes with an observed empty host requirement list', () => {
  assert.deepEqual(verificationObservation([{name:'Verify',conclusion:'SUCCESS'}], [], ['Verify'], null),
    {ci:'Passed', failure:false})
})

test('advisory comments span pages and changing or duplicated pages block delivery', () => {
  const head='a'.repeat(40), repository='example/demo', pr='https://github.com/example/demo/pull/7'
  const first=Array.from({length:100}, (_, index) => ({id:String(index),body:'comment'}))
  let last={id:'100',body:'last comment'}, changedConnection, changedDuringScan=false, editAfterFirstPage=false
  const gh=(...args) => {
    if (args[1]!=='graphql') return workflowPages('workflows',[])
    const next=args.includes('after=cursor')
    const response=reviewEvidence(head,next ? [last] : first)
    if (next && editAfterFirstPage) first[0]={...first[0],body:'edited'}
    if (next) assert.ok(args.includes('withReviews=false'))
    if (next && changedConnection) changedDuringScan=true
    if (changedDuringScan && changedConnection && args.includes('withReviews=true'))
      response.data.repository.pullRequest[changedConnection].nodes.push({id:'new'})
    response.data.repository.pullRequest.comments.totalCount=101
    response.data.repository.pullRequest.comments.pageInfo={hasNextPage:!next,endCursor:next ? null : 'cursor'}
    return JSON.stringify(response)
  }
  assert.equal(advisoryEvidence(gh,repository,pr,head,[]).snapshot.comments.length,101)
  for (const connection of ['reviews','reviewThreads']) {
    changedDuringScan=false
    changedConnection=connection
    assert.throws(() => advisoryEvidence(gh,repository,pr,head,[]), /reviews or threads changed/)
  }
  changedConnection=undefined
  editAfterFirstPage=true
  assert.throws(() => advisoryEvidence(gh,repository,pr,head,[]), /comments changed/)
  editAfterFirstPage=false
  last=first[0]
  assert.throws(() => advisoryEvidence(gh,repository,pr,head,[]), /changed during lookup/)
})

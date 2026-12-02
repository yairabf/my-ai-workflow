import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { publishCandidate } from './delivery.mjs'
import { advisoryEvidence } from './advisory.mjs'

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
if(args[1]==='list') console.log(fs.existsSync(path)?'['+fs.readFileSync(path,'utf8')+']':'[]')
else if(args[1]==='create'){details.body=fs.readFileSync(args[args.indexOf('--body-file')+1],'utf8');fs.writeFileSync(path,JSON.stringify(details),{flag:'wx'});console.log(details.url)}
else if(args[1]==='edit'){const d=JSON.parse(fs.readFileSync(path));d.body=fs.readFileSync(args[args.indexOf('--body-file')+1],'utf8');fs.writeFileSync(path,JSON.stringify(d))}
else if(args[1]==='view'){const d=JSON.parse(fs.readFileSync(path)); console.log(args.includes('--jq')?d.headRefOid:JSON.stringify(d))}
else if(args[0]==='api' && args[1]==='--paginate'){
  const d=JSON.parse(fs.readFileSync(path)); const isRuns=args.at(-1).includes('/runs?')
  const entries=isRuns?(d.workflowRuns||[]):(d.workflows||[])
  console.log(JSON.stringify([{total_count:entries.length,[isRuns?'workflow_runs':'workflows']:entries}]))
}
else if(args[0]==='api' && args[1]==='graphql'){
  const d=JSON.parse(fs.readFileSync(path)); const page=nodes=>({pageInfo:{hasNextPage:false},nodes})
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
  const store = { artifact: (name) => join(dir, name) }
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
  assert.deepEqual(publishCandidate(m, store, bundle), resolved)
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
})

test('delivery sessions bind PR, optional regression and confirmed merge to one reviewed head', async t => {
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
  assert.equal(ids.size, 3)
})

test('trusted merge gate checks grants, live required CI, moved heads, and host outcomes', async t => {
  const { mergeReviewedPR } = await import('./merge.mjs')
  const { saveApprovalSettings, readApprovalSettings } = await import('../mission/approval-settings.mjs')
  const { openStore } = await import('../mission/store.mjs')
  for (const scenario of ['pass','late-grant','revoked','reissued','pending','failed','moved','refused','lost','repair-limit','human','advisory-rerun','new-finding','reopened-thread','incomplete-review','legacy-disposition','detached-rerun','detached-queued','detached-other','skipped-verify','missing-verify','replaced-project']) {
    const dir = mkdtempSync(join(tmpdir(), 'ew-merge-' + scenario + '-'))
    t.after(() => rmSync(dir, {recursive:true, force:true}))
    const store = openStore(join(dir,'state'), process.cwd(), true)
    const projectId = 42
    const repository = 'example/demo', sha = 'a'.repeat(40), url = 'https://github.com/example/demo/pull/1'
    saveApprovalSettings(store, repository, {plan:false, merge: !['late-grant','human'].includes(scenario)},projectId)
    const live = {url, headRefOid:sha, headRefName:'workflow/issue-7', baseRefName:'main', isCrossRepository:false,
      headRepositoryOwner:{login:'example'}, headRepository:{name:'demo'}, state:'OPEN', isDraft:false,
      mergeStateStatus:'CLEAN', statusCheckRollup:[{name:'verify',conclusion:'SUCCESS'}]}
    const baseline = scenario === 'advisory-rerun'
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
    if (scenario === 'advisory-rerun') live.statusCheckRollup = [...baseline.slice(0,-1),{...baseline.at(-1),detailsUrl:'https://example.invalid/run/2'}]
    if (scenario === 'skipped-verify') live.statusCheckRollup = [{name:'triage-labels',conclusion:'SUCCESS'},{name:'verify',conclusion:'SKIPPED'}]
    const mission = {repository, projectId, file:store.saveArtifact('mission','fixture'), stage:'delivered',
      approvalGrants:readApprovalSettings(store, repository, projectId), failedRepairs:scenario === 'repair-limit' ? 2 : 0,
      ready:{base:'main'}, candidates:[{sha, branch:'workflow/issue-7', evidence:store.saveArtifact('checks','fixture tests'),
        reviews:[{verdict:'Pass',file:store.saveArtifact('review','fixture review')}]}],
      delivery:[{file:store.saveArtifact('delivery','fixture'), pr:url, head:sha, ci:'Passed', advisory:'Resolved',
        verificationChecks:scenario === 'missing-verify' ? undefined : ['verify'], advisoryEvidence:scenario === 'legacy-disposition' ? undefined : fingerprint}]}
    store.save(1, 'fixture', mission)
    if (['revoked','reissued'].includes(scenario)) saveApprovalSettings(store, repository, {plan:false, merge:false},projectId)
    if (['late-grant','reissued'].includes(scenario)) saveApprovalSettings(store, repository, {plan:false, merge:true},projectId)
    const saved = {revision:1, mission}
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
      if (args[1] === 'checks') return JSON.stringify([{name:scenario === 'skipped-verify' ? 'triage-labels' : 'verify',bucket:scenario === 'pending' ? 'pending' : scenario === 'failed' ? 'fail' : 'pass',state:scenario === 'pending' ? 'PENDING' : scenario === 'failed' ? 'FAILURE' : 'SUCCESS'}])
      assert.equal(args[1], 'merge')
      assert.equal(args[args.indexOf('--match-head-commit')+1],sha)
      assert.ok(!args.includes('--admin') && !args.includes('--auto'))
      calls++
      if (scenario === 'refused') throw new Error('Protected branch')
      merged()
      if (scenario === 'lost') throw new Error('Lost response')
      return ''
    }
    if (['pass','lost','human','detached-other'].includes(scenario)) {
      const result = mergeReviewedPR(store,saved,gh)
      assert.match(result.authority, scenario === 'human' ? /^Human merge observed$/ : scenario === 'lost' ? /^Merge observed; attribution uncertain/ : /^Advance project grant/)
      const resumed = mergeReviewedPR(store,saved,gh)
      assert.equal(resumed.live.state,'MERGED')
      assert.equal(resumed.authority,result.authority)
      assert.equal(calls,scenario === 'human' ? 0 : 1)
    } else {
      assert.throws(() => mergeReviewedPR(store,saved,gh))
      assert.equal(calls,scenario === 'refused' ? 1 : 0)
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

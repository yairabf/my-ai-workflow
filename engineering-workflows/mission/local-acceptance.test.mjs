import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {execFileSync, spawnSync} from 'node:child_process'
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import test from 'node:test'
import {serviceCall, serviceTools, tick} from './service.mjs'
import {saveDeliverySettings} from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import {publishCandidate} from '../builder/delivery.mjs'
import {repairEvidence} from './transitions.mjs'
import {mergeReviewedPR} from '../builder/merge.mjs'
import {deliveryRole} from '../builder/delivery-role.mjs'
import {saveRecipe} from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'
import {openStore as fixtureStore} from './store.mjs'
import {issue, commits, fixture, implementation, review} from './fixtures/mission-fixture.mjs'

for (const exhaust of [false,true]) test(exhaust ? 'AT-12 stops after two failed repairs across CI and regression' :
  'local issue-to-merge run waits only for the plan and exact-head merge decisions', t => {
  const f = fixture(t)
  // Isolate the disposable repositories from user signing, hooks and inherited worktree settings.
  const emptyConfig = join(f.dir, 'gitconfig')
  const emptyTemplate = join(f.dir, 'git-template')
  writeFileSync(emptyConfig, '')
  mkdirSync(emptyTemplate)
  const gitEnvironment = {
    GIT_CONFIG_GLOBAL:emptyConfig, GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_COUNT:'0', GIT_TEMPLATE_DIR:emptyTemplate,
    GIT_DIR:undefined, GIT_WORK_TREE:undefined, GIT_INDEX_FILE:undefined, GIT_COMMON_DIR:undefined,
    GIT_CONFIG_PARAMETERS:undefined,
  }
  function setEnvironment(values) {
    for (const [key, value] of Object.entries(values)) {
      const previous = process.env[key]
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
      t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous })
    }
  }
  setEnvironment(gitEnvironment)
  const config = {state:f.state, projectId:101, repository:'example/demo'}
  const issues=[]
  const tracker={
    create(title,body){issues.push({number:7,title,body}); return 7},
    find(marker){return issues.filter(issue=>issue.body.includes(marker)).map(issue=>issue.number)},
  }
  const call = (name, args={}) => serviceCall(config, serviceTools.find(tool => tool.name === name), args, tracker)
  const git = (cwd,...args) => execFileSync('git', args, {cwd, encoding:'utf8'}).trim()
  git(f.target,'init','-q','-b','main')
  git(f.target,'config','user.name','Local acceptance')
  git(f.target,'config','user.email','acceptance@example.invalid')
  writeFileSync(join(f.target,'cli.mjs'),'console.log("unknown")\n')
  git(f.target,'add','cli.mjs')
  git(f.target,'commit','-qm','Initial CLI')
  const base = git(f.target,'rev-parse','HEAD')
  const branch = 'workflow/issue-7'
  const bare = join(f.dir,'server.git')
  git(f.dir,'clone','-q','--bare',f.target,bare)
  git(f.target,'worktree','add','-q','-b',branch,f.worktree)
  git(f.target,'remote','add','origin','https://github.com/example/demo.git')

  // Reply locally to the identity and connection probes issued by the real CLI.
  const bin = join(f.dir,'bin')
  mkdirSync(bin)
  const prState=join(f.dir,'pr.json')
  const ciState=join(f.dir,'ci.json')
  const realGit=execFileSync('which',['git'],{encoding:'utf8'}).trim()
  // Git pushes the reviewed bundle into the local PR host's bare repository.
  writeFileSync(join(bin,'git'),`#!/bin/sh
case " $* " in
  *" push "*|*" ls-remote "*) exec "$EW_ACCEPTANCE_GIT" -c "url.$EW_ACCEPTANCE_REMOTE.insteadOf=https://github.com/example/demo.git" "$@" ;;
  *) exec "$EW_ACCEPTANCE_GIT" "$@" ;;
esac
`,{mode:0o700})
  writeFileSync(join(bin,'gh'),'#!/bin/sh\nexec "$EW_ACCEPTANCE_NODE" "$EW_ACCEPTANCE_HOST" "$@"\n',{mode:0o700})
  const environment={PATH:bin+':'+process.env.PATH,GIT_ALLOW_PROTOCOL:'file',EW_ACCEPTANCE_GIT:realGit,EW_ACCEPTANCE_REMOTE:bare,
    EW_ACCEPTANCE_ROOT:f.dir,EW_ACCEPTANCE_NODE:process.execPath,EW_ACCEPTANCE_HOST:fileURLToPath(new URL('./fixtures/local-github.mjs',import.meta.url))}
  setEnvironment(environment)
  saveDeliverySettings(f.target,{remote:'origin',host:'github.com',repository:config.repository,account:'owner',
    connection:'cli',base:'main',ci:{mode:'blocking',checks:['Verify']},review:'blocking'})
  const requirement = {id:'help',command:'node cli.mjs --help',expected:'--version'}
  const recipe = saveRecipe(f.target,{runtime:process.version,dependencies:'none',build:'none',environment:'local checkout',
    readiness:'none',fixtures:'none',cleanup:'remove checkout',ci:'Verify',requirements:[requirement]})

  const request={repository:config.repository,markdown:'Add --version to help, print 1.0.0 for --version, and preserve unknown flags.',requestId:'local-acceptance',conversationId:'chat-1'}
  const submission=call('submit_mission',request)
  assert.equal(call('submit_mission',request).jobId,submission.jobId)
  assert.equal(issues.length,1)
  assert.deepEqual(call('mission_status').conversationIds,['chat-1'])
  f.syncRevision(submission.revision)
  const store = fixtureStore(f.state,process.cwd(),false)
  const saved = () => store.read(f.revision)
  const gate = () => call('mission_status').pendingDecision
  const decisions = []
  const reviewedHeads = []
  const publishedHeads = []
  const runs={}
  let live, candidate, approved

  // Independent review, CI and regression each read an isolated clone of the exact commit.
  function inspect(head, argument) {
    const dir = mkdtempSync(join(f.dir,'inspect-'))
    try {
      git(f.dir,'clone','-q','--no-local',f.worktree,dir)
      git(dir,'checkout','-q','--detach',head)
      const sourceHead = git(dir,'rev-parse','HEAD')
      const run = spawnSync(process.execPath,['cli.mjs',argument],{cwd:dir,encoding:'utf8'})
      assert.equal(run.status,0,run.stderr)
      return {sourceHead,finalHead:git(dir,'rev-parse','HEAD'),exit:run.status,output:run.stdout.trim()}
    } finally {rmSync(dir,{recursive:true,force:true})}
  }
  function commit(source, title) {
    writeFileSync(join(f.worktree,'cli.mjs'),source+'\n')
    git(f.worktree,'add','cli.mjs')
    git(f.worktree,'commit','-qm',title)
    return git(f.worktree,'rev-parse','HEAD')
  }
  function work() {
    const {mission} = saved()
    const current = mission.candidates.at(-1)
    switch(mission.stage) {
      case 'preparation':
        return f.record('ready',f.setup+'\n**Starting commit:** '+base,'investigation')
      case 'investigation':
        assert.equal(inspect(base,'--help').output,'unknown')
        return f.record('brief','# Investigation brief\n\n## Mission\nAdd a version flag.\n## Repository context\nCLI on main.\n## Verified findings\nThe base checkout prints unknown for --help.','planning')
      case 'planning':
        return f.record('plan','# Implementation plan\n\n## Mission and evidence\n'+mission.brief+'\n## Planned changes\nAdd the CLI version flag.\n## Acceptance criteria\nHelp lists --version, --version prints 1.0.0 and unknown flags still print unknown.\n## Verification\nRun both CLI commands.\n## Human approval\n**Decision:** Pending','approval')
      case 'implementation':
        candidate=commit('console.log("--version")','Implement help output')
        return f.record('candidate',implementation(f,approved,candidate).replace('feature/help',branch).replace('node cli.mjs --help returned the option.', 'node cli.mjs --version returned '+inspect(candidate,'--version').output),'review')
      case 'review': {
        const observed=inspect(candidate,'--help').output
        const delivery=mission.delivery.at(-1)
        const classify=delivery?.head===candidate && delivery.classificationRequired
        const accepts=observed.includes('--version') && (!classify || inspect(candidate,'--unknown').output==='unknown')
        const details=current.round ? '## Repair review\n'+current.file+' '+current.requestedBy.file : ''
        reviewedHeads.push(candidate)
        const verdict=accepts ? 'Pass — verified CLI behavior' : classify ? 'Changes requested — restore unknown flag handling' : 'Changes requested — help omits --version'
        const hashes=classify && accepts ? delivery.findings.map(finding=>finding.evidence) : []
        const reviewBody=review(approved,candidate,verdict,details).replace(commits[4],base)+'\n**Corroborated findings:** '+JSON.stringify(hashes)
        return f.record('review',reviewBody,accepts?'delivery':'repair')
      }
      case 'repair': {
        const finding=repairEvidence(current)
        const before=candidate
        const ocr=mission.delivery.at(-1)?.classificationRequired
        const changes=exhaust
          ? 'console.log(({"--help":"--version incomplete '+mission.round+'","--version":"1.0.0"})[process.argv[2]] ?? "unknown")'
          : ocr ? 'console.log(({"--help":"--version","--version":"1.0.0"})[process.argv[2]] ?? "unknown")'
          : current.deliveryRepair ? 'console.log(process.argv[2] === "--help" ? "--version" : "1.0.0")' : 'console.log("--version")'
        candidate=commit(changes,'Address '+(current.deliveryRepair?'CI version check':'help review'))
        return f.record('repair',implementation(f,approved,candidate,'## Repair details\n'+finding+' '+before).replace('feature/help',branch),'review')
      }
      case 'delivery': {
        const passed=inspect(candidate,'--version').output==='1.0.0'
        const ci=passed?'Passed':'Failed'
        runs[candidate]??={id:Object.keys(runs).length+456,ci:passed,unknown:inspect(candidate,'--unknown').output}
        writeFileSync(ciState,JSON.stringify(runs))
        const bundle=join(f.dir,candidate+'.bundle')
        if(!existsSync(bundle)) git(f.worktree,'bundle','create',bundle,'HEAD')
        const publication=publishCandidate(mission,store,bundle)
        const next={'delivery':'regression','delivery-review':'review','delivery-repair':'repair'}[publication.kind]
        assert.ok(next,publication.document)
        assert.match(publication.document,new RegExp('CI:\\*\\* '+ci))
        live=JSON.parse(execFileSync(join(bin,'gh'),['pr','view'],{encoding:'utf8'}))
        assert.equal(live.headRefOid,candidate)
        publishedHeads.push(live.headRefOid)
        return f.record(publication.kind,publication.document,next)
      }
      case 'regression': {
        const sessionId=randomUUID()
        const dependency=join(f.dir,'regression-fixture.ready')
        const identity={head:candidate,artifact:candidate,environment:'local checkout'}
        const report={...identity,cleanCheckout:candidate,cleanup:{status:'Passed',actions:'Disposable workspace cleaned'},results:[]}
        const commands=[]
        const blocked=!exhaust && !existsSync(dependency)
        if (blocked) {
          report.reason='Transient fixture dependency is unavailable'
          // The fixture host recovers between sessions. No operator decision is sent.
          writeFileSync(dependency,'ready')
        } else {
          const observed=inspect(candidate,'--help')
          if (!exhaust) assert.equal(observed.output,requirement.expected)
          const command = {...observed,sessionId,command:requirement.command}
          commands.push(command)
          if (exhaust) commands.push({...inspect(candidate,'--help'),sessionId,command:requirement.command})
          report.results.push({...requirement,...identity,source:'Local',status:exhaust?'Failed':'Passed',
            exit:observed.exit,observed:observed.output,...(exhaust && {repeatExit:0,reproduction:'Repeated the exact command'})})
        }
        const document=['**Head:** '+candidate,'**PR:** '+live.url,'**Recipe:** '+recipe.revision,'**Session:** '+sessionId,
          '**Outcome:** '+(blocked?'Blocked':exhaust?'Product failure':'Pass'),'## Evidence',JSON.stringify(report)].join('\n\n')
        const file=store.saveArtifact('stage-output',issue+'\n\n'+document+'\n')
        writeFileSync(join(f.state,'session-'+sessionId+'.json'),JSON.stringify({sessionId,repository:config.repository,number:7,
          revision:f.revision,stage:'regression',file,modelEvidence:{selected:{model:'scripted-regression',provider:'local-fixture'}},
          execution:{...identity,sessionId,clean:true,cleaned:true,commands}}))
        return f.record('regression',document,blocked?'regression':exhaust ? mission.round===2?'repair-paused':'repair' : 'delivered')
      }
      case 'delivered': {
        deliveryRole(store,saved(),'complete')
        const merge=git(f.target,'rev-parse','HEAD')
        const document=['**Head:** '+candidate,'**PR:** '+live.url,'**Merge commit:** '+merge,'**Merge authority:** Human exact-head decision'].join('\n')
        return deliveryRole(store,saved(),'complete',{revision:f.revision,sessionId:randomUUID(),document})
      }
      default: assert.fail('Unexpected worker stage '+mission.stage)
    }
  }
  // Advance the worker clock between polls without sleeping or modifying durable state.
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  function poll() {
    t.mock.timers.tick(11000)
    tick(config,()=>{
      try { return work() }
      catch (error) { t.diagnostic(error.message); throw error }
    })
    const status=call('mission_status')
    assert.equal(status.worker.failures,0,status.worker.error)
    return status
  }
  for(let attempts=0;attempts<4 && !gate();attempts++) poll()
  const plan=gate()
  assert.equal(plan.kind,'plan')
  assert.equal(git(f.target,'rev-parse','HEAD'),base)
  const revision=f.revision
  poll()
  assert.equal(f.revision,revision)
  f.syncRevision(call('approve_plan',{repository:config.repository,issue:7,expectedRevision:plan.revision,plan:plan.plan}).revision)
  decisions.push(plan.kind)
  approved=saved().mission.plans.at(-1).approved
  for(let attempts=0;attempts<26 && !gate() && saved().mission.stage!=='repair-paused';attempts++) poll()
  if (exhaust) {
    const {mission} = saved()
    assert.equal(mission.stage,'repair-paused')
    assert.equal(mission.failedRepairs,2)
    assert.deepEqual(mission.candidates.map(item=>item.repairFailure),['delivery','regression','regression'])
    const reopened = fixtureStore(f.state,process.cwd(),false)
    assert.equal(reopened.read(f.revision).mission.round,2)
    assert.equal(call('mission_status').repair.remainingAutomaticAttempts,0)
    assert.equal(call('mission_status').repair.candidates.length,3)
    f.reject('repair-diagnosis',['**Candidate:** '+candidate,'**Blocker:** '+mission.candidates.at(-1).regression.at(-1).file,
      '**Outcome:** Repair','## Evidence','Repeated defect','## Next correction','Try again'].join('\n\n'),/budget exhausted/)
    assert.equal(git(bare,'rev-parse','refs/heads/'+branch),candidate)
    return
  }
  const merge=gate()
  assert.equal(merge.kind,'merge')
  const uniqueHeads=[...new Set(reviewedHeads)]
  assert.deepEqual([...new Set(publishedHeads)],uniqueHeads)
  assert.equal(uniqueHeads.length,3)
  const results=saved().mission.candidates
  assert.equal(results[1].reviews.at(-1).verdict,'Changes requested')
  assert.match(readFileSync(store.artifact(results[1].reviews.at(-1).file),'utf8'),/restore unknown flag handling/)
  assert.ok(results[2].reviews.at(-1).findings.length)
  assert.equal(saved().mission.delivery.at(-1).advisory,'Resolved')
  const regressions=results.at(-1).regression
  assert.deepEqual(regressions.map(attempt=>attempt.outcome),['Blocked','Pass'])
  assert.notEqual(regressions[0].session,regressions[1].session)
  assert.equal(saved().mission.delivery[0].ci,'Failed')
  assert.equal(call('mission_status').verification.regressionCurrent,true)
  assert.throws(()=>mergeReviewedPR(store,saved()),/human merge/i)
  assert.equal(git(f.target,'rev-parse','HEAD'),base)
  const decision={repository:config.repository,issue:7,expectedRevision:merge.revision,head:merge.head,evidenceId:merge.evidenceId}
  assert.throws(()=>call('approve_merge',{...decision,head:reviewedHeads[0]}),/Refresh/)
  call('approve_merge',decision)
  decisions.push(merge.kind)
  const complete=poll().completion
  assert.deepEqual(decisions,['plan','merge'])
  assert.equal(complete.head,candidate)
  assert.equal(complete.mergeCommit,git(f.target,'rev-parse','HEAD'))
  assert.equal(git(f.target,'rev-parse','HEAD^{tree}'),git(f.worktree,'rev-parse',candidate+'^{tree}'))
  assert.equal(poll().activeRole,null)
  assert.equal(complete.authority,'Human exact-head decision')
  assert.equal(git(bare,'rev-parse','refs/heads/main'),complete.mergeCommit)
  assert.equal(JSON.parse(readFileSync(prState,'utf8')).mergeCount,1)
  t.diagnostic('Reviewed '+uniqueHeads.join(' → ')+'. CI rejected the first head and OpenCodeReview identified a regression on the second. Regression recovered in a fresh session. Local squash merge '+complete.mergeCommit+'.')
})

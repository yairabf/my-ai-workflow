import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {capturePlanningIssue,planningSessionMatches} from './pi-planning.mjs'
import {digest} from './store.mjs'
import assert from 'node:assert/strict'
import {mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {ExternalRecovery, externalRetryDelays, githubReadExecutor, missionExternalHistory, readRecovery, recordRecovery, runExternalRead} from './recovery-state.mjs'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'ew-recovery-'))
  t.after(() => rmSync(root, {recursive: true, force: true}))
  return {root}
}

test('trusted settings default to three attempts and reject invalid delays', () => {
  assert.throws(()=>externalRetryDelays({version:1,delaysSeconds:[8640000000000]},1000),/Invalid externalRetry/)
  assert.deepEqual(externalRetryDelays({version:1,delaysSeconds:[8639999999999]},1000),[8639999999999])
  assert.deepEqual(externalRetryDelays(undefined), [10, 30])
  assert.deepEqual(externalRetryDelays({version: 1, delaysSeconds: []}), [])
  for (const delaysSeconds of [[0], [1.5], ['10'], [Number.MAX_SAFE_INTEGER], null]) {
    assert.throws(() => externalRetryDelays({version: 1, delaysSeconds}), /Invalid externalRetry/)
  }
})

test('reopening an operation preserves its policy, deadline and failed attempt', t => {
  const store = fixture(t)
  const scope = ['job-1', 3, 'delivery', 'observe_pr']
  const empty = readRecovery(store, scope)
  assert.deepEqual(empty.events, [])
  assert.deepEqual(readdirSync(store.root), [])
  recordRecovery(store, scope, empty, {outcome: 'started', time: 1000},
    {version: 1, delaysSeconds: [5]})
  assert.throws(() => recordRecovery(store, scope, empty, {outcome: 'started', time: 1000}),
    {code: 'stale_revision'})
  const reopened = {root: store.root}
  recordRecovery(reopened, scope, readRecovery(reopened, scope),
    {outcome: 'waiting', time: 1500, nextAttempt: 6500, reason: 'timeout'})
  const waiting = readRecovery(reopened, scope)
  assert.equal(waiting.events.at(-1).nextAttempt, 6500)
  assert.deepEqual(waiting.delays, [5])
  assert.throws(() => recordRecovery(reopened, scope, waiting, {outcome: 'started', time: 6499}),
    {code: 'invalid_recovery'})
  recordRecovery(reopened, scope, waiting, {outcome: 'started', time: 6500})
  recordRecovery(reopened, scope, readRecovery(reopened, scope), {outcome: 'succeeded', time: 6700})
  assert.equal(readRecovery(reopened, scope).events[1].reason, 'timeout')
  assert.deepEqual(readRecovery(reopened, ['job-2', 3, 'delivery', 'observe_pr']).events, [])
})

function firstEvent(store) {
  const directory=join(store.root,readdirSync(store.root).find(name=>name.endsWith('-events')))
  return join(directory,readdirSync(directory).find(name=>name.endsWith('-0.json')))
}

test('a malformed journal cannot be replayed', t => {
  const store = fixture(t)
  const scope = ['job-1', 3, 'delivery', 'observe_pr']
  recordRecovery(store, scope, readRecovery(store, scope), {outcome: 'started', time: 1000})
  writeFileSync(firstEvent(store), '{')
  assert.throws(() => readRecovery(store, scope), {code: 'invalid_recovery'})
})


test('backoff honors provider deadlines and remains bounded across reopen', t => {
  const {root} = fixture(t)
  const scope = [1, 'job-1', 2, 'intake', 'verify_issue']
  let now = 1000
  let calls = 0
  const outage = () => runExternalRead({root},scope,undefined,() => {
    calls++
    throw Object.assign(new Error('a secret in provider output'), {
      stdout:'HTTP/2 429 Too Many Requests\r\nRetry-After: 12\r\nX-RateLimit-Reset: 45\r\n\r\n',
    })
  },() => now)
  const waiting = nextAttempt => error => error instanceof ExternalRecovery && error.event.nextAttempt === nextAttempt
  assert.throws(outage,waiting(45000))
  now = 44999
  assert.throws(outage,waiting(45000))
  assert.equal(calls,1)
  now = 45000
  assert.throws(outage,waiting(75000))
  now = 75000
  assert.throws(outage,error => error instanceof ExternalRecovery && error.event.retryable)
  assert.throws(outage,error => error instanceof ExternalRecovery && error.event.retryable)
  assert.equal(calls,3)
  assert.equal(JSON.stringify(readRecovery({root},scope)).includes('a secret'),false)
})


test('two failures then success retain history at the default retry deadlines',t=>{
  const store=fixture(t)
  const scope=[1,1,2,'delivery','observe_pr']
  let now=1_000
  let calls=0
  const observe=()=>runExternalRead(store,scope,undefined,()=>{
    if (++calls<3) throw Object.assign(new Error('Temporary read failure'),{code:'ECONNRESET'})
    return {pr:42}
  },()=>now)
  assert.throws(observe,error=>error.event.nextAttempt===11_000)
  now=11_000
  assert.throws(observe,error=>error.event.nextAttempt===41_000)
  now=41_000
  assert.deepEqual(observe(),{pr:42})
  const {events}=readRecovery(store,scope)
  assert.equal(events.filter(event=>event.reason==='network_failure').length,2)
  assert.equal(events.at(-1).outcome,'succeeded')
})

test('GitHub read recovery excludes mutation commands and preserves provider responses',()=>{
  const attempted=[]
  const wrapped=githubReadExecutor((_bin,args)=>{
    attempted.push(args)
    return args.includes('--include') ? 'HTTP/2 200 OK\r\nX-Test: fixture\r\n\r\n{}' : '{}'
  },(_key,read)=>read())
  assert.equal(wrapped('gh',['api','repos/example/project'],{}),'{}')
  assert.equal(wrapped('gh',['api','graphql','-f','query=query{viewer {login}}'],{}),'{}')
  const mutations=[
    ['api','--method','PUT','repos/example/project/pulls/1/merge'],
    ['api','graphql','-f','query=mutation{resolveReviewThread}'],
    ['pr','create','--head','feature'],
    ['pr','comment','1','--body','test'],
  ]
  for (const args of mutations) wrapped('gh',args,{})
  assert.deepEqual(attempted.slice(2),mutations)
})


test('paginated GitHub failures respect the failing page deadline across restart',t=>{
  const store=fixture(t)
  const endpoint='repos/example/project/pulls?state=all&per_page=100&head=example%3Aworkflow%2Fissue-25'
  const args=['api','--paginate','--slurp',endpoint]
  const first='HTTP/1.1 200 OK\nRetry-After: 900\r\n\r\n[{"number":1}]\n,'
  for (const prefix of ['',first]) for (const status of [403,429]) {
    const scope=[101,1,2,'delivery',digest(prefix+status)]
    const reset=status===403?'X-RateLimit-Remaining: 0\r\nX-RateLimit-Reset: 80\r\n':''
    const deadline=status===403?80000:61000
    let now=1000,calls=0
    const read=()=>githubReadExecutor((bin,command)=>{
      calls++
      assert.deepEqual(command,[...args,'--include'])
      if (calls===1) throw Object.assign(new Error('throttled'),{
        stdout:'['+prefix+'HTTP/2 '+status+' Error\nRetry-After: 60\r\n'+reset+'\r\n{}]',
        stderr:'gh: throttled (HTTP '+status+')',
      })
      return '['+first+'HTTP/2 200 OK\nContent-Type: application/json\r\n\r\n[{"number":2}]]'
    },(_,call)=>runExternalRead({root:store.root},scope,undefined,call,()=>now))('gh',args,{})
    const waiting=error=>error instanceof ExternalRecovery && error.event.reason==='rate_limited' &&
      error.event.nextAttempt===deadline
    assert.throws(read,waiting)
    now=deadline-1
    execFileSync(process.execPath,['--input-type=module','-e',`
      import {ExternalRecovery,runExternalRead} from ${JSON.stringify(new URL('./recovery-state.mjs',import.meta.url))}
      try {
        runExternalRead(${JSON.stringify(store)},${JSON.stringify(scope)},undefined,()=>process.exit(2),()=>${now})
      } catch (error) {
        if (!(error instanceof ExternalRecovery) || error.event.nextAttempt!==${deadline}) throw error
      }
    `])
    assert.throws(read,waiting)
    assert.equal(calls,1)
    now++
    assert.deepEqual(JSON.parse(read()),[[{number:1}],[{number:2}]])
    assert.equal(calls,2)
  }
})

test('separate tick processes reuse validated polling history until supervisor restart',t=>{
  const store=fixture(t)
  const scope=[1,2,3,'delivery','poll']
  const guard=[1,2,3,'delivery','guard']
  const supervisor=randomUUID()
  const tick=(start,end,instance=supervisor)=>JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',`
    import fs from 'node:fs'
    import {syncBuiltinESMExports} from 'node:module'
    import {runExternalRead,missionExternalHistory} from ${JSON.stringify(new URL('./recovery-state.mjs',import.meta.url))}
    const store=${JSON.stringify(store)}
    let reads=0
    const read=fs.readFileSync
    fs.readFileSync=(file,...args)=>{
      if (typeof file==='string' && file.startsWith(store.root)) reads++
      return read(file,...args)
    }
    syncBuiltinESMExports()
    for (let time=${start};time<=${end};time++) {
      for (const operation of ${JSON.stringify([guard,scope])})
        runExternalRead({...store},operation,undefined,()=>true,()=>time)
    }
    const dispatchReads=reads
    reads=0
    const history=missionExternalHistory(store,{projectId:1,startedRevision:2})
    console.log(JSON.stringify({dispatchReads,statusReads:reads,history}))
  `],{env:{...process.env,EW_RECOVERY_SUPERVISOR:instance}}))
  tick(1,100)
  assert.equal(readRecovery(store,scope).events.length,200)
  for (const time of [101,102])
    assert.deepEqual(tick(time,time),{dispatchReads:4,statusReads:6,history:[]})
  // Status runs outside the supervisor and must still avoid replaying the journal.
  assert.deepEqual(tick(1,0,randomUUID()),{dispatchReads:0,statusReads:6,history:[]})
  assert.equal(readRecovery(store,scope).events.length,204)
})


test('planning receipt must match the reclaimed session and the current model choice',()=>{
  const requested={provider:'openai-codex',model:'fixture'}
  const receipt={session:'old-owner',roleChoice:digest(JSON.stringify(requested))}
  assert.equal(planningSessionMatches(receipt,['old-owner'],requested),true)
  assert.equal(planningSessionMatches(receipt,['unrelated-owner'],requested),false)
  assert.equal(planningSessionMatches(receipt,['old-owner'],{...requested,model:'changed'}),false)
})

test('ticket capture and merged-commit fetch use the external read deadline',t=>{
  const store=fixture(t)
  let now=1000
  const calls=[]
  const scope=[101,3,4,'preparation']
  const execute=githubReadExecutor((bin,args)=>{
    calls.push([bin,args])
    throw Object.assign(new Error('Read timed out'),{code:'ETIMEDOUT'})
  },(operation,read)=>runExternalRead(store,[...scope,operation],undefined,read,()=>now))
  const ticket=()=>capturePlanningIssue({projectId:101},{repository:'example/demo',number:7},store.root,store,execute)
  const fetch=()=>execute('git',['-c','credential.helper=!gh auth git-credential','fetch','--no-tags',
    'https://github.com/example/demo.git','refs/heads/main'],{})
  assert.throws(ticket,error=>error instanceof ExternalRecovery && error.event.nextAttempt===11000)
  assert.throws(fetch,error=>error instanceof ExternalRecovery && error.event.nextAttempt===11000)
  now=10999
  assert.throws(ticket,ExternalRecovery)
  assert.throws(fetch,ExternalRecovery)
  assert.equal(calls.length,2)
})

for (const damage of ['missing','malformed'])
test('a '+damage+' earlier event prevents dispatch at the retry deadline after restart',t=>{
  const store=fixture(t)
  const scope=[101,2,3,'delivery','observe']
  assert.throws(()=>runExternalRead(store,scope,undefined,()=>{
    throw Object.assign(new Error('Unavailable'),{code:'ETIMEDOUT'})
  },()=>1000),ExternalRecovery)
  if (damage==='missing') rmSync(firstEvent(store))
  else writeFileSync(firstEvent(store),'{') // Directory timestamps stay unchanged.
  let calls=0
  for (const reopened of [store,{root:store.root}])
    assert.throws(()=>runExternalRead(reopened,scope,undefined,()=>++calls,()=>11000),{code:'invalid_recovery'})
  assert.equal(calls,0)
})


test('a previously recorded access denial accepts one grant in its original flat journal',t=>{
  const store=fixture(t)
  const scope=[101,1,1,'implementation','b'.repeat(64)]
  const prefix='recovery-101-1-'+digest(JSON.stringify(scope))+'-'
  const failureId='a'.repeat(64)
  const events=[
    {outcome:'started',time:1000},
    {outcome:'blocked',time:1001,reason:'access_denied',failureId,retryable:false},
  ]
  for (const [index,event] of events.entries()) {
    writeFileSync(join(store.root,prefix+index+'.json'),JSON.stringify({
      version:1,scope,index,event,delaysSeconds:[10,30],attempts:1,
    }))
  }
  const history=readRecovery(store,scope)
  const grant={outcome:'retry_granted',time:1002,failureId}
  recordRecovery(store,scope,history,grant)
  assert.throws(()=>recordRecovery(store,scope,history,grant),{code:'stale_revision'})
  assert.equal(runExternalRead(store,scope,undefined,()=>true,()=>1003),true)
  const reopened=readRecovery({root:store.root},scope)
  assert.deepEqual(reopened.events.slice(0,2),events)
  assert.equal(reopened.events.at(-1).outcome,'succeeded')
})


test('a restarted supervisor validates earlier events before trusting the cursor',t=>{
  const store=fixture(t)
  const scope=[101,2,3,'delivery','observe']
  runExternalRead(store,scope,undefined,()=>true,()=>1000)
  writeFileSync(firstEvent(store),'{}')
  const moduleUrl=new URL('./recovery-state.mjs',import.meta.url)
  execFileSync(process.execPath,['--input-type=module','-e',`
    import assert from 'node:assert/strict'
    import {runExternalRead} from ${JSON.stringify(moduleUrl.href)}
    assert.throws(()=>runExternalRead(${JSON.stringify(store)},${JSON.stringify(scope)},
      undefined,()=>assert.fail('unexpected dispatch'),()=>2000),{code:'invalid_recovery'})
  `])
})

test('Git and gh CLI transport errors wait across restart while HTTP denials stay blocked',t=>{
  const store=fixture(t)
  const cli=join(store.root,'fixture.mjs')
  writeFileSync(cli,`if (process.argv[2]) {
    console.error(process.argv[2])
    process.exit(1)
  }
  console.log('recovered')`)
  for (const [bin,diagnostic] of [
    ['git','fatal: unable to access repository: Could not resolve host: github.com'],
    ['gh','error connecting to api.github.com'],
    ['git','Failed to connect to github.com port 443: Connection timed out'],
    ['gh','Connection timed out'],
    ['gh','error connecting to api.github.com (HTTP 403)'],
  ]) {
    const scope=[101,1,1,'delivery',digest(diagnostic)]
    let calls=0
    const execute=githubReadExecutor(()=>{
      calls++
      return execFileSync(process.execPath,[cli,diagnostic],{encoding:'utf8',stdio:'pipe'})
    },(_,read)=>runExternalRead(store,scope,undefined,read,()=>1000))
    assert.throws(()=>execute(bin,bin==='git'?['ls-remote','origin']:['pr','view'],{}),ExternalRecovery)
    const failure=readRecovery(store,scope).events.at(-1)
    if (diagnostic.includes('403')) {
      assert.equal(failure.reason,'access_denied')
      assert.equal(failure.outcome,'blocked')
      continue
    }
    assert.equal(failure.reason,'network_failure')
    assert.equal(failure.nextAttempt,11000)
    execFileSync(process.execPath,['--input-type=module','-e',`
      import assert from 'node:assert/strict'
      import {execFileSync} from 'node:child_process'
      import {runExternalRead,ExternalRecovery} from ${JSON.stringify(new URL('./recovery-state.mjs',import.meta.url))}
      const dispatch=time=>runExternalRead(${JSON.stringify(store)},${JSON.stringify(scope)},undefined,
        ()=>execFileSync(process.execPath,[${JSON.stringify(cli)}],{encoding:'utf8'}).trim(),()=>time)
      assert.throws(()=>dispatch(10999),ExternalRecovery)
      assert.equal(dispatch(11000),'recovered')
    `])
    assert.equal(calls,1)
    assert.deepEqual(readRecovery(store,scope).events.map(event=>event.outcome),['started','waiting','started','succeeded'])
  }
})


test('status retains a recovered failure with a current, damaged or missing cursor',t=>{
  const store=fixture(t)
  const scope=[101,2,3,'delivery','poll']
  const status=()=>missionExternalHistory(store,{projectId:101,startedRevision:2})
  const poll=time=>runExternalRead(store,scope,undefined,()=>{
    if (time===1) throw Object.assign(new Error('timeout'),{code:'ETIMEDOUT'})
    return true
  },()=>time)
  assert.throws(()=>poll(1),ExternalRecovery)
  poll(10001)
  poll(10002)
  const history=status()
  assert.equal(history[0].history[1].reason,'network_failure')
  assert.equal(history[0].history.at(-1).outcome,'succeeded')
  const cursor=join(store.root,readdirSync(store.root).find(name=>name.endsWith('-latest')))
  writeFileSync(cursor,'{')
  assert.deepEqual(status(),history)
  rmSync(cursor)
  assert.deepEqual(status(),history)
})

test('restart rejects a changed indexed deadline before dispatch or granting a retry',t=>{
  const store=fixture(t)
  const scope=[101,2,3,'delivery','poll']
  assert.throws(()=>runExternalRead(store,scope,undefined,()=>{
    throw Object.assign(new Error('timeout'),{code:'ETIMEDOUT'})
  },()=>1000),ExternalRecovery)
  const path=firstEvent(store).replace(/-0\.json$/,'-1.json')
  const record=JSON.parse(readFileSync(path))
  assert.equal(record.event.nextAttempt,11000)
  record.event.nextAttempt=2000
  writeFileSync(path,JSON.stringify(record))
  assert.throws(()=>readRecovery(store,scope),{code:'invalid_recovery'})
  execFileSync(process.execPath,['--input-type=module','-e',`
    import assert from 'node:assert/strict'
    import {runExternalRead} from ${JSON.stringify(new URL('./recovery-state.mjs',import.meta.url))}
    let calls=0
    assert.throws(()=>runExternalRead(${JSON.stringify(store)},${JSON.stringify(scope)},
      undefined,()=>++calls,()=>2000),{code:'invalid_recovery'})
    assert.equal(calls,0)
  `],{env:{...process.env,EW_RECOVERY_SUPERVISOR:randomUUID()}})
})

test('full replay verifies the indexed prefix and recovers events beyond a lagging cursor',t=>{
  const store=fixture(t)
  const scope=[101,2,3,'delivery','poll']
  const append=event=>recordRecovery(store,scope,readRecovery(store,scope),event)
  append({outcome:'started',time:1000})
  const cursor=join(store.root,readdirSync(store.root).find(name=>name.endsWith('-latest')))
  const prior=readFileSync(cursor)
  append({outcome:'waiting',reason:'timeout',time:1001,nextAttempt:11001})
  writeFileSync(cursor,prior)
  let calls=0
  const poll=time=>runExternalRead(store,scope,undefined,()=>++calls,()=>time)
  assert.throws(()=>poll(11000),error=>error.event.nextAttempt===11001)
  assert.equal(calls,0)
  assert.equal(poll(11001),1)
  assert.equal(readRecovery(store,scope).events.length,4)
  writeFileSync(cursor,prior)
  const file=firstEvent(store)
  writeFileSync(file,readFileSync(file,'utf8')+' ')
  assert.throws(()=>poll(12000),{code:'invalid_recovery'})
  assert.equal(calls,1)
})

test('only well-formed provider hints can extend backoff or classify a 403 as throttling',t=>{
  const store=fixture(t)
  const now=Date.UTC(2026,0,1)
  let id=0
  function failure(status,after,headers='') {
    const scope=[101,2,3,'delivery',String(++id)]
    assert.throws(()=>runExternalRead(store,scope,undefined,()=>{
      throw Object.assign(new Error('fixture'),{stdout:'HTTP/2 '+status+'\r\nRetry-After: '+after+'\r\n'+headers+'\r\n'})
    },()=>now),ExternalRecovery)
    return readRecovery(store,scope).events.at(-1)
  }
  for (const hint of ['-1','+2','1.5','1e3','2099-01-01','Thu, 31 Feb 2028 00:00:00 GMT',
    'Fri, 01 Jan 2026 00:01:00 GMT','99999999999999999999','']) {
    const denied=failure(403,hint)
    assert.equal(denied.outcome,'blocked',hint)
    assert.equal(denied.reason,'access_denied')
    assert.equal(failure(429,hint).nextAttempt,now+10000,hint)
  }
  for (const hint of ['60','Thu, 01 Jan 2026 00:01:00 GMT','Thursday, 01-Jan-26 00:01:00 GMT',
    'Thu Jan  1 00:01:00 2026']) assert.equal(failure(403,hint).nextAttempt,now+60000,hint)
  const reset='X-RateLimit-Reset: '+(now/1000+120)+'\r\n'
  assert.equal(failure(403,'-1',reset).reason,'access_denied')
  assert.equal(failure(403,'-1','X-RateLimit-Remaining: 0\r\n'+reset).nextAttempt,now+120000)
  assert.equal(failure(429,'2099-01-01',reset).nextAttempt,now+120000)
  assert.equal(failure(429,'180',reset).nextAttempt,now+180000)
  assert.equal(failure(503,'60').nextAttempt,now+60000)
  assert.equal(failure(401,'60').reason,'access_denied')
})

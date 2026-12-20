import assert from 'node:assert/strict'
import {mkdtempSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {performance} from 'node:perf_hooks'
import {digest} from '../../engineering-workflows/mission/store.mjs'
import {recordRecovery, readRecovery, runExternalRead, missionExternalHistory, ExternalRecovery} from '../../engineering-workflows/mission/recovery-state.mjs'

const sizes = process.argv.slice(2).map(Number)
const rounds = 15
const mission = {projectId: 1, startedRevision: 1}
const scope = [1, 1, 1, 'implementation', 'benchmark']
function measure(action) {
  const samples = []
  for (let index = 0; index < rounds; index++) {
    const start = performance.now()
    action()
    samples.push(performance.now() - start)
  }
  samples.sort((a,b) => a-b)
  return {p50Ms: samples[Math.floor(rounds/2)], p95Ms: samples[Math.ceil(rounds*.95)-1]}
}
function benchmark(size, failed) {
  const store = {root: mkdtempSync(join(tmpdir(), 'ew-journal-bench-'))}
  let history = {index: 0, attempts: 0, hasFailures: false}
  let clock = 1000
  function append(event) {
    history = recordRecovery(store, scope, history, {...event, time: clock++})
  }
  try {
    while (history.index < size - (failed ? 2 : 0)) {
      append({outcome:'started'})
      if (failed) {
        append({outcome:'waiting', reason:'service_unavailable', nextAttempt: clock+10})
        clock += 10
        append({outcome:'started'})
      }
      append({outcome:'succeeded'})
    }
    if (failed) {
      append({outcome:'started'})
      append({outcome:'waiting', reason:'service_unavailable', nextAttempt:clock+1000})
    }
    assert.equal(readRecovery(store,scope).events.length, history.index)
    const result = {events:history.index, failed,
      fullReplay:measure(()=>readRecovery(store,scope)),
      status:measure(()=>missionExternalHistory(store,mission))}
    if (failed) {
      const noDispatch = () => assert.fail('unexpected dispatch')
      result.waitingDispatch = measure(()=>assert.throws(
        ()=>runExternalRead(store,scope,undefined,noDispatch,()=>clock), ExternalRecovery))
      clock += 1000
      append({outcome:'started'})
      append({outcome:'blocked',reason:'access_denied',failureId:digest('benchmark'),retryable:true})
      result.blockedDispatch = measure(()=>assert.throws(
        ()=>runExternalRead(store,scope,undefined,noDispatch,()=>clock), ExternalRecovery))
      const directory = join(store.root,readdirSync(store.root).find(name=>name.endsWith('-events')))
      const first = readdirSync(directory).find(name=>name.endsWith('-0.json'))
      writeFileSync(join(directory,first),'invalid')
      assert.throws(()=>runExternalRead(store,scope,undefined,noDispatch,()=>clock),{code:'invalid_recovery'})
      result.corruptionRejected = true
    } else {
      result.successDispatch = measure(()=>runExternalRead(store,scope,undefined,()=>true,()=>clock++))
    }
    return result
  } finally {
    rmSync(store.root,{recursive:true,force:true})
  }
}
for (const size of sizes.length ? sizes : [100,1000,10000]) {
  assert(Number.isSafeInteger(size) && size >= 4 && size % 4 === 0)
  for (const failed of [false,true]) console.log(JSON.stringify(benchmark(size,failed)))
}

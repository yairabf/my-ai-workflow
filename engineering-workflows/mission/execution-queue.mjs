import {randomUUID} from 'node:crypto'
import {readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout} from 'node:timers/promises'
import {InputError,requireInput} from './store.mjs'

import {acquireProcessLock,exitedSupervisor,supervisorIdentity,validSupervisor} from './process-lock.mjs'

function followsClaim(turn,claim) {
  return turn.revision>claim.revision ||
    (turn.revision===claim.revision && Boolean(turn.retryId) && turn.retryId!==claim.retryId)
}

export function matchesEligibleTurn(turn,candidate) {
  return turn.key===candidate.key && turn.revision===candidate.revision &&
    (!turn.retryId || turn.retryId===candidate.retryId)
}

export function executionQueue(store) {
  try {
    const queue = JSON.parse(readFileSync(join(store.root,'execution-queue.json'),'utf8'))
    requireInput(Number.isSafeInteger(queue.sequence) && queue.sequence >= 0 && Array.isArray(queue.turns) &&
      queue.turns.every(turn => typeof turn.key === 'string' && Number.isSafeInteger(turn.revision) &&
        Number.isSafeInteger(turn.sequence) && turn.sequence > 0 && turn.sequence <= queue.sequence &&
        (turn.owner === null || typeof turn.owner === 'string') && Number.isFinite(Date.parse(turn.updatedAt)) &&
        (!Object.hasOwn(turn,'started') || (Boolean(turn.owner) && typeof turn.started==='boolean')) &&
        (!Object.hasOwn(turn,'supervisor') || (Boolean(turn.owner) &&
          validSupervisor(turn.supervisor)))) &&
      new Set(queue.turns.map(turn => turn.sequence)).size === queue.turns.length &&
      queue.turns.every(turn => !Object.hasOwn(turn,'retryId') ||
        (typeof turn.retryId === 'string' && /^[a-zA-Z0-9_-]+$/.test(turn.retryId))) &&
      new Set(queue.turns.filter(turn=>turn.owner).map(turn=>turn.key)).size === queue.turns.filter(turn=>turn.owner).length &&
      new Set(queue.turns.filter(turn=>!turn.owner).map(turn=>turn.key)).size === queue.turns.filter(turn=>!turn.owner).length &&
      queue.turns.every(turn=>turn.owner || !queue.turns.some(other=>
        other.owner && other.key===turn.key && !followsClaim(turn,other))),
      'Invalid durable execution queue.')
    return queue
  } catch (error) {
    if (error.code === 'ENOENT') return {sequence:0,turns:[]}
    throw error
  }
}

function update(store,apply) {
  const release = acquireProcessLock(join(store.root,'execution-queue.lock'))
  if (!release) return undefined
  const temporary = join(store.root,'.execution-queue-'+randomUUID())
  try {
    const queue = executionQueue(store)
    const result = apply(queue)
    writeFileSync(temporary,JSON.stringify(queue),{flag:'wx',mode:0o600,flush:true})
    renameSync(temporary,join(store.root,'execution-queue.json'))
    return result
  } finally {
    try { rmSync(temporary,{force:true}) }
    finally { release() }
  }
}

function reconcileTurns(queue,candidates) {
  queue.turns = queue.turns.filter(turn => turn.owner ||
    candidates.some(candidate=>matchesEligibleTurn(turn,candidate)))
  for (const candidate of candidates) {
    const pending = queue.turns.find(turn=>!turn.owner && turn.key===candidate.key)
    if (pending) {
      // Older queue files did not identify an exact retry on a pending turn.
      if (candidate.retryId) pending.retryId = candidate.retryId
      continue
    }
    const owner = queue.turns.find(turn=>turn.owner && turn.key===candidate.key)
    // A successor can reserve its place while the previous claim still holds capacity.
    if (owner && !followsClaim(candidate,owner)) continue
    requireInput(Number.isSafeInteger(queue.sequence+1),'Execution queue capacity exceeded.')
    queue.turns.push({...candidate,sequence:++queue.sequence,owner:null,updatedAt:new Date().toISOString()})
  }
}

function updateWithWait(store,apply) {
  const pause = new Int32Array(new SharedArrayBuffer(4))
  for (let attempt=0;attempt<100;attempt++) {
    const result = update(store,apply)
    if (result!==undefined) return result
    Atomics.wait(pause,0,0,10)
  }
  throw new InputError('The execution queue is busy. Retry the same request.','scheduler_busy')
}

export function updateEligibility(store,eligible,mutate) {
  // Record eligibility before acknowledging the decision to later callers.
  return updateWithWait(store,queue=>{
    reconcileTurns(queue,eligible())
    const value = mutate()
    reconcileTurns(queue,eligible())
    return {value}
  }).value
}

export function claimTurn(store,capacity,eligible,canReclaim) {
  return update(store,queue => {
    const recovered = new Set()
    queue.turns = queue.turns.filter(turn => {
      if (!canReclaim || !turn.owner || !exitedSupervisor(turn.supervisor)) return true
      if (turn.started !== false && !canReclaim(turn)) return true
      recovered.add(turn.key)
      // Retain the recovered turn's position unless a newer turn is pending.
      if (queue.turns.some(other => other.key === turn.key && !other.owner)) return false
      turn.owner = null
      delete turn.started
      delete turn.supervisor
      return true
    })
    reconcileTurns(queue,eligible(recovered))

    if (queue.turns.filter(turn=>turn.owner).length >= capacity) return null
    const owned = new Set(queue.turns.filter(turn=>turn.owner).map(turn=>turn.key))
    const turn = queue.turns.find(turn=>!turn.owner && !owned.has(turn.key))
    if (!turn) return null
    turn.owner = randomUUID()
    turn.started = false
    turn.supervisor = supervisorIdentity()
    turn.updatedAt = new Date().toISOString()
    return turn
  })
}

function sameClaim(turn,claim) {
  return turn.key===claim.key && turn.owner===claim.owner &&
    turn.revision===claim.revision && turn.sequence===claim.sequence
}

export function activeClaim(store,key) {
  return executionQueue(store).turns.find(turn=>turn.owner && turn.key===key) ?? null
}

export function ownsTurn(store,claim) {
  return executionQueue(store).turns.some(turn=>sameClaim(turn,claim))
}

export function startTurn(store,claim,canStart) {
  return updateWithWait(store,queue=>{
    const turn = queue.turns.find(entry=>sameClaim(entry,claim))
    if (!turn || turn.started!==false || !canStart(turn)) return false
    turn.started = true
    return true
  })
}

export async function releaseTurn(store,claim,canRelease=turn=>turn.started===false) {
  for (let attempt=0; attempt<100; attempt++) {
    const released = update(store,queue=>{
      const index = queue.turns.findIndex(turn=>sameClaim(turn,claim))
      if (index<0 || !canRelease(queue.turns[index])) return false
      queue.turns.splice(index,1)
      return true
    })
    if (released!==undefined) return released
    await setTimeout(25)
  }
  throw new Error('Execution claim could not be released. Inspect queue coordination before resuming.')
}

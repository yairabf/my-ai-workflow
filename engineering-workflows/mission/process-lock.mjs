import {existsSync,mkdirSync,readFileSync,readlinkSync,readdirSync,rmSync} from 'node:fs'
import {hostname} from 'node:os'
import {join} from 'node:path'
import {publish,requireInput} from './store.mjs'

function processHost() {
  // A PID only identifies a process in its own host and namespace.
  return process.platform === 'linux' ? hostname()+' '+readlinkSync('/proc/self/ns/pid') : hostname()
}

export function supervisorIdentity() {
  return {host:processHost(),pid:process.pid}
}

export function validSupervisor(owner) {
  return typeof owner?.host === 'string' && Number.isSafeInteger(owner.pid) && owner.pid > 0
}

export function exitedSupervisor(owner) {
  if (!validSupervisor(owner) || owner.host !== processHost()) return false
  try {
    process.kill(owner.pid,0)
    return false
  } catch (error) {
    return error.code === 'ESRCH'
  }
}

function generations(root) {
  return readdirSync(root).flatMap(name => {
    const match = /^([1-9]\d*)\.json$/.exec(name)
    return match ? [Number(match[1])] : []
  })
}

// Keep the highest generation present, including after release. A contender
// holding an old directory listing cannot replace a newer generation.
export function acquireProcessLock(path) {
  if (existsSync(path)) return null // Legacy locks contain no owner evidence.
  const root = path+'.owners'
  mkdirSync(root,{recursive:true,mode:0o700})
  const prior = Math.max(0,...generations(root))
  if (prior) {
    let owner
    try { owner = JSON.parse(readFileSync(join(root,prior+'.json'),'utf8')) }
    catch (error) {
      if (error.code === 'ENOENT') return null
      throw error
    }
    requireInput(validSupervisor(owner),'Invalid saved lock owner.')
    if (!existsSync(join(root,prior+'.released')) && !exitedSupervisor(owner)) return null
  }
  const generation = prior+1
  requireInput(Number.isSafeInteger(generation),'Process lock generation exhausted.')
  if (!publish(root,generation+'.json',JSON.stringify(supervisorIdentity()))) return null
  if (generations(root).some(value=>value>generation)) {
    // This is an obsolete contender that republished a pruned generation.
    rmSync(join(root,generation+'.json'),{force:true})
    return null
  }
  for (const name of readdirSync(root)) {
    const match = /^(\d+)\.(?:json|released)$/.exec(name)
    if (match && Number(match[1]) < generation) rmSync(join(root,name),{force:true})
  }
  return () => publish(root,generation+'.released','')
}

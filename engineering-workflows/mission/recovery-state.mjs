import {randomUUID} from 'node:crypto'
import {lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {digest, publish, requireInput} from './store.mjs'

const defaultDelays = [10, 30]
const maxTime = 8_640_000_000_000_000
const validTime = value => Number.isSafeInteger(value) && value >= 0 && value <= maxTime

export function externalRetryDelays(settings,epoch=Date.now()) {
  if (settings === undefined) return [...defaultDelays]
  requireInput(settings?.version === 1 && Array.isArray(settings.delaysSeconds) &&
    settings.delaysSeconds.every(delay => Number.isSafeInteger(delay) && delay > 0 &&
      validTime(epoch + delay * 1000)), 'Invalid externalRetry settings.', 'invalid_input')
  return [...settings.delaysSeconds]
}

function journalPrefix(scope) {
  const [project,mission] = scope
  const owner = Number.isSafeInteger(project) && Number.isSafeInteger(mission) ? project+'-'+mission+'-' : ''
  return 'recovery-'+owner+digest(JSON.stringify(scope))+'-'
}

function journalPath(scope, index) {
  return journalPrefix(scope)+index+'.json'
}

// Older denials were recorded with retryable:false. They still require a
// fresh operator grant after the credential owner has restored access.
export function canGrantRetry(event) {
  return event?.outcome==='blocked' && (event.retryable || event.reason==='access_denied')
}

export function externalIntervention(event) {
  if (event?.outcome!=='blocked') return null
  if (event.reason==='ci_infrastructure') return 'Restore the required CI service or rerun the affected checks, then retry this failure.'
  if (event.reason==='access_denied')
    return 'Ask the trusted GitHub credential owner to restore access, then retry this failure to revalidate it.'
  return event.retryable ? 'Check GitHub availability, then retry this failure.' :
    'Check the registered issue and GitHub permissions.'
}

function validEvent(event, previous) {
  if (!event || !validTime(event.time) || previous && event.time < previous.time) return false
  if (event.outcome === 'started') {
    return !previous || previous.outcome==='succeeded' ||
      previous.outcome==='retry_granted' && event.time >= (previous.nextAttempt ?? 0) ||
      previous.outcome === 'waiting' && event.time >= previous.nextAttempt
  }
  if (event.outcome === 'retry_granted') return canGrantRetry(previous) &&
    event.failureId === previous.failureId &&
    event.nextAttempt === previous.nextAttempt
  if (previous?.outcome !== 'started') return false
  if (event.outcome === 'succeeded') return true
  const validReason = typeof event.reason === 'string' && /^[a-z][a-z_]*$/.test(event.reason)
  if (event.outcome === 'blocked') return validReason &&
    (event.nextAttempt===undefined || validTime(event.nextAttempt) && event.nextAttempt>event.time) &&
    /^[a-f0-9]{64}$/.test(event.failureId) && typeof event.retryable === 'boolean'
  return event.outcome === 'waiting' && validReason &&
    validTime(event.nextAttempt) && event.nextAttempt > event.time
}

// New journals isolate each operation's directory entries so unrelated
// ticks cannot invalidate the persisted continuity check. Keep existing flat
// histories in place and validate them through the original full reader.
function journalDirectory(store,scope,create=false) {
  const directory=join(store.root,journalPrefix(scope)+'events')
  const stat=lstatSync(directory,{throwIfNoEntry:false})
  if (stat) {
    requireInput(stat.isDirectory(),'Invalid recovery directory.','invalid_recovery')
    return directory
  }
  if (!create || lstatSync(cursorPath(store,scope),{throwIfNoEntry:false}) ||
      lstatSync(join(store.root,journalPath(scope,0)),{throwIfNoEntry:false})) return store.root
  mkdirSync(directory,{recursive:true,mode:0o700})
  return directory
}

// Revalidate the full chain once after a supervisor restart. An in-place edit
// of an earlier file need not change the directory timestamps.
const supervisorInstance=process.env.EW_RECOVERY_SUPERVISOR ?? randomUUID()

function directoryVersion(directory) {
  const {dev,ino,mtimeNs,ctimeNs}=lstatSync(directory,{bigint:true})
  return [dev,ino,mtimeNs,ctimeNs].join('-')
}

export function readRecovery(store, scope) {
  return replay(store,scope,recoveryCursor(store,scope))
}

function replay(store,scope,cursor) {
  const events = []
  let delays
  const invalid = 'Invalid recovery history. Restore the saved operation before resuming.'
  const prefix = journalPrefix(scope)
  const directory=journalDirectory(store,scope)
  const count = readdirSync(directory).filter(name=>name.startsWith(prefix) && name.endsWith('.json')).length
  requireInput(!cursor || cursor.index<=count,'Missing recovery history.','invalid_recovery')
  for (let index = 0; index < count; index++) {
    const file = join(directory, journalPath(scope, index))
    const stat = lstatSync(file, {throwIfNoEntry: false})
    requireInput(stat?.isFile(), invalid, 'invalid_recovery')
    let record
    try {
      const bytes=readFileSync(file)
      // Publication can stop between appending an event and replacing the
      // cursor. Verify the referenced event, then validate any later events.
      if (cursor?.index===index+1 && (cursor.digest!==undefined || directory!==store.root))
        requireInput(digest(bytes)===cursor.digest,'Changed indexed recovery event.','invalid_recovery')
      record = JSON.parse(bytes)
    } catch (error) {
      if (error instanceof SyntaxError) requireInput(false, invalid, 'invalid_recovery')
      throw error
    }
    requireInput(record?.version === 1 && JSON.stringify(record.scope) === JSON.stringify(scope) &&
      record.index === index && validEvent(record.event, events.at(-1)), invalid, 'invalid_recovery')
    if (index && record.delaysSeconds!==undefined)
      requireInput(JSON.stringify(record.delaysSeconds)===JSON.stringify(delays),invalid,'invalid_recovery')
    if (!index) {
      requireInput(Array.isArray(record.delaysSeconds), invalid, 'invalid_recovery')
      delays = externalRetryDelays({version: 1, delaysSeconds: record.delaysSeconds},0)
    }
    events.push(record.event)
  }
  let attempts = 0
  for (const event of events) {
    if (event.outcome==='started') attempts++
    else if (['succeeded','retry_granted'].includes(event.outcome)) attempts=0
  }
  return {events, delays, attempts}
}

function cursorPath(store,scope) {
  return join(store.root,'.'+journalPrefix(scope)+'latest')
}

function recoveryCursor(store,scope) {
  const path=cursorPath(store,scope)
  const stat=lstatSync(path,{throwIfNoEntry:false})
  let cursor
  if (stat) {
    requireInput(stat.isFile(),'Invalid recovery cursor.','invalid_recovery')
    try { cursor=JSON.parse(readFileSync(path,'utf8')) }
    catch (error) {
      if (error instanceof SyntaxError) requireInput(false,'Invalid recovery cursor.','invalid_recovery')
      throw error
    }
    requireInput(Number.isSafeInteger(cursor?.index) && cursor.index>0,'Invalid recovery cursor.','invalid_recovery')
  }
  return cursor
}

function readCursor(store,scope,statusOnly=false) {
  const cursor=recoveryCursor(store,scope)
  const directory=journalDirectory(store,scope)
  // MCP can read a clean summary across processes. Dispatch still requires
  // full validation after a supervisor restart.
  if (cursor && directory!==store.root && (statusOnly || cursor.supervisor===supervisorInstance) &&
      cursor.directoryVersion===directoryVersion(directory)) {
    const file=join(directory,journalPath(scope,cursor.index-1))
    requireInput(lstatSync(file,{throwIfNoEntry:false})?.isFile(),'Missing recovery event.','invalid_recovery')
    const bytes=readFileSync(file)
    requireInput(digest(bytes)===cursor.digest,'Changed indexed recovery event.','invalid_recovery')
    const record=JSON.parse(bytes)
    requireInput(record.version===1 && record.index===cursor.index-1 &&
      JSON.stringify(record.scope)===JSON.stringify(scope) &&
      Number.isSafeInteger(record.attempts) && record.attempts>=0 && validTime(record.event?.time),
      'Invalid indexed recovery event.','invalid_recovery')
    // Directory timestamps can miss same-tick deletions or in-place edits.
    // Replay non-success histories before allowing recovery to dispatch.
    if (typeof record.hasFailures==='boolean' && (statusOnly || record.event.outcome==='succeeded')) return {
      index:cursor.index,last:record.event,attempts:record.attempts,hasFailures:record.hasFailures,
      delays:externalRetryDelays({version:1,delaysSeconds:record.delaysSeconds},0)}
  }
  if (statusOnly) return null
  const history=replay(store,scope,cursor)
  return {index:history.events.length,last:history.events.at(-1),delays:history.delays,
    attempts:history.attempts,hasFailures:history.events.some(event=>event.reason)}
}

export function recordRecovery(store, scope, history, event, settings) {
  const index=history.index ?? history.events.length
  const previous=history.last ?? history.events?.at(-1)
  requireInput(validEvent(event,previous),'Invalid recovery transition.','invalid_recovery')
  const delaysSeconds=history.delays ?? externalRetryDelays(settings,event.time)
  const attempts=event.outcome==='started' ? history.attempts+1 :
    ['succeeded','retry_granted'].includes(event.outcome) ? 0 : history.attempts
  const hasFailures=Boolean(event.reason) || (history.hasFailures ?? history.events.some(item=>item.reason))
  const record={version:1,index,scope,event,delaysSeconds,attempts,hasFailures}
  const directory=journalDirectory(store,scope,true)
  const bytes=JSON.stringify(record)
  requireInput(publish(directory,journalPath(scope,index),bytes),
    'Recovery history advanced. Refresh the operation before retrying.','stale_revision')
  const path=cursorPath(store,scope)
  const temporary=path+'.'+randomUUID()
  try {
    const cursor={index:index+1,digest:digest(bytes),supervisor:supervisorInstance,
      directoryVersion:directoryVersion(directory)}
    writeFileSync(temporary,JSON.stringify(cursor),{flag:'wx',mode:0o600,flush:true})
    renameSync(temporary,path)
  } finally {
    try { unlinkSync(temporary) } catch (error) { if (error.code!=='ENOENT') throw error }
  }
  return {index:index+1,last:event,delays:delaysSeconds,attempts,hasFailures}
}

export class ExternalRecovery extends Error {
  constructor(event,scope) {
    super(event.outcome === 'waiting' ? 'Waiting to retry the GitHub read.' :
      'The GitHub read is blocked. Check access and the tracker connection before retrying.')
    this.event = event
    this.scope = scope
  }
}

const networkErrors = new Set(['EAI_AGAIN', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENETUNREACH'])

const transportDiagnostic = /\b(?:unexpected disconnect|remote end hung up unexpectedly|unexpected EOF|empty reply from server|i\/o timeout|connection (?:reset by peer|timed out|refused)|temporary failure in name resolution|could not resolve host|error connecting to api\.github\.com|failed to connect to [^\s]+ port \d+|network is unreachable|tls handshake timeout)\b/i

// Date.parse also accepts signed numbers, ISO dates and normalized invalid
// calendar days. Only accept a round trip through an HTTP wire format.
function retryDeadline(value,now) {
  if (!value) return
  if (/^\d+$/.test(value)) return now+Number(value)*1000
  const legacy=/^([A-Za-z]+), (\d{2})-([A-Za-z]{3})-(\d{2}) (\d{2}:\d{2}:\d{2}) GMT$/.exec(value)
  const ascii=/^([A-Za-z]{3}) ([A-Za-z]{3}) ( [1-9]|\d{2}) (\d{2}:\d{2}:\d{2}) (\d{4})$/.exec(value)
  let canonical=value
  if (legacy) {
    const current=new Date(now).getUTCFullYear()
    let year=Math.floor(current/100)*100+Number(legacy[4])
    if (year>current+50) year-=100
    canonical=legacy[1].slice(0,3)+', '+legacy[2]+' '+legacy[3]+' '+year+' '+legacy[5]+' GMT'
  } else if (ascii) {
    canonical=ascii[1]+', '+ascii[3].replace(' ','0')+' '+ascii[2]+' '+ascii[5]+' '+ascii[4]+' GMT'
  }
  const date=new Date(canonical)
  if (!validTime(date.getTime()) || date.toUTCString()!==canonical) return
  if (legacy && legacy[1]!==['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][date.getUTCDay()]) return
  if (ascii && ascii[3].startsWith('0')) return
  return date.getTime()
}

function githubFailure(error, now) {
  const http = String(error.stderr ?? '').match(/(?:\(HTTP |returned error: )(\d{3})/)
  const response = String(error.stdout ?? '').match(/^HTTP\/\S+ (\d{3})[^\r\n]*\r?\n((?:[^\r\n]+\r?\n)*)\r?\n/)
  const status = Number(response?.[1] ?? http?.[1])
  const headers = new Map((response?.[2] ?? '').split(/\r?\n/).map(line => {
    const colon = line.indexOf(':')
    return [line.slice(0, colon).toLowerCase(), line.slice(colon+1).trim()]
  }))
  const retryAfter = retryDeadline(headers.get('retry-after'),now)
  const limited = status === 429 || status === 403 &&
    (validTime(retryAfter) || headers.get('x-ratelimit-remaining') === '0')
  const reset = limited && /^\d+$/.test(headers.get('x-ratelimit-reset') ?? '') ?
    Number(headers.get('x-ratelimit-reset'))*1000 : 0
  const deadline = Math.max(validTime(retryAfter) ? retryAfter : 0, validTime(reset) ? reset : 0)
  if (limited) return {reason:'rate_limited', transient:true, deadline}
  if (status >= 500 || status === 408) return {reason:'service_unavailable', transient:true, deadline}
  if (!status && (networkErrors.has(error.code) || transportDiagnostic.test(String(error.stderr ?? ''))))
    return {reason:'network_failure', transient:true, deadline}
  return {reason:status === 403 || status === 401 ? 'access_denied' : 'read_failed'}
}

export function runExternalRead(store, scope, settings, read, clock = Date.now, operation, classify = githubFailure) {
  let history = readCursor(store,scope)
  let last = history.last
  const record = event => {
    history = recordRecovery(store,scope,history,event,settings)
    last = event
  }
  const concludeFailure = ({reason,transient,deadline = 0}) => {
    const time = Math.max(clock(), last.time)
    const delay = history.delays[history.attempts-1]
    const nextAttempt = Math.max(time + delay*1000, deadline)
    record(transient && validTime(nextAttempt) ?
      {outcome:'waiting',time,reason,nextAttempt} :
      {outcome:'blocked',time,reason,failureId:digest(JSON.stringify([scope,history.index])),retryable:Boolean(transient) || reason==='access_denied',...(deadline > time && {nextAttempt:deadline})})
  }
  if (last?.outcome === 'started')
    concludeFailure({reason:'interrupted_read',transient:true})
  if (last?.outcome === 'retry_granted' && last.nextAttempt > clock())
    throw new ExternalRecovery({...last,outcome:'waiting'},scope)
  if (last?.outcome === 'blocked' || last?.outcome === 'waiting' && last.nextAttempt > clock())
    throw new ExternalRecovery(last,scope)
  record({outcome:'started',time:Math.max(clock(), last?.time ?? 0),...(operation && {operation})})
  let result
  try {
    result = read()
  } catch (error) {
    concludeFailure(classify(error,clock()))
    if (!last.retryable && last.outcome === 'blocked' && error instanceof Error && error.code === 'issue_rejected')
      throw error
    throw new ExternalRecovery(last,scope)
  }
  record({outcome:'succeeded',time:Math.max(clock(),last.time)})
  return result
}

export function intakeReadScope(config,entry,operation='verify_issue') {
  return [config.projectId,entry.request.missionId,entry.previous,'intake',operation]
}

export function activeIntakeScope(store,config,entry) {
  if (entry.request.requiresPreparation) {
    const scope=intakeReadScope(config,entry,'readiness')
    const last=readRecovery(store,scope).events.at(-1)
    if (last && last.outcome!=='succeeded') return scope
  }
  return intakeReadScope(config,entry)
}


// gh api --paginate --slurp --include places each header block inside
// the outer array, after its opening bracket or a new line's comma.
const pageHeaders = /(^\[|^,)(HTTP\/\S+ (\d{3})[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n)/gm

// Only explicitly recognized read forms are eligible. The publisher's
// mutation and reconciliation code keeps ownership of all writes.
export function githubReadExecutor(execute,recover) {
  return (bin,args,options) => {
    const call = command => execute(bin,command,options)
    if (bin === 'git' && (args.includes('ls-remote') || args.includes('fetch') && args.includes('--no-tags')))
      return recover(digest(JSON.stringify([bin,args])),()=>call(args),args.includes('fetch')?'fetch_commit':'read_branch')
    if (bin !== 'gh') return call(args)
    const simpleApi = args[0] === 'api' && !args.some(arg =>
      ['graphql','-X','--method','-F','--field','-f','--raw-field','--input'].includes(arg) ||
      /^(?:-[XfF].|--(?:method|field|raw-field|input)=)/.test(arg))
    const graphql = args[0] === 'api' && args[1] === 'graphql' &&
      args.some(arg=>/^query=\s*query\s*(?:[(\w{])/.test(arg)) &&
      !args.some(arg=>/(?:^query=|[}\s])mutation\b/.test(arg))
    const pulls = args[0] === 'pr' && ['view','list','checks'].includes(args[1])
    if (!simpleApi && !graphql && !pulls) return call(args)
    let expected
    const result = recover(digest(JSON.stringify(args)),()=>{
      const pages = args.includes('--paginate') && args.includes('--slurp')
      const included = (simpleApi || graphql) && (pages || !args.includes('--paginate'))
      try {
        const result = call(included ? [...args,'--include'] : args)
        if (!included) return result
        if (pages) return result.replace(pageHeaders,'$1')
        return result.replace(/^HTTP\/\S+ \d{3}[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n/,'')
      } catch (error) {
        if (included && pages) {
          // A transport error can leave only earlier successful pages.
          // Never classify it using their status or rate-limit headers.
          for (const [, ,headers,status] of String(error.stdout ?? '').matchAll(pageHeaders))
            if (Number(status)>=400) error.stdout=headers
        }
        if (args[1] === 'checks' && [1,8].includes(error.status) && !/\(HTTP \d{3}\)/.test(error.stderr ?? '') &&
            (error.stdout?.trim() || /no required checks reported/.test(error.stderr ?? '')) ||
            args[0] === 'api' && /Branch not protected \(HTTP 404\)/.test(error.stderr ?? '')) {
          expected = error
          return null
        }
        throw error
      }
    },pulls ? 'pr_'+args[1] : graphql ? 'github_graphql' :
      args.some(arg=>arg.includes('/pulls')) ? 'read_pull_request' :
      args.some(arg=>arg.includes('/branches/')) ? 'read_branch' :
      args.some(arg=>arg.includes('/issues/')) ? 'read_issue' :
      args.includes('user') ? 'read_account' : 'read_repository')
    if (expected) throw expected
    return result
  }
}


function* missionScopes(store,mission) {
  for (const entry of readdirSync(store.root)) {
    if (!entry.startsWith('recovery-'+mission.projectId+'-'+mission.startedRevision+'-')) continue
    const nested=entry.endsWith('-events')
    if (!nested && !entry.endsWith('-0.json')) continue
    const directory=nested ? join(store.root,entry) : store.root
    if (nested && !lstatSync(directory,{throwIfNoEntry:false})?.isDirectory()) continue
    const name=nested ? entry.slice(0,-6)+'0.json' : entry
    const path=join(directory,name)
    // A malformed unrelated file cannot suppress another mission's status.
    if (!lstatSync(path,{throwIfNoEntry:false})?.isFile()) continue
    let record
    try { record = JSON.parse(readFileSync(path,'utf8')) }
    catch (error) {
      if (error instanceof SyntaxError || error.code==='ENOENT') continue
      throw error
    }
    const scope = record?.scope
    if (scope?.[0] !== mission.projectId || scope?.[1] !== mission.startedRevision ||
        name !== journalPath(scope,0)) continue
    yield scope
  }
}

// Only a proven orphan needs this scan. The process may have exited after
// publishing a wait but before it could copy that outcome into its job.
export function interruptedWait(store,mission,revision) {
  for (const scope of missionScopes(store,mission)) {
    if (scope[2]!==revision || scope[3]!==mission.stage) continue
    const last=readRecovery(store,scope).events.at(-1)
    if (last?.outcome==='blocked' || last?.outcome==='waiting' && last.nextAttempt>Date.now())
      return {scope,event:last}
  }
}

export function operationName(events) {
  const name=events.findLast(event=>event.outcome==='started')?.operation
  return ['fetch_commit','read_branch','pr_view','pr_list','pr_checks','github_graphql','read_pull_request',
    'read_issue','read_account','read_repository','reconcile_push','reconcile_pr','ci_infrastructure'].includes(name) ? name : 'github_read'
}

export function missionExternalHistory(store,mission) {
  const operations = []
  for (const scope of missionScopes(store,mission)) {
    try {
      if (readCursor(store,scope,true)?.hasFailures===false) continue
    } catch (error) {
      // A damaged index must not hide intact failure evidence.
      if (!['invalid_recovery','invalid_input','ENOENT'].includes(error.code)) throw error
    }
    try {
      const history = replay(store,scope,null)
      if (history.events.some(event=>event.reason)) operations.push({
        revision:scope[2],stage:scope[3],category:'external_api',operation:operationName(history.events),
        ...(/^[0-9a-f]{64}$/.test(scope[4]) && {operationId:scope[4]}),history:publicHistory(history.events),
      })
    } catch (error) {
      if (!(error instanceof Error) || !['invalid_recovery','invalid_input'].includes(error.code)) throw error
    }
  }
  return operations.sort((a,b)=>a.history[0].time-b.history[0].time)
}

export function publicHistory(events) {
  return events.map(({outcome,time,reason,nextAttempt,failureId,retryable})=>
    ({outcome,time,reason,nextAttempt,failureId,retryable}))
}

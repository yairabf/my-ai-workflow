import { requireNativeIntake } from './external-restriction.mjs'
import {isDirectPi, privatePi} from './pi-runtime.mjs'
import { approvalChoices, manualPlanAction, withApprovalLock } from './approval-settings.mjs'
import { completion } from './lifecycle.mjs'
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { activeMissions, changeMission, identity } from './controller.mjs'
import { join } from 'node:path'
import { digest, InputError, normalizeMarkdown, publish } from './store.mjs'

const invalid = message => new InputError(message, 'invalid_input')
const rejected = () => new InputError('Issue creation was rejected without creating an issue. Correct the tracker or request and submit with a new request identifier.', 'issue_creation_rejected')
const blocked = () => new InputError('Issue creation outcome uncertain. Reconcile the original request on the registered tracker before retrying; do not create a replacement issue.', 'issue_creation_uncertain')

export function registeredGh(config, ...args) {
  if (config.adapter === 'direct-docker-planning-fixture') {
    if (args[0] !== 'api' || args[1] !== 'repos/' + config.repository) throw new Error('Unsupported fixture lookup.')
    return JSON.stringify({id:0,full_name:config.repository})
  }
  if (isDirectPi(config))
    return execFileSync('gh',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']})
  return execFileSync('docker', ['exec', config.writer, 'gh', ...args], {
    encoding:'utf8', stdio:['ignore','pipe','pipe'], maxBuffer:32*1024*1024,
  })
}

export class IssueCreationRejected extends Error {}

export function registeredTracker(config) {
  const api = (...args) => JSON.parse(registeredGh(config, 'api', ...args))
  const repository = 'repos/'+config.repository
  const endpoint = repository+'/issues'
  const issueRead = privatePi(config) ? endpoint => {
    const output = registeredGh(config,'api',endpoint,'--hostname','github.com','--include')
    const separator = /^HTTP\/\S+ \d{3}[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n/.exec(output)
    return JSON.parse(separator ? output.slice(separator[0].length) : output)
  } : endpoint => api(endpoint,'--hostname','github.com')
  const verify = () => {
    const project = issueRead(repository)
    if (!Number.isSafeInteger(project?.id) || typeof project.full_name!=='string')
      throw new Error('Tracker repository lookup was incomplete.')
    if (project.id !== config.projectId || project.full_name?.toLowerCase() !== config.repository)
      throw new InputError('Registered GitHub repository identity changed.','repository_changed')
  }
  function postIssue(title,body) {
    try {
      return JSON.parse(execFileSync('docker', ['exec','-i',config.writer,'gh','api',endpoint,
        '--hostname','github.com','--method','POST','--input','-'], {
        input:JSON.stringify({title,body}), encoding:'utf8', stdio:['pipe','pipe','pipe'], maxBuffer:32*1024*1024,
      })).number
    } catch (error) {
      if (error.pid === 0 && error.status === null && error.signal === null &&
          ['E2BIG','ENOENT','EACCES','ENOEXEC','ENOTDIR','ENOMEM','EAGAIN','EMFILE','ENFILE'].includes(error.code))
        throw new IssueCreationRejected('Tracker process could not start.')
      if (/^gh: .*\(HTTP (400|401|403|404|410|422)\)\s*$/m.test(String(error.stderr)))
        throw new IssueCreationRejected('Tracker rejected issue creation.')
      throw error
    }
  }
  return {
    verifyIssue(number) {
      if (config.adapter==='direct-docker-planning-fixture') {
        if (config.repository==='example/demo' && number===7) return
        throw new InputError('Unknown fixture issue.','issue_rejected')
      }
      verify()
      let issue
      try { issue=issueRead(endpoint+'/'+number) }
      catch (error) {
        if (/\(HTTP (404|410)\)/.test(String(error.stderr))) throw new InputError('Issue unavailable in the registered repository.','issue_rejected')
        throw error
      }
      if (issue.pull_request || issue.number!==number ||
          issue.html_url?.toLowerCase()!=='https://github.com/'+config.repository+'/issues/'+number)
        throw new InputError('The registered tracker could not verify this issue.','issue_rejected')
    },
    prepareCreate() {
      verify()
      return postIssue
    },
    create(title,body) {
      verify()
      return postIssue(title,body)
    },
    find(marker) {
      verify()
      return api(endpoint+'?state=all&per_page=100','--hostname','github.com','--paginate','--slurp').flat()
        .filter(issue=>!issue.pull_request && issue.body?.split('\n').includes(marker)).map(issue=>issue.number)
    },
  }
}

function createTaskIssue(store, args, previous, tracker, id, text) {
  const name = 'create-'+id+'.json', path = join(store.root,name)
  const fingerprint = digest(JSON.stringify([text,args.conversationId ?? null]))
  if (existsSync(join(store.root,name+'.rejected'))) throw rejected()
  let create
  if (!existsSync(path)) {
    try { create=tracker.prepareCreate ? tracker.prepareCreate() : tracker.create.bind(tracker) }
    catch (error) {
      if (error.code!=='repository_changed') throw error
      publish(store.root,name+'.rejected',JSON.stringify({reason:error.message}))
      throw rejected()
    }
  }
  const first = create && publish(store.root,name,JSON.stringify({fingerprint,previous}))
  const saved = JSON.parse(readFileSync(path,'utf8'))
  if (saved.fingerprint !== fingerprint) throw invalid('Conflicting reuse of start request identifier.')
  if (existsSync(join(store.root,name+'.rejected'))) throw rejected()
  const receipt = name+'.issue'
  if (existsSync(join(store.root,receipt))) return {issue:JSON.parse(readFileSync(join(store.root,receipt),'utf8')),previous:saved.previous}
  const marker = '<!-- ew-start:'+id+' -->'
  let issue
  try {
    if (first) issue = create(Array.from(text.trim().split('\n')[0]).slice(0,120).join(''),text+'\n\n'+marker)
    else {
      const matches = tracker.find(marker)
      if (matches.length === 1) issue = matches[0]
    }
  } catch (error) {
    if (first && error instanceof IssueCreationRejected) {
      publish(store.root,name+'.rejected',JSON.stringify({reason:error.message}))
      throw rejected()
    }
    throw blocked()
  }
  if (!Number.isSafeInteger(issue) || issue < 1) throw blocked()
  publish(store.root,receipt,JSON.stringify(issue))
  if (JSON.parse(readFileSync(join(store.root,receipt),'utf8')) !== issue) throw blocked()
  return {issue,previous:saved.previous}
}

function reserveRequest(store,args,id,text) {
  const name = 'request-'+id+'.json'
  const fingerprint = digest(JSON.stringify([args.issue ?? null,text,args.conversationId ?? null]))
  if (args.issue === undefined && existsSync(join(store.root,'start-'+id+'.json')) && !existsSync(join(store.root,'create-'+id+'.json')))
    throw invalid('Conflicting reuse of start request identifier.')
  if (args.issue !== undefined && existsSync(join(store.root,'create-'+id+'.json')))
    throw invalid('Conflicting reuse of start request identifier.')
  publish(store.root,name,JSON.stringify(fingerprint))
  if (JSON.parse(readFileSync(join(store.root,name),'utf8')) !== fingerprint)
    throw invalid('Conflicting reuse of start request identifier.')
}

export function startRecords(store, id) {
  return readdirSync(store.root).filter(name => /^start-[0-9a-f]{64}(?:-\d+)?\.json$/.test(name) &&
    (!id || name === 'start-'+id+'.json' || name.startsWith('start-'+id+'-')))
    .map(name => JSON.parse(readFileSync(join(store.root,name),'utf8')))
}

function replayRequest(store,id,args,text) {
  const revisions = store.revisions()
  for (const saved of startRecords(store,id)) {
    const revision = saved.previous + 1
    if (revisions.includes(revision) && store.read(revision).request === saved.submission) {
      const mission = store.read(revision).mission
      const key = identity(mission.repository,args.issue ?? mission.number,mission.projectId)
      if (saved.fingerprint !== digest(JSON.stringify([key,text,args.conversationId ?? null])))
        throw invalid('Conflicting reuse of start request identifier.')
      return {revision,replay:true}
    }
  }
}

function admit(store,id,previous,plain,request) {
  const latest = store.revisions()[0] ?? 0
  const failed = request => existsSync(join(store.root,'create-'+request+'.json.rejected')) || existsSync(join(store.root,'intake-'+request+'.rejected'))
  if (failed(id)) throw rejected()
  let slot = 0, name, path
  while (true) {
    name = 'admission-'+latest+(slot ? '-'+slot : '')+'.json'
    path = join(store.root,name)
    if (!existsSync(path)) break
    const saved = JSON.parse(readFileSync(path,'utf8'))
    if (saved.id === id) return request ? true : latest
    if (!failed(saved.id)) {
      if (request) throw new InputError('Another start owns project admission. Resume the original request.', 'active_mission')
      break
    }
    slot++
  }
  if (latest && !completion(store,store.read(latest).mission))
    throw new InputError(plain ? 'Refresh the mission revision and finish the active mission before creating an issue.' :
      'A mission is already active. Run status to resume it.', 'active_mission')
  if (previous !== latest) throw new InputError('State advanced. Run status before trying again.', 'stale_revision')
  // Older controllers may have left an issue intent without an admission record.
  const intents = readdirSync(store.root).filter(name => /^create-[0-9a-f]{64}\.json$/.test(name))
    .filter(name => !existsSync(join(store.root,name+'.rejected')) && JSON.parse(readFileSync(join(store.root,name),'utf8')).previous === latest)
  if (intents.some(name => name !== 'create-'+id+'.json'))
    throw new InputError('Another start owns project admission. Resume the original request.', request ? 'active_mission' : 'admission_pending')
  const first = publish(store.root,name,JSON.stringify({id,previous:latest,...(request && {request})}))
  const saved = JSON.parse(readFileSync(path,'utf8'))
  if (saved.id !== id) throw new InputError('Another start owns project admission. Resume the original request.', request ? 'active_mission' : 'admission_pending')
  return request ? !first : saved.previous
}

function submitRequest(store, key, args, previous, id, text) {
  const fingerprint = digest(JSON.stringify([key,text,args.conversationId ?? null]))
  const requested = {fingerprint,previous,submission:digest(JSON.stringify(['submit',key,text])),conversationId:args.conversationId ?? null}
  const revisions = store.revisions()
  const replay = replayRequest(store,id,args,text)
  if (replay) return replay
  const latest = revisions[0] ?? 0
  if (previous !== latest) throw new InputError('State advanced. Run status before trying again.', 'stale_revision')
  if (latest && !completion(store, store.read(latest).mission))
    throw new InputError('A mission is already active. Run status to resume it.', 'active_mission')
  // Publish an attempt before acceptance so a crash after the mission commit
  // cannot lose the request association. Rejected attempts do not bind retries.
  publish(store.root,'start-'+id+'-'+previous+'.json',JSON.stringify(requested))
  return changeMission(store,'submit',[key,text],previous,true)
}

function prepare(config, store, args, previous) {
  if (!Number.isSafeInteger(previous) || previous < 0 || previous >= Number.MAX_SAFE_INTEGER)
    throw invalid('Invalid expected revision.')
  const text = normalizeMarkdown(args.markdown)
  const valid = value => typeof value === 'string' && value.trim() && value.length <= 512
  if (!valid(args.requestId) || (args.conversationId !== undefined && !valid(args.conversationId)))
    throw invalid('Invalid request or conversation identifier.')
  if (text.includes('\0') || (args.issue === undefined && (text.length > 65000 || /^<!-- ew-start:/m.test(text))))
    throw invalid('Invalid task text for issue submission.')
  if (args.issue !== undefined) identity(config.repository,args.issue,config.projectId)
  const id = digest(JSON.stringify([config.projectId,args.requestId]))
  reserveRequest(store,args,id,text)
  const replay = replayRequest(store,id,args,text)
  return {id,text,replay}
}

export function admissions(store, config) {
  return readdirSync(store.root).filter(name=>/^(?:concurrent-)?admission-\d+(?:-\d+)?\.json$/.test(name))
    .map(name=>JSON.parse(readFileSync(join(store.root,name),'utf8')))
    .map(record=>{
      if (record.request) return record
      const path=join(store.root,'admitted-request-'+record.id+'.json')
      return existsSync(path) ? {...record,request:JSON.parse(readFileSync(path,'utf8'))} : record
    })
    .filter(record=>record.request?.projectId === config.projectId && record.request.repository === config.repository)
}

export function intakePending(store, entry) {
  if (existsSync(join(store.root,'intake-'+entry.id+'.rejected')) ||
      existsSync(join(store.root,'create-'+entry.id+'.json.rejected'))) return false
  return !startRecords(store, entry.id).some(attempt =>
    store.revisions().includes(attempt.previous+1) &&
    store.readMetadata(attempt.previous+1).request === attempt.submission)
}

function concurrentAdmission(config, store, request, id) {
  for (;;) {
    const records = admissions(store, config)
    const existing = records.find(entry => entry.id === id)
    if (existing) return {record:existing,replay:true}
    if (activeMissions(store, config).some(({mission}) => mission.number === request.issue) ||
        records.some(entry => entry.request.issue === request.issue && intakePending(store, entry))) {
      throw new InputError('This ticket already has an active mission. Run status to resume it.', 'active_mission')
    }
    const sequence = Math.max(0, ...records.map(entry => entry.sequence ?? 0)) + 1
    if (!Number.isSafeInteger(sequence)) throw invalid('Admission capacity exceeded.')
    const previous = store.revisions()[0] ?? 0
    const record = {id,previous,request,sequence}
    if (publish(store.root, 'concurrent-admission-'+sequence+'.json', JSON.stringify(record)))
      return {record,replay:false}
  }
}

export function reserveMission(config,store,args,previous) {
  requireNativeIntake(store)
  const {id,text,replay} = prepare(config,store,args,previous)
  if (replay) return replay
  const existing=admissions(store,config).find(entry=>entry.id===id)
  if (existing) return {record:existing,replay:true}
  const request = {...(config.projectRoot && {requiresPreparation:true}),projectId:config.projectId,repository:config.repository,missionId:'m-'+id,requestId:args.requestId,
    markdown:text,issue:args.issue,conversationId:args.conversationId,acceptedAt:new Date().toISOString()}
  if (privatePi(config)) {
    if (args.issue === undefined) throw invalid('Private planning requires an existing issue.')
    return concurrentAdmission(config,store,request,id)
  }
  let wasReserved
  try {
    wasReserved = admit(store,id,previous,args.issue === undefined,request)
  } catch (error) {
    const committed=replayRequest(store,id,args,text)
    if (committed) return committed
    throw error
  }
  // Upgrade an interrupted legacy reservation without replacing its immutable slot.
  let record = admissions(store,config).find(entry=>entry.id===id)
  if (!record) {
    publish(store.root,'admitted-request-'+id+'.json',JSON.stringify(request))
    record = admissions(store,config).find(entry=>entry.id===id)
  }
  return {record,replay:wasReserved}
}

export function startMission(config, store, args, previous, tracker) {
  requireNativeIntake(store)
  const {id,text,replay} = prepare(config,store,args,previous)
  if (replay) return replay
  if (privatePi(config)) {
    const arrival = reserveMission(config,store,args,previous)
    if (!arrival.record) return arrival
    const key = identity(config.repository,args.issue,config.projectId)
    const fingerprint = digest(JSON.stringify([key,text,args.conversationId ?? null]))
    return withApprovalLock(store,config.repository,() => {
      if (approvalChoices(store,config.repository,config.projectId).plan)
        throw new InputError(manualPlanAction,'preparation_required')
      const beforeSave = (revision,submission) => {
        const attempt = {fingerprint,previous:revision-1,submission,conversationId:args.conversationId ?? null}
        const name = 'start-'+id+'-'+attempt.previous+'.json'
        if (!publish(store.root,name,JSON.stringify(attempt)) &&
            JSON.parse(readFileSync(join(store.root,name),'utf8')).submission !== submission) throw invalid('Conflicting start attempt.')
      }
      return changeMission(store,'submit',[key,text],arrival.record.previous,true,undefined,{admission:id,beforeSave})
    },config.projectId)
  }
  let admitted
  try { admitted=admit(store,id,previous,args.issue===undefined) }
  catch (error) {
    const committed=replayRequest(store,id,args,text)
    if (committed) return committed
    throw error
  }
  const created = args.issue === undefined ? createTaskIssue(store,args,admitted,tracker,id,text) : null
  if (created && created.previous !== admitted) throw blocked()
  const key = identity(config.repository, created?.issue ?? args.issue, config.projectId)
  const submit = () => submitRequest(store,key,args,admitted,id,text)
  if (!isDirectPi(config)) return submit()
  return withApprovalLock(store,config.repository,() => {
    if (approvalChoices(store,config.repository,config.projectId).plan)
      throw new InputError(manualPlanAction,'preparation_required')
    return submit()
  },config.projectId)
}

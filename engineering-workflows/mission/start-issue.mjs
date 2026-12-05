import { completion } from './lifecycle.mjs'
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { changeMission, identity } from './controller.mjs'
import { join } from 'node:path'
import { digest, InputError, normalizeMarkdown, publish } from './store.mjs'

const invalid = message => new InputError(message, 'invalid_input')
const blocked = () => new InputError('Issue creation outcome uncertain. Reconcile the original request on the registered tracker before retrying; do not create a replacement issue.', 'issue_creation_uncertain')

export function registeredTracker(config) {
  const api = (...args) => JSON.parse(execFileSync('docker', ['exec', config.writer, 'gh', 'api', ...args], {
    encoding:'utf8', stdio:['ignore','pipe','pipe'], maxBuffer:32*1024*1024,
  }))
  const repository = 'repos/'+config.repository
  const endpoint = repository+'/issues'
  const verify = () => {
    const project = api(repository,'--hostname','github.com')
    if (project.id !== config.projectId || project.full_name?.toLowerCase() !== config.repository)
      throw invalid('Registered GitHub repository identity changed.')
  }
  return {
    create(title, body) { verify(); return api(endpoint,'--hostname','github.com','--method','POST','-f','title='+title,'-f','body='+body).number },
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
  if (!existsSync(path)) {
    const latest = store.revisions()[0] ?? 0
    if (latest !== previous || (latest && !completion(store, store.read(latest).mission)))
      throw invalid('Refresh the mission revision and finish the active mission before creating an issue.')
    if (existsSync(join(store.root,'start-'+id+'.json'))) throw invalid('Conflicting reuse of start request identifier.')
  }
  const first = publish(store.root,name,JSON.stringify({fingerprint,previous}))
  const saved = JSON.parse(readFileSync(path,'utf8'))
  if (saved.fingerprint !== fingerprint) throw invalid('Conflicting reuse of start request identifier.')
  const receipt = name+'.issue'
  if (existsSync(join(store.root,receipt))) return {issue:JSON.parse(readFileSync(join(store.root,receipt),'utf8')),previous:saved.previous}
  const marker = '<!-- ew-start:'+id+' -->'
  let issue
  try {
    if (first) issue = tracker.create(text.trim().split('\n')[0].slice(0,120),text+'\n\n'+marker)
    else {
      const matches = tracker.find(marker)
      if (matches.length === 1) issue = matches[0]
    }
  } catch { throw blocked() }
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

function submitRequest(store, key, args, previous, id, text) {
  const fingerprint = digest(JSON.stringify([key,text,args.conversationId ?? null]))
  const requested = {fingerprint,previous,submission:digest(JSON.stringify(['submit',key,text])),conversationId:args.conversationId ?? null}
  const records = startRecords(store,id)
  const revisions = store.revisions()
  for (const saved of records) {
    if (saved.fingerprint !== fingerprint) throw invalid('Conflicting reuse of start request identifier.')
    const revision = saved.previous + 1
    if (revisions.includes(revision) && store.read(revision).request === requested.submission)
      return {revision,replay:true}
  }
  const latest = revisions[0] ?? 0
  if (previous !== latest) throw new InputError('State advanced. Run status before trying again.', 'stale_revision')
  if (latest && !completion(store, store.read(latest).mission))
    throw new InputError('A mission is already active. Run status to resume it.', 'active_mission')
  // Publish an attempt before acceptance so a crash after the mission commit
  // cannot lose the request association. Rejected attempts do not bind retries.
  publish(store.root,'start-'+id+'-'+previous+'.json',JSON.stringify(requested))
  return changeMission(store,'submit',[key,text],previous,true)
}

export function startMission(config, store, args, previous, tracker) {
  if (!Number.isSafeInteger(previous) || previous < 0 || previous >= Number.MAX_SAFE_INTEGER)
    throw invalid('Invalid expected revision.')
  const text = normalizeMarkdown(args.markdown)
  if (args.requestId === undefined) {
    if (args.issue === undefined || args.conversationId !== undefined)
      throw invalid('Plain-language submission and conversation association require a request identifier.')
    return changeMission(store,'submit',[identity(config.repository,args.issue,config.projectId),text],previous,true)
  }
  const valid = value => typeof value === 'string' && value.trim() && value.length <= 512
  if (!valid(args.requestId) || (args.conversationId !== undefined && !valid(args.conversationId)))
    throw invalid('Invalid request or conversation identifier.')
  if (args.issue !== undefined) identity(config.repository,args.issue,config.projectId)
  const id = digest(JSON.stringify([config.projectId,args.requestId]))
  reserveRequest(store,args,id,text)
  const created = args.issue === undefined ? createTaskIssue(store,args,previous,tracker,id,text) : null
  const key = identity(config.repository, created?.issue ?? args.issue, config.projectId)
  return submitRequest(store,key,args,previous,id,text)
}

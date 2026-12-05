import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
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

export function createTaskIssue(config, store, args, previous, tracker) {
  const text = normalizeMarkdown(args.markdown)
  const validId = value => typeof value === 'string' && value.trim() && value.length <= 512
  if (!validId(args.requestId) || (args.conversationId !== undefined && !validId(args.conversationId)))
    throw invalid('Plain-language submission requires a valid request identifier and optional conversation identifier.')
  if (!Number.isSafeInteger(previous) || previous < 0 || previous >= Number.MAX_SAFE_INTEGER) throw invalid('Invalid expected revision.')
  const id = digest(JSON.stringify([config.projectId,args.requestId]))
  const name = 'create-'+id+'.json', path = join(store.root,name)
  const fingerprint = digest(JSON.stringify([text,args.conversationId ?? null]))
  if (!existsSync(path)) {
    const latest = store.revisions()[0] ?? 0
    if (latest !== previous || (latest && store.read(latest).mission.stage !== 'delivered'))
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

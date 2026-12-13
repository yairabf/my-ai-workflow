import {inspectProject} from './project-inspection.mjs'
import {prepareRuntime,initializationDirectory} from './initialization-runtime.mjs'
import {proposalFor,publishProposal,publicationStatus} from './initialization-publication.mjs'
import {createHash} from 'node:crypto'
import {lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {inspectKnowledge} from './project-knowledge.mjs'
import {registeredCheckout, validateRegisteredCheckout} from './project-registration.mjs'
import {InputError, publish} from './store.mjs'

const template = name => readFileSync(new URL('./blueprint-template/'+name,import.meta.url),'utf8')
const source = JSON.parse(template('source.json'))
const invalid = message => new InputError(message,'invalid_input')
const stale = () => new InputError('Initialization changed. Inspect the latest revision before continuing.','stale_revision')
const projectFile = 'blueprint/project-plan.md'
const buildFile = 'blueprint/build-plan.md'
const overviewFile = 'blueprint/context/project-overview.md'
function requirePublishable(text) {
  const authorization = /\b(?:proxy-)?authorization["']?[ \t]*[:=][ \t]*["']?[\w.-]+[ \t]+[^\s"']/i
  if (authorization.test(text) ||
      /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,})|\b(?:password|api[_-]?key|access[_-]?token|client[_-]?secret)\s*[:=]\s*["']?[A-Za-z0-9+/_=-]{12,}/i.test(text))
    throw invalid('Remove credential material from the proposed documentation and use the runtime sign-in flow.')
}
const hash = text => createHash('sha256').update(text).digest('hex')

function existing(root,path) {
  const target = join(root,path)
  let directory = dirname(target)
  while (directory !== root) {
    const entry = lstatSync(directory,{throwIfNoEntry:false})
    if (entry && !entry.isDirectory()) throw invalid('Resolve the conflicting project path '+path+'.')
    directory = dirname(directory)
  }
  const entry = lstatSync(target,{throwIfNoEntry:false})
  if (!entry) return null
  if (!entry.isFile() || realpathSync(target) !== target) throw invalid('Resolve the conflicting project path '+path+'.')
  return readFileSync(target,'utf8')
}

function sections(plan) {
  return [...plan.matchAll(/^## ([^\n]+)\n([\s\S]*?)(?=^## |$(?![\s\S]))/gm)]
    .map(([,title,body]) => ({title:title.trim(),body:body.trim()}))
}

function overview(name,project,build) {
  const digest = hash(project+'\0'+build.replace(/^(\s*- )\[[xX]\]/gm,'$1[ ]'))
  const labels = ['Problem','Users','Features','Data model','Tech stack','Monetization','UI/UX','Deployment','Usage model']
  const genericTitles = new Map(sections(template('project-plan.md')).map(({title},index) => [title,labels[index]]))
  const notes = sections(project).map(({title,body}) => ({title:genericTitles.get(title) ?? title,body}))
  const features = build.split('\n').filter(line => /^\s*[-*] /.test(line)).map(line => line.replace(/^\s*[-*] (?:\[[ xX]\] )?/, '')).join('\n')
  const feature = notes.find(note => note.title === 'Features')
  if (feature) feature.body = [feature.body,features].filter(Boolean).join('\n\n')
  else notes.push({title:'Features',body:features || build.trim()})
  if (!sections(project).length) notes.unshift({title:'Problem',body:project.trim()})
  return template('project-overview-template.md').split('\n')[0].replace('<Project Name>',name)+'\n\n<!-- blueprint:source-hash '+digest+' -->\n\n'+notes.filter(note => note.body)
    .map(note => '## '+note.title+'\n\n'+note.body).join('\n\n')+'\n'
}

function documents(registration,knowledge,answers) {
  const root = registration.checkout
  const changes = {}, originals = {}
  const name = registration.repository.split('/').at(-1)
  const value = area => answers[area] ?? 'See '+knowledge.areas[area].paths.join(', ')+'.'
  const original = path => {
    const content = existing(root,path)
    const packaged = new Map([[projectFile,'project-plan.md'],[buildFile,'build-plan.md'],[overviewFile,'project-overview-stub.md']]).get(path)
    if (packaged && content === template(packaged)) {
      originals[path] = content
      return null
    }
    return content
  }
  const add = (path,text) => { if (original(path) === null) changes[path] = text }
  const project = original(projectFile)
  const build = original(buildFile)
  function supplement() {
    const path = 'blueprint/initialization-decisions.md'
    const previous = existing(root,path)
    const additions = knowledge.missing.filter(gap => Object.hasOwn(answers,gap.input)).map(gap => {
      const answer = answers[gap.input]
      if (!gap.conflict) return '## '+gap.input+'\n\n'+answer
      const {area,key,digest} = gap.conflict
      return '## '+area+'\n\n<!-- blueprint:conflict '+digest+' -->\n\n'+key+' — '+answer
    })
    if (!additions.length) return
    if (previous !== null) originals[path] = previous
    changes[path] = (previous ?? '# Confirmed project decisions\n')+'\n'+additions.join('\n\n')+'\n'

  }
  if (project === null && build === null && knowledge.evidence.length && !Object.keys(originals).length) {
    supplement()
    return {files:changes,originals}
  }
  const topics = ['purpose','users','scope','data model','stack']
  if (project === null) {
    const worksheet = sections(template('project-plan.md'))
    const parts = topics.map((area,i) => '## '+worksheet[i].title+'\n\n'+value(area))
    for (const area of ['architecture','constraints','conventions','build','tests','ci']) parts.push('## '+area+'\n\n'+value(area))
    if (build !== null && answers.roadmap) parts.push('## Roadmap\n\n'+answers.roadmap)
    add(projectFile,'# Project Plan\n\n'+parts.join('\n\n')+'\n')
  }
  if (build === null) {
    const features = value('roadmap').split('\n').filter(line => line.trim()).map((line,i) =>
      '- [ ] '+(i+1)+'. '+line.replace(/^\s*(?:[-*] |\d+\. )/,''))
    add(buildFile,template('build-plan.md').split('\n')[0]+'\n\n'+features.join('\n')+'\n')
  }
  add(overviewFile,overview(name,project ?? changes[projectFile],build ?? changes[buildFile]))
  if (existing(root,'AGENTS.md') === null) {
    const introduction = template('AGENTS.md').split('## What this is')[0].split('See\n[Commit and PR attribution]')[0].trimEnd()
    const rules = sections(template('AGENTS.md')).find(section => section.title === 'Proportional engineering').body
    add('AGENTS.md',introduction+'\n\n## What this is\n\n'+value('purpose')+'\n\n## Conventions\n\n'+value('conventions')+'\n\n## Proportional engineering\n\n'+rules+
      '\n\n## Commands\n\nBuild: '+value('build')+'\n\nTests: '+value('tests')+'\n\nCI: '+value('ci')+'\n')
    add('CLAUDE.md',template('CLAUDE.md').replace('# Project Name','# '+name))
  }
  if (knowledge.missing.some(gap => project !== null || gap.conflict)) supplement()
  if (Object.keys(changes).length) add('blueprint/licenses/create-ai-blueprint.txt',template('LICENSE'))
  return {files:changes,originals}
}

export const initializationTool = {name:'initialize_project',description:'Resume project initialization or save an operator answer for publication in project documentation.',
  inputSchema:{type:'object',additionalProperties:false,properties:{area:{type:'string'},answer:{type:'string'},approveDigest:{type:'string'},runtimeAction:{type:'string',enum:['inspect','install','save-models','save-delivery','save-recipe','save-permissions','confirm-execution','confirm-delivery']},settingsDigest:{type:'string'},value:{type:'object'},expectedRevision:{type:'integer',minimum:0}}}}

export function initializeProject(config,args,refresh = () => config, publicationApi) {
  const registration = registeredCheckout(config)
  const base = validateRegisteredCheckout(config,registration)
  const directory = initializationDirectory(config)
  mkdirSync(directory,{recursive:true,mode:0o700})
  const revisions = readdirSync(directory).filter(name => /^\d+\.json$/.test(name)).map(name => Number(name.split('.')[0]))
  let revision = revisions.reduce((latest,n) => Math.max(latest,n),0)
  const previous = revision ? JSON.parse(readFileSync(join(directory,revision+'.json'),'utf8')) : null
  if (previous && (previous.repository !== config.repository || previous.source.revision !== source.revision)) throw invalid('Reconfirm the project registration and template revision.')
  const answers = {...previous?.answers}
  const knowledge = inspectKnowledge(registration.checkout)
  const approving = Object.hasOwn(args,'approveDigest')
  if (args.runtimeAction !== undefined) {
    if (Object.keys(args).some(key => !['runtimeAction','settingsDigest','value'].includes(key))) throw invalid('Submit one initialization action at a time.')
    if (args.runtimeAction !== 'inspect' && !(refresh().clientPermissions ?? ['decide']).includes('decide'))
      throw new InputError('Runtime configuration authority is required.','denied')
    if (Object.hasOwn(args,'value') !== args.runtimeAction.startsWith('save-')) throw invalid('Provide a settings value only when saving a specific configuration.')
    if (args.value) requirePublishable(JSON.stringify(args.value))
    const report = inspectProject(config,{confirmation:false})
    if (!report.observedDefaultBranch) throw invalid('Restore the verified checkout identity before runtime preparation.')
    return {source,stage:'runtime',...prepareRuntime(config,report,args.runtimeAction === 'inspect' ? null : args.runtimeAction,args.settingsDigest,args.value),readiness:inspectProject(config)}
  }
  if (approving && (args.area !== undefined || args.answer !== undefined || !/^[0-9a-f]{64}$/.test(args.approveDigest) || args.expectedRevision !== revision)) throw stale()
  if (!approving && Object.keys(args).length) {
    if (args.expectedRevision !== revision) throw stale()
    if (!knowledge.missing.some(gap => gap.input === args.area) || typeof args.answer !== 'string' || !args.answer.trim()) throw invalid('Supply a confirmed answer for an unresolved knowledge area.')
    if (args.answer.includes('<!-- blueprint:conflict')) throw invalid('Supply the decision text without a generated conflict marker.')
    requirePublishable(args.answer)
    if (answers[args.area] !== args.answer.trim()) {
      answers[args.area] = args.answer.trim()
      const record = {repository:config.repository,source,answers}
      if (!publish(directory,(revision+1)+'.json',JSON.stringify(record)+'\n')) throw stale()
      revision++
    }
  }
  const questions = knowledge.missing.filter(gap => !Object.hasOwn(answers,gap.input)).map(gap => gap.input === 'roadmap' ? {...gap,action:'Confirm the ordered features, one per line, including an observable acceptance criterion for each.'} : gap)
  const result = {source,repository:config.repository,projectId:config.projectId,revision,base,questions}
  if (approving && questions.length) throw stale()
  if (questions.length) return {...result,stage:'questions'}
  const needsOverview = existing(registration.checkout,projectFile) !== null && existing(registration.checkout,buildFile) !== null &&
    [null,template('project-overview-stub.md')].includes(existing(registration.checkout,overviewFile))
  if (knowledge.ready && !needsOverview) {
    const saved = existing(directory,'published-'+revision+'.json')
    const pr = saved && JSON.parse(saved)
    if (approving && args.approveDigest !== pr?.digest) throw stale()
    return {...result,stage:'runtime',...(pr && {pr})}
  }
  const {files,originals} = documents(registration,knowledge,answers)
  for (const content of [...Object.values(files),...Object.values(originals)]) requirePublishable(content)
  let proposal = proposalFor(config,registration,base,revision,source,files,originals)
  const identity = hash(JSON.stringify([base,proposal.empty,proposal.baseCommit,files,originals,source]))
  if (previous?.previewIdentity !== identity) {
    if (approving) throw stale()
    const record = {repository:config.repository,source,answers,previewIdentity:identity}
    if (!publish(directory,(revision+1)+'.json',JSON.stringify(record)+'\n')) throw stale()
    revision++
    proposal = proposalFor(config,registration,base,revision,source,files,originals)
    result.revision = revision
  }
  if (approving && args.approveDigest !== proposal.digest) throw stale()
  const saved = existing(directory,'published-'+revision+'.json')
  if (saved) {
    const pr = JSON.parse(saved)
    if (pr.digest !== proposal.digest) throw stale()
    return {...result,...publicationStatus(config,registration,proposal,pr,publicationApi)}
  }
  if (!approving) {
    publish(directory,'preview-'+proposal.digest+'.json',JSON.stringify(proposal))
    return {...result,stage:'preview',...proposal,...(!proposal.baseCommit && {action:proposal.empty ? 'The registered upstream is empty. Explicitly authorize an operator to create an empty initial commit on '+base+', fetch it and refresh this preview.' : 'Fetch the verified upstream default branch and refresh this preview before publication.'})}
  }
  if (args.approveDigest !== proposal.digest || !existing(directory,'preview-'+proposal.digest+'.json')) throw stale()
  const authorize = () => {
    const current = refresh()
    if (current.projectId !== config.projectId || current.repository !== config.repository || current.state !== config.state ||
        !(current.clientPermissions ?? ['decide']).includes('decide')) throw new InputError('Publication authority changed.','denied')
    if (lstatSync(join(directory,(revision+1)+'.json'),{throwIfNoEntry:false})) throw stale()
  }
  authorize()
  const pr = publishProposal(config,registration,proposal,authorize,publicationApi)
  publish(directory,'published-'+revision+'.json',JSON.stringify(pr))
  return {...result,...publicationStatus(config,registration,proposal,pr,publicationApi)}
}

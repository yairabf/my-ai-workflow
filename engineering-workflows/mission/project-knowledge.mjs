import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {readdirSync, readFileSync, lstatSync, realpathSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'

const headings = {
  purpose: /^(problem|purpose|project purpose|vision|what this is|goals?)$/,
  users: /^(users|audience|personas|target users|who uses it)$/,
  scope: /^(features|scope|in scope|out of scope|product scope)$/,
  stack: /^(tech|stack|tech stack|technology stack|technologies)$/,
  'data model': /^(data|data model|entities|schema)$/,
  architecture: /^(architecture|system design|components)$/,
  conventions: /^(conventions|coding standards|coding style|project rules)$/,
  constraints: /^(usage model|constraints|limitations|requirements and constraints)$/,
  roadmap: /^(roadmap|build plan|milestones|planned features)$/,
  build: /^(build|build instructions|building|build command)$/,
  tests: /^(tests|testing|verification|test commands)$/,
  ci: /^(ci|continuous integration|ci pipeline)$/,
}

function* documents(root, relative = '') {
  for (const entry of readdirSync(join(root, relative), {withFileTypes:true})) {
    if (entry.name.startsWith('.') || ['node_modules','vendor','dist','build','coverage'].includes(entry.name)) continue
    const path = join(relative, entry.name)
    if (path === join('engineering-workflows','mission','blueprint-template') || path === join('blueprint','history')) continue
    if (entry.isDirectory()) yield* documents(root, path)
    else if (entry.isFile() && /\.(md|markdown|mdx|rst|txt)$/i.test(path)) yield path
  }
}

const exemplars = new Set(['project-plan.md','build-plan.md','project-overview-template.md','AGENTS.md']
  .flatMap(file => readFileSync(new URL('./blueprint-template/'+file,import.meta.url),'utf8').split(/\n\s*\n/).map(text => text.trim())))

// Read regular files from the same Git archive format supplied to the worker.
export function archiveKnowledge(checkout,base) {
  const options = {cwd:checkout,maxBuffer:256*1024*1024,stdio:['pipe','pipe','pipe']}
  const bytes = execFileSync('git',['archive',base],options)
  const script = fileURLToPath(new URL('./archive-knowledge.py',import.meta.url))
  const files = JSON.parse(execFileSync('python3',['-I',script],{...options,input:bytes,encoding:'utf8'}))
  return inspectKnowledge(checkout,files)
}

export function inspectKnowledge(root,snapshot) {
  const matches = Object.fromEntries(Object.keys(headings).map(area => [area, []]))
  const paths = snapshot ? Object.keys(snapshot).filter(path => !path.startsWith('.github/') && path !== 'package.json') : [...documents(root)]
  for (const path of paths.sort()) {
    const contents = snapshot ? snapshot[path] : readFileSync(join(root,path),'utf8')
    let area, body = [], fenced = false
    function finish() {
      if (area) matches[area].push({path, text:body.join('\n').split(/\n\s*\n/).filter(text => !exemplars.has(text.trim())).join('\n').trim()})
      body = []
    }
    for (const line of contents.split(/\r?\n/)) {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
      const heading = !fenced && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)
      const field = !fenced && /^\s*(?:[-*]\s+)?(?:\*\*)?([\w ]+):(?:\*\*)?\s*(.*)$/.exec(line)
      const label = (heading?.[1] || field?.[1] || '').trim().toLowerCase().replace(/^\d+\. /,'').split(' - ')[0]
      const next = Object.keys(headings).find(key => headings[key].test(label))
      if (heading || next) {
        finish()
        area = next
        if (field) body.push(field[2])
      } else body.push(line)
    }
    finish()
  }
  const manifest = join(root,'package.json')
  if (snapshot ? Object.hasOwn(snapshot,'package.json') : lstatSync(manifest,{throwIfNoEntry:false})?.isFile()) {
    let pkg
    try { pkg = JSON.parse(snapshot ? snapshot['package.json'] : readFileSync(manifest,'utf8')) } catch (error) { if (!(error instanceof SyntaxError)) throw error }
    if (pkg && typeof pkg === 'object') {
      if (typeof pkg.description === 'string' && pkg.description.trim()) matches.purpose.push({path:'package.json',text:pkg.description})
      if (pkg.engines?.node) matches.stack.push({path:'package.json',text:'Node.js '+pkg.engines.node})
      for (const [area,key] of [['build','build'],['tests','test']]) {
        const script = pkg.scripts?.[key]
        if (typeof script === 'string' && script.trim() && !script.includes('no test specified'))
          matches[area].push({path:'package.json',text:'Use the '+key+' script in package.json.'})
      }
    }
  }
  const workflows = join(root,'.github','workflows')
  if (snapshot) {
    for (const path of Object.keys(snapshot).filter(path => path.startsWith('.github/workflows/'))) {
      if (/^jobs:\s*$/m.test(snapshot[path])) matches.ci.push({path,text:'GitHub Actions workflow '+path})
    }
  } else if (lstatSync(workflows,{throwIfNoEntry:false})?.isDirectory() && realpathSync(workflows) === workflows) {
    for (const entry of readdirSync(workflows,{withFileTypes:true})) {
      if (entry.isFile() && /\.ya?ml$/i.test(entry.name)) {
        const path = join('.github','workflows',entry.name)
        if (/^jobs:\s*$/m.test(readFileSync(join(root,path),'utf8'))) matches.ci.push({path,text:'GitHub Actions workflow '+entry.name})
      }
    }
  }
  const areas = {}, evidence = [], missing = []
  for (const [area, entries] of Object.entries(matches)) {
    const paths = [...new Set(entries.map(entry => entry.path))]
    const substantive = entries.filter(({text}) => text && !/^(?:todo|tbd|placeholder|to be determined)[.!]?$/i.test(text))
    const declarations = new Map()
    const decisions = new Set()
    for (const {path,text} of substantive) {
      if (path.split('\\').join('/') === 'blueprint/initialization-decisions.md') {
        for (const match of text.matchAll(/^<!-- blueprint:conflict ([a-f0-9]{64}) -->$/gm)) decisions.add(match[1])
        continue
      }
      for (const [,key,value] of text.matchAll(/^\s*(?:[-*]\s+)?([\w -]+)\s*(?:=|:)\s*(.+)$/gm)) {
        const normalized = key.trim().toLowerCase()
        if (!declarations.has(normalized)) declarations.set(normalized,new Set())
        declarations.get(normalized).add(value.trim())
      }
    }
    const unresolved = []
    for (const [key,values] of declarations) {
      if (values.size < 2) continue
      const options = [...values].sort()
      const digest = createHash('sha256').update(JSON.stringify([area,key,options])).digest('hex')
      if (decisions.has(digest)) continue
      unresolved.push({area,key,options:[],digest})
    }
    const status = unresolved.length ? 'conflicting' : substantive.length ? 'ready' : paths.length ? 'incomplete' : 'missing'
    areas[area] = {status,paths}
    if (status === 'ready') evidence.push(...paths)
    else if (unresolved.length) {
      for (const conflict of unresolved) missing.push({input:area+'/'+conflict.key+'/'+conflict.digest,observed:status,conflict,
        action:'Resolve '+area+' declaration "'+conflict.key+'" in '+paths.join(', ')+'.'})
    } else missing.push({input:area,observed:status,action:'Confirm the project '+area+' during initialization.'})
  }
  return {ready:!missing.length,evidence:[...new Set(evidence)],missing,areas}
}

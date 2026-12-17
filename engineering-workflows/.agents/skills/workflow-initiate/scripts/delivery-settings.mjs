import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { settingsPath } from './model-settings.mjs'

export function destination(url) {
  let host, path
  try {
    const parsed = new URL(url)
    if (!['https:', 'http:', 'ssh:', 'git:'].includes(parsed.protocol)) return null
    host = parsed.hostname
    path = parsed.pathname
  } catch {
    const match = /^(?:[^@\s]+@)?([\w.-]+):([^\s]+)$/.exec(url)
    if (!match) return null
    host = match[1]
    path = match[2]
  }
  const repository = path.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '')
  if (!/^[\w.-]+(?:\/[\w.-]+)+$/.test(repository)) return null
  return {host:host.toLowerCase(), repository}
}

export function command(checkout, binary, args) {
  try {
    return execFileSync(binary, args, {cwd:checkout, encoding:'utf8', stdio:['ignore','pipe','pipe'],
      env:{...process.env, GH_PROMPT_DISABLED:'1', GIT_TERMINAL_PROMPT:'0'}}).trim()
  } catch { return null }
}

export function discover(checkout, run = (binary,args) => command(checkout,binary,args)) {
  const names = run('git',['remote'])
  if (names === null) throw new Error('Cannot enumerate Git remotes.')
  return names.split(/\r?\n/).filter(Boolean).flatMap(remote => {
    const urls = run('git',['remote','get-url','--push','--all',remote])
    return (urls ?? '').split(/\r?\n/).filter(Boolean).map(url => {
      const target = destination(url)
      return target ? {remote,...target} : {remote,host:null,repository:null}
    })
  })
}

export function inspectConnection(target, base, run) {
  if (target.host !== 'github.com' || !/^[\w.-]+\/[\w.-]+$/.test(target.repository))
    return {status:'manual', account:null, checks:null}
  const account = run('gh',['api','--hostname','github.com','user','--jq','.login'])
  if (!account || !/^[\w-]+$/.test(account)) return {status:'unavailable',account:null,checks:null}
  const repo = run('gh',['api','--hostname','github.com','repos/'+target.repository])
  if (!repo) return {status:'denied',account,checks:null}
  const metadata = JSON.parse(repo)
  const rules = run('gh',['api','--hostname','github.com','repos/'+target.repository+'/rules/branches/'+encodeURIComponent(base)])
  const classic = run('gh',['api','--hostname','github.com','repos/'+target.repository+'/branches/'+encodeURIComponent(base)+'/protection'])
  const checks = rules === null || classic === null ? null : [...new Set([...JSON.parse(rules)
    .filter(rule => rule.type === 'required_status_checks')
    .flatMap(rule => rule.parameters.required_status_checks.map(check => check.context)),
    ...(JSON.parse(classic).required_status_checks?.contexts ?? [])])]
  return {account,status:metadata.permissions?.push ? 'write' : 'read',checks}
}

function validate(value) {
  const {remote,host,repository,account,connection,connectionRef,base,ci,review} = value ?? {}
  if (![remote,host,repository,base].every(value => typeof value === 'string') ||
      !/^[\w./-]+$/.test(remote ?? '') || !/^[\w.-]+$/.test(host ?? '') ||
      !/^[\w.-]+(?:\/[\w.-]+)+$/.test(repository ?? '') || !/^[\w./-]+$/.test(base ?? '') ||
      !['cli','manual','mcp','skill'].includes(connection) || !(account === null || typeof account === 'string' && /^[\w-]+$/.test(account)) ||
      !['blocking','non-blocking'].includes(ci?.mode) ||
      (ci.repairLimit !== undefined && (!Number.isSafeInteger(ci.repairLimit) || ci.repairLimit < 0)) ||
      !(ci.checks === null || Array.isArray(ci.checks) && new Set(ci.checks).size === ci.checks.length &&
        ci.checks.every(name => typeof name === 'string' && name.trim() && name === name.trim() &&
          !['OpenCodeReview (advisory)','Verify (project CI or setup required)'].includes(name))) ||
      !['skip','advisory','blocking'].includes(review)) throw new Error('Invalid delivery settings. Reopen Initiate to repair.')
  if (connection === 'cli' && (host !== 'github.com' || !account || repository.split('/').length !== 2)) throw new Error('Confirm a GitHub account or choose manual delivery.')
  if (['mcp','skill'].includes(connection) &&
      (typeof connectionRef !== 'string' || !/^[\w./ -]+$/.test(connectionRef)))
    throw new Error('Provide the nonsecret MCP name or installed skill path.')
  const completion = value.completion
  if (completion !== undefined) {
    const {mode,environment,healthCheck,appId} = completion ?? {}
    const required = mode === 'deployment-required'
    if ((!required && mode !== 'merge-only') ||
        Object.keys(completion).some(key=>!(required ? ['mode','environment','healthCheck','appId'] : ['mode']).includes(key)) ||
        required && (connection !== 'cli' || !Number.isSafeInteger(appId) || appId < 1 ||
          ![environment,healthCheck].every(name=>typeof name === 'string' && name.trim() && name === name.trim())))
      throw new Error('Confirm completion mode, deployment environment, health check and GitHub App ID.')
  }
  return {remote,host,repository,account,connection,...(['mcp','skill'].includes(connection) ? {connectionRef} : {}),base,ci:{mode:ci.mode,checks:ci.checks,...(ci.repairLimit !== undefined && {repairLimit:ci.repairLimit})},review,...(completion && {completion})}
}

export function deliveryEligibility(mission, policy) {
  if (policy.connection !== 'cli') return 'Registered delivery requires a CLI connection.'
  if (policy.repository.toLowerCase() !== mission.repository) return 'Delivery repository does not match the mission repository.'
  if (policy.base !== mission.ready.base) return 'Delivery base does not match the mission base.'
  return null
}

export function confirmedConnection(checkout, settings) {
  const targets = discover(checkout).filter(target => target.remote === settings.remote)
  if (targets.length !== 1 || targets[0].host !== settings.host || targets[0].repository?.toLowerCase() !== settings.repository.toLowerCase()) return false
  const observed = inspectConnection(settings,settings.base,(binary,args)=>command(checkout,binary,args))
  return observed.account === settings.account && observed.status === 'write'
}

function file(checkout) { return join(settingsPath(checkout),'..','ai-workflow-delivery.json') }

export function readDeliverySettings(checkout) {
  const path = file(checkout)
  try {
    if (!lstatSync(path).isFile()) throw new Error('Expected regular settings file.')
    const saved = JSON.parse(readFileSync(path,'utf8'))
    if (saved.version !== 1) throw new Error('Unsupported settings version.')
    return validate(saved.settings)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw new Error('Cannot read delivery settings. Reopen Initiate to repair '+path)
  }
}

export function saveDeliverySettings(checkout, value) {
  const settings = validate(value)
  const path = file(checkout)
  const lock = path+'.lock'
  mkdirSync(lock)
  try {
    if (lstatSync(path,{throwIfNoEntry:false}) && !lstatSync(path).isFile()) throw new Error('Expected regular settings file.')
    if (settings.completion === undefined) {
      const previous = readDeliverySettings(checkout)
      if (previous?.completion?.mode === 'deployment-required') {
        settings.completion = previous.completion
        validate(settings)
      }
    }
    const temp = join(lock,'settings.json')
    writeFileSync(temp,JSON.stringify({version:1,settings})+'\n',{mode:0o600,flag:'wx'})
    renameSync(temp,path)
  } finally { rmSync(lock,{recursive:true,force:true}) }
  return settings
}

if (process.argv[1] && lstatSync(process.argv[1],{throwIfNoEntry:false}) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const [action,checkout,remote,base] = process.argv.slice(2)
    let result
    if (action === 'discover') result = discover(checkout)
    else if (action === 'show') result = readDeliverySettings(checkout)
    else if (action === 'save') result = saveDeliverySettings(checkout,JSON.parse(readFileSync(0,'utf8')))
    else if (action === 'inspect') {
      const targets = discover(checkout).filter(target => target.remote === remote)
      if (targets.length !== 1 || !targets[0].host || !base) throw new Error('Select an unambiguous destination and base.')
      result = {...targets[0],...inspectConnection(targets[0],base,(binary,args) => command(checkout,binary,args))}
    } else throw new Error('Usage: delivery-settings.mjs discover|show|save|inspect CHECKOUT [REMOTE BASE]')
    console.log(JSON.stringify(result,null,2))
  } catch (error) { console.error(error.message); process.exitCode = 1 }
}

import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, realpathSync, rmdirSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { projectDirectory, resolveRepository, verifyCheckout } from '../builder-project.mjs'
import { savedRegistration } from './project-registry.mjs'
import { containsPath, InputError, publish } from './store.mjs'

const reject = message => new InputError(message, 'invalid_input')
const stat = path => lstatSync(path, {throwIfNoEntry:false})

function locations(config) {
  if (typeof config.projectRoot !== 'string' || !isAbsolute(config.projectRoot))
    throw reject('Configure the operator-owned projectRoot to enable checkout registration.')
  const root = realpathSync(config.projectRoot)
  if (dirname(root) === root || !stat(root)?.isDirectory() || containsPath(root, resolve(config.state)) || containsPath(resolve(config.state), root))
    throw reject('Choose a project root separate from trusted service state.')
  const registry = join(dirname(root), '.workflow-registrations')
  if (containsPath(root, registry) || containsPath(registry, root))
    throw reject('Choose a project root separate from the registry.')
  return {root, registry, name:String(config.projectId) + '.json'}
}

function candidate(root, path) {
  if (typeof path !== 'string' || !isAbsolute(path) || !containsPath(root, resolve(path)) || resolve(path) === root)
    throw reject('Select a Git root inside the configured project root.')
  if (!stat(path)?.isDirectory()) throw reject('Select an existing checkout directory. Inspect any interrupted clone.')
  const physical = realpathSync(path)
  if (physical === root || !containsPath(root, physical)) throw reject('Checkout resolves outside the configured project root.')
  return physical
}

function metadata(config, root, execute) {
  const repo = resolveRepository(root, config.repository, execute)
  if (repo.id !== config.projectId || repo.full_name.toLowerCase() !== config.repository || !repo.default_branch)
    throw reject('GitHub identity or default branch differs from the trusted project. Reconfirm the registration.')
  return repo
}

export function registeredCheckout(config) {
  const {root, registry, name} = locations(config)
  const record = savedRegistration(config, registry, name)
  if (!record) throw reject('Register the verified checkout on the operator endpoint first.')
  const checkout = candidate(root, record.checkout)
  if (checkout !== record.checkout) throw reject('Registered path changed. Restore the canonical checkout.')
  return record
}

export function validateRegisteredCheckout(config, record, execute) {
  const repo = metadata(config, dirname(record.checkout),execute)
  verifyCheckout(record.checkout, config.repository)
  return repo.default_branch
}

export function emptyUpstream(repository,root) {
  const [owner, name] = repository.split('/')
  const query = 'query($owner:String!,$name:String!){repository(owner:$owner,name:$name){isEmpty}}'
  try {
    const empty = execFileSync('gh', ['api','--hostname','github.com','graphql','-f','query=' + query,
      '-f','owner=' + owner,'-f','name=' + name,'--jq','.data.repository.isEmpty'],
      {cwd:root, encoding:'utf8', stdio:['ignore','pipe','ignore']}).trim()
    return empty === 'true'
  } catch { return false }
}

function verifyRecoveredClone(checkout, repository, root) {
  const options = {cwd:checkout, stdio:'ignore'}
  try { execFileSync('git', ['rev-parse','--verify','HEAD^{commit}'], options); return }
  catch { /* An unborn HEAD is valid only for a verified empty upstream. */ }
  if (emptyUpstream(repository,root)) return
  throw reject('Unfinished clone. Verify or complete the checkout before retrying registration.')
}

export function registerProject(config, requested) {
  const {root, registry, name} = locations(config)
  const repo = metadata(config, root)
  projectDirectory(dirname(registry), '.workflow-registrations')
  const lock = join(registry, name + '.lock')
  const until = Date.now() + 30000
  for (;;) {
    try { mkdirSync(lock); break } catch (error) {
      if (error.code !== 'EEXIST') throw error
      if (Date.now() >= until) throw reject('Registration is busy. Verify the previous operator process has exited before clearing its lock and retrying.')
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
    }
  }
  try {
    const existing = savedRegistration(config, registry, name)
    const chosen = requested === undefined ? existing?.checkout ?? join(root, String(repo.id)) : candidate(root, requested)
    if (existing && chosen !== existing.checkout) throw reject('Conflicting checkout path. Reuse the registered canonical checkout.')
    const recovering = !existing && requested === undefined && Boolean(stat(chosen))
    if (!existing && requested === undefined && !recovering) {
      try { execFileSync('gh', ['repo','clone','github.com/' + config.repository, chosen], {cwd:root, stdio:'ignore'}) }
      catch { throw reject('Clone failed. Check access and inspect the destination before retrying.') }
    }
    const checkout = candidate(root, chosen)
    if (existing && checkout !== existing.checkout) throw reject('Registered checkout path changed. Restore the canonical checkout.')
    verifyCheckout(checkout, config.repository)
    const dirty = execFileSync('git', ['--no-optional-locks','-c','core.fsmonitor=false','status','--porcelain','--ignore-submodules=none'], {cwd:checkout, encoding:'utf8',stdio:['ignore','pipe','ignore']}).trimEnd()
    const dirtyPaths = dirty ? dirty.split('\n') : []
    if (recovering) {
      if (dirtyPaths.some(entry => !entry.startsWith('?? ')))
        throw reject('Automatic recovery found tracked changes. Inspect the index and working tree, then explicitly select this checkout to adopt intentional edits.')
      verifyRecoveredClone(checkout, config.repository, root)
    }
    const record = existing ?? {version:1, projectId:repo.id, repository:config.repository, defaultBranch:repo.default_branch,
      destination:'https://github.com/' + config.repository, checkout}
    if (!existing && !publish(registry, name, JSON.stringify(record) + '\n')) throw reject('Registration changed. Retry to verify the canonical checkout.')
    return {...record, observedDefaultBranch:repo.default_branch, dirtyPaths, ...(dirty && {action:'Review the existing checkout changes before preparation.'})}
  } finally { rmdirSync(lock) }
}

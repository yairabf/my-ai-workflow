import {ExternalRecovery} from './mission/recovery-state.mjs'
import { savedRegistration } from './mission/project-registry.mjs'
import { containsPath } from './mission/store.mjs'
import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

function run(binary, args, cwd, failure, execute=execFileSync) {
  try {
    return execute(binary, args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' },
    }).trim()
  } catch (error) {
    if (error instanceof ExternalRecovery) throw error
    throw new Error(failure)
  }
}

export function issueUrl({ repository, number }) {
  return `https://github.com/${repository}/issues/${number}`
}

export function ticketIdentity(repository, number) {
  const parts = repository?.split('/') ?? []
  if (
    parts.length !== 2 ||
    !/^[a-z0-9_-][a-z0-9._-]*$/i.test(parts[0]) ||
    !/^[a-z0-9._-]+$/i.test(parts[1]) ||
    parts[1] === '.' ||
    parts[1] === '..' ||
    !/^[1-9]\d*$/.test(number) ||
    !Number.isSafeInteger(Number(number))
  ) {
    throw new Error('Expected a GitHub owner/repository and a positive issue number.')
  }
  return { repository: parts.join('/').toLowerCase(), number: Number(number) }
}

export function projectDirectory(parent, name) {
  // The parent is an operator-owned directory. Refuse redirected children.
  const path = join(parent, name)
  try {
    mkdirSync(path)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  if (!lstatSync(path).isDirectory()) throw new Error('A builder directory conflicts with an existing entry.')
  return path
}

export function resolveRepository(root, repository, execute) {
  const name = ticketIdentity(repository, 1).repository
  const metadata = run('gh', ['api', '--hostname', 'github.com', 'repos/' + name], root,
    'GitHub lookup failed. Check the repository and configured access.', execute)
  let repo
  try { repo = JSON.parse(metadata) }
  catch { throw new Error('GitHub returned invalid repository metadata. Verify the configured connection.') }
  ticketIdentity(repo.full_name, 1)
  if (!Number.isSafeInteger(repo.id) || repo.id < 1) throw new Error('GitHub returned an invalid repository ID.')
  return repo
}

export function resolveTicket(root, input, number, execute) {
  const ticket = ticketIdentity(input, number)
  const api = (endpoint) =>
    JSON.parse(
      run(
        'gh',
        ['api', '--hostname', 'github.com', endpoint],
        root,
        'GitHub lookup failed. Check the repository, issue number, and configured access.',
        execute,
      ),
    )
  const repo = resolveRepository(root, ticket.repository, execute)
  const identity = ticketIdentity(repo.full_name, number)
  const issue = api('repos/' + identity.repository + '/issues/' + identity.number)
  const url = issueUrl(identity)
  if (
    issue.pull_request ||
    issue.number !== identity.number ||
    issue.html_url?.toLowerCase() !== url ||
    typeof issue.title !== 'string' ||
    !(issue.body === null || typeof issue.body === 'string')
  ) {
    throw new Error('GitHub did not resolve the requested issue in this repository.')
  }

  return { ...identity, id: repo.id, url, title: issue.title, body: issue.body ?? '' }
}

export function ticketCheckout(root, ticket) {
  const projects = projectDirectory(root, 'projects')
  const registration = savedRegistration({projectId:ticket.id, repository:ticket.repository},
    join(root, '.workflow-registrations'), String(ticket.id) + '.json')
  if (!registration) return join(projects, String(ticket.id))
  const checkout = registration.checkout
  if (!containsPath(realpathSync(projects), checkout) || checkout === realpathSync(projects) ||
      !lstatSync(checkout, {throwIfNoEntry:false})?.isDirectory() || realpathSync(checkout) !== checkout)
    throw new Error('Restore the registered canonical checkout before opening a ticket.')
  return checkout
}

export function openTicket(root, input, number) {
  const ticket = resolveTicket(root, input, number)
  const checkout = ticketCheckout(root, ticket)
  const info = lstatSync(checkout, { throwIfNoEntry: false })
  if (!info) {
    run(
      'gh',
      ['repo', 'clone', 'github.com/' + ticket.repository, checkout],
      root,
      'Clone failed. Check GitHub access and the builder destination.',
    )
  } else if (!info.isDirectory()) {
    throw new Error('The checkout destination is occupied.')
  }
  verifyCheckout(checkout, ticket.repository)
  return { ...ticket, checkout }
}

export function verifyCheckout(checkout, repository) {
  const git = (...args) =>
    run('git', args, checkout, 'The checkout destination is not a usable Git checkout.')
  const origin = git('remote', 'get-url', 'origin')
  const remote = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)(.+)$/i.exec(origin)
  if (
    realpathSync(git('rev-parse', '--show-toplevel')) !== realpathSync(checkout) ||
    !remote ||
    ![repository, repository + '.git'].includes(remote[1].toLowerCase())
  ) {
    throw new Error('The checkout destination belongs to another repository or is not its Git root. Select the verified checkout root.')
  }
}

// Builder-side checkout stage. Its JSON result is the input to preparation.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [root, repository, number, ...extra] = process.argv.slice(2)
    if (!root || extra.length || !number) {
      throw new Error('Usage: node builder-project.mjs <builder-directory> <owner/repository> <issue-number>')
    }
    console.log(JSON.stringify(openTicket(realpathSync(root), repository, number)))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

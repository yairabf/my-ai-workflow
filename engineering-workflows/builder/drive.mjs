import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { closeSync, fstatSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { posix, join } from 'node:path'
import { field } from '../mission/transitions.mjs'
import { checkHandoff } from './handoff.mjs'
import { dispatchDeliveryRole } from './delivery-role.mjs'
import { roleSession } from './role-session.mjs'

function startWorkspace(docker, image, root, source, p) {
  const relative = posix.relative(root, p.workspace)
  if (!relative.startsWith('role-workspaces/') || relative.includes(','))
    throw new Error('Invalid workspace from builder.')
  const mount =
    'type=bind,src=' + posix.join(source, relative) + ',dst=' + p.workspace + (p.readonly ? ',readonly' : '')
  const identity = p.author
    ? [
        '-e',
        'GIT_AUTHOR_NAME=' + p.author.name,
        '-e',
        'GIT_COMMITTER_NAME=' + p.author.name,
        '-e',
        'GIT_AUTHOR_EMAIL=' + p.author.email,
        '-e',
        'GIT_COMMITTER_EMAIL=' + p.author.email,
      ]
    : []
  return docker([
    'run',
    '-d',
    '--rm',
    '--read-only',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--tmpfs',
    '/tmp:mode=1777,exec',
    '-e',
    'HOME=/tmp',
    ...identity,
    '-e',
    'GIT_CONFIG_COUNT=1',
    '-e',
    'GIT_CONFIG_KEY_0=safe.directory',
    '-e',
    'GIT_CONFIG_VALUE_0=' + p.workspace,
    '--mount',
    mount,
    '-w',
    p.workspace,
    '--entrypoint',
    'sleep',
    image,
    '900',
  ])
}

// Use a builder-owned fixture, not a candidate command or its exit code.
export const scratchProbe = `set -eu
scratch=$(mktemp -d "$1/ew-probe.XXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
printf '#!/bin/sh\\nexit 0\\n' > "$scratch/check"
chmod 700 "$scratch/check"
"$scratch/check"
`

function verifyExecutableScratch(docker, box) {
  try {
    docker(['exec', box, 'sh', '-c', scratchProbe, 'scratch-probe', '/tmp'])
  } catch (error) {
    const detail = typeof error.status === 'number' ? 'exit ' + error.status : 'execution unavailable'
    throw new Error('Verification environment unavailable: executable /tmp fixture probe failed (' + detail + '). Candidate checks not run.')
  }
}

export function copyBundle(box, writer, writerStaging, run = execFileSync) {
  const temp = mkdtempSync(join(tmpdir(), 'ew-candidate-'))
  const file = join(temp, 'candidate.bundle')
  try {
    let fd = openSync(file, 'wx', 0o600)
    try {
      run('docker', ['exec', box, 'git', 'bundle', 'create', '-', 'HEAD'], {
        stdio: ['ignore', fd, 'inherit'],
      })
    } catch (error) {
      throw new Error('Cannot create the candidate Git bundle: ' + (error.code ?? error.status ?? error.message))
    } finally {
      closeSync(fd)
    }
    // Write as the configured writer user. Even UID 0 cannot traverse its private staging
    // directory when the container runs with all Linux capabilities dropped.
    fd = openSync(file, 'r')
    try {
      const receive = `set -eu
umask 077
cd "$1"
trap 'rm -f candidate.partial' EXIT
cat > candidate.partial
test "$(wc -c < candidate.partial)" -eq "$2"
mv -f candidate.partial candidate.bundle`
      run('docker', ['exec', '-i', writer, 'sh', '-c', receive, 'receive-bundle', writerStaging, String(fstatSync(fd).size)], {
        stdio: [fd, 'ignore', 'inherit'],
      })
    } catch (error) {
      throw new Error('Cannot write the candidate Git bundle in writer staging: ' + (error.code ?? error.status ?? error.message))
    } finally {
      closeSync(fd)
    }
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

export function checkoutReview(git, workspace, bundle, sha) {
  git(['init', '-q', workspace])
  git(['-C', workspace, 'fetch', '--no-tags', bundle, 'HEAD'])
  git(['-C', workspace, 'checkout', '--detach', sha])
}

function verifyStartingPoint(p, git) {
  if (['review', 'review-blocked', 'repair-paused', 'repair', 'regression'].includes(p.stage) && !p.partial && git('rev-parse', 'HEAD') !== p.candidate)
    throw new Error('Workspace HEAD differs from the recorded candidate. Reconcile it before resuming.')
  if (['implementation', 'repair'].includes(p.stage)) {
    const start = p.stage === 'repair' ? p.candidate : p.base
    const expected = p.partial ?? start
    if (p.partial && start !== 'unborn') git('merge-base','--is-ancestor',start,p.partial)
    if (
      git('branch', '--show-current') !== p.branch ||
      git('status', '--porcelain') ||
      (expected !== 'unborn' && git('rev-parse', 'HEAD') !== expected)
    )
      throw new Error('Implementation workspace changed. Inspect and reconcile the existing work before retrying.')
  }
}

export function validatedKind(p, git, document, url) {
  let kind = p.kind
  if (kind === 'brief' && /^## Question$/m.test(document)) kind = 'investigation-question'
  if (kind === 'brief') {
    const template = new URL(
      '../.agents/skills/workflow-investigate/references/investigation-brief.md',
      import.meta.url,
    )
    checkHandoff(document, readFileSync(template, 'utf8'), url, false)
    if (p.base !== 'unborn' && !document.includes(p.base))
      throw new Error('Brief must identify the inspected commit.')
  }
  if (kind === 'plan' && /^## Question$/m.test(document)) kind = 'planning-question'
  if (kind === 'plan') {
    const template = new URL('../.agents/skills/workflow-plan/references/implementation-plan.md', import.meta.url)
    checkHandoff(document, readFileSync(template, 'utf8'), url, true, p.briefName)
  }
  if (kind === 'repair' && /^\*\*Repair blocker:\*\* /m.test(document)) {
    if (git('rev-parse', 'HEAD') !== p.candidate || git('status', '--porcelain') ||
        git('branch', '--show-current') !== p.branch || field(document, 'Retained commit') !== p.candidate ||
        field(document, 'Branch') !== p.branch || field(document, 'Worktree') !== p.workspace)
      throw new Error('Blocked repair differs from the retained candidate workspace.')
    return 'repair-blocked'
  }
  if (kind === 'repair' || kind === 'candidate') {
    const sha = git('rev-parse', 'HEAD')
    const start = kind === 'repair' ? p.candidate : p.base
    if (sha === start) throw new Error('No new candidate commit was produced. Resume to retry the developer session.')
    git('merge-base', '--is-ancestor', start, sha)
    if (
      git('status', '--porcelain') ||
      git('branch', '--show-current') !== p.branch ||
      field(document, 'Candidate commit') !== sha ||
      field(document, 'Worktree') !== p.workspace ||
      field(document, 'Branch') !== p.branch
    )
      throw new Error('Handoff differs from the observed candidate workspace.')
  }
  if (kind === 'review' && field(document, 'Base commit') !== p.base)
    throw new Error('Review did not identify the starting commit.')
  return kind
}

const observationsSection = '\n\n## Builder observations\n'
const observationByteLimit = 8192
const observationCountLimit = 16

function excerpt(value, byteLimit) {
  if (Buffer.byteLength(value) <= byteLimit) return value
  let end = 0
  let size = 0
  for (const character of value) {
    size += Buffer.byteLength(character)
    if (size > byteLimit) break
    end += character.length
  }
  return value.slice(0, end)
}

function attachObservations(document, execution) {
  // Only the builder may introduce this section in a role handoff.
  const reservedHeading = /^\s*(?:#{1,6}[ \t]+)?(?:[*_`]+)?Builder[ \t]+observations(?:[*_`]+)?[ \t]*#*[ \t]*$/im
  if (reservedHeading.test(document)) throw new Error('Role handoff contains the reserved Builder observations heading.')

  const environment = excerpt(execution.environment, 256)
  const summary = {
    sessionId: execution.sessionId, candidate: execution.head, environment,
    environmentOmittedBytes: Buffer.byteLength(execution.environment) - Buffer.byteLength(environment),
    cleanup: execution.cleanup, commands: [], omittedCommands: execution.commands.length,
  }
  let remaining = observationByteLimit - Buffer.byteLength(observationsSection + JSON.stringify(summary))
  for (const observed of execution.commands.slice(0, observationCountLimit)) {
    const command = excerpt(observed.command, 384)
    const output = excerpt(observed.output, 1024)
    const entry = {
      command, exit: observed.exit, output, sourceHead: observed.sourceHead, finalHead: observed.finalHead,
      commandOmittedBytes: Buffer.byteLength(observed.command) - Buffer.byteLength(command),
      outputOmittedBytes: Buffer.byteLength(observed.output) - Buffer.byteLength(output),
    }
    const bytes = Buffer.byteLength(JSON.stringify(entry)) + (summary.commands.length ? 1 : 0)
    if (bytes > remaining) break
    summary.commands.push(entry)
    summary.omittedCommands--
    remaining -= bytes
  }
  return document + observationsSection + JSON.stringify(summary)
}

export async function drive({ docker, stage, writer, reader, staging, writerStaging, root, source, runRole = roleSession, registered = Boolean(process.env.EW_SERVICE_STATE) }) {
  const image = docker(['inspect', '--format', '{{.Image}}', reader])
  while (true) {
    const p = JSON.parse(stage(writer, 'packet'))
    if (!p.kind) return stage(writer, 'resume')
    if (p.kind === 'complete') return dispatchDeliveryRole({stage, writer, reader, staging, runRole}, 'complete')
    let box
    let scratch = p.scratch
    let revision = p.revision
    let role = p.stage
    try {
      if (p.reviewSource) {
        const input = startWorkspace(docker, image, root, source, { ...p, workspace: p.reviewSource, readonly: true })
        try {
          copyBundle(input, writer, writerStaging)
        } finally {
          docker(['rm', '-f', input])
        }
        checkoutReview(
          (args) => docker(['exec', writer, 'git', ...args]),
          p.workspace,
          writerStaging + '/candidate.bundle',
          p.candidate,
        )
      }
      if (!p.refresh) box = startWorkspace(docker, image, root, source, p)
      const git = (...args) => docker(['exec', box, 'git', ...args])
      if (p.kind === 'delivery') {
        if (!p.refresh && git('rev-parse', 'HEAD') !== p.candidate)
          throw new Error('Delivery workspace differs from reviewed candidate.')
        if (!p.refresh) copyBundle(box, writer, writerStaging)
        const delivery = JSON.parse(stage(writer, 'deliver', {revision}))
        const {status} = delivery
        revision = delivery.revision
        role = 'pr'
        if (status === 'Confirmed merge requires completion reconciliation.')
          return await dispatchDeliveryRole({stage, writer, reader, staging, runRole}, 'complete')
        if (status.startsWith('Manual delivery required.')) {
          if (registered) throw new Error('Confirm the trusted writer connection, project identity and delivery settings in Initiate, then retry the same mission.')
          return status
        }
        if (['delivery-head-changed', 'repair', 'review'].includes(delivery.stage)) continue
        if (!['delivery', 'delivered', 'regression'].includes(delivery.stage)) return status
        await dispatchDeliveryRole({stage, writer, reader, staging, runRole}, 'pr')
        if (delivery.stage === 'regression') continue
        if (delivery.autoMerge) {
          role = 'complete'
          return await dispatchDeliveryRole({stage, writer, reader, staging, runRole}, 'complete')
        }
        return status
      }
      let document = p.captured
      if (document && ['candidate', 'repair'].includes(p.kind)) {
        const start = p.kind === 'repair' ? p.candidate : p.base
        if (git('rev-parse', 'HEAD') === start && !(p.kind === 'repair' && /^\*\*Repair blocker:\*\* /m.test(document))) document = undefined
      }
      if (!document) {
        verifyStartingPoint(p, git)
        verifyExecutableScratch(docker, box)
        const sessionId = randomUUID()
        let execution
        if (p.kind === 'regression' || ['worker-evidence', 'repair-diagnosis'].includes(p.kind)) {
          if (git('status', '--porcelain')) throw new Error('Verification checkout is not clean.')
          execution = {head:p.candidate, artifact:p.candidate, clean:true, sessionId, commands:[],
            environment: docker(['exec', box, 'sh', '-c', 'uname -sm; node --version']).trim()}
        }
        const handoff = await runRole(reader, staging, p.prompt + (p.kind === 'regression' ? '\nUse Session: ' + sessionId + '\nBuilder measured source artifact and environment: ' + JSON.stringify(execution) + '\nRun each required command verbatim; report literal output excerpts.' : ''), box, sessionId, p.role, p.requested, execution ? observation => execution.commands.push(observation) : undefined)
        if (handoff?.sessionId !== sessionId || typeof handoff.result !== 'string' || !handoff.result.trim())
          throw new Error('Missing handoff from the dispatched session.')
        document = handoff.result
        if (execution) {
          docker(['rm', '-f', box])
          box = undefined
          docker(['exec', writer, 'rm', '-rf', '--', posix.dirname(p.workspace)])
          docker(['exec', writer, 'test', '!', '-e', posix.dirname(p.workspace)])
          scratch = false
          execution.cleaned = true
          execution.cleanup = {container: 'Removed', workspace: 'Removed and absence verified'}
        }
        if (['worker-evidence', 'repair-diagnosis'].includes(p.kind))
          document = attachObservations(document, execution)
        stage(writer, 'capture', { revision: p.revision, document, sessionId, modelEvidence: handoff.modelEvidence, execution })
      }
      if (['candidate','repair'].includes(p.kind) && /^\*\*Partial commit:\*\* /m.test(document))
        throw new Error('Incomplete implementation checkpoint. Resume the same issue for a fresh session.')
      const kind = validatedKind(p, git, document, p.url)
      console.error(stage(writer, 'result', { kind, revision: p.revision, document }))
    } catch (error) {
      const reason =
        typeof error.status === 'number' ? 'Builder operation failed with exit ' + error.status : error.message
      stage(writer, 'failure', { revision, reason: role === 'pr' ? 'PR session: ' + reason : reason })
      throw new Error(role + ' at revision ' + revision + ': ' + reason)
    } finally {
      if (box) docker(['rm', '-f', box])
      if (scratch) docker(['exec', writer, 'rm', '-rf', '--', posix.dirname(p.workspace)])
    }
  }
}

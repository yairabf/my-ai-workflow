#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { posix, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { operatorFile } from './mission/store.mjs'
import { dispatchDeliveryRole } from './builder/delivery-role.mjs'
import { drive } from './builder/drive.mjs'
import { ticketIdentity } from './builder-project.mjs'

const writer = process.env.EW_BUILDER_WRITER || 'openhands-canvas'
const reader = process.env.EW_BUILDER_READER || 'ew-pilot-reader'
const pack = fileURLToPath(new URL('./', import.meta.url))
function packRevision() {
  if (process.env.EW_PACK_REVISION) return process.env.EW_PACK_REVISION
  try {
    const git = (...args) => execFileSync('git',['-C',pack,...args],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()
    if (git('rev-parse','--show-toplevel') === dirname(resolve(pack))) return git('rev-parse','HEAD')
  } catch { /* Installed packages can use the operator-supplied release pin. */ }
}

const usage = `Usage: node engineering-workflows/builder-plan.mjs COMMAND OWNER/REPO ISSUE [OPERANDS]
  plan | get | run | regression | complete | status
  models-show | models-save CHOICES.json
  delivery-show | delivery-save CHOICES.json
  approvals-show | approvals-save CHOICES.json
  show HANDOFF_FILENAME
  approve PLAN_FILENAME REVISION
  investigation-answer | clarification | plan-feedback | continue | evidence | recover-handoff | delivery FILE.md REVISION
  refresh-delivery REVISION`

function docker(args, input) {
  return execFileSync('docker', args, {
    input,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'inherit'],
  }).trim()
}

function mounts(name) {
  return JSON.parse(docker(['inspect', '--format', '{{json .Mounts}}', name]))
}

function hostPath(source) {
  return source
    .replaceAll('\\', '/')
    .replace(/^([a-z]):\//i, (_, drive) => '/run/desktop/mnt/host/' + drive.toLowerCase() + '/')
}

function sharedRoot() {
  const setup = mounts(writer)
  const review = mounts(reader)
  const matches = review.filter(
    (r) =>
      r.Type === 'bind' &&
      !r.RW &&
      setup.some((w) => {
        const relative = posix.relative(w.Destination, r.Destination)
        return (
          w.Type === 'bind' &&
          w.RW &&
          !relative.startsWith('..') &&
          posix.join(hostPath(w.Source), relative) === hostPath(r.Source)
        )
      }),
  )
  if (matches.length !== 1)
    throw new Error(
      'Configure one matching writable/reader read-only project bind at the same container path.',
    )
  const mount = matches[0]
  const namespace = process.env.EW_BUILDER_NAMESPACE ?? 'ew-remote'
  if (!/^ew-[a-z0-9-]+$/.test(namespace)) throw new Error('Invalid registered workspace namespace.')
  const root = posix.join(mount.Destination, namespace)
  if (process.env.EW_SERVICE_STATE && posix.join(root,'mission-state') !== process.env.EW_SERVICE_STATE) throw new Error('Runner mount differs from registered state.')
  const source = posix.join(hostPath(mount.Source), namespace)
  const overlaps = (a, b) => a === b || a.startsWith(b + '/') || b.startsWith(a + '/')
  if (
    review.some(
      (m) =>
        m.RW &&
        (m.Destination.startsWith(root + '/') ||
          m.Destination === root ||
          overlaps(hostPath(m.Source), source)),
    )
  )
    throw new Error('Reader has a writable mount overlapping the project storage.')
  return {root, source}
}

async function main(args) {
  const [op, repo, number, ...extra] = args
  if (op === '--help') return console.log(usage)
  const operator = ['status','show','approve','investigation-answer','clarification','plan-feedback','continue','evidence','recover-handoff','delivery','refresh-delivery'].includes(op)
  const modelSettings = ['models-show', 'models-save', 'approvals-show', 'approvals-save', 'delivery-show', 'delivery-save'].includes(op)
  const count = modelSettings ? (op.endsWith('-save') ? 1 : 0) : !operator || op === 'status' ? 0 : ['show','refresh-delivery'].includes(op) ? 1 : 2
  if ((!operator && !modelSettings && !['get', 'plan', 'run', 'regression', 'complete'].includes(op)) || extra.length !== count) throw new Error(usage)
  if (op === 'refresh-delivery' && (!Number.isSafeInteger(Number(extra[0])) || !/^[1-9][0-9]*$/.test(extra[0]))) throw new Error('Supply the observed revision.')
  ticketIdentity(repo, number)
  const {root, source} = sharedRoot()
  const revisionPin = packRevision()
  const stages = new Map()
  function staging(container) {
    if (!stages.has(container)) {
      const dir = docker(['exec', container, 'mktemp', '-d', '/tmp/ew-builder.XXXXXXXX'])
      if (!/^\/tmp\/ew-builder\.[A-Za-z0-9]+$/.test(dir)) throw new Error('Invalid staging directory.')
      stages.set(container, dir)
      docker(['cp', pack + '.', container + ':' + dir])
    }
    return stages.get(container)
  }
  function stage(container, operation, data) {
    staging(container)
    return docker(
      [
        'exec',
        '-i',
        ...(revisionPin ? ['-e','EW_PACK_REVISION='+revisionPin] : []),
        ...(process.env.EW_SERVICE_STATE ? ['-e','EW_REGISTERED_DELIVERY=1'] : []),
        container,
        'node',
        stages.get(container) + '/builder/stage.mjs',
        operation,
        root,
        repo,
        number,
      ],
      data && JSON.stringify(data),
    )
  }
  try {
    if (modelSettings) {
      const choices = op.endsWith('-save') ? JSON.parse(operatorFile(extra[0])) : undefined
      // Approval settings have their own project-scoped lock. Revocation
      // must be possible while a long-running role holds the mission lock.
      if (op.startsWith('approvals-')) return console.log(stage(writer, op, choices))
      stage(writer, 'lock')
      try {
        return console.log(stage(writer, op, choices))
      } finally {
        stage(writer, 'unlock')
      }
    }
    if (operator) {
      const [name, at] = op === 'refresh-delivery' ? [undefined, extra[0]] : extra
      const mutating = count === 2 || op === 'refresh-delivery'
      const revision = Number(at)
      if (mutating && (!Number.isSafeInteger(revision) || revision <= 0)) throw new Error('Supply the observed revision.')
      const document = count === 2 && op !== 'approve' ? operatorFile(name) : undefined
      if (mutating) stage(writer, 'lock')
      try {
        return console.log(stage(writer, 'operator', {command: op, name, revision, document}))
      } finally {
        if (mutating) stage(writer, 'unlock')
      }
    }
    if (op === 'get') return console.log(stage(writer, 'get'))
    if (op === 'regression' || op === 'complete') {
      stage(writer, 'lock')
      try {
        console.log(await dispatchDeliveryRole({stage, writer, reader, staging: staging(reader)}, op))
        return
      } finally {
        stage(writer, 'unlock')
      }
    }
    if (op === 'run') {
      stage(writer, 'lock')
      try {
        const current = stage(writer, 'resume')
        if (!current) {
          const run = JSON.parse(stage(writer, 'open'))
          const preparation = JSON.parse(stage(reader, 'check', run))
          console.error(stage(writer, 'mark', {...run, ...preparation}))
          console.error(stage(writer, 'ready', run))
        }
        return console.log(await drive({docker, stage, writer, reader, staging: staging(reader), writerStaging: staging(writer), root, source}))
      } finally {
        stage(writer, 'unlock')
      }
    }
    stage(writer, 'lock')
    try {
      const run = JSON.parse(stage(writer, 'open-plan'))
      const preparation = run.completed?.initiate ?? JSON.parse(stage(reader, 'check', run))
      if (!run.completed?.initiate || !run.ready) console.error(stage(writer, 'mark', {...run, ...preparation}))
      const brief = run.completed?.investigate ?? JSON.parse(stage(reader, 'investigate', run))
      if (!run.completed?.investigate) stage(writer, 'save-brief', {...run, ...brief})
      const plan = run.completed?.plan ?? JSON.parse(stage(reader, 'plan', run))
      stage(writer, 'publish', {...run, ...plan})
      console.log(plan.document)
    } finally {
      stage(writer, 'unlock')
    }
  } finally {
    for (const [container, dir] of stages) {
      try {
        docker(['exec', '-u', '0', container, 'rm', '-rf', '--', dir])
      } catch {
        console.warn(`Warning: could not remove temporary directory ${dir} in ${container}.`)
      }
    }
  }
}

export async function runBuilderRequest(args) {
  try {
    await main(args)
  } catch (error) {
    if (typeof error.status === 'number') throw new Error('Builder command failed. See the stage diagnostic above.')
    throw error
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await runBuilderRequest(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

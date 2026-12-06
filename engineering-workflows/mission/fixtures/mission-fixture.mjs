import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

export const cli = fileURLToPath(new URL('../../mission-controller.mjs', import.meta.url))
export const issue = 'https://github.com/example/demo/issues/7'
export const commits = 'abcde'.split('').map((char) => char.repeat(40))

export function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ew-mission-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const state = join(dir, 'mission-state')
  const target = join(dir, 'checkout')
  const worktree = join(dir, 'worktree')
  mkdirSync(target)
  mkdirSync(worktree)
  let revision = 0
  let index = 0
  function file(text) {
    const path = join(dir, 'input-' + ++index + '.md')
    writeFileSync(path, issue + '\n\n' + text + '\n')
    return path
  }
  function raw(args, options = []) {
    return spawnSync(process.execPath, [...options, cli, '--state', state, ...args], { encoding: 'utf8' })
  }
  function accept(args, stage) {
    const result = raw(['--at', String(revision), ...args])
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.stdout.includes(' · ' + stage + ' · revision ' + ++revision), result.stdout)
    return result.stdout
  }
  function record(kind, input, stage) {
    return accept(['record', kind, file(input)], stage)
  }
  function reject(kind, input, expected) {
    const result = raw(['--at', String(revision), 'record', kind, file(input)])
    assert.equal(result.status, 1)
    assert.match(result.stderr, expected)
  }
  const setup = '# Readiness\n\n**Checkout:** ' + target + '\n**Base branch:** main\n\n## Readiness\n\nInitiate verified.'
  const mission = file('Goal: Show a fixture option in help.\n\nAcceptance: Help lists the option.')
  const submit = ['submit', 'example/demo', '7', mission]
  function saved(prefix) {
    return readdirSync(state).find((name) => name.startsWith(prefix + '-') && name.endsWith('.md'))
  }
  return { dir, state, target, worktree, raw, accept, record, reject, setup, submit, saved, file, syncRevision(value) { revision = value }, get revision() { return revision } }
}

export function implementation(f, revision, commit, repairDetails = '') {
  return [
    '# Implementation handoff',
    '**Approved plan** — ' + revision,
    '**Target:** example/demo',
    '**Branch:** feature/help',
    '**Worktree:** ' + f.worktree,
    '**Candidate commit** — ' + commit,
    '## Tasks\n\nPrivate developer notes.',
    repairDetails,
    '## Verification\n\nnode cli.mjs --help returned the option.',
  ].join('\n\n')
}

export function review(revision, commit, outcome, details = '') {
  return [
    '# Independent review',
    '**Mission and approved plan** — ' + revision,
    '**Target and base:** example/demo',
    '**Base branch:** main',
    '**Base commit:** ' + commits[4],
    '**Candidate** — ' + commit,
    '**Verdict** — ' + outcome,
    details,
    '## Acceptance criteria\n\nObserved the exact candidate.',
    '## Thermo review and required changes\n\nFindings are in the verdict.',
  ].join('\n\n')
}

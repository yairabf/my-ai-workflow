import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { changeMission, findMission, identity } from './mission/controller.mjs'
import { InputError, openStore, operatorFile, requireInput } from './mission/store.mjs'

import { showStatus } from './mission/status.mjs'

const pack = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
const usage = `Usage: node engineering-workflows/mission-controller.mjs --state DIR COMMAND
  submit OWNER/REPO ISSUE MISSION.md [--at REVISION]
  status [OWNER/REPO ISSUE]
  record KIND FILE.md --at REVISION
  approve PLAN_FILENAME --at REVISION

Kinds: ready, initialized-base, brief, investigation-question, investigation-answer, planning-question, clarification, plan, plan-feedback, candidate, review,
       evidence, repair, continue, delivery, head-changed`

function mutate(store, command, operands, at) {
  requireInput(at !== undefined || command === 'submit',
    'Supply --at with the revision shown by status.')
  const previous = at === undefined ? 0 : Number(at)
  requireInput(String(previous) === (at ?? '0'), 'Expected a valid revision in --at.')

  let payload
  if (command === 'submit') {
    requireInput(operands.length === 3, usage)
    payload = [identity(...operands.slice(0, 2)), operatorFile(operands[2])]
  } else if (command === 'record') {
    requireInput(operands.length === 2, usage)
    payload = [operands[0], operatorFile(operands[1])]
  } else {
    requireInput(operands.length === 1, usage)
    payload = operands
  }

  const { revision, replay } = changeMission(store, command, payload, previous)
  if (replay) console.log('Already accepted at revision ' + revision + '.')
  else showStatus(store, store.read(revision))
}

function main(args) {
  let parsed
  try {
    parsed = parseArgs({
      args, allowPositionals: true,
      options: { state: { type: 'string' }, at: { type: 'string' }, help: { type: 'boolean' } },
    })
  } catch (error) {
    if (!error.code?.startsWith('ERR_PARSE_ARGS_')) throw error
    throw new InputError(usage)
  }
  const { values, positionals: [command, ...operands] } = parsed
  if (values.help) return console.log(usage)
  requireInput(values.state && ['submit', 'status', 'record', 'approve'].includes(command), usage)
  const store = openStore(values.state, pack, command === 'submit')
  if (command === 'status') {
    requireInput(operands.length === 0 || operands.length === 2, usage)
    const key = operands.length ? identity(...operands) : null
    const { saved, current } = findMission(store, key)
    return showStatus(store, saved, current)
  }
  mutate(store, command, operands, values.at)
}

try {
  main(process.argv.slice(2))
} catch (error) {
  console.error(error instanceof InputError ? error.message :
    'Mission controller failed unexpectedly' + (error.code ? ' (' + error.code + ')' : '') + '. Check the input files and state directory.')
  process.exitCode = 1
}

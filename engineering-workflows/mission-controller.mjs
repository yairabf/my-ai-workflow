import { approvalChoices, saveApprovalSettings } from './mission/approval-settings.mjs'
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
  approvals-show OWNER/REPO ISSUE
  approvals-save OWNER/REPO ISSUE CHOICES.json
  record KIND FILE.md --at REVISION
  approve PLAN_FILENAME --at REVISION
  advance-plan PLAN_FILENAME --at REVISION

Kinds: ready, initialized-base, brief, investigation-question, investigation-answer, planning-question, clarification, plan, plan-feedback, candidate, review,
       evidence, repair, repair-blocked, continue, delivery, delivery-review, delivery-repair, regression, head-changed`

function mutate(store, command, operands, at, projectId, remote) {
  requireInput(at !== undefined || command === 'submit',
    'Supply --at with the revision shown by status.')
  const previous = at === undefined ? 0 : Number(at)
  requireInput(String(previous) === (at ?? '0'), 'Expected a valid revision in --at.')

  let payload
  if (command === 'submit') {
    requireInput(operands.length === 3, usage)
    payload = [identity(...operands.slice(0, 2), projectId), operatorFile(operands[2])]
  } else if (command === 'record') {
    requireInput(operands.length === 2, usage)
    payload = [operands[0], operatorFile(operands[1])]
  } else {
    requireInput(operands.length === 1, usage)
    payload = operands
  }

  const { revision, replay } = changeMission(store, command, payload, previous, remote)
  if (replay) console.log('Already accepted at revision ' + revision + '.')
  else showStatus(store, store.read(revision), true, remote)
}

function main(args) {
  let parsed
  try {
    parsed = parseArgs({
      args, allowPositionals: true,
      options: { state: { type: 'string' }, at: { type: 'string' }, help: { type: 'boolean' }, 'project-id': {type:'string'}, remote:{type:'boolean'} },
    })
  } catch (error) {
    if (!error.code?.startsWith('ERR_PARSE_ARGS_')) throw error
    throw new InputError(usage)
  }
  const { values, positionals: [command, ...operands] } = parsed
  if (values.help) return console.log(usage)
  requireInput(values.state && ['submit', 'status', 'record', 'approve', 'advance-plan', 'approvals-show', 'approvals-save'].includes(command), usage)
  const store = openStore(values.state, pack, ['submit', 'approvals-save', 'approvals-show'].includes(command))
  if (command === 'approvals-show' || command === 'approvals-save') {
    requireInput(operands.length === (command === 'approvals-save' ? 3 : 2), usage)
    const key = identity(...operands.slice(0, 2))
    if (command === 'approvals-save') saveApprovalSettings(store, key.repository, JSON.parse(operatorFile(operands[2])))
    return console.log(JSON.stringify(approvalChoices(store, key.repository)))
  }
  if (command === 'status') {
    requireInput(operands.length === 0 || operands.length === 2, usage)
    const key = operands.length ? identity(...operands) : null
    const { saved, current } = findMission(store, key)
    return showStatus(store, saved, current, values.remote)
  }
  requireInput(values['project-id'] === undefined || command === 'submit', 'A project ID can only be bound on mission submission.')
  const projectId = values['project-id'] === undefined ? undefined : Number(values['project-id'])
  mutate(store, command, operands, values.at, projectId, values.remote)
}

try {
  main(process.argv.slice(2))
} catch (error) {
  console.error(error instanceof InputError ? error.message :
    'Mission controller failed unexpectedly' + (error.code ? ' (' + error.code + ')' : '') + '. Check the input files and state directory.')
  process.exitCode = 1
}

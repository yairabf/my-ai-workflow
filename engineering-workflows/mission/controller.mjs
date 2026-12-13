import { completion } from './lifecycle.mjs'
import { readFileSync } from 'node:fs'
import { hasTemplatePlaceholders } from '../builder/handoff.mjs'
import { captureApprovalSettings, effectiveApproval, withApprovalLock, resolvedApprovalProject } from './approval-settings.mjs'
import { ticketIdentity } from '../builder-project.mjs'
import { digest, InputError, operatorFile, requireInput } from './store.mjs'
import { approve, issueUrl, record } from './transitions.mjs'

export function identity(repository, number, projectId) {
  try {
    const key = ticketIdentity(repository, number)
    if (projectId !== undefined) {
      requireInput(Number.isSafeInteger(projectId) && projectId > 0, 'Invalid resolved project ID.')
      key.projectId = projectId
    }
    return key
  } catch (error) {
    throw new InputError(error.message, 'invalid_input')
  }
}

function submit(store, key, text, startedRevision) {
  const file = store.saveArtifact('mission', '# Mission\n\n' + issueUrl(key) + '\n\n' + text)
  return {
    ...key, file, startedRevision, approvalGrants: captureApprovalSettings(store, key.repository, key.projectId), stage: 'preparation', notes: [], plans: [], candidates: [],
    delivery: [], failedRepairs: 0, round: 0,
  }
}

const planTemplate = new URL('../.agents/skills/workflow-plan/references/implementation-plan.md', import.meta.url)

export function planDecision(store, mission, remote = false, gh) {
  const grant = effectiveApproval(store, mission, 'plan')
  if (!grant.allowed) return grant
  if (remote || mission.projectId !== undefined) {
    const project = resolvedApprovalProject(mission, gh)
    if (!project.allowed) return project
  }
  const text = operatorFile(store.artifact(mission.plans.at(-1).file))
  const readiness = text.match(/^\*\*Plan readiness:\*\*.*$/gm) ?? []
  if (readiness.length !== 1 || readiness[0] !== '**Plan readiness:** Scoped and unambiguous' ||
      /^## Question$/m.test(text) || hasTemplatePlaceholders(text, readFileSync(planTemplate, 'utf8')))
    return {allowed: false, reason: 'Human decision required: plan scope, criteria or verification readiness must be confirmed.'}
  return grant
}

export function changeMission(store, command, payload, previous, remote = false, gh) {
  if (command === 'advance-plan' || command === 'record' && payload[0] === 'plan') {
    const revision = store.revisions()[0]
    requireInput(revision, 'No saved mission. Use submit first.')
    const mission = store.read(revision).mission
    return withApprovalLock(store, mission.repository, () => change(store, command, payload, previous, remote, gh), mission.projectId)
  }
  return change(store, command, payload, previous, remote, gh)
}

function change(store, command, payload, previous, remote, gh) {
  requireInput(Number.isSafeInteger(previous) && previous >= 0 && previous < Number.MAX_SAFE_INTEGER,
    'Expected a valid revision in --at.', 'invalid_input')
  const revisions = store.revisions()
  const latest = revisions[0] ?? 0
  const request = digest(JSON.stringify([command, ...payload]))
  if (revisions.includes(previous + 1) && store.read(previous + 1).request === request) {
    return { revision: previous + 1, replay: true }
  }

  requireInput(previous === latest, 'State advanced. Run status before trying again.', 'stale_revision')
  let mission = latest ? store.read(latest).mission : null
  if (command === 'submit') {
    requireInput(!mission || completion(store, mission), 'A mission is already active. Run status to resume it.', 'active_mission')
    mission = submit(store, ...payload, latest + 1)
    if (remote && mission.projectId !== undefined && !mission.approvalGrants.problem &&
        !mission.approvalGrants.plan && !mission.approvalGrants.merge)
      mission.automaticRepairDiagnosis = true
  } else {
    requireInput(mission, 'No saved mission. Use submit first.')
    if (command === 'record') {
      record(mission, ...payload, store)
      if (payload[0] === 'plan') {
        const decision = planDecision(store, mission, remote, gh)
        if (decision.allowed) approve(mission, mission.plans.at(-1).file, store, 'Advance project grant ' + decision.grant)
      }
    } else if (command === 'advance-plan') {
      requireInput(mission.stage === 'approval' && mission.plans.at(-1).file === payload[0], 'Expected current pending plan.')
      const decision = planDecision(store, mission, remote, gh)
      requireInput(decision.allowed, decision.reason)
      approve(mission, payload[0], store, 'Advance project grant ' + decision.grant)
    } else {
      approve(mission, payload[0], store)
      mission.plans.at(-1).humanDecisionRevision = previous
    }
  }
  if (store.save(latest + 1, request, mission)) return { revision: latest + 1, replay: false }
  if (store.read(latest + 1).request === request) return { revision: latest + 1, replay: true }
  throw new InputError('State advanced. Run status before trying again.', 'stale_revision')
}

export function findMission(store, key) {
  const revisions = store.revisions()
  for (const revision of revisions) {
    const saved = store.read(revision)
    if (!key || (saved.mission.repository === key.repository && saved.mission.number === key.number))
      return { saved, current: revision === revisions[0] }
  }
  throw new InputError('No saved mission matches this request. Check --state and the ticket identity.', 'missing_mission')
}

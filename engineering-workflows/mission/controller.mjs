import { requireNative, requireNativeIntake } from './external-restriction.mjs'
import { completion } from './lifecycle.mjs'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { hasTemplatePlaceholders } from '../builder/handoff.mjs'
import { captureApprovalSettings, effectiveApproval, withApprovalLock, resolvedApprovalProject } from './approval-settings.mjs'
import { ticketIdentity } from '../builder-project.mjs'
import { digest, InputError, operatorFile, requireInput } from './store.mjs'
import { approve, field, issueUrl, record } from './transitions.mjs'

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

// The store shares a revision namespace. Only records from the selected
// attempt participate in its revision check.
export function missionRevisions(store, mission, revisions = store.revisions()) {
  return revisions.filter(revision => {
    if (revision < mission.startedRevision) return false
    const saved = store.readMetadata(revision).mission
    return saved.startedRevision === mission.startedRevision &&
      saved.projectId === mission.projectId && saved.repository === mission.repository && saved.number === mission.number
  })
}

export function activeMissions(store, project, revisions = store.revisions()) {
  const seen = new Set()
  const active = []
  for (const revision of revisions) {
    const saved = store.readMetadata(revision)
    const mission = saved.mission
    if (mission.projectId !== project.projectId || mission.repository !== project.repository || seen.has(mission.number)) continue
    seen.add(mission.number)
    if (!completion(store, mission)) active.push(saved)
  }
  return active
}

export function scopedStore(store, mission) {
  return {...store, revisions: () => missionRevisions(store, mission),
    resolutionScope: mission.startedRevision,
    ownsReview: file => mission.candidates.some(candidate=>candidate.reviews.some(review=>review.file===file))}
}

export function changeMission(store, command, payload, previous, remote = false, gh, options) {
  if (command === 'advance-plan' || command === 'record' && payload[0] === 'plan') {
    const revision = options?.mission ? previous : store.revisions()[0]
    requireInput(revision, 'No saved mission. Use submit first.')
    const mission = store.read(revision).mission
    return withApprovalLock(store, mission.repository, () => change(store, command, payload, previous, remote, gh, options), mission.projectId)
  }
  return change(store, command, payload, previous, remote, gh, options)
}

// Older private missions predate the plan flag. Match their private workspace
// or the exact concurrent admission and submission, never just a ticket number.
export function privateHistory(store,mission) {
  if (!store.root || !mission.projectId || !mission.startedRevision) return false
  const key = [mission.projectId,mission.number,mission.startedRevision].join('-')
  if (existsSync(join(store.root,'private-'+key))) return true
  const previous = mission.startedRevision - 1
  const names = readdirSync(store.root)
  const starts = names.filter(name=>/^start-[a-f0-9]{64}-\d+\.json$/.test(name) && name.endsWith('-'+previous+'.json'))
  if (!starts.length) return false
  const request = store.readMetadata(mission.startedRevision).request
  const concurrent = new Set()
  let damaged = false
  for (const name of names) {
    if (!/^concurrent-admission-\d+\.json$/.test(name)) continue
    let id
    try { id = JSON.parse(readFileSync(join(store.root,name),'utf8'))?.id }
    catch { damaged = true; continue }
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) { damaged = true; continue }
    concurrent.add('start-'+id+'-'+previous+'.json')
  }
  // Positive private evidence wins even when other attempts are unreadable.
  let ambiguous = false
  for (const name of starts) {
    if (!damaged && !concurrent.has(name)) continue
    let submission
    try { submission = JSON.parse(readFileSync(join(store.root,name),'utf8'))?.submission }
    catch { ambiguous = true; continue }
    if (typeof submission !== 'string') { ambiguous = true; continue }
    if (submission !== request) continue
    if (concurrent.has(name)) return true
    ambiguous = true
  }
  requireInput(!ambiguous,'Cannot determine private mission history. Repair damaged admission or start records.')
  return false
}

function change(store, command, payload, previous, remote, gh, options) {
  requireInput(Number.isSafeInteger(previous) && previous >= 0 && previous < Number.MAX_SAFE_INTEGER,
    'Expected a valid revision in --at.', 'invalid_input')
  const budgetDecision = command === 'record' && payload[0] === 'continue' &&
    field(payload[1],'Budget decision',{optional:true}) !== undefined
  const request = digest(JSON.stringify([command, ...payload, ...(options?.admission ? [options.admission] : options?.mission ? [previous] : [])]))
  while (true) {
    const revisions = store.revisions()
    const latest = revisions[0] ?? 0
    const selected = options?.mission ? missionRevisions(store, options.mission, revisions) : revisions
    const replay = selected.find(revision => revision > previous &&
      (options?.mission || options?.admission || revision === previous + 1) &&
      store.readMetadata(revision).request === request)
    if (replay && !budgetDecision) return {revision:replay,replay:true}
    if (!options?.admission)
      requireInput(previous === (selected[0] ?? 0), 'State advanced. Run status before trying again.', 'stale_revision')
    const revision = latest + 1
    requireInput(Number.isSafeInteger(revision), 'Revision capacity exceeded.')
    let mission = selected.length ? store.read(selected[0]).mission : null
    if (command === 'submit') {
      requireNativeIntake(store)
      requireInput(options?.admission ? !activeMissions(store, payload[0], revisions).some(saved => saved.mission.number === payload[0].number) :
        !mission || completion(store, mission), 'A mission is already active. Run status to resume it.', 'active_mission')
      mission = submit(store, ...payload, revision)
      if (options?.admission) mission.privatePlan = true
      if (remote && mission.projectId !== undefined && !mission.approvalGrants.problem &&
          !mission.approvalGrants.plan && !mission.approvalGrants.merge)
        mission.automaticRepairDiagnosis = true
    } else {
      requireInput(mission, 'No saved mission. Use submit first.')
      requireNative(mission,store)
      if (command === 'record') {
        if (!mission.privatePlan && ['plan','candidate','repair','review','delivery-repair','delivery-review','head-changed','resume-delivery'].includes(payload[0]) &&
            (options?.privateDispatch || privateHistory(store,mission))) mission.privatePlan = true
        if (['candidate','repair'].includes(payload[0]) && options?.privateDispatch)
          field(payload[1],'Coder session')
        if (['candidate','repair'].includes(payload[0]) && !options?.privateDispatch)
          requireInput(!mission.privatePlan && !field(payload[1],'Coder session',{optional:true}) && !mission.candidates.at(-1)?.coder,
            'Only the private supervisor can record a private candidate.')
        if (payload[0] === 'review' && !options?.privateDispatch)
          requireInput(!mission.privatePlan && !mission.candidates.at(-1)?.coder && !field(payload[1],'Reviewer session',{optional:true}),
            'Only the private supervisor can record a private review.')
        if (payload[0] === 'resume-delivery') {
          const pr = mission.delivery.at(-1)?.pr
          requireInput(mission.stage === 'delivery-head-changed' && pr,'No changed PR to reconcile.')
          requireInput(mission.privatePlan || mission.candidates.at(-1)?.coder,'Only private missions can resume a restored PR.')
          const read = gh ?? ((...args)=>execFileSync('gh',args,{encoding:'utf8',timeout:30000}))
          const live = JSON.parse(read('pr','view',pr,'-R',mission.repository,'--json','url,state,headRefOid,headRefName,baseRefName,isCrossRepository'))
          requireInput(live.url === pr && live.state === 'OPEN' && live.isCrossRepository === false &&
            live.headRefName === 'workflow/issue-'+mission.number && live.baseRefName === mission.ready.base && live.headRefOid === mission.candidates.at(-1).sha,
            'Restore the reviewed head on the original open PR before resuming delivery.')
        }
        record(mission, ...payload, options?.mission ? scopedStore(store,mission) : store, previous)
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
    options?.beforeSave?.(revision, request)
    if (store.save(revision, request, mission)) return {revision, replay:false}
    if (!options) {
      if (!budgetDecision && store.readMetadata(revision).request === request) return {revision,replay:true}
      throw new InputError('State advanced. Run status before trying again.', 'stale_revision')
    }
  }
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

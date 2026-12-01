import { ticketIdentity } from '../builder-project.mjs'
import { digest, InputError, requireInput } from './store.mjs'
import { approve, issueUrl, record } from './transitions.mjs'

export function identity(repository, number) {
  try {
    return ticketIdentity(repository, number)
  } catch (error) {
    throw new InputError(error.message, 'invalid_input')
  }
}

function submit(store, key, text) {
  const file = store.saveArtifact('mission', '# Mission\n\n' + issueUrl(key) + '\n\n' + text)
  return {
    ...key, file, stage: 'preparation', notes: [], plans: [], candidates: [],
    delivery: [], failedRepairs: 0, round: 0,
  }
}

export function changeMission(store, command, payload, previous) {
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
    requireInput(!mission || mission.stage === 'delivered', 'A mission is already active. Run status to resume it.', 'active_mission')
    mission = submit(store, ...payload)
  } else {
    requireInput(mission, 'No saved mission. Use submit first.')
    if (command === 'record') record(mission, ...payload, store)
    else approve(mission, payload[0], store)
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

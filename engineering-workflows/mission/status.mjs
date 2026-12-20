import { diagnosisOnly } from './external-restriction.mjs'
import { repairEvidence, repairPause, needsRepairDiagnosis, remainingRepairs } from './transitions.mjs'
import { currentRegression } from './regression.mjs'
import { effectiveApproval, resolvedApprovalProject } from './approval-settings.mjs'
import { planDecision } from './controller.mjs'
function displayReview(mission, show, candidate) {
  console.log('Candidate: ' + candidate.sha)
  show('Test evidence', candidate.evidence)
  for (const review of candidate.reviews) show('Review (' + review.verdict + ')', review.file)
  if (candidate.round) {
    console.log('Repair handoff reference: ' + candidate.file)
    show('Prior review requesting changes', candidate.requestedBy.file)
  }
  const supplemental = mission.notes.filter((note) => ['evidence', 'worker-evidence'].includes(note.kind) && note.candidateIndex === mission.candidates.length - 1)
  for (const note of supplemental) show('Supplemental evidence', note.file)
}

const next = {
  preparation: 'Run Initiate or verify readiness for the target checkout, then record ready.',
  investigation: 'Run Investigator with assigned workspace access, then record brief or investigation-question.',
  'investigation-waiting': 'Record investigation-answer for the saved question to resume.',
  'planning-waiting': 'Record clarification with the saved planning question filename and an Answer section.',
  planning: 'Run Planner in a fresh read-only session, then record plan or clarification.',
  approval: 'Approve this exact plan filename, record plan-feedback, or resume an eligible advance decision.',
  implementation: 'Run Developer in a fresh session on a dedicated branch and worktree, then record candidate.',
  review: 'Run Reviewer in a fresh read-only session for the candidate SHA, then record review.',
  'review-blocked': 'Record the missing evidence to resume this review, or submit a revised commit for fresh review.',
  repair: 'Give Developer the outstanding findings and approved plan in the existing worktree, then record repair.',
  'repair-paused': 'Human decision required. Review the outstanding findings before using record continue to authorize one more repair.',
  delivery: 'Follow GitHub delivery for the passing SHA and record the PR, CI, and advisory review results.',
  'delivery-head-changed': 'Submit the reported PR head as a candidate for fresh review before delivering it.',
  regression: 'Run independent Regression for the reviewed PR head.',
  'regression-blocked': 'Resolve missing regression coverage, then use record continue with a Resolution field and the current revision to authorize one retry.',
  delivered: 'Run Complete to apply an effective merge grant or confirm an explicit human merge of the current head.',
}

function displayRepairs(mission, show) {
  const repairs = mission.candidates.filter((candidate) => candidate.round)
  show('Initial review requesting changes', repairs[0]?.requestedBy.file)
  for (const repair of repairs) {
    console.log('Repair ' + repair.round + ' candidate: ' + repair.sha)
    show('Repair handoff', repair.file)
    for (const review of repair.reviews) show('Review (' + review.verdict + ')', review.file)
  }
}

function displayDelivery(mission, show, candidate) {
  console.log('Passing SHA: ' + candidate.sha)
  show('Passing review', candidate.reviews.at(-1).file)
  show('Test evidence', candidate.evidence)
  const result = mission.delivery.at(-1)
  if (result?.head === candidate.sha && !result.changed) {
    console.log('PR: ' + result.pr)
    console.log('CI: ' + result.ci + ' · Advisory review: ' + result.advisory)
    console.log('Verification checks: ' + (result.verificationChecks ? JSON.stringify(result.verificationChecks) : 'not recorded; consult the configured CI policy'))
    if (result.advisoryEvidence) console.log('Advisory evidence: ' + result.advisoryEvidence)
    show('Delivery evidence', result.file)
  }
}

export function showStatus(store, { mission, revision }, current = true, remote = false) {
  const show = (label, name) => {
    if (name) console.log(label + ': ' + store.artifact(name))
  }
  const { stage } = mission
  console.log(`${mission.repository}#${mission.number} · ${stage} · revision ${revision}`)
  if (diagnosisOnly(mission,store)) {
    const state = mission.externalCI
    console.log('External CI diagnosis only. '+(state?.reason ?? 'Await authenticated admission.'))
    if (state) console.log(`Decision: ${state.decision} · Failure: ${state.failure} · Run: ${state.run}`)
    return
  }
  show('Mission', mission.file)
  show('Target context', mission.ready?.file)
  if (['planning', 'planning-waiting', 'approval'].includes(stage)) {
    show('Investigation brief', mission.brief)
    if (stage === 'planning-waiting') show('Planner question', mission.notes.at(-1).file)
    if (stage === 'planning') show('Plan draft to revise', mission.plans.at(-1)?.file)
    for (const note of mission.notes.filter(({ kind }) => ['clarification', 'plan-feedback'].includes(kind))) {
      show(note.kind === 'clarification' ? 'Planning clarification' : 'Plan feedback', note.file)
    }
  }
  if (['investigation', 'investigation-waiting', 'planning'].includes(stage)) {
    for (const note of mission.notes.filter(note => note.kind.startsWith('investigation-')))
      show(note.kind === 'investigation-question' ? 'Investigator question' : 'Operator answer', note.file)
  }
  const plan = mission.plans.at(-1)
  if (stage === 'approval') {
    show('Pending plan', plan.file)
    console.log('Plan filename: ' + plan.file)
    const decision = planDecision(store, mission, remote)
    console.log('Plan gate: ' + (decision.allowed ? 'Advance grant available; plan readiness must be confirmed.' : decision.reason))
  }
  show('Approved plan', plan?.approved)
  if (plan?.authority) console.log('Plan approval authority: ' + plan.authority)
  const candidate = mission.candidates.at(-1)
  if (['review', 'review-blocked', 'repair', 'repair-paused'].includes(stage)) {
    console.log('Unsuccessful repairs: ' + mission.failedRepairs + ' · Remaining automatic repair rounds: ' +
      remainingRepairs(mission))
  }
  if (['review', 'review-blocked'].includes(stage)) displayReview(mission, show, candidate)
  if (['repair', 'repair-paused'].includes(stage)) {
    show('Latest implementation handoff', candidate.file)
    show('Outstanding findings', repairEvidence(candidate))
    const decision = mission.notes.findLast((note) => note.kind === 'continue')
    if (stage === 'repair') show('Operator repair decision', decision?.file)
    if (stage === 'repair-paused') displayRepairs(mission, show)
  }
  if (['delivery', 'delivered', 'regression', 'regression-blocked'].includes(stage)) {
    displayDelivery(mission, show, candidate)
  }
  if (['delivery', 'delivered'].includes(stage)) {
    let decision = effectiveApproval(store, mission, 'merge')
    if (decision.allowed && (remote || mission.projectId !== undefined)) {
      const project = resolvedApprovalProject(mission)
      if (!project.allowed) decision = project
    }
    console.log('Merge gate: ' + (mission.failedRepairs >= 2 ? 'Automatic repair budget exhausted; human decision required.' :
      decision.allowed ? 'Advance grant available; live head, checks and protections must pass.' : decision.reason))
  }
  if (stage === 'delivery-head-changed') {
    const result = mission.delivery.at(-1)
    console.log('PR: ' + result.pr)
    console.log('Reported PR head: ' + result.head)
    show('Delivery evidence', result.file)
  }
  console.log('Next: ' + nextAction(mission, current))
}

export function nextAction(mission, current) {
  if (mission.externalCI) return 'External CI diagnosis only. '+mission.externalCI.reason
  if (!current) return 'Historical record. Run status for the current mission.'
  const { stage } = mission
  const candidate = mission.candidates.at(-1)
  let action = next[stage]
  if (stage === 'delivery-head-changed' && (mission.privatePlan || candidate?.coder))
    return 'Restore the reviewed SHA on the original PR, then record resume-delivery with Candidate, Review, PR, Observation and a Resolution section.'
  if (['repair','repair-paused'].includes(stage) && candidate?.repairFailure === 'advisory' &&
      candidate.reviews.at(-1)?.verdict === 'Pass')
    return 'Correct the advisory or record skip-advisory with Candidate, Review, Repair round and a Resolution section to retain the passing candidate.'
  const pause = repairPause(mission)
  if (pause && mission.automaticRepairDiagnosis) {
    if (needsRepairDiagnosis(mission)) return 'Investigate the unsuccessful repairs in a fresh session on the retained candidate.'
    const diagnosis = mission.notes.findLast(note => note.kind === 'repair-diagnosis')
    return 'Automatic repair could not complete. ' + (diagnosis?.outcome === 'Blocked' ? diagnosis.details : pause.diagnosis)
  }
  if (stage === 'review' && mission.delivery.at(-1)?.failure && mission.delivery.at(-1)?.head === candidate?.sha)
    return 'Diagnose the current blocking checks or findings in an independent read-only session.'
  if (stage === 'regression-blocked' && mission.automaticRepairDiagnosis)
    return 'Regression remains blocked after independent verification. See ' + candidate.regression.at(-1).file
  if (pause) return pause.diagnosis + ' ' + action
  if (stage === 'delivered' && !currentRegression(mission)) return next.regression
  if (stage === 'delivery' && mission.repairRefresh)
    return 'Refresh the blocking evidence before dispatching the reserved repair.'
  if (stage === 'delivery' && mission.delivery.at(-1)?.head === candidate.sha && !mission.delivery.at(-1).changed) {
    const { ci, advisory } = mission.delivery.at(-1)
    const blocking = mission.delivery.at(-1).ciPolicy !== 'non-blocking'
    if (blocking && ci === 'Failed') action = 'Investigate the failed CI checks. Submit any new PR head as a candidate for review.'
    else if (blocking && ['Pending', 'Unavailable'].includes(ci)) action = 'Wait for the required CI checks and record their results.'
    else if (advisory === 'Pending') action = 'Review the advisory findings and record their disposition.'
  }
  return action
}

import { issueUrl } from '../builder-project.mjs'
export { issueUrl } from '../builder-project.mjs'
import { validateRegressionEvidence, currentRegression, parseRegressionEvidence } from './regression.mjs'
import { readRecipe } from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'
import { readDeliverySettings } from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import { ready as deliveryReady } from '../.agents/skills/workflow-pr/scripts/delivery-gates.mjs'
import { parseVerificationChecks } from '../builder/verification.mjs'
import { lstatSync, realpathSync, readFileSync } from 'node:fs'
import { isAbsolute, resolve, join } from 'node:path'
import { containsPath, InputError, operatorFile, requireInput } from './store.mjs'

const shaPattern = /^[a-f0-9]{40}$|^[a-f0-9]{64}$/i

function populatedSection(text, title) {
  const [, ...matches] = text.split('\n## ' + title + '\n')
  const section = matches.length === 1 && matches[0].split('\n## ')[0].trim()
  requireInput(section, 'Expected one populated Markdown section named ' + title + '.')
  return section
}

export function field(text, name) {
  const values = text.split('\n').flatMap((line) => {
    const match = new RegExp('^(?:[-*] )?\\*\\*' + name + '(?::\\*\\*|\\*\\* *(?:—|:)) +(.+)$').exec(line)
    return match ? [match[1].trim()] : []
  })
  requireInput(values.length === 1 && values[0], 'Expected one Markdown field named ' + name + '.')
  return values[0].replace(/^`([^`]+)`$/, '$1')
}

function references(text, artifact, description) {
  const citations = text.match(/[a-z-]+-[a-f0-9]{64}\.md/g) ?? []
  requireInput(citations.includes(artifact), 'Handoff must reference the current ' + description + '.')
  if (description === 'approved plan') {
    const approvedPlans = new Set(citations.filter((name) => name.startsWith('approved-plan-')))
    requireInput(approvedPlans.size === 1, 'Handoff must reference exactly one approved plan.')
  }
}

export function matchesTicket(mission, text) {
  const citations = text.match(/https?:\/\/[^\s<>"'`()\[\]]+/gi) ?? []
  const expected = issueUrl(mission)
  requireInput(citations.some((url) => url.replace(/[.,;:!]+$/, '').toLowerCase() === expected),
    'Handoff must reference ' + expected + '.')
}

function sha(value) {
  const clean = value.replace(/^`([a-f0-9]+)`$/i, '$1')
  requireInput(shaPattern.test(clean), 'Expected a full candidate Git SHA.')
  return clean.toLowerCase()
}

function atStage(mission, kind, ...stages) {
  requireInput(stages.includes(mission.stage), 'Cannot record ' + kind + ' during ' + mission.stage + '. Run status.')
}

function ready(mission, text, store, initialized = false) {
  atStage(mission, 'ready', initialized ? 'implementation' : 'preparation')
  const checkout = field(text, 'Checkout')
  requireInput(isAbsolute(checkout) && lstatSync(checkout, { throwIfNoEntry: false })?.isDirectory(),
    'Checkout must name an existing absolute target checkout directory.')
  const canonicalCheckout = realpathSync(checkout)
  requireInput(!containsPath(canonicalCheckout, store.root),
    'Choose a state directory outside the target checkout.')
  populatedSection(text, 'Readiness')
  if (initialized) {
    const previous = operatorFile(store.artifact(mission.ready.file))
    requireInput(field(previous, 'Starting commit') === 'unborn' && !mission.candidates.length &&
      canonicalCheckout === mission.ready.checkout && field(text, 'Base branch') === mission.ready.base,
      'Expected the original unborn checkout and base branch before the first candidate.')
    sha(field(text, 'Starting commit'))
    delete mission.brief
    mission.plans = []
  }
  mission.ready = { file: store.saveArtifact('ready', text), base: field(text, 'Base branch'), checkout: canonicalCheckout }
  mission.stage = 'investigation'
}

function brief(mission, text, store) {
  atStage(mission, 'brief', 'investigation')
  for (const title of ['Mission', 'Repository context', 'Verified findings']) populatedSection(text, title)
  mission.brief = store.saveArtifact('brief', text)
  mission.stage = 'planning'
}

function plan(mission, text, store) {
  atStage(mission, 'plan', 'planning', 'approval', 'implementation')
  references(populatedSection(text, 'Mission and evidence'), mission.brief, 'investigation brief')
  for (const title of ['Planned changes', 'Acceptance criteria', 'Verification']) populatedSection(text, title)
  const approval = populatedSection(text, 'Human approval')
  requireInput(approval.split('\n').includes('**Decision:** Pending') && field(text, 'Decision') === 'Pending',
    'A submitted plan must have one Pending decision.')
  requireInput(!/^\*\*(?:Approval authority|Approved revision):\*\*/m.test(text),
    'A submitted plan may not contain approval authority or an approved revision.')
  const file = store.saveArtifact('plan', text)
  requireInput(mission.stage === 'planning' || mission.plans.at(-1)?.file !== file,
    'This is already the current plan revision. Run status.')
  mission.plans.push({ file })
  mission.stage = 'approval'
}

export function approve(mission, expected, store, authority = 'Human decision') {
  atStage(mission, 'approval', 'approval')
  const plan = mission.plans.at(-1)
  requireInput(expected === plan.file, 'Approval must name the current pending plan file.')
  const text = operatorFile(store.artifact(plan.file))
  const approved = text.replace(/^\*\*Decision:\*\* Pending$/m, '**Decision:** Approved')
  requireInput(approved !== text, 'Expected the plan decision on a line reading **Decision:** Pending.')
  plan.authority = authority
  plan.approved = store.saveArtifact('approved-plan', approved + '\n\n**Approval authority:** ' + authority + '\n**Approved revision:** ' + plan.file + '\n')
  mission.stage = 'implementation'
}

export function repairEvidence(candidate) {
  return candidate.deliveryRepair ?? (candidate.regression?.at(-1)?.outcome === 'Product failure' ? candidate.regression.at(-1).file : candidate.reviews.at(-1).file)
}

export function repairPause(mission) {
  if (mission.stage !== 'repair-paused') return null
  const candidate = mission.candidates.at(-1)
  const review = candidate.reviews.at(-1)
  if (trustedClassification(mission) && review?.verdict === 'Changes requested') {
    return {cause:'delivery-classification',head:candidate.sha,blockerFile:review.file,
      diagnosis:'The independent review confirmed blocking PR findings.'}
  }
  const note = mission.notes.at(-1)
  const deliberate = note?.kind === 'repair-blocked' && note.head === candidate.sha && note.repair === repairEvidence(candidate) && note.round === mission.round
  return {
    cause: deliberate ? 'developer-blocker' : 'repair-budget-exhausted',
    head: candidate.sha,
    blockerFile: deliberate ? note.file : repairEvidence(candidate),
    diagnosis: deliberate ? note.diagnosis : 'Automatic repair budget exhausted; review the outstanding findings.',
  }
}

export function needsRepairDiagnosis(mission) {
  return mission.stage === 'repair-paused' && mission.automaticRepairDiagnosis === true &&
    !mission.notes.some(note => note.kind === 'repair-diagnosis')
}

function candidate(mission, text, store, repair) {
  const previous = mission.candidates.at(-1)
  const replacing = ['review', 'review-blocked'].includes(mission.stage)
  const stages = repair ? ['repair'] : ['implementation', 'delivery', 'delivery-head-changed', 'delivered']
  if (replacing && repair === Boolean(previous.round)) stages.push('review', 'review-blocked')
  atStage(mission, repair ? 'repair' : 'candidate', ...stages)
  references(field(text, 'Approved plan'), mission.plans.at(-1).approved, 'approved plan')
  const commit = sha(field(text, 'Candidate commit'))
  if (mission.stage === 'delivery-head-changed') {
    requireInput(commit === mission.delivery.at(-1).head, 'Submit the newly reported PR head for review.')
  } else {
    requireInput(!mission.candidates.some((record) => record.sha === commit), 'Submit a new candidate SHA.')
  }
  const verification = populatedSection(text, 'Verification')
  const target = field(text, 'Target').toLowerCase()
  requireInput(target === mission.repository || target === 'https://github.com/' + mission.repository,
    'Candidate target must identify the mission repository.')
  const branch = field(text, 'Branch')
  const localBranch = (name) => name.replace(/^refs\/heads\//, '')
  requireInput(localBranch(branch) !== localBranch(mission.ready.base),
    'Candidate must use a dedicated branch instead of the recorded base branch.')
  const worktree = field(text, 'Worktree')
  requireInput(isAbsolute(worktree), 'Expected an absolute implementation worktree path.')
  const canonicalWorktree = lstatSync(worktree, { throwIfNoEntry: false }) ? realpathSync(worktree) : resolve(worktree)
  requireInput(canonicalWorktree !== mission.ready.checkout,
    'Use a dedicated implementation worktree separate from the readiness checkout.')
  let requestedBy, deliveryOrigin
  if (repair) {
    requestedBy = replacing ? previous.requestedBy : { sha: previous.sha, file: repairEvidence(previous) }
    if (!replacing && previous.deliveryRepair === requestedBy.file) deliveryOrigin = requestedBy
    else if (replacing || previous.reviews.at(-1)?.verdict === 'Changes requested') deliveryOrigin = previous.deliveryOrigin
    requireInput(branch === previous.branch && worktree === previous.worktree,
      'Use the dedicated branch and worktree from the preceding candidate.')
    const details = populatedSection(text, 'Repair details')
    references(details, requestedBy.file, 'review requesting changes')
    requireInput(details.includes(requestedBy.sha), 'Repair must identify the preceding reviewed SHA.')
  }
  const file = store.saveArtifact(repair ? 'repair' : 'candidate', text)
  const evidence = store.saveArtifact('checks', '# Verification for ' + commit + '\n\n' + verification + '\n')
  mission.candidates.push({ sha: commit, branch, worktree, file, evidence, round: repair ? mission.round : 0, requestedBy, deliveryOrigin, reviews: [] })
  mission.stage = 'review'
}

function review(mission, text, store) {
  atStage(mission, 'review', 'review')
  const candidate = mission.candidates.at(-1)
  requireInput(sha(field(text, 'Candidate')) === candidate.sha, 'Review must identify the exact current candidate SHA.')
  references(field(text, 'Mission and approved plan'), mission.plans.at(-1).approved, 'approved plan')
  const target = field(text, 'Target and base').toLowerCase()
  requireInput(target === mission.repository && field(text, 'Base branch') === mission.ready.base,
    'Review must identify the target repository and intended base branch.')
  sha(field(text, 'Base commit'))
  if (candidate.round) {
    const details = populatedSection(text, 'Repair review')
    references(details, candidate.file, 'repair handoff')
    references(details, candidate.requestedBy.file, 'review requesting changes')
  }
  const verdictLine = field(text, 'Verdict').replace(/^\*\*(Pass|Changes requested|Blocked)\*\*(?=\s+[—-]\s+)/, '$1')
  const match = /^(Pass|Changes requested|Blocked)\s+[—-]\s+(\S.*)$/.exec(verdictLine)
  requireInput(match, 'Expected a review verdict of Pass, Changes requested, or Blocked followed by the reason.')
  const [, verdict] = match
  if (verdict !== 'Blocked') {
    populatedSection(text, 'Acceptance criteria')
    populatedSection(text, 'Thermo review and required changes')
  }
  const file = store.saveArtifact('review', text)
  requireInput(verdict === 'Blocked' || !candidate.reviews.some((review) => review.file === file),
    'This review was already saved. Run status.')
  const findings = /^\*\*Corroborated findings:\*\* /m.test(text) ? JSON.parse(field(text, 'Corroborated findings')) : []
  const observed = mission.delivery.at(-1)?.findings ?? []
  requireInput(Array.isArray(findings) && findings.every(id => observed.some(f => f.evidence === id)), 'Corroboration must identify saved finding observations.')
  const observation = mission.delivery.at(-1)
  const summaries = observation?.head === candidate.sha && observation.classificationRequired ? observed.filter(f => observation.resolutionRecovery || f.kind === 'OpenCodeReview summary') : []
  if (verdict === 'Pass' && summaries.length) requireInput(summaries.every(f => findings.includes(f.evidence)), 'Passing summary classification requires corroboration of every summary.')
  candidate.reviews.push({ file, verdict, ...(summaries.length ? {classification: observation.advisoryEvidence} : {}), ...(findings.length ? {findings, observation: mission.delivery.at(-1).file} : {}) })
  if (verdict === 'Pass') {
    mission.stage = 'delivery'
  } else if (verdict === 'Blocked') {
    mission.stage = 'review-blocked'
  } else if (trustedClassification(mission)) {
    mission.stage = 'repair-paused'
  } else {
    delete candidate.deliveryRepair
    if (candidate.round) mission.failedRepairs++
    mission.stage = mission.failedRepairs >= 2 ? 'repair-paused' : 'repair'
    if (mission.stage === 'repair') mission.round++
  }
}

function delivery(mission, text, store, kind = 'delivery') {
  const observedChange = kind === 'head-changed'
  const deliveryStages = ['delivery', 'delivered', 'regression', 'regression-blocked']
  const stages = observedChange && mission.delivery.length
    ? [...deliveryStages, 'delivery-head-changed', 'review', 'review-blocked', 'repair', 'repair-paused']
    : deliveryStages
  atStage(mission, observedChange ? 'head-changed' : 'delivery', ...stages)
  const candidate = mission.candidates.at(-1)
  const head = sha(field(text, 'Head'))
  const pr = field(text, 'PR')
  const prefix = 'https://github.com/' + mission.repository + '/pull/'
  requireInput(pr.toLowerCase().startsWith(prefix) && /^[1-9]\d*$/.test(pr.slice(prefix.length)),
    'Expected a GitHub PR URL for the mission repository.')
  const prior = mission.delivery.at(-1)
  requireInput(!prior || prior.pr.toLowerCase() === pr.toLowerCase(), 'Use the PR already recorded for this mission.')
  const ci = field(text, 'CI')
  const advisory = field(text, 'Advisory review')
  const policy = /^\*\*CI policy:\*\*/m.test(text) && mission.ready.checkout ? readDeliverySettings(mission.ready.checkout) : null
  requireInput((policy ? ['Pending','Failed','Passed','Unavailable'] : ['Pending','Failed','Passed']).includes(ci), 'Expected CI to be Pending, Failed, or Passed.')
  requireInput((policy ? ['Pending','Resolved','Skipped','Advisory'] : ['Pending','Resolved']).includes(advisory), 'Expected advisory review to be Pending or Resolved.')
  let verificationChecks
  if (/^\*\*Verification checks:\*\*/m.test(text)) verificationChecks = parseVerificationChecks(field(text, 'Verification checks'))
  const verificationEvidence = /^\*\*Verification evidence:\*\*/m.test(text) ? field(text, 'Verification evidence') : undefined
  requireInput(verificationEvidence === undefined || /^[a-f0-9]{64}$/.test(verificationEvidence), 'Invalid verification evidence fingerprint.')
  let advisoryEvidence
  if (/^\*\*Advisory evidence:\*\*/m.test(text)) {
    advisoryEvidence = field(text, 'Advisory evidence')
    requireInput(/^[a-f0-9]{64}$/.test(advisoryEvidence), 'Expected a SHA-256 advisory evidence fingerprint.')
  }
  populatedSection(text, 'Evidence')
  const changed = observedChange || head !== candidate.sha
  if (observedChange) {
    const previousHead = mission.stage === 'delivery-head-changed' ? prior.head : candidate.sha
    requireInput(head !== previousHead, 'The reported PR head already matches the last recorded head.')
  } else if (changed) {
    requireInput(!mission.candidates.some((record) => record.sha === head),
      'Delivery evidence refers to a superseded candidate SHA. Use record head-changed if you verified the actual PR head changed.')
  }
  const file = store.saveArtifact('delivery', text)
  const findings = /^\*\*Finding dispositions:\*\* /m.test(text) ? JSON.parse(field(text, 'Finding dispositions')) : undefined
  requireInput(findings === undefined || (Array.isArray(findings) && findings.every(f =>
    /^[a-f0-9]{64}$/.test(f.evidence) && (f.addressed === null || mission.candidates.some(c => c.sha === f.addressed && c.reviews.at(-1)?.verdict === 'Pass')) &&
    (f.verifiedHead == null && f.verifiedReview == null ||
      f.verifiedHead === head && head === candidate.sha &&
      f.verifiedReview === candidate.reviews.at(-1)?.file && candidate.reviews.at(-1)?.verdict === 'Pass' &&
      candidate.reviews.at(-1)?.findings?.includes(f.evidence)))), 'Invalid finding dispositions.')
  const explicit = /^\*\*Delivery outcome:\*\*/m.test(text)
  const expected = ({'head-changed':'changed','delivery-review':'classify','delivery-repair':'repair'})[kind]
  const decision = /^\*\*Advisory decision:\*\* Required$/m.test(text)
  const recovery = /^\*\*Thread resolution recovery:\*\* Required$/m.test(text)
  const outcome = explicit ? field(text, 'Delivery outcome') :
    expected ?? (changed ? 'changed' : decision ? 'decision' : deliveryReady(policy,ci,advisory) ? 'ready' : 'wait')
  requireInput((expected ? outcome === expected : ['decision','ready','wait'].includes(outcome) || changed && outcome === 'changed') &&
    (outcome === 'changed') === changed && decision === (outcome === 'decision') && (!recovery || outcome === 'classify'), 'Delivery outcome does not match dispatch or observation.')
  if (explicit) requireInput(field(text, 'Delivery readiness') === (outcome === 'ready' ? 'Pass' : 'Pending') &&
    (outcome !== 'ready' || deliveryReady(policy,ci,advisory)), 'Delivery outcome does not match readiness evidence.')
  mission.delivery.push({ file, pr, head, ci, outcome, ciPolicy: policy?.ci.mode, verificationChecks, verificationEvidence, advisory, advisoryEvidence, changed, findings, resolutionRecovery: recovery, resolutionBlocker: /^\*\*Thread resolution blocker:\*\* /m.test(text) ? field(text, 'Thread resolution blocker') : undefined })
  if (/^\*\*Trusted delivery receipt:\*\* /m.test(text)) {
    const receipt = field(text,'Trusted delivery receipt')
    const handoff = field(text,'PR role handoff')
    const evidence = JSON.parse(readFileSync(store.artifact(receipt),'utf8'))
    const summary = JSON.parse(readFileSync(store.artifact(handoff),'utf8'))
    requireInput(evidence.projectId === mission.projectId && evidence.repository === mission.repository &&
      evidence.issue === mission.number && evidence.start === mission.startedRevision &&
      evidence.candidate === candidate.sha && evidence.review === candidate.reviews.at(-1)?.file &&
      evidence.pr === pr && evidence.outcome === outcome && summary.receipt === receipt &&
      summary.session === evidence.session,'Trusted delivery receipt differs from this observation.')
    Object.assign(mission.delivery.at(-1),{receipt,handoff,observation:evidence.evidence, blocker:evidence.reason})
  }
  if (changed) mission.stage = 'delivery-head-changed'
  else if (mission.stage !== 'regression-blocked') mission.stage = outcome === 'ready' ? (currentRegression(mission) ? 'delivered' : 'regression') : 'delivery'
}

function regression(mission, text, store) {
  atStage(mission, 'regression', 'regression', 'regression-blocked', 'delivered')
  const candidate = mission.candidates.at(-1), delivery = mission.delivery.at(-1)
  const {recipe, revision} = readRecipe(mission.ready.checkout)
  requireInput(candidate.reviews.at(-1)?.verdict === 'Pass' && !delivery.changed &&
    field(text, 'Head') === candidate.sha && delivery.head === candidate.sha && field(text, 'PR') === delivery.pr &&
    field(text, 'Recipe') === revision, 'Regression must match the reviewed PR and current recipe.')
  const outcome = field(text, 'Outcome')
  requireInput(['Pass','Product failure','Blocked'].includes(outcome), 'Invalid regression outcome.')
  const session = field(text, 'Session')
  requireInput(/^[a-f0-9-]{36}$/.test(session), 'Expected dispatched regression session ID.')
  const receipt = JSON.parse(readFileSync(join(store.root, 'session-' + session + '.json'), 'utf8'))
  requireInput(receipt.sessionId === session && receipt.repository === mission.repository && receipt.number === mission.number &&
    receipt.stage === mission.stage && receipt.revision === store.revisions()[0] &&
    receipt.modelEvidence?.selected?.model && receipt.modelEvidence?.selected?.provider &&
    readFileSync(store.artifact(receipt.file), 'utf8').trim() === text.trim(), 'Regression requires the current trusted launch receipt.')
  const evidence = parseRegressionEvidence(text)
  requireInput(receipt.execution?.cleaned === true && receipt.execution.sessionId === session, 'Regression execution must match the dispatched session.')
  if (receipt.privateValidated === true) {
    // The private supervisor validated raw observations before discarding them.
    // The exact sanitized document is bound to this session by receipt.file above.
    requireInput(receipt.merged === false && receipt.outcome === outcome && receipt.recipe === revision &&
      receipt.execution.clean && receipt.execution.head === candidate.sha && evidence.head === candidate.sha &&
      evidence.packDigest === receipt.execution.packDigest,'Invalid private regression receipt.')
  } else validateRegressionEvidence(recipe, candidate.sha, outcome, evidence, receipt.execution)
  const file = store.saveArtifact('regression', text)
  ;(candidate.regression ??= []).push({file, outcome, session, validated: true, corroborated: true, executionVersion: 3, recipe: revision, head: candidate.sha, pr: delivery.pr})
  if (receipt.privateValidated && outcome === 'Blocked') candidate.regression.at(-1).blocker = evidence.reason
  if (outcome === 'Product failure') {
    if (candidate.round) mission.failedRepairs++
    mission.stage = mission.failedRepairs >= 2 ? 'repair-paused' : 'repair'
    if (mission.stage === 'repair') mission.round++
  } else if (outcome === 'Pass') {
    mission.stage = delivery.outcome === 'ready' ? 'delivered' : 'delivery'
  } else {
    const attempts = candidate.regression.filter(run => run.outcome === 'Blocked' && run.recipe === revision)
    mission.stage = mission.automaticRepairDiagnosis && attempts.length === 1 ? 'regression' : 'regression-blocked'
  }
}

// Keep automatic evidence collection bounded per candidate, including across service restarts.
export function trustedClassification(mission) {
  const observation = mission.delivery?.at(-1)
  return observation?.receipt && observation.classificationRequired && observation.head === mission.candidates.at(-1)?.sha
    ? observation : null
}

export function needsReviewEvidence(mission) {
  return mission.stage === 'review-blocked' && !trustedClassification(mission) && !mission.notes.some(note =>
    note.kind === 'worker-evidence' && note.candidateIndex === mission.candidates.length - 1)
}

function note(mission, kind, text, store, stage, next = stage) {
  atStage(mission, kind, stage)
  const file = store.saveArtifact(kind, text)
  const entry = { kind, file }
  if (kind === 'repair-blocked' || (kind === 'continue' && stage === 'repair-paused')) {
    const candidate = mission.candidates.at(-1)
    entry.candidate = candidate.sha
    entry.repair = repairEvidence(candidate)
  }
  if (kind === 'evidence' || kind === 'worker-evidence') {
    entry.candidate = mission.candidates.at(-1).sha
    entry.candidateIndex = mission.candidates.length - 1
    requireInput(sha(field(text, 'Candidate')) === entry.candidate,
      'Supplemental evidence must identify the exact current candidate SHA.')
  }
  mission.notes.push(entry)
  mission.stage = next
}

export function record(mission, kind, text, store) {
  matchesTicket(mission, text)
  switch (kind) {
    case 'ready': return ready(mission, text, store)
    case 'initialized-base': return ready(mission, text, store, true)
    case 'brief': return brief(mission, text, store)
    case 'plan': return plan(mission, text, store)
    case 'investigation-question':
      for (const title of ['Findings', 'Question', 'Why it matters']) populatedSection(text, title)
      return note(mission, kind, text, store, 'investigation', 'investigation-waiting')
    case 'investigation-answer':
      populatedSection(text, 'Answer')
      references(text, mission.notes.at(-1)?.file, 'investigation question')
      return note(mission, kind, text, store, 'investigation-waiting', 'investigation')
    case 'planning-question':
      for (const title of ['Question', 'Why it matters']) populatedSection(text, title)
      return note(mission, kind, text, store, 'planning', 'planning-waiting')
    case 'clarification':
      if (mission.stage === 'planning-waiting') {
        populatedSection(text, 'Answer')
        references(text, mission.notes.at(-1).file, 'planning question')
        return note(mission, kind, text, store, 'planning-waiting', 'planning')
      }
      return note(mission, kind, text, store, 'planning')
    case 'plan-feedback': return note(mission, kind, text, store, 'approval', 'planning')
    case 'candidate': return candidate(mission, text, store, false)
    case 'repair': return candidate(mission, text, store, true)
    case 'repair-blocked': {
      const retained = mission.candidates.at(-1)
      atStage(mission, kind, 'repair')
      references(field(text, 'Approved plan'), mission.plans.at(-1).approved, 'approved plan')
      requireInput(field(text, 'Target').toLowerCase() === mission.repository &&
        field(text, 'Retained commit') === retained.sha && field(text, 'Branch') === retained.branch &&
        field(text, 'Worktree') === retained.worktree, 'Blocked repair must retain the current candidate identity.')
      const diagnosis = field(text, 'Repair blocker')
      note(mission, kind, text, store, 'repair', 'repair-paused')
      Object.assign(mission.notes.at(-1), {diagnosis, head:retained.sha, repair:repairEvidence(retained), round:mission.round})
      return
    }
    case 'review': return review(mission, text, store)
    case 'repair-diagnosis': {
      const pause = repairPause(mission)
      requireInput(needsRepairDiagnosis(mission) && field(text, 'Candidate') === pause.head &&
        field(text, 'Blocker') === pause.blockerFile, 'Expected current repair diagnosis on the retained candidate.')
      populatedSection(text, 'Evidence')
      const outcome = field(text, 'Outcome')
      requireInput(['Repair', 'Blocked'].includes(outcome), 'Expected repair diagnosis outcome Repair or Blocked.')
      const details = populatedSection(text, outcome === 'Repair' ? 'Next correction' : 'Blocker details')
      note(mission, kind, text, store, 'repair-paused', outcome === 'Repair' ? 'repair' : 'repair-paused')
      if (outcome === 'Repair') mission.round++
      Object.assign(mission.notes.at(-1), {head:pause.head, blockerFile:pause.blockerFile,
        repair:repairEvidence(mission.candidates.at(-1)), round:mission.round, outcome, details})
      return
    }
    case 'worker-evidence':
      requireInput(needsReviewEvidence(mission), 'Automatic evidence collection already completed for this candidate.')
      populatedSection(text, 'Evidence')
      return note(mission, kind, text, store, 'review-blocked', 'review')
    case 'evidence': return note(mission, kind, text, store, 'review-blocked', 'review')
    case 'continue':
      if (mission.stage === 'regression-blocked') {
        field(text, 'Resolution')
        return note(mission, kind, text, store, 'regression-blocked', 'regression')
      }
      note(mission, kind, text, store, 'repair-paused', 'repair')
      mission.round++
      return
    case 'regression': return regression(mission, text, store)
    case 'delivery-review': {
      delivery(mission, text, store, kind)
      const result = mission.delivery.at(-1)
      requireInput(!result.changed && result.advisoryEvidence && result.findings?.some(f => result.resolutionRecovery || f.kind === 'OpenCodeReview summary'), 'Classification requires current summary evidence.')
      result.classificationRequired = true
      mission.stage = 'review'
      return
    }
    case 'delivery-repair': {
      delivery(mission, text, store, kind)
      const candidate = mission.candidates.at(-1), result = mission.delivery.at(-1)
      requireInput(!result.changed && candidate.reviews.at(-1)?.verdict === 'Pass', 'Repair requires the current reviewed PR head.')
      candidate.deliveryRepair = result.file
      if (candidate.round) mission.failedRepairs++
      mission.stage = mission.failedRepairs >= 2 ? 'repair-paused' : 'repair'
      if (mission.stage === 'repair') mission.round++
      return
    }
    case 'delivery': return delivery(mission, text, store)
    case 'head-changed': return delivery(mission, text, store, kind)
    default: throw new InputError('Unknown handoff kind. Run --help.')
  }
}

import { requireNative } from './external-restriction.mjs'
import { issueUrl } from '../builder-project.mjs'
export { issueUrl } from '../builder-project.mjs'
import { validateRegressionEvidence, currentRegression, parseRegressionEvidence } from './regression.mjs'
import { readRecipe } from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'
import { readDeliverySettings } from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import { ready as deliveryReady } from '../.agents/skills/workflow-pr/scripts/delivery-gates.mjs'
import { parseVerificationChecks } from '../builder/verification.mjs'
import { lstatSync, realpathSync, readFileSync } from 'node:fs'
import { isAbsolute, resolve, join } from 'node:path'
import { digest, containsPath, InputError, operatorFile, requireInput } from './store.mjs'

const shaPattern = /^[a-f0-9]{40}$|^[a-f0-9]{64}$/i

export function populatedSection(text, title) {
  const [, ...matches] = text.split('\n## ' + title + '\n')
  const section = matches.length === 1 && matches[0].split('\n## ')[0].trim()
  requireInput(section, 'Expected one populated Markdown section named ' + title + '.')
  return section
}

export function field(text, name, {optional = false} = {}) {
  const values = text.split('\n').flatMap((line) => {
    const match = new RegExp('^(?:[-*] )?\\*\\*' + name + '(?::\\*\\*|\\*\\* *(?:—|:)) +(.+)$').exec(line)
    return match ? [match[1].trim()] : []
  })
  if (optional && !values.length) return undefined
  requireInput(values.length === 1 && values[0], 'Expected one Markdown field named ' + name + '.')
  return values[0].replace(/^`([^`]+)`$/, '$1')
}

function references(text, artifact, description) {
  const citations = text.match(/[a-z-]+-[a-f0-9]{64}\.md/g) ?? []
  requireInput(citations.includes(artifact), 'Handoff must reference the current ' + description + '.')
  if (description === 'investigation brief') {
    requireInput(citations.every((name) => !name.startsWith('brief-') || name === artifact),
      'Plan evidence must reference only the current investigation brief.')
  }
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

export const repairBehaviors = Object.freeze([
  'accepts input', 'rejects input', 'returns a value', 'returns no value', 'returns an error',
  'produces output', 'omits output', 'writes state', 'preserves state', 'removes state',
  'starts work', 'skips work', 'repeats work', 'completes work',
  'passes check', 'fails check', 'covers behavior', 'omits coverage',
  'uses different value', 'uses approved value',
])

export function parseRepairFocus(text, requireLocation = false, options) {
  const contents = field(text,'Repair focus',options)
  if (contents === undefined) return undefined
  const value = JSON.parse(contents)
  if (!Array.isArray(value)) return repairFocusItem(value,requireLocation)
  requireInput(value.length > 0,'Repair focus must include a confirmed correction.')
  return value.map(focus=>repairFocusItem(focus,requireLocation))
}

function repairFocusItem(focus, requireLocation) {
  const {criterion,step,reproduction,path,line,observed,expected} = focus ?? {}
  requireInput([criterion,step].every(n=>Number.isSafeInteger(n) && n > 0) &&
    ['approved-verification','inspection'].includes(reproduction),
    'Repair focus must identify a criterion, failing step and supported reproduction.')
  const summary = {criterion,step,reproduction}
  if (!requireLocation && !['path','line','observed','expected'].some(key=>Object.hasOwn(focus,key))) return summary
  requireInput(typeof path === 'string' && path.length <= 240 &&
    path.split('/').every(part=>/^[a-zA-Z0-9_. -]+$/.test(part) && part.trim() === part && !['.','..','.git'].includes(part.toLowerCase())) &&
    !/(?:^|\/)(?:\.env(?:\.|$)|id_(?:rsa|ed25519)(?:\.|$))|\.(?:key|pem|pfx|sock)$/i.test(path) &&
    Number.isSafeInteger(line) && line > 0 &&
    repairBehaviors.includes(observed) && repairBehaviors.includes(expected) && observed !== expected,
    'Repair focus needs a repository source location and distinct supported observed and expected behaviors.')
  return {...summary,path,line,observed,expected}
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
  const raw = field(text,'Required unit tests',{optional:!mission.privatePlan})
  let requiredTests
  if (raw !== undefined) {
    try { requiredTests = JSON.parse(raw) } catch { /* rejected below */ }
    requireInput(Array.isArray(requiredTests) && requiredTests.every(command =>
      typeof command === 'string' && command.trim()),'Expected required unit test commands.')
  }
  const file = store.saveArtifact('plan', text)
  requireInput(mission.stage === 'planning' || mission.plans.at(-1)?.file !== file,
    'This is already the current plan revision. Run status.')
  mission.plans.push({ file, ...(requiredTests && {requiredTests}) })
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

export function matchesDeliveryDiagnosis(review, failure) {
  return Boolean(review && failure && review.deliveryFailure === failure.id &&
    (review.deliveryRunEvidence === failure.runEvidence ||
      Boolean(failure.legacyRunEvidence && review.deliveryRunEvidence === failure.legacyRunEvidence)))
}

export function deliveryDiagnosisAllowed(classification, failure, findings = [], corroborated = []) {
  const failedCI = failure.checks.length > 0
  const blockingReview = Object.hasOwn(failure,'blockingEvidence') ? Boolean(failure.blockingEvidence) : findings.length > 0
  const reviewSatisfied = !blockingReview ||
    findings.length > 0 && findings.every(finding=>corroborated.includes(finding.evidence))
  switch (classification) {
    case 'Infrastructure': return failedCI && reviewSatisfied
    case 'Resolved': return !failedCI && blockingReview && reviewSatisfied
    case 'Product':
    case 'Ambiguous': return failedCI || blockingReview
    default: return false
  }
}

export function observedBlockingFindings(delivery) {
  return ['Advisory','Skipped'].includes(delivery.advisory) ? [] : delivery.findings
}

export function currentDeliveryDiagnosis(mission) {
  const candidate = mission.candidates.at(-1)
  const delivery = mission.delivery.at(-1)
  const review = candidate?.reviews.at(-1)
  if (delivery?.head !== candidate?.sha || !delivery?.failure) return null
  const diagnosed = matchesDeliveryDiagnosis(review,delivery.failure) &&
    deliveryDiagnosisAllowed(review.failureClassification,delivery.failure,observedBlockingFindings(delivery),review.findings)
  return {failure:delivery.failure, classification:diagnosed ? review.failureClassification : 'Ambiguous'}
}

function blockingSignature(review) {
  return review?.issues?.filter(item=>item.severity === 'blocking').map(item=>item.id).sort().join(',') ?? ''
}

export function freshCoderRequest(mission) {
  if (!['repair','repair-paused'].includes(mission.stage)) return null
  const candidate = mission.candidates.at(-1)
  const review = candidate.reviews.at(-1)
  const decision = mission.notes.findLast(note=>note.decision && !note.superseded && note.round === mission.round)
  if (decision?.decision === 'redirect' && candidate.reviews.some(item=>item.file === decision.repair))
    return {plan:mission.plans.at(-1).approved,candidate:candidate.sha,review:review.file,findings:review.issues}
  if (mission.candidates.length < 5) return null
  const signature = item => {
    if (!['review','delivery'].includes(item.repairFailure)) return ''
    return blockingSignature(item.reviews.at(-1))
  }
  const current = signature(candidate)
  if (!current || !mission.candidates.slice(-5).every(item=>signature(item) === current) ||
      mission.candidates.length > 5 && signature(mission.candidates.at(-6)) === current) return null
  return {plan:mission.plans.at(-1).approved,candidate:candidate.sha,review:review.file,findings:review.issues}
}

export const remainingRepairs = mission => Math.max(0, 2 - (mission.round ?? 0) + (mission.reviewRounds ?? 0))

function updateReservation(slot,run) {
  if (slot.run === run) return
  slot.previousRuns = [...new Set([...(slot.previousRuns ?? []),slot.run])]
  slot.run = run
}

function requestRepair(mission, candidate, source) {
  candidate.repairFailure = source
  if (candidate.round && !candidate.reviewCorrection && !candidate.advisoryCorrection && !candidate.failedRepair) {
    candidate.failedRepair = true
    mission.failedRepairs++
  }
  if (source === 'review' && candidate.reviews.at(-1).issues?.some(item=>item.severity === 'blocking') && !trustedClassification(mission)) {
    const refresh = mission.repairRefresh?.head === candidate.sha && mission.repairRefresh
    if (refresh?.reviewRound && refresh.blockers === blockingSignature(candidate.reviews.at(-1))) {
      delete mission.repairRefresh
      mission.stage = 'repair'
      return
    }
    if (refresh && !refresh.reviewRound) {
      mission.reviewRounds = (mission.reviewRounds ?? 0) + 1
      refresh.reviewRound = true
    }
    const decision = refresh && mission.notes.findLast(note=>note.decision && !note.superseded && note.candidate === candidate.sha && note.round === mission.round)
    if (decision) {
      if (blockingSignature(candidate.reviews.find(item=>item.file === decision.repair)) !== blockingSignature(candidate.reviews.at(-1))) {
        decision.superseded = true
        mission.round--
        mission.reviewRounds--
        delete mission.repairRefresh
        candidate.reviewExhausted = true
        mission.stage = 'repair-paused'
        return
      }
      // An operator authorized one writer. Refreshing its focus is not a new candidate.
      delete mission.repairRefresh
      mission.stage = 'repair'
      return
    }
    mission.blockingRounds = (mission.blockingRounds ?? 0) + 1
    if (refresh) {
      delete mission.repairRefresh
      if (mission.blockingRounds >= (mission.blockingLimit ?? 10)) {
        mission.round--
        if (refresh.reviewRound) mission.reviewRounds--
      }
    }
    if (mission.blockingRounds >= (mission.blockingLimit ?? 10)) {
      mission.stage = 'repair-paused'
      candidate.reviewExhausted = true
      return
    }
    if (!refresh) {
      mission.reviewRounds = (mission.reviewRounds ?? 0) + 1
      mission.round++
    }
    mission.stage = 'repair'
    return
  }
  const reserved = mission.repairRefresh
  const reuse = reserved?.head === candidate.sha && reserved.round === mission.round
  const observation = mission.delivery.at(-1)
  const run = source === 'delivery' && observation?.failure?.runEvidence
  const authorized = reuse && mission.notes.some(note=>note.ciOverride && note.round === mission.round && note.candidate === candidate.sha)
  if (reuse && !run && mission.ciRepairRuns)
    mission.ciRepairRuns = mission.ciRepairRuns.filter(slot=>slot.round !== mission.round)
  if (run) {
    const runs = mission.ciRepairRuns ??= []
    const aliases = [run,observation.failure.legacyRunEvidence].filter(Boolean)
    const existing = runs.find(entry=>aliases.some(id=>entry.run === id || entry.previousRuns?.includes(id)))
    const slot = reuse && runs.find(entry=>entry.round === mission.round)
    const index = slot ? runs.indexOf(slot) : runs.length
    if (!authorized && (existing && existing !== slot || observation.ciRepairLimit !== undefined && index >= observation.ciRepairLimit)) {
      candidate.ciBlocked = true
      mission.stage = 'repair-paused'
      return
    }
    if (slot) updateReservation(slot,run)
    else if (reuse || remainingRepairs(mission) && mission.failedRepairs < 2)
      runs.push({run,round:reuse ? mission.round : mission.round+1})
  }
  if (reuse) {
    delete mission.repairRefresh
    mission.stage = 'repair'
  } else if (remainingRepairs(mission) === 0 || mission.failedRepairs >= 2) {
    mission.stage = 'repair-paused'
  } else {
    mission.round++
    mission.stage = 'repair'
  }
}

export function repairPause(mission) {
  if (mission.stage !== 'repair-paused') return null
  const candidate = mission.candidates.at(-1)
  const review = candidate.reviews.at(-1)
  if (candidate.ciBlocked) return {
    cause:'ci-budget-exhausted',head:candidate.sha,blockerFile:review.file,
    diagnosis:'CI run already reserved or automatic CI repair limit reached.',
  }
  if (candidate.reviewExhausted) return {
    cause:'review-budget-exhausted',head:candidate.sha,blockerFile:review.file,
    diagnosis:'Blocking review limit reached. Inspect the outstanding findings and choose a budget decision.',
  }
  if (trustedClassification(mission) && !review?.deliveryFailure && review?.verdict === 'Changes requested') {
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
  return mission.stage === 'repair-paused' && !mission.candidates.at(-1)?.ciBlocked && !mission.candidates.at(-1)?.reviewExhausted && mission.automaticRepairDiagnosis === true &&
    !mission.notes.some(note => note.kind === 'repair-diagnosis' &&
      note.head === mission.candidates.at(-1)?.sha)
}

function candidate(mission, text, store, repair) {
  const previous = mission.candidates.at(-1)
  const replacing = !mission.repairRefresh && ['review', 'review-blocked'].includes(mission.stage)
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
  const coder = field(text,'Coder session',{optional:true})
  const manualCoder = !coder && field(text,'Manual coder',{optional:true})
  // A fetched PR head has no trusted writer yet. Require identification at review.
  if (!coder && mission.stage !== 'delivery-head-changed' && mission.candidates.some(item=>item.manualCoder))
    requireInput(manualCoder,'Continue identifying the manual writer with **Manual coder:**.')
  const requireFresh = !replacing && freshCoderRequest(mission)
  const excludedCoder = replacing ? previous.excludedCoder : requireFresh &&
    (previous.coder || previous.manualCoder || field(text,'Previous manual coder',{optional:true}))
  if (excludedCoder || requireFresh) {
    const identity = coder || manualCoder
    requireInput(identity && excludedCoder && identity !== excludedCoder,
      'Stalled review requires a fresh coder session. Use **Manual coder:** and identify a missing legacy owner with **Previous manual coder:**.')
  }
  const required = mission.plans.at(-1).requiredTests ?? []
  if (coder || previous?.coder || mission.privatePlan) {
    let tests
    try { tests = JSON.parse(verification.split('\n')[0]) } catch { /* rejected below */ }
    requireInput(coder && Array.isArray(tests) && tests.length && tests.every(test =>
      test?.sha === commit && test.exit === 0 && typeof test.command === 'string' && test.command.trim() &&
      test.commandDigest === digest(test.command) && /^[a-f0-9]{64}$/.test(test.outputDigest)) &&
      required.every(command=>tests.some(test=>test.command === command)),
      'Expected passing test evidence for the exact candidate.')
  }
  if (required.length && !coder) {
    let passed
    try { passed = JSON.parse(field(verification,'Passed unit tests',{optional:true}) ?? '[]') } catch { /* rejected below */ }
    requireInput(Array.isArray(passed) && required.every(command=>passed.includes(command)),
      'List each approved passing command in **Passed unit tests:** under Verification.')
  }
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
    else if (replacing || previous.repairFailure === 'advisory' || previous.reviews.at(-1)?.verdict === 'Changes requested') deliveryOrigin = previous.deliveryOrigin
    requireInput(branch === previous.branch && worktree === previous.worktree,
      'Use the dedicated branch and worktree from the preceding candidate.')
    const details = populatedSection(text, 'Repair details')
    references(details, requestedBy.file, 'review requesting changes')
    requireInput(details.includes(requestedBy.sha), 'Repair must identify the preceding reviewed SHA.')
  }
  const file = store.saveArtifact(repair ? 'repair' : 'candidate', text)
  const evidence = store.saveArtifact('checks', '# Verification for ' + commit + '\n\n' + verification + '\n')
  const verificationChanges = /^\*\*Verification changes:\*\*/m.test(text)
    ? JSON.parse(field(text,'Verification changes')) : []
  requireInput(Array.isArray(verificationChanges) && verificationChanges.every(path=>typeof path === 'string' && path),
    'Invalid verification changes.')
  const paths = field(text,'Repair paths',{optional:true})
  const repairPaths = paths === undefined ? undefined : JSON.parse(paths)
  requireInput(paths === undefined || repair && Array.isArray(repairPaths) && repairPaths.every(path=>typeof path === 'string' && path),
    'Invalid changed repair paths.')
  if (repairPaths || verificationChanges.length) populatedSection(text,'Verification justification')
  const reviewCorrection = repair && (replacing
    ? previous.reviewCorrection || previous.advisoryCorrection
    : previous.repairFailure === 'advisory' ||
      previous.repairFailure === 'review' && previous.reviews.at(-1)?.issues?.some(item=>item.severity === 'blocking') && !trustedClassification(mission))
  delete mission.repairRefresh
  mission.candidates.push({ ...(excludedCoder && {excludedCoder}), ...(reviewCorrection && {reviewCorrection:true}), ...(coder && {coder}), ...(manualCoder && {manualCoder}), ...(repairPaths && {repairPaths}), ...(verificationChanges.length && {verificationChanges}), sha: commit, branch, worktree, file, evidence, round: repair ? mission.round : 0, requestedBy, deliveryOrigin, reviews: [] })
  mission.stage = 'review'
}

function reviewFindings(text,verdict) {
  const raw = field(text,'Review findings',{optional:true})
  if (raw === undefined) return
  let items
  try { items = JSON.parse(raw) } catch { /* report a handoff error below */ }
  requireInput(Array.isArray(items) && items.every(item =>
    typeof item?.id === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(item.id) &&
    ['blocking','non-blocking'].includes(item.severity) &&
    (item.suggestion === undefined || typeof item.suggestion === 'string' &&
      /^[^\r\n\x00-\x1f]{1,180}$/.test(item.suggestion) && item.suggestion.trim()) &&
    (item.focus === undefined || Number.isSafeInteger(item.focus) && item.focus > 0)) &&
    new Set(items.map(item=>item.id)).size === items.length,'Invalid review findings.')
  const blocking = items.some(item=>item.severity === 'blocking')
  requireInput(verdict === 'Blocked' || blocking === (verdict === 'Changes requested'),
    'Review findings must match the verdict. Blocking findings require changes.')
  return items.map(({id,severity,suggestion,focus})=>({id,severity,
    ...(suggestion && {suggestion}), ...(focus && {focus})}))
}

export function pendingAdvisories(mission) {
  for (const candidate of mission.candidates.slice().reverse()) {
    const prior = candidate.reviews.findLast(item=>item.issues)
    if (prior) return prior.issues.filter(item=>item.severity === 'non-blocking').concat(prior.escalated ?? [])
    // Replacements and changed PR heads may also have round zero.
  }
  return []
}

export function unresolvedBlockers(candidate) {
  const refs = new Set()
  for (const review of candidate.reviews.slice().reverse()) {
    if (review.verdict !== 'Blocked') break
    for (const issue of review.issues ?? []) if (issue.severity === 'blocking') refs.add(digest(issue.id))
  }
  return [...refs]
}

export function advisoryEvidence(mission) {
  const reviews = mission.candidates.flatMap(candidate=>candidate.reviews)
  return pendingAdvisories(mission).map(({id,suggestion,focus})=>{
    const source = reviews.findLast(review=>review.repairFocus && review.issues?.some(item=>item.id === id && item.severity === 'non-blocking') &&
      !review.carried?.includes(digest(id)))
    return {reference:digest(id),focus:focus ? [source?.repairFocus].flat()[focus-1] : source?.repairFocus,
      ...(suggestion && {suggestion})}
  })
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
  let writer = candidate.coder || candidate.manualCoder
  if (!writer && verdict !== 'Blocked' &&
      (field(text,'Review findings',{optional:true}) || mission.candidates.some(item=>item.manualCoder))) {
    writer = field(text,'Reviewed manual coder',{optional:true})
    requireInput(writer,'Identify the preceding writer with **Reviewed manual coder:** before structured manual review.')
  }
  let issues = reviewFindings(text,verdict)
  if (candidate.coder && !trustedClassification(mission) && verdict !== 'Blocked')
    requireInput(issues,'Classify private review findings.')
  const blockers = unresolvedBlockers(candidate)
  if (blockers.length && verdict !== 'Blocked') {
    let resolved
    try { resolved = JSON.parse(field(text,'Resolved blockers',{optional:true}) ?? '[]') }
    catch { requireInput(false,'Resolved blockers must be a JSON array of verified references.') }
    const retained = issues?.filter(item=>item.severity === 'blocking').map(item=>digest(item.id)) ?? []
    requireInput(Array.isArray(resolved) && resolved.every(ref=>blockers.includes(ref) && !retained.includes(ref)) &&
      blockers.every(ref=>retained.includes(ref) || resolved.includes(ref)),
      'Reconcile outstanding blockers with current findings or verified resolutions.')
  }
  const pending = pendingAdvisories(mission)
  let carried = [], escalated = []
  const rawResolved = field(text,'Resolved advisories',{optional:true})
  if (pending.length || rawResolved) {
    let resolved
    try { resolved = JSON.parse(rawResolved ?? '[]') } catch { /* validated below */ }
    requireInput(Array.isArray(resolved) && resolved.every(ref=>pending.some(item=>digest(item.id) === ref)),
      'Resolution must cite an outstanding advisory reference.')
    escalated = pending.filter(item=>!resolved.includes(digest(item.id)) &&
      issues?.some(current=>current.id === item.id && current.severity === 'blocking'))
    // A bare repeat still refers to the original repair location.
    for (const current of issues ?? []) {
      if (current.severity !== 'non-blocking' || resolved.includes(digest(current.id))) continue
      const prior = pending.find(item=>item.id === current.id)
      if (!prior) continue
      if (current.suggestion || current.focus) {
        requireInput(current.suggestion && current.focus,'Update repeated advisory suggestion and focus together.')
      } else {
        if (prior.suggestion) current.suggestion = prior.suggestion
        if (prior.focus) current.focus = prior.focus
        carried.push(digest(current.id))
      }
    }
    const retained = pending.filter(item=>!resolved.includes(digest(item.id)) &&
      !issues?.some(current=>current.id === item.id))
    carried.push(...retained.map(item=>digest(item.id)))
    if (retained.length || resolved.length) issues = [...(issues ?? []),...retained]
  }
  if (verdict !== 'Blocked') {
    populatedSection(text, 'Acceptance criteria')
    populatedSection(text, 'Thermo review and required changes')
  }
  if (verdict === 'Pass' && (candidate.repairPaths || candidate.verificationChanges?.length))
    requireInput(field(text,'Verification changes') === 'Approved',
      'Passing repair review requires explicit verification approval.')
  const reviewer = field(text,!candidate.coder && !mission.privatePlan ? 'Manual reviewer' : 'Reviewer session',{optional:true})
  if (writer) requireInput(reviewer && reviewer !== writer,'Review requires a distinct session.')
  if (candidate.coder) {
    requireInput(field(text,'Test evidence') === candidate.evidence,'Review must cite current test evidence.')
  }
  const artifact = carried.length ? text+'\n\n## Outstanding advisory references\n'+JSON.stringify(carried) : text
  const file = store.saveArtifact('review', artifact)
  requireInput(verdict === 'Blocked' || !candidate.reviews.some((review) => review.file === file),
    'This review was already saved. Run status.')
  const findings = JSON.parse(field(text,'Corroborated findings',{optional:true}) ?? '[]')
  const observed = mission.delivery.at(-1)?.findings ?? []
  requireInput(Array.isArray(findings) && findings.every(id => observed.some(f => f.evidence === id)), 'Corroboration must identify saved finding observations.')
  const observation = mission.delivery.at(-1)
  const blockingFindings = observation ? observedBlockingFindings(observation) ?? [] : []
  const summaries = observation?.head === candidate.sha && observation.classificationRequired
    ? blockingFindings.filter(f => observation.resolutionRecovery || f.kind === 'OpenCodeReview summary') : []
  if (verdict === 'Pass' && summaries.length) requireInput(summaries.every(f => findings.includes(f.evidence)), 'Passing summary classification requires corroboration of every summary.')
  const failure = trustedClassification(mission)?.failure
  const failureClassification = failure ? field(text, 'Failure classification') : undefined
  if (failure) {
    requireInput(field(text, 'Failure evidence') === failure.id &&
      (failure.runEvidence === undefined || field(text,'Failure run evidence') === failure.runEvidence) &&
      ({Product:'Changes requested',Infrastructure:'Pass',Ambiguous:'Blocked',Resolved:'Pass'})[failureClassification] === verdict,
      'Diagnosis must match the trusted failure and review verdict.')
    requireInput(deliveryDiagnosisAllowed(failureClassification,failure,blockingFindings,findings),
      'Diagnosis must match the failure sources. Infrastructure needs failed CI. Resolved needs blocking findings and no failed CI. A passing diagnosis must corroborate every blocking finding.')
  }
  if ((mission.privatePlan || candidate.coder) && failureClassification === 'Product') parseRepairFocus(text,true)
  const repairFocus = verdict === 'Changes requested' || issues?.length
    ? parseRepairFocus(text,false,{optional:true}) : undefined
  requireInput(!issues?.some(item=>item.focus && !carried.includes(digest(item.id)) &&
    (!repairFocus || item.focus > [repairFocus].flat().length)), 'Finding focus must identify a repair focus entry.')
  const actionable = repairFocus && [repairFocus].flat().every(item=>item.path)
  if (writer && !candidate.coder) candidate.manualCoder = writer
  candidate.reviews.push({ file, verdict, ...(escalated.length && {escalated}), ...(carried.length && {carried}), ...(issues && {issues}), ...(reviewer && {reviewer}), ...(repairFocus && {repairFocus}), ...(failure && {deliveryFailure:failure.id,failureClassification,
    ...(failure.runEvidence && {deliveryRunEvidence:failure.runEvidence})}),
    ...(summaries.length ? {classification:observation.advisoryEvidence,
      ...(failure?.blockingEvidence && {blockingClassification:failure.blockingEvidence})} : {}),
    ...(findings.length ? {findings, observation: mission.delivery.at(-1).file} : {}) })
  if (verdict === 'Pass' && mission.repairRefresh?.head === candidate.sha && !mission.repairRefresh.observation) {
    // A refreshed review cleared the blocker before the writer ran.
    const decision = mission.notes.findLast(note=>note.decision && !note.superseded && note.candidate === candidate.sha && note.round === mission.round)
    if (decision) decision.superseded = true
    if (mission.repairRefresh.reviewRound) mission.reviewRounds--
    if (mission.ciRepairRuns) mission.ciRepairRuns = mission.ciRepairRuns.filter(slot=>slot.round !== mission.round)
    delete mission.repairRefresh
    mission.round--
  }
  // Legacy advice without enough context stays visible but cannot force a writer.
  const actionableAdvice = issues?.some(item=>item.severity === 'non-blocking' &&
    (!candidate.coder && !mission.privatePlan || item.suggestion && item.focus))
  const priorFocus = verdict === 'Pass' && carried.length && advisoryEvidence(mission).some(item=>
    carried.includes(item.reference) && item.suggestion && item.focus?.path)
  if (verdict === 'Pass' && (actionable || priorFocus) && actionableAdvice && !trustedClassification(mission) &&
      (mission.advisoryRounds ?? 0) < 2) {
    mission.advisoryRounds = (mission.advisoryRounds ?? 0) + 1
    mission.reviewRounds = (mission.reviewRounds ?? 0) + 1
    mission.round++
    candidate.repairFailure = 'advisory'
    mission.stage = 'repair'
  } else if (verdict === 'Pass') {
    mission.stage = 'delivery'
  } else if (verdict === 'Blocked') {
    mission.stage = 'review-blocked'
  } else if (trustedClassification(mission) && !failure && mission.repairRefresh?.head !== candidate.sha) {
    mission.stage = 'repair-paused'
  } else {
    if (failure) candidate.deliveryRepair = file
    else delete candidate.deliveryRepair
    requestRepair(mission, candidate, failure ? 'delivery' : 'review')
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
    Object.assign(mission.delivery.at(-1),{receipt,handoff,observation:evidence.evidence, blocker:evidence.reason, ciRepairLimit:evidence.ciRepairLimit, failure:evidence.failure})
  }
  if (mission.repairRefresh?.observation && (changed || outcome === 'ready')) {
    // CI recovered before a writer started. Release both reservations.
    const round = mission.repairRefresh.round
    mission.ciRepairRuns = mission.ciRepairRuns?.filter(slot=>slot.round !== round) ?? []
    if (mission.round === round) mission.round--
    delete mission.repairRefresh
  }
  if (changed) delete mission.repairRefresh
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
    requestRepair(mission, candidate, 'regression')
  } else if (outcome === 'Pass') {
    delete mission.repairRefresh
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

export function admitExternalDelivery(mission, text, store, evidence) {
  delivery(mission, text, store, 'delivery-review')
  Object.assign(mission.delivery.at(-1), evidence)
  classifyDelivery(mission)
}

function classifyDelivery(mission) {
  const result = mission.delivery.at(-1)
  requireInput(!result.changed && (result.failure || result.advisoryEvidence && result.findings?.some(f => result.resolutionRecovery || f.kind === 'OpenCodeReview summary')), 'Classification requires current summary evidence.')
  result.classificationRequired = true
  mission.stage = 'review'
}

export function recordExternalDiagnosis(mission,text,store) {
  requireInput(mission.externalCI?.diagnosisOnly && mission.externalCI.session, 'External diagnosis claim required.')
  matchesTicket(mission,text)
  return review(mission,text,store)
}

export function record(mission, kind, text, store, revision) {
  requireNative(mission,store)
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
    case 'skip-advisory':
    case 'resume-delivery': {
      const skip = kind === 'skip-advisory'
      atStage(mission,kind,...(skip ? ['repair','repair-paused'] : ['delivery-head-changed']))
      const candidate = mission.candidates.at(-1)
      const review = candidate.reviews.at(-1)
      requireInput(review?.verdict === 'Pass' && field(text,'Candidate') === candidate.sha &&
        field(text,'Review') === review.file,'Identify the retained passing candidate and review.')
      if (skip) {
        requireInput(candidate.repairFailure === 'advisory' && review.issues?.length &&
          review.issues.every(item=>item.severity === 'non-blocking') &&
          mission.round === candidate.round+1 && mission.reviewRounds > 0 &&
          field(text,'Repair round') === String(mission.round),'Only a pending advisory correction can be skipped.')
        mission.round--
        mission.reviewRounds--
        delete candidate.repairFailure
      } else {
        const latest = mission.delivery.at(-1)
        requireInput(latest.changed && field(text,'PR') === latest.pr && field(text,'Observation') === latest.file,
          'Identify the current changed-head observation and PR.')
      }
      populatedSection(text,'Resolution')
      note(mission,kind,text,store,mission.stage,'delivery')
      return
    }
    case 'repair-review': {
      atStage(mission,kind,'repair')
      const candidate = mission.candidates.at(-1)
      const review = candidate.reviews.at(-1)
      requireInput(review.verdict === 'Changes requested' && review.file === repairEvidence(candidate) &&
        field(text,'Candidate') === candidate.sha && field(text,'Review') === review.file &&
        field(text,'Repair round') === String(mission.round),
        'Refresh must identify the reserved repair and its review.')
      note(mission,kind,text,store,'repair','review')
      mission.repairRefresh = {head:candidate.sha,round:mission.round,
        blockers:blockingSignature(review),
        reviewRound:Boolean(mission.reviewRounds && review.issues?.some(item=>item.severity === 'blocking') && candidate.repairFailure === 'review' && !trustedClassification(mission))}
      return
    }
    case 'repair-refresh': {
      atStage(mission, kind, 'repair')
      const candidate = mission.candidates.at(-1)
      const observation = mission.delivery.at(-1)
      const review = candidate.reviews.at(-1)
      requireInput(observation?.receipt && observation.failure && observation.head === candidate.sha &&
        matchesDeliveryDiagnosis(review,observation.failure) && review.failureClassification === 'Product' &&
        review.file === candidate.deliveryRepair && field(text,'Candidate') === candidate.sha &&
        field(text,'Observation') === observation.file && field(text,'Repair round') === String(mission.round),
        'Refresh must match the reserved repair and its original review.')
      const receipt = JSON.parse(readFileSync(store.artifact(observation.receipt),'utf8'))
      const original = candidate.reviews.findIndex(entry=>entry.file === receipt.review && entry.verdict === 'Pass')
      requireInput(receipt.projectId === mission.projectId && receipt.repository === mission.repository &&
        receipt.issue === mission.number && receipt.start === mission.startedRevision &&
        receipt.candidate === candidate.sha && receipt.pr === observation.pr &&
        receipt.outcome === 'classify' && receipt.failure?.id === observation.failure.id &&
        receipt.failure?.runEvidence === observation.failure.runEvidence &&
        original >= 0 && original < candidate.reviews.length-1 &&
        candidate.reviews.slice(original+1).every(entry=>matchesDeliveryDiagnosis(entry,observation.failure)),
        'Refresh must restore the passing review bound to the current delivery receipt.')
      note(mission,kind,text,store,'repair','delivery')
      mission.repairRefresh = {head:candidate.sha,round:mission.round,observation:observation.file}
      ;(candidate.supersededDiagnoses ??= []).push(...candidate.reviews.splice(original+1))
      delete candidate.deliveryRepair
      return
    }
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
      if (outcome === 'Repair' && pause.cause !== 'developer-blocker') {
        requireInput(remainingRepairs(mission) > 0 && mission.failedRepairs < 2,
          'Automatic repair budget exhausted. A human decision is required.')
        mission.round++
      }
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
      const pause = repairPause(mission)
      if (pause?.cause === 'review-budget-exhausted') {
        const decision = field(text,'Budget decision')
        requireInput(['extend','reset','redirect'].includes(decision) &&
          Number.isSafeInteger(revision) && field(text,'Decision revision') === String(revision) &&
          field(text,'Retained commit') === pause.head && field(text,'Blocker') === pause.blockerFile,
          'Budget decision must identify the current revision, candidate and blocker.')
        populatedSection(text,'Resolution')
        note(mission,kind,text,store,'repair-paused','repair')
        Object.assign(mission.notes.at(-1),{decision,revision,previousRounds:mission.blockingRounds,
          previousLimit:mission.blockingLimit ?? 10,round:mission.round+1})
        if (decision === 'reset') mission.blockingRounds = 0
        mission.blockingLimit = decision === 'reset' ? 10 : mission.blockingRounds+1
        mission.reviewRounds++
        mission.round++
        delete mission.candidates.at(-1).reviewExhausted
        return
      }
      const pausedRound = pause?.cause === 'developer-blocker'
      note(mission, kind, text, store, 'repair-paused', 'repair')
      const reuseSlot = pause?.cause === 'ci-budget-exhausted' &&
        mission.repairRefresh?.round === mission.round && mission.repairRefresh.head === pause.head
      if (pause?.cause === 'ci-budget-exhausted') {
        mission.notes.at(-1).ciOverride = true
        const round = reuseSlot ? mission.round : mission.round+1
        const run = mission.delivery.at(-1)?.failure?.runEvidence
        requireInput(run,'Restore the CI evidence before authorizing a writer.')
        const slots = mission.ciRepairRuns ??= []
        const slot = slots.find(entry=>entry.round === round)
        if (slot) updateReservation(slot,run)
        else slots.push({run,round})
        delete mission.candidates.at(-1).ciBlocked
        delete mission.repairRefresh
      }
      if (!pausedRound && !reuseSlot) mission.round++
      mission.notes.at(-1).round = mission.round
      return
    case 'regression': return regression(mission, text, store)
    case 'delivery-review': {
      delivery(mission, text, store, kind)
      classifyDelivery(mission)
      return
    }
    case 'delivery-repair': {
      requireInput(!mission.privatePlan && !mission.candidates.at(-1)?.coder,'Private failures require independent diagnosis before repair.')
      delivery(mission, text, store, kind)
      const candidate = mission.candidates.at(-1), result = mission.delivery.at(-1)
      requireInput(!result.changed && candidate.reviews.at(-1)?.verdict === 'Pass', 'Repair requires the current reviewed PR head.')
      candidate.deliveryRepair = result.file
      requestRepair(mission, candidate, 'delivery')
      return
    }
    case 'delivery': return delivery(mission, text, store)
    case 'head-changed': return delivery(mission, text, store, kind)
    default: throw new InputError('Unknown handoff kind. Run --help.')
  }
}

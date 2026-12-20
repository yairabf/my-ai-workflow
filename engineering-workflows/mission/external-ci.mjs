// Local supervisor API. The registration is operator-owned, never request input.
import { createPublicKey, randomUUID, verify } from 'node:crypto'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readDeliverySettings } from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import { admitExternalDelivery, field, issueUrl, parseRepairFocus, recordExternalDiagnosis, repairPause } from './transitions.mjs'
import { digest, requireInput } from './store.mjs'

const version = 1
const maxAge = 120_000
const hex = /^[a-f0-9]{64}$/
const terminationStages = new Set(['launch','negotiate','prompt','receive','settlement'])
const terminationCodes = new Set(['runtime-failure','deadline','process-ended','provider-stream-ended','provider-frame-invalid','provider-tool-protocol','provider-transport-error','provider-launch-failed','model-mismatch','tool-mismatch','expired','incomplete','rpc-failed','prompt-rejected','invalid-response'])
const integer = value => Number.isSafeInteger(value) && value > 0
const label = value => typeof value === 'string' && value === value.trim() && /^[\w .:/@()-]{1,160}$/.test(value)
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
export const externalDigest = value => digest(JSON.stringify(canonical(value)))

function check(condition, message) { requireInput(condition, message, 'external_ci_rejected') }
function registration(store, mission) {
  const path = join(store.root, `external-ci-${mission.startedRevision}.json`)
  check(lstatSync(path, {throwIfNoEntry:false})?.isFile(), 'External host registration required.')
  const config = JSON.parse(readFileSync(path, 'utf8'))
  check(config.version === version && config.projectId === mission.projectId && integer(config.projectId) &&
    config.repository === mission.repository && config.issue === mission.number && config.mission === mission.startedRevision &&
    config.diagnosisOnly === true && config.host === 'FlowRail' && integer(config.prNumber) && label(config.headRef), 'External host registration does not match the mission.')
  const keys = [config.operatorKey, config.observerKey, config.reviewerKey].map(key => createPublicKey(key))
  check(keys.every(key => key.asymmetricKeyType === 'ed25519') &&
    new Set(keys.map(key => key.export({type:'spki',format:'der'}).toString('hex'))).size === 3, 'Separate external authorities required.')
  const registrationDigest = externalDigest(config)
  check(!mission.externalCI || mission.externalCI.registration === registrationDigest, 'External registration changed.')
  return {...config, keys, registrationDigest}
}

function authenticated(envelope, key, kind) {
  check(envelope && JSON.stringify(envelope).length <= 100_000 && typeof envelope.signature === 'string' && envelope.signature.length === 88 &&
    envelope.payload?.version === version && envelope.payload.kind === kind &&
    verify(null, Buffer.from(JSON.stringify(canonical(envelope.payload))), key, Buffer.from(envelope.signature,'base64')),
  'Invalid external authority or receipt.')
  return envelope.payload
}
function fresh(time, now) { return Number.isSafeInteger(time) && time <= now && now-time <= maxAge }
function grant(envelope, config, action, revision, subject, now) {
  const value = authenticated(envelope,config.keys[0],'grant')
  check(value.host === config.host && value.action === action && value.revision === revision && value.subject === subject &&
    fresh(value.issuedAt,now) && integer(value.expiresAt) && value.expiresAt >= now && value.expiresAt-value.issuedAt <= maxAge,
  'Missing current scoped external grant.')
}

function subjectFor(store, mission, revision, observation, config) {
  const candidate = mission.candidates.at(-1), plan = mission.plans.at(-1)
  const original = mission.externalCI?.subject
  const review = candidate?.reviews.find(item => item.file === (original?.review ?? candidate.reviews.at(-1)?.file))
  const ready = readFileSync(store.artifact(mission.ready.file),'utf8')
  const baseCommit = field(ready,'Starting commit')
  const policy = readDeliverySettings(mission.ready.checkout)
  check(policy?.ci.mode === 'blocking' && policy.repository.toLowerCase() === mission.repository && policy.host === 'github.com' &&
    policy.base === mission.ready.base && config.baseCommit === baseCommit && config.baseRef === mission.ready.base, 'Confirmed blocking delivery policy required.')
  const policyDigest = externalDigest(policy)
  const reviewRevision = observation.reviewRevision
  check(integer(reviewRevision) && reviewRevision <= revision, 'Invalid original review revision.')
  const reviewed = store.read(reviewRevision).mission
  const earlier = store.revisions().find(at=>at < reviewRevision && store.readMetadata(at).mission.startedRevision === mission.startedRevision)
  check(!earlier || !store.read(earlier).mission.candidates.at(-1)?.reviews.some(item=>item.file === review?.file), 'Expected the original passing review revision.')
  const reviewedCandidate = reviewed.candidates.at(-1)
  check(review && plan?.approved && candidate, 'Original passing review required.')
  const reviewText = readFileSync(store.artifact(review.file),'utf8')
  const approvedText = readFileSync(store.artifact(plan.approved),'utf8')
  check(field(approvedText,'Decision') === 'Approved' && field(approvedText,'Approved revision') === plan.file &&
    field(approvedText,'Approval authority') === plan.authority && field(reviewText,'Base commit') === baseCommit &&
    field(reviewText,'Candidate') === candidate.sha && field(reviewText,'Mission and approved plan') === plan.approved &&
    field(reviewText,'Test evidence') === candidate.evidence && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(baseCommit), 'Original review or plan approval differs from the registered subject.')
  check(reviewed.startedRevision === mission.startedRevision && reviewed.projectId === mission.projectId &&
    reviewed.repository === mission.repository && reviewed.number === mission.number && reviewed.plans.at(-1)?.approved === plan?.approved &&
    reviewed.ready.file === mission.ready.file && reviewedCandidate?.sha === candidate?.sha &&
    ['branch','worktree','file','evidence'].every(key=>reviewedCandidate[key] === candidate[key]) && reviewedCandidate?.reviews.at(-1)?.file === review?.file &&
    reviewedCandidate?.reviews.at(-1)?.verdict === 'Pass' && review?.verdict === 'Pass' &&
    review.reviewer && (candidate.coder || candidate.manualCoder) && review.reviewer !== (candidate.coder || candidate.manualCoder),
  'An original independent passing review is required.')
  const pr = observation.pr
  check(pr?.number === config.prNumber && pr.headRef === config.headRef && pr.url === `https://github.com/${mission.repository}/pull/${pr.number}` &&
    pr.state === 'OPEN' && pr.headRepository === mission.repository && pr.baseRepository === mission.repository &&
    pr.headRepositoryId === mission.projectId && pr.baseRepositoryId === mission.projectId &&
    pr.head === candidate.sha && pr.base === baseCommit && pr.baseRef === mission.ready.base &&
    label(pr.headRef) && pr.headRef !== pr.baseRef && (!mission.delivery.length || mission.delivery.at(-1).pr === pr.url),
  'Open same-repository PR identity differs from the reviewed candidate.')
  const expected = {projectId:mission.projectId,repository:mission.repository,issue:mission.number,mission:mission.startedRevision,
    revision,plan:plan.approved,baseCommit,baseRef:mission.ready.base,head:candidate.sha,review:review.file,reviewRevision,
    candidate:candidate.file,testEvidence:candidate.evidence,branch:candidate.branch,workspace:candidate.worktree,policyDigest}
  check(Object.entries(expected).every(([key,value])=>observation[key] === value) && observation.host === config.host &&
    observation.privateVerified === true && observation.writerRevoked === true && observation.independentReview === true &&
    observation.handoffVerified === true && observation.complete === true && observation.latest === true &&
    observation.diagnosisOnly === true && observation.remoteWrite === false, 'External observation does not establish current verified identities.')
  const required = observation.requiredChecks
  const checks = observation.checks
  check(Array.isArray(required) && required.length > 0 && required.length <= 200 && required.every(label) &&
    new Set(required).size === required.length && (policy.ci.checks ?? []).every(name=>required.includes(name)) &&
    Array.isArray(checks) && checks.length === required.length && hex.test(observation.hostPolicyDigest), 'Incomplete required check observation.')
  check(checks.every(c=>required.includes(c.name) && [c.workflow,c.run,c.attempt,c.job].every(integer) && c.head === candidate.sha &&
    ['SUCCESS','FAILURE'].includes(c.conclusion) && c.latest === true) && new Set(checks.map(c=>c.name)).size === required.length &&
    new Set(checks.map(c=>`${c.run}/${c.attempt}/${c.job}`)).size === checks.length && checks.some(c=>c.conclusion === 'FAILURE'),
  'Required checks must be complete, current, conclusive and include a failure.')
  check(checks.every(check=>checks.every(other=>other.run !== check.run ||
    other.workflow === check.workflow && other.attempt === check.attempt)), 'Conflicting workflow run attempts.')
  const runs = checks.map(({name,workflow,run,attempt,job,conclusion})=>({name,workflow,run,attempt,job,conclusion}))
    .sort((a,b)=>a.workflow-b.workflow || a.run-b.run || a.attempt-b.attempt || a.job-b.job)
  const subject = {...expected,pr:{number:pr.number,url:pr.url,headRef:pr.headRef},hostPolicyDigest:observation.hostPolicyDigest,runs}
  return {subject,policy}
}

function current(store) { return store.read(store.revisions()[0]) }
function save(store, revision, mission, request) {
  check(store.save(revision+1,request,mission), 'External checkpoint changed. Inspect current state.')
  return externalCIStatus(store)
}
export function externalCIStatus(store) {
  const {mission,revision} = current(store)
  const state = mission.externalCI
  if (!state) return null
  return {type:'delivery-review',version,revision,subject:state.digest,failure:state.failure,run:state.run,
    decision:state.decision,reason:state.reason,diagnosisOnly:true,session:state.session ?? null,launch:false,
    ...(state.session && {launchState:state.launchProtocol===1 ? (state.launchStart?'started-or-uncertain':'unlaunched'):'legacy-uncertain',
      claimCheckpoint:state.pendingRevision ?? state.claimRevision+1}),
    ...(state.rejected && {rejection:state.rejected.digest}),
    ...(state.terminated && {termination:state.terminated.digest}),
    ...(state.replacement?.terminated && {replacementTermination:state.replacement.terminated.digest}),
    ...(state.replacement?.rejected && {replacementRejection:state.replacement.rejected.digest})}
}

export function inspectExternalCI(store, observation) {
  const {mission,revision} = current(store), config = registration(store,mission)
  const value = authenticated(observation,config.keys[1],'observation')
  check(fresh(value.observedAt,Date.now()), 'External observation expired.')
  const {subject} = subjectFor(store,mission,mission.externalCI?.subject.revision ?? revision,value,config)
  return {version, revision:subject.revision, subject:externalDigest(subject)}
}

export function admitExternalCI(store, {observation, authorization}) {
  const now=Date.now()
  const {mission,revision} = current(store), config = registration(store,mission)
  const value = authenticated(observation,config.keys[1],'observation')
  check(fresh(value.observedAt,now), 'External observation expired.')
  const admissionRevision = mission.externalCI?.subject.revision ?? revision
  const {subject,policy} = subjectFor(store,mission,admissionRevision,value,config)
  const id = externalDigest(subject)
  grant(authorization,config,'admit',admissionRevision,id,now)
  if (mission.externalCI) {
    check(mission.externalCI.digest === id, 'Conflicting external subject.')
    return externalCIStatus(store)
  }
  check(mission.stage === 'delivery' && !mission.delivery.length, 'External admission requires a reviewed checkpoint without native delivery history.')
  const failed = subject.runs.filter(c=>c.conclusion === 'FAILURE')
  const failure = {id:externalDigest([subject.head,failed.map(c=>c.name),subject.hostPolicyDigest]),
    runEvidence:externalDigest([subject.head,failed]), checks:failed.map(c=>({name:c.name,results:[c.conclusion]})),blockingEvidence:null}
  const receipt = store.saveArtifact('external-observation',JSON.stringify(observation))
  const handoff = store.saveArtifact('external-handoff',JSON.stringify({subject:id,pr:subject.pr.url,receipt}))
  const document = [issueUrl(mission),`**Head:** ${subject.head}`,`**PR:** ${subject.pr.url}`,'**CI:** Failed',
    '**Advisory review:** Pending','**Delivery outcome:** classify','**Delivery readiness:** Pending','## Evidence','Authenticated external required CI failure.'].join('\n')
  admitExternalDelivery(mission,document,store,{receipt,handoff, failure,ciRepairLimit:policy.ci.repairLimit,findings:[]})
  mission.externalCI = {version,subject,digest:id,failure:failure.id,run:failure.runEvidence,decision:'diagnosis-requested',
    reason:'Separate diagnosis authorization required.',registration:config.registrationDigest,authorization:store.saveArtifact('external-grant',JSON.stringify(authorization)),diagnosisOnly:true}
  return save(store,revision,mission,id)
}

export function claimExternalDiagnosis(store, {authorization,observation}) {
  const now=Date.now()
  const {mission,revision} = current(store), config = registration(store,mission), state = mission.externalCI
  check(state && state.diagnosisOnly, 'No current external diagnosis request.')
  grant(authorization,config,'diagnose',state.claimRevision ?? revision,state.digest,now)
  if (state.session) return externalCIStatus(store)
  check(mission.stage === 'review', 'No current external diagnosis request.')
  const value = authenticated(observation,config.keys[1],'observation')
  check(fresh(value.observedAt,now) && value.claimRevision === revision, 'Fresh diagnosis claim observation required.')
  const {subject} = subjectFor(store,mission,state.subject.revision,value,config)
  check(externalDigest(subject) === state.digest, 'External subject changed before diagnosis claim.')
  return launch(store,mission,revision,authorization,observation,now)
}

function launch(store,mission,revision,authorization,observation,now,proof) {
  const state=mission.externalCI
  state.claimObservation = store.saveArtifact('external-observation',JSON.stringify(observation))
  state.session = randomUUID()
  state.claimRevision = revision
  state.claimedAt = now
  state.launchProtocol = 1
  state.pendingRevision = revision+1
  state.launchAuthorizedAt = now
  state.launchExpiresAt = authorization.payload.expiresAt
  delete state.launchStart
  delete state.launchResumes
  state.diagnosisGrant = store.saveArtifact('external-grant',JSON.stringify(authorization))
  state.decision = 'diagnosis-claimed'
  state.reason = 'Claim persisted; a separate durable launch start is required.'
  const result = save(store,revision,mission,externalDigest([state.digest,state.session]))
  return launchTicket(state,result,proof)
}

function launchTicket(state,result,proof) {
  return {...result,launch:true,context:{plan:state.subject.plan,candidate:state.subject.candidate,testEvidence:state.subject.testEvidence,
    head:state.subject.head,review:state.subject.review,repository:state.subject.repository,pr:state.subject.pr.url,
    baseCommit:state.subject.baseCommit,baseRef:state.subject.baseRef,runs:state.subject.runs,
    ...(proof && {corroboration:proof,evidence:state.replacement.evidence})}}
}

// The claim checkpoint is positive evidence that no launch permit has been
// consumed. Legacy claims lack this protocol and cannot acquire a permit.
function pendingLaunch(state, revision) {
  return state?.decision==='diagnosis-claimed' && state.launchProtocol===1 &&
    !state.launchStart && state.pendingRevision===revision
}

export function resumeExternalLaunch(store,{authorization,observation}) {
  const now=Date.now()
  const {mission,revision}=current(store), config=registration(store,mission), state=mission.externalCI
  check(pendingLaunch(state,revision) && mission.stage==='review','Only a proven unlaunched diagnosis may resume.')
  const value=authenticated(observation,config.keys[1],'observation')
  check(value.session===state.session && value.claimRevision===revision && fresh(value.observedAt,now),
    'Fresh launch reconciliation observation required.')
  const {subject}=subjectFor(store,mission,state.subject.revision,value,config)
  check(externalDigest(subject)===state.digest,'External subject changed before launch reconciliation.')
  grant(authorization,config,'resume-launch',revision,state.digest,now)
  check(authorization.payload.session===state.session,'Launch reconciliation grant must bind the claimed session.')
  state.pendingRevision=revision+1
  state.launchAuthorizedAt=now
  state.launchExpiresAt=authorization.payload.expiresAt
  state.launchResumes ??= []
  state.launchResumes.push({authorization:store.saveArtifact('external-grant',JSON.stringify(authorization)),
    observation:store.saveArtifact('external-observation',JSON.stringify(observation))})
  const result=save(store,revision,mission,externalDigest([authorization,observation]))
  // The original sealed corroboration remains the evidence for this claim.
  const proof=state.replacement ? JSON.parse(readFileSync(store.artifact(state.claimObservation),'utf8')).payload.corroboration : undefined
  return launchTicket(state,result,proof && corroborationContext(proof))
}

function corroborationContext(proof) {
  const {workflow,run,attempt,job,step,exit,diagnostic,logDigest,replay}=proof
  return {workflow,run,attempt,job,step,exit,diagnostic,logDigest,
    replay:{head:replay.head,at:replay.at,commandDigest:replay.commandDigest,exit:replay.exit,
      diagnostic:replay.diagnostic,outputDigest:replay.outputDigest}}
}

// Only the winning publication authorizes entry into the runtime. A lost
// reply after publication is uncertain, even if no provider was contacted.
export function beginExternalLaunch(store,{ticket,start}) {
  const {mission,revision}=current(store), config=registration(store,mission), state=mission.externalCI
  check(pendingLaunch(state,revision) && mission.stage==='review','Diagnosis launch already started or uncertain.')
  const permit=authenticated(ticket,config.keys[1],'launch')
  const request=authenticated(start,config.keys[2],'launch-start')
  const scoped=value=>value.subject===state.digest && value.session===state.session && value.revision===revision
  check(Object.keys(permit).sort().join()==='kind,revision,session,subject,version' &&
    Object.keys(request).sort().join()==='at,kind,revision,session,subject,ticket,version' &&
    scoped(permit) && scoped(request) && request.ticket===externalDigest(ticket) &&
    fresh(request.at,Date.now()) && fresh(state.launchAuthorizedAt,Date.now()) && state.launchExpiresAt>=Date.now() && request.at>=state.launchAuthorizedAt,'Launch start differs from the current claim.')
  state.launchStart={revision:revision+1,ticketRevision:revision,at:request.at,
    file:store.saveArtifact('external-launch',JSON.stringify({ticket,start}))}
  state.reason='Launch start persisted; reconcile actual runtime evidence. No further launch permitted.'
  return {...save(store,revision,mission,externalDigest([ticket,start])),launch:true}
}

function outcomeRevision(state) {
  return state.launchProtocol===1 ? state.launchStart?.ticketRevision : state.claimRevision+1
}
function activeOutcome(state,revision) {
  return state.launchProtocol===1 ? state.launchStart?.revision===revision : revision===state.claimRevision+1
}

// A supervisor attests an actual settled, unsigned result. A timeout, lost
// acknowledgement or operator preference alone cannot establish rejection.
const hashValue = value=>typeof value==='string' && hex.test(value)
function independent(mission, reviewer) {
  return label(reviewer) && mission.candidates.every(c=>reviewer!==c.coder && reviewer!==c.manualCoder &&
    c.reviews.every(r=>r.reviewer!==reviewer)) && reviewer!==mission.externalCI.rejected?.reviewer && reviewer!==mission.externalCI.terminated?.reviewer
}

export function rejectExternalDiagnosis(store, {rejection}) {
  const {mission,revision}=current(store), config=registration(store,mission), state=mission.externalCI
  const value=authenticated(rejection,config.keys[2],'rejection')
  const id=externalDigest(rejection)
  const existing=[state?.rejected,state?.replacement?.rejected].find(item=>item?.session===value.session)
  if (existing) {
    check(id===existing.digest, 'Conflicting diagnosis rejection.')
    return externalCIStatus(store)
  }
  check(state?.decision==='diagnosis-claimed' && state.diagnosisOnly && !state.receipt &&
    mission.stage==='review' && activeOutcome(state,revision) && state.session &&
    value.revision===outcomeRevision(state) && value.subject===state.digest && value.session===state.session &&
    value.failure===state.failure && value.run===state.run && independent(mission,value.reviewer),
  'Rejection must identify the original claimed diagnosis.')
  check(value.completed===true && value.fenced===true && value.unsigned===true &&
    value.reason==='corroboration-failed' && hashValue(value.outputDigest) && hashValue(value.fenceDigest) &&
    ['Product','Infrastructure'].includes(value.result?.classification) &&
    fresh(value.rejectedAt,Date.now()) && value.rejectedAt>=(state.launchStart?.at ?? state.claimedAt),
  'Expected a fresh supervisor rejection of a completed, fenced result.')
  const result=value.result
  check(result.classification==='Product'
    ? Object.keys(result).length===2 && result.focus && externalDigest(result.focus)===externalDigest(
      parseRepairFocus('**Repair focus:** '+JSON.stringify(result.focus),true))
    : Object.keys(result).length===1, 'Invalid rejected diagnosis result.')
  const record={digest:id,file:store.saveArtifact('external-rejection',JSON.stringify(rejection)),
    session:state.session,reviewer:value.reviewer,revision,at:Date.now(),
    ...(state.launchStart && {launchStart:state.launchStart}),
    ...(state.launchResumes && {launchResumes:state.launchResumes}),
    claimObservation:state.claimObservation,diagnosisGrant:state.diagnosisGrant}
  if (state.replacement) state.replacement.rejected=record
  else state.rejected=record
  state.decision='diagnosis-rejected'
  state.reason=state.replacement?'Replacement rejected; inspect retained evidence.':'Preserve the rejected session. Separate replacement authorization required.'
  return save(store,revision,mission,id)
}


export function terminateExternalDiagnosis(store, {termination}) {
  const {mission,revision}=current(store), config=registration(store,mission), state=mission.externalCI
  const value=authenticated(termination,config.keys[2],'termination')
  check(Object.keys(termination).sort().join() === 'payload,signature' &&
    Object.keys(value).sort().join() === [
      'version','kind','revision','subject','session','failure','run','reviewer','reason','completed',
      'unsigned','fenced','providerStopped','workspaceRevoked','stage','code','terminatedAt','attestedAt',
      'terminationDigest','fenceDigest'].sort().join(), 'Unexpected fields in terminal runtime evidence.')

  const id=externalDigest(termination)
  const existing=[state?.terminated,state?.replacement?.terminated].find(item=>item?.session===value.session)
  if (existing) {
    check(existing.digest===id,'Conflicting diagnosis termination.')
    return externalCIStatus(store)
  }
  const now=Date.now()
  check(state?.decision==='diagnosis-claimed' && state.diagnosisOnly && !state.receipt &&
    mission.stage==='review' && activeOutcome(state,revision) && value.revision===outcomeRevision(state) &&
    value.subject===state.digest && value.session===state.session && value.failure===state.failure &&
    value.run===state.run && independent(mission,value.reviewer),
  'Termination must identify the current claimed diagnosis.')
  check(value.completed===false && value.unsigned===true && value.fenced===true &&
    value.providerStopped===true && value.workspaceRevoked===true && value.reason==='runtime-terminated' &&
    hashValue(value.terminationDigest) && hashValue(value.fenceDigest) &&
    terminationStages.has(value.stage) && terminationCodes.has(value.code) &&
    fresh(value.attestedAt,now) && integer(value.terminatedAt) &&
    value.terminatedAt>=(state.launchStart?.at ?? state.claimedAt) && value.terminatedAt<=value.attestedAt,
  'Expected fresh signed evidence of confirmed terminal runtime failure.')
  const record={digest:id,file:store.saveArtifact('external-termination',JSON.stringify(termination)),
    session:state.session,reviewer:value.reviewer,revision,at:now,
    ...(state.launchStart && {launchStart:state.launchStart}),
    ...(state.launchResumes && {launchResumes:state.launchResumes}),
    claimObservation:state.claimObservation,diagnosisGrant:state.diagnosisGrant}
  if (state.replacement) state.replacement.terminated=record
  else state.terminated=record
  state.decision='diagnosis-terminated'
  state.reason=state.replacement?'Replacement terminated; inspect retained evidence.':'Diagnosis runtime terminated; separate replacement authorization required.'
  return save(store,revision,mission,id)
}

function recoverable(state) { return state.rejected ?? state.terminated }
function recoveryField(state) { return state.rejected ? 'rejection' : 'termination' }

// No unrestricted logs or model prose in the launch context. The observer
// signs its independent replay and binds it to an actual failed job.
function corroboration(state, value, revision, now) {
  const proof=value.corroboration, original=recoverable(state)
  check(value.claimRevision===revision && value[recoveryField(state)]===original.digest &&
    value.session===original.session && fresh(value.observedAt,now) &&
    value.observedAt>=original.at && proof?.verified===true &&
    state.subject.runs.some(c=>c.conclusion==='FAILURE' && c.workflow===proof.workflow &&
      c.run===proof.run && c.attempt===proof.attempt && c.job===proof.job),
  'A fresh observation of the rejected failure is required.')
  const {workflow,run,attempt,job,step,exit,diagnostic,logDigest,replay}=proof
  check(integer(step) && integer(exit) && exit<=255 && label(diagnostic) && hashValue(logDigest) &&
    replay?.independent===true && replay.head===state.subject.head && replay.readOnly===true &&
    fresh(replay.at,now) && replay.at>=original.at && replay.at<=value.observedAt &&
    hashValue(proof.commandDigest) && replay.commandDigest===proof.commandDigest && hashValue(replay.outputDigest) &&
    Number.isInteger(replay.exit) && replay.exit>=0 && replay.exit<=255 && label(replay.diagnostic),
  'Missing independent reproduction of the reviewed candidate.')
  return {workflow,run,attempt,job,step,exit,diagnostic,logDigest,
    replay:{head:replay.head,at:replay.at,commandDigest:replay.commandDigest,exit:replay.exit,
      diagnostic:replay.diagnostic,outputDigest:replay.outputDigest}}
}

export function replaceExternalDiagnosis(store, {authorization,observation}) {
  const now=Date.now()
  const {mission,revision}=current(store), config=registration(store,mission), state=mission.externalCI
  check(state && recoverable(state) && state.diagnosisOnly, 'No rejected or terminated external diagnosis.')
  const request=externalDigest([authorization,observation])
  if (state.replacement) {
    check(request===state.replacement.request, 'A replacement has already been claimed.')
    return externalCIStatus(store)
  }
  const original=recoverable(state)
  check(['diagnosis-rejected','diagnosis-terminated'].includes(state.decision) && mission.stage==='review' && !state.receipt &&
    state.session===original.session && revision===original.revision+1,
  'Expected the rejected diagnosis checkpoint.')
  const value=authenticated(observation,config.keys[1],'observation')
  const proof=corroboration(state,value,revision,now)
  const {subject}=subjectFor(store,mission,state.subject.revision,value,config)
  check(externalDigest(subject)===state.digest, 'External subject changed before replacement.')
  grant(authorization,config,'replace',revision,state.digest,now)
  const scope=authorization.payload
  check(scope[recoveryField(state)]===original.digest && scope.observation===externalDigest(observation) &&
    scope.issuedAt>=value.observedAt, 'Replacement grant must bind rejection and fresh evidence.')
  state.replacement={request,evidence:externalDigest(proof)}
  return launch(store,mission,revision,authorization,observation,now,proof)
}

export function commitExternalDiagnosis(store,{observation,receipt}) {
  const now=Date.now()
  const {mission,revision} = current(store), config = registration(store,mission), state = mission.externalCI
  check(state?.session && !['diagnosis-rejected','diagnosis-terminated'].includes(state.decision), 'No claimed independent diagnosis.')
  const result = authenticated(receipt,config.keys[2],'diagnosis')
  check(result.subject === state.digest && result.session === state.session && result.revision === outcomeRevision(state) &&
    result.failure === state.failure && result.run === state.run && result.readOnly === true && result.isolated === true && result.launched === true && result.completed === true &&
    result.credentials === false && result.remoteWrite === false && label(result.reviewer),
  'Diagnosis receipt differs from the claimed independent session.')
  if (state.receipt) {
    check(state.receipt === externalDigest(receipt), 'Conflicting committed diagnosis.')
    return externalCIStatus(store)
  }
  check(independent(mission,result.reviewer), 'Diagnosis requires a fresh independent reviewer session.')
  if (state.replacement) {
    check(result.evidence===state.replacement.evidence &&
      result.evidenceReviewed===true && (result.classification==='Ambiguous' || result.corroborated===true), 'Replacement requires a new independent reviewer and corroborated evidence.')
  }
  const candidate = mission.candidates.at(-1)
  check(externalDigest(state.subject) === state.digest, 'Saved subject integrity differs.')
  check(activeOutcome(state,revision) && mission.stage === 'review' && fresh(result.completedAt,now) && result.completedAt >= (state.launchStart?.at ?? state.claimedAt),
    'Diagnosis is stale or incomplete.')
  const value = authenticated(observation,config.keys[1],'observation')
  check(value.session === state.session && fresh(value.observedAt,now) && value.observedAt >= result.completedAt,
    'Fresh post-diagnosis identity observation required.')
  const {subject} = subjectFor(store,mission,state.subject.revision,value,config)
  check(externalDigest(subject) === state.digest, 'External subject changed before diagnosis commit.')
  check(['Product','Infrastructure','Ambiguous'].includes(result.classification), 'Invalid diagnosis classification.')
  const verdict = {Product:'Changes requested',Infrastructure:'Pass',Ambiguous:'Blocked'}[result.classification]
  check(verdict && result.verdict === verdict, 'Invalid independent diagnosis verdict.')
  check(result.classification !== 'Product' || result.focus && typeof result.focus === 'object', 'Repair focus is required.')
  const originalReview = readFileSync(store.artifact(subject.review),'utf8')
  const verificationApproved = field(originalReview,'Verification changes',{optional:true}) === 'Approved'
  const text = [issueUrl(mission),`**Candidate:** ${candidate.sha}`,`**Mission and approved plan:** ${subject.plan}`,
    `**Target and base:** ${subject.repository}`,`**Base branch:** ${subject.baseRef}`,`**Base commit:** ${subject.baseCommit}`,
    `**Verdict:** ${verdict} — Independent external CI diagnosis.`,`**Reviewer session:** ${result.reviewer}`,`**Manual reviewer:** ${result.reviewer}`,
    `**Test evidence:** ${candidate.evidence}`,`**Failure classification:** ${result.classification}`,`**Failure evidence:** ${state.failure}`,
    `**Failure run evidence:** ${state.run}`,`**Review findings:** ${JSON.stringify(result.classification === 'Product' ? [{id:'external-ci-product',severity:'blocking'}] : [])}`,
    ...(result.classification === 'Product' ? [`**Repair focus:** ${JSON.stringify(result.focus)}`] : []),
    ...(verificationApproved ? ['**Verification changes:** Approved'] : []),
    ...(candidate.round ? ['## Repair review',`${candidate.file} ${candidate.requestedBy.file}`] : []),
    '## Acceptance criteria','Independent diagnosis of the verified CI failure.','## Thermo review and required changes','See authenticated diagnosis receipt.'].join('\n')
  if (result.classification === 'Product') parseRepairFocus(text,true)
  recordExternalDiagnosis(mission,text,store)
  state.receipt = externalDigest(receipt)
  state.diagnosisReceipt = store.saveArtifact('external-diagnosis',JSON.stringify(receipt))
  state.finalObservation = store.saveArtifact('external-observation',JSON.stringify(observation))
  state.decision = result.classification === 'Product' ? (mission.stage === 'repair' ? 'repair-ready' : 'repair-paused') :
    result.classification === 'Infrastructure' ? 'inspect-infrastructure' : 'more-evidence'
  state.reason = repairPause(mission)?.cause ?? ({'repair-ready':'Product defect confirmed; repair execution requires separate authorization.',
    'inspect-infrastructure':'Inspect CI infrastructure; no writer authorized.','more-evidence':'Diagnosis inconclusive; gather evidence.'})[state.decision] ?? 'Repair paused.'
  return save(store,revision,mission,state.receipt)
}

// Trusted supervisor fixes the store once; the host-facing transport exposes
// only these operations and accepts JSON envelopes, never a path or store object.
export function externalCIHost(store) {
  return Object.freeze({
    inspect: observation=>inspectExternalCI(store,observation),
    admit: input=>admitExternalCI(store,input),
    claim: input=>claimExternalDiagnosis(store,input),
    resumeLaunch: input=>resumeExternalLaunch(store,input),
    beginLaunch: input=>beginExternalLaunch(store,input),
    reject: input=>rejectExternalDiagnosis(store,input),
    terminate: input=>terminateExternalDiagnosis(store,input),
    replace: input=>replaceExternalDiagnosis(store,input),
    commit: input=>commitExternalDiagnosis(store,input),
    status: ()=>externalCIStatus(store),
  })
}

import {canGrantRetry,externalIntervention,activeIntakeScope,intakeReadScope,publicHistory,readRecovery,recordRecovery} from './recovery-state.mjs'
import {executionQueue,matchesEligibleTurn} from './execution-queue.mjs'
import {privatePi} from './pi-runtime.mjs'
import {mergeState} from './private-completion.mjs'
import {initializeProject} from './project-initialization.mjs'
import {readFileSync,readdirSync,statSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {mergeDecisionUpdates} from './merge-decision.mjs'
import {completion} from './lifecycle.mjs'
import {openStore,handoffs,digest,InputError} from './store.mjs'
import {admissions,intakePending,startRecords} from './start-issue.mjs'
import {configuration,checkMissionPreparation,eligibleTurns,jobId,readWorkerCheckpoint,reserveServiceMission,serviceCall,projectServiceTools} from './service.mjs'

const pack = fileURLToPath(new URL('../../',import.meta.url))
const invalid = () => new InputError('Expected the advertised arguments.','invalid_input')
const missing = () => new InputError('No matching mission or artifact.','missing_mission')
const denied = () => new InputError('Operation is outside this connection’s project or permissions.','denied')
const idProperty = {type:'string',pattern:'^m-[0-9a-f]{64}$'}
const reads = new Set(['mission_status','list_missions','get_mission_artifact','inspect_project'])
const list = {name:'list_missions',description:'List missions in this project, newest update first.',inputSchema:{
  type:'object',additionalProperties:false,properties:{stage:{type:'string'},updatedSince:{type:'string',format:'date-time'}}}}
const artifact = {name:'get_mission_artifact',description:'Read a verified artifact from one mission revision.',inputSchema:{
  type:'object',additionalProperties:false,required:['missionId','artifactId'],properties:{
    missionId:idProperty,artifactId:{type:'string'},revision:{type:'integer',minimum:1}}}}

function capability(name) {
  if (reads.has(name)) return 'read'
  if (['register_project','initialize_project'].includes(name)) return 'operator'
  return name==='submit_mission' ? 'submit' : 'decide'
}

function allowed(config,name,operator) {
  if (['register_project','initialize_project'].includes(name)) return operator
  const permissions=config.clientPermissions ?? ['read','submit','decide']
  return permissions.includes(capability(name))
}

export function registeredTools(config) {
  return [...projectServiceTools(config,true),list,artifact]
}

export function clientTools(config,operator) {
  const result=[]
  for (const tool of registeredTools(config)) {
    if (!allowed(config,tool.name,operator)) continue
    const schema=tool.inputSchema
    if (tool.name==='mission_status') {
      result.push({...tool,inputSchema:{type:'object',additionalProperties:false,properties:{...schema.properties,missionId:idProperty}}})
    } else if (capability(tool.name)==='decide') {
      result.push({...tool,inputSchema:{...schema,properties:{...schema.properties,missionId:idProperty},
        required:schema.required.filter(key=>key!=='repository' && key!=='issue'),
        anyOf:[{required:['missionId']},{required:['repository','issue']}]}})
    } else result.push(tool)
  }
  return result
}

// Each authenticated endpoint is bound to one registration throughout its lifetime.
export function endpoint(file,initial,operator) {
  const config=configuration(file)
  if (['state','projectId','repository'].some(key=>config[key]!==initial[key])) throw denied()
  return {config,tools:clientTools(config,operator)}
}

function intakeRecovery(store,config,admission) {
  if (!admission || !privatePi(config)) return null
  let last,history
  try {
    const scope=activeIntakeScope(store,config,admission)
    const read=scope=>publicHistory(readRecovery(store,scope).events).map(event=>({...event,operation:scope.at(-1)}))
    history=read(scope)
    last=history.at(-1)
    if (admission.request.requiresPreparation) {
      const other=scope.at(-1)==='verify_issue' ? 'readiness' : 'verify_issue'
      const earlier=read(intakeReadScope(config,admission,other))
      if (earlier.some(event=>event.reason)) history=[...earlier,...history].sort((a,b)=>a.time-b.time)
    }
  } catch (error) {
    if (!(error instanceof InputError)) throw error
    return {state:'blocked',intervention:'Restore the saved intake recovery history.'}
  }
  if (!last) return null
  const state = last.outcome === 'waiting' || last.outcome === 'retry_granted' && last.nextAttempt>Date.now() ? 'waiting_for_external_service' :
    last.outcome === 'blocked' ? 'blocked' : last.outcome
  return {state,stage:'intake',category:'external_api',attempts:history.filter(event=>event.outcome==='started').length,
    operation:last.operation,reason:last.reason ?? null,history,nextRetryAt:last.nextAttempt ?? null,failureId:last.failureId ?? null,
    intervention:externalIntervention(last)}
}

function catalog(store,config) {
  const revisions=store.revisions()
  const requests=admissions(store,config)
  const approvalUpdates=mergeDecisionUpdates(store)
  const records=[]
  const byStart=new Map()
  const attemptsByStart=new Map()
  const associated=new Set()
  for (const admission of requests) {
    for (const attempt of startRecords(store,admission.id)) {
      const revision=attempt.previous+1
      if (!attemptsByStart.has(revision)) attemptsByStart.set(revision,new Map())
      attemptsByStart.get(revision).set(attempt.submission,admission)
    }
  }
  for (const revision of revisions) {
    const saved=store.readMetadata(revision), m=saved.mission
    if (m.projectId!==config.projectId || m.repository!==config.repository) continue
    const first=m.startedRevision
    // Revisions arrive newest first. Bind the latest record when its start is reached.
    const admission=revision===first ? attemptsByStart.get(first)?.get(saved.request) : undefined
    if (admission) associated.add(admission)
    const latest=byStart.get(first)
    if (latest) {
      if (admission) {
        latest.missionId=admission.request.missionId
        latest.requestId=admission.request.requestId
      }
      continue
    }
    const missionId=admission?.request.missionId ?? 'm-'+digest(JSON.stringify([config.projectId,m.number,first]))
    const job=jobId(m)
    const checkpoint=statSync(join(store.root,'job-'+job+'.json'),{throwIfNoEntry:false})
    const updated=Math.max(statSync(join(store.root,'mission-'+revision+'.json')).mtimeMs,checkpoint?.mtimeMs ?? 0,approvalUpdates.get(first) ?? 0)
    const record={missionId,jobId:job,repository:m.repository,issue:m.number,revision,stage:m.stage,
      updatedAt:new Date(updated).toISOString(),
      requestId:admission?.request.requestId ?? null,...(admission && privatePi(config) && {recovery:intakeRecovery(store,config,admission)}),saved,current:privatePi(config) ? !records.some(record=>record.issue===m.number) : revision===revisions[0]}
    if (m.stage === 'delivered' && config.adapter === 'direct-docker-pi-private' &&
        mergeState(store,m)?.merge && !completion(store,m)) {
      const worker = checkpoint && readWorkerCheckpoint(config,store,job).data
      record.stage = verificationStage(worker,revision)
    }
    records.push(record)
    byStart.set(first,record)
  }
  for (const admission of requests) {
    if (associated.has(admission)) continue
    const q=admission.request
    const recovery=intakeRecovery(store,config,admission)
    const error=join(store.root,'intake-'+admission.id+'.error.json')
    const rejected=join(store.root,'create-'+admission.id+'.json.rejected')
    const failure=existsSync(error)?JSON.parse(readFileSync(error,'utf8')):existsSync(rejected)?
      {message:'Issue creation was rejected. Correct the tracker or request and submit with a new request ID.',
        updatedAt:statSync(rejected).mtime.toISOString()} : null
    records.push({missionId:q.missionId,requestId:q.requestId,repository:q.repository,issue:q.issue ?? null,jobId:null,
      stage:failure || recovery?.state==='blocked' ? 'blocked' :
        recovery?.state==='waiting_for_external_service' ? recovery.state : 'admitted',
      revision:admission.previous,updatedAt:failure?.updatedAt ?? q.acceptedAt,
      blocker:recovery?.intervention ?? failure?.message ?? null,...(recovery && {recovery})})
  }
  return records.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.missionId.localeCompare(b.missionId))
}

function artifacts(store,mission,revision) {
  const files=handoffs(mission)
  const receipt=completion(store,mission)
  if (receipt) files.push(receipt.file)
  const state = mergeState(store,mission,revision)
  if (state?.merge) {
    files.push(state.receipt)
    const attempts = receipt ? [receipt.file] : []
    for (const name of readdirSync(store.root)) {
      if (!name.startsWith('private-merge-'+mission.startedRevision+'-failed-') || !name.endsWith('.json')) continue
      const {file} = JSON.parse(readFileSync(join(store.root,name),'utf8'))
      attempts.push(file)
    }
    for (const file of attempts) {
      const attempt = JSON.parse(readFileSync(store.artifact(file),'utf8'))
      if (attempt.mergeReceipt !== state.receipt) continue
      files.push(file)
      if (attempt.execution) files.push(attempt.execution)
      if (attempt.regression) files.push(attempt.regression)
    }
  }
  return [...new Set(files)]
}

function summary({saved,current,...fields}) { return fields }

function select(records,args,config) {
  if (args.repository!==undefined && args.repository!==config.repository) throw denied()
  if (args.issue!==undefined && (!Number.isSafeInteger(args.issue)||args.issue<1||args.repository===undefined)) throw invalid()
  if (args.repository!==undefined && args.issue===undefined) throw invalid()
  if (args.missionId!==undefined && (typeof args.missionId!=='string'||!/^m-[0-9a-f]{64}$/.test(args.missionId))) throw invalid()
  const matches=records.filter(r=>(args.missionId===undefined || r.missionId===args.missionId) &&
    (args.issue===undefined || r.issue===args.issue))
  if (!matches.length) throw missing()
  if (matches.length>1 && args.issue===undefined) throw new InputError('Select a mission by ID or repository and issue.','ambiguous_mission')
  return args.issue===undefined ? matches[0] : matches.sort((a,b)=>b.revision-a.revision)[0]
}

export function clientCall(config,operator,name,args,refresh=()=>config) {
  if (!allowed(config,name,operator)) throw denied()
  const tool=clientTools(config,operator).find(t=>t.name===name)
  if (!tool || !args || typeof args!=='object'||Array.isArray(args)||
      Object.keys(args).some(k=>!Object.hasOwn(tool.inputSchema.properties,k))||
      tool.inputSchema.required?.some(k=>!Object.hasOwn(args,k))) throw invalid()
  for (const [key,value] of Object.entries(args)) {
    const {type,minimum,maximum}=tool.inputSchema.properties[key]
    if (capability(name)==='decide' && type==='string' && key!=='resolution' &&
        (typeof value!=='string' || !value.trim())) throw invalid()
    if (type==='integer' ? !Number.isSafeInteger(value) || value<minimum || value>maximum : typeof value!==type)
      throw invalid()
  }
  if (args.repository!==undefined && args.repository!==config.repository) throw denied()
  const original=projectServiceTools(config,operator).find(t=>t.name===name)
  if (name==='initialize_project') return initializeProject(config,args,refresh)
  if (['register_project','inspect_project'].includes(name)) return serviceCall(config,original,args)
  const store=openStore(config.state,pack,true)
  if (name==='submit_mission') {
    if (config.adapter && args.issue===undefined) throw new InputError('Planning requires an existing issue.','invalid_input')
    const latest=store.revisions()[0]
    if (latest) {
      const active=store.readMetadata(latest).mission
      if (active.projectId!==config.projectId || active.repository!==config.repository) throw denied()
    }
    const previous=args.expectedRevision===undefined ? 0 : args.expectedRevision
    const arrival=reserveServiceMission(config,store,args,previous)
    const revision=arrival.revision
    const records=catalog(store,config)
    const record=revision===undefined ? records.find(r=>r.missionId===arrival.record.request.missionId) :
      records.find(r=>r.saved?.mission.startedRevision===revision)
    if (!record) throw missing()
    const result = {...summary(record),revision:revision ?? record.revision,requestId:args.requestId,replay:arrival.replay}
    if (!privatePi(config) && !record.saved && arrival.record?.request.requiresPreparation) {
      try { checkMissionPreparation(config) }
      catch (error) {
        if (!(error instanceof InputError)) throw error
        return {...result,stage:'blocked',blocker:error.message}
      }
    }
    return result
  }
  const records=catalog(store,config)
  if (name==='list_missions') {
    if (args.stage!==undefined && typeof args.stage!=='string' ||
        args.updatedSince!==undefined && (typeof args.updatedSince!=='string'||!Number.isFinite(Date.parse(args.updatedSince)))) throw invalid()
    return {missions:records.filter(r=>(args.stage===undefined||args.stage===r.stage)&&
      (args.updatedSince===undefined||Date.parse(r.updatedAt)>=Date.parse(args.updatedSince))).map(summary)}
  }
  if (capability(name)==='decide' && args.missionId===undefined && args.issue===undefined) throw invalid()
  if (name==='mission_status') return selectedStatus(store,config,original,records,args)
  const record=select(records,args,config)
  if (name==='get_mission_artifact') {
    if (args.revision!==undefined && (!Number.isSafeInteger(args.revision)||args.revision<1)) throw invalid()
    if (!record.saved || typeof args.artifactId!=='string') throw missing()
    const rev=args.revision ?? record.revision
    if (rev<record.saved.mission.startedRevision || rev>record.revision) throw missing()
    const m=store.readMetadata(rev).mission
    if (m.projectId!==config.projectId || m.repository!==config.repository ||
        m.startedRevision!==record.saved.mission.startedRevision || !artifacts(store,m,rev).includes(args.artifactId)) throw missing()
    if (!allowed(refresh(),name,operator)) throw denied()
    const bytes=readFileSync(store.artifact(args.artifactId))
    const hash=digest(bytes)
    if (!args.artifactId.endsWith(hash+'.md')) throw missing()
    return {missionId:record.missionId,artifactId:args.artifactId,revision:rev,digest:hash,markdown:bytes.toString('utf8')}
  }
  if (name==='retry_mission' && !record.saved && privatePi(config)) {
    if (!allowed(refresh(),name,operator)) throw denied()
    const entry = admissions(store,config).find(item=>item.request.missionId===record.missionId)
    if (!entry || !intakePending(store,entry) || args.expectedRevision!==record.revision)
      throw new InputError('Refresh the selected intake before retrying.','stale_revision')
    const scope = activeIntakeScope(store,config,entry)
    const history = readRecovery(store,scope)
    const last = history.events.at(-1)
    if (!canGrantRetry(last) || last.failureId!==args.failureId)
      throw new InputError('Refresh the current intake failure before retrying.','stale_revision')
    recordRecovery(store,scope,history,{outcome:'retry_granted',time:Math.max(Date.now(),last.time),failureId:last.failureId,...(last.nextAttempt && {nextAttempt:last.nextAttempt})})
    return {missionId:record.missionId,revision:record.revision}
  }
  if (!record.current || args.expectedRevision!==record.revision) {
    const error=new InputError('Refresh the selected mission before deciding.','stale_revision')
    error.currentRevision=record.revision
    throw error
  }
  if (name==='approve_plan' && (record.stage!=='approval' || args.plan!==record.saved.mission.plans.at(-1)?.file)) {
    const error=new InputError('Refresh the current plan decision.','stale_revision')
    error.currentRevision=record.revision
    throw error
  }
  const {missionId,...decision}=args
  const currentConfig=refresh()
  if (!allowed(currentConfig,name,operator)) throw denied()
  try {
    const result=serviceCall(currentConfig,original,{...decision,repository:record.repository,issue:record.issue},undefined,undefined,record)
    return {...result,missionId:record.missionId}
  } catch (error) {
    if (error instanceof InputError) {
      if (error.message==='Refresh the current verified merge decision.') error.code='stale_revision'
      const latest=catalog(store,config).find(item=>item.missionId===record.missionId)
      if (latest) error.currentRevision=latest.revision
    }
    throw error
  }
}

function selectedStatus(store,config,tool,records,selector) {
  if (privatePi(config) && selector.missionId===undefined && selector.issue===undefined &&
      selector.repository===undefined) {
    const active=records.filter(record=>record.saved ? record.current && !completion(store,record.saved.mission) :
      !existsSync(join(store.root,'intake-'+record.missionId.slice(2)+'.rejected')))
    if (active.length>1) {
      const queue=executionQueue(store)
      const eligible=eligibleTurns(config,store)
      const queued=queue.turns.filter(turn=>!turn.owner && eligible.some(candidate=>matchesEligibleTurn(turn,candidate)))
      return {missions:active.map(record=>activeSummary(store,config,tool,record,queue,queued))}
    }
    if (active.length===1) return recordStatus(store,config,tool,active[0])
  }
  return recordStatus(store,config,tool,select(records,selector,config))
}

function activeSummary(store,config,tool,record,queue,queued) {
  const observed = recordStatus(store,config,tool,record)
  const key = record.jobId ?? 'intake-'+record.missionId.slice(2)
  const matches = entry=>entry.key===key && entry.revision===record.revision
  const turn = queued.find(matches) ?? queue.turns.find(entry=>entry.owner && matches(entry))
  const waiting = admissions(store,config).filter(entry=>entry.sequence && !queue.turns.some(turn=>turn.key==='intake-'+entry.id) &&
    intakePending(store,entry) && !existsSync(join(store.root,'intake-'+entry.id+'.error.json')))
    .sort((a,b)=>a.sequence-b.sequence)
  const intakePosition = waiting.findIndex(entry=>'intake-'+entry.id===key)
  const queuePosition = turn && !turn.owner ? queued.indexOf(turn)+1 :
    intakePosition>=0 ? queued.length+intakePosition+1 : null
  const request = admissions(store,config).find(entry=>entry.request.missionId===record.missionId)?.request
  const ready = record.saved?.mission.ready
  const preparation = ready && readFileSync(store.artifact(ready.file),'utf8')
  const issueFile = preparation && /^\*\*Issue snapshot:\*\* (issue-[a-f0-9]{64}\.md)$/m.exec(preparation)?.[1]
  const issueTitle = issueFile && readFileSync(store.artifact(issueFile),'utf8').split('\n')[2]
  const title = issueTitle || request?.markdown.trim().split('\n')[0].slice(0,120) || null
  return {missionId:record.missionId,issue:record.issue,title,stage:observed.stage,
    status:observed.blocker ? 'blocked' : turn?.owner ? 'running' : queuePosition!==null ? 'queued' : 'waiting',
    blocker:observed.blocker ?? null,nextAction:observed.nextAction,queuePosition,
    updatedAt:turn?.updatedAt > observed.updatedAt ? turn.updatedAt : observed.updatedAt}
}

function recordStatus(store,config,original,record) {
  if (!record.saved) return {...summary(record),pendingDecision:null,activeRole:null,observedActivity:null,roleVerdict:null,branch:null,artifacts:[],
    nextAction:record.blocker ?? 'Await builder intake.',verification:null,heartbeat:null}
  store.read(record.revision)
  const status=serviceCall(config,original,{repository:record.repository,issue:record.issue},undefined,undefined,record)
  const candidate=record.saved.mission.candidates.at(-1)
  const updatedAt=status.mergeApproval?.approvedAt > record.updatedAt ? status.mergeApproval.approvedAt : record.updatedAt
  return {...status,...summary(record),recovery:status.recovery ?? record.recovery,stage:status.stage,updatedAt,branch:candidate?.branch ?? null,heartbeat:null,
    roleVerdict:candidate?.reviews.at(-1)?.verdict ?? null,
    observedActivity:status.worker.startedAt && !status.worker.finishedAt ? {stage:status.worker.stage,startedAt:status.worker.startedAt} : null,
    artifacts:artifacts(store,record.saved.mission,record.revision)}
}

export function pollStatuses(config,operator) {
  if (!allowed(config,'mission_status',operator)) throw denied()
  const store=openStore(config.state,pack,true)
  const records=catalog(store,config)
  const tool=projectServiceTools(config,operator).find(t=>t.name==='mission_status')
  return selector=>selectedStatus(store,config,tool,records,selector)
}

export function verificationStage(worker,revision) {
  if (worker?.revision !== revision || !worker.verificationFailed) return 'merged_pending_verification'
  return worker.deploymentBlocked ? 'merged_deployment_blocked' : 'merged_verification_failed'
}

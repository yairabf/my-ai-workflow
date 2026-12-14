import {ExternalRecovery} from './recovery-state.mjs'
import {parseRegressionEvidence} from './regression.mjs'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,readdirSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {roleInputs} from '../builder/mission-role.mjs'
import {roleSession} from '../builder/role-session.mjs'
import {sourceRoot} from '../install.mjs'
import {issueUrl} from '../builder-project.mjs'
import {field,repairEvidence,record,trustedClassification} from './transitions.mjs'
import {providerOptions} from './pi-runtime.mjs'
import {stageProvider} from './pi-planning.mjs'
import {basePack,workspace,docker,checkpoint,snapshot} from './private-workspace.mjs'
import {digest,publish,requireInput} from './store.mjs'

// Use the frozen read-only checkout's diff. Keep each page below Pi's output limit.
export function reviewDiff(diff) {
  const size = 20000
  const count = Math.ceil(diff.length / size)
  let page = 1
  return {
    instructions: count > 1
      ? 'This diff spans '+count+' pages. Use the workspace tool with review-diff-page 1 through review-diff-page '+count+' in order. Inspect every page before returning a verdict.'
      : '',
    next(command) {
      if (command !== 'review-diff-page '+page || page > count)
        return 'Expected review-diff-page '+page
      const chunk = diff.slice((page-1)*size,page*size)
      const label = 'Diff page '+page+' of '+count
      page++
      return label+'\n'+chunk
    },
    verify(observations) {
      const seen = count > 1 ? page > count : diff && observations.some(({exit,output}) =>
        exit === 0 && ('\n'+output.trim()+'\n').includes('\n'+diff+'\n'))
      requireInput(seen, 'Inspect the exact candidate diff before submitting review.')
    },
  }
}

export function removeProvider(reader,receipt,execute=docker) {
  try {
    execute(['rm','-fv',reader])
  } catch (error) {
    receipt.operation='remove Pi provider container'
    receipt.cleanupProvider=reader
    throw error
  }
}

async function provider(ctx,space,role,prompt,receipt) {
  const {config,owner,settings}=ctx
  const reader='ew-private-provider-'+owner
  const requested=settings.models[role]
  requireInput(requested?.provider==='openai-codex','Check the authenticated role model.')
  const observations=[]
  docker(['run','-d',...providerOptions(config),'--entrypoint','sleep','--name',reader,'--label','ew.owner='+owner,config.piImage,'infinity'])
  try {
    const staging=stageProvider(docker,reader)
    const diff = role === 'review' ? reviewDiff(space.exec('git diff '+ctx.base+' HEAD')) : null
    if (diff?.instructions) prompt+='\n'+diff.instructions
    const classification = role === 'review' && trustedClassification(ctx.mission)
    if (classification) {
      const receipt = readFileSync(ctx.store.artifact(classification.receipt))
      const verified = provisionDeliveryReceipt(docker,space.name,receipt)
      prompt += '\n\nVerified blocking review receipt '+classification.receipt+'\n'+verified.toString('utf8')
    }
    const output=await roleSession(reader,staging,prompt,space.name,owner,role,requested,undefined,observations,diff)
    if (diff) diff.verify(observations)
    else requireInput(observations.some(item=>item.exit===0),'Inspect the workspace before returning a handoff.')
    return output.result
  } finally { removeProvider(reader,receipt) }
}

function regressionRepair(ctx) {
  const candidate = ctx.mission.candidates.at(-1)
  const run = candidate?.regression?.at(-1)
  if (ctx.mission.stage !== 'repair' || run?.outcome !== 'Product failure' || repairEvidence(candidate)!==run.file) return []
  const {recipe,revision} = ctx.settings.recipe
  requireInput(ctx.settings.deliveryConfirmed && run.head === candidate.sha && run.recipe === revision,
    'Restore the confirmed recipe for the failed check.')
  const evidence = parseRegressionEvidence(ctx.read(run.file))
  return evidence.results.filter(item=>item.status==='Failed').map(item=>{
    const check = recipe.requirements[item.requirement-1]
    requireInput(check && digest(check.command)===item.commandDigest && digest(check.expected)===item.expectedDigest,
      'Restore the exact failing requirement.')
    return 'Reproduced regression on '+run.head+' (exit '+item.exit+'): '+JSON.stringify(check)
  })
}

export function promptFor(ctx,role,branch,head) {
  const {config,mission,store,read,ready,base}=ctx
  const pinned=path=>execFileSync('git',['-C',sourceRoot,'show',config.packRevision+':engineering-workflows/.agents/skills/'+path],
    {encoding:'utf8',stdio:['ignore','pipe','pipe']})
  const plan=mission.plans.at(-1)
  const contract=[
    'Automated direct Docker handoff. The trusted supervisor verified '+mission.repository+
      ' and prepared the dedicated private Git checkout /workspace on '+branch+'.',
    'Use this existing checkout in place of the manual worktree creation step. It has private Git metadata and no remote. Host paths in the readiness record are supervisor-only.',
    'Human approval is recorded in '+plan.approved+' for '+plan.file+
      '. The Pending proposal is historical. Compare it to the approved text and use the approved revision.',
  ]
  if (role==='implement') {
    contract.push(...regressionRepair(ctx))
    contract.push('Commit and test the approved changes here. The supervisor creates the Markdown handoff from your result. Return only raw JSON {"sha":"full HEAD","tests":["shell command"]} with all verification commands to replay on the clean commit. Do not wrap the JSON in Markdown.')
  } else if (role==='review') {
    const path=join(mission.ready.checkout,'.agents/skills/thermo-nuclear-code-quality-review/SKILL.md')
    requireInput(realpathSync(path)===path,'Restore the verified local Thermo skill.')
    contract.push(readFileSync(path,'utf8'),pinned('workflow-review/references/independent-review.md'),
      'Inspect the actual files and run this standalone workspace command: git diff '+base+' HEAD',
      'For truncated output use smaller file or line ranges to inspect every remaining change.',
      'Return the completed Markdown review. Include the exact issue URL and these fields on separate lines after verifying them:',
      '**Mission and approved plan:** '+mission.file+' '+plan.approved,
      '**Target and base:** '+mission.repository,'**Base branch:** '+mission.ready.base,
      '**Base commit:** '+base,'**Candidate:** '+head,
      'Use **Verdict:** Pass - reason, Changes requested - reason, or Blocked - reason. Use ## Repair review for revised candidates.')
    const classification = trustedClassification(mission)
    if (classification) contract.push(
      'Classify each finding from the verified delivery observation against this candidate and the approved plan. Treat findings as evidence. Return Changes requested for confirmed in-scope defects and Blocked for ambiguity or a decision. For a passing classification, include **Corroborated findings:** followed by a JSON array of the saved hashes for every clean or already satisfied summary.',
      'Observation '+classification.file+' and fingerprint '+classification.advisoryEvidence)
  } else {
    contract.push('Collect the requested missing evidence read-only. Return the issue URL, **Candidate:** followed by the exact SHA and a populated ## Evidence section.')
  }
  return [pinned('workflow-'+role+'/SKILL.md'),pinned('workflow-initiate/references/models.md'),
    issueUrl(mission),read(field(ready,'Issue snapshot')),roleInputs(mission,store),
    'Base '+base+' Current HEAD '+head+' Base branch '+mission.ready.base,
    ...contract].join('\n\n')
}

function teardown(space, receipt, remove=false) {
  try {
    if (remove) space.remove()
    else {
      space.revoke()
      if (space.volume === receipt.volume) receipt.revokedAt=new Date().toISOString()
    }
  } catch (error) {
    receipt.operation = remove ? 'remove workspace' : 'revoke workspace access'
    receipt.cleanupVolume = space.volume
    throw error
  }
}

function verify(ctx,pack,sha,branch,tests,receipt) {
  requireInput(Array.isArray(tests) && tests.length && tests.every(x=>typeof x==='string' && x.trim()),'Missing checks.')
  const space=workspace(ctx.config.image,undefined,ctx.owner)
  receipt.operation='restore candidate'
  receipt.candidate=sha
  receipt.results=[]
  try {
    space.initialize(pack,sha,branch)
    try {
      space.start(false)
      requireInput(space.exec('git rev-parse HEAD')===sha,'Wrong restored candidate.')
      space.exec('git merge-base --is-ancestor '+ctx.base+' HEAD && git diff --check '+ctx.base+' HEAD')
      for (const [index,command] of tests.entries()) {
        receipt.operation='run verification command '+(index+1)
        const result={commandDigest:digest(command),sha}
        receipt.results.push(result)
        try {
          result.outputDigest=digest(space.exec(command))
          result.exit=0
        } catch (error) {
          result.exit=Number.isInteger(error.status) ? error.status : null
          throw error
        }
      }
      return receipt.results.map((result,i)=>({...result,command:tests[i]}))
    } finally { teardown(space,receipt) }
  } finally { teardown(space,receipt,true) }
}

function candidate(ctx,space,output,root,head,branch,receipt) {
  const {base}=ctx
  receipt.operation='parse implementation handoff'
  const {sha,tests}=JSON.parse(output)
  receipt.operation='validate clean candidate and ancestry'
  const pack=space.exportCandidate(sha,head,branch)
  const results=verify(ctx,pack,sha,branch,tests,receipt)
  receipt.operation="save candidate checkpoint"
  ctx.guard()
  checkpoint(root,sha,pack,{...receipt,base,results})
  return candidatePayload(ctx,root,branch,sha,results)
}

function rolePayload(ctx,space,output,root,head,branch,receipt) {
  if (receipt.role==='implement') return candidate(ctx,space,output,root,head,branch,receipt)
  requireInput(field(output,'Candidate')===head,'Review subject differs.')
  if (receipt.role==='review') requireInput(field(output,'Base commit')===ctx.base,'Review base differs.')
  return [receipt.role==='review'?'review':'worker-evidence',output]
}

function candidatePayload({mission,approval},root,branch,sha,results) {
  const previous=mission.candidates.at(-1)
  const document=[issueUrl(mission),'**Target:** '+mission.repository,'**Approved plan:** '+approval.approved,
    '**Branch:** '+branch,'**Worktree:** '+root,'**Candidate commit:** '+sha,
    '## Verification',JSON.stringify(results)]
  if (previous) document.push('## Repair details',previous.sha+' '+repairEvidence(previous))
  return [previous?'repair':'candidate',document.join('\n')]
}

function recoveredCandidate(ctx,root,head,branch) {
  const {resumeFrom,revision,mission,base,approval,settings} = ctx
  if (!resumeFrom) return null
  const receipts = readdirSync(root).filter(name=>/^[a-f0-9]{40}\.json$/.test(name))
    .map(name=>JSON.parse(readFileSync(join(root,name),'utf8')))
    .filter(saved=>saved.owner===resumeFrom && saved.revision===revision)
  if (!receipts.length) return null
  requireInput(receipts.length===1,'Multiple candidate checkpoints match the interrupted role.')
  const [saved] = receipts
  requireInput(saved.stage===mission.stage && saved.role==='implement' && saved.base===base &&
    saved.head===head && saved.branch===branch && saved.revokedAt &&
    saved.approval?.digest===approval.digest && saved.approval?.decisionRevision===approval.decisionRevision &&
    saved.executionId===settings.executionId && saved.deliveryId===settings.deliveryId &&
    Array.isArray(saved.results) && saved.results.length &&
    saved.results.every(result=>result.sha===saved.sha && result.exit===0 && typeof result.command==='string'),
  'The interrupted candidate checkpoint does not match the current approved role.')
  snapshot(root,saved.sha)
  ctx.guard()
  return {saved,payload:candidatePayload(ctx,root,branch,saved.sha,saved.results)}
}

function publishRoleResult(ctx,root,receipt,payload) {
  record(structuredClone(ctx.mission),...payload,ctx.store)
  const result=ctx.store.saveArtifact('stage-output',payload[1])
  const file=ctx.store.saveArtifact('receipt',JSON.stringify({...receipt,result,finishedAt:new Date().toISOString()}))
  requireInput(publish(root,'result-'+ctx.revision+'.json',JSON.stringify({file,kind:payload[0],result})),
    'Private result already exists.')
}

function removeOwnedContainer(name,owner) {
  const ids = docker(['ps','-aq','--filter','name=^/'+name+'$']).toString().trim().split('\n').filter(Boolean)
  if (!ids.length) return
  requireInput(ids.length === 1,'The interrupted container identity is ambiguous.')
  const [info] = JSON.parse(docker(['inspect',ids[0]]))
  requireInput(info.Name === '/'+name && info.Config.Labels?.['ew.owner'] === owner,
    'Verify the interrupted container owner before resuming.')
  docker(['rm','-f',info.Id])
}

function interruptedWorkspace(ctx,root,head,branch,createWorkspace) {
  const owner = ctx.resumeFrom
  requireInput(/^[a-f0-9-]{36}$/.test(owner),'Invalid interrupted role owner.')
  const prior = JSON.parse(readFileSync(join(root,owner+'.json'),'utf8'))
  requireInput(prior.owner === owner && prior.revision === ctx.revision && prior.stage === ctx.mission.stage &&
    prior.base === ctx.base && prior.head === head && prior.branch === branch &&
    prior.approval?.digest === ctx.approval.digest && prior.approval?.decisionRevision === ctx.approval.decisionRevision &&
    prior.executionId === ctx.settings.executionId && prior.deliveryId === ctx.settings.deliveryId &&
    /^ew-private-[a-f0-9-]{36}$/.test(prior.volume),
    'The interrupted workspace does not match the current mission and approved plan.')
  const space = createWorkspace(ctx.config.image,prior.volume)
  ctx.guard()
  removeOwnedContainer('ew-private-provider-'+owner,owner)
  removeOwnedContainer(space.name,owner)
  space.validateResumed(head,branch)
  return space
}

export async function runPrivateRole(ctx,launch=provider,createWorkspace=workspace) {
  const {mission,config,store,owner,approval,revision,base,settings}=ctx
  const role=mission.stage==='review'?'review':mission.stage==='review-blocked'?'investigate':'implement'
  const write=role==='implement'
  const key=[mission.projectId,mission.number,mission.startedRevision].join('-')
  const branch='mission/'+key
  const root=join(store.root,'private-'+key)
  mkdirSync(root,{recursive:true,mode:0o700})
  const saved=join(root,'result-'+revision+'.json')
  if (existsSync(saved)) {
    const {file,kind,result}=JSON.parse(readFileSync(saved,'utf8'))
    const prior=JSON.parse(ctx.read(file))
    const document=ctx.read(result)
    requireInput(prior.revision===revision && prior.stage===mission.stage && prior.base===base &&
      prior.approval.digest===approval.digest && prior.approval.decisionRevision===approval.decisionRevision &&
      prior.executionId===settings.executionId &&
      prior.deliveryId===settings.deliveryId && prior.result===result && prior.revokedAt,
      'Saved result does not match this mission.')
    if (write) snapshot(root,field(document,'Candidate commit'))
    ctx.guard()
    if (prior.volume && /^ew-private-[a-f0-9-]{36}$/.test(prior.volume) &&
        docker(['volume','ls','-q','--filter','name=^'+prior.volume+'$']).toString().trim() === prior.volume) {
      requireInput(!docker(['ps','-aq','--filter','volume='+prior.volume]).toString().trim(),
        'Confirm cleanup of the completed role workspace before resuming.')
      docker(['volume','rm',prior.volume])
    }
    ctx.guard()
    return [kind,document]
  }
  const previous=mission.candidates.at(-1)
  const head=previous?.sha ?? base
  const verified=write && recoveredCandidate(ctx,root,head,branch)
  if (verified) {
    publishRoleResult(ctx,root,verified.saved,verified.payload)
    return runPrivateRole(ctx,launch,createWorkspace)
  }
  let space
  try {
    space = ctx.resumeFrom ? interruptedWorkspace(ctx,root,head,branch,createWorkspace) : createWorkspace(config.image)
  } catch (error) {
    throw Object.assign(error,{privateAction:'Inspect the retained workspace for owner '+ctx.resumeFrom+
      ' and confirm container cleanup, plan and checkout identity before retrying.'})
  }
  // A revoked role can finish validation from its original output even
  // when a provider lookup failed before the candidate was checkpointed.
  const pending=ctx.resumeFrom && join(root,ctx.resumeFrom+'-output.json')
  if (pending && existsSync(pending)) {
    const {receipt,artifact}=JSON.parse(readFileSync(pending,'utf8'))
    const output=ctx.read(artifact)
    requireInput(receipt.owner===ctx.resumeFrom && receipt.revision===revision && receipt.role===role &&
      receipt.stage===mission.stage && receipt.head===head && receipt.branch===branch && receipt.base===base &&
      receipt.approval?.digest===approval.digest && receipt.approval?.decisionRevision===approval.decisionRevision &&
      receipt.executionId===settings.executionId && receipt.deliveryId===settings.deliveryId &&
      receipt.volume===space.volume && receipt.revokedAt && receipt.outputDigest===digest(output),
      'The saved role output does not match the interrupted workspace.')
    ctx.guard()
    if (!write) snapshot(root,head)
    const payload=rolePayload(ctx,space,output,root,head,branch,receipt)
    publishRoleResult(ctx,root,receipt,payload)
    teardown(space,receipt,true)
    return payload
  }
  const receipt={owner,revision,stage:mission.stage,role,head,branch,approval,base,volume:space.volume,
    workspaceMode:'private',workspaceReason:'The role uses its own Git database and writable volume.',
    executionId:settings.executionId,deliveryId:settings.deliveryId,startedAt:new Date().toISOString()}
  requireInput(publish(root,owner+'.json',JSON.stringify(receipt)),'Attempt already claimed.')
  try {
    receipt.operation='restore private workspace'
    const pack=previous?snapshot(root,head):basePack(mission.ready.checkout,base)
    if (!ctx.resumeFrom) space.initialize(pack,head,branch)
    receipt.operation='prepare role inputs and validate approval'
    const prompt=promptFor(ctx,role,branch,head)+(write && ctx.resumeFrom ? '\nInspect and preserve existing edits from the interrupted implementation.' : '')
    ctx.guard()
    let output
    try {
      receipt.operation='verify workspace access'
      space.start(write,owner)
      receipt.operation='run '+role+' session and inspect output'
      output=await launch(ctx,space,role,prompt,receipt)
    } finally { teardown(space,receipt) }
    receipt.operation='validate '+role+' handoff'
    receipt.outputDigest=digest(output)
    const artifact=store.saveArtifact(write?'implementation-output':'role-output',output)
    requireInput(publish(root,owner+'-output.json',JSON.stringify({receipt,artifact})),
      'Role output already exists.')
    ctx.guard()
    const payload=rolePayload(ctx,space,output,root,head,branch,receipt)
    receipt.operation='publish recovery result'
    publishRoleResult(ctx,root,receipt,payload)
    teardown(space,receipt,true)
    return payload
  } catch (error) {
    if (error instanceof ExternalRecovery || error.code==='pi_expired') {
      error.resumeFrom=owner
      throw error
    }
    const exit=Number.isInteger(error.status) ? error.status : null
    receipt.exit=exit
    const advice = receipt.cleanupProvider
      ? 'Confirm removal of '+receipt.cleanupProvider+' and workspace isolation before retrying.'
      : receipt.cleanupVolume ? 'Confirm container removal and volume isolation before retrying.'
      : receipt.results?.some(result=>result.exit!==0) ? 'Inspect the failed check and retained edits before retrying.'
      : 'Check the recorded operation and retained workspace before retrying.'
    const failure=store.saveArtifact('failure-receipt',JSON.stringify({...receipt,failedAt:new Date().toISOString()}))
    throw Object.assign(new Error('Private role stopped.'),{
      ...((receipt.cleanupProvider || receipt.cleanupVolume) && {resumeFrom:owner}),privateAction:
      'Could not '+receipt.operation+(exit===null?'':' (exit '+exit+')')+
      '. '+advice+' '+failure})
  }
}

export function provisionDeliveryReceipt(execute, reader, bytes) {
  const path = '/tmp/verified-delivery-receipt'
  execute(['exec','-i',reader,'sh','-ec','umask 077; cat > "$1"; chmod 444 "$1"','sh',path],bytes)
  const verified = execute(['exec',reader,'cat',path])
  requireInput(digest(verified) === digest(bytes),'Cannot verify the read-only PR role receipt.')
  return verified
}

export async function summarizePrivateDelivery(ctx, receipt, result, role, save) {
  const {config,owner,settings,store} = ctx
  const reader = 'ew-private-provider-'+owner
  const requested = settings.models?.[role]
  requireInput(requested?.provider === 'openai-codex','Confirm the authenticated delivery role model.')
  const bytes = readFileSync(store.artifact(receipt))
  docker(['run','-d',...providerOptions(config),'--entrypoint','sleep','--name',reader,'--label','ew.disposable-owner='+owner,config.piImage,'infinity'])
  try {
    const staging = stageProvider(docker,reader)
    const verified = provisionDeliveryReceipt(docker,reader,bytes)
    ctx.guard()
    const instructions = execFileSync('git',['-C',sourceRoot,'show',
      config.packRevision+':engineering-workflows/.agents/skills/workflow-'+role+'/SKILL.md'],
      {encoding:'utf8',stdio:['ignore','pipe','pipe']})
    const prompt = [instructions,'Summarize the trusted delivery observation. Return Markdown with the PR and Head fields exactly as shown.',
      'Use the trusted verdict as recorded. Session completion cannot change the verdict.',
      '**PR:** '+result.pr, '**Head:** '+result.head, 'Verified receipt '+receipt,
      verified.toString('utf8'), result.document].join('\n\n')
    const {result:document, modelEvidence} = await roleSession(reader,staging,prompt,null,owner,role,requested)
    save(document,modelEvidence)
  } finally {
    removeProvider(reader,{})
  }
}

export async function regressionSession(ctx,space,execution,merged) {
  const {config,settings,owner} = ctx
  const reader = 'ew-private-provider-'+owner
  const requested = settings.models.regression
  requireInput(requested?.provider === 'openai-codex','Confirm the authenticated regression model.')
  const prompt = regressionPrompt(ctx,execution,merged)
  docker(['run','-d',...providerOptions(config),'--entrypoint','sleep','--name',reader,'--label','ew.disposable-owner='+owner,config.piImage,'infinity'])
  try {
    const staging = stageProvider(docker,reader)
    ctx.guard()
    return await roleSession(reader,staging,prompt,space.name,owner,'regression',requested,
      observation=>execution.commands.push(observation))
  } finally { removeProvider(reader,execution) }
}

export function regressionPrompt(ctx,execution,merged) {
  const {config,settings,mission,owner,store} = ctx
  const resource = path => execFileSync('git',['-C',sourceRoot,'show',
    config.packRevision+':engineering-workflows/.agents/skills/workflow-regression/'+path],
  {encoding:'utf8',stdio:['ignore','pipe','pipe']})
  return [resource('SKILL.md'),resource('references/regression-handoff.md'),
    roleInputs({...mission,stage:'regression'},store),issueUrl(mission),
    merged ? 'Post-merge verification. Test the actual merge commit below, not the PR head.' : 'Formal PR regression.',
    'Run the entire recipe locally, including setup, smoke and cleanup. Execute each requirement verbatim. Use scratch outside the read-only checkout. Report literal output excerpts. Report Blocked for gaps.',
    'For Blocked include blockedPhase in Evidence using runtime, environment, dependencies, build, readiness, fixtures, cleanup or coverage.',
    'Use the measured source SHA for both Head and artifact. packDigest identifies transport only.',
    'Run applicable setup, build, readiness and fixture commands verbatim before checks, then the configured cleanup command. Keep outputs in scratch. A literal expected value must match a complete output line after trimming. Never interpret descriptive prose as a command. Use exit 0 for exit-only checks. Block when a phase cannot be verified.',
    JSON.stringify(settings.recipe),'PR: '+mission.delivery.at(-1).pr,'Session: '+owner,
    'Measured identity: '+JSON.stringify(execution)].join('\n\n')
}

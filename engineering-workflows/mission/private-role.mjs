import {parseRegressionEvidence} from './regression.mjs'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,realpathSync} from 'node:fs'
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
  docker(['run','-d',...providerOptions(config),'--entrypoint','sleep','--name',reader,config.piImage,'infinity'])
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
  const space=workspace(ctx.config.image)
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
  const {mission,approval,base}=ctx
  receipt.operation='parse implementation handoff'
  const {sha,tests}=JSON.parse(output)
  receipt.operation='validate clean candidate and ancestry'
  const pack=space.exportCandidate(sha,head,branch)
  const results=verify(ctx,pack,sha,branch,tests,receipt)
  receipt.operation="save candidate checkpoint"
  ctx.guard()
  checkpoint(root,sha,pack,{...receipt,base,results})
  const previous=mission.candidates.at(-1)
  const document=[issueUrl(mission),'**Target:** '+mission.repository,'**Approved plan:** '+approval.approved,
    '**Branch:** '+branch,'**Worktree:** '+root,'**Candidate commit:** '+sha,
    '## Verification',JSON.stringify(results)]
  if (previous) document.push('## Repair details',previous.sha+' '+repairEvidence(previous))
  return [previous?'repair':'candidate',document.join('\n')]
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
      prior.approval.digest===approval.digest && prior.executionId===settings.executionId &&
      prior.deliveryId===settings.deliveryId && prior.result===result && prior.revokedAt,
      'Saved result does not match this mission.')
    if (write) snapshot(root,field(document,'Candidate commit'))
    ctx.guard()
    return [kind,document]
  }
  const previous=mission.candidates.at(-1)
  const head=previous?.sha ?? base
  const space=createWorkspace(config.image)
  const receipt={owner,revision,stage:mission.stage,role,head,branch,approval,base,volume:space.volume,
    workspaceMode:'private',workspaceReason:'The role uses its own Git database and writable volume.',
    executionId:settings.executionId,deliveryId:settings.deliveryId,startedAt:new Date().toISOString()}
  requireInput(publish(root,owner+'.json',JSON.stringify(receipt)),'Attempt already claimed.')
  try {
    receipt.operation='restore private workspace'
    const pack=previous?snapshot(root,head):basePack(mission.ready.checkout,base)
    space.initialize(pack,head,branch)
    receipt.operation='prepare role inputs and validate approval'
    const prompt=promptFor(ctx,role,branch,head)
    ctx.guard()
    let output
    try {
      receipt.operation='verify workspace access'
      space.start(write)
      receipt.operation='run '+role+' session and inspect output'
      output=await launch(ctx,space,role,prompt,receipt)
    } finally { teardown(space,receipt) }
    receipt.operation='validate '+role+' handoff'
    receipt.outputDigest=digest(output)
    ctx.guard()
    if (!write) {
      requireInput(field(output,'Candidate')===head,'Review subject differs.')
      if (role==='review') requireInput(field(output,'Base commit')===base,'Review base differs.')
    }
    const payload=write?candidate(ctx,space,output,root,head,branch,receipt):
      [role==='review'?'review':'worker-evidence',output]
    // Only replay handoffs accepted by the controller's current transition contract.
    receipt.operation='validate controller transition'
    record(structuredClone(mission),...payload,store)
    const completed={...receipt,finishedAt:new Date().toISOString()}
    const result=store.saveArtifact('stage-output',payload[1])
    const file=store.saveArtifact('receipt',JSON.stringify({...completed,result}))
    teardown(space,receipt,true)
    receipt.operation='publish recovery result'
    requireInput(publish(root,'result-'+revision+'.json',JSON.stringify({file,kind:payload[0],result})),
      'Private result already exists.')
    return payload
  } catch (error) {
    const exit=Number.isInteger(error.status) ? error.status : null
    receipt.exit=exit
    const advice = receipt.cleanupProvider
      ? 'Confirm removal of '+receipt.cleanupProvider+' and workspace isolation before retrying.'
      : receipt.cleanupVolume ? 'Confirm container removal and volume isolation before retrying.'
      : receipt.results?.some(result=>result.exit!==0) ? 'Inspect the failed check and retained edits before retrying.'
      : 'Check the recorded operation and retained workspace before retrying.'
    const failure=store.saveArtifact('failure-receipt',JSON.stringify({...receipt,failedAt:new Date().toISOString()}))
    throw Object.assign(new Error('Private role stopped.'),{privateAction:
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

export async function summarizePrivateDelivery(ctx, receipt, result, role='pr') {
  const {config,owner,settings,store} = ctx
  const reader = 'ew-private-provider-'+owner
  const requested = settings.models?.[role]
  requireInput(requested?.provider === 'openai-codex','Confirm the authenticated delivery role model.')
  const bytes = readFileSync(store.artifact(receipt))
  docker(['run','-d',...providerOptions(config),'--entrypoint','sleep','--name',reader,config.piImage,'infinity'])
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
    requireInput(field(document,'PR') === result.pr && field(document,'Head') === result.head,
      'PR role handoff differs from the trusted observation.')
    return store.saveArtifact(role,JSON.stringify({receipt,session:owner,modelEvidence,document}))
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
  docker(['run','-d',...providerOptions(config),'--entrypoint','sleep','--name',reader,config.piImage,'infinity'])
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

import { requireNative } from './external-restriction.mjs'
import {githubReadExecutor,runExternalRead} from './recovery-state.mjs'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {existsSync,readFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {checkPlanningEvidence} from './planning-evidence.mjs'
import {providerOptions} from './pi-runtime.mjs'
import {inspectProject} from './project-inspection.mjs'
import {readChoices} from '../.agents/skills/workflow-initiate/scripts/model-settings.mjs'
import {roleSession} from '../builder/role-session.mjs'
import {validatedKind} from '../builder/drive.mjs'
import {cleanupDisposableRole} from './private-workspace.mjs'
import {digest,publish,requireInput} from './store.mjs'
import {field,record} from './transitions.mjs'
import {resolveTicket} from '../builder-project.mjs'
import {sourceRoot} from '../install.mjs'

const imageId = /^sha256:[a-f0-9]{64}$/
export function planningRegistration(config) {
  return typeof config.projectRoot === 'string' && imageId.test(config.image) && imageId.test(config.piImage) &&
    typeof config.authVolume === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(config.authVolume)
}

export function capturePlanningIssue(config, mission, checkout, store, execute) {
  const ticket = resolveTicket(checkout,mission.repository,mission.number,execute)
  if (ticket.id !== config.projectId) throw new Error('Registered repository identity changed.')
  return store.saveArtifact('issue',ticket.url+'\n\n'+ticket.title+'\n\n'+ticket.body)
}

export function planningHandoff(investigating,base,briefName,document,url) {
  const kind = validatedKind({kind:investigating?'brief':'plan',base,briefName},null,document,url)
  if (kind.endsWith('-question')) {
    const question = /^## Question\n+([\s\S]*?)(?:\n## |$)/m.exec(document)?.[1]?.trim()
    throw new Error('Role blocked: '+(question || 'Clarify the project context and retry this role.'))
  }
  return kind
}

export function planningSessionMatches(evidence,cleanupOwners,requested) {
  return cleanupOwners.includes(evidence?.session) && evidence.roleChoice===digest(JSON.stringify(requested))
}

export async function planStage(config, mission, store, owner, revision, cleanupOwners = [], owns = () => true) {
  requireNative(mission,store)
  if (!['preparation','investigation','planning'].includes(mission.stage)) throw new Error('Planning stops for human approval.')
  if (mission.approvalGrants?.plan || mission.approvalGrants?.problem) throw new Error('Select manual plan approval in the isolated registration.')
  for (const prior of cleanupOwners) cleanupDisposableRole(prior)
  const execute = owner && githubReadExecutor(execFileSync,(operation,read,label)=>{
    requireInput(owns(),'The registered planning owner changed.')
    return runExternalRead(store,[mission.projectId,mission.startedRevision,revision,mission.stage,operation],
      config.externalRetry,read,Date.now,label)
  })
  const ready = mission.stage === 'preparation' ? null : readFileSync(store.artifact(mission.ready.file),'utf8')
  const inspection = inspectProject(config,{execute:execute || undefined,missionBase:ready === null ? 'upstream' : field(ready,'Starting commit')})
  const gaps = [...inspection.knowledge.missing,...inspection.execution.missing]
  const choices = readChoices(inspection.registration.checkout)
  for (const role of ['investigate','plan']) {
    if (choices?.[role]?.provider !== 'openai-codex') gaps.push({input:role+' model', action:'Confirm the OpenAI Codex model selection in the dedicated registration.'})
  }
  if (gaps.length) throw new Error(gaps.map(gap => [gap.input,gap.action,gap.observed].filter(Boolean).join(' ')).join('\n'))
  const checkout = inspection.registration.checkout
  const url = 'https://github.com/' + mission.repository + '/issues/' + mission.number
  const base = inspection.baseCommit
  if (mission.stage === 'preparation') {
    const issue = capturePlanningIssue(config,mission,checkout,store,execute || undefined)
    return ['ready',url+'\n**Issue snapshot:** '+issue+'\n**Checkout:** '+checkout+'\n**Base branch:** '+inspection.observedDefaultBranch+'\n**Starting commit:** '+base+'\n## Readiness\nVerified registered planning inputs.']
  }
  const issueFile = ready.includes('**Issue snapshot:**') ? field(ready,'Issue snapshot') : capturePlanningIssue(config,mission,checkout,store,execute || undefined)
  const issue = readFileSync(store.artifact(issueFile),'utf8')
  const investigating = mission.stage === 'investigation'
  const role = investigating ? 'investigate' : 'plan'
  const requested = choices[role]
  if (requested?.provider !== 'openai-codex') throw new Error('Configure the OpenAI Codex model for '+role+'.')
  const pin = config.packRevision
  const runtimeDigest = digest(JSON.stringify([config.image,config.piImage,config.authVolume]))
  const skill = 'engineering-workflows/.agents/skills/'
  const pinned = relative => execFileSync('git',['-C',sourceRoot,'show',pin+':'+skill+relative],{encoding:'utf8'})
  const brief = investigating ? '' : readFileSync(store.artifact(mission.brief),'utf8')
  if (!investigating && mission.brief !== 'brief-'+digest(brief)+'.md') throw new Error('Investigation handoff digest differs.')
  const rolePath = 'workflow-'+role+'/'
  const guardPath = 'workflow-initiate/references/models.md'
  const guard = pinned(guardPath)
  const prompt = [pinned(rolePath+'SKILL.md'), 'Pinned '+guardPath+' (role entry guard):\n'+guard,
    pinned(rolePath+'references/'+(investigating?'investigation-brief':'implementation-plan')+'.md'),
    'Return the completed Markdown document or BLOCKED with the reason. Inspect /workspace read-only. Base '+base,
    'Use the exact template headings and labels. Return only Markdown, without a surrounding code fence.',
    investigating ? 'Under ## Verified findings start each finding with "- **Finding:** " followed by "  - **Evidence:** ". Include the full base SHA in Repository context.'
      : 'Include **Required unit tests:** with a JSON array of exact shell commands under Verification. The checkout is read-only at /workspace and networking is disabled. Use temporary paths for output and caches. Use [] only when no unit tests apply. Under ## Mission and evidence cite the exact brief filename. In ## Human approval include one line exactly "**Decision:** Pending".',
    'For every verified finding, write exactly one Evidence line. After **Evidence:** use exactly file `path` lines 1-3 (substitute real repository-relative path and lines), or observation N, exit X, output "exact excerpt" using an Observation number returned by your tool. Put all explanation in Finding or Planning impact.',
    'Verified GitHub issue snapshot (live at preparation):\n'+issue,readFileSync(store.artifact(mission.file),'utf8'),mission.brief ?? '',brief].join('\n\n')
  const planned = owner && 'planning-'+mission.startedRevision+'-'+revision+'.json'
  if (planned && existsSync(join(store.root,planned))) {
    const saved = JSON.parse(readFileSync(join(store.root,planned),'utf8'))
    const document = readFileSync(store.artifact(saved.output),'utf8')
    const evidence = JSON.parse(readFileSync(store.artifact(saved.receipt),'utf8'))
    requireInput(planningSessionMatches(evidence,cleanupOwners,requested) &&
      evidence.base===base && evidence.pin===pin && evidence.runtimeDigest===runtimeDigest && evidence.role===role &&
      evidence.issueFile===issueFile && evidence.guardDigest===digest(guard) &&
      evidence.inputBrief===(mission.brief ?? null) && evidence.outputDigest===digest(document) &&
      ['brief','plan'].includes(saved.kind) &&
      planningHandoff(investigating,base,mission.brief,document,url)===saved.kind,
      'The saved planning result does not match the current mission.')
    try {
      if (saved.kind === 'plan') field(document,'Required unit tests')
      record(structuredClone(mission),saved.kind,document,store)
    } catch (error) {
      // Keep the evidence but allow a new planning session on explicit retry.
      if (owns()) renameSync(join(store.root,planned),join(store.root,planned+'.rejected-'+randomUUID()))
      throw error
    }
    return [saved.kind,document]
  }
  const session = owner ?? randomUUID()
  const prefix = 'ew-pi-'+session
  const reader = prefix+'-provider', workspace = prefix+'-workspace'
  const docker = (args, input) => execFileSync('docker',args,{input,stdio:['pipe','pipe','pipe'],timeout:120000})
  const remove = []
  const labels = owner ? ['--label','ew.disposable-owner='+owner] : []
  try {
    const volume = docker(['volume','create',...labels,prefix]).toString().trim()
    remove.push(['volume','rm',volume])
    const archive = execFileSync('git',['-C',checkout,'archive',base],{maxBuffer:256*1024*1024})
    docker(['run','--rm','-i',...labels,'--pull=never','--network=none','--user','0:0','--entrypoint','tar','-v',volume+':/snapshot',config.image,'-xf','-','-C','/snapshot'],archive)
    docker(['run','-d',...labels,'--pull=never','--read-only','--network=none','--user','65534:65534','--cap-drop=ALL','--security-opt=no-new-privileges','-w','/workspace','-v',volume+':/workspace:ro','--entrypoint','sleep','--name',workspace,config.image,'infinity'])
    remove.push(['rm','-f',workspace])
    docker(['run','-d',...labels,...providerOptions(config),'-e','EW_CREDENTIAL_CANARY='+session,'--entrypoint','sleep','--name',reader,config.piImage,'infinity'])
    remove.push(['rm','-f',reader])
    const staging = stageProvider(docker,reader)
    docker(['exec',workspace,'sh','-ec','test -r /workspace && test ! -w /workspace && test ! -e /var/run/docker.sock && test ! -e /tmp/agent/auth.json && test -z "$EW_CREDENTIAL_CANARY" && ! touch /workspace/.ew-write-check 2>/dev/null'])
    const started = Date.now()
    const observations = []
    const result = await roleSession(reader,staging,prompt,workspace,session,role,requested,undefined,investigating ? observations : undefined)
    const evidence = {session,reader,workspace,base,pin,runtimeDigest,roleChoice:digest(JSON.stringify(requested)),started,finished:Date.now(),role,
      issueFile,guardDigest:digest(guard),outputDigest:digest(result.result),model:result.modelEvidence,inputBrief:mission.brief ?? null}
    let kind
    try {
      kind = planningHandoff(investigating,base,mission.brief,result.result,url)
      if (kind === 'plan') field(result.result,'Required unit tests')
      record(structuredClone(mission),kind,result.result,store)
      if (kind === 'brief') checkPlanningEvidence(result.result,path =>
        execFileSync('git',['-C',checkout,'cat-file','blob',base+':'+path],{encoding:'utf8',stdio:['ignore','pipe','ignore']}),observations)
    } catch (error) {
      const rejected = store.saveArtifact('rejected-handoff',result.result)
      const receipt = store.saveArtifact('receipt',JSON.stringify({...evidence,rejected}))
      const failure = new Error(error.message+' See '+receipt+'.')
      failure.roleBlocked = /^Role blocked:/.test(error.message)
      throw failure
    }
    const receipt = store.saveArtifact('receipt',JSON.stringify(evidence))
    if (planned) {
      const output = store.saveArtifact('stage-output',result.result)
      requireInput(publish(store.root,planned,JSON.stringify({receipt,output,kind})),'Planning result already recorded.')
    }
    return [kind,result.result]
  } finally {
    for (const args of remove.reverse()) docker(args)
  }
}

export function stageProvider(docker,reader) {
  const staging = '/tmp/ew-pack'
  docker(['exec',reader,'mkdir','-p',staging+'/builder',staging+'/.agents/skills/workflow-initiate/scripts'])
  for (const path of ['builder/pi-session.mjs','builder/pi-model.mjs','builder/workspace-tool.mjs','.agents/skills/workflow-initiate/scripts/model-preferences.mjs'])
    docker(['cp',fileURLToPath(new URL('../'+path,import.meta.url)),reader+':'+staging+'/'+path])
  return staging
}

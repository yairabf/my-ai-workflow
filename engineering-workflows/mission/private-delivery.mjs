import { requireNative } from './external-restriction.mjs'
import {ExternalRecovery,runExternalRead,readRecovery} from './recovery-state.mjs'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {digest,InputError,publish,requireInput} from './store.mjs'
import {field} from './transitions.mjs'
import {snapshot} from './private-workspace.mjs'
import {publishCandidate} from '../builder/delivery.mjs'
import {checkEvidence,currentRequiredChecks} from '../builder/check-evidence.mjs'
import {observeDeliveryAdvisory} from '../builder/advisory.mjs'
import {deliveryEligibility} from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'

const deliveryIdentityQuery = `query($owner:String!,$repo:String!,$number:Int!,$base:String!,$head:String!){
  viewer { login }
  repository(owner:$owner,name:$repo) {
    databaseId viewerPermission
    base:ref(qualifiedName:$base) { target { oid } }
    head:ref(qualifiedName:$head) { target { oid } }
    pullRequest(number:$number) {
      url state baseRefName headRefName headRefOid
      headRepositoryOwner { login }
      headRepository { name databaseId }
    }
  }
}`

export function publicationEnvironment() {
  const allowed = /^(PATH|HOME|USERPROFILE|SYSTEMROOT|TMP|TEMP|GH_CONFIG_DIR|GH_TOKEN|GITHUB_TOKEN|SSL_CERT_FILE)$/i
  return {...Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.test(name))),
    GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_GLOBAL:process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_NO_REPLACE_OBJECTS:'1', GH_NO_UPDATE_NOTIFIER:'1'}
}

// Settings may be reconfirmed after publication. Only a read-only refresh of
// the same previously authorized destination may cross a delivery revision.
function publishedSubject(ctx,saved,candidate) {
  const {mission,settings,store} = ctx
  const prior = mission.delivery.at(-1)
  if (!prior?.receipt || prior.head !== candidate.sha || prior.changed) return false
  const receipt = JSON.parse(readFileSync(store.artifact(prior.receipt),'utf8'))
  return receipt.candidate === candidate.sha && receipt.pr === prior.pr &&
    receipt.privateBranch === candidate.branch && receipt.base === saved.base &&
    receipt.plan === ctx.approval.digest && receipt.projectId === mission.projectId &&
    receipt.repository === mission.repository && receipt.start === mission.startedRevision &&
    receipt.issue === mission.number && receipt.baseBranch === mission.ready.base &&
    receipt.account === settings.settings.account && receipt.publicationPolicy === saved.deliveryId
}

export function publicationView(ctx,refresh=false) {
  requireNative(ctx.mission,ctx.store)
  const {mission,revision,store,base,settings,approval} = ctx
  const candidate = mission.candidates.at(-1)
  const review = candidate?.reviews.at(-1)
  const key = [mission.projectId,mission.number,mission.startedRevision].join('-')
  const root = join(store.root,'private-'+key)
  const branch = 'workflow/issue-'+mission.number
  const privateBranch = 'mission/'+key
  requireInput(settings.deliveryConfirmed && settings.settings && !deliveryEligibility(mission,settings.settings) && settings.recipe,
    'Confirm trusted delivery settings and the regression recipe in Initiate.')
  requireInput(candidate?.branch === privateBranch && candidate.worktree === root && review?.verdict === 'Pass',
    'Restore the independently reviewed private candidate.')
  const pack = snapshot(root,candidate.sha)
  const saved = JSON.parse(readFileSync(join(root,candidate.sha+'.json'),'utf8'))
  requireInput(saved.revokedAt && saved.base === base && saved.branch === privateBranch &&
    saved.approval?.digest === approval.digest &&
    (saved.deliveryId === settings.deliveryId || refresh && publishedSubject(ctx,saved,candidate)) &&
    Array.isArray(saved.results) && saved.results.length &&
    saved.results.every(result => result.sha === candidate.sha && result.exit === 0),
    'Restore the matching revoked candidate and passing verification checkpoint.')
  const identity = {projectId:mission.projectId, repository:mission.repository, issue:mission.number,
    start:mission.startedRevision, revision, plan:approval.digest, candidate:candidate.sha, privateBranch,
    branch, base, baseBranch:mission.ready.base, account:settings.settings.account,
    publicationPolicy:saved.deliveryId, policy:settings.deliveryId, recipe:settings.recipe.revision}
  const view = {...mission,candidates:mission.candidates.map(item => ({...item,branch}))}
  return {pack,identity,view}
}

// A session may finish before the final live refresh. Publish its validated
// output before provider teardown, then reconstruct the content-addressed
// handoff even if the controller stopped before advancing the mission.
export async function deliveryHandoff(ctx,role,input,launch) {
  requireNative(ctx.mission,ctx.store)
  const {store,mission,revision,approval,settings,owner}=ctx
  const subject=digest(JSON.stringify([role,mission.projectId,mission.repository,mission.number,
    mission.startedRevision,revision,mission.stage,approval,ctx.config?.packRevision,
    settings.executionId,settings.deliveryId,settings.models?.[role],input]))
  const name='delivery-session-'+subject+'.json'
  const path=join(store.root,name)
  const pr=role==='pr'
  const target=pr ? input : input.summary
  const validate=document=>requireInput(typeof document==='string' && field(document,'PR')===target.pr &&
    field(document,'Head')===(pr ? input.candidate : target.head),'Delivery role handoff differs from the trusted observation.')
  const receiptFor=(session,observedAt)=>JSON.stringify({...input,session,...(pr && {owner:session,observedAt})})
  if (!existsSync(path)) {
    const observedAt=new Date().toISOString()
    const receipt=store.saveArtifact(pr?'delivery-receipt':'completion-input',receiptFor(owner,observedAt))
    await launch(receipt,(document,modelEvidence)=>{
      validate(document)
      const output=JSON.stringify({receipt,session:owner,modelEvidence,document})
      requireInput(publish(store.root,name,JSON.stringify({subject,owner,observedAt,output,hash:digest(output)})),
        'Delivery session already recorded. Refresh the mission.')
    })
  }
  const saved=JSON.parse(readFileSync(path,'utf8'))
  requireInput(saved.subject===subject && saved.owner && typeof saved.output==='string' &&
    digest(saved.output)===saved.hash,'Restore the saved delivery session.')
  const {receipt,session,document}=JSON.parse(saved.output)
  requireInput(session===saved.owner && readFileSync(store.artifact(receipt),'utf8')===receiptFor(session,saved.observedAt),
    'Restore the matching delivery session receipt.')
  validate(document)
  return {receipt,handoff:store.saveArtifact(role,saved.output)}
}

export async function runPrivateDelivery(ctx, summarize, execute = execFileSync, onCurrent) {
  requireNative(ctx.mission,ctx.store)
  const {store,guard,settings,owner,mission} = ctx
  let cwd
  const preflight = 'validate the publication settings and retained private candidate'
  let operation = preflight
  try {
    const {pack,identity,view} = publicationView(ctx,Boolean(onCurrent))
    const env = publicationEnvironment()
    cwd = mkdtempSync(join(tmpdir(),'ew-private-delivery-'))
    const run = (bin,args,input) => execute(bin,args,{cwd,env,input,encoding:'utf8',
      stdio:['pipe','pipe','pipe'],timeout:120000,maxBuffer:32*1024*1024}).trim()
    const git = (...args) => run('git',args)
    const gh = (...args) => run('gh',args)
    const api = 'repos/'+identity.repository
    const observePR = url => JSON.parse(gh('pr','view',url,'--json',
      'url,state,headRefOid,headRefName,headRepositoryOwner,headRepository,baseRefName,statusCheckRollup'))
    function authorize() {
      guard()
      const account = gh('api','user','--jq','.login')
      const repo = JSON.parse(gh('api',api))
      requireInput(account === settings.settings.account && repo.id === identity.projectId &&
        repo.full_name?.toLowerCase() === identity.repository && repo.permissions?.push === true &&
        repo.default_branch === identity.baseBranch,'Confirm the registered publication account and repository.')
      return repo
    }
    let liveBase
    function observeBase() {
      const ref = JSON.parse(gh('api',api+'/branches/'+encodeURIComponent(identity.baseBranch)))
      const head = ref.commit?.sha
      requireInput(ref.name === identity.baseBranch && /^[a-f0-9]{40}$/.test(head ?? ''),
        'Cannot verify the current base branch.')
      if (head !== identity.base) {
        const comparison = JSON.parse(gh('api',api+'/compare/'+identity.base+'...'+head))
        requireInput(comparison.status === 'ahead' && comparison.merge_base_commit?.sha === identity.base,
          'The live base no longer descends from the reviewed base. Inspect the branch before resuming.')
      }
      return head
    }
    operation = 'verify the configured publication account and repository'
    authorize()
    liveBase = observeBase()
    operation = 'restore the reviewed candidate in the trusted publisher'
    git('init','--bare','-q','.')
    run('git',['index-pack','--stdin','--strict'],pack)
    requireInput(git('rev-parse','--verify',identity.candidate+'^{commit}') === identity.candidate,
      'The retained pack does not contain the reviewed commit.')
    git('merge-base','--is-ancestor',identity.base,identity.candidate)
    git('update-ref','HEAD',identity.candidate)
    const bundle = join(cwd,'candidate.bundle')
    git('bundle','create',bundle,'HEAD')
    const ref = 'refs/heads/'+identity.branch
    function verifyRemote() {
      const observed = git('-c','credential.helper=!gh auth git-credential','ls-remote','--refs',
        'https://github.com/'+identity.repository+'.git',ref)
      requireInput(observed === identity.candidate+'\t'+ref,'The published remote ref differs from the reviewed candidate.')
    }
    const reconciliation = label=>[identity.projectId,identity.start,identity.revision,mission.stage,
      digest(JSON.stringify([label,identity.branch,identity.candidate]))]
    const trusted = {
      env,policy:settings.settings,
      execute(bin,args,options) {
        try { return execute(bin,args,{...options,timeout:120000,maxBuffer:32*1024*1024}) }
        catch (error) {
          const label=bin==='git' && args.includes('push') ? 'reconcile_push' :
            bin==='gh' && args[0]==='pr' && args[1]==='create' ? 'reconcile_pr' : null
          if (!label || error instanceof ExternalRecovery || error.code==='ENOENT') throw error
          // The mutation already has an immutable intent. Schedule observation
          // only. The next tick starts with the PR list and leased ref checks.
          runExternalRead(store,reconciliation(label),ctx.config?.externalRetry,()=>{ throw error },Date.now,label)
        }
      },
      beforeWrite(effect, old) {
        requireInput(!onCurrent,'Publication changed. Reconcile the reviewed PR before continuing.')
        authorize()
        requireInput(observeBase() === liveBase,'The base moved during publication. Refresh delivery.')
        operation = effect === 'create-pr' ? 'reconcile or create the authorized PR' : 'reconcile or publish the authorized ref'
        if (effect === 'create-pr') {
          verifyRemote()
          requireInput(!trusted.listPRs(gh,identity.branch,'url').length,
            'A matching PR appeared during publication. Refresh before creating another.')
        }
        if (effect === 'push' && old) {
          const previous = mission.delivery.at(-1)
          const live = observePR(previous.pr)
          requireInput(live.url.toLowerCase() === previous.pr.toLowerCase(),
            'The repair PR differs from the saved publication.')
          trusted.verifyPR(live,identity.branch,old)
        }
        guard()
        const intent = JSON.stringify({projectId:identity.projectId,repository:identity.repository,
          issue:identity.issue,start:identity.start,base:identity.base,baseBranch:identity.baseBranch,
          privateBranch:identity.privateBranch,branch:identity.branch,head:identity.candidate,operation:effect,old})
        const receipt = JSON.stringify({...identity,owner,account:settings.settings.account,
          operation:effect,old,recordedAt:new Date().toISOString()})
        const journal = 'publication-'+digest(intent)
        const first = publish(store.root,journal+'.json',receipt)
        if (!first && effect === 'push') {
          // The publisher already reconciled the ref. The same atomic lease
          // still prevents replacing any unexpected remote value.
          requireInput(publish(store.root,journal+'-'+owner+'.json',receipt),
            'This attempt has already requested publication. Refresh the remote branch.')
        } else {
          requireInput(first,
            'A PR creation response is uncertain. Inspect the remote branch and matching PR before another write.')
        }
      },
      listPRs(read,branch,fields) {
        const owner = identity.repository.split('/')[0]
        const endpoint = api+'/pulls?state=all&per_page=100&head='+encodeURIComponent(owner+':'+branch)
        const pages = JSON.parse(read('api','--paginate','--slurp',endpoint))
        requireInput(Array.isArray(pages) && pages.length && pages.every(Array.isArray),
          'Cannot confirm all matching pull requests.')
        const listed = pages.flat()
        requireInput(listed.every(pr => Number.isSafeInteger(pr?.number) && pr.number > 0 &&
          pr.head?.ref === branch && Number.isSafeInteger(pr.head?.repo?.id)),
          'Cannot confirm all matching pull request identities.')
        return listed.filter(pr => pr.head.repo.id === identity.projectId).map(pr => {
          requireInput(pr.base?.repo?.id === identity.projectId && pr.base.ref === identity.baseBranch,
            'A matching publication branch has an unexpected PR target.')
          return JSON.parse(read('pr','view',String(pr.number),'-R',identity.repository,'--json',fields))
        })
      },
      verifyPR(pr,branch,expected = identity.candidate) {
        const url = new URL(pr.url)
        const [,repository,number] = /^\/([\w.-]+\/[\w.-]+)\/pull\/([1-9][0-9]*)$/.exec(url.pathname) ?? []
        requireInput(pr.state === 'OPEN' && pr.headRefOid === expected &&
          pr.headRefName === branch && pr.baseRefName === identity.baseBranch &&
          (pr.headRepositoryOwner?.login+'/'+pr.headRepository?.name).toLowerCase() === identity.repository &&
          url.origin === 'https://github.com' && !url.username && !url.password && !url.search && !url.hash &&
          repository?.toLowerCase() === identity.repository && number,
          'PR identity, target or reviewed head changed. Inspect publication before resuming.')
      },
    }
    operation = 'reconcile the publication and observe current CI and review results'
    function confirmObservation(observation) {
      const mode = settings.settings.review
      const advisory = observeDeliveryAdvisory(gh,identity.repository,observation.pr,observation.head,observation.checks,mode)
      requireInput(advisory?.fingerprint === observation.advisoryEvidence?.fingerprint,
        'Advisory evidence changed during the final evidence refresh.')
      const host = currentRequiredChecks(gh,identity.repository,observation.pr,identity.branch,identity.baseBranch)
      requireInput(host.policyDigest === observation.hostPolicyDigest,
        'The host policy changed during the final evidence refresh.')
      const latest = observePR(observation.pr)
      trusted.verifyPR(latest,identity.branch)
      requireInput(latest.url.toLowerCase() === observation.pr.toLowerCase() &&
        checkEvidence(observation.head,latest.statusCheckRollup,host.checks,settings.settings,mode !== 'skip') ===
        checkEvidence(observation.head,observation.checks,observation.required,settings.settings,mode !== 'skip'),
        'The PR checks changed during the final evidence refresh.')
      const [repoOwner,repoName] = identity.repository.split('/')
      const response = JSON.parse(gh('api','graphql','-f','query='+deliveryIdentityQuery,
        '-f','owner='+repoOwner,'-f','repo='+repoName,'-F','number='+Number(observation.pr.split('/').at(-1)),
        '-f','base=refs/heads/'+identity.baseBranch,'-f','head='+ref))
      const repo = response.data?.repository
      requireInput(!response.errors?.length && response.data?.viewer?.login === settings.settings.account &&
        repo?.databaseId === identity.projectId && ['WRITE','MAINTAIN','ADMIN'].includes(repo.viewerPermission),
        'Confirm the registered publication account and repository.')
      requireInput(repo.base?.target?.oid === liveBase,'The base changed during the final evidence refresh.')
      requireInput(repo.head?.target?.oid === identity.candidate &&
        repo.pullRequest?.headRepository?.databaseId === identity.projectId &&
        repo.pullRequest.url?.toLowerCase() === observation.pr.toLowerCase(),
        'The published branch or PR changed during the final evidence refresh.')
      trusted.verifyPR(repo.pullRequest,identity.branch)
    }
    const result = publishCandidate(view,store,bundle,undefined,trusted)
    authorize()
    verifyRemote()
    requireInput(observeBase() === liveBase,'The base changed during delivery evidence refresh.')
    requireInput(result.pr && result.head === identity.candidate,'No verified delivery subject is available.')
    for (const label of ['reconcile_push','reconcile_pr']) {
      const scope=reconciliation(label)
      const last=readRecovery(store,scope).events.at(-1)
      if (last && last.outcome!=='succeeded')
        runExternalRead(store,scope,ctx.config?.externalRetry,()=>true,Date.now,label)
    }
    if (result.infrastructure) {
      const scope = [identity.projectId,identity.start,identity.revision,mission.stage,digest('ci_infrastructure')]
      runExternalRead(store,scope,ctx.config?.externalRetry,()=>{
        throw new Error('The required CI infrastructure is still unavailable.')
      },Date.now,'ci_infrastructure',()=>({reason:'ci_infrastructure',transient:true}))
    }
    const prior = mission.delivery.at(-1)
    if (prior?.receipt && prior.observation && prior.file !== mission.repairRefresh?.observation) {
      const saved = JSON.parse(readFileSync(store.artifact(prior.receipt),'utf8'))
      if (saved.review === mission.candidates.at(-1).reviews.at(-1).file && saved.candidate === identity.candidate && saved.liveBase === liveBase &&
          saved.plan === identity.plan && saved.policy === identity.policy && saved.recipe === identity.recipe &&
          readFileSync(store.artifact(prior.observation),'utf8') === result.document) {
        operation = 'reconfirm unchanged delivery evidence'
        confirmObservation(result)
        if (onCurrent) {
          guard()
          return onCurrent({pack,identity,liveBase,gh,result,authorize})
        }
        return null
      }
    }
    operation = 'verify the isolated PR handoff and refresh the live evidence'
    const {receipt,handoff} = await deliveryHandoff(ctx,'pr',{...identity,role:'pr',
      liveBase,pr:result.pr,checks:result.checks,required:result.required,
      hostPolicyDigest:result.hostPolicyDigest,advisory:result.advisory,
      advisoryEvidence:result.advisoryEvidence,review:mission.candidates.at(-1).reviews.at(-1).file,
      outcome:result.outcome,reason:result.reason,ciRepairLimit:settings.settings.ci.repairLimit,failure:result.failure,evidence:store.saveArtifact('delivery-observation',result.document)},
    (file,save)=>summarize(file,result,save))
    authorize()
    verifyRemote()
    requireInput(observeBase() === liveBase,'The base changed during the PR handoff. Refresh delivery.')
    const fresh = publishCandidate(view,store,bundle,undefined,{...trusted,
      beforeWrite() { throw new Error('Publication changed during the PR handoff. Refresh delivery.') }})
    requireInput(fresh.document === result.document,'PR evidence changed during the role handoff. Refresh delivery.')
    confirmObservation(fresh)
    return [result.kind,result.document+'\n\n**Trusted delivery receipt:** '+receipt+'\n**PR role handoff:** '+handoff]
  } catch (error) {
    const reason = error instanceof InputError ? error.message : operation === preflight
      ? 'Check the retained candidate snapshot and verification checkpoint.'
      : 'Inspect the live ref, PR, and current delivery evidence.'
    throw Object.assign(error,{privateAction:'Could not '+operation+'. '+reason})
  } finally {
    if (cwd) rmSync(cwd,{recursive:true,force:true})
  }
}

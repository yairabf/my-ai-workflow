import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {confirmedConnection,deliveryEligibility,readDeliverySettings} from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import {emptyUpstream,validateRegisteredCheckout} from './project-registration.mjs'
import {InputError} from './store.mjs'

const invalid = message => new InputError(message,'invalid_input')
const sha = value => /^[0-9a-f]{40}$/.test(value)
const digest = text => createHash('sha256').update(text).digest('hex')

export function proposalFor(config,registration,base,revision,source,files,originals = {}) {
  const ref = 'refs/remotes/origin/'+base
  const git = (...args) => execFileSync('git',['-C',registration.checkout,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
  let baseCommit
  try { baseCommit = git('rev-parse','--verify',ref+'^{commit}') }
  catch { baseCommit = null }
  const empty = baseCommit === null && emptyUpstream(config.repository,registration.checkout)
  const target = {empty,repository:config.repository,projectId:config.projectId,base,baseCommit,revision,source,files,originals}
  const fingerprint = digest(JSON.stringify(target))
  return {...target,digest:fingerprint,branch:'initialization/'+fingerprint,
    diff:Object.entries(files).map(([path,body]) => {
      const lines = body.replace(/\n$/,'').split('\n')
      const old = originals[path]?.replace(/\n$/,'').split('\n') ?? []
      return '--- '+(old.length ? 'a/'+path : '/dev/null')+'\n+++ b/'+path+'\n@@ -'+(old.length ? '1,'+old.length : '0,0')+
        ' +1,'+lines.length+' @@\n'+[...old.map(line => '-'+line),...lines.map(line => '+'+line)].join('\n')+'\n'
    }).join('')}
}

function github(checkout,method,path,body) {
  try {
    const args = ['api','--hostname','github.com','--method',method,path]
    if (body) args.push('--input','-')
    return JSON.parse(execFileSync('gh',args,{cwd:checkout,encoding:'utf8',input:body && JSON.stringify(body),stdio:['pipe','pipe','pipe']}))
  } catch (error) {
    if (method === 'GET' && /\(HTTP 404\)/.test(error.stderr ?? '')) return null
    throw invalid('GitHub could not confirm '+method+' '+path+'. Inspect the current proposal and retry.')
  }
}

export function publicationStatus(config,registration,proposal,pr,api = github) {
  const pull = api(registration.checkout,'GET','repos/'+config.repository+'/pulls/'+pr.number)
  if (pull?.number !== pr.number || pull.head?.sha !== pr.head || pull.base?.ref !== proposal.base ||
      pull.head?.repo?.id !== config.projectId || pull.base?.repo?.id !== config.projectId)
    throw invalid('The initialization PR differs from the approved proposal. Inspect the linked PR before continuing.')
  if (pull.state === 'open') return {stage:'review',pr}
  if (pull.state !== 'closed') throw invalid('Cannot confirm the initialization PR state. Inspect the linked PR and retry.')
  if (pull.merged_at) return {stage:'merged',pr,action:'Refresh the checkout from the default branch and inspect initialization again.'}
  return {stage:'closed',pr,action:'The initialization PR was closed without merging. Reopen the linked PR to resume review.'}
}

export function publishProposal(config,registration,proposal,authorize,api = github) {
  const {checkout} = registration
  const {base,baseCommit,branch,files} = proposal
  const repository = 'repos/'+config.repository
  const read = path => api(checkout,'GET',repository+path)
  function guard() {
    authorize()
    if (validateRegisteredCheckout(config,registration) !== base) throw invalid('Default branch changed. Inspect a fresh preview.')
    const settings = readDeliverySettings(checkout)
    if (!settings || deliveryEligibility({repository:config.repository,ready:{base}},settings) || !confirmedConnection(checkout,settings))
      throw invalid('Confirm the authorized delivery account and destination during Initiate.')
    if (!baseCommit || read('/git/ref/heads/'+encodeURIComponent(base))?.object?.sha !== baseCommit)
      throw invalid('Fetch the current default branch and inspect a fresh preview. An empty repository requires an operator-approved initial base.')
  }
  const post = (path,body) => { guard(); return api(checkout,'POST',repository+path,body) }
  guard()
  const owner = config.repository.split('/')[0]
  const pulls = () => read('/pulls?state=all&head='+encodeURIComponent(owner+':'+branch)+'&base='+encodeURIComponent(base))
  const commit = read('/git/commits/'+baseCommit)
  if (!sha(commit?.tree?.sha)) throw invalid('Cannot verify the base tree.')
  const tree = read('/git/trees/'+commit.tree.sha+'?recursive=1')
  if (!Array.isArray(tree?.tree) || tree.truncated) throw invalid('Cannot verify all proposed paths on the base.')
  for (const path of Object.keys(files)) {
    const before = proposal.originals?.[path]
    const file = tree.tree.find(entry => entry.path === path)
    const expected = before === undefined ? undefined : createHash('sha1').update('blob '+Buffer.byteLength(before)+'\0'+before).digest('hex')
    if (file?.sha !== expected || file && file.mode !== '100644' || tree.tree.some(entry => path.startsWith(entry.path+'/') && entry.type !== 'tree'))
      throw invalid('The remote base already contains a conflicting path: '+path+'. Refresh the checkout and preview.')
  }
  const entries = Object.entries(files).map(([path,content]) => ({path,mode:'100644',type:'blob',content}))
  const expectedTree = post('/git/trees',{base_tree:commit.tree.sha,tree:entries}).sha
  if (!sha(expectedTree)) throw invalid('Cannot verify the proposed tree.')
  const ref = () => read('/git/ref/heads/'+encodeURIComponent(branch))
  let head = ref()?.object?.sha
  if (!head) {
    const candidate = post('/git/commits',{message:'Prepare project initialization',tree:expectedTree,parents:[baseCommit]}).sha
    if (!sha(candidate)) throw invalid('Cannot verify the initialization commit.')
    try { post('/git/refs',{ref:'refs/heads/'+branch,sha:candidate}) } catch (error) { if (!ref()) throw error }
    head = ref()?.object?.sha
  }
  function verifyHead() {
    const actual = sha(head) && read('/git/commits/'+head)
    if (actual?.tree?.sha !== expectedTree || actual.parents?.length !== 1 || actual.parents[0].sha !== baseCommit || ref()?.object?.sha !== head)
      throw invalid('The initialization branch differs from the approved proposal. Inspect it before retrying.')
  }
  verifyHead()
  const receipt = pr => {
    if (pr?.head?.sha !== head || pr.base?.ref !== base || pr.head?.repo?.id !== config.projectId || pr.base.repo?.id !== config.projectId ||
        !Number.isSafeInteger(pr.number)) throw invalid('The initialization PR differs from the approved proposal.')
    return {number:pr.number,url:'https://github.com/'+config.repository+'/pull/'+pr.number,head,digest:proposal.digest}
  }
  const prior = pulls()
  if (!Array.isArray(prior) || prior.length > 1) throw invalid('Inspect the initialization pull requests before retrying.')
  if (prior.length) return receipt(prior[0])
  verifyHead()
  try { return receipt(post('/pulls',{title:'Prepare project initialization',head:branch,base,body:'Reviewed initialization proposal '+proposal.digest})) }
  catch (error) { const found = pulls(); if (found?.length === 1) return receipt(found[0]); throw error }
}

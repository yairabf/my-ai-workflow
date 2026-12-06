import { createHash } from 'node:crypto'

const digest = value => createHash('sha256').update(value).digest('hex')

const advisoryName = 'OpenCodeReview (advisory)'
const query = `query($owner:String!,$name:String!,$number:Int!){
  repository(owner:$owner,name:$name){pullRequest(number:$number){
    headRefOid
    comments(first:100){pageInfo{hasNextPage} nodes{id body url author{login} updatedAt}}
    reviews(first:100){pageInfo{hasNextPage} nodes{id body url author{login} state submittedAt commit{oid}}}
    reviewThreads(first:100){pageInfo{hasNextPage} nodes{
      id isResolved isOutdated viewerCanResolve comments(first:100){pageInfo{hasNextPage} nodes{id body url author{login} updatedAt}}
    }}
  }}
}`

export const isAdvisory = check => (check.name ?? check.context) === advisoryName
const result = check => check.conclusion || check.state || check.status

function completePage(page) {
  if (page?.pageInfo?.hasNextPage !== false || !Array.isArray(page.nodes))
    throw new Error('Advisory review evidence is incomplete. Inspect the PR and refresh its disposition.')
  return page.nodes
}


function paged(gh, endpoint, key) {
  const pages = JSON.parse(gh('api', '--paginate', '--slurp', endpoint + '?per_page=100'))
  if (!Array.isArray(pages) || !pages.length ||
      pages.some(page => !Array.isArray(page[key]) || page.total_count !== pages[0].total_count))
    throw new Error('Advisory workflow evidence is incomplete. Refresh delivery.')
  const entries = pages.flatMap(page => page[key])
  if (entries.length !== pages[0].total_count || entries.some(entry => !Number.isSafeInteger(entry.id)) ||
      new Set(entries.map(entry => entry.id)).size !== entries.length)
    throw new Error('Advisory workflow evidence changed during lookup. Refresh delivery.')
  return entries
}

function advisoryWorkflows(gh, repository, number, head) {
  const path = 'repos/' + repository + '/actions/workflows'
  const workflows = paged(gh, path, 'workflows').filter(workflow =>
    ['OpenCodeReview', 'OpenCodeReview PR signal'].includes(workflow.name) ||
    /(?:^|\/)open-code-review(?:-signal)?\.ya?ml$/.test(workflow.path ?? '') ||
    /(?:^|\/)engineering-workflows\.ya?ml$/.test(workflow.path ?? ''))
  return workflows.sort((a,b) => a.id - b.id).map(workflow => {
    const runs = paged(gh, path + '/' + workflow.id + '/runs', 'workflow_runs')
      .filter(run => {
        if (/(?:^|\/)engineering-workflows\.ya?ml$/.test(workflow.path ?? '') && run.event !== 'pull_request_target') return false
        if (!Array.isArray(run.pull_requests) || !Number.isSafeInteger(run.run_attempt) || !run.status)
          throw new Error('Advisory workflow run evidence is incomplete. Refresh delivery.')
        // workflow_run and pull_request_target may be detached from the PR
        // head and omit PR associations. Treat unknown association as
        // potentially relevant, rather than granting on a missing link.
        return !run.pull_requests.length || run.head_sha === head ||
          run.pull_requests.some(link => !Number.isSafeInteger(link.number) || String(link.number) === number)
      })
      .sort((a,b) => a.id - b.id)
      .map(run => ({id:run.id, attempt:run.run_attempt, status:run.status, conclusion:run.conclusion,
        head:run.head_sha, branch:run.head_branch, event:run.event, updated:run.updated_at,
        prs:run.pull_requests.map(link => ({number:link.number,head:link.head?.sha,base:link.base?.ref}))}))
    return {id:workflow.id,name:workflow.name,path:workflow.path,state:workflow.state,runs}
  })
}

// Bind an operator disposition to the checks, notices and review threads that
// existed for this exact head. An incomplete host response cannot authorize a
// new merge. The digest binds the operator disposition to the full response.
export function advisoryEvidence(gh, repository, pr, head, checks) {
  if (!Array.isArray(checks)) throw new Error('Missing advisory check evidence.')
  const [owner, name] = repository.split('/')
  const number = pr.split('/').at(-1)
  const response = JSON.parse(gh('api', 'graphql', '-f', 'query=' + query,
    '-f', 'owner=' + owner, '-f', 'name=' + name, '-F', 'number=' + number))
  const live = response.data?.repository?.pullRequest
  if (response.errors?.length || live?.headRefOid !== head)
    throw new Error('Cannot confirm advisory review evidence for the current PR head. Refresh delivery.')
  const comments = completePage(live.comments)
  const reviews = completePage(live.reviews)
  const threads = completePage(live.reviewThreads)
  for (const thread of threads) completePage(thread.comments)
  const advisory = checks.filter(isAdvisory).map(check => ({
    name: check.name ?? check.context, result: result(check), status: check.status,
    startedAt: check.startedAt, completedAt: check.completedAt, detailsUrl: check.detailsUrl, targetUrl: check.targetUrl,
  })).sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  const workflows = advisoryWorkflows(gh, repository, number, head)
  const summaries = comments.flatMap(comment => {
    if (!['github-actions','github-actions[bot]'].includes(comment.author?.login)) return []
    const match = /^<!-- ew-ocr:v1 ([a-f0-9]{40}) (\d+) (\d+) -->\nOpenCodeReview summary: (https:\/\/github\.com\/[^\s]+)$/.exec(comment.body ?? '')
    if (!match || match[1] !== head || !match[4].startsWith(pr+'#')) return []
    const run = workflows.flatMap(workflow => workflow.runs).find(run =>
      String(run.id) === match[2] && String(run.attempt) === match[3] &&
      run.status === 'completed' && run.conclusion === 'success')
    const summary = [...comments,...reviews].find(item =>
      item.id !== comment.id && item.url === match[4] && item.body?.trim())
    return run && summary ? [summary] : []
  })
  const findings = [
    ...summaries.map(summary => ({kind:'OpenCodeReview summary',url:summary.url,body:summary.body})),
    ...threads.filter(thread => !thread.isResolved && !thread.isOutdated).flatMap(thread =>
      thread.comments.nodes.map(comment => ({kind:'Unresolved PR review comment',thread:thread.id,id:comment.id,url:comment.url,body:comment.body,updatedAt:comment.updatedAt}))),
  ]
  return {
    // Current thread flags cannot prove lifecycle continuity. Require closure
    // before authorizing merge, even if code review corroborated the fix.
    threads,
    snapshot: {head, advisory, comments, reviews, threads, workflows},
    openThreads: threads.some(thread => !thread.isResolved),
    ready: !threads.some(thread => !thread.isResolved) && advisory.every(check => ['SUCCESS','SKIPPED','NEUTRAL'].includes(check.result)) &&
      workflows.every(workflow => workflow.runs.every(run => run.status === 'completed')),
    completedReview: summaries.length > 0,
    findings,
    fingerprint: digest(JSON.stringify({head, advisory, comments, reviews, threads, workflows})),
  }
}

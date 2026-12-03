import { execFileSync } from 'node:child_process'

// Only reuse a configured workflow's completed, exact-head evidence. The workflow
// publishes one JSON object per requirement prefixed by EW_REGRESSION in its log.
export function observeCI(repository, head, recipe, evidence, run = execFileSync) {
  const records = []
  for (const result of evidence.results ?? []) {
    if (result.source !== 'CI') continue
    const prefix = 'https://github.com/' + repository + '/actions/runs/'
    const id = result.url?.startsWith(prefix) && result.url.slice(prefix.length)
    if (!/^\d+$/.test(id || '') || !recipe.ciWorkflow) continue
    const args = ['run','view',id,'--repo',repository]
    const view = JSON.parse(run('gh',[...args,'--json','headSha,status,conclusion,workflowName,url,attempt'],{encoding:'utf8'}))
    if (view.headSha !== head || view.status !== 'completed' || view.conclusion !== 'success' ||
        view.workflowName !== recipe.ciWorkflow || view.url !== result.url) continue
    const logs = run('gh',[...args,'--attempt',String(view.attempt),'--log'],{encoding:'utf8',maxBuffer:8*1024*1024})
    for (const line of logs.split('\n')) {
      const marker = line.indexOf('EW_REGRESSION ')
      if (marker < 0) continue
      try { records.push({...JSON.parse(line.slice(marker + 14)),url:view.url}) } catch { /* unrelated log line */ }
    }
  }
  return records
}

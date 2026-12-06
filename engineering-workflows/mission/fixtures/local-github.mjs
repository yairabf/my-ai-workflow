import * as fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'

const args = process.argv.slice(2)
const root = process.env.EW_ACCEPTANCE_ROOT
const prFile=join(root,'pr.json'), ciFile=join(root,'ci.json'), branch='workflow/issue-7'
function live(){
  const pr=JSON.parse(fs.readFileSync(prFile))
  const head=execFileSync(process.env.EW_ACCEPTANCE_GIT,['--git-dir',process.env.EW_ACCEPTANCE_REMOTE,'rev-parse','refs/heads/'+branch],{encoding:'utf8'}).trim()
  const run=JSON.parse(fs.readFileSync(ciFile))[head]
  return {...pr,headRefOid:head,statusCheckRollup:[
    {name:'Verify',conclusion:run.ci?'SUCCESS':'FAILURE'},
    {name:'OpenCodeReview (advisory)',conclusion:run.ci?'SUCCESS':'SKIPPED'}
  ]}
}
function reviewResponse(){
  const pr=live(), run=JSON.parse(fs.readFileSync(ciFile))[pr.headRefOid]
  const page=nodes=>({pageInfo:{hasNextPage:false},nodes})
  const summary={id:'summary-'+run.id,url:pr.url+'#issuecomment-'+run.id,body:run.unknown==='unknown' ?
    'Review completed. Unknown options still print unknown.' : 'Unknown options no longer print unknown.'}
  const marker={id:'marker-'+run.id,author:{login:'github-actions'},body:
    '<!-- ew-ocr:v1 '+pr.headRefOid+' '+run.id+' 1 -->\nOpenCodeReview summary: '+summary.url}
  return {data:{repository:{pullRequest:{headRefOid:pr.headRefOid,comments:page(run.ci?[summary,marker]:[]),reviews:page([]),reviewThreads:page([])}}}}
}
function workflowResponse(){
  const pr=live(), observation=JSON.parse(fs.readFileSync(ciFile))[pr.headRefOid], runs=args.at(-1).includes('/runs?')
  const entries=runs?[{id:observation.id,run_attempt:1,status:'completed',conclusion:observation.ci?'success':'skipped',event:'workflow_run',
    head_sha:pr.headRefOid,head_branch:'main',pull_requests:[{number:8}],updated_at:'2026-01-01'}]:
    [{id:123,name:'OpenCodeReview',path:'.github/workflows/open-code-review.yml',state:'active'}]
  return [{total_count:entries.length,[runs?'workflow_runs':'workflows']:entries}]
}
if(args[0]==='api' && args[1]==='graphql') console.log(JSON.stringify(reviewResponse()))
else if(args[0]==='api' && args[1]==='--paginate') console.log(JSON.stringify(workflowResponse()))
else if(args[0]==='api' && args.includes('user')) console.log('owner')
else if(args[0]==='api' && args.includes('repos/example/demo')) console.log('{"id":101,"full_name":"example/demo","permissions":{"push":true}}')
else if(args[0]==='api' && args.some(a=>a.includes('/rules/branches/'))) console.log('[]')
else if(args[0]==='api' && args.some(a=>a.endsWith('/protection'))) console.log('{}')
else if(args[1]==='list') console.log(JSON.stringify(fs.existsSync(prFile)?[live()]:[]))
else if(args[1]==='create'){
  const pr={url:'https://github.com/example/demo/pull/8',headRefName:branch,baseRefName:'main',isCrossRepository:false,
    headRepositoryOwner:{login:'example'},headRepository:{name:'demo'},state:'OPEN',isDraft:false,mergeStateStatus:'CLEAN',
    body:fs.readFileSync(args[args.indexOf('--body-file')+1],'utf8')}
  fs.writeFileSync(prFile,JSON.stringify(pr),{flag:'wx'})
  console.log(pr.url)
}
else if(args[1]==='merge'){
  const pr=live(), exact=args[args.indexOf('--match-head-commit')+1]
  if(pr.state!=='OPEN' || exact!==pr.headRefOid || !args.includes('--squash')) process.exit(1)
  const git=(...cmd)=>execFileSync(process.env.EW_ACCEPTANCE_GIT,['-C',join(root,'checkout'),...cmd],{encoding:'utf8'}).trim()
  git('merge','--squash',exact)
  git('commit','-qm','Merge verified feature')
  git('push','-q',process.env.EW_ACCEPTANCE_REMOTE,'HEAD:refs/heads/main')
  Object.assign(pr,{state:'MERGED',mergedAt:new Date().toISOString(),mergeCommit:{oid:git('rev-parse','HEAD')},mergeCount:1})
  fs.writeFileSync(prFile,JSON.stringify(pr))
}
else if(args[1]==='edit') fs.writeFileSync(prFile,JSON.stringify({...live(),body:fs.readFileSync(args[args.indexOf('--body-file')+1],'utf8')}))
else if(args[1]==='view') console.log(args.includes('--jq')?live().headRefOid:JSON.stringify(live()))
else if(args[1]==='checks'){
  const state=live().statusCheckRollup[0].conclusion
  console.log(JSON.stringify([{name:'Verify',bucket:state==='SUCCESS'?'pass':'fail',state}]))
}
else process.exit(1)

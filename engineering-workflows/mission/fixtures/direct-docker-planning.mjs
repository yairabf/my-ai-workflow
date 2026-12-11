import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {dirname,join} from 'node:path'
import {changeMission} from '../controller.mjs'
import {registeredGh} from '../start-issue.mjs'

export function runPlanningFixture(config,store,mission,revision) {
  const checkout=join(dirname(config.state),'checkout')
  const issue='https://github.com/'+mission.repository+'/issues/'+mission.number
  function record(kind,document) {
    return changeMission(store,'record',[kind,issue+'\n\n'+document+'\n'],revision,true,(...args)=>registeredGh(config,...args))
  }
  if(mission.stage==='preparation'){
    const base=execFileSync('git',['-C',checkout,'rev-parse','HEAD'],{encoding:'utf8'}).trim()
    return record('ready','# Readiness\n\n**Checkout:** '+checkout+'\n**Base branch:** main\n**Starting commit:** '+base+'\n## Readiness\nFixture prepared.')
  }
  const investigating=mission.stage==='investigation'
  if(!investigating && mission.stage!=='planning') throw new Error('Fixture stopped before '+mission.stage)
  const session=randomUUID()
  const args=['run','-i','--rm','--pull=never','--network=none','--read-only','--cap-drop=ALL','--user','65534:65534','--name','ew-role-'+session,
    '--mount','type=bind,src='+checkout+',dst=/input,readonly',config.image,'sh','-ec']
  const body=investigating ? '# Investigation brief\n## Mission\nInspect README.\n## Repository context\nREADME.md\n## Verified findings\n' :
    '# Implementation plan\n## Mission and evidence\n'+mission.brief+'\n## Planned changes\nDocument the example.\n## Acceptance criteria\nREADME includes example.\n## Verification\nRead README.\n## Human approval\n**Decision:** Pending'
  const input=investigating ? '' : readFileSync(store.artifact(mission.brief),'utf8')
  const measureBrief = `node -e 'const bytes=require("node:fs").readFileSync(0); if(!bytes.includes("Synthetic example")) process.exit(1); console.log("Input brief SHA-256: "+require("node:crypto").createHash("sha256").update(bytes).digest("hex"))'`
  const inspect=investigating ? 'cat /input/README.md' : measureBrief
  const output=execFileSync('docker',[...args,'printf "%s\\n" "$HOSTNAME" "$1"; '+inspect,'role',body],{input,encoding:'utf8',timeout:30000})
  const [container,...lines]=output.trimEnd().split('\n')
  if(!/^[a-f0-9]{12}$/.test(container)) throw new Error('Missing Docker identity')
  if(!investigating){
    const observed=lines.at(-1)?.match(/^Input brief SHA-256: ([a-f0-9]{64})$/)?.[1]
    if(!observed || 'brief-'+observed+'.md'!==mission.brief) throw new Error('Planner received a different Investigation brief.')
  }
  return record(investigating?'brief':'plan',lines.join('\n')+'\nSession '+session+' container '+container)
}

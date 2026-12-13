import {isDirectPi} from './pi-runtime.mjs'
// Runs as a child so the synchronous MCP dispatcher can capture only the receipt.
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {runPi} from '../builder/pi-model.mjs'
import {providerOptions} from './pi-runtime.mjs'

try {
  const {config,choices} = JSON.parse(readFileSync(0,'utf8'))
  const direct = isDirectPi(config)
  const binary = direct ? '/opt/ew-runtime/node_modules/.bin/pi' : 'pi'
  const args = direct ? ['run','--rm','-i',...providerOptions(config),'--entrypoint',binary,config.piImage] :
    ['exec','-i',config.reader,binary]
  const evidence = {}
  for (const [role,requested] of Object.entries(choices)) {
    const sessionId = randomUUID()
    const result = await runPi({binary:'docker',args:[...args,'--offline','--no-session','--no-context-files','--no-themes',
        '--no-prompt-templates','--no-extensions','--no-mcp','--no-skills','--no-builtin-tools'],
        requested,role,sessionId,prompt:'Reply OK to verify provider access.',stdio:['pipe','pipe','ignore']})
    evidence[role] = {sessionId,...result.modelEvidence}
  }
  process.stdout.write(JSON.stringify(evidence))
} catch {
  process.stderr.write('Authenticated Pi smoke failed. Check the registered role environment, credentials and selected models.')
  process.exitCode = 1
}

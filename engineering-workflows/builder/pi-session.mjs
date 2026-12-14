import { runPi } from './pi-model.mjs'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const cache = join(homedir(), '.npm/_npx')
const bins = existsSync(cache)
  ? readdirSync(cache)
      .map((id) => join(cache, id, 'node_modules/.bin/pi'))
      .filter(existsSync)
  : []
const prompt = readFileSync(process.argv[2], 'utf8')
const extension = fileURLToPath(new URL('workspace-tool.mjs', import.meta.url))
try {
  const result = await runPi({
    binary: bins.length === 1 ? bins[0] : 'pi',
    args: [
      '--offline', '--no-session', '--no-approve', '--no-context-files',
      '--no-themes', '--no-prompt-templates', '--no-extensions', '--no-mcp',
      '--no-skills', '--no-builtin-tools',
      ...(process.argv[4] === 'workspace' ? ['--extension', extension, '--tools', 'workspace'] : []),
    ],
    prompt,
    role: process.argv[5],
    sessionId: process.argv[3],
    requested: JSON.parse(process.argv[6] ?? 'null'),
    stdio: ['pipe', 'pipe', 'inherit', 1, 0],
  })
  console.log(JSON.stringify({...result, sessionId: process.argv[3]}))
} catch (error) {
  console.log(JSON.stringify({failure: error.message,expired:error.code==='pi_expired'}))
  process.exitCode = 1
}

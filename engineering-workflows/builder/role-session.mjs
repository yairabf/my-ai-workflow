import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'

// Outputs belong outside the source checkout, including ignored build products.
export const sourceIdentityCommand = 'git rev-parse HEAD && git status --porcelain --untracked-files=all --ignored=matching'

export async function roleSession(reader, staging, prompt, container, sessionId, role, requested, observe, observations, reviewPages) {
  const args = ['exec', '-i', reader]
  const path = staging + '/role-prompt-' + sessionId + '.md'
  const save = spawnSync('docker', [...args, 'sh', '-c', 'umask 077; cat > "$1"', 'sh', path], { input: prompt })
  if (save.status !== 0) throw new Error('Could not stage role inputs.')
  const child = spawn('docker', [...args, 'node', staging + '/builder/pi-session.mjs', path, sessionId, container ? 'workspace' : 'handoff', role ?? '', JSON.stringify(requested ?? null)], {
    stdio: ['pipe', 'pipe', 'inherit'],
    timeout: 600000,
  })
  const ended = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', resolve)
  })
  let result
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      const message = JSON.parse(line)
      if (typeof message.failure === 'string') {
        if (message.expired===true) throw Object.assign(new Error('Pi login expired.'),{
          code:'pi_expired',piRole:role,piChoice:requested,
        })
        throw new Error(message.failure)
      }
      if (typeof message.result === 'string') {
        if (result || message.sessionId !== sessionId) throw new Error('Unexpected Pi session identity.')
        result = message
        continue
      }
      if (!container || typeof message.command !== 'string' || result !== undefined) throw new Error('Invalid Pi tool request.')
      if (reviewPages && message.command.startsWith('review-diff-page ')) {
        const output = reviewPages.next(message.command)
        child.stdin.write(JSON.stringify({output}) + '\n')
        continue
      }
      const identity = () => observe ? spawnSync('docker', ['exec', container, 'sh', '-c', sourceIdentityCommand], {encoding:'utf8'}) : null
      const before = identity()
      const run = spawnSync('docker', ['exec', container, 'sh', '-c', message.command], {
        encoding: 'utf8',
        timeout: 120000,
        maxBuffer: 1024 * 1024,
      })
      const status = run.error?.code ?? run.signal ?? run.status
      const log = (run.stdout ?? '') + (run.stderr ?? '')
      const tail = log.length > 24000 ? '[output truncated]\n' + log.slice(-24000) : log
      const output = 'exit ' + status + '\n' + tail
      const after = identity()
      if (observe) observe({sessionId, command: message.command, exit: status, output: tail,
        sourceHead: before?.status === 0 ? before.stdout.trim() : null,
        finalHead: after?.status === 0 ? after.stdout.trim() : null})
      if (observations) observations.push({exit:status,output:tail})
      child.stdin.write(JSON.stringify({ output: observations ? 'Observation '+observations.length+'\n'+output : output }) + '\n')
    }
    if ((await ended) !== 0 || !result) throw new Error('Role session ended without a handoff.')
    return result
  } finally {
    child.kill()
  }
}

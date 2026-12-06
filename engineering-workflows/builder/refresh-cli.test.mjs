import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const cli = fileURLToPath(new URL('../builder-plan.mjs', import.meta.url))
test('refresh rejects malformed revisions and surplus operands before host access', () => {
  for (const value of ['0', '-1', '1.5', '1e2', '01', '9007199254740992', 'x']) {
    const result = spawnSync(process.execPath, [cli,'refresh-delivery','example/demo','7',value], {encoding:'utf8'})
    assert.equal(result.status,1)
    assert.match(result.stderr,/Supply the observed revision/)
  }
  for (const operands of [[], ['1','extra']]) {
    const result = spawnSync(process.execPath, [cli,'refresh-delivery','example/demo','7',...operands], {encoding:'utf8'})
    assert.equal(result.status,1)
    assert.match(result.stderr,/Usage:/)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { checkHandoff } from './handoff.mjs'

const url = 'https://github.com/example/project/issues/1'
const template = '## Verified findings\n'

test('investigation accepts a heading without relaxing evidence requirements', () => {
  const intro = `${url}\n## Verified findings\n### Behavior\n- **Finding:** observed behavior\n`
  assert.doesNotThrow(() => checkHandoff(intro + '- **Evidence:** test output\n', template, url, false))
  assert.throws(() => checkHandoff(intro, template, url, false), /supporting evidence/)
  assert.throws(() => checkHandoff(`${url}\n## Verified findings\n### Behavior\n`, template, url, false), /format/)
})

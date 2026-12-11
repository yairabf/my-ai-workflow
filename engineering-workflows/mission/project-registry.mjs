import { lstatSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { InputError } from './store.mjs'

const stat = path => lstatSync(path, {throwIfNoEntry:false})
const reject = message => new InputError(message, 'invalid_input')

export function savedRegistration(config, registry, name) {
  const directory = stat(registry)
  if (!directory) return null
  if (!directory.isDirectory()) throw reject('Restore the trusted registry directory.')
  const file = join(registry, name)
  const entry = stat(file)
  if (!entry) return null
  if (!entry.isFile()) throw reject('Inspect the registration and explicitly migrate its recorded version.')
  let record
  try { record = JSON.parse(readFileSync(file, 'utf8')) } catch { /* reported below */ }
  if (record?.version !== 1 || record.projectId !== config.projectId || record.repository !== config.repository ||
      typeof record.checkout !== 'string' || !isAbsolute(record.checkout) || typeof record.defaultBranch !== 'string' || !record.defaultBranch.trim() ||
      record.destination !== 'https://github.com/' + config.repository)
    throw reject('Incompatible registration. Keep its recorded version and explicitly migrate a verified copy.')
  return record
}

import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { requireInput } from './store.mjs'

// Registration is installed only in an isolated, quiescent mission store.
// Its presence fences native dispatch even before external admission commits.
export function diagnosisOnly(mission, store) {
  return Boolean(mission?.externalCI || (store?.root && mission?.startedRevision &&
    lstatSync(join(store.root, `external-ci-${mission.startedRevision}.json`), {throwIfNoEntry:false})))
}

export function requireNative(mission,store) {
  requireInput(!diagnosisOnly(mission,store), 'External CI diagnosis only. Native dispatch, continuation and delivery are disabled.', 'diagnosis_only')
}

export function externalStore(store) {
  if (!store?.root || !lstatSync(store.root,{throwIfNoEntry:false})?.isDirectory()) return false
  return readdirSync(store.root).some(name=>/^external-ci-[1-9]\d*\.json$/.test(name)) ||
    Boolean(store.revisions?.()[0] && store.readMetadata(store.revisions()[0]).mission.externalCI)
}

export function requireNativeIntake(store) {
  requireInput(!externalStore(store), 'External CI diagnosis-only store. Native intake disabled.', 'diagnosis_only')
}

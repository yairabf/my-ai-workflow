import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export function completion(store, mission) {
  const delivery = mission.delivery.at(-1), candidate = mission.candidates.at(-1)
  if (mission.stage !== 'delivered' || !delivery || delivery.changed || delivery.head !== candidate?.sha) return null
  const path = join(store.root, mission.file + '-complete-' + delivery.file + '.json')
  if (!existsSync(path)) return null
  const receipt = JSON.parse(readFileSync(path, 'utf8'))
  if (receipt.role !== 'complete' || receipt.startedRevision !== mission.startedRevision ||
      receipt.head !== candidate.sha || !/^[0-9a-f]{40,64}$/.test(receipt.mergeCommit ?? '')) return null
  return {pr:delivery.pr, head:receipt.head, mergeCommit:receipt.mergeCommit,
    authority:receipt.mergeAuthority, file:receipt.file, markdown:readFileSync(store.artifact(receipt.file),'utf8')}
}


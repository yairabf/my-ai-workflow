import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {digest,publish,requireInput} from './store.mjs'

const options = {stdio:['pipe','pipe','pipe'],timeout:120000,maxBuffer:256*1024*1024}
export function docker(args,input) {
  return execFileSync('docker',args,{...options,input})
}
export function basePack(checkout,base) {
  requireInput(/^[a-f0-9]{40}$/.test(base),'Invalid starting commit.')
  return execFileSync('git',['-C',checkout,'pack-objects','--stdout','--revs'],{...options,input:base+'\n'})
}

export function snapshot(root,sha) {
  requireInput(/^[a-f0-9]{40}$/.test(sha),'Invalid candidate.')
  const receipt = JSON.parse(readFileSync(join(root,sha+'.json'),'utf8'))
  const pack = readFileSync(join(root,sha+'.pack'))
  requireInput(receipt.sha === sha && digest(pack) === receipt.digest,'Corrupt candidate snapshot.')
  return pack
}

export function checkpoint(root,sha,pack,evidence) {
  requireInput(/^[a-f0-9]{40}$/.test(sha),'Invalid candidate.')
  const receipt = {...evidence,sha,digest:digest(pack)}
  requireInput(publish(root,sha+'.pack',pack) || digest(readFileSync(join(root,sha+'.pack'))) === receipt.digest,
    'Snapshot collision.')
  requireInput(publish(root,sha+'.json',JSON.stringify(receipt)),'Candidate already checkpointed.')
}

const isolation = ['--pull=never','--read-only','--network=none','--cap-drop=ALL',
  '--security-opt=no-new-privileges','--tmpfs','/projects:ro','--tmpfs','/home/openhands/.openhands:ro',
  '--tmpfs','/tmp:mode=1777','-w','/workspace',
  '-e','HOME=/tmp','-e','GIT_CONFIG_NOSYSTEM=1','-e','GIT_NO_REPLACE_OBJECTS=1']
export function workspace(image,volume='ew-private-'+randomUUID(),disposableOwner) {
  const name = volume+'-role'
  // Keep Docker from copying the image mount point over the prepared volume.
  const mount = 'type=volume,source='+volume+',target=/workspace,volume-nocopy'
  const label = disposableOwner ? ['--label','ew.disposable-owner='+disposableOwner] : []
  const restricted = [...isolation,'--user','65534:65534',...label]
  const run = (mountSpec,command,input,...args) => docker(['run','--rm','-i',...restricted,'--mount',mountSpec,
    '--entrypoint','sh',image,'-ec',command,'sh',...args],input)
  const one = (command,input,...args) => run(mount,command,input,...args)
  const exec = command => docker(['exec',name,'sh','-ec',command]).toString().trim()
  return {
    volume,name,exec,
    initialize(pack,head,branch) {
      requireInput(/^[a-f0-9]{40}$/.test(head),'Invalid workspace commit.')
      docker(['volume','create',...(disposableOwner ? ['--label','ew.disposable-owner='+disposableOwner] : []),volume])
      docker(['run','--rm',...isolation,...label,'--cap-add=CHOWN','--user','0:0','--mount',mount,
        '--entrypoint','chown',image,'65534:65534','/workspace'])
      one('git init -q && git index-pack --stdin && git fsck --strict && git checkout -qb "$2" "$1" && git config user.name "Mission developer" && git config user.email "developer@localhost"',pack,head,branch)
    },
    validateResumed(head,branch) {
      docker(['volume','inspect',volume])
      requireInput(!docker(['ps','-aq','--filter','volume='+volume]).toString().trim(),
        'The interrupted workspace still has an attached container.')
      run(mount+',readonly','test "$(git branch --show-current)" = "$2" && git merge-base --is-ancestor "$1" HEAD && git fsck --strict',
        undefined,head,branch)
    },
    start(write,owner) {
      docker(['run','-d',...restricted,'--mount',mount+(write?'':',readonly'),'--name',name,...(owner ? ['--label','ew.owner='+owner] : []),'--entrypoint','sleep',image,'infinity'])
      const [info] = JSON.parse(docker(['inspect',name]))
      const mounts = info.Mounts.filter(m=>m.Type!=='tmpfs')
      requireInput(mounts.length===1 && mounts[0].Name===volume && mounts[0].Destination==='/workspace' &&
        mounts[0].RW===write && info.HostConfig.NetworkMode==='none' && info.HostConfig.ReadonlyRootfs,
        'Unexpected workspace access.')
      exec('test "$(id -u)" = 65534 && test ! -e /var/run/docker.sock && test ! -e /tmp/agent/auth.json && test -d .git && '+
        (write?'touch .git/ew-test && rm .git/ew-test':'! touch .git/ew-test 2>/dev/null && ! touch .ew-test 2>/dev/null'))
    },
    revoke() {
      docker(['rm','-fv',name])
      requireInput(!docker(['ps','-aq','--filter','volume='+volume]).toString().trim(),'Writer still attached.')
    },
    exportCandidate(sha,parent,branch) {
      requireInput(typeof sha==='string' && /^[a-f0-9]{40}$/.test(sha) && sha!==parent,'Missing new commit.')
      return one('test "$(git rev-parse HEAD)" = "$1" && test "$(git branch --show-current)" = "$3" && status=$(git status --porcelain --ignored --untracked-files=all) && test -z "$status" && git merge-base --is-ancestor "$2" "$1" && git pack-objects --stdout --revs <<EOF_PACK\n$1\nEOF_PACK',undefined,sha,parent,branch)
    },
    remove() { docker(['volume','rm',volume]) },
  }
}

// Only read-only role resources carry the disposable-owner label. Writable
// implementation volumes are recovered through their pinned receipt instead.
export function cleanupDisposableRole(owner, execute=docker) {
  requireInput(/^[a-f0-9-]{36}$/.test(owner),'Invalid owner for role cleanup.')
  const containers = execute(['ps','-aq','--filter','label=ew.disposable-owner='+owner]).toString().trim()
  if (containers) execute(['rm','-f',...containers.split(/\s+/)])
  const volumes = execute(['volume','ls','-q','--filter','label=ew.disposable-owner='+owner]).toString().trim()
  if (volumes) execute(['volume','rm',...volumes.split(/\s+/)])
}

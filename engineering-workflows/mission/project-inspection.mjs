import {ExternalRecovery} from './recovery-state.mjs'
import {isDirectPi,privatePi} from './pi-runtime.mjs'
import {initializationDirectory,runtimeSnapshot} from './initialization-runtime.mjs'
import {resolveRepository} from '../builder-project.mjs'
import {archiveKnowledge,inspectKnowledge} from './project-knowledge.mjs'
import {providerOptions} from './pi-runtime.mjs'
import {execFileSync, spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {lstatSync, readFileSync, realpathSync} from 'node:fs'
import {join, sep} from 'node:path'
import {bundledPaths, rolePaths, sourceRoot, stampPath} from '../install.mjs'
import {confirmedConnection, deliveryEligibility, readDeliverySettings} from '../.agents/skills/workflow-initiate/scripts/delivery-settings.mjs'
import {readRecipe} from '../.agents/skills/workflow-initiate/scripts/regression-settings.mjs'
import {candidatesFor} from '../.agents/skills/workflow-initiate/scripts/model-preferences.mjs'
import {discoverModels, readChoices} from '../.agents/skills/workflow-initiate/scripts/model-settings.mjs'
import {checkSkill, prerequisites} from '../prerequisites.mjs'
import {registeredCheckout, validateRegisteredCheckout} from './project-registration.mjs'

function evidence(checkout, relative) {
  const path = join(checkout, relative)
  if (!lstatSync(path, {throwIfNoEntry:false})?.isFile() || realpathSync(path) !== path) return null
  return readFileSync(path)
}

function installation(checkout, config, record) {
  const pin = config.packRevision
  const gitOptions = {cwd:sourceRoot, encoding:'utf8', stdio:['ignore','pipe','ignore']}
  const manifest = JSON.parse(execFileSync('git', ['show', pin + ':package.json'], gitOptions))
  record(typeof manifest.version === 'string' && (!config.packRelease || manifest.version === config.packRelease),
    'workflow release ' + (config.packRelease ?? manifest.version), 'Reconfirm the selected package release and verified commit.', manifest.version)
  const stamp = evidence(checkout, stampPath)?.toString().trim()
  record(stamp === pin, stampPath, 'Restore the selected workflow revision ' + pin, /^[a-f0-9]{40}$/.test(stamp) ? stamp : 'missing or invalid')
  const paths = [...rolePaths, ...bundledPaths]
  const tree = execFileSync('git', ['ls-tree','-rz',pin,'--',...paths.map(p => p.source)], {cwd:sourceRoot, encoding:'utf8',stdio:['ignore','pipe','ignore']})
  for (const {source, target} of paths) {
    const files = tree.split('\0').filter(entry => entry.split('\t')[1]?.startsWith(source + '/'))
    record(files.length > 0, source, 'Verify the trusted workflow package at ' + pin)
    for (const file of files) {
      const [metadata, name] = file.split('\t')
      const relative = target + name.slice(source.length)
      const bytes = evidence(checkout, relative)
      const hash = bytes && createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex')
      record(hash === metadata.split(' ')[2], relative, 'Restore the missing or modified resource from the verified pin.')
    }
  }
}

function dimension(run) {
  const evidence = [], missing = []
  function record(ok, input, action, observed) {
    if (ok) evidence.push(input)
    else missing.push({input, action, ...(observed !== undefined && {observed})})
  }
  run(record)
  return {ready:missing.length === 0, evidence, missing}
}

export function inspectProject(config,{confirmation = true, missionBase, execute} = {}) {
  const registration = registeredCheckout(config)
  const {checkout} = registration
  // Read settings only after re-establishing the checkout trust boundary.
  let observedDefaultBranch
  try { observedDefaultBranch = validateRegisteredCheckout(config, registration, execute) } catch (error) {
    if (error instanceof ExternalRecovery) throw error
    const blocked = dimension(record => record(false, 'Git and repository identity', error.message))
    return {registration, knowledge:blocked, execution:blocked, delivery:blocked}
  }
  let knowledge,baseCommit
  if (missionBase !== undefined) {
    try {
      baseCommit = missionBase === 'upstream' ? execFileSync('git',['rev-parse','--verify','refs/remotes/origin/'+observedDefaultBranch+'^{commit}'],{cwd:checkout,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim() : missionBase
      if (!/^[a-f0-9]{40}$/.test(baseCommit)) throw new Error('Invalid mission base')
      knowledge = archiveKnowledge(checkout,baseCommit)
    } catch {
      knowledge = {...dimension(record => record(false,'mission knowledge snapshot','Fetch the verified base and ensure Git and Python 3 can read its archive.')),areas:{}}
    }
  } else knowledge = inspectKnowledge(checkout)
  const preparing = Boolean(lstatSync(initializationDirectory(config),{throwIfNoEntry:false}))
  const execution = dimension(record => {
    if (preparing) {
      const identity = spawnSync('git',['var','GIT_AUTHOR_IDENT'],{cwd:checkout,stdio:'ignore'})
      record(identity.status === 0,'Git author identity','Confirm the Git identity in the registered checkout.')
      record(knowledge.areas.build?.status === 'ready' && knowledge.areas.tests?.status === 'ready',
        'baseline verification commands','Confirm the project build and verification commands or their explicit inapplicability.')
    }
    try { installation(checkout, config, record) }
    catch { record(false, 'workflow source revision', 'Make the selected source revision and Git available to the service.') }
    const execute = (binary, args, options) => {
      if (binary === 'pi' && isDirectPi(config)) {
        return spawnSync('docker', ['run','--rm','--network=none',...providerOptions(config),
          '--entrypoint','/opt/ew-runtime/node_modules/.bin/pi',config.piImage,...args],options)
      }
      if (binary === 'pi') return spawnSync('docker',['exec',config.reader,'pi',...args],options)
      return spawnSync(binary,args,options)
    }
    for (const binary of ['pi','python3','graphify']) {
      const result = execute(binary, ['--version'], {cwd:sourceRoot, timeout:5000, stdio:'ignore'})
      record(result.status === 0, binary, binary === 'pi' && !isDirectPi(config) ? 'Make Pi available in the configured reader.' : 'Make ' + binary + ' available in the project service runtime.')
    }
    for (const skill of prerequisites) {
      const relative = join(skill.perHarness ? '.pi/skills' : '.agents/skills', skill.id)
      try {
        checkSkill(join(checkout, relative), skill)
        record(true, relative)
      } catch (error) {
        record(false, relative, 'Restore the prerequisite file identified in the diagnostic.',
          error.message.replaceAll(checkout + sep, ''))
      }
    }
    try {
      const choices = readChoices(checkout)
      record(choices, 'role model preferences', 'Confirm the role models during Initiate.')
      const providers = new Map()
      for (const [role, choice] of Object.entries(choices ?? {})) {
        if (!providers.has(choice.provider)) providers.set(choice.provider, discoverModels('pi', choice.provider, sourceRoot, execute))
        const result = providers.get(choice.provider)
        const eligible = candidatesFor(role,choice,result.available ?? [])
        record(eligible.length > 0, role + ' model ' + choice.provider + '/' + (eligible[0] ?? choice.model),
          'Restore the selected provider/model in Pi or update the approved preferences.', result.status)
      }
    } catch { record(false, 'model discovery', 'Check Pi availability and the approved role model settings.') }
  })
  // Private role readiness uses the pinned local settings. The delivery
  // publisher checks live permissions and branch rules through its journal.
  const delivery = dimension(record => {
    if (privatePi(config) && missionBase!==undefined) return
    try {
      const settings = readDeliverySettings(checkout)
      if (observedDefaultBranch !== registration.defaultBranch)
        record(settings?.base === observedDefaultBranch, 'GitHub default branch', 'Reconfirm delivery settings for ' + observedDefaultBranch, observedDefaultBranch)
      if (preparing && settings) {
        const destination = resolveRepository(checkout,config.repository)
        record(destination.id === config.projectId && destination.allow_squash_merge === true,'squash merge method',
          'Confirm the registered destination permits the workflow’s squash merge method.')
      }
      const reason = settings && deliveryEligibility({repository:config.repository,ready:{base:observedDefaultBranch}},settings)
      record(settings && !reason && confirmedConnection(checkout, settings), 'approved delivery settings and connection',
        reason || 'Confirm the GitHub account, destination, base and delivery settings during Initiate.')
    } catch { record(false, 'delivery settings', 'Repair the approved delivery configuration during Initiate.') }
    try { record(readRecipe(checkout), 'regression recipe', 'Confirm the regression recipe during Initiate.') }
    catch { record(false, 'regression recipe', 'Restore or confirm a valid regression recipe during Initiate.') }
  })
  const report = {registration,observedDefaultBranch,...(baseCommit && {baseCommit}),knowledge,execution:{...execution,packRevision:config.packRevision,modelEvidence:'offline discovery',authenticatedSmokeTest:'unverified'},delivery}
  if (confirmation && preparing) {
    const runtime = runtimeSnapshot(config,report)
    if (runtime.executionEvidence) report.execution.authenticatedSmokeTest = 'verified'
    else report.execution.missing.push({input:'authenticated role smoke',action:'Confirm execution in initialize_project.'})
    if (!runtime.deliveryConfirmed) delivery.missing.push({input:'delivery confirmation',action:'Confirm the reviewed delivery settings and recipe in initialize_project.'})
    report.execution.ready = !report.execution.missing.length
    delivery.ready = !delivery.missing.length
  }
  return report
}

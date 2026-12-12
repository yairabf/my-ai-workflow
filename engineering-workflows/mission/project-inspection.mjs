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

export function inspectProject(config) {
  const registration = registeredCheckout(config)
  const {checkout} = registration
  // Read settings only after re-establishing the checkout trust boundary.
  let observedDefaultBranch
  try { observedDefaultBranch = validateRegisteredCheckout(config, registration) } catch (error) {
    const blocked = dimension(record => record(false, 'Git and repository identity', error.message))
    return {registration, knowledge:blocked, execution:blocked, delivery:blocked}
  }
  const knowledge = dimension(record => {
    for (const file of ['AGENTS.md','blueprint/context/project-overview.md','blueprint/build-plan.md'])
      record(Boolean(evidence(checkout, file)?.toString().trim()), file, 'Confirm the project knowledge source during Initiate.')
  })
  const execution = dimension(record => {
    try { installation(checkout, config, record) }
    catch { record(false, 'workflow source revision', 'Make the selected source revision and Git available to the service.') }
    const execute = (binary, args, options) => {
      if (binary === 'pi' && config.adapter === 'direct-docker-pi-planning') {
        return spawnSync('docker', ['run','--rm','--network=none',...providerOptions(config),
          '--entrypoint','/opt/ew-runtime/node_modules/.bin/pi',config.piImage,...args],options)
      }
      return spawnSync(binary,args,options)
    }
    for (const binary of ['pi','python3','graphify']) {
      const result = execute(binary, ['--version'], {cwd:sourceRoot, timeout:5000, stdio:'ignore'})
      record(result.status === 0, binary, 'Make ' + binary + ' available in the project service runtime.')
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
        const eligible = config.adapter === 'direct-docker-pi-planning'
          ? candidatesFor(role,choice,result.available ?? [])
          : [choice.model].filter(model => result.available?.includes(model))
        record(eligible.length > 0, role + ' model ' + choice.provider + '/' + (eligible[0] ?? choice.model),
          'Restore the selected provider/model in Pi or update the approved preferences.', result.status)
      }
    } catch { record(false, 'model discovery', 'Check Pi availability and the approved role model settings.') }
  })
  const delivery = dimension(record => {
    try {
      const settings = readDeliverySettings(checkout)
      if (observedDefaultBranch !== registration.defaultBranch)
        record(settings?.base === observedDefaultBranch, 'GitHub default branch', 'Reconfirm delivery settings for ' + observedDefaultBranch, observedDefaultBranch)
      const reason = settings && deliveryEligibility({repository:config.repository,ready:{base:observedDefaultBranch}},settings)
      record(settings && !reason && confirmedConnection(checkout, settings), 'approved delivery settings and connection',
        reason || 'Confirm the GitHub account, destination, base and delivery settings during Initiate.')
    } catch { record(false, 'delivery settings', 'Repair the approved delivery configuration during Initiate.') }
    try { record(readRecipe(checkout), 'regression recipe', 'Confirm the regression recipe during Initiate.') }
    catch { record(false, 'regression recipe', 'Restore or confirm a valid regression recipe during Initiate.') }
  })
  return {registration, observedDefaultBranch, knowledge, execution:{...execution, packRevision:config.packRevision, modelEvidence:'offline discovery', authenticatedSmokeTest:'unverified'}, delivery}
}

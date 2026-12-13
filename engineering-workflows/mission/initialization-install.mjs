// Stage prerequisite installers away from target repository scripts and settings.
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {install,register,sourceRoot,stat,targetPath} from '../install.mjs'
import {checkSkill,prerequisites,preparePrerequisites} from '../prerequisites.mjs'

const [checkout,pin] = process.argv.slice(2)
const revision = execFileSync('git',['rev-parse','HEAD'],{cwd:sourceRoot,encoding:'utf8'}).trim()
if (revision !== pin) throw new Error('Reconfirm the registered workflow revision.')
install(checkout)
const missing = []
for (const skill of prerequisites) {
  const relative = (skill.perHarness ? '.pi/skills/' : '.agents/skills/')+skill.id
  const destination = targetPath(checkout,relative)
  if (stat(destination)) checkSkill(destination,skill)
  else missing.push({relative,destination,skill})
}
if (missing.length) {
  const stage = mkdtempSync(join(tmpdir(),'ew-initiate-'))
  try {
    install(stage,pin)
    const failures = preparePrerequisites(stage,{})
    for (const {relative,destination,skill} of missing) {
      if (failures.some(failure => failure.id === skill.id)) throw new Error('Resolve the Initiate prerequisite '+skill.id+' before retrying.')
      checkSkill(join(stage,relative),skill)
      register(join(stage,relative),destination)
    }
  } finally { rmSync(stage,{recursive:true,force:true}) }
}

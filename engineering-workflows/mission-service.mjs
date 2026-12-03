import {execFileSync} from 'node:child_process'
import {setTimeout} from 'node:timers/promises'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {configuration,tick} from './mission/service.mjs'

const [mode,file]=process.argv.slice(2)
const config=configuration(file)
if(mode==='tick') tick(config)
else if(mode==='serve'){
  // The fixed trusted runner survives SSH and controller disconnects. A second
  // controller tick exits immediately while the previous one owns the lock.
  const script=fileURLToPath(import.meta.url)
  while(true){
    try{
      execFileSync('docker',['exec','-d',config.runner,'flock','-n',join(config.state,'service.lock'),
        process.execPath,script,'tick',resolve(file)],{stdio:'inherit'})
    }catch(error){console.error('Cannot contact the registered runner:',error.message)}
    await setTimeout(5000)
  }
}else throw new Error('Use serve CONFIG or tick CONFIG under the registered worker lock.')

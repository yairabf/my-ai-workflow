import {randomUUID} from 'node:crypto'
import {execFileSync,spawn} from 'node:child_process'
import {setTimeout} from 'node:timers/promises'
import {mkdirSync,rmdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {privatePi} from './mission/pi-runtime.mjs'
import {configuration,tick} from './mission/service.mjs'

const [mode,file]=process.argv.slice(2)
const config=configuration(file)
if(mode==='tick') await tick(config)
else if(mode==='serve'){
  // The fixed trusted runner survives SSH and controller disconnects. A second
  // controller tick exits immediately while the previous one owns the lock.
  const script=fileURLToPath(import.meta.url)
  const children = new Set()
  const supervisor = randomUUID()
  let stopping = false
  if (privatePi(config)) {
    for (const event of ['SIGTERM','SIGINT']) process.on(event,()=>{ stopping = true })
  }
  while(!stopping){
    try{
      if(privatePi(config)){
        if (children.size < config.maxConcurrentExecutions) {
          const child = spawn(process.execPath,[script,'tick',resolve(file)],{
            stdio:'inherit',env:{...process.env,EW_RECOVERY_SUPERVISOR:supervisor},
          })
          children.add(child)
          child.once('error',error=>console.error('Registered mission tick failed:',error.code))
          child.once('close',code=>{
            children.delete(child)
            if (code) console.error('Registered mission tick exited with code',code)
          })
        }
      } else if(['direct-docker-planning-fixture','direct-docker-pi-planning'].includes(config.adapter)){
        const lock=join(config.state,'fixture-tick.lock')
        mkdirSync(config.state,{recursive:true})
        mkdirSync(lock)
        try { execFileSync(process.execPath,[script,'tick',resolve(file)],{stdio:'inherit'}) }
        finally { rmdirSync(lock) }
      } else execFileSync('docker',['exec','-d',config.runner,'flock','-n',join(config.state,'service.lock'),
        process.execPath,script,'tick',resolve(file)],{stdio:'inherit'})
    }catch(error){console.error('Cannot contact the registered runner:',error.message)}
    await setTimeout(5000)
  }
  await Promise.all([...children].map(child=>new Promise(resolve=>child.once('close',resolve))))
}else throw new Error('Use serve CONFIG or tick CONFIG under the registered worker lock.')

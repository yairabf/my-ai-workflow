export const privatePi = config => config.adapter === 'direct-docker-pi-private'
export const privateDeliveryStage = stage => stage === 'delivery' || stage === 'regression' || stage === 'delivered'
export const isDirectPi = config => privatePi(config) || config.adapter === 'direct-docker-pi-planning'

// Mount only the operator-selected provider credential file in the Pi process.
// The role workspace uses a separate container with networking disabled.
export function providerOptions(config) {
  return ['--pull=never','--cap-drop=ALL','--security-opt=no-new-privileges',
    '--tmpfs','/tmp/agent:mode=1777','-e','PI_CODING_AGENT_DIR=/tmp/agent',
    '-e','PATH=/opt/ew-runtime/node_modules/.bin:/usr/local/bin:/usr/bin:/bin',
    '--mount','type=volume,src='+config.authVolume+',volume-subpath=.pi/agent/auth.json,dst=/tmp/agent/auth.json,readonly']
}

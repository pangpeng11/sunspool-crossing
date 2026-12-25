import { CAMERA } from './Constants.js'
import { home, cuts } from '../level/Atlas.js'

export function newRun() {
  const start = { ...home, x: home.x - 4 }
  const rig = { ...start, n: start.n + 2.5 }
  const fork = cuts[0][0]
  const heading = Math.atan2(fork.x - rig.x, fork.n - rig.n)
  return {
    ...start, safe: start, heading, yaw: heading, pitch: CAMERA.pitch,
    lookTicks: 0, reverseView: false, viewSpeed: 0, boom: CAMERA.distance, aim: 1.9,
    parked: { ...rig, heading, safe: rig }, panels: 2, speed: 0, bank: 0,
    roll: 0, corner: 0, steer: 0, dive: 0, wake: [], velHeading: heading, slip: 0,
    drifting: false, driftHeld: false, driftDist: 0, boostTicks: 0, boostPower: 0, stride: 0, sway: 0, gait: 0, walkSpeed: 0,
    spans: [], weaveTicks: 0, loftTaken: false, pin: 'Bell',
    phase: 'play', confirm: false, freed: [], signalHeading: 0, result: null,
    ticks: 0, fall: 0, fallY: null, fallVx: 0, fallVn: 0, fallVy: 0, splash: 0, recovered: 0, clock: 0, released: {}, raisedAt: 0
  }
}

export function changeMode(s, command) {
  if (command === 'map' && s.phase === 'play') s.phase = 'map'
  else if (command === 'map' && s.phase === 'map') s.phase = 'play'
  s.weaveTicks = 0
  if (command === 'pause' && s.phase === 'play') s.phase = 'paused'
  if (command === 'escape') {
    if (s.confirm) s.confirm = false
    else s.phase = s.phase === 'play' ? 'paused' : 'play'
  }
  if (command === 'restart' && (s.phase === 'paused' || s.phase === 'finished')) {
    if (s.confirm) return newRun()
    s.confirm = true
  }
  return s
}

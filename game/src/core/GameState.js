import { CAMERA } from './Constants.js'
import { home } from '../level/Atlas.js'

export function newRun() {
  const start = { x: home.x + 2, n: home.n }
  return {
    ...start, safe: start, heading: 0, yaw: 0, pitch: CAMERA.pitch,
    phase: 'play', confirm: false, freed: false, raised: false,
    ticks: 0, fall: 0, recovered: 0
  }
}

export function changeMode(s, command) {
  if (command === 'pause' && s.phase === 'play') s.phase = 'paused'
  if (command === 'escape') {
    if (s.confirm) s.confirm = false
    else s.phase = s.phase === 'play' ? 'paused' : 'play'
  }
  if (command === 'restart' && s.phase !== 'play') {
    if (s.confirm) return newRun()
    s.confirm = true
  }
  return s
}

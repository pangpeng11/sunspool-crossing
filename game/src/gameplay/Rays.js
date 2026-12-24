import { REACH } from '../core/Constants.js'
import { home, tether } from '../level/Atlas.js'

export function actionAt(s) {
  if (s.phase !== 'play' || s.fall || s.raised || !s.parked) return null
  const target = s.freed ? home : tether
  if (Math.hypot(s.x - target.x, s.n - target.n) > REACH) return null
  return s.freed ? 'Raise the flag' : 'Release the kite'
}

export function interact(s) {
  if (!actionAt(s)) return
  if (!s.freed) s.freed = true
  else {
    s.raised = true
    s.phase = 'finished'
  }
}

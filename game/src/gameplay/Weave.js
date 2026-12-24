import { REACH, WEAVE_TICKS } from '../core/Constants.js'
import { loft, spans, surface } from '../level/Atlas.js'
import { trikeAction } from './Travel.js'

export function cutAt(s, margin = 0) {
  return spans.find(span => surface(span.pads, s.x, s.n, -margin) !== null)
}

export function woven(s, span) {
  return s.spans.some(road => road.name === span.name)
}

export function loftStatus(s) {
  if (s.phase !== 'play' || s.fall || !s.parked) return null
  if (Math.hypot(s.x - loft.x, s.n - loft.n) > REACH) return null
  if (s.loftTaken) return 'empty'
  return s.panels < 2 ? 'available' : 'full'
}

export function takeSail(s) {
  if (loftStatus(s) !== 'available') return false
  s.panels++
  s.loftTaken = true
  return true
}

export function weave(s, held, pressed) {
  // Only a fresh press can start a hold, even after returning to a pad.
  if (pressed) s.weaveTicks = 0
  if (!pressed && !s.weaveTicks) return
  const span = held && s.panels && trikeAction(s) && cutAt(s)
  if (!span || woven(s, span)) {
    s.weaveTicks = 0
    return
  }
  if (++s.weaveTicks === WEAVE_TICKS) {
    s.spans.push(span)
    s.panels--
    s.weaveTicks = 0
  }
}

import { WEAVE_TICKS } from '../core/Constants.js'
import { spans, surface } from '../level/Atlas.js'
import { trikeAction } from './Travel.js'

export function cutAt(s, margin = 0) {
  return spans.find(span => surface(span.pads, s.x, s.n, -margin) !== null)
}

export function woven(s, span) {
  return s.spans.some(road => road.name === span.name)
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

import { WEAVE_TICKS } from '../core/Constants.js'
import { fallHeight } from '../gameplay/Travel.js'

function drawTrike(box, rig, y, panels, weaveTicks) {
  const { x, n, heading } = rig
  const sin = Math.sin(heading), cos = Math.cos(heading)
  box(x, y + 0.52, n, 0.85, 0.32, 2.2, 0x344569, heading)
  box(x + sin, y + 0.42, n + cos, 0.32, 0.84, 0.84, 0x19253a, heading)
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1
    const px = x + side * cos - 0.7 * sin, pn = n - side * sin - 0.7 * cos
    box(px, y + 0.42, pn, 0.34, 0.84, 0.84, 0x19253a, heading)
    box((px + x) / 2, y + 0.53, (pn + n) / 2, 1, 0.2, 0.8, 0x344569, heading)
    if (i < panels) {
      const pull = i === panels - 1 ? weaveTicks / WEAVE_TICKS : 0
      box(px, y + 1.6 + pull * 0.4, pn, 0.58 - pull * 0.2, 1.85 + pull * 0.8, 0.18, 0xffb426, heading)
      box(px, y + 2 + pull * 0.6, pn, 0.59 - pull * 0.2, 0.1, 0.2, 0x29394a, heading)
    }
  }
}

export function drawCourier(box, s) {
  const base = fallHeight(s)
  drawTrike(box, s.parked || s, s.parked ? s.parked.y : base, s.panels, s.weaveTicks)
  const y = base + (s.parked ? 0 : 0.65)
  const sin = Math.sin(s.heading), cos = Math.cos(s.heading)
  for (const side of [-0.19, 0.19]) {
    box(s.x + side * cos, y + 0.35, s.n - side * sin, 0.27, 0.7, 0.36, 0x26344a, s.heading)
  }
  const lean = 0.4 * s.bank
  const x = s.x + lean * cos, n = s.n - lean * sin
  box(x, y + 1, n, 0.83, 0.77, 0.52, 0xc93e2e, s.heading)
  box(x + lean * cos, y + 1.62, n - lean * sin, 0.62, 0.58, 0.63, 0xf3593a, s.heading)
  box(x - 0.32 * sin, y + 1, n - 0.32 * cos, 0.48, 0.49, 0.24, 0xffefd2, s.heading)
}

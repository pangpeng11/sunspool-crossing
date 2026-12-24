import { fallHeight } from '../gameplay/Travel.js'

export function drawCourier(box, s) {
  const y = fallHeight(s)
  const sin = Math.sin(s.heading), cos = Math.cos(s.heading)
  for (const side of [-0.19, 0.19]) {
    box(s.x + side * cos, y + 0.35, s.n - side * sin, 0.27, 0.7, 0.36, 0x26344a, s.heading)
  }
  box(s.x, y + 1, s.n, 0.83, 0.77, 0.52, 0xc93e2e, s.heading)
  box(s.x, y + 1.62, s.n, 0.62, 0.58, 0.63, 0xf3593a, s.heading)
  box(s.x - 0.32 * sin, y + 1, s.n - 0.32 * cos, 0.48, 0.49, 0.24, 0xffefd2, s.heading)
}

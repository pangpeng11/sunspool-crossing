import { HZ, WALK, RUN, WATER } from '../core/Constants.js'
import { shore } from '../level/Atlas.js'

export function walk(s, right, forward, run) {
  if (s.fall) {
    s.fall++
    if (fallHeight(s) <= WATER) {
      Object.assign(s, s.safe)
      s.fall = 0
      s.recovered = HZ
      if (!s.raised) s.ticks += 5 * HZ
    }
    return
  }
  if (s.recovered) s.recovered--
  if (!s.raised && (s.ticks || right || forward)) s.ticks++
  if (!right && !forward) return

  const distance = (run ? RUN : WALK) / HZ
  s.heading = s.yaw + Math.atan2(right, forward)
  s.x += Math.sin(s.heading) * distance
  s.n += Math.cos(s.heading) * distance
  if (!shore(s.x, s.n)) s.fall = 1
  else if (shore(s.x, s.n, 1)) {
    s.safe.x = s.x
    s.safe.n = s.n
  }
}

export function fallHeight(s) {
  return -4.9 * (s.fall / HZ) ** 2
}

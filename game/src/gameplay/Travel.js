import { HZ, WALK, RUN, WATER, REACH, TRIKE } from '../core/Constants.js'
import { elevation, shore } from '../level/Atlas.js'

export function trikeAction(s) {
  if (s.phase !== 'play' || s.fall || s.speed) return null
  if (!s.parked) return 'Park trike'
  return Math.hypot(s.x - s.parked.x, s.n - s.parked.n) <= REACH ? 'Mount trike' : null
}

export function mountOrPark(s) {
  if (!trikeAction(s)) return
  if (s.parked) {
    Object.assign(s, s.parked)
    s.parked = null
    s.yaw = s.heading
    return
  }
  // Keep the trike's recovery point when the courier walks to another bank.
  const { x, n, y, heading, safe } = s
  for (const turn of [90, -90, 0, 180, 45, -45, 135, -135]) {
    const angle = heading + turn * Math.PI / 180
    const px = x + 2.7 * Math.sin(angle), pn = n + 2.7 * Math.cos(angle)
    const height = elevation(px, pn, 1, false, s.spans)
    if (height === null) continue
    s.parked = { x, n, y, heading, safe }
    s.safe = { x: px, n: pn, y: height }
    Object.assign(s, s.safe)
    return
  }
}

function drive(s, steer, throttle, brake) {
  const stop = brake || throttle * s.speed < 0
  const target = stop ? 0 : throttle < 0 ? -TRIKE.reverse : throttle * TRIKE.caps[s.panels]
  const step = (stop ? TRIKE.brake : throttle ? TRIKE.acceleration : TRIKE.coast) / HZ
  const before = s.speed
  const delta = target - before
  s.speed = Math.abs(delta) <= step + 1e-9 ? target : before + Math.sign(delta) * step
  const distance = (before + s.speed) / (2 * HZ)
  const turn = steer * distance / (4 + 0.4 * Math.abs(s.speed))
  s.heading += turn
  s.yaw += turn
  s.bank = s.speed ? s.bank + (turn * s.speed - s.bank) * 0.15 : 0
  return distance
}

export function travel(s, right, forward, run, brake) {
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
  let distance
  if (s.parked) {
    s.speed = right || forward ? (run ? RUN : WALK) : 0
    if (s.speed) s.heading = s.yaw + Math.atan2(right, forward)
    distance = s.speed / HZ
  } else distance = drive(s, right, forward, brake)
  if (!s.raised && (s.ticks || distance)) s.ticks++
  if (!distance) return

  const x = s.x + Math.sin(s.heading) * distance
  const n = s.n + Math.cos(s.heading) * distance
  const y = elevation(x, n, 0, !s.parked, s.spans)
  if (y === null) {
    s.speed = s.bank = 0
    if (!s.parked && shore(x, n, 0, s.spans)) return
    s.fall = 1
  } else {
    s.y = y
    if (shore(x, n, 1, s.spans)) {
      s.safe.x = x
      s.safe.n = n
      s.safe.y = y
    }
  }
  s.x = x
  s.n = n
}

export function fallHeight(s) {
  return s.y - 4.9 * (s.fall / HZ) ** 2
}

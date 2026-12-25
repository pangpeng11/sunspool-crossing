import { HZ, WAKE_TICKS, WALK, RUN, WATER, REACH, TRIKE } from '../core/Constants.js'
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
    s.sway = 0
    // Keep the player's orbit; mounting must not snap the camera behind.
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
  const pitch = stop ? Math.sign(s.speed) * 0.13 : 0
  s.dive = s.speed ? (s.dive + (pitch - s.dive) * 0.22) * Math.min(1, Math.abs(s.speed) / 3) : 0
  if (Math.abs(s.dive) < 0.005) s.dive = 0
  return distance
}

export function strideLength(speed) {
  return speed > WALK ? 3.2 : 2.4
}

const GRAVITY = 9.8
export function travel(s, right, forward, run, brake) {
  if (s.fall) {
    s.fall++
    if (s.splash) {
      // Settle in the water: sink a little, bob, foam ring spreads (drawn
      // from s.splash), then the usual recovery with its +5 s penalty.
      s.splash++
      s.fallY = WATER - 0.55 + 0.18 * Math.sin(s.splash / 6) * Math.exp(-s.splash / 30)
      s.fallVx *= 0.92
      s.fallVn *= 0.92
      s.x += s.fallVx / HZ
      s.n += s.fallVn / HZ
      if (s.splash > HZ * 0.9) {
        Object.assign(s, s.safe)
        s.fall = 0
        s.splash = 0
        s.fallY = null
        s.fallVx = s.fallVn = s.fallVy = 0
        s.speed = s.walkSpeed = s.gait = 0
        s.recovered = HZ
        if (!s.result) s.ticks += 5 * HZ
      }
      return
    }
    // Real fall: gravity accelerates downward, forward momentum carries
    // the courier/trike out over the water instead of dropping straight.
    s.fallVy -= GRAVITY / HZ
    const drag = Math.exp(-0.12 / HZ)
    s.fallVx *= drag
    s.fallVn *= drag
    s.x += s.fallVx / HZ
    s.n += s.fallVn / HZ
    s.fallY += s.fallVy / HZ
    if (s.fallY <= WATER) {
      s.fallY = WATER
      s.splash = 1
      s.splashSpeed = Math.abs(s.fallVy)
    }
    return
  }
  if (s.recovered) s.recovered--
  let distance
  const heading = s.heading
  if (s.parked) {
    // Smooth locomotion: speed ramps instead of snapping 0<->walk/run,
    // heading turns toward the input direction at a finite rate, and the
    // stride phase advances by real distance and eases out through `gait`
    // instead of resetting, so limbs never jump between frames.
    const target = right || forward ? (run ? RUN : WALK) : 0
    const rate = (target > s.walkSpeed ? 16 : 22) / HZ
    s.walkSpeed += Math.max(-rate, Math.min(rate, target - s.walkSpeed))
    if (Math.abs(s.walkSpeed) < 0.02 && !target) s.walkSpeed = 0
    s.speed = s.walkSpeed
    if (right || forward) {
      const want = s.yaw + Math.atan2(right, forward)
      const delta = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading))
      s.heading += delta * (1 - Math.exp(-11 / HZ))
    }
    distance = s.walkSpeed / HZ
    if (distance) s.stride = (s.stride + distance / strideLength(Math.max(s.walkSpeed, 1))) % 1
    const gaitTarget = Math.min(1, s.walkSpeed / WALK)
    s.gait += (gaitTarget - s.gait) * (1 - Math.exp(-9 / HZ))
    s.sway = 0.82 * s.sway + 0.5 * Math.sin(s.heading - heading)
  } else distance = drive(s, right, forward, brake)
  if (!s.result && (s.ticks || distance)) s.ticks++
  if (!distance) return

  const sin = Math.sin(s.heading), cos = Math.cos(s.heading)
  const x = s.x + sin * distance
  const n = s.n + cos * distance
  const y = elevation(x, n, 0, !s.parked, s.spans)
  if (!s.parked && (!s.speed || y === null)) s.wake.length = 0
  if (y === null) {
    if (!s.parked && shore(x, n, 0, s.spans)) { s.speed = 0; return }
    // Leave the track with the momentum we had: horizontal velocity from
    // current speed/heading, vertical from the slope we were riding.
    const pace = s.parked ? s.walkSpeed : s.speed
    s.fallVx = Math.sin(s.heading) * pace
    s.fallVn = Math.cos(s.heading) * pace
    s.fallVy = 0
    s.fallY = s.y
    s.splash = 0
    s.speed = s.bank = s.steer = s.dive = 0
    s.walkSpeed = 0
    s.fall = 1
  } else {
    s.y = y
    if (!s.parked) {
      const turn = s.heading - heading
      s.roll += distance
      s.corner += turn
      s.steer = s.speed ? Math.atan(1.82 * turn / distance) : 0
      if (s.speed) {
        // Recycle the oldest contact after two fifths of a second.
        const sample = s.wake.length > WAKE_TICKS ? s.wake.shift() : {}
        sample.x = x
        sample.y = y
        sample.n = n
        sample.sin = sin
        sample.cos = cos
        s.wake.push(sample)
      }
    }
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
  return s.fall && s.fallY !== null && s.fallY !== undefined ? s.fallY : s.y
}

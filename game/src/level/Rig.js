import { TRIKE, WAKE_TICKS, WEAVE_TICKS } from '../core/Constants.js'
import { fallHeight, strideLength } from '../gameplay/Travel.js'
import { elevation } from './Atlas.js'

const ink = 0x19253a, indigo = 0x344569, ivory = 0xfff1c9

export function drawCourier(s, project, corners, solid, quad) {
  const rig = s.parked || s
  const base = fallHeight(s)
  let origin = rig, floor = s.parked ? rig.y : base
  let sin = Math.sin(rig.heading), cos = Math.cos(rig.heading)
  let tilt = 0, dive = 0

  // Local axes are right, up and forward. Bank about the axle, leaving tires on the road.
  function point(i, x, y, z) {
    const u = x + tilt * (y - 0.5)
    const v = z + dive * (y - 0.5)
    project(corners[i], origin.x + u * cos + v * sin, floor + y - tilt * x - dive * z, -origin.n + u * sin - v * cos)
  }

  function part(x, y, z, w, h, d, color, dx = 0, dz = 0, taper = 1) {
    for (let i = 0; i < 8; i++) {
      const top = i & 2, scale = top ? taper : 1
      point(i, x + (top ? dx : 0) + (i & 1 ? w : -w) * scale / 2, y + (top ? h : 0),
        z + (top ? dz : 0) + (i & 4 ? -d : d) * scale / 2)
    }
    solid(color)
  }

  function wheel(side) {
    const z = side ? -0.7 : 1.12
    const x = rig.x + side * cos + z * sin, n = rig.n - side * sin + z * cos
    const hub = 0.51 + ((elevation(x, n, 0, true, s.spans) ?? rig.y) - rig.y)
    const steer = side ? 0 : s.steer
    const a = Math.sin(steer), b = Math.cos(steer)
    // The outside tire travels one extra metre per radian of turn.
    const roll = (s.roll - side * s.corner) / 0.47
    for (let i = 0; i <= 12; i++) {
      const angle = roll + i * Math.PI / 6
      const up = Math.cos(angle), forward = Math.sin(angle)
      for (let j = 0; j < 4; j++) {
        const u = j & 1 ? 0.15 : -0.15, r = j < 2 ? 0.47 : 0.32
        point(4 + j, side + u * b + r * forward * a, hub + r * up, z - u * a + r * forward * b)
      }
      if (i) {
        const [l, r, a, b, m, n, c, d] = corners
        quad(l, r, n, m, i === 1 ? 0x497188 : ink, 0.82 + 0.18 * up)
        quad(l, a, c, m, 0x25395b)
        quad(r, b, d, n, 0x111e36)
      }
      for (let j = 0; j < 4; j++) corners[j].set(corners[j + 4])
    }
    part(side, hub - 0.09, z, 0.41, 0.18, 0.18, ivory)
    for (let i = 0; i < 3; i++) {
      const angle = roll + i * Math.PI / 3
      const u = 0.34 * Math.sin(angle), v = 0.34 * Math.cos(angle)
      for (let j = 0; j < 8; j++) {
        const d = j & 1 ? 0.12 : -0.12, t = j & 2 ? 1 : -1, w = j & 4 ? 0.11 : -0.11
        const f = t * u + w * v
        point(j, side + d * b + f * a, hub + t * v - w * u, z + f * b - d * a)
      }
      solid(i ? 0x5788a0 : ivory)
    }
  }

  function saltWake(side) {
    const spray = Math.abs(s.dive) * 8
    const speed = Math.min(1, Math.abs(s.speed) / 8)
    for (let j = 0; j < s.wake.length; j++) {
      const p = s.wake[s.wake.length - 1 - j], t = j / WAKE_TICKS
      const curl = Math.sin(4 * t) * spray
      const spread = 1 + speed * (0.88 * t + 0.45 * curl)
      const width = speed * (1 - t) * (0.15 + 0.19 * spray)
      const height = p.y + 0.13 + speed * (0.18 * t + 0.52 * curl * curl)
      for (let k = 0; k < 4; k++) {
        const offset = k < 2 ? 2 * k - 1 : k === 2 ? -0.56 : 1.32 + 0.52 * Math.sin(41 * t)
        const u = side * (spread + width * offset)
        project(corners[4 + k], p.x + u * p.cos - 0.7 * p.sin,
          height + (k < 2 ? 0 : 0.024 + (k === 3 ? width : 0)), -p.n + u * p.sin + 0.7 * p.cos)
      }
      if (j) {
        const [a, b, c, d, e, f, g, h] = corners
        quad(a, b, f, e, 0x248e9d)
        quad(c, d, h, g, 0xf5ffef)
        quad(b, d, h, f, 0x7de2d7)
      }
      for (let k = 0; k < 4; k++) corners[k].set(corners[k + 4])
    }
  }

  for (const side of [-1, 1]) saltWake(side)
  for (const side of [0, -1, 1]) wheel(side)
  part(0, 0.4, -0.7, 2, 0.2, 0.19, 0x233659)
  tilt = 0.29 * s.bank
  dive = s.dive
  part(0, 0.31, 0, 0.57, 0.37, 1.85, indigo, 0, 0, 1.22)
  part(0, 0.64, -0.19, 0.72, 0.13, 0.94, 0x182744)
  part(0, 0.48, -1.05, 0.52, 0.13, 0.12, dive ? 0xff2010 : 0xc84134)
  part(0, 0.59, 0.83, 0.14, 0.74, 0.16, 0x244569, 0, -0.23)
  part(0, 1.29, 0.6, 1.07, 0.09, 0.1, 0x182744)
  const wind = s.parked ? 0 : Math.abs(s.speed) / TRIKE.caps[2] + Math.abs(s.slip || 0) * 0.45 + (s.boostTicks ? 0.25 : 0)
  const time = (s.clock || 0) / 60
  // Ambient breeze blows toward the north-west; crosswind is its lateral
  // component against the heading, apparent wind grows with speed.
  const breeze = 0.16 + 0.07 * Math.sin(time * 0.7)
  const crosswind = breeze * Math.sin(s.heading - 2.35) + (s.parked ? 0 : s.bank * 0.35)
  for (let i = 0; i < s.panels; i++) {
    const side = i ? 1 : -1
    const pull = i === s.panels - 1 ? s.weaveTicks / WEAVE_TICKS : 0
    const spread = 1 - 0.89 * pull
    const rise = 2.08 - 1.57 * pull
    const rake = 0.67 * spread + wind * 0.22
    part(0.74 * side, 0.51, -0.7, 0.09, rise + 0.57, 0.1, 0x172947, side * rake, 0.76 * spread)
    // Reef the paid wing down its spar. The zigzag becomes the seam across the cut.
    function sail(k, u, t) {
      const edge = u * (1 - t)
      const mast = (0.5 + t * rise) / (rise + 0.57)
      // Cloth physics, cheaply: billow belly grows with apparent wind,
      // flap ripples travel from mast to leech, crosswind leans the whole
      // panel, acceleration (dive) surges it. Idle breeze still breathes.
      const belly = Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, t * 1.15))
      const flap = Math.sin(time * (5 + 9 * wind) - u * 7 - t * 3 + side * 1.7)
      const billow = belly * (0.05 + 0.34 * wind + 0.1 * Math.abs(s.dive)) * spread
      const ripple = flap * (0.012 + 0.05 * wind) * u * spread
      point(k, side * (0.74 + mast * rake + edge * (2 + 0.24 * wind) * spread)
        + crosswind * t * 0.22 * spread,
        1.01 + t * rise + 0.27 * edge + ripple * 0.6,
        -0.7 + spread * (0.76 * mast - (0.87 + 0.28 * wind) * edge) - billow - ripple)
    }
    function strip(u, v, a, b, c, d, color) {
      sail(0, u, a)
      sail(1, v, b)
      sail(2, v, c)
      sail(3, u, d)
      quad(corners[0], corners[1], corners[2], corners[3], color)
    }
    // Eight cloth columns so billow and flap read as curves, not facets.
    const band = (a, b, color) => {
      for (let j = 0; j < 8; j++) strip(j / 8, (j + 1) / 8, a, a, b, b, color(j))
    }
    band(0, 0.055, () => 0xbf4923)
    band(0.055, 0.2, () => 0xffb426)
    const seamAt = u => 0.385 + 0.105 * Math.cos(u * Math.PI * 4)
    for (let j = 0; j < 8; j++) {
      const u = j / 8, v = u + 0.125, a = seamAt(u), b = seamAt(v)
      strip(u, v, 0.2, 0.2, b, a, j % 2 ? 0xffc31b : 0xffa616)
      strip(u, v, a, b, b + 0.07, a + 0.07, 0x223458)
      strip(u, v, a + 0.07, b + 0.07, 0.78, 0.78, j % 2 ? 0xffcf2d : 0xffdc49)
    }
    band(0.78, 0.83, () => ivory)
    band(0.83, 1, () => 0xf75c20)
    band(-0.04, 0, () => 0x223458)
    band(-0.055, -0.04, () => ivory)
  }

  origin = s
  sin = Math.sin(s.heading)
  cos = Math.cos(s.heading)
  floor = base
  const riding = !s.parked
  const walking = !riding && (s.gait ?? (s.speed > 0 ? 1 : 0)) > 0.02
  const gait = riding ? 1 : (s.gait ?? 1)
  const stride = Math.sin(s.stride * 2 * Math.PI)
  const hip = riding ? 0.93 : 0.71 + 0.065 * gait * Math.abs(stride)
  const shoulder = hip + (riding ? 0.72 - 0.09 * wind : 0.62)
  const reach = riding ? 0.14 + 0.19 * wind : gait * 0.14
  const lean = 0.54 * s.bank + (s.fall && !s.splash ? Math.max(-0.35, Math.min(0.35, -(s.fallVy || 0) * 0.03)) : 0)
  const scarlet = 0xfe3922

  const pedal = s.roll * 0.92
  for (const side of [-1, 1]) {
    const step = (s.stride + (side < 0 ? 0.5 : 0)) % 1
    const lift = Math.max(0, (step - 0.34) / 0.66)
    // During stance the boot moves back exactly as far as the hip advances.
    const reachBack = 0.17 - step + lift * lift * (3 - 2 * lift)
    const foot = riding ? 0.28 + side * 0.15 * Math.sin(pedal) : walking ? gait * reachBack * strideLength(Math.max(s.speed, 1)) : 0
    const leg = side * (riding ? 0.44 : 0.17)
    const ground = riding ? 0 : elevation(s.x + leg * cos + foot * sin, s.n - leg * sin + foot * cos, 0, false, s.spans)
    const ankle = riding ? 0.31 + side * 0.15 * Math.cos(pedal)
      : (ground ?? s.y) - s.y + 0.04 + (walking ? gait * 0.26 * Math.sin(Math.PI * lift) : 0)
    const knee = riding ? foot * 0.55 + 0.33 : foot / 2 + 0.06 + ankle * 0.47
    const bend = riding ? 0.82 + ankle * 0.48 : (ankle + hip) / 2 + 0.06
    part(leg, ankle, foot + 0.055, 0.24, 0.18, 0.39, 0x18243e, 0, -0.04, 0.87)
    part(leg, ankle + 0.14, foot, 0.2, bend - ankle - 0.07, 0.21, 0x364364, 0, knee - foot)
    part(leg, bend - 0.07, knee, 0.22, hip - bend + 0.18, 0.27, 0x233451, side * 0.17 - leg, -knee)
    if (riding) part(leg, ankle - 0.05, foot, 0.33, 0.07, 0.18, 0x548098)
    const grip = side * 0.43
    const hand = riding ? 0.6 : 0.08 - foot
    const wrist = riding ? 1.34 : hip + 0.02 + foot * foot * 0.48
    part(grip, wrist - 0.08, hand, 0.18, 0.18, 0.21, 0x2a3858)
    part(grip, wrist, hand, 0.16, 0.17, 0.19, ivory, 0, -0.16)
    part(grip, wrist + 0.09, hand - 0.12, 0.2, shoulder - wrist, 0.26, 0xda2f22,
      lean - side * 0.1, reach - hand + 0.12, 1.13)
  }

  part(0, hip - 0.12, -0.08, 0.8, shoulder - hip + 0.16, 0.58, 0xe13220, lean, reach + 0.08, 0.83)
  part(lean, shoulder - 0.07, reach, 0.77, 0.17, 0.64, 0xad2028)
  const hood = shoulder + 0.36
  const nose = reach + 0.035
  function round(x, y, z, profile) {
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, b = a + Math.PI / 6
      for (let j = 0; j < profile.length; j++) {
        const [h, r, color] = profile[j]
        point(2, x + r * Math.cos(a), y + h, z + r * Math.sin(a))
        point(3, x + r * Math.cos(b), y + h, z + r * Math.sin(b))
        if (j) quad(corners[0], corners[1], corners[3], corners[2], color, 0.87 + 0.13 * Math.cos(a + 1))
        corners[0].set(corners[2])
        corners[1].set(corners[3])
      }
    }
  }
  round(lean, hood, nose, [
    [-0.29, 0.27], [-0.13, 0.39, scarlet], [0.16, 0.38, 0xf3593a],
    [0.33, 0.25, scarlet], [0.39, 0, 0xff6136]
  ])
  part(lean, hood - 0.15, nose + 0.34, 0.55, 0.32, 0.13, 0x2a233a, 0, 0, 0.9)
  for (const side of [-1, 1]) part(lean + side * 0.12, hood - 0.04, nose + 0.41, 0.055, 0.12, 0.04, ivory)

  const spool = lean / 2 + 0.07 * stride
  const back = reach / 2 - 0.43
  round(spool, hip, back, [
    [0, 0], [0, 0.26, 0xbb6d41], [0.09, 0.26, ivory], [0.09, 0.19, 0xde9664],
    [0.2, 0.19, ivory], [0.29, 0.19, 0x28747e], [0.4, 0.19, ivory],
    [0.4, 0.26, 0xbb6d41], [0.49, 0.26, ivory], [0.49, 0.09, ivory], [0.48, 0, 0x4f343a]
  ])

  // Scarf as a segmented cloth chain: each segment lags the one before,
  // lift and stream length follow apparent wind (speed + breeze), lateral
  // sway follows crosswind, bank and steering; idle it hangs and breathes.
  const pace = riding ? Math.abs(s.speed) / TRIKE.caps[2] : Math.min(1, Math.abs(s.speed) / 8)
  const flutter = 0.14 + pace * 0.95 + breeze * 0.35
  for (const side of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      for (let k = 0; k < 4; k++) {
        const t = (j + (k < 2 ? 0 : 1)) / 8
        const lag = t * t
        const wave = Math.sin(time * (6 + 11 * pace) - t * 9 + side * 1.3)
        const wave2 = Math.sin(time * (9 + 14 * pace) - t * 14 + side * 2.6)
        const drift = (riding ? s.bank * 0.9 - s.steer * 0.5 : s.sway) + crosswind * 1.6
        const x = lean - 0.24 + t * (side * 0.16 - 0.5 + drift * 0.85)
          + lag * (wave * flutter * 0.22 + crosswind * 0.8)
        const y = shoulder + 0.04 + (k === 0 || k === 3 ? -0.08 : 0.08)
          + t * (flutter * 0.62 - 0.62 + side * 0.18)
          + lag * (wave2 * flutter * 0.13 + Math.sin(time * 2.1 + side) * breeze * 0.25)
        const z = reach - 0.29 - t * (0.42 + 1.3 * flutter + side * 0.12)
          + lag * wave * flutter * 0.1
        point(k, x, y, z)
      }
      quad(corners[0], corners[1], corners[2], corners[3], j === 6 ? ivory : side < 0 ? scarlet : 0xbd2032)
    }
  }
}

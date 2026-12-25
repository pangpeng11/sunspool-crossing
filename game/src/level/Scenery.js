import { WATER } from '../core/Constants.js'
import { ground, spans, home, bell, loft, tethers, ROAD_WIDTH } from './Atlas.js'

const SUN = 0.9 // world bearing
const hash = k => { const v = Math.sin(k * 91.7) * 43758.5; return v - Math.floor(v) }
const clear = (x, n) => [home, loft, ...tethers, ...spans.flatMap(s => s.pads)]
  .every(p => Math.hypot(x - p.x, n - p.n) > 9)
const onRoad = (x, n) => ground.some(p => {
  if (p.kind === 'shelf') return false
  const dx = x - p.x, dn = n - p.n
  return Math.abs(dx * p.cos - dn * p.sin) < ROAD_WIDTH / 2 + 1 && Math.abs(dx * p.sin + dn * p.cos) < p.length / 2 + 1
})

// Scattered once. Ground litter goes anywhere off the road, tall props only on the rim.
const litter = [], props = []
ground.filter(p => p.kind === 'shelf').forEach((p, j) => {
  const at = (u, v) => ({ x: p.x + u * p.cos + v * p.sin, n: p.n - u * p.sin + v * p.cos, y: p.y })
  for (let i = 0; i < p.width * p.length / 45; i++) {
    const k = j * 997 + i, q = at((hash(k) - 0.5) * (p.width - 3), (hash(k + 0.3) - 0.5) * (p.length - 3))
    if (!onRoad(q.x, q.n) && clear(q.x, q.n)) litter.push({ ...q, k })
  }
  if (p.width < 30) return
  for (let i = 0; i < 24; i++) {
    const side = i % 4, t = (Math.floor(i / 4) - 2.5) / 6
    const u = side < 2 ? (side ? 0.5 : -0.5) * (p.width - 4) : t * p.width
    const v = side < 2 ? t * p.length : (side - 2.5) * (p.length - 4)
    const q = at(u, v), k = j * 31 + i
    if (!onRoad(q.x, q.n) && clear(q.x, q.n)) props.push({ ...q, k, yaw: p.yaw + (side < 2 ? 0 : Math.PI / 2) })
  }
})

export function createScenery(project, corners, box, quad) {
  // A flat polygon of four points. Alpha below 1 tints whatever lies under it.
  function flat(points, color, alpha = 1) {
    points.forEach(([x, y, n], i) => project(corners[i], x, y, -n))
    quad(corners[0], corners[1], corners[2], corners[3], color, 1, 0, alpha)
  }
  function disc(x, y, n, rx, rn, color, alpha) {
    const at = i => [x + rx * Math.cos(i * Math.PI / 4), y, n + rn * Math.sin(i * Math.PI / 4)]
    for (let i = 0; i < 8; i += 2) flat([[x, y, n], at(i), at(i + 1), at(i + 2)], color, alpha)
  }
  // Cast away from the sun, further for taller things.
  function shadow(x, y, n, r, height = 0) {
    const throwTo = height * 0.55
    for (let i = 0; i <= 2; i++) {
      const t = height ? i / 2 : 0
      disc(x - Math.sin(SUN) * throwTo * t, y + 0.12 + i * 0.002, n - Math.cos(SUN) * throwTo * t,
        r * (1 - 0.2 * t), r * (1 - 0.2 * t), 0x23285a, height ? 0.14 : 0.3)
      if (!height) return
    }
  }

  // Screen space: a vertex at depth 1 lands where its x and y say.
  function sky(s, gl, flush) {
    const far = (bearing, height) => {
      project(corners[7], s.x + 4000 * Math.sin(bearing), height, -s.n - 4000 * Math.cos(bearing))
      const [x, y, z] = corners[7]
      return z > 0 ? [x / z, y / z] : null
    }
    const horizon = (far(s.yaw, WATER) ?? [0, 0])[1]
    const paint = (points, color, alpha = 1) => {
      points.forEach(([x, y], i) => corners[i].set([x, y, 1]))
      quad(corners[0], corners[1], corners[2], corners[3], color, 1, 0, alpha)
    }
    const band = (a, b, color) => paint([[-1, a], [1, a], [1, b], [-1, b]], color)
    gl.depthMask(false)
    const stops = [[-2, 0xf6dcc0], [0.04, 0xf6dcc0], [0.16, 0xd5e6e8], [0.45, 0x9cc7df], [3, 0x6fa6d2]]
    for (let i = 1; i < stops.length; i++) band(horizon + stops[i - 1][0], horizon + stops[i][0], stops[i][1])
    const blob = (p, rx, ry, color, alpha) => {
      for (let i = 0; i < 12; i += 2) {
        const at = j => [p[0] + rx * Math.cos(j * Math.PI / 6), p[1] + ry * Math.sin(j * Math.PI / 6)]
        paint([p, at(i), at(i + 1), at(i + 2)], color, alpha)
      }
    }
    const sun = far(SUN, 900)
    if (sun) for (const [r, a] of [[0.16, 0.18], [0.09, 0.35], [0.055, 1]]) blob(sun, r, r * 1.7, 0xfff0b8, a)
    for (let i = 0; i < 9; i++) {
      const p = far(i * 0.72 + s.clock * 0.00003, 450 + 500 * hash(i))
      if (!p || Math.abs(p[0]) > 2) continue
      const w = 0.12 + 0.1 * hash(i + 0.5)
      for (const [dx, dy, k] of [[0, 0, 1], [-0.7, -0.01, 0.65], [0.75, -0.015, 0.55]]) {
        blob([p[0] + dx * w, p[1] + dy], w * k, w * k * 0.55, 0xfff8ea, 0.8)
      }
    }
    flush()
    gl.depthMask(true)
  }

  const near = (s, p, r) => Math.abs(p.x - s.x) < r && Math.abs(p.n - s.n) < r

  function land(s) {
    for (const q of litter) {
      if (!near(s, q, 110)) continue
      const { x, y, n, k } = q, r = 0.5 + 2.5 * hash(k + 1)
      disc(x, y + 0.02 + 0.015 * hash(k), n, r, r * 0.7, k % 2 ? 0x9c5a3c : 0xffd9a0, 0.22)
      if (k % 3 === 0) {
        for (const d of [-0.25, 0, 0.25]) flat([[x + d - 0.1, y, n], [x + d + 0.1, y, n],
          [x + d * 2.2, y + 0.55 - Math.abs(d), n], [x + d * 2.2, y + 0.55 - Math.abs(d), n]], d ? 0x4f7d5a : 0x6f9a5f)
      } else if (k % 3 === 1) box(x, y + 0.08, n, 0.5, 0.2, 0.4, 0x8d7b78, k)
    }
    // Stitch lines on the road, planks by the harbor.
    for (const p of ground) {
      if (p.kind !== 'road' || !near(s, p, 120 + p.length / 2)) continue
      const at = (u, v) => [p.x + u * p.cos + v * p.sin, p.y + 0.06 + v * p.grade, p.n - u * p.sin + v * p.cos]
      const strip = (u, w, a, b, color, alpha) => flat([at(u - w, a), at(u + w, a), at(u + w, b), at(u - w, b)], color, alpha)
      for (const side of [-1, 1]) strip(side * (ROAD_WIDTH / 2 - 1.1), 0.07, -p.length / 2, p.length / 2, 0x18737b, 0.45)
      for (let v = -p.length / 2 + 1; v < p.length / 2; v += 2.4) {
        const [x, , n] = at(0, v)
        if (Math.hypot(x - s.x, n - s.n) > 70) continue
        if (Math.hypot(x - home.x, n - home.n) < 90) strip(0, ROAD_WIDTH / 2 - 1.3, v, v + 0.12, 0x8a4a35, 0.55)
        else for (let c = -2; c <= 2; c++) strip(c * 1.8 + hash(v + c), 0.45, v, v + 0.7, 0xb9764f, 0.2)
      }
    }
  }

  function dressing(s) {
    for (const { x, y, n, k, yaw } of props) {
      if (!near(s, { x, n }, 150)) continue
      const kind = k % 5
      shadow(x, y, n, 1.2)
      if (kind === 0) {
        box(x, y + 0.6, n, 1.2, 1.2, 1.2, 0xc98a4b, yaw)
        box(x, y + 0.6, n, 1.26, 0.18, 1.26, 0x6b3d2e, yaw)
        box(x + 0.2, y + 1.55, n, 0.75, 0.7, 0.75, 0xdca463, yaw + 0.5)
      } else if (kind === 1) {
        for (const d of [-0.5, 0.6]) {
          box(x + d, y + 0.65, n + d / 2, 0.85, 1.3, 0.85, 0x9c5146, yaw + d)
          for (const h of [0.3, 1]) box(x + d, y + h, n + d / 2, 0.92, 0.12, 0.92, 0x20354f, yaw + d)
        }
      } else if (kind === 2) {
        box(x, y + 2, n, 0.18, 4, 0.18, 0x20354f)
        box(x, y + 4.15, n, 0.6, 0.6, 0.6, 0xffd36b, 0.78)
        box(x, y + 4.55, n, 0.85, 0.18, 0.85, 0x20354f, 0.78)
      } else if (kind === 3) {
        for (const d of [-2, 0, 2]) box(x + d * Math.sin(yaw), y + 0.55, n + d * Math.cos(yaw), 0.18, 1.1, 0.18, 0x6b3d2e)
        for (const h of [0.45, 0.9]) box(x, y + h, n, 0.1, 0.12, 4.2, 0xfff1d0, -yaw)
      } else {
        box(x, y + 0.8, n, 0.35, 1.6, 0.35, 0x6b3d2e)
        for (let i = 0; i < 3; i++) box(x, y + 1.8 + i * 0.7, n, 2.2 - i * 0.6, 0.9, 2.2 - i * 0.6,
          [0x2f6b52, 0x3f8560, 0x5a9d68][i], k + i * 0.6)
      }
    }
  }

  function water(s) {
    const t = s.clock / 60
    for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) {
      const gx = Math.floor(s.x / 17) + i, gn = Math.floor(s.n / 17) + j, k = gx * 57 + gn
      const x = gx * 17 + 12 * hash(k) + 2.5 * Math.sin(t * 0.6 + k), n = gn * 17 + 12 * hash(k + 0.7)
      const w = 3 + 6 * hash(k + 2), y = WATER + 0.05
      flat([[x - w, y, n], [x, y, n + 0.7], [x + w, y, n], [x, y, n - 0.1]], k % 2 ? 0x4aa6d6 : 0x0f3d74, 0.55)
      const glint = Math.sin(t * 2.3 + k * 7)
      if (glint > 0.8) flat([[x + 3 - glint, y, n + 4], [x + 3, y, n + 4.3], [x + 3 + glint, y, n + 4],
        [x + 3, y, n + 3.7]], 0xfffbe0)
    }
  }

  // Moored off the quay and birds wheeling over the harbor and the bell.
  function life(s) {
    const t = s.clock / 60
    for (let i = 0; i < 6; i++) {
      const x = home.x + (i % 2 ? 1 : -1) * (44 + i * 9), n = home.n - 55 - (i % 3) * 11
      if (!near(s, { x, n }, 220)) continue
      const y = WATER + 0.5 + 0.15 * Math.sin(t * 1.4 + i)
      box(x, y, n, 2.6, 0.9, 7, [0xc34836, 0x18737b, 0xffb426][i % 3], i * 0.5)
      box(x, y + 0.55, n, 2.9, 0.2, 7.4, 0xfff1d0, i * 0.5)
      box(x, y + 3.4, n, 0.18, 6, 0.18, 0x20354f)
      flat([[x, y + 6.2, n], [x, y + 1.6, n], [x + 2.8, y + 1.6, n], [x + 2.8, y + 1.6, n]], 0xfff1d0)
    }
    for (const [c, seed] of [[home, 0], [bell, 1]]) for (let i = 0; i < 6; i++) {
      const a = t * 0.25 + i * 1.05 + seed, r = 28 + 6 * (i % 3)
      const x = c.x + r * Math.cos(a), n = c.n + 30 + r * Math.sin(a), y = c.y + 17 + 2 * i
      const flap = 0.5 * Math.sin(t * 7 + i)
      for (const side of [-1, 1]) flat([[x, y, n], [x - side * 1.3 * Math.sin(a), y + flap, n + side * 1.3 * Math.cos(a)],
        [x + 0.5 * Math.sin(a), y, n - 0.5 * Math.cos(a)], [x, y - 0.15, n]], 0x2b3f5c)
    }
  }

  return { sky, shadow, land, water, life, dressing }
}

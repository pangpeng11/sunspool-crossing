import { WATER } from '../core/Constants.js'
import { ground, spans, home, needle, fans, mill, bell, loft, tethers, ROAD_WIDTH } from './Atlas.js'

const SUN = 0.9 // bearing of the drawn disc, matching the key light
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
  for (let i = 0; i < 44; i++) {
    const side = i % 4, t = (Math.floor(i / 4) - 5) / 11.5
    const u = side < 2 ? (side ? 0.5 : -0.5) * (p.width - 3 - 5 * (i % 8 > 3)) : t * p.width
    const v = side < 2 ? t * p.length : (side - 2.5) * (p.length - 3 - 5 * (i % 8 > 3))
    const q = at(u, v), k = j * 31 + i
    if (!onRoad(q.x, q.n) && clear(q.x, q.n)) props.push({ ...q, k, yaw: p.yaw + (side < 2 ? 0 : Math.PI / 2) })
  }
})

// Road shoulders outside the painted lane.
for (const [j, p] of ground.entries()) {
  if (p.kind !== 'road' || p.width < 16) continue
  for (let v = -p.length / 2 + 4; v < p.length / 2; v += 9) for (const side of [-1, 1]) {
    const u = side * (p.width / 2 - 1.2), k = j * 13 + Math.round(v + side * 3 + 900)
    const x = p.x + u * p.cos + v * p.sin, n = p.n - u * p.sin + v * p.cos
    if (clear(x, n)) props.push({ x, n, y: p.y + v * p.grade, k, yaw: p.yaw, road: true })
  }
}

// Distance from a point to a walkable rectangle.
const gap = (p, x, n) => {
  const dx = x - p.x, dn = n - p.n
  return Math.hypot(Math.max(0, Math.abs(dx * p.cos - dn * p.sin) - p.width / 2),
    Math.max(0, Math.abs(dx * p.sin + dn * p.cos) - p.length / 2))
}

// Islets of houses in the water beside the roads, well clear of anything walkable.
const islets = []
const solidGround = ground.concat(spans, spans.flatMap(s => s.pads))
for (const [j, p] of ground.entries()) {
  if (p.kind === 'stairs') continue
  for (let v = -p.length / 2; v <= p.length / 2; v += 30) for (const side of [-1, 1]) for (const off of [24, 52]) {
    const k = j * 101 + Math.round(v) * 7 + side * 3 + off
    const u = side * (p.width / 2 + off + 8 * hash(k))
    const x = p.x + u * p.cos + v * p.sin, n = p.n - u * p.sin + v * p.cos
    if (solidGround.every(q => gap(q, x, n) > 17) && islets.every(q => Math.hypot(q.x - x, q.n - n) > 25) &&
      [home, needle, fans, mill, loft].every(q => Math.hypot(q.x - x, q.n - n) > 55)) {
      islets.push({ x, n, k, yaw: p.yaw, top: Math.max(-1, p.y - 2) })
    }
  }
}

export function createClouds(project, corners, quad, clouds) {
  const g = (1 + Math.sqrt(5)) / 2
  const points = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g],
    [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(v => v.map(a => a / Math.hypot(1, g)))
  const faces = ['0,11,5', '0,5,1', '0,1,7', '0,7,10', '0,10,11', '1,5,9', '5,11,4', '11,10,2', '10,7,6', '7,1,8',
    '3,9,4', '3,4,2', '3,2,6', '3,6,8', '3,8,9', '4,9,5', '2,4,11', '6,2,10', '8,6,7', '9,8,1']
    .map(f => f.split(',').map(Number))
  const tones = [0xf8fafc, 0xeef5fb, 0xd5e4f0]
  return s => {
    for (let i = 0; i < 18; i++) {
      // Ride with the courier on a wide ring, high above anything reachable.
      const bearing = i * 0.35 + clouds.drift / 600, far = 420 + 220 * hash(i)
      const cx = s.x + far * Math.sin(bearing), cn = s.n + far * Math.cos(bearing)
      const cy = 45 + 90 * hash(i + 0.4)
      project(corners[0], cx, cy, -cn)
      if (corners[0][2] < 0 || Math.abs(corners[0][0]) > corners[0][2] + 80) continue
      for (const [dx, dy, r] of [[0, 0, 22], [-24, -5, 15], [23, -4, 17], [8, 9, 13]]) {
        for (const face of faces) {
          face.forEach((p, k) => project(corners[k], cx + (points[p][0] * r + dx) * Math.cos(bearing),
            cy + points[p][1] * r * 0.6 + dy, -cn + (points[p][0] * r + dx) * Math.sin(bearing) + points[p][2] * r * 0.5))
          const [a, b, c] = corners
          // Draw only the near side: without depth, far faces would paint over it.
          if (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]) <= 0) continue
          const up = face.reduce((sum, p) => sum + points[p][1], 0)
          quad(a, b, c, c, tones[up > 0.8 ? 0 : up > -0.8 ? 1 : 2])
        }
      }
    }
  }
}

export function createScenery(project, corners, box, quad, lighting) {
  // A flat polygon of four points. Alpha below 1 tints whatever lies under it.
  function flat(points, color, alpha = 1) {
    points.forEach(([x, y, n], i) => project(corners[i], x, y, -n))
    quad(corners[0], corners[1], corners[2], corners[3], color, 1, 0, alpha)
  }
  function disc(x, y, n, rx, rn, color, alpha) {
    const at = i => [x + rx * Math.cos(i * Math.PI / 4), y, n + rn * Math.sin(i * Math.PI / 4)]
    for (let i = 0; i < 8; i += 2) flat([[x, y, n], at(i), at(i + 1), at(i + 2)], color, alpha)
  }
  // Two soft discs, thrown away from the key light further for taller things.
  const [kx, ky, kz] = lighting.key.from
  function shadow(x, y, n, r, height = 0) {
    const { color, alpha } = lighting.shadow
    const reach = Math.min(height, 14) * 0.5
    const cx = x - reach * kx / ky, cn = n + reach * kz / ky
    disc(cx, y + 0.12, cn, r * 1.25, r * 1.25, color, alpha * 0.6)
    disc(cx, y + 0.125, cn, r * 0.8, r * 0.8, color, alpha)
  }

  // Screen space: a vertex at depth 1 lands where its x and y say.
  function sky(s) {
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
    const fog = lighting.fog.color
    const stops = [[-2, fog], [0.05, fog], [0.3, 0xa9d8f2], [3, 0x74b4e6]]
    for (let i = 1; i < stops.length; i++) band(horizon + stops[i - 1][0], horizon + stops[i][0], stops[i][1])
    const blob = (p, rx, ry, color, alpha) => {
      for (let i = 0; i < 12; i += 2) {
        const at = j => [p[0] + rx * Math.cos(j * Math.PI / 6), p[1] + ry * Math.sin(j * Math.PI / 6)]
        paint([p, at(i), at(i + 1), at(i + 2)], color, alpha)
      }
    }
    const sun = far(SUN, 900)
    if (sun) for (const [r, a] of [[0.16, 0.18], [0.09, 0.35], [0.055, 1]]) blob(sun, r, r * 1.7, 0xfff0b8, a)
    // Screen-print cloud bands: long flat cream and pale-blue strata.
    for (let i = 0; i < 6; i++) {
      const h = horizon + 0.18 + i * 0.16, w = 0.5 + 0.45 * hash(i + 3)
      const cx = Math.sin(i * 2.4 + s.yaw) * 0.7
      blob([cx, h], w, 0.035 + 0.02 * hash(i), i % 2 ? 0xf6ead8 : 0xdceef8, 0.75)
    }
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

  // Logical placement: cargo and stalls only where goods move (harbor quay,
  // dye works yard, salt pans); road shoulders get lamps, signs, fences and
  // trees; open rim gets agave, rocks, cairns and trees. Nothing is pasted
  // at random: the zone decides what may stand there.
  function dressing(s) {
    for (const { x, y, n, k, yaw, road } of props) {
      if (!near(s, { x, n }, 150)) continue
      const harbor = Math.hypot(x - home.x, n - home.n) < 130
      const works = Math.hypot(x - mill.x, n - mill.n) < 90 || Math.hypot(x - fans.x, n - fans.n) < 90
      const pool = harbor ? [0, 1, 2, 4, 5, 0, 1, 3]
        : works ? [0, 1, 5, 2, 0, 1]
        : road ? [2, 6, 3, 8, 7, 2, 6]
        : [8, 7, 9, 8, 10, 7, 9]
      const kind = pool[Math.abs(k) % pool.length]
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
      } else if (kind === 4) {
        // Market stall with a striped awning.
        box(x, y + 0.7, n, 2.2, 0.25, 1.2, 0x8a5a3a, yaw)
        for (const d of [-1, 1]) box(x + d * Math.cos(yaw), y + 1.2, n - d * Math.sin(yaw), 0.14, 2.4, 0.14, 0x20354f)
        for (let i = -2; i <= 2; i++) box(x + i * 0.5 * Math.cos(yaw), y + 2.5, n - i * 0.5 * Math.sin(yaw),
          0.5, 0.18, 1.7, i % 2 ? 0xfff1d0 : 0xc34836, yaw)
        for (let i = -1; i <= 1; i++) box(x + i * 0.6, y + 1, n, 0.4, 0.35, 0.4, [0xffb426, 0x5a9d68, 0xe5556f][i + 1], k)
      } else if (kind === 5) {
        // Handcart.
        box(x, y + 0.75, n, 1.3, 0.55, 2, 0xa9673f, yaw)
        for (const d of [-0.8, 0.8]) box(x + d * Math.cos(yaw), y + 0.45, n - d * Math.sin(yaw), 0.18, 0.9, 0.9, 0x20354f, yaw)
        box(x, y + 1.2, n, 0.9, 0.45, 1.1, 0xe8c27a, yaw + 0.3)
      } else if (kind === 6) {
        // Signpost.
        box(x, y + 1.1, n, 0.18, 2.2, 0.18, 0x6b3d2e)
        box(x, y + 2, n, 1.5, 0.45, 0.12, 0xfff1d0, yaw)
        box(x, y + 1.45, n, 1.2, 0.4, 0.12, 0x18737b, yaw + 1.2)
      } else if (kind === 7) {
        // Rocks and a bush.
        box(x, y + 0.3, n, 1.4, 0.6, 1.1, 0x9a8d8a, k)
        box(x + 0.7, y + 0.5, n + 0.4, 0.9, 1, 0.9, 0x4f8f5f, k + 0.6)
        box(x + 0.7, y + 1.1, n + 0.4, 0.6, 0.6, 0.6, 0x6aa96c, k)
      } else if (kind === 9) {
        // Indigo agave rosette, the concept art's foreground plant.
        for (let i = 0; i < 7; i++) {
          const a = i * Math.PI * 2 / 7 + k, lean = 0.55 + 0.3 * hash(k + i)
          flat([[x, y, n], [x + 0.22 * Math.cos(a + 1.57), y, n + 0.22 * Math.sin(a + 1.57)],
            [x + lean * Math.cos(a), y + 1.5 + 0.5 * hash(k + i + 9), n + lean * Math.sin(a)],
            [x + lean * Math.cos(a), y + 1.5, n + lean * Math.sin(a)]], i % 2 ? 0x2b3a6e : 0x3a4a86)
        }
      } else if (kind === 10) {
        // Stone cairn marking the way, as in the concept art.
        for (let i = 0; i < 4; i++) box(x, y + 0.22 + i * 0.42, n, 1.1 - i * 0.22, 0.42, 0.9 - i * 0.18,
          [0x9a8d8a, 0xb0a49c, 0x8d7b78, 0xc4b8ae][i], k + i * 0.4)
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
    // Distant pale skyline across the water south of the harbor.
    if (near(s, home, 400)) for (let i = 0; i < 14; i++) {
      const x = home.x - 260 + i * 40 + 18 * hash(i), h = 26 + 70 * hash(i + 5) + (i === 9 ? 60 : 0)
      box(x, WATER + h / 2, home.n - 620 - 60 * hash(i + 8), 22 + 14 * hash(i + 2), h, 18, 0xa9c4dc)
    }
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

  function gable(x, y, n, w, d, color) {
    for (const side of [-1, 1]) {
      flat([[x - w / 2, y, n + side * d / 2], [x + w / 2, y, n + side * d / 2], [x + w / 2, y + 2.4, n], [x - w / 2, y + 2.4, n]], color)
      flat([[x + side * w / 2, y, n - d / 2], [x + side * w / 2, y, n + d / 2], [x + side * w / 2, y + 2.4, n],
        [x + side * w / 2, y + 2.4, n]], 0xfff1d0)
    }
  }

  function village(s) {
    for (const { x, n, k, yaw, top } of islets) {
      if (!near(s, { x, n }, 270)) continue
      project(corners[0], x, top, -n)
      const [sx, , sz] = corners[0]
      if (sz < -20 || Math.abs(sx) > sz + 30) continue
      box(x, (top + WATER) / 2, n, 15, top - WATER, 13, k % 2 ? 0xd99158 : 0xc9805a, yaw)
      box(x, WATER + 0.3, n, 17, 0.6, 15, 0x633a49, yaw)
      const homes = 1 + (k % 3 === 0 ? 0 : 1)
      for (let i = 0; i < homes; i++) {
        const hx = x + (i ? 3.8 : -2.5), hn = n + (i ? -2 : 1.5), h = 3.2 + 3 * hash(k + i)
        const w = i ? 4.4 : 6
        box(hx, top + h / 2, hn, w, h, 5, [0xfff8df, 0xffd9a0, 0xf2b8a0, 0xcfe3d4][(k + i) % 4])
        gable(hx, top + h, hn, w + 0.7, 5.8, [0xc34836, 0x18737b, 0xd9772f][(k + i) % 3])
        for (const face of [-1, 1]) {
          box(hx, top + 1, hn + face * 2.55, 1.1, 2, 0.15, 0x20354f)
          for (const d of [-w / 3.2, w / 3.2]) box(hx + d, top + h - 1.2, hn + face * 2.55, 0.9, 1, 0.15, 0x3d6f8f)
        }
      }
      if (!near(s, { x, n }, 140)) continue
      box(x - 6, top + 1.2, n - 5, 0.4, 2.4, 0.4, 0x6b3d2e)
      box(x - 6, top + 3.1, n - 5, 2.4, 1.8, 2.4, 0x3f8560, k)
      box(x + 6, top + 0.5, n + 5, 1, 1, 1, 0xc98a4b, k)
      box(x + 4.6, top + 0.6, n + 5.2, 0.8, 1.2, 0.8, 0x9c5146)
      // Washing strung between two posts.
      for (const d of [-6.5, -1.5]) box(x + d, top + 1.3, n + 5.5, 0.14, 2.6, 0.14, 0x20354f)
      box(x - 4, top + 2.5, n + 5.5, 5, 0.06, 0.06, 0x20354f)
      for (let i = 0; i < 3; i++) box(x - 5.5 + i * 1.5, top + 1.9, n + 5.5, 1, 1.1, 0.08, [0xfff1d0, 0xe5556f, 0x4089bc][i])
      // A jetty and a boat.
      box(x + 9, WATER + 0.5, n, 5, 0.25, 1.6, 0x8a5a3a)
      box(x + 12.5, WATER + 0.5, n + 1.8, 1.8, 0.8, 4.4, [0xc34836, 0x18737b, 0xffb426][k % 3], k)
    }
  }

  return { sky, shadow, land, water, life, dressing, village }
}

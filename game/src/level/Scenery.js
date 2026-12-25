import { WATER } from '../core/Constants.js'
import { ground, spans, home, needle, fans, mill, bell, loft, tethers, ROAD_WIDTH, junctions, elevation, roadLines } from './Atlas.js'

// Sun disc, key light and shadows all derive from lighting.key.from,
// so the visible sun is the actual light source, not a static decoration.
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
  // Fallback only, when the shadow-map framebuffer is unavailable: a soft
  // ellipse stretched along the sun azimuth, length growing with height.
  // With the map live this is a no-op; real shadows replace the blobs.
  const [kx, ky, kz] = lighting.key.from
  function shadow(x, y, n, r, height = 0) {
    if (lighting.shadow.map !== false) return
    const { color, alpha } = lighting.shadow
    const az = Math.hypot(kx, kz) || 1
    const dx = -kx / az, dn = kz / az // shadow direction in plan, away from the sun
    const length = r + Math.min(height, 16) * az / ky * 0.55
    const cx = x + dx * (length - r) / 2, cn = n + dn * (length - r) / 2
    for (const [scale, a] of [[1.25, alpha * 0.6], [0.8, alpha]]) {
      const at = i => {
        const t = i * Math.PI / 4
        const along = Math.cos(t) * length * scale, across = Math.sin(t) * r * scale
        return [cx + dx * along - dn * across, y + 0.06, cn + dn * along + dx * across]
      }
      for (let i = 0; i < 8; i += 2) flat([[cx, y + 0.06, cn], at(i), at(i + 1), at(i + 2)], color, a)
    }
  }

  // Detailing kit (low-poly research: silhouette, secondary forms, one-segment
  // trim catching light, vertex-color variation, baked AO at contact).
  const tone = (c, f) => {
    const m = v => Math.max(0, Math.min(255, Math.round(v * f)))
    return m(c >> 16) << 16 | m(c >> 8 & 255) << 8 | m(c & 255)
  }
  function ao(x, y, n, r) { // baked contact gradient, two soft discs
    disc(x, y + 0.08, n, r, r * 0.85, 0x2b2118, 0.16)
    disc(x, y + 0.11, n, r * 0.62, r * 0.52, 0x2b2118, 0.22)
  }
  // Flat detail quad on a vertical face: u along yaw, v up, off outward.
  let faceLayer = 0
  function face(x, y, n, yaw, u0, v0, u1, v1, off, color, alpha = 1) {
    off += Math.sign(off || 1) * (0.035 + 0.012 * (faceLayer++ % 6))
    const c = Math.cos(yaw), s2 = Math.sin(yaw)
    const at = (u, v) => [x + u * c + off * s2, y + v, n - u * s2 + off * c]
    flat([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], color, alpha)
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
    // Smooth elevation gradient: many thin steps, no hard horizontal lines
    // glued to the screen. Anchored to the true horizon, so it moves only
    // as the sky itself should when the camera pitches.
    const mixc = (a, b, t) => [16, 8, 0].reduce((v, sh) =>
      v | Math.round(((a >> sh) & 255) + (((b >> sh) & 255) - ((a >> sh) & 255)) * t) << sh, 0)
    const stops = [[-2, fog], [0.05, fog], [0.3, 0xa9d8f2], [1.2, 0x74b4e6]]
    for (let i = 1; i < stops.length; i++) {
      const [a0, c0] = stops[i - 1], [a1, c1] = stops[i], steps = 28
      for (let j = 0; j < steps; j++) {
        band(horizon + a0 + (a1 - a0) * j / steps,
          horizon + a0 + (a1 - a0) * (j + 1) / steps, mixc(c0, c1, (j + 0.5) / steps))
      }
    }
    const blob = (p, rx, ry, color, alpha) => {
      for (let i = 0; i < 12; i += 2) {
        const at = j => [p[0] + rx * Math.cos(j * Math.PI / 6), p[1] + ry * Math.sin(j * Math.PI / 6)]
        paint([p, at(i), at(i + 1), at(i + 2)], color, alpha)
      }
    }
    const [kx, ky, kz] = lighting.key.from
    const bearing = Math.atan2(kx, -kz)
    const elevation = Math.atan2(ky, Math.hypot(kx, kz))
    const sun = far(bearing, 4000 * Math.tan(elevation))
    if (sun) blob(sun, 0.055, 0.055 * 1.7, 0xfff0b8, 1) // plain disc, no glow/halo
    // Screen-print cloud strata, anchored in the world: long flat cream and
    // pale-blue ribbons at fixed bearings and heights on a far ring. They
    // parallax and turn with the world instead of sliding across the screen
    // locked to the camera, which read as illogical horizontal lines.
    for (let i = 0; i < 16; i++) {
      const bearing = i * Math.PI / 8 + hash(i + 7) * 0.3
      const far2 = 850 + 250 * hash(i + 3), height = 130 + 170 * hash(i + 5)
      const half = 150 + 190 * hash(i + 9), thick = 7 + 9 * hash(i + 11)
      const cx = far2 * Math.sin(bearing), cn = far2 * Math.cos(bearing)
      const tx = Math.cos(bearing), tn = -Math.sin(bearing) // tangent along the ring
      const at = (u, v) => [cx + tx * u, height + v, cn + tn * u]
      // Tapered ribbon: pointed ends, fuller middle, slight sag.
      const pts = [[-half, 0], [-half * 0.45, thick], [half * 0.45, thick * 0.8], [half, 0],
        [half * 0.45, -thick * 0.7], [-half * 0.45, -thick * 0.9]]
      for (let k = 1; k < pts.length - 1; k++) {
        flat([at(...pts[0]), at(...pts[k]), at(...pts[k + 1]), at(...pts[k + 1])],
          i % 2 ? 0xf6ead8 : 0xdceef8, 0.66)
      }
    }
  }

  const near = (s, p, r) => Math.abs(p.x - s.x) < r && Math.abs(p.n - s.n) < r

  function land(s) {
    for (const q of litter) {
      if (!near(s, q, 75)) continue
      const { x, y, n, k } = q, r = 0.5 + 2.5 * hash(k + 1)
      disc(x, y + 0.045, n, r * 0.8, r * 0.56, k % 2 ? 0xc98a5e : 0xf2d8a8)
      if (k % 3 === 0) {
        for (const d of [-0.25, 0, 0.25]) flat([[x + d - 0.1, y, n], [x + d + 0.1, y, n],
          [x + d * 2.2, y + 0.55 - Math.abs(d), n], [x + d * 2.2, y + 0.55 - Math.abs(d), n]], d ? 0x4f7d5a : 0x6f9a5f)
        box(x, y + 0.62, n, 0.16, 0.16, 0.16, 0xe8c27a, k) // seed head
      } else if (k % 3 === 1) {
        box(x, y + 0.1, n, 0.55, 0.24, 0.45, 0x8d7b78, k)
        box(x + 0.3, y + 0.07, n + 0.2, 0.35, 0.16, 0.3, tone(0x8d7b78, 1.12), k + 1)
        face(x, y, n, k, -0.02, 0.02, 0.02, 0.2, 0.24, 0x4a3f3c)
      } else {
        box(x, y + 0.06, n, 0.7, 0.12, 0.55, tone(0xb9764f, 0.9), k) // flat road stone
        face(x, y, n, k, -0.3, 0.1, 0.3, 0.14, 0.29, 0x5a9d68, 0.7)
      }
    }
    // Painted markings follow the road centerline as one continuous
    // polyline per route. The old per-strip lines crisscrossed at bends,
    // where the flat, graded and arc strips overlap and each painted its
    // own straight edge lines and dashes at a different angle.
    const lift = (x, n, fallback) => (elevation(x, n) ?? fallback) + 0.04
    for (const line of roadLines) {
      // Sample the chain every few metres; at each vertex the tangent is
      // the average of both segments, so the offset edge lines miter
      // around the turn instead of crossing or leaving gaps.
      const samples = []
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i], b = line[i + 1]
        const dx = b.x - a.x, dn = b.n - a.n, len = Math.hypot(dx, dn)
        const tx = dx / len, tn = dn / len
        const steps = Math.max(1, Math.ceil(len / 3))
        for (let j = 0; j < steps; j++) {
          const t = j / steps
          samples.push({ x: a.x + dx * t, n: a.n + dn * t, y: a.y + (b.y - a.y) * t,
            tx, tn, vertex: j === 0 && i > 0 ? line[i] : null })
        }
        if (i === line.length - 2) samples.push({ x: b.x, n: b.n, y: b.y, tx, tn, vertex: null })
      }
      for (let i = 0; i < samples.length; i++) {
        const p = samples[i]
        if (!p.vertex) continue
        const prev = samples[i - 1]
        let tx = prev.tx + p.tx, tn = prev.tn + p.tn
        const m = Math.hypot(tx, tn) || 1
        tx /= m; tn /= m
        // Miter scale keeps the offset distance true through the bend.
        p.miter = Math.min(1.6, 1 / Math.max(0.6, tx * p.tx + tn * p.tn))
        p.tx = tx; p.tn = tn
      }
      const edgeAt = (p, side, half) => {
        const off = side * (ROAD_WIDTH / 2 - 1.1) * (p.miter ?? 1)
        const nx = p.tn, nn = -p.tx
        const cx = p.x + nx * off, cn = p.n + nn * off
        return [[cx - nx * half, lift(cx - nx * half, cn - nn * half, p.y), cn - nn * half],
          [cx + nx * half, lift(cx + nx * half, cn + nn * half, p.y), cn + nn * half]]
      }
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i], b = samples[i + 1]
        if (Math.hypot((a.x + b.x) / 2 - s.x, (a.n + b.n) / 2 - s.n) > 130) continue
        // Edge lines stop at the apron edge; inside it the painted ring
        // carries the line, so routes never crisscross through a junction.
        if (junctions.some(j => Math.hypot((a.x + b.x) / 2 - j.x, (a.n + b.n) / 2 - j.n) < 8)) continue
        for (const side of [-1, 1]) {
          const [a0, a1] = edgeAt(a, side, 0.07), [b0, b1] = edgeAt(b, side, 0.07)
          flat([a0, a1, b1, b0], 0x2a8a94)
        }
      }
      // Centre stitch dashes laid by arc length along the same chain, so
      // they turn with the road; harbor planks run across it. Both stop
      // before crossings, where the junction apron owns the ground.
      let arc = 0
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i], b = samples[i + 1]
        const seg = Math.hypot(b.x - a.x, b.n - a.n)
        for (let d = Math.ceil(arc / 4.8) * 4.8 - arc; d < seg; d += 4.8) {
          const t = d / seg
          const x = a.x + (b.x - a.x) * t, n = a.n + (b.n - a.n) * t, y = a.y + (b.y - a.y) * t
          if (junctions.some(j => Math.hypot(x - j.x, n - j.n) < ROAD_WIDTH / 2 + 3)) continue
          if (Math.hypot(x - s.x, n - s.n) > 70) continue
          const tx = a.tx + (b.tx - a.tx) * t, tn = a.tn + (b.tn - a.tn) * t
          const m = Math.hypot(tx, tn) || 1, ux = tx / m, un = tn / m, nx = un, nn = -ux
          const quadAt = (along, across) => {
            const qx = x + ux * along + nx * across, qn = n + un * along + nn * across
            return [qx, lift(qx, qn, y), qn]
          }
          if (Math.hypot(x - home.x, n - home.n) < 90) {
            const w = ROAD_WIDTH / 2 - 1.3
            flat([quadAt(0, -w), quadAt(0, w), quadAt(0.14, w), quadAt(0.14, -w)], 0xa85a44)
          } else {
            flat([quadAt(0, -0.16), quadAt(0, 0.16), quadAt(1.3, 0.16), quadAt(1.3, -0.16)], 0x18737b)
          }
        }
        arc += seg
      }
    }
  }

  // Logical placement: cargo and stalls only where goods move (harbor quay,
  // dye works yard, salt pans); road shoulders get lamps, signs, fences and
  // trees; open rim gets agave, rocks, cairns and trees. Nothing is pasted
  // at random: the zone decides what may stand there.
  function dressing(s) {
    for (const { x, y, n, k, yaw, road } of props) {
      if (!near(s, { x, n }, lighting.shadow.casting ? 100 : 150)) continue
      const harbor = Math.hypot(x - home.x, n - home.n) < 130
      const works = Math.hypot(x - mill.x, n - mill.n) < 90 || Math.hypot(x - fans.x, n - fans.n) < 90
      // Every filler speaks sail-courier coastal village: spools, sailcloth
      // banners, dye vats, cloth racks, ray signposts, rope fences, salt.
      const pool = harbor ? [0, 1, 11, 12, 5, 14, 0, 3]
        : works ? [13, 14, 11, 0, 15, 1]
        : road ? [2, 6, 12, 3, 11, 10, 14, 9]
        : [8, 7, 9, 10, 8, 7, 9]
      const kind = pool[Math.abs(k) % pool.length]
      shadow(x, y, n, 1.2)
      ao(x, y, n, 1.5)
      const wood = 0xc98a4b, darkWood = 0x6b3d2e, ink = 0x20354f
      if (kind === 0) {
        // Crate: plank body, edge battens, diagonal brace, stencil patch.
        box(x, y + 0.6, n, 1.2, 1.2, 1.2, wood, yaw)
        for (const f of [-0.62, 0.62]) {
          face(x, y, n, yaw, -0.6, 0.08, 0.6, 0.2, f, darkWood)
          face(x, y, n, yaw, -0.6, 1.0, 0.6, 1.12, f, darkWood)
          face(x, y, n, yaw, -0.6, 0.2, -0.46, 1.0, f, tone(wood, 0.78))
          face(x, y, n, yaw, 0.46, 0.2, 0.6, 1.0, f, tone(wood, 0.78))
          face(x, y, n, yaw, -0.46, 0.2, 0.46, 0.34, f, tone(wood, 0.62)) // diagonal brace foot
          face(x, y, n, yaw, -0.2, 0.45, 0.2, 0.75, f, 0xfff1d0, 0.85) // stencil patch
        }
        box(x, y + 1.24, n, 1.3, 0.1, 1.3, tone(wood, 1.12), yaw) // lid trim catching light
        box(x + 0.2, y + 1.62, n, 0.75, 0.7, 0.75, 0xdca463, yaw + 0.5)
        box(x + 0.2, y + 1.99, n, 0.82, 0.08, 0.82, darkWood, yaw + 0.5)
      } else if (kind === 1) {
        // Barrels: bulged staves, three hoops, lid with rim.
        for (const d of [-0.5, 0.6]) {
          const bx = x + d, bn = n + d / 2, c = [0x9c5146, 0xa9673f][d < 0 ? 0 : 1]
          box(bx, y + 0.32, bn, 0.78, 0.64, 0.78, tone(c, 0.88), yaw + d)
          box(bx, y + 0.78, bn, 0.92, 0.5, 0.92, c, yaw + d)
          box(bx, y + 1.16, bn, 0.8, 0.3, 0.8, tone(c, 1.06), yaw + d)
          for (const h of [0.22, 0.68, 1.14]) box(bx, y + h, bn, 0.97, 0.11, 0.97, ink, yaw + d)
          for (let i = 0; i < 4; i++) face(bx, y, bn, yaw + d + i * Math.PI / 2, -0.03, 0.1, 0.03, 1.25, 0.47, tone(c, 0.6))
          box(bx, y + 1.34, bn, 0.72, 0.07, 0.72, 0xe8c27a, yaw + d)
        }
      } else if (kind === 2) {
        // Lamp: flared base, collared post, caged lantern, warm glass, finial.
        box(x, y + 0.18, n, 0.55, 0.36, 0.55, ink)
        box(x, y + 0.5, n, 0.34, 0.3, 0.34, tone(ink, 1.25))
        box(x, y + 2.1, n, 0.17, 3.4, 0.17, ink)
        for (const h of [1.2, 2.6, 3.65]) box(x, y + h, n, 0.3, 0.14, 0.3, 0xc9a24b)
        box(x, y + 4.15, n, 0.52, 0.62, 0.52, 0xffd36b)
        box(x, y + 4.15, n, 0.34, 0.44, 0.34, 0xfff3b0)
        for (const dx of [-0.3, 0.3]) for (const dn of [-0.3, 0.3])
          box(x + dx, y + 4.15, n + dn, 0.07, 0.78, 0.07, ink)
        box(x, y + 4.58, n, 0.9, 0.16, 0.9, ink, 0.78)
        box(x, y + 4.78, n, 0.55, 0.2, 0.55, ink, 0.78)
        box(x, y + 5.0, n, 0.12, 0.3, 0.12, 0xc9a24b)
        flat([[x, y + 5.15, n], [x + 1.15, y + 4.35, n], [x, y + 4.35, n], [x, y + 4.35, n]], 0xffb426) // sail shade
        disc(x, y + 0.14, n, 2.2, 2.2, 0xffd36b, 0.13) // warm pool
      } else if (kind === 3) {
        // Fence: capped posts, two rails, rope sagging between.
        for (const d of [-2, 0, 2]) {
          const px = x + d * Math.sin(yaw), pn = n + d * Math.cos(yaw)
          box(px, y + 0.55, pn, 0.2, 1.1, 0.2, darkWood)
          box(px, y + 1.16, pn, 0.32, 0.12, 0.32, tone(darkWood, 1.3), yaw)
          ao(px, y, pn, 0.4)
        }
        for (const h of [0.42, 0.86]) box(x, y + h, n, 0.09, 0.13, 4.2, 0xfff1d0, -yaw)
        for (const d of [-1, 1]) for (let i = 0; i < 4; i++) {
          const t0 = i / 4, t1 = (i + 1) / 4
          const sag = t => 1.02 - 0.22 * Math.sin(t * Math.PI)
          const at = t => [x + (d - 1 + 2 * t) * Math.sin(yaw), y + sag(t), n + (d - 1 + 2 * t) * Math.cos(yaw)]
          flat([at(t0), at(t1), [at(t1)[0], at(t1)[1] - 0.05, at(t1)[2]], [at(t0)[0], at(t0)[1] - 0.05, at(t0)[2]]], 0x8a5a3a)
        }
      } else if (kind === 4) {
        // Market stall: plank counter, striped canopy with scalloped edge, goods.
        box(x, y + 0.45, n, 2.2, 0.9, 1.2, 0x8a5a3a, yaw)
        for (let i = -2; i <= 2; i++) face(x, y, n, yaw, i * 0.44 - 0.03, 0.06, i * 0.44 + 0.03, 0.84, 0.62, tone(0x8a5a3a, 0.62))
        box(x, y + 0.95, n, 2.35, 0.12, 1.35, tone(0x8a5a3a, 1.18), yaw)
        for (const d of [-1, 1]) for (const e of [-0.5, 0.5])
          box(x + d * Math.cos(yaw) + e * Math.sin(yaw), y + 1.55, n - d * Math.sin(yaw) + e * Math.cos(yaw), 0.13, 2.3, 0.13, ink)
        for (let i = -2; i <= 2; i++) {
          box(x + i * 0.5 * Math.cos(yaw), y + 2.78, n - i * 0.5 * Math.sin(yaw), 0.52, 0.16, 1.85,
            i % 2 ? 0xfff1d0 : 0xc34836, yaw)
          box(x + i * 0.5 * Math.cos(yaw) + 0.92 * Math.sin(yaw), y + 2.62, n - i * 0.5 * Math.sin(yaw) + 0.92 * Math.cos(yaw),
            0.4, 0.22, 0.08, i % 2 ? 0xc34836 : 0xfff1d0, yaw) // scallop
        }
        for (let i = -1; i <= 1; i++) {
          box(x + i * 0.65, y + 1.12, n, 0.5, 0.22, 0.5, darkWood, k) // basket
          for (let j = 0; j < 4; j++) box(x + i * 0.65 + (j % 2 - 0.5) * 0.24, y + 1.32 + (j > 1 ? 0.16 : 0),
            n + (Math.floor(j / 2) - 0.5) * 0.24, 0.2, 0.2, 0.2, [0xffb426, 0x18737b, 0xc34836][i + 1] , k + j) // cloth bolts
        }
      } else if (kind === 5) {
        // Handcart: slatted bed, spoked wheels, handles, sacks.
        box(x, y + 0.72, n, 1.3, 0.18, 2, 0xa9673f, yaw)
        for (const side of [-0.62, 0.62]) for (const h of [0.92, 1.14])
          box(x + side * Math.cos(yaw), y + h, n - side * Math.sin(yaw), 0.08, 0.12, 2, tone(0xa9673f, 0.8), yaw)
        for (const d of [-0.85, 0.85]) {
          const wx = x + d * Math.cos(yaw), wn = n - d * Math.sin(yaw)
          box(wx, y + 0.48, wn, 0.14, 0.96, 0.96, ink, yaw)
          box(wx, y + 0.48, wn, 0.2, 0.3, 0.3, 0xc9a24b, yaw)
          for (let i = 0; i < 4; i++) face(wx, y, wn, yaw + Math.PI / 2, -0.42, 0.44, 0.42, 0.52, d > 0 ? 0.09 : -0.09, 0xe8c27a)
        }
        for (const d of [-0.45, 0.45]) box(x + d * Math.cos(yaw) + 1.35 * Math.sin(yaw), y + 0.55,
          n - d * Math.sin(yaw) + 1.35 * Math.cos(yaw), 0.09, 0.09, 0.9, darkWood, yaw)
        box(x - 0.25, y + 1.05, n - 0.3, 0.8, 0.5, 0.9, 0xe8c27a, yaw + 0.3)
        box(x + 0.3, y + 1.0, n + 0.45, 0.7, 0.42, 0.75, 0xd9b06a, yaw - 0.2)
        box(x, y + 1.34, n, 0.55, 0.14, 0.6, 0xc34836, yaw + 0.15) // cloth over load
      } else if (kind === 6) {
        // Signpost: arrow planks, cloth, cap, base stones.
        box(x, y + 1.15, n, 0.2, 2.3, 0.2, darkWood)
        box(x, y + 2.38, n, 0.34, 0.16, 0.34, tone(darkWood, 1.3), yaw)
        for (const [h, len, c, a] of [[2.05, 1.5, 0xfff1d0, yaw], [1.5, 1.2, 0x18737b, yaw + 1.2]]) {
          box(x, y + h, n, len, 0.42, 0.1, c, a)
          const tx = x + (len / 2 + 0.22) * Math.cos(a), tn = n - (len / 2 + 0.22) * Math.sin(a)
          flat([[tx - 0.22 * Math.cos(a), y + h + 0.21, tn + 0.22 * Math.sin(a)],
            [tx + 0.25 * Math.cos(a), y + h, tn - 0.25 * Math.sin(a)],
            [tx - 0.22 * Math.cos(a), y + h - 0.21, tn + 0.22 * Math.sin(a)],
            [tx - 0.22 * Math.cos(a), y + h - 0.21, tn + 0.22 * Math.sin(a)]], tone(c, 0.88))
          face(x, y, n, a, -len / 2 + 0.12, h - 0.03, len / 2 - 0.12, h + 0.03, 0.07, tone(c, 0.7))
        }
        box(x + 0.28, y + 1.78, n, 0.3, 0.55, 0.06, 0xc34836, yaw) // hanging cloth
        // Kite-ray icon painted on the top plank: diamond wings, tail.
        face(x, y, n, yaw, -0.42, 2.05, 0, 2.24, 0.08, 0x20354f)
        face(x, y, n, yaw, 0, 2.05, 0.42, 2.24, 0.08, 0x20354f)
        face(x, y, n, yaw, -0.05, 1.82, 0.05, 2.05, 0.08, 0x20354f)
        for (let i = 0; i < 3; i++) box(x + (i - 1) * 0.4, y + 0.12, n + (i % 2) * 0.3, 0.42, 0.24, 0.38, 0x9a8d8a, k + i)
      } else if (kind === 7) {
        // Rock cluster: faceted sizes, crack lines, mossy tops, layered bush.
        box(x, y + 0.35, n, 1.5, 0.7, 1.15, 0x9a8d8a, k)
        box(x - 0.55, y + 0.62, n + 0.3, 0.85, 0.95, 0.8, tone(0x9a8d8a, 1.1), k + 0.7)
        box(x + 0.75, y + 0.22, n - 0.45, 0.7, 0.45, 0.65, tone(0x9a8d8a, 0.82), k + 1.4)
        face(x - 0.55, y, n + 0.3, k + 0.7, -0.04, 0.25, 0.04, 1.0, 0.43, 0x4a3f3c)
        face(x, y, n, k, -0.5, 0.62, 0.5, 0.7, 0.6, 0x5a9d68, 0.8) // moss tint
        box(x + 0.85, y + 0.45, n + 0.55, 0.95, 0.9, 0.95, 0x4f8f5f, k + 0.6)
        box(x + 0.7, y + 0.95, n + 0.45, 0.7, 0.65, 0.7, 0x6aa96c, k)
        box(x + 1.05, y + 1.2, n + 0.7, 0.45, 0.45, 0.45, 0x86c47c, k + 1.1)
      } else if (kind === 9) {
        // Indigo agave: layered rosette, pale heart, dry outer leaves.
        for (let i = 0; i < 9; i++) {
          const a = i * Math.PI * 2 / 9 + k, lean = 0.55 + 0.35 * hash(k + i), h = 1.3 + 0.7 * hash(k + i + 9)
          flat([[x, y, n], [x + 0.24 * Math.cos(a + 1.57), y, n + 0.24 * Math.sin(a + 1.57)],
            [x + lean * Math.cos(a), y + h, n + lean * Math.sin(a)],
            [x + lean * Math.cos(a), y + h, n + lean * Math.sin(a)]], i % 3 === 2 ? 0x8a7a4a : i % 2 ? 0x2b3a6e : 0x46589c)
        }
        box(x, y + 0.35, n, 0.4, 0.7, 0.4, 0x6a7ab8, k)
      } else if (kind === 10) {
        // Cairn: stacked courses, side stones, cap, moss.
        for (let i = 0; i < 5; i++) box(x, y + 0.2 + i * 0.38, n, 1.15 - i * 0.2, 0.38, 0.95 - i * 0.16,
          [0x9a8d8a, 0xb0a49c, 0x8d7b78, 0xc4b8ae, 0xa89a90][i], k + i * 0.4)
        box(x, y + 2.18, n, 0.3, 0.3, 0.3, 0xc34836, k)
        for (let i = 0; i < 3; i++) box(x + Math.cos(k + i * 2.1) * 0.85, y + 0.14, n + Math.sin(k + i * 2.1) * 0.85,
          0.45, 0.28, 0.4, tone(0x9a8d8a, 0.85 + i * 0.12), k + i)
        face(x, y, n, k, -0.4, 0.35, 0.4, 0.45, 0.5, 0x5a9d68, 0.75)
      } else if (kind === 11) {
        // Thread spool: flanged cylinder wound with golden thread, loose
        // end trailing to a needle stone. The courier's own motif.
        box(x, y + 0.14, n, 1.15, 0.28, 1.15, darkWood, yaw)
        box(x, y + 0.85, n, 0.82, 1.15, 0.82, 0xffb426, yaw)
        for (const h of [0.48, 0.72, 0.96, 1.2]) box(x, y + h, n, 0.9, 0.09, 0.9, 0xd9772f, yaw)
        box(x, y + 1.56, n, 1.15, 0.28, 1.15, darkWood, yaw)
        box(x + 0.85, y + 0.1, n + 0.4, 0.9, 0.07, 0.12, 0xffb426, yaw + 0.5) // loose thread
        box(x + 1.35, y + 0.16, n + 0.65, 0.34, 0.3, 0.3, 0x9a8d8a, k) // needle stone
      } else if (kind === 12) {
        // Sailcloth banner on a mast: triangular sail, zigzag stitch, pennant.
        box(x, y + 1.9, n, 0.16, 3.8, 0.16, ink)
        box(x, y + 0.25, n, 0.7, 0.5, 0.7, 0x9a8d8a, yaw)
        const bx = Math.cos(yaw), bn = -Math.sin(yaw)
        flat([[x, y + 3.7, n], [x + 1.7 * bx, y + 1.5, n + 1.7 * bn], [x, y + 1.5, n], [x, y + 1.5, n]],
          [0xffb426, 0xfff1d0, 0x5ae1cc][Math.abs(k) % 3])
        for (let i = 0; i < 4; i++) {
          const t = i / 4
          box(x + (0.25 + t * 1.15) * bx, y + 1.72 + (i % 2) * 0.22, n + (0.25 + t * 1.15) * bn,
            0.3, 0.09, 0.09, 0x20354f, yaw)
        }
        flat([[x, y + 3.95, n], [x + 0.85 * bx, y + 3.72, n + 0.85 * bn], [x, y + 3.55, n], [x, y + 3.55, n]], 0xc34836)
      } else if (kind === 13) {
        // Dye vat: stone ring, coloured liquor, cloth draped over the rim,
        // stirring pole. Belongs at the dye works and salt pans.
        box(x, y + 0.45, n, 1.7, 0.9, 1.7, 0x8d7b78, yaw)
        box(x, y + 0.94, n, 1.45, 0.12, 1.45, [0x18737b, 0xc34836, 0x5a3d8a][Math.abs(k) % 3], yaw)
        box(x + 0.72, y + 0.72, n, 0.14, 0.85, 0.9, 0xfff1d0, yaw) // cloth over rim
        box(x - 0.4, y + 1.45, n + 0.3, 0.09, 2.1, 0.09, darkWood, yaw + 0.35) // stirring pole
        box(x + 1.25, y + 0.3, n + 0.6, 0.62, 0.6, 0.62, 0x9c5146, yaw)
      } else if (kind === 14) {
        // Cloth drying rack: two posts, rope, three dyed cloths with hems.
        for (const d of [-1.6, 1.6]) {
          box(x + d * Math.cos(yaw), y + 1.25, n - d * Math.sin(yaw), 0.15, 2.5, 0.15, ink)
          box(x + d * Math.cos(yaw), y + 0.16, n - d * Math.sin(yaw), 0.5, 0.32, 0.5, 0x9a8d8a, yaw)
        }
        box(x, y + 2.42, n, 3.3, 0.06, 0.06, 0x8a5a3a, yaw)
        const dyes = [0xc34836, 0x18737b, 0xffb426, 0x5ae1cc, 0xfff1d0]
        for (let i = -1; i <= 1; i++) {
          const c = dyes[(Math.abs(k) + i + 5) % 5]
          box(x + i * 1.05 * Math.cos(yaw), y + 1.78, n - i * 1.05 * Math.sin(yaw), 0.88, 1.2, 0.07, c, yaw)
          box(x + i * 1.05 * Math.cos(yaw), y + 1.22, n - i * 1.05 * Math.sin(yaw), 0.88, 0.12, 0.09, tone(c, 0.75), yaw)
        }
      } else if (kind === 15) {
        // Salt stack: white pan crust slabs and a harvest basket.
        box(x, y + 0.22, n, 1.9, 0.44, 1.5, 0xf7f3e8, yaw)
        box(x + 0.15, y + 0.58, n, 1.4, 0.3, 1.1, 0xfffdf4, yaw + 0.2)
        box(x - 0.1, y + 0.86, n, 0.9, 0.26, 0.75, 0xffffff, yaw - 0.15)
        box(x + 1.45, y + 0.32, n + 0.4, 0.72, 0.64, 0.72, 0xa9673f, yaw)
        box(x + 1.45, y + 0.7, n + 0.4, 0.6, 0.18, 0.6, 0xffffff, yaw)
      } else {
        // Tree: tapered trunk segments, branch stubs, layered canopy clusters.
        box(x, y + 0.45, n, 0.52, 0.9, 0.52, tone(darkWood, 0.85), k)
        box(x, y + 1.25, n, 0.38, 0.9, 0.38, darkWood, k + 0.4)
        box(x, y + 2.0, n, 0.26, 0.8, 0.26, tone(darkWood, 1.15), k + 0.8)
        for (let i = 0; i < 3; i++) {
          const a = k + i * 2.1
          box(x + 0.55 * Math.cos(a), y + 2.15 + i * 0.22, n + 0.55 * Math.sin(a), 0.16, 0.16, 1.1, darkWood, -a)
        }
        const greens = [0x2f6b52, 0x3f8560, 0x5a9d68, 0x74b874]
        for (let i = 0; i < 4; i++) {
          const a = k + i * 1.7, r = i ? 0.85 : 0
          box(x + r * Math.cos(a), y + 2.9 + i * 0.42, n + r * Math.sin(a),
            2.3 - i * 0.42, 1.05, 2.3 - i * 0.42, greens[i], k + i * 0.6)
        }
        for (let i = 0; i < 5; i++) { // fruit dots
          const a = k * 3 + i * 1.26
          box(x + 1.05 * Math.cos(a), y + 2.7 + 0.35 * hash(k + i), n + 1.05 * Math.sin(a), 0.17, 0.17, 0.17, 0xffb426)
        }
      }
    }
  }

  function water(s) {
    const t = s.clock / 60
    for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) {
      const gx = Math.floor(s.x / 17) + i, gn = Math.floor(s.n / 17) + j, k = gx * 57 + gn
      const x = gx * 17 + 12 * hash(k) + 2.5 * Math.sin(t * 0.6 + k), n = gn * 17 + 12 * hash(k + 0.7)
      if (elevation(x, n) !== null) continue // sea bands never cross the island
      // No flat blue patches: the sea plane shader carries color, waves
      // and sparkle. Here only faint foam flecks ride on top.
      const w = 2 + 4 * hash(k + 2), y = WATER + 0.05 + 0.04 * hash(k + 4)
      flat([[x - w, y, n], [x, y, n + 0.5], [x + w, y, n], [x, y, n - 0.08]], 0xeafcff, 0.16)
      const glint = Math.sin(t * 2.3 + k * 7)
      if (glint > 0.8) flat([[x + 3 - glint, y + 0.05, n + 4], [x + 3, y + 0.05, n + 4.3], [x + 3 + glint, y + 0.05, n + 4],
        [x + 3, y + 0.05, n + 3.7]], 0xfffbe0)
    }
  }

  // Moored off the quay and birds wheeling over the harbor and the bell.
  function life(s) {
    const t = s.clock / 60
    // Distant pale skyline across the water south of the harbor.
    if (!lighting.shadow.casting && near(s, home, 400)) for (let i = 0; i < 14; i++) {
      const x = home.x - 260 + i * 40 + 18 * hash(i), h = 26 + 70 * hash(i + 5) + (i === 9 ? 60 : 0)
      box(x, WATER + h / 2, home.n - 620 - 60 * hash(i + 8), 22 + 14 * hash(i + 2), h, 18, 0xa9c4dc)
    }
    for (let i = 0; i < 6; i++) {
      const x = home.x + (i % 2 ? 1 : -1) * (44 + i * 9), n = home.n - 55 - (i % 3) * 11
      if (!near(s, { x, n }, lighting.shadow.casting ? 105 : 220)) continue
      const y = WATER + 0.5 + 0.15 * Math.sin(t * 1.4 + i)
      const hull = [0xc34836, 0x18737b, 0xffb426][i % 3], a = i * 0.5
      box(x, y - 0.25, n, 2.2, 0.5, 6.2, tone(hull, 0.72), a) // keel band below waterline
      box(x, y + 0.15, n, 2.6, 0.7, 7, hull, a)
      box(x, y + 0.52, n, 2.78, 0.22, 7.25, 0xfff1d0, a) // hull stripe
      box(x, y + 0.78, n, 2.95, 0.2, 7.45, 0x6b3d2e, a) // gunwale
      box(x + 3.6 * Math.sin(a), y + 0.35, n + 3.6 * Math.cos(a), 1.5, 0.85, 1.6, tone(hull, 1.08), a + 0.78) // bow taper
      box(x, y + 0.72, n - 0.8, 2.1, 0.14, 4.6, 0xe8c27a, a) // deck planks
      box(x - 0.5, y + 1.15, n - 1.8, 0.85, 0.75, 0.85, 0xc98a4b, a + 0.3) // cargo aboard
      box(x + 0.55, y + 1.05, n - 1.6, 0.65, 0.95, 0.65, 0x9c5146, a)
      box(x, y + 3.6, n + 0.6, 0.18, 6.2, 0.18, 0x20354f) // mast
      box(x, y + 1.35, n + 0.6, 0.14, 0.14, 3.4, 0x6b3d2e, a) // boom
      box(x, y + 1.62, n + 0.6, 0.42, 0.42, 3.1, 0xfff1d0, a) // furled sail roll
      flat([[x, y + 6.5, n + 0.6], [x, y + 2.0, n + 0.6], [x + 2.6, y + 2.0, n + 0.6], [x + 2.6, y + 2.0, n + 0.6]], 0xfff8df)
      flat([[x, y + 6.5, n + 0.62], [x, y + 6.5, n + 0.62], [x + 1.5, y + 6.1, n + 0.62], [x, y + 5.9, n + 0.62]], hull) // pennant
      box(x, y + 6.85, n + 0.6, 0.3, 0.3, 0.3, 0xffd36b) // mast lantern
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
      // Tile strips stepping up the slope, darker toward the eave.
      for (let i = 1; i <= 3; i++) {
        const t = i / 4, yy = y + 2.4 * t, nn = n + side * d / 2 * (1 - t)
        flat([[x - w / 2, yy + 0.06, nn + side * 0.05], [x + w / 2, yy + 0.06, nn + side * 0.05],
          [x + w / 2, yy + 0.2, nn - side * 0.12],
          [x - w / 2, yy + 0.2, nn - side * 0.12]], tone(color, 0.72 + i * 0.08))
      }
      box(x, y - 0.08, n + side * (d / 2 + 0.12), w + 0.3, 0.22, 0.3, 0x6b3d2e) // eaves trim
      flat([[x + side * w / 2, y, n - d / 2], [x + side * w / 2, y, n + d / 2], [x + side * w / 2, y + 2.4, n],
        [x + side * w / 2, y + 2.4, n]], 0xfff1d0)
    }
    box(x, y + 2.48, n, w + 0.25, 0.24, 0.5, tone(color, 1.18)) // ridge cap catching light
  }

  function village(s) {
    for (const { x, n, k, yaw, top } of islets) {
      if (!near(s, { x, n }, lighting.shadow.casting ? 115 : 270)) continue
      project(corners[0], x, top, -n)
      const [sx, , sz] = corners[0]
      if (sz < -20 || Math.abs(sx) > sz + 30) continue
      // Irregular islet: noise-radius polygon terraces down to a beach
      // ring, so village islets read as little islands, not platforms.
      const rim = []
      for (let i = 0; i < 11; i++) {
        const a = yaw + i * Math.PI * 2 / 11
        const r = 7.5 + 3.4 * hash(k + i * 3)
        rim.push([x + r * Math.cos(a), n + r * Math.sin(a), a, r])
      }
      for (let i = 0; i < 11; i++) {
        const [ax, an, aa, ar] = rim[i], [bx, bn, ba, br] = rim[(i + 1) % 11]
        const mid = (top + WATER) / 2
        flat([[x, top, n], [ax, top, an], [bx, top, bn], [bx, top, bn]], k % 2 ? 0xd99158 : 0xc9805a)
        flat([[ax, top, an], [ax + Math.cos(aa) * 1.8, mid, an + Math.sin(aa) * 1.8],
          [bx + Math.cos(ba) * 1.8, mid, bn + Math.sin(ba) * 1.8], [bx, top, bn]], 0xc45a42)
        flat([[ax + Math.cos(aa) * 1.8, mid, an + Math.sin(aa) * 1.8],
          [ax + Math.cos(aa) * 3.6, WATER + 0.25, an + Math.sin(aa) * 3.6],
          [bx + Math.cos(ba) * 3.6, WATER + 0.25, bn + Math.sin(ba) * 3.6],
          [bx + Math.cos(ba) * 1.8, mid, bn + Math.sin(ba) * 1.8]], 0xf2e3c2)
        flat([[ax + Math.cos(aa) * 3.6, WATER + 0.25, an + Math.sin(aa) * 3.6],
          [ax + Math.cos(aa) * 5.2, WATER - 0.15, an + Math.sin(aa) * 5.2],
          [bx + Math.cos(ba) * 5.2, WATER - 0.15, bn + Math.sin(ba) * 5.2],
          [bx + Math.cos(ba) * 3.6, WATER + 0.25, bn + Math.sin(ba) * 3.6]], 0x633a49)
      }
      const homes = 1 + (k % 3 === 0 ? 0 : 1)
      for (let i = 0; i < homes; i++) {
        const hx = x + (i ? 3.8 : -2.5), hn = n + (i ? -2 : 1.5), h = 3.2 + 3 * hash(k + i)
        const w = i ? 4.4 : 6
        const wall = [0xfff8df, 0xffd9a0, 0xf2b8a0, 0xcfe3d4][(k + i) % 4]
        ao(hx, top, hn, w * 0.72)
        box(hx, top + 0.28, hn, w + 0.35, 0.56, 5.35, 0x8d7b78) // foundation course
        for (let j = 0; j < 5; j++) box(hx - w / 2 + (j + 0.5) * w / 5, top + 0.28, hn + 2.72,
          w / 5 - 0.12, 0.42, 0.12, tone(0x9a8d8a, 0.85 + 0.12 * hash(k + j)))
        box(hx, top + h / 2 + 0.4, hn, w, h - 0.4, 5, wall)
        // Wall patches and a baked AO band where wall meets foundation.
        face(hx, top, hn, 0, -w / 2, 0.55, w / 2, 1.05, 2.53, tone(wall, 0.78), 0.55)
        face(hx, top, hn, 0, w / 6, h * 0.45, w / 2 - 0.3, h * 0.45 + 0.8, 2.53, tone(wall, 0.9), 0.6)
        face(hx, top, hn, Math.PI, -w / 2 + 0.3, h * 0.3, -w / 8, h * 0.3 + 0.7, 2.53, tone(wall, 1.06), 0.6)
        gable(hx, top + h + 0.2, hn, w + 0.7, 5.8, [0xc34836, 0x18737b, 0xd9772f][(k + i) % 3])
        // Chimney with cap and soot band.
        box(hx + w / 3.4, top + h + 1.5, hn, 0.85, 2.4, 0.85, 0xb0a49c)
        box(hx + w / 3.4, top + h + 2.45, hn, 0.95, 0.35, 0.95, 0x4a3f3c)
        box(hx + w / 3.4, top + h + 2.78, hn, 1.15, 0.22, 1.15, 0x8d7b78)
        for (const side of [-1, 1]) {
          // Door: frame, panel lines, knob, step.
          box(hx, top + 1.25, hn + side * 2.54, 1.34, 2.5, 0.14, 0xfff1d0)
          box(hx, top + 1.18, hn + side * 2.6, 1.05, 2.3, 0.12, 0x20354f)
          face(hx, top, hn, side > 0 ? 0 : Math.PI, -0.03, 0.25, 0.03, 2.2, 2.68, 0x3d6f8f)
          box(hx + 0.36, top + 1.15, hn + side * 2.7, 0.13, 0.13, 0.13, 0xc9a24b)
          box(hx, top + 0.12, hn + side * 2.95, 1.7, 0.24, 0.8, 0x9a8d8a)
          box(hx, top + 2.62, hn + side * 2.75, 1.9, 0.16, 0.65, [0xc34836, 0x18737b, 0xd9772f][(k + i) % 3]) // lintel awning
          for (const d of [-w / 3.2, w / 3.2]) {
            const wy = top + h - 1.1
            box(hx + d, wy, hn + side * 2.54, 1.14, 1.24, 0.13, 0xfff1d0) // frame
            box(hx + d, wy, hn + side * 2.6, 0.9, 1, 0.12, hash(k + d) > 0.5 ? 0xffd36b : 0x3d6f8f)
            face(hx + d, wy - 0.5, hn, side > 0 ? 0 : Math.PI, -0.03, 0, 0.03, 1, 2.68, 0xfff1d0)
            box(hx + d, wy - 0.72, hn + side * 2.66, 1.3, 0.14, 0.3, 0xfff1d0) // sill
            for (const sh of [-0.82, 0.82]) box(hx + d + sh, wy, hn + side * 2.56, 0.42, 1.15, 0.09,
              [0x18737b, 0xc34836, 0x5a9d68][(k + i) % 3]) // shutters
          }
        }
      }
      if (!near(s, { x, n }, 140)) continue
      box(x - 6, top + 0.6, n - 5, 0.55, 1.2, 0.55, tone(0x6b3d2e, 0.85), k)
      box(x - 6, top + 1.7, n - 5, 0.38, 1.2, 0.38, 0x6b3d2e, k + 0.4)
      for (let i = 0; i < 3; i++) box(x - 6 + (i - 1) * 0.7, top + 2.9 + i * 0.55, n - 5 + (i % 2) * 0.6,
        2.5 - i * 0.55, 1.15, 2.5 - i * 0.55, [0x2f6b52, 0x3f8560, 0x5a9d68][i], k + i * 0.6)
      ao(x - 6, top, n - 5, 1.6)
      box(x + 6, top + 0.5, n + 5, 1, 1, 1, 0xc98a4b, k)
      box(x + 6, top + 1.04, n + 5, 1.08, 0.1, 1.08, 0x6b3d2e, k)
      face(x + 6, top, n + 5, k, -0.5, 0.12, 0.5, 0.24, 0.52, 0x6b3d2e)
      box(x + 4.6, top + 0.6, n + 5.2, 0.85, 1.2, 0.85, 0x9c5146)
      for (const h of [0.25, 0.95]) box(x + 4.6, top + h, n + 5.2, 0.93, 0.11, 0.93, 0x20354f)
      // Washing strung between two posts.
      for (const d of [-6.5, -1.5]) box(x + d, top + 1.3, n + 5.5, 0.14, 2.6, 0.14, 0x20354f)
      box(x - 4, top + 2.5, n + 5.5, 5, 0.06, 0.06, 0x20354f)
      for (let i = 0; i < 3; i++) box(x - 5.5 + i * 1.5, top + 1.9, n + 5.5, 1, 1.1, 0.08, [0xfff1d0, 0xe5556f, 0x4089bc][i])
      // A jetty and a boat.
      for (let i = 0; i < 5; i++) box(x + 7 + i, WATER + 0.5, n, 0.92, 0.25, 1.6, tone(0x8a5a3a, 0.88 + 0.1 * (i % 2)))
      for (const d of [7, 11]) box(x + d, WATER - 0.4, n, 0.3, 1.6, 0.3, 0x6b3d2e)
      const bh = [0xc34836, 0x18737b, 0xffb426][k % 3]
      box(x + 12.5, WATER + 0.45, n + 1.8, 1.8, 0.8, 4.4, bh, k)
      box(x + 12.5, WATER + 0.92, n + 1.8, 1.95, 0.16, 4.55, 0xfff1d0, k)
      box(x + 12.5, WATER + 2.2, n + 1.8, 0.14, 2.8, 0.14, 0x20354f)
      box(x + 12.5, WATER + 1.25, n + 1.8, 0.5, 0.5, 0.5, 0xc98a4b, k + 0.4)
    }
  }

  return { sky, shadow, land, water, life, dressing, village }
}

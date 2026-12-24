// Metres east, north and above the harbor. A cut lists both lips with its bypass between them.
const point = (x, n, y) => ({ x, n, y })
export const home = point(0, -360, 0)
export const bell = point(-360, 0, 10)
export const needle = point(0, 360, 16)
export const fans = point(360, 0, 6)
export const tethers = [
  { ...bell, x: bell.x - 16, name: 'Bell' },
  { ...needle, n: needle.n + 16, name: 'Needle' },
  { ...fans, x: fans.x + 16, name: 'Fans' }
]
export const mill = point(0, 0, 8)
export const loft = point(mill.x, mill.n + 35, mill.y)
export const cuts = [
  [point(-120, -240, 5), point(-340, -340, 9), point(-240, -120, 5)],
  [point(-240, 120, 13), point(-420, 420, 22), point(-120, 240, 13)],
  [point(120, 240, 11), point(300, 300, 7), point(240, 120, 11)],
]
const downhill = point(310, -265, 3)
const coast = [home, ...cuts[0], bell, ...cuts[1], needle, ...cuts[2], fans, downhill, home]
const bends = [downhill, ...cuts.map(cut => cut[1])]
const setback = 30
export const ROAD_WIDTH = 12
export const ground = []

function strip(center, width, length, kind, yaw = 0, grade = 0) {
  return { ...center, width, length, kind, yaw, grade, sin: Math.sin(yaw), cos: Math.cos(yaw) }
}

export const spans = cuts.map(([a, , b], i) => {
  const name = ['Bell Cut', 'Needle Cut', 'Fan Cut'][i]
  const dx = b.x - a.x, dn = b.n - a.n, yaw = Math.atan2(dx, dn)
  const center = point(a.x + dx / 2, a.n + dn / 2, a.y)
  const pads = [a, b].map(lip => strip(lip, 8, 8, 'pad', yaw))
  return { ...strip(center, 8, Math.hypot(dx, dn), 'span', yaw), name, pads }
})

function slab(...args) {
  ground.push(strip(...args))
}

slab(point(home.x, home.n + 10, home.y), 64, 44, 'shelf')
for (const p of [bell, needle, fans, mill, ...bends]) slab(p, 64, 64, 'shelf')
for (const [a, , b] of cuts) {
  for (const lip of [a, b]) slab(lip, 14, 14, 'shelf')
}

// Leave level ground at junctions. Widen the slopes into walkable terraces.
function road(a, b) {
  const dx = b.x - a.x, dn = b.n - a.n
  const length = Math.hypot(dx, dn), yaw = Math.atan2(dx, dn)
  const flat = 52
  for (const [p, sign] of [[a, 1], [b, -1]]) {
    const trim = bends.includes(p) ? setback : 0
    const t = sign * (flat + trim) / (2 * length)
    slab(point(p.x + t * dx, p.n + t * dn, p.y), ROAD_WIDTH, flat - trim, 'road', yaw)
  }
  const center = point((a.x + b.x) / 2, (a.n + b.n) / 2, (a.y + b.y) / 2)
  const run = length - 2 * flat
  slab(center, a === mill || b === mill ? 16 : 24, run, 'road', yaw, (b.y - a.y) / run)
}

for (let i = 1; i < coast.length; i++) road(coast[i - 1], coast[i])
road(bell, mill)
road(mill, fans)

// Join the straight approaches with tangent strips around a circular bend.
for (const p of bends) {
  const i = coast.indexOf(p), a = coast[i - 1], b = coast[i + 1]
  const enter = Math.atan2(p.x - a.x, p.n - a.n)
  const turn = Math.atan2(b.x - p.x, b.n - p.n) - enter
  const arc = Math.atan2(Math.sin(turn), Math.cos(turn))
  const radius = setback / Math.tan(arc / 2)
  const cx = p.x - setback * Math.sin(enter) + radius * Math.cos(enter)
  const cn = p.n - setback * Math.cos(enter) - radius * Math.sin(enter)
  const count = 8, angle = arc / count
  const length = (2 * Math.abs(radius) + ROAD_WIDTH) * Math.tan(Math.abs(angle) / 2)
  for (let j = 0; j < count; j++) {
    const yaw = enter + angle * (j + 0.5)
    const center = point(cx - radius * Math.cos(yaw), cn + radius * Math.sin(yaw), p.y)
    slab(center, ROAD_WIDTH, length, 'road', yaw)
  }
}

// Stop at the edges of the flat shelves so the viaduct stays clear.
for (const [a, b] of [[home, mill], [mill, needle]]) {
  const rise = 0.2
  const steps = (b.y - a.y) / rise
  const depth = (b.n - a.n - 64) / steps
  for (let i = 0; i < steps; i++) {
    slab(point(a.x, a.n + 32 + (i + 0.5) * depth, a.y + i * rise), 6, depth, 'stairs')
  }
}

export function surface(parts, x, n, inset = 0, riding = false) {
  for (const p of parts) {
    if (riding && p.kind === 'stairs') continue
    const dx = x - p.x, dn = n - p.n
    if (Math.abs(dx * p.cos - dn * p.sin) > p.width / 2 - inset + 1e-9) continue
    const along = dx * p.sin + dn * p.cos
    if (Math.abs(along) <= p.length / 2 - inset + 1e-9) return p.y + along * p.grade
  }
  return null
}

export function elevation(x, n, inset = 0, riding = false, built) {
  return surface(ground, x, n, inset, riding) ?? (built ? surface(built, x, n, inset) : null)
}

export function shore(x, n, inset = 0, built) {
  return elevation(x, n, inset, false, built) !== null
}

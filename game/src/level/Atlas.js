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
// Sail loft on a trike spur off the Needle Cut lip: a short detour, not a trek.
export const loft = point(-150, 60, 13)
export const sites = { Bell: bell, Needle: needle, Fans: fans, 'Hem Harbor': home, 'Dye Works': loft }
const walks = tethers.map(post => [sites[post.name], post])
walks.push([loft, loft])
export const trails = [[home, mill], [mill, needle], [bell, mill], [mill, fans], ...walks]
export const cuts = [
  [point(-120, -240, 5), point(-380, -380, 9), point(-240, -120, 5)],
  [point(-240, 120, 13), point(-480, 480, 22), point(-120, 240, 13)],
  [point(120, 240, 11), point(270, 270, 7), point(240, 120, 11)],
]
const downhill = point(310, -265, 3)
const coast = [home, ...cuts[0], bell, ...cuts[1], needle, ...cuts[2], fans, downhill, home]
const bends = [downhill, ...cuts.map(cut => cut[1])]
const setback = 30
export const ROAD_WIDTH = 12
// Every place road strips meet: one apron is drawn here so the surface reads as one junction.
export const junctions = [...new Map([...coast, mill, loft].map(p => [p.x + ',' + p.n, p])).values()]
export const ground = []

function strip(center, width, length, kind, yaw = 0, grade = 0) {
  return { ...center, width, length, kind, yaw, grade, sin: Math.sin(yaw), cos: Math.cos(yaw) }
}

export const spans = cuts.map(([a, , b], i) => {
  const name = ['Bell Cut', 'Needle Cut', 'Fan Cut'][i]
  const dx = b.x - a.x, dn = b.n - a.n, yaw = Math.atan2(dx, dn)
  const center = point(a.x + dx / 2, a.n + dn / 2, a.y)
  const pads = [a, b].map(lip => strip(lip, 8, 8, 'pad', yaw))
  const bypass = Math.hypot(cuts[i][1].x-a.x,cuts[i][1].n-a.n)+Math.hypot(b.x-cuts[i][1].x,b.n-cuts[i][1].n)
  return { ...strip(center, 8, Math.hypot(dx, dn), 'span', yaw), name, pads, saves: Math.round(bypass-Math.hypot(dx,dn)) }
})

function slab(...args) {
  ground.push(strip(...args))
}

slab(point(home.x, home.n + 10, home.y), 64, 44, 'shelf')
for (const p of [bell, needle, fans, mill, ...bends]) slab(p, 64, 64, 'shelf')
slab(loft, 44, 44, 'shelf')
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
road(cuts[1][0], loft) // trike spur to the spare sail
// Interior spokes are footpaths only, so a woven bridge is the trike shortcut.
for (const [a,b] of [[bell,mill],[mill,fans]]) {
  const dx=b.x-a.x,dn=b.n-a.n,yaw=Math.atan2(dx,dn),len=Math.hypot(dx,dn)
  slab(point((a.x+b.x)/2,(a.n+b.n)/2,(a.y+b.y)/2),7,len,'stairs',yaw,(b.y-a.y)/len)
}

// Use the same arc for the driveable strips and the navigation centerline.
const turns = new Map()
for (const p of bends) {
  const i = coast.indexOf(p), a = coast[i - 1], b = coast[i + 1]
  const enter = Math.atan2(p.x - a.x, p.n - a.n)
  const turn = Math.atan2(b.x - p.x, b.n - p.n) - enter
  const arc = Math.atan2(Math.sin(turn), Math.cos(turn))
  const radius = setback / Math.tan(arc / 2)
  const cx = p.x - setback * Math.sin(enter) + radius * Math.cos(enter)
  const cn = p.n - setback * Math.cos(enter) - radius * Math.sin(enter)
  const count = 8, angle = arc / count
  turns.set(p, Array.from({ length: count + 1 }, (_, j) => {
    const yaw = enter + angle * j
    return point(cx - radius * Math.cos(yaw), cn + radius * Math.sin(yaw), p.y)
  }))
  const length = (2 * Math.abs(radius) + ROAD_WIDTH) * Math.tan(Math.abs(angle) / 2)
  for (let j = 0; j < count; j++) {
    const yaw = enter + angle * (j + 0.5)
    const center = point(cx - radius * Math.cos(yaw), cn + radius * Math.sin(yaw), p.y)
    slab(center, ROAD_WIDTH, length, 'road', yaw)
  }
}

const ring = coast.flatMap(p => turns.get(p) ?? p)
export const roads = ring.slice(1).map((p, i) => [ring[i], p])

// Centerline chains for painted markings: one continuous polyline per route.
export const roadLines = [ring, [cuts[1][0], loft]]

// Stop at the edges of the flat shelves so the viaduct stays clear.
for (const [a, b] of [[home, mill], [mill, needle]]) {
  const rise = 0.2
  const steps = (b.y - a.y) / rise
  const depth = (b.n - a.n - 64) / steps
  for (let i = 0; i < steps; i++) {
    slab(point(a.x, a.n + 32 + (i + 0.5) * depth, a.y + i * rise), 6, depth, 'stairs')
  }
}

function heightOn(p, x, n, inset = 0) {
  const dx = x - p.x, dn = n - p.n
  if (Math.abs(dx * p.cos - dn * p.sin) > p.width / 2 - inset + 1e-9) return null
  const along = dx * p.sin + dn * p.cos
  return Math.abs(along) <= p.length / 2 - inset + 1e-9 ? p.y + along * p.grade : null
}

export function surface(parts, x, n, inset = 0, riding = false) {
  for (const p of parts) {
    if (riding && p.kind === 'stairs') continue
    const height = heightOn(p, x, n, inset)
    if (height !== null) return height
  }
  return null
}

export function elevation(x, n, inset = 0, riding = false, built) {
  return surface(ground, x, n, inset, riding) ?? (built ? surface(built, x, n, inset) : null)
}

export function shore(x, n, inset = 0, built) {
  return elevation(x, n, inset, false, built) !== null
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.n - b.n)

// Solve backwards once per destination, mode or bridge change. Distances are plan metres.
export function planRoute(s) {
  const center = sites[s.pin]
  const stop = walks.find(([p]) => p === center)?.[1]
  const visit = stop && !(stop === loft ? s.loftTaken : s.freed.includes(s.pin))
  const goal = visit && s.parked ? stop : center
  const walk = visit && !s.parked ? distance(center, stop) : 0
  const links = (s.parked ? roads.concat(trails) : roads.slice()).concat([[cuts[1][0], loft]])
  spans.forEach((span, i) => {
    if (s.spans.some(b => b.name === span.name)) links.push([cuts[i][0], cuts[i][2]])
  })
  const cost = new Map([[goal, 0]]), next = new Map()
  const remaining = p => cost.get(p) ?? Infinity
  let changed = true
  function relax(a, b, length) {
    const total = remaining(b) + length
    if (total < remaining(a)) {
      cost.set(a, total)
      next.set(a, b)
      changed = true
    }
  }
  while (changed) {
    changed = false
    for (const [a, b] of links) {
      const length = distance(a, b)
      relax(a, b, length)
      relax(b, a, length)
    }
  }

  const terrain = ground.concat(s.spans).filter(part => s.parked || part.kind !== 'stairs')
  return player => {
    const p = player.fall ? player.safe : player
    // Both points must share a convex strip so even the approach from a shelf stays dry.
    const here = terrain.filter(part => heightOn(part, p.x, p.n) !== null)
    const reachable = q => surface(here, q.x, q.n) !== null
    let start, via, nearest = Infinity
    for (const [a, b] of links) {
      const x = b.x - a.x, n = b.n - a.n
      const t = ((p.x - a.x) * x + (p.n - a.n) * n) / (x * x + n * n)
      let q = t <= 0 ? a : t >= 1 ? b : { x: a.x + t * x, n: a.n + t * n }
      if (!reachable(q)) {
        if (reachable(a)) q = a
        else if (reachable(b)) q = b
        else continue
      }
      const gap = distance(p, q)
      if (gap >= nearest) continue
      nearest = gap
      start = q
      via = distance(q, a) + cost.get(a) < distance(q, b) + cost.get(b) ? a : b
    }
    const path = start === via ? [] : [start]
    for (let node = via; node; node = next.get(node)) path.push(node)
    return { path, distance: distance(start, via) + cost.get(via), walk }
  }
}

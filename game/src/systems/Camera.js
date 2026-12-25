import { CAMERA, HZ, TRIKE, WATER } from '../core/Constants.js'
import { ground, home, loft, tethers } from '../level/Atlas.js'

export function orbit(s, dx, dy) {
  if (!dx && !dy) return
  // Full 360 orbit while riding: yaw is unbounded and the follow only
  // eases back after a long hands-off stretch, never fighting the drag.
  s.lookTicks = s.parked ? HZ / 5 : HZ * 4
  s.yaw += dx * CAMERA.drag
  s.pitch = Math.max(CAMERA.min, Math.min(CAMERA.max, s.pitch + dy * CAMERA.drag))
  // Mouse movement can draw a frame before the next simulation tick.
  place(s, 0)
}

export function track(s, dragging) {
  // Hitting a stair or leaving the road can stop the rig in a single tick.
  s.viewSpeed = s.parked ? 0 : Math.max(Math.abs(s.speed), s.viewSpeed - TRIKE.brake / HZ)
  recenter(s, dragging)
  place(s, 10 / HZ)
}

function recenter(s, dragging) {
  // Keep the last view at a stop. A tap on the brake shouldn't spin the camera.
  if (s.parked || s.speed > 0) s.reverseView = false
  else if (s.speed < -TRIKE.reverse / 2) s.reverseView = true
  if (dragging) s.lookTicks = s.parked ? HZ / 5 : HZ * 4
  if (s.lookTicks) {
    s.lookTicks--
    return
  }
  s.pitch += (CAMERA.pitch - s.pitch) * (s.parked ? 0.055 : 0.012)
  // On foot yaw steers the courier. Following a strafe would turn it into a circle.
  if (s.parked) return
  const turn = s.heading + (s.reverseView ? Math.PI : 0) - s.yaw
  const delta = Math.atan2(Math.sin(turn), Math.cos(turn))
  // Gentle return only, and only at speed: a parked or slow trike keeps
  // whatever orbit the player chose, all the way around.
  if (Math.abs(s.speed) > 3) s.yaw += Math.max(-0.012, Math.min(0.012, delta * 0.018))
}

function ease(t) {
  return t * t * (3 - 2 * t)
}

function tilt(s) {
  // Clear the rider's near sail on a low side orbit.
  let pitch = s.pitch
  if (!s.parked && s.panels) {
    const side = Math.sin(s.yaw - s.heading)
    pitch = Math.max(pitch, 0.5 * (s.panels === 2 ? Math.abs(side) : side))
  }
  // On foot the eye can pass as close as the wingtip. Lift over the sail
  // instead of collapsing the boom into the courier after dismount.
  const rig = s.parked
  if (rig && s.panels && Math.hypot(s.x - rig.x, s.n - rig.n) < 11) {
    const sin = Math.sin(rig.heading), cos = Math.cos(rig.heading)
    const dx = Math.sin(s.yaw), dn = Math.cos(s.yaw)
    function clear(u, v, height) {
      const x = s.x - rig.x - u * cos - v * sin, n = s.n - rig.n + u * sin - v * cos
      const along = x * dx + n * dn, across = Math.abs(x * dn - n * dx)
      if (along <= 0 || across >= 1.8) return
      const lift = Math.atan2(rig.y + height - s.y, Math.max(0.85, along - 0.35))
      pitch = Math.max(pitch, lift * ease(1 - across / 1.8) * ease(Math.min(1, along)))
    }
    for (let i = 0; i < s.panels; i++) {
      const side = i ? 1 : -1
      clear(1.36 * side, 0, 1.65)
      clear(2.06 * side, -0.85, 0.9)
    }
  }
  // Look over the edge during a fall, then ease back to the player's orbit.
  const ticks = s.fall || Math.max(0, s.recovered - HZ / 3)
  return pitch + (Math.PI / 2 - pitch) * ease(Math.min(1, ticks / (2 * HZ / 3)))
}

// Sweep from the hood to the desired eye. Keep the near plane inside the gap.
function place(s, extension) {
  const zoom = ease(s.viewSpeed / TRIKE.caps[2])
  const reach = CAMERA.distance + 2.4 * zoom
  const hood = s.parked ? 1.62 : 2.27
  const rise = (1.9 + 1.25 * zoom - hood) / reach
  const pitch = tilt(s)
  const dx = -Math.sin(s.yaw) * Math.cos(pitch)
  const dn = -Math.cos(s.yaw) * Math.cos(pitch)
  const dy = Math.sin(pitch) + rise
  let distance = Math.min(s.boom + extension, reach)
  let enter, exit
  function slab(start, step, radius) {
    if (Math.abs(step) < 1e-9) return Math.abs(start) <= radius
    const mid = -start / step, half = radius / Math.abs(step)
    enter = Math.max(enter, mid - half)
    exit = Math.min(exit, mid + half)
    return enter <= exit
  }
  function block(x, n, width, length, bottom, top, sin = 0, cos = 1, grade = 0) {
    enter = 0
    exit = reach
    const a = s.x - x, b = s.n - n
    const along = a * sin + b * cos, step = dx * sin + dn * cos
    if (!slab(a * cos - b * sin, dx * cos - dn * sin, width / 2 + 0.14) ||
        !slab(along, step, length / 2 + 0.14) ||
        !slab(s.y + hood - along * grade - (top + bottom) / 2, dy - step * grade, (top - bottom) / 2 + 0.16)) return
    // The courier can walk through a narrow post. Keep the eye beyond it until there's room.
    if (enter < 1.2 && width < 1 && length < 1) {
      const approach = reach - (reach - 1.2) * ease(enter / 1.2)
      distance = Math.max(exit, Math.min(distance, approach))
    } else distance = Math.min(distance, enter)
  }
  for (const p of ground) {
    const relief = Math.abs(p.grade) * p.length / 2
    if (p.y + relief + 0.2 < s.y + hood) continue
    block(p.x, p.n, p.width, p.length, WATER - relief, p.y, p.sin, p.cos, p.grade)
  }
  // The arch piers sit outside camera reach. The spare hangs over the path.
  const rail = loft.y + 7
  for (const side of [-1, 1]) block(loft.x + side * 3.2, loft.n, 0.2, 0.2, WATER, rail)
  block(loft.x, loft.n, 7, 0.3, rail, rail + 0.3)
  if (!s.loftTaken) block(loft.x, loft.n, 5.2, 0.2, rail - 2.5, rail)
  block(home.x, home.n, 0.13, 0.13, home.y, home.y + 4)
  for (const p of tethers) {
    if (!s.freed.includes(p.name)) block(p.x, p.n, 0.07, 0.07, p.y, p.y + 4.8)
  }
  s.boom = distance
  s.aim = hood + rise * distance
}

export function follow(s, aspect) {
  const distance = s.boom
  const height = s.y + s.aim
  const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw)
  const pitch = tilt(s)
  const up = Math.cos(pitch), down = Math.sin(pitch)
  // Boost widens the view a touch; focal length eases with boost left.
  const focal = 1.7 - 0.2 * Math.min(1, (s.boostTicks || 0) / HZ)
  return (out, x, y, z) => {
    x -= s.x
    y -= height
    z += s.n
    const ahead = x * sin - z * cos
    out[0] = focal * (x * cos + z * sin) / aspect
    out[1] = focal * (y * up + ahead * down)
    out[2] = distance + ahead * up - y * down
  }
}

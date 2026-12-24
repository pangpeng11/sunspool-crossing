import { PENNANT_TICKS, REACH } from '../core/Constants.js'
import { home, tethers } from '../level/Atlas.js'

export function actionAt(s) {
  if (s.phase !== 'play' || s.fall || s.result || !s.parked) return null
  const near = p => Math.hypot(s.x - p.x, s.n - p.n) <= REACH + 1e-9
  if (s.freed.length === tethers.length) return near(home) ? home : null
  return tethers.find(p => !s.freed.includes(p.name) && near(p)) ?? null
}

export function interact(s) {
  const site = actionAt(s)
  if (!site) return false
  if (site === home) {
    s.signalHeading = s.heading
    s.result = { ticks: s.ticks, pennant: s.ticks <= PENNANT_TICKS, bridges: s.spans.length }
    s.phase = 'finished'
  } else {
    s.freed.push(site.name)
    if (s.pin === site.name || s.freed.length === tethers.length) {
      s.pin = tethers.find(p => !s.freed.includes(p.name))?.name ?? 'Hem Harbor'
    }
  }
  return true
}

export function rayPose(s, post) {
  const slot = s.freed.indexOf(post.name)
  if (slot < 0) return { x: post.x, n: post.n, y: post.y + 4.8, yaw: 0, tethered: true }
  // Gather beyond the flag along the courier's approach, even after they turn away.
  const yaw = s.signalHeading
  const side = (slot - 1) * (s.result ? 5 : 12)
  const ahead = s.result ? 5.5 : 16
  return {
    x: home.x + ahead * Math.sin(yaw) + side * Math.cos(yaw),
    n: home.n + ahead * Math.cos(yaw) - side * Math.sin(yaw),
    y: home.y + (slot === 1 ? 4.8 : 4.3), yaw, tethered: false
  }
}

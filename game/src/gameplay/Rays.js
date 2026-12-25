import { HZ, PENNANT_TICKS, REACH } from '../core/Constants.js'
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
    s.raisedAt = s.clock
    s.result = { ticks: s.ticks, pennant: s.ticks <= PENNANT_TICKS, bridges: s.spans.length }
    s.phase = 'finished'
  } else {
    s.freed.push(site.name)
    s.released[site.name] = s.clock
    if (s.pin === site.name || s.freed.length === tethers.length) {
      s.pin = tethers.find(p => !s.freed.includes(p.name))?.name ?? 'Hem Harbor'
    }
  }
  return true
}

export const FLIGHT_TICKS = 8 * HZ

const clamp = t => Math.max(0, Math.min(1, t))
const ease = t => t * t * (3 - 2 * t)
const turn = (from, to, t) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * t

// Pure in the run's clock, so there is only ever one animal per tether.
export function rayPose(s, post) {
  const i = tethers.findIndex(p => p.name === post.name)
  const slot = s.freed.indexOf(post.name)
  const beat = s.clock / (18 + 5 * i) + 2 * i
  const flap = 0.22 * Math.sin(beat)
  const orbit = s.clock / (5 * HZ) + i * 2.1
  const perch = {
    x: post.x + 7 * Math.sin(orbit), n: post.n + 7 * Math.cos(orbit),
    y: post.y + 8 + 0.6 * Math.sin(beat / 2)
  }
  if (slot < 0) return { ...perch, yaw: orbit + Math.PI / 2, flap, tethered: true, slack: 0.5 - 0.4 * Math.sin(beat / 2) }
  // Gather beyond the flag along the courier's approach, closing in as it rises.
  const raised = s.result ? ease(clamp((s.clock - s.raisedAt) / (2 * HZ))) : 0
  const yaw = turn(0, s.signalHeading, raised)
  const circle = s.clock / (7 * HZ) + slot * 2.1, radius = 24 + slot * 7
  const goal = {
    x: home.x + radius * Math.sin(circle),
    n: home.n + 12 + radius * Math.cos(circle),
    y: home.y + 15 + slot * 2.5 + 0.5 * Math.sin(beat / 2)
  }
  const age = s.clock - s.released[post.name]
  const t = clamp(age / FLIGHT_TICKS), e = ease(t)
  const course = Math.atan2(goal.x - post.x, goal.n - post.n)
  return {
    x: perch.x + (goal.x - perch.x) * e,
    n: perch.n + (goal.n - perch.n) * e,
    y: perch.y + (goal.y - perch.y) * e + 28 * Math.sin(Math.PI * t),
    yaw: turn(course, circle + Math.PI / 2, ease(clamp(5 * t - 4))),
    flap, tethered: false, slack: ease(clamp(age / HZ)), rear: raised
  }
}

import { HZ, MAX_STEPS, PENNANT_TICKS, TRIKE, WEAVE_TICKS } from './Constants.js'
import { events } from './EventBus.js'
import { newRun, changeMode } from './GameState.js'
import { travel, trikeAction, mountOrPark } from '../gameplay/Travel.js'
import { cutAt, loftStatus, takeSail, weave, woven } from '../gameplay/Weave.js'
import { actionAt, interact } from '../gameplay/Rays.js'
import { readControls } from '../systems/Input.js'
import { orbit, track } from '../systems/Camera.js'
import { home, tethers } from '../level/Atlas.js'
import { createCoast } from '../level/Coast.js'
import { createChart } from '../ui/Chart.js'

function progressText(s) {
  const count = s.freed.length + '/' + tethers.length + ' rays · '
  if (!s.result) {
    const target = s.ticks > PENNANT_TICKS ? 'Pennant missed' : 'Pennant ≤ ' + PENNANT_TICKS / HZ + ' s'
    return count + Math.floor(s.ticks / HZ) + ' s · ' + target
  }
  const { ticks, pennant, bridges } = s.result
  const award = pennant ? 'Pennant earned' : 'Pennant missed'
  return count + (ticks / HZ).toFixed(2) + ' s · ' + award + ' · ' + bridges + (bridges === 1 ? ' bridge' : ' bridges')
}

// A rider can't release or raise. Say so before they hunt for the button.
function arrival(s) {
  if (s.parked || s.result) return null
  const goals = s.freed.length === tethers.length ? [home] : tethers.filter(p => !s.freed.includes(p.name))
  const goal = goals.find(p => Math.hypot(s.x - p.x, s.n - p.n) <= 12)
  if (!goal) return null
  const then = goal === home ? 'raise the flag' : 'release the ' + goal.name + ' ray'
  return (s.speed ? 'Space · Stop, then E to park' : 'E · Park trike') + ', then ' + then
}

function prompt(s) {
  if (s.confirm) return 'Start over? Press R again or Esc to cancel'
  if (s.phase === 'paused') return 'Paused · Esc resume · R restart'
  if (s.phase === 'finished') return 'Flag raised · Pennant ' + (s.result.pennant ? 'earned' : 'missed') + ' · R restart · Esc explore'
  if (s.fall) return 'Overboard!'
  const site = actionAt(s)
  if (site === home) return 'E · Raise the flag'
  if (site) return 'E · Release the ' + site.name + ' ray'
  const near = arrival(s)
  if (near) return near
  const trike = trikeAction(s)
  const action = trike ? ' · E · ' + trike : ''
  const loft = loftStatus(s)
  if (loft === 'available') return 'E · Take spare sail · ' + TRIKE.caps[s.panels] + ' → ' + TRIKE.caps[s.panels + 1] + ' m/s'
  if (loft === 'full') return 'Rig full · Spare sail stays here' + action
  if (loft === 'empty') return 'Loft empty · ' + TRIKE.caps[s.panels] + ' m/s limit' + action
  const cut = cutAt(s, s.parked ? 0 : 32)
  if (cut && !s.recovered) {
    const speed = TRIKE.caps[s.panels]
    if (woven(s, cut)) return cut.name + ' open · ' + speed + ' m/s limit' + action
    if (!s.panels) return cut.name + ' · No sails left · Take the coast road' + action
    const cost = ' · 1 sail · ' + speed + ' → ' + TRIKE.caps[s.panels - 1] + ' m/s'
    if (s.speed) return cut.name + cost + (s.parked ? ' · Stop on the pad' : ' · Space · Stop on the gold pad')
    if (!trike) return cut.name + cost + ' · Bring the trike within 3 m'
    if (!cutAt(s)) return cut.name + cost + ' · Drive onto the gold pad' + action
    const hold = s.weaveTicks ? 'Weaving' : 'Hold Q ' + WEAVE_TICKS / HZ + ' s'
    return cut.name + ' · ' + hold + cost + action
  }
  if (s.result) return 'Flag raised · Explore the shore · Esc then R restarts' + action
  if (s.recovered) return 'Back on shore · +5 s' + action
  const remaining = tethers.filter(p => !s.freed.includes(p.name)).map(p => p.name)
  const goal = remaining.length ? 'Free the rays · ' + remaining.join(', ') : 'Return to the red flag at Hem Harbor'
  return goal + action
}

const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
// Dress the plain prompt text with key caps: "E · Park" -> [E] Park.
function dress(text) {
  return esc(text)
    .replace(/\b(Hold Q|Space|Esc|Shift|E|Q|R|M)\b(?= ·| |$| again| resume| restart| explore| to| \d)/g,
      '<span class="key">$1</span>')
    .replace(/ · /g, ' · ')
}

export function start(canvas, status, progress) {
  const el = id => document.getElementById(id)
  const raysEl = el('rays'), nextEl = el('objective-next')
  const speedEl = el('speed'), barEl = el('speed-bar'), gaugeEl = el('gauge')
  const sailIcons = el('sail-icons'), sailNote = el('sail-note')
  const driftChip = el('drift-chip'), speedlines = el('speedlines')
  const pauseEl = el('pause'), finishEl = el('finish')
  const rayPath = 'M1 11Q7 3 12 6Q17 3 23 11Q16 9 12 13Q8 9 1 11Z'
  raysEl.innerHTML = tethers.map(p =>
    `<span class="ray" data-ray="${p.name}"><svg viewBox="0 0 24 14"><path d="${rayPath}"/></svg>${p.name}<span class="tick">✓</span></span>`).join('')
  const fire = name => events.dispatchEvent(new Event(name))
  el('resume').addEventListener('click', () => fire('escape'))
  el('restart').addEventListener('click', () => fire('restart'))
  el('again').addEventListener('click', () => fire('restart'))
  el('explore').addEventListener('click', () => fire('escape'))
  let shownPhase = '', shownConfirm = null
  const draw = createCoast(canvas)
  const input = readControls(canvas)
  const { held } = input
  let s = newRun(), previous = performance.now(), ticks = 0
  // Render interpolation: simulation is fixed 60 Hz, displays are not.
  // Drawing the raw state judders; draw between the last two states.
  let before = null
  const angle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k
  function renderState(alpha) {
    if (!before || alpha >= 1) return s
    const r = { ...s }
    for (const key of ['x', 'n', 'y', 'pitch', 'speed', 'walkSpeed', 'gait', 'bank', 'dive',
      'steer', 'roll', 'corner', 'sway', 'boom', 'aim', 'clock', 'slip', 'driftDist', 'boostTicks']) {
      if (typeof before[key] === 'number' && typeof s[key] === 'number') {
        r[key] = before[key] + (s[key] - before[key]) * alpha
      }
    }
    r.heading = angle(before.heading, s.heading, alpha)
    r.yaw = angle(before.yaw, s.yaw, alpha)
    if (before.velHeading !== undefined && s.velHeading !== undefined) r.velHeading = angle(before.velHeading, s.velHeading, alpha)
    const strideDelta = ((s.stride - before.stride + 1.5) % 1) - 0.5
    r.stride = (before.stride + strideDelta * alpha + 1) % 1
    if (before.fallY !== null && s.fallY !== null && before.fallY !== undefined) {
      r.fallY = before.fallY + (s.fallY - before.fallY) * alpha
    }
    return r
  }
  const chart = createChart(document.getElementById('chart'), pin => {
    if (s.phase === 'map') s.pin = pin
  })
  for (const command of ['pause', 'escape', 'restart', 'map']) {
    events.addEventListener(command, () => {
      if (command === 'restart' && s.phase === 'play') return
      s = changeMode(s, command)
      input.clear()
      ticks = 0
      previous = performance.now()
    })
  }

  function frame(now) {
    if (s.phase === 'play') {
      orbit(s, input.dx, input.dy)
      input.dx = input.dy = 0
      ticks += Math.min(MAX_STEPS, Math.max(0, now - previous) * HZ / 1000)
      // Subtracting frame timestamps can leave a whole tick just below 1.
      const count = Math.min(MAX_STEPS, Math.floor(ticks + 1e-9))
      ticks = Math.max(0, ticks - count)
      for (let i = 0; i < count && s.phase === 'play'; i++) {
        if (i === count - 1) before = { ...s }
        if (s.fall) input.clear()
        s.clock++
        travel(s, held.has('KeyD') - held.has('KeyA'), held.has('KeyW') - held.has('KeyS'),
          held.has('ShiftLeft') || held.has('ShiftRight'), held.has('Space'))
        if (input.use && !interact(s) && !takeSail(s)) mountOrPark(s)
        weave(s, held.has('KeyQ') && !input.use, input.weave)
        track(s, input.dragging)
        input.use = input.weave = false
      }
    }
    // The flock keeps flying behind the finished card.
    if (s.phase === 'finished') s.clock += Math.min(MAX_STEPS, Math.max(0, now - previous) * HZ / 1000)
    previous = now
    chart(s)
    if (s.phase === 'map') {
      requestAnimationFrame(frame)
      return
    }
    const text = prompt(s)
    if (status.dataset.text !== text) { status.dataset.text = text; status.innerHTML = dress(text) }
    const score = progressText(s)
    if (progress.dataset.text !== score) {
      progress.dataset.text = score
      progress.innerHTML = esc(score).replace(/(\d+(?:\.\d+)? s)/, '<b>$1</b>')
    }
    // Objective card + gauge, refreshed only when their values change.
    const remaining = tethers.filter(p => !s.freed.includes(p.name)).map(p => p.name)
    const next = s.result ? 'Flag raised at Hem Harbor'
      : remaining.length ? 'Free the rays · ' + remaining.join(', ')
      : 'Return to the red flag at Hem Harbor'
    if (nextEl.textContent !== next) nextEl.textContent = next
    for (const chip of raysEl.children) {
      chip.classList.toggle('free', s.freed.includes(chip.dataset.ray))
    }
    const riding = !s.parked
    const speed = Math.abs(riding ? s.speed : s.walkSpeed || 0)
    const cap = riding ? TRIKE.caps[s.panels] + (s.boostTicks > 0 ? s.boostPower : 0) : 8
    speedEl.textContent = speed.toFixed(0)
    barEl.style.width = Math.min(100, speed / cap * 100) + '%'
    gaugeEl.style.opacity = riding ? 1 : 0.82
    const sailKey = s.panels + '/' + riding
    if (sailIcons.dataset.key !== sailKey) {
      sailIcons.dataset.key = sailKey
      sailIcons.innerHTML = [0, 1].map(i =>
        `<span class="${i < s.panels ? '' : 'spent'}">▲</span>`).join('')
      sailNote.textContent = riding
        ? s.panels + (s.panels === 1 ? ' sail' : ' sails') + ' · cap ' + TRIKE.caps[s.panels] + ' m/s'
        : 'on foot'
    }
    // Drift meter / boost chip + speed-line vignette.
    const driftText = s.boostTicks > 0 ? 'BOOST!'
      : s.drifting || s.driftDist > 0 ? 'DRIFT ' + Math.floor(s.driftDist) + ' m' +
        (s.driftDist >= 25 ? ' · release Shift!' : ' / 25 m')
      : ''
    if (driftChip.textContent !== driftText) driftChip.textContent = driftText
    driftChip.classList.toggle('on', !!driftText)
    driftChip.classList.toggle('boost', s.boostTicks > 0)
    speedlines.classList.toggle('on', s.boostTicks > 0)
    // Pause / completion sheets.
    if (s.phase !== shownPhase || s.confirm !== shownConfirm) {
      const was = shownPhase
      shownPhase = s.phase
      shownConfirm = s.confirm
      pauseEl.classList.toggle('open', s.phase === 'paused')
      finishEl.classList.toggle('open', s.phase === 'finished')
      if (s.phase === 'paused') {
        el('pause-recap').textContent = next + '. A sail woven into a bridge shortens the road and lowers your top speed.'
        el('pause-rays').textContent = s.freed.length + '/' + tethers.length
        el('pause-clock').textContent = Math.floor(s.ticks / HZ) + ' s'
        el('pause-sails').textContent = s.panels
        if (was !== 'paused') el('resume').focus()
      }
      if (s.phase === 'finished' && s.result) {
        el('finish-recap').textContent = 'All three rays circle over Hem Harbor. ' +
          (s.result.pennant ? 'Inside the pennant time.' : 'The pennant slipped away this run.')
        el('finish-time').textContent = (s.result.ticks / HZ).toFixed(1) + ' s'
        el('finish-pennant').textContent = s.result.pennant ? 'Earned' : 'Missed'
        el('finish-bridges').textContent = s.result.bridges
        if (was !== 'finished') el('again').focus()
      }
    }
    const confirmText = s.confirm ? 'Start over? Press restart again, or Esc to cancel.' : ''
    if (el('pause-confirm').textContent !== confirmText) el('pause-confirm').textContent = confirmText
    if (el('finish-confirm').textContent !== confirmText) el('finish-confirm').textContent = confirmText
    draw(renderState(Math.min(1, ticks)))
    requestAnimationFrame(frame)
  }
  frame(previous)
}

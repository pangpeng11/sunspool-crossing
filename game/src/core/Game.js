import { HZ, MAX_STEPS } from './Constants.js'
import { events } from './EventBus.js'
import { newRun, changeMode } from './GameState.js'
import { travel, trikeAction, mountOrPark } from '../gameplay/Travel.js'
import { actionAt, interact } from '../gameplay/Rays.js'
import { readControls } from '../systems/Input.js'
import { orbit } from '../systems/Camera.js'
import { createCoast } from '../level/Coast.js'

function prompt(s) {
  if (s.confirm) return 'Start over? Press R again or Esc to cancel'
  if (s.phase === 'paused') return 'Paused · Esc resume · R restart'
  if (s.phase === 'finished') return 'Flag raised · R restart · Esc explore'
  if (s.fall) return 'Overboard!'
  const site = actionAt(s)
  if (site) return 'E · ' + site
  let goal = s.freed ? 'Return to the red flag' : 'Free the kite at the far post'
  if (s.raised) goal = 'Flag raised · Explore the shore'
  else if (s.recovered) goal = 'Back on shore · +5 s'
  const trike = trikeAction(s)
  return trike ? goal + ' · E · ' + trike : goal
}

export function start(canvas, status) {
  const draw = createCoast(canvas)
  const input = readControls(canvas)
  const { held } = input
  let s = newRun(), previous = performance.now(), ticks = 0
  for (const command of ['pause', 'escape', 'restart']) {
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
        if (s.fall) input.clear()
        travel(s, held.has('KeyD') - held.has('KeyA'), held.has('KeyW') - held.has('KeyS'),
          held.has('ShiftLeft') || held.has('ShiftRight'), held.has('Space'))
        if (input.use) {
          if (actionAt(s)) interact(s)
          else mountOrPark(s)
        }
        input.use = false
      }
    }
    previous = now
    const text = prompt(s)
    if (status.textContent !== text) status.textContent = text
    draw(s)
    requestAnimationFrame(frame)
  }
  frame(previous)
}

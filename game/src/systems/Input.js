import { events } from '../core/EventBus.js'

export function readControls(canvas) {
  const held = new Set()
  const input = {
    held, use: false, weave: false, dx: 0, dy: 0,
    clear() {
      held.clear()
      input.use = input.weave = false
      input.dx = input.dy = 0
    }
  }
  window.addEventListener('keydown', e => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.code === 'Escape') events.dispatchEvent(new Event('escape'))
    else if (e.code === 'KeyM') events.dispatchEvent(new Event('map'))
    else if (e.code === 'KeyR') events.dispatchEvent(new Event('restart'))
    else if (e.code === 'KeyE') input.use = true
    else {
      if (e.code === 'KeyQ') input.weave = true
      held.add(e.code)
    }
  })
  window.addEventListener('keyup', e => held.delete(e.code))
  window.addEventListener('blur', () => events.dispatchEvent(new Event('pause')))
  canvas.addEventListener('pointerdown', e => canvas.setPointerCapture(e.pointerId))
  canvas.addEventListener('pointermove', e => {
    if ((e.buttons & 1) && canvas.hasPointerCapture(e.pointerId)) {
      input.dx += e.movementX
      input.dy += e.movementY
    }
  })
  return input
}

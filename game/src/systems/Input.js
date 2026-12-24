import { events } from '../core/EventBus.js'

export function readControls(canvas) {
  const held = new Set()
  let pointer = null
  const input = {
    held, use: false, weave: false, dx: 0, dy: 0,
    get dragging() { return pointer !== null },
    clear() {
      held.clear()
      pointer = null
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
  canvas.addEventListener('pointerdown', e => {
    if (e.button > 0 || input.dragging) return
    pointer = e.pointerId
    canvas.setPointerCapture(pointer)
  })
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(end, e => {
      if (pointer === e.pointerId) pointer = null
    })
  }
  canvas.addEventListener('pointermove', e => {
    if ((e.buttons & 1) && pointer === e.pointerId) {
      input.dx += e.movementX
      input.dy += e.movementY
    }
  })
  return input
}

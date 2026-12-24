import { CAMERA } from '../core/Constants.js'

export function orbit(s, dx, dy) {
  s.yaw += dx * CAMERA.drag
  s.pitch = Math.max(CAMERA.min, Math.min(CAMERA.max, s.pitch + dy * CAMERA.drag))
}

// Perspective coordinates relative to a point just above the courier.
export function follow(s, aspect) {
  const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw)
  const up = Math.cos(s.pitch), down = Math.sin(s.pitch)
  return (out, x, y, z) => {
    x -= s.x
    y -= s.y + 1.9
    z += s.n
    const ahead = x * sin - z * cos
    out[0] = 1.7 * (x * cos + z * sin) / aspect
    out[1] = 1.7 * (y * up + ahead * down)
    out[2] = CAMERA.distance + ahead * up - y * down
  }
}

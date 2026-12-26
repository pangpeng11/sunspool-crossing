import { rayPose } from '../gameplay/Rays.js'
import { tethers } from './Atlas.js'

// Right halves in metres, [across, forward]. The chart draws the same outlines.
export const silhouettes = [
  // Bell: a broad dome and a clapper.
  [[[0,1],[1.1,0.8],[1.2,-0.5],[0,-0.9]], [[1.1,0.8],[1.9,0.2],[1.7,-0.2],[1.2,-0.5]],
    [[0,-0.9],[0.14,-0.9],[0.14,-1.7],[0,-1.7]], [[0,-1.6],[0.4,-1.9],[0,-2.3],[0,-1.9]]],
  // Needle: swept points and one long tail.
  [[[0,1.8],[0.35,0.5],[0.3,-0.7],[0,-0.9]], [[0.35,0.5],[2.3,-1.2],[1.2,-0.7],[0.3,-0.3]],
    [[0,-0.9],[0.09,-0.9],[0.07,-3.6],[0,-3.6]]],
  // Fans: three blades and a fork.
  [[[0,0.9],[0.4,0.5],[0.4,-0.5],[0,-0.7]], [[0.4,0.5],[1.4,1.6],[2.3,0.8],[0.4,0.1]],
    [[0.4,0.1],[2.6,0.5],[2.2,-0.7],[0.4,-0.2]], [[0.4,-0.2],[1.9,-1.1],[1.1,-1.6],[0.4,-0.5]],
    [[0,-0.6],[0.2,-0.6],[0.95,-2.3],[0.65,-2.3]]]
]
const colors = [0x2e7fb8, 0x6a5acd, 0x12a594] // bright tops, drawn unlit (alpha 3)
const lines = [0xd89a2b, 0xfff1c9, 0xc84134]

export function drawFlock(s, project, corners, box, quad) {
  function strand(a, b, color) {
    for (const [dx, dn] of [[0.045, 0], [0, 0.045]]) {
      for (const [k, p, side] of [[0, a, -1], [1, a, 1], [2, b, 1], [3, b, -1]]) {
        project(corners[k], p[0] + side * dx, p[1], -p[2] - side * dn)
      }
      quad(corners[0], corners[1], corners[2], corners[3], color)
    }
  }
  tethers.forEach((post, i) => {
    box(post.x, post.y + 0.65, post.n, 0.36, 1.3, 0.36, 0x29394a)
    box(post.x, post.y + 1.36, post.n, 0.55, 0.14, 0.55, lines[i])
    const { x, y, n, yaw, tethered, flap, slack, rear = 0 } = rayPose(s, post)
    const anchor = [post.x, post.y + 1.4, post.n]
    // A held line sags and tightens with the ray. A cut one drops to the deck.
    const end = tethered ? [x, y - 0.2, n]
      : [post.x + 1.8 * slack, post.y + 1.4 - 1.33 * slack, post.n + 0.6 * slack]
    // Needle has a paired line.
    for (const twin of i === 1 ? [-0.14, 0.14] : [0]) {
      let last = anchor
      for (let j = 1; j <= 6; j++) {
        const t = j / 6, sag = Math.sin(Math.PI * t) * (tethered ? slack : 0.3 * slack)
        const next = [anchor[0] + (end[0] - anchor[0]) * t + twin * Math.sin(Math.PI * t) + sag * 0.5,
          anchor[1] + (end[1] - anchor[1]) * t - sag * 0.5, anchor[2] + (end[2] - anchor[2]) * t]
        strand(last, next, lines[i])
        // Fans carries knotted flags.
        if (i === 2 && j % 2 === 0 && j < 6) box(next[0], next[1], next[2], 0.22, 0.22, 0.22, 0xfff1c9)
        last = next
      }
    }
    const sin = Math.sin(yaw), cos = Math.cos(yaw), S = 2.6
    // Unlit (alpha 3) so the belly reads pale from below, never a black silhouette.
    const at = (side, u, f, dy) => [x + (side * u * cos + f * sin) * S,
      y + dy + (u * (0.18 + flap) + f * 0.9 * rear) * S,
      n + (-side * u * sin + f * cos) * S]
    const wing = (scale, dy, color) => {
      for (const shape of silhouettes[i]) for (const side of [-1, 1]) {
        shape.forEach(([u, f], k) => {
          const p = at(side, u * scale, f * scale, dy)
          project(corners[k], p[0], p[1], -p[2])
        })
        quad(corners[0], corners[1], corners[2], corners[3], color, 1, 0, 3)
      }
    }
    wing(1.07, -0.12, lines[i]) // contrasting rim
    wing(1, 0, colors[i]) // coloured top
    wing(0.9, -0.3, colors[i]) // species colour below too: pale vanished into the sky
    wing(0.42, -0.42, 0xfff3d6)
    // Eye spots lie flat on the belly surface, following flap and yaw.
    for (const side of [-1, 1]) for (const [u, f, r, c] of
      [[1.25, 0, 0.34, 0xffb426], [1.25, 0, 0.17, 0x20354f]]) {
      [[u - r, f], [u, f + r], [u + r, f], [u, f - r]].forEach(([a, b], k) => {
        const p = at(side, a, b, -0.36)
        project(corners[k], p[0], p[1], -p[2])
      })
      quad(corners[0], corners[1], corners[2], corners[3], c, 1, 0, 3)
    }
    let tail = [x - 2 * sin, y, n - 2 * cos]
    for (let j = 1; j <= 5; j++) { // long whip tail
      const next = [x - (2 + j * 1.7) * sin + Math.sin(flap * 3 + j) * 0.3, y - j * 0.22, n - (2 + j * 1.7) * cos]
      strand(tail, next, colors[i]); tail = next
    }
    box(x, y - 0.1, n, 0.6, 0.45, 2.4, colors[i], yaw)
  })
}

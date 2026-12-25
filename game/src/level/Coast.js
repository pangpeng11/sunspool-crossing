import { WATER } from '../core/Constants.js'
import { rayPose } from '../gameplay/Rays.js'
import { follow } from '../systems/Camera.js'
import { ground, spans, home, loft, tethers, ROAD_WIDTH } from './Atlas.js'
import { drawCourier } from './Rig.js'

// Each corner index picks the positive half of X, Y and Z with bits 1, 2 and 4.
const faces = [[2,3,7,6], [0,1,5,4], [4,5,7,6], [0,1,3,2], [0,2,6,4], [1,3,7,5]]
const light = [1, 0.5, 0.8, 0.67, 0.9, 0.72]
const chalk = 0.55
const bands = [0xffdcaa, 0xc45a42, 0x633a49, 0xedfff0, 0x5ae1cc, 0x159eb5]

// Cut the rock and the breakers from the same outline as the walkable cap.
function shoreline() {
  const edges = []
  for (const p of ground) {
    if (p.kind === 'stairs') continue
    for (const side of [-1, 1]) for (const end of [false, true]) {
      const count = Math.ceil((end ? p.width : p.length) / 12)
      const columns = []
      for (let i = 0; i <= count; i++) {
        const t = 2 * i / count - 1
        const u = end ? t : side, v = end ? side : t
        const x = p.x + (u * p.width * p.cos + v * p.length * p.sin) / 2
        const n = p.n + (v * p.length * p.cos - u * p.width * p.sin) / 2
        const y = p.y + p.grade * v * p.length / 2 - chalk
        const wave = Math.sin(x * 0.63 + n * 0.42)
        const tide = (r, h) => [x + r * (u * p.cos + v * p.sin), WATER + h, -n - r * (v * p.cos - u * p.sin)]
        columns.push([
          [x, y, -n], [x, y - (y - WATER) * (0.25 + 0.1 * wave), -n],
          [x, WATER + (y - WATER) * (0.21 - 0.08 * wave), -n], tide(0, 0.12),
          tide(2 + 1.4 * wave, 0.09), tide(6 + 2 * wave, 0.06), tide(15 - 3 * wave, 0)
        ])
      }
      edges.push(columns)
    }
  }
  return edges
}

export function createCoast(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false })
  if (!gl) throw Error('WebGL is unavailable.')
  const program = gl.createProgram()
  function attach(type, source) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  attach(gl.VERTEX_SHADER, `
    attribute vec3 point, color;
    varying lowp vec3 tint;
    void main() {
      gl_Position = vec4(point.xy, point.z - 0.2, point.z);
      tint = color;
    }`)
  attach(gl.FRAGMENT_SHADER, `
    precision mediump float;
    varying lowp vec3 tint;
    void main() { gl_FragColor = vec4(tint, 1.0); }`)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.enable(gl.DEPTH_TEST)
  gl.clearColor(0.78, 0.88, 0.92, 1)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  for (const [name, offset] of [['point', 0], ['color', 12]]) {
    const index = gl.getAttribLocation(program, name)
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, 3, gl.FLOAT, false, 24, offset)
  }

  // Batch the island instead of uploading each stair and road section separately.
  const points = count => Array.from({ length: count }, () => new Float32Array(3))
  const corners = points(8)
  const vertices = new Float32Array(384 * 36 * 6)
  let project, offset = 0
  function flush() {
    gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, offset), gl.DYNAMIC_DRAW)
    gl.drawArrays(gl.TRIANGLES, 0, offset / 6)
    offset = 0
  }

  function vertex(point, r, g, b) {
    vertices[offset++] = point[0]
    vertices[offset++] = point[1]
    vertices[offset++] = point[2]
    vertices[offset++] = r
    vertices[offset++] = g
    vertices[offset++] = b
  }

  function quad(a, b, c, d, color, shade = 1, haze = 0) {
    if (offset === vertices.length) flush()
    const light = shade * (1 - haze) / 255
    const red = (color >> 16) * light + haze * 0.78
    const green = (color >> 8 & 255) * light + haze * 0.88
    const blue = (color & 255) * light + haze * 0.92
    vertex(a, red, green, blue)
    vertex(b, red, green, blue)
    vertex(c, red, green, blue)
    vertex(a, red, green, blue)
    vertex(c, red, green, blue)
    vertex(d, red, green, blue)
  }

  function box(x, y, north, width, height, depth, color, yaw = 0, grade = 0) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    for (let i = 0; i < 8; i++) {
      const dx = (i & 1 ? 0.5 : -0.5) * width
      const dy = (i & 2 ? 0.5 : -0.5) * height
      const dz = (i & 4 ? 0.5 : -0.5) * depth
      project(corners[i], x + dx * cos - dz * sin, y + dy - dz * grade, -north + dx * sin + dz * cos)
    }
    for (let face = 0; face < 6; face++) {
      const [a, b, c, d] = faces[face]
      quad(corners[a], corners[b], corners[c], corners[d], color, light[face])
    }
  }

  const edges = shoreline()
  let left = points(bands.length + 1), right = points(bands.length + 1)
  function drawShore() {
    for (const columns of edges) {
      let previous = 0
      for (let i = 0; i < columns.length; i++) {
        // Reject a strip only when both profiles lie outside the same clip plane.
        let outside = 7
        for (let j = 0; j < right.length; j++) {
          const p = columns[i][j]
          project(right[j], p[0], p[1], p[2])
          const x = right[j][0], z = right[j][2]
          if (z > 0) outside &= ~1
          if (x >= -z) outside &= ~2
          if (x <= z) outside &= ~4
        }
        if (i && !(previous & outside)) {
          const shade = i % 3 === 1 ? 1 : 0.88
          const haze = Math.max(0, Math.min(0.7, (right[0][2] - 90) / 630))
          for (let j = 0; j < bands.length; j++) {
            quad(left[j], left[j + 1], right[j + 1], right[j], bands[j], j < 3 ? shade : 1, haze)
          }
        }
        previous = outside
        const swap = left
        left = right
        right = swap
      }
    }
  }

  // Short, broken strokes across the deeper water. Keep them anchored during turns.
  function whitecaps(s) {
    const x0 = Math.floor(s.x / 22), n0 = Math.floor(s.n / 22)
    for (let i = x0 - 8; i <= x0 + 8; i++) for (let j = n0 - 8; j <= n0 + 8; j++) {
      const wave = Math.sin(78 * i + 31 * j)
      const x = i * 22 + 10 * wave, n = j * 22 + 9 * Math.cos(53 * j - 47 * i)
      project(corners[0], x, WATER, -n)
      const z = corners[0][2]
      if (z < -8 || z > 160 || Math.abs(corners[0][0]) > z + 14) continue
      const size = 1 - Math.max(0, z - 80) / 80
      for (let k = 0; k < 6; k++) {
        const px = x + (k % 3 - 1) * 4, pn = n + wave * k
        const r = (k === 1 ? 4 : 2) * size
        project(corners[0], px - r, WATER + 0.04, -pn)
        project(corners[1], px, WATER + 0.04, -pn + r * 0.2)
        project(corners[2], px + r, WATER + 0.04, -pn)
        project(corners[3], px, WATER + 0.04, -pn - r * 0.2)
        quad(corners[0], corners[1], corners[2], corners[3], k === 1 ? 0x96e8ea : 0x297cb1)
      }
    }
  }

  function wovenRoad(p) {
    const half = (p.length - p.pads[0].length) / 2
    box(p.x, p.y - 0.04, p.n, p.width, 0.2, p.length, 0xffb426, p.yaw)
    for (const sign of [-1, 1]) {
      const edge = sign * (p.width / 2 - 0.28)
      box(p.x + edge * p.cos, p.y, p.n - edge * p.sin, 0.56, 0.14, 2 * half, 0xc75729, p.yaw)
    }
    function thread(start, end, from, to, radius, color) {
      for (let i = 0; i < 4; i++) {
        const across = (i < 2 ? from : to) + (i === 1 || i === 2 ? radius : -radius)
        const along = i < 2 ? start : end
        project(corners[i], p.x + across * p.cos + along * p.sin, p.y + 0.08,
          -p.n + across * p.sin - along * p.cos)
      }
      quad(corners[0], corners[1], corners[2], corners[3], color)
    }
    // Match the chart's twenty alternating stitches, joined at each fold.
    const step = half / 10
    for (let i = 0; i < 20; i++) {
      const t = i * step - half, u = i % 2 ? 1.45 : -1.45
      thread(t, t + step, u, -u, 0.36, 0x192d4a)
      for (const side of [-1, 1]) {
        const x = side * (p.width / 2 - 0.28)
        thread(t + 1, t + step - 1, x, x, 0.1, 0xfff4bf)
      }
    }
  }

  return s => {
    const ratio = Math.min(2, window.devicePixelRatio)
    const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      gl.viewport(0, 0, w, h)
    }
    project = follow(s, w / h)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    box(0, WATER - 1, 0, 2400, 2, 2400, 0x18508e)
    for (const p of ground) {
      const height = p.kind === 'stairs' ? p.y - WATER : chalk
      box(p.x, p.y - height / 2, p.n, p.width, height, p.length,
        p.kind === 'stairs' ? 0xad654b : 0xd99158, p.yaw, p.grade)
      if (p.kind === 'road') box(p.x, p.y, p.n, ROAD_WIDTH, 0.04, p.length, 0x984d3d, p.yaw, p.grade)
    }
    for (const p of ground) {
      if (p.kind === 'road') box(p.x, p.y, p.n, ROAD_WIDTH - 0.9, 0.08, p.length, 0xffefd2, p.yaw, p.grade)
    }
    drawShore()
    whitecaps(s)
    for (const span of spans) {
      for (const p of span.pads) {
        box(p.x, p.y, p.n, p.width, 0.14, p.length, 0xffb426, p.yaw)
        box(p.x, p.y, p.n, p.width - 0.8, 0.18, p.length - 0.8, 0x29394a, p.yaw)
        box(p.x, p.y, p.n, p.width - 1.4, 0.2, p.length - 1.4, 0x65999b, p.yaw)
        for (const side of [-1, 1]) for (let i = -2; i <= 2; i++) {
          const x = side * 3
          box(p.x + x * p.cos + i * p.sin, p.y + 0.1, p.n - x * p.sin + i * p.cos,
            0.26, 0.03, 0.55, 0xffefd2, p.yaw)
        }
      }
    }
    for (const p of s.spans) wovenRoad(p)
    // Leave clearance for the follow camera when the courier passes under the spare.
    const rail = loft.y + 7
    for (const side of [-1, 1]) {
      box(loft.x + side * 3.2, (rail + WATER) / 2, loft.n, 0.2, rail - WATER, 0.2, 0x29394a)
    }
    box(loft.x, rail + 0.15, loft.n, 7, 0.3, 0.3, 0x29394a)
    if (!s.loftTaken) {
      box(loft.x, rail - 1.25, loft.n, 2.4, 2.5, 0.18, 0xffb426)
      box(loft.x, rail - 2, loft.n, 2.4, 0.14, 0.2, 0x29394a)
    }
    box(home.x, 2, home.n, 0.13, 4, 0.13, 0x29394a)
    box(home.x - 0.87, s.result ? 3.45 : 1.8, home.n, 1.7, 0.96, 0.07, 0xe34131)
    for (const p of tethers) {
      box(p.x, p.y + 0.65, p.n, 0.36, 1.3, 0.36, 0x29394a)
      const { x, y, n, yaw, tethered } = rayPose(s, p)
      if (tethered) box(x, p.y + 3, n, 0.07, 3.6, 0.07, 0x29394a)
      box(x, y, n, 3.4, 0.23, 1, 0x2f526e, yaw)
      box(x, y, n, 0.78, 0.54, 1.9, 0x4c7698, yaw)
    }
    drawCourier(box, s)
    flush()
  }
}

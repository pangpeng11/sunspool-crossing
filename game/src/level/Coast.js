import { WATER } from '../core/Constants.js'
import { rayPose } from '../gameplay/Rays.js'
import { follow } from '../systems/Camera.js'
import { ground, spans, home, loft, tethers, ROAD_WIDTH } from './Atlas.js'
import { drawCourier } from './Rig.js'

// Each corner index picks the positive half of X, Y and Z with bits 1, 2 and 4.
const faces = [[2,3,7,6], [0,1,5,4], [4,5,7,6], [0,1,3,2], [0,2,6,4], [1,3,7,5]]
const light = [1, 0.5, 0.8, 0.67, 0.9, 0.72]
const triangles = [0, 1, 2, 0, 2, 3]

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
  const corners = Array.from({ length: 8 }, () => new Float32Array(3))
  const vertices = new Float32Array(64 * 36 * 6)
  let project, offset = 0
  function flush() {
    gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, offset), gl.DYNAMIC_DRAW)
    gl.drawArrays(gl.TRIANGLES, 0, offset / 6)
    offset = 0
  }

  function box(x, y, north, width, height, depth, color, yaw = 0, grade = 0) {
    if (offset === vertices.length) flush()
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    for (let i = 0; i < 8; i++) {
      const dx = (i & 1 ? 0.5 : -0.5) * width
      const dy = (i & 2 ? 0.5 : -0.5) * height
      const dz = (i & 4 ? 0.5 : -0.5) * depth
      project(corners[i], x + dx * cos - dz * sin, y + dy - dz * grade, -north + dx * sin + dz * cos)
    }
    for (let face = 0; face < 6; face++) {
      const shade = light[face] / 255
      for (const i of triangles) {
        vertices.set(corners[faces[face][i]], offset)
        offset += 3
        vertices[offset++] = (color >> 16) * shade
        vertices[offset++] = (color >> 8 & 255) * shade
        vertices[offset++] = (color & 255) * shade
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
    box(0, WATER - 1, 0, 2400, 2, 2400, 0x397fa6)
    for (const p of ground) {
      const height = p.y - WATER + Math.abs(p.grade) * p.length / 2
      box(p.x, p.y - height / 2, p.n, p.width, height, p.length,
        p.kind === 'stairs' ? 0x967967 : 0xc3bfb1, p.yaw, p.grade)
      if (p.kind === 'road') box(p.x, p.y, p.n, ROAD_WIDTH, 0.08, p.length, 0xe5dac2, p.yaw, p.grade)
    }
    for (const span of spans) {
      for (const p of span.pads) {
        box(p.x, p.y, p.n, p.width, 0.14, p.length, 0xffb426, p.yaw)
        box(p.x, p.y, p.n, p.width - 0.8, 0.18, p.length - 0.8, 0x29394a, p.yaw)
      }
    }
    for (const p of s.spans) {
      // Lay the cloth over the road paint, below the pad rim.
      box(p.x, p.y - 0.04, p.n, p.width, 0.2, p.length, 0xffb426, p.yaw)
      for (const sign of [-1, 1]) {
        const d = sign * (p.length / 2 - 6)
        box(p.x + d * p.sin, p.y + 0.06, p.n + d * p.cos, p.width, 0.04, 0.4, 0x29394a, p.yaw)
      }
    }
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

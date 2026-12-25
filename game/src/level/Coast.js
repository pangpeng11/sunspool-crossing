import { HZ, WATER } from '../core/Constants.js'
import { createScenery, createClouds } from './Scenery.js'
import { rayPose } from '../gameplay/Rays.js'
import { tethers } from './Atlas.js'
import { drawFlock } from './Flock.js'
import { follow } from '../systems/Camera.js'
import { ground, spans, home, bell, needle, fans, mill, loft, ROAD_WIDTH, junctions, elevation, roadLines } from './Atlas.js'
import { drawCourier } from './Rig.js'

// Permanent daylight. Positions and directions are [x, y, z] with north at -z.
export const LOW_POLY_DAY_LIGHTING = {
  exposure: 1,
  key: { color: 0xfff1d6, intensity: 2.2, from: [36, 16, 30] }, // SE, ~19 deg up
  hemisphere: { sky: 0x8ecae6, ground: 0x6b5b4b, intensity: 1.1 },
  rim: { color: 0xe0f2fe, intensity: 0.65, from: [-25, 20, -30] },
  // maxFog below 1 keeps the Bell and Needle readable past `far`.
  fog: { color: 0xcfe9f7, near: 45, far: 160, maxFog: 0.55 },
  // Real directional shadow map from key.from; color/alpha only feed the
  // projected-blob fallback if the framebuffer is unavailable.
  shadow: { color: 0x23285a, alpha: 0.2, mapSize: 1024, radius: 85, strength: 0.85 }
}

const rgb = c => [(c >> 16) / 255, (c >> 8 & 255) / 255, (c & 255) / 255]
const linear = c => rgb(c).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const unit = v => v.map(a => a / Math.hypot(...v))

// The renderer equivalent here is a WebGL context and its program.
export function applyLowPolyDayLighting(gl, program) {
  const set = (name, ...v) => gl['uniform' + v.length + 'f'](gl.getUniformLocation(program, name), ...v)
  const { exposure, key, hemisphere, rim, fog } = LOW_POLY_DAY_LIGHTING
  const scaled = (c, k) => linear(c).map(v => v * k / Math.PI)
  set('exposure', exposure)
  set('sunDir', ...unit(key.from))
  set('sun', ...scaled(key.color, key.intensity))
  set('rimDir', ...unit(rim.from))
  set('rim', ...scaled(rim.color, rim.intensity))
  set('skyLight', ...scaled(hemisphere.sky, hemisphere.intensity))
  set('groundLight', ...scaled(hemisphere.ground, hemisphere.intensity))
  set('fogColor', ...rgb(fog.color))
  set('fogRange', fog.near, fog.far, fog.maxFog)
}

const clouds = { drift: 0 }
export function updateLowPolyClouds(delta) {
  clouds.drift += Math.min(0.1, delta) * 2.5
}

// Each corner index picks the positive half of X, Y and Z with bits 1, 2 and 4.
const faces = [[2,3,7,6], [0,1,5,4], [4,5,7,6], [0,1,3,2], [0,2,6,4], [1,3,7,5]]
const light = [1, 0.5, 0.8, 0.67, 0.9, 0.72]
const chalk = 0.55
const bands = [0xffdcaa, 0xc45a42, 0x633a49, 0xedfff0, 0x5ae1cc, 0x159eb5]
const lime = 0xfff8df, ink = 0x20354f, tile = 0xc34836, teal = 0x18737b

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
  function buildProgram(vertexSource, fragmentSource) {
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    // Fixed locations so both programs share one interleaved buffer layout.
    for (const [index, name] of [[0, 'point'], [1, 'color'], [2, 'normal'], [3, 'world']]) {
      gl.bindAttribLocation(program, index, name)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    return program
  }
  // Flat facets: one normal per face, lit per vertex. flatShade skips light
  // and fog for the sky. Sun light is split into its own varying so the
  // fragment shader can remove exactly that term where the shadow map says
  // the sun is blocked; hemisphere and rim stay as ambient fill.
  const program = buildProgram(`
    attribute vec3 point, normal, world;
    attribute vec4 color;
    uniform vec3 sunDir, sun, rimDir, rim, skyLight, groundLight, fogRange;
    uniform mediump float flatShade;
    varying mediump vec4 tint;
    varying mediump vec3 sunTint;
    varying mediump vec3 worldPos;
    varying mediump float fog, ndl;
    void main() {
      // Decals (alpha < 1) get a ~6 cm depth bias toward the eye at any
      // range, the polygon-offset equivalent here. A constant NDC bias
      // would pull distant water bands metres in front of the island.
      gl_Position = vec4(point.xy, point.z - 0.2 - (color.a < 0.999 ? 0.012 / max(point.z, 1.0) : 0.0), point.z);
      vec3 albedo = pow(color.rgb, vec3(2.2));
      ndl = max(dot(normal, sunDir), 0.0);
      vec3 fill = rim * max(dot(normal, rimDir), 0.0)
        + mix(groundLight, skyLight, normal.y * 0.5 + 0.5);
      tint = vec4(flatShade > 0.5 ? color.rgb : albedo * fill, color.a);
      sunTint = flatShade > 0.5 ? vec3(0.0) : albedo * sun * ndl;
      // Normal offset: sample the shadow map slightly off the surface so
      // receivers do not acne against their own cast depth.
      worldPos = world + normal * 0.14;
      fog = flatShade > 0.5 ? 0.0 : min(fogRange.z, smoothstep(fogRange.x, fogRange.y, point.z));
    }`, `
#ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
#else
    precision mediump float;
#endif
    varying vec4 tint;
    varying vec3 sunTint;
    varying vec3 worldPos;
    varying float fog, ndl;
    uniform mediump float exposure, flatShade;
    uniform vec3 fogColor, sunDir, eyePos;
    uniform float time;
    uniform sampler2D shadowMap;
    uniform mat4 shadowMatrix;
    uniform vec3 shadowParams; // texel size, strength, on/off
    vec3 aces(vec3 c) {
      c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c * (exposure / 0.6);
      c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
      c = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c;
      return clamp(c, 0.0, 1.0);
    }
    float unpackDepth(vec4 v) {
      return dot(v, vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0));
    }
    float shadowAt(vec3 coord) {
      if (shadowParams.z < 0.5) return 0.0;
      if (coord.x < 0.0 || coord.x > 1.0 || coord.y < 0.0 || coord.y > 1.0 ||
          coord.z < 0.0 || coord.z > 1.0) return 0.0;
      // Slope-scaled bias: grazing faces need more, facing faces stay tight
      // so small props do not peter-pan away from their contact point.
      float bias = 0.00035 + 0.0016 * (1.0 - ndl);
      float lit = 0.0;
      for (int i = 0; i < 4; i++) {
        vec2 off = vec2(i == 1 || i == 3 ? 0.75 : -0.75,
          i >= 2 ? 0.75 : -0.75) * shadowParams.x;
        float depth = unpackDepth(texture2D(shadowMap, coord.xy + off));
        lit += coord.z - bias <= depth ? 1.0 : 0.0;
      }
      float edge = smoothstep(0.5, 0.42, max(abs(coord.x - 0.5), abs(coord.y - 0.5)));
      return (1.0 - lit / 4.0) * shadowParams.y * edge;
    }
    float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    vec3 waterShade() {
      // Stylized-realistic sea in the fragment shader, replacing the old
      // flat saturated blue bands: depth gradient, animated wave normals,
      // sky reflection by fresnel, sun specular and moving sparkle.
      vec2 p = worldPos.xz;
      float t = time;
      vec2 grad = vec2(
        cos(p.x * 0.35 + t * 1.1) * 0.35 + cos((p.x + p.y) * 0.13 - t * 0.6) * 0.13,
        cos(p.y * 0.31 - t * 0.9) * 0.31 + cos((p.x - p.y) * 0.17 + t * 0.5) * 0.17);
      vec3 n = normalize(vec3(-grad.x * 0.16, 1.0, -grad.y * 0.16));
      vec3 view = normalize(eyePos - worldPos);
      float dist = length(eyePos - worldPos);
      float depthMix = smoothstep(8.0, 150.0, dist);
      vec3 shallow = vec3(0.008, 0.30, 0.36);
      vec3 deep = vec3(0.002, 0.055, 0.20);
      vec3 c = mix(shallow, deep, depthMix);
      // Broad tonal variation so large areas never read as one flat fill.
      c *= 0.92 + 0.16 * sin(p.x * 0.045 + sin(p.y * 0.06) * 2.0 + t * 0.15);
      float fresnel = pow(1.0 - max(dot(view, n), 0.0), 3.0);
      c = mix(c, vec3(0.22, 0.42, 0.62), 0.08 + 0.42 * fresnel); // sky reflection tint
      vec3 halfDir = normalize(view + sunDir);
      float spec = pow(max(dot(n, halfDir), 0.0), 180.0);
      c += vec3(1.0, 0.9, 0.72) * spec * 1.6; // sun glitter path
      vec2 cell = floor(p * 2.4 + vec2(t * 0.7, -t * 0.45));
      float sparkle = step(0.985, hash21(cell)) * (0.5 + 0.5 * sin(t * 5.0 + hash21(cell + 7.0) * 40.0));
      c += vec3(0.9, 0.97, 1.0) * sparkle * 0.35 * (1.0 - depthMix * 0.6);
      float crest = smoothstep(0.75, 0.98, sin(p.x * 0.35 + t * 1.1) * sin(p.y * 0.31 - t * 0.9));
      c = mix(c, vec3(0.75, 0.88, 0.9), crest * 0.12); // faint foam on crests
      return c;
    }
    void main() {
      vec3 c = tint.rgb;
      if (flatShade < 0.5) {
        if (tint.a > 1.5) c = waterShade();
        vec3 coord = (shadowMatrix * vec4(worldPos, 1.0)).xyz;
        if (tint.a < 1.5) c += sunTint * (ndl > 0.01 ? 1.0 - shadowAt(coord) : 1.0);
        c = aces(c);
        c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        c = mix(c, fogColor, fog);
      }
      gl_FragColor = vec4(c, tint.a > 1.5 ? 1.0 : tint.a);
    }`)
  // Depth pass: point already holds light-space NDC xy and 0..1 depth,
  // projected on the CPU from the same sun direction. Depth is packed into
  // RGBA so no WEBGL_depth_texture extension is required.
  const shadowProgram = buildProgram(`
    attribute vec3 point;
    varying mediump float depth;
    void main() {
      depth = point.z;
      gl_Position = vec4(point.xy, point.z * 2.0 - 1.0, 1.0);
    }`, `
    precision mediump float;
    varying float depth;
    void main() {
      vec4 pack = fract(depth * vec4(1.0, 255.0, 65025.0, 16581375.0));
      pack -= pack.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
      gl_FragColor = pack;
    }`)
  gl.useProgram(program)
  gl.enable(gl.DEPTH_TEST)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  applyLowPolyDayLighting(gl, program)
  const flatShade = gl.getUniformLocation(program, 'flatShade')
  const shadowMapLoc = gl.getUniformLocation(program, 'shadowMap')
  const shadowMatrixLoc = gl.getUniformLocation(program, 'shadowMatrix')
  const shadowParamsLoc = gl.getUniformLocation(program, 'shadowParams')
  const timeLoc = gl.getUniformLocation(program, 'time')
  const eyeLoc = gl.getUniformLocation(program, 'eyePos')
  gl.clearColor(0.78, 0.88, 0.92, 1)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  for (const [index, start, count] of [[0, 0, 3], [1, 12, 4], [2, 28, 3], [3, 40, 3]]) {
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, count, gl.FLOAT, false, 52, start)
  }

  // Shadow framebuffer. If it is incomplete on some device, shadows fall
  // back to projected blobs and the main pass samples nothing.
  const shadowCfg = LOW_POLY_DAY_LIGHTING.shadow
  const shadowTexture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, shadowTexture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, shadowCfg.mapSize, shadowCfg.mapSize, 0,
    gl.RGBA, gl.UNSIGNED_BYTE, null)
  const shadowFbo = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadowTexture, 0)
  const shadowDepth = gl.createRenderbuffer()
  gl.bindRenderbuffer(gl.RENDERBUFFER, shadowDepth)
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, shadowCfg.mapSize, shadowCfg.mapSize)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, shadowDepth)
  const shadowReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  shadowCfg.map = shadowReady

  // Light basis from the one sun direction. right/up span the shadow map,
  // depth runs along the sun ray. The frustum follows the player, snapped
  // to whole texels so shadow edges do not swim while moving.
  const sunDir = unit(LOW_POLY_DAY_LIGHTING.key.from)
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const lightRight = unit(cross([0, 1, 0], sunDir))
  const lightUp = cross(sunDir, lightRight)
  const shadowDepthRange = 340
  function shadowSetup(s) {
    const radius = shadowCfg.radius
    const texel = 2 * radius / shadowCfg.mapSize
    let center = [s.x, s.y, -s.n]
    for (const axis of [lightRight, lightUp]) {
      const along = center[0] * axis[0] + center[1] * axis[1] + center[2] * axis[2]
      const snap = along - Math.round(along / texel) * texel
      center = center.map((v, i) => v - axis[i] * snap)
    }
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    const projectLight = (out, x, y, z) => {
      const rel = [x - center[0], y - center[1], z - center[2]]
      out[0] = dot(rel, lightRight) / radius
      out[1] = dot(rel, lightUp) / radius
      out[2] = 0.5 - dot(rel, sunDir) / shadowDepthRange
    }
    // World -> shadow texture coordinates, matching projectLight.
    const row = (axis, scale) => [axis[0] * scale, axis[1] * scale, axis[2] * scale,
      0.5 - dot(center, axis) * scale]
    const rx = row(lightRight, 0.5 / radius), ry = row(lightUp, 0.5 / radius)
    const rz = row(sunDir, -1 / shadowDepthRange)
    const matrix = new Float32Array([
      rx[0], ry[0], rz[0], 0, rx[1], ry[1], rz[1], 0,
      rx[2], ry[2], rz[2], 0, rx[3], ry[3], rz[3], 1])
    return { projectLight, matrix }
  }

  // Batch the island instead of uploading each stair and road section separately.
  const points = count => Array.from({ length: count }, () => new Float32Array(6))
  const corners = points(8)
  const vertices = new Float32Array(576 * 36 * 52)
  let project, offset = 0, casting = false, frameS = null
  function flush() {
    gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, offset), gl.DYNAMIC_DRAW)
    gl.drawArrays(gl.TRIANGLES, 0, offset / 13)
    offset = 0
  }

  function vertex(p, r, g, b, a, nx, ny, nz) {
    vertices[offset++] = p[0]
    vertices[offset++] = p[1]
    vertices[offset++] = p[2]
    vertices[offset++] = r
    vertices[offset++] = g
    vertices[offset++] = b
    vertices[offset++] = a
    vertices[offset++] = nx
    vertices[offset++] = ny
    vertices[offset++] = nz
    vertices[offset++] = p[3]
    vertices[offset++] = p[4]
    vertices[offset++] = p[5]
  }

  // Corners carry camera space in 0..2 and world space in 3..5.
  const volume = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) +
    a[2] * (b[0] * c[1] - b[1] * c[0])
  function quad(a, b, c, d, color, shade = 1, haze = 0, alpha = 1) {
    // Translucent decals, blobs and pools receive shadows but never cast.
    if (casting && alpha !== 1) return // decals and water (alpha 2) never cast
    if (offset === vertices.length) flush()
    const ux = c[3] - a[3], uy = c[4] - a[4], uz = c[5] - a[5]
    const vx = d[3] - b[3], vy = d[4] - b[4], vz = d[5] - b[5]
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    // Faces are wound both ways, so turn each normal toward the eye.
    const facing = volume(a, b, c) || volume(a, c, d)
    const k = (facing < 0 ? -1 : 1) / (Math.hypot(x, y, z) || 1)
    const r = (color >> 16) / 255, g = (color >> 8 & 255) / 255, bl = (color & 255) / 255
    x *= k
    y *= k
    z *= k
    for (let i = 0; i < 6; i++) vertex(i === 0 || i === 3 ? a : i === 1 ? b : i === 5 ? d : c, r, g, bl, alpha, x, y, z)
  }

  function box(x, y, north, width, height, depth, color, yaw = 0, grade = 0) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    for (let i = 0; i < 8; i++) {
      const dx = (i & 1 ? 0.5 : -0.5) * width
      const dy = (i & 2 ? 0.5 : -0.5) * height
      const dz = (i & 4 ? 0.5 : -0.5) * depth
      project(corners[i], x + dx * cos - dz * sin, y + dy - dz * grade, -north + dx * sin + dz * cos)
    }
    solid(color)
  }

  function solid(color) {
    for (let face = 0; face < 6; face++) {
      const [a, b, c, d] = faces[face]
      quad(corners[a], corners[b], corners[c], corners[d], color, light[face])
    }
  }

  // Test the whole skyline before projecting its individual faces.
  function inView(p, radius) {
    // Casters beyond the shadow frustum are clipped by it anyway; do not
    // spend CPU generating landmarks the map cannot contain.
    if (casting) return Math.hypot(p.x - frameS.x, p.n - frameS.n) < 150
    project(corners[0], p.x, p.y, -p.n)
    const [x, , z] = corners[0]
    return Math.abs(x) <= z + radius
  }

  // Turn a profile of heights and radii around a vertical axis.
  function lathe(x, n, profile) {
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, b = (i + 1) * Math.PI / 6
      const shade = 0.76 + 0.24 * Math.cos(a + 1)
      for (let j = 0; j < profile.length; j++) {
        const [y, r, color] = profile[j]
        project(corners[2], x + r * Math.cos(a), y, -n - r * Math.sin(a))
        project(corners[3], x + r * Math.cos(b), y, -n - r * Math.sin(b))
        if (j) quad(corners[0], corners[1], corners[3], corners[2], color, shade)
        corners[0].set(corners[2])
        corners[1].set(corners[3])
      }
    }
  }

  function bellArch() {
    const { x, y, n } = bell
    if (!inView(bell, 170)) return
    // Leave room for the full 9.4 m camera boom beyond the 32 m shelf.
    for (const side of [-1, 1]) {
      const end = n + side * 53
      box(x, y + 22, end, 15, 68, 15, lime)
      scenery.shadow(x, y, end, 11, 24)
      box(x, y - 2, end, 19, 20, 19, 0x9c5146)
      box(x, y + 8, end, 20, 3, 20, lime)
      for (const h of [13, 46, 55]) box(x, y + h, end, 16, 2, 16, teal)
      for (const dz of [-3, 3]) {
        box(x, y + 35, end + dz, 15.2, 10, 2.6, ink)
        box(x + dz, y + 35, end, 2.6, 10, 15.2, ink)
      }
      box(x, y + 57, end, 19, 2, 19, ink)
      lathe(x, end, [[y + 58, 10], [y + 63, 6, teal], [y + 67, 0, 0x389d95]])
      box(x, y + 68, end, 1, 7, 1, ink)
      box(x, y + 70, end + 4, 0.4, 3, 8, tile)
      for (let i = 0; i < 3; i++) {
        box(x, y + 53 - 3 * i, end - side * (9 + i * 3), 7, 5, 11 - 3 * i, lime)
      }
    }
    box(x, y + 54, n, 6, 4, 94, ink)
    box(x, y + 56, n, 7, 1, 94, tile)
    lathe(x, n, [
      [y + 15, 0], [y + 16, 3.6, ink], [y + 20, 3.6, 0xaa5032], [y + 22, 2, ink],
      [y + 23, 18, 0x602c35], [y + 25, 18, 0xff9852], [y + 28, 14, 0xc75a2e],
      [y + 30, 13, 0x873537], [y + 41, 11, 0xf27837], [y + 42, 11, 0xffb879],
      [y + 46, 9, 0xc35930], [y + 49, 4, 0xed813b], [y + 53, 4, ink]
    ])
    for (let i = 0; i < 13; i++) box(x - 3 - i * 1.3, y + 0.04, n, 1.22, 0.06, 5, i % 4 ? 0xab6044 : ink)
  }

  function cottage(x, n, roof, color) {
    scenery.shadow(x, WATER, n, 7, 10)
    box(x, 1, n, 11, 6, 10, 0x874343)
    box(x, 4, n, 12, 0.8, 11, ink)
    box(x, roof / 2 - 1, n, 10, roof + 2, 9, lime)
    box(x, roof, n, 11, 1.6, 10, color)
    box(x + 3, roof + 1, n + 2, 1.7, 5, 2, lime)
    for (const side of [-1, 1]) {
      box(x + side * 2, roof - 3, n, 1.6, 2.4, 9.2, teal)
      box(x, roof - 3, n + side * 2, 10.2, 2.4, 1.6, teal)
      for (const d of [-2, 2]) {
        box(x + d, roof - 3, n + side * 4.85, 0.18, 2.5, 0.2, lime)
        box(x + side * 5.45, roof - 3, n + d, 0.2, 2.5, 0.18, lime)
      }
      box(x, 2.2, n + side * 5.05, 2.2, 3.4, 0.25, ink)
      box(x, 4.2, n + side * 5.4, 3.4, 0.3, 1.2, color)
    }
  }

  function limeKiln() {
    // Seaward of the bend so the chimney stays left of Bell at the first cut.
    const kiln = { x: -327, n: -223, y: WATER }
    if (!inView(kiln, 108)) return
    const { x, n } = kiln
    lathe(x, n, [
      [WATER, 14], [9, 13, 0x984132], [17, 13, lime], [19, 14, tile],
      [28, 8, lime], [30, 8, ink], [41, 6, lime], [45, 6, tile],
      [50, 6, lime], [52, 7, ink], [52, 0, 0x462437]
    ])
    box(x, 12, n, 27, 8, 6, ink)
    box(x, 11, n, 27.2, 4, 4, 0xf0733e)
    for (let i = 0; i < 5; i++) {
      cottage(x - 15 - 4 * i, n - 23 + i * 12, 12 + (i * 5) % 8, i % 2 ? teal : tile)
    }
  }

  function basaltNeedle() {
    if (!inView(needle, 180)) return
    const { x, n, y } = needle
    // Each course runs between two cross sections [height, west, east, half depth].
    function rock(side, base, tip, color) {
      for (let i = 0; i < 8; i++) {
        const [h, l, r, d] = i & 2 ? tip : base
        project(corners[i], x + side * (i & 1 ? r : l), y + h, -n - 8 + (i & 4 ? d : -d))
      }
      solid(color)
    }
    for (const side of [-1, 1]) {
      const knee = [14, 43, 63, 10], shoulder = [24, 16, 55, 7]
      rock(side, [-18, 44, 68, 11], knee, 0x39405e)
      rock(side, knee, shoulder, 0x4d5b76)
      rock(side, shoulder, [59, 8, 27, 5], 0x293a55)
      rock(side, [14, 47, 60, 11], [62 + side * 6, 20, 26, 6], 0x475774)
      rock(side, [16, 46, 56, 12], [48, 31, 36, 8], 0x63778b)
      for (let i = 0; i < 4; i++) {
        const u = 46 + i * 9
        rock(side, [-18, u, u + 8, 15], [34 - i * 7 + side * 4, u - 10, u - 4, 9],
          i % 2 ? ink : 0x4a536b)
      }
      for (let i = 0; i < 9; i++) box(x + side * 2, y + 0.04, n + 2 * i, 0.75, 0.06, 1.6, ink)
    }
    rock(1, [58, -27, 27, 5.2], [82, -2, 13, 4], ink)
    rock(1, [61, -16, 24, 6], [87, 12, 13, 2], 0x435673)
    rock(1, [59, -25, -16, 6], [76, -12, -10, 4], 0x63778b)
  }

  function saltFans(s) {
    if (!inView(fans, 206)) return
    const { x, n, y } = fans
    for (const side of [-1, 1]) {
      const hub = x + side * 49, axis = n - (side < 0 ? 26 : 0)
      const height = 34 + side * 3
      // Stepped brine pans sit below the road on the seaward side.
      for (let i = 0; i < 3; i++) {
        const level = y - i * 1.5 - 1
        for (let j = 0; j < 3; j++) {
          const px = hub + side * (i * 33 + 4), pn = axis + j * 21 - 33
          box(px, (level + WATER) / 2, pn, 33, level - WATER, 21, lime)
          box(px, level, pn, 31, 0.2, 19, [0xdd7381, 0xffab9a, 0xe5556f][(i + j) % 3])
        }
      }
      for (const dz of [-24, -12, 12, 24]) {
        if (side < 0 && dz > 0) continue
        box(x + 21 * side, y, n + dz, 21, 0.04, 11, lime)
        box(x + 21 * side, y + 0.05, n + dz, 20, 0.14, 10, Math.abs(dz) > 20 ? 0xf68b86 : 0xeb6376)
      }
      lathe(hub, axis, [
        [y - 2, 7], [y + 4, 7, tile], [y + 6, 7, ink], [y + height, 2, teal],
        [y + height + 2, 0, ink]
      ])
      box(hub, y + height, axis, 4, 4, 17, ink, -0.27)
      box(hub + 2.2, y + height, axis - 8, 5, 5, 5, tile, -0.27)
      for (let i = 0; i < 3; i++) {
        const a = i * Math.PI * 2 / 3 + side * 0.45 + s.ticks / HZ * (0.65 + side * 0.08)
        const sin = Math.sin(a), cos = Math.cos(a)
        // Pitch the disc back. The shadow map throws the vanes onto the
        // pans below along the real sun direction; no painted copy.
        function blade(from, to, left, right, color) {
          for (let k = 0; k < 4; k++) {
            const r = k < 2 ? from : to
            const w = (k === 1 || k === 2 ? right : left) * (r + 2)
            const u = sin * r + cos * w, v = cos * r - sin * w
            project(corners[k], hub + 2 + 0.96 * u, y + height + v, -axis + 7 - u * 0.27 - v * 0.12)
          }
          quad(corners[0], corners[1], corners[2], corners[3], color)
        }
        blade(1, 22, -0.16, -0.09, ink)
        blade(1, 17, -0.09, 0.26, 0xfffdf4)
        blade(17, 19, -0.09, 0.26, tile)
        blade(19, 22, -0.09, 0.26, 0xfffdf4)
        blade(1, 22, 0.26, 0.3, teal)
      }
    }
    for (const dz of [-16, 16]) box(x + 44, y + 5, n + dz, 0.6, 14, 0.6, ink)
    box(x + 44, y + 12, n, 0.7, 0.7, 34, ink)
    for (let i = -3; i <= 3; i++) {
      box(x + 44, y + 8, n + 4 * i, 0.2, 8, 3.5, i % 2 ? teal : lime)
    }
  }

  function harborRails() {
    if (!inView(home, 165)) return
    const { x, n, y } = home
    for (const side of [-1, 1]) {
      // The painted tracks leave the quay as two flared, upturned launch rails.
      box(x + 8 * side, y + 0.03, n - 6, 3.8, 0.05, 12, tile)
      for (let i = 0; i < 10; i++) {
        for (let k = 0; k < 8; k++) {
          const t = (i + (k & 4 ? 1 : 0)) / 10
          const u = 8 + 17 * t * t
          const h = 39 * t * t * t
          project(corners[k], x + side * u + (k & 1 ? 1.9 : -1.9),
            y + h - (k & 2 ? 0 : 3 + t * 4), -n + 12 + t * (66 - 21 * t))
        }
        solid(i === 8 ? lime : 0xff3826)
        if (i === 5 || i === 7) {
          const t = i / 10, height = 39 * t * t * t - 2.5
          box(x + side * (8 + 17 * t * t), (height + WATER) / 2 - 1,
            n - 12 - t * (66 - 21 * t), 2, height - WATER, 3, ink)
        }
      }
      // Hang folded bolts of cloth on the lines between the waterfront houses.
      for (let i = 0; i < 5; i++) {
        const u = side * (36 + i * 11)
        cottage(x + u, n - 29 - i % 2 * 4, 10 + (i * 3) % 5, i % 2 ? tile : teal)
        if (i % 2 === 0) box(x + u, y + 12, n - 25, 0.65, 25, 0.65, ink)
      }
      for (let i = 0; i < 12; i++) {
        const u = x + side * (38 + i * 3.65)
        const a = 2 * Math.sin(i % 6 * Math.PI / 6), b = 2 * Math.sin((i % 6 + 1) * Math.PI / 6)
        const h = y + 23 - (a + b) / 2, length = 5 + i % 3
        box(u, h, n - 25, 0.3, 0.3, 3.8, ink, Math.PI / 2, side * (a - b) / 3.65)
        box(u, h - length / 2, n - 25, 3.1, length, 0.2, [lime, tile, teal, 0x4089bc][i % 4])
        box(u, h - length + 0.6, n - 25, 3.1, 0.4, 0.3, ink)
      }
    }
  }

  const aqueduct = ground.filter(p => p.kind === 'road' && p.n === mill.n && p.grade)
  function dyeWorks() {
    const blue = 0x1856a2
    for (const p of aqueduct) {
      if (!inView(p, p.length)) continue
      for (const side of [-1, 1]) {
        const edge = p.n + side * p.width / 2
        box(p.x, p.y - 3, edge, 0.4, 6, p.length, blue, p.yaw, p.grade)
        box(p.x, p.y - 1, edge, 0.7, 0.5, p.length, lime, p.yaw, p.grade)
        box(p.x, p.y - 4, edge, 0.6, 1, p.length, 0x3dbbce, p.yaw, p.grade)
        box(p.x, p.y + 0.07, edge - side, 0.9, 0.06, p.length, blue, p.yaw, p.grade)
        for (let i = 0; i < 12; i++) {
          const t = (i - 5.5) * p.length / 12, h = p.y + t * p.grade
          box(p.x + t, h - 6, edge, 3.5, 11, 2, lime)
          box(p.x + t, h - 2, edge, 7, 2, 1.5, lime)
        }
      }
    }
    if (!inView(mill, 160)) return
    const { x, y, n } = loft
    // The sawtooth roofs flank the stair. Keep the spare against open sky.
    for (const side of [-1, 1]) {
      const end = x + side * 38
      box(end, y + 9, n + 24, 45, 38, 18, lime)
      box(end, y - 2, n + 24, 46, 15, 19, blue)
      for (let i = 0; i < 3; i++) {
        const px = end + 15 * (i - 1)
        box(px, y + 27, n + 24, 20, 8, 15, teal, Math.PI / 2, 0.42)
        box(px, y + 32, n + 24, 21, 2, 15, ink, Math.PI / 2, 0.42)
        box(px, y + 18, n + 24, 9, 8, 18.2, ink)
        box(px, y + 11, n + 13, 6, 15, 0.3, i % 2 ? blue : 0x3dbbce)
        box(px, y + 18, n + 14, 7, 0.6, 3, ink)
      }
      for (const h of [8, 12, 16, 20, 24, 28]) {
        box(x + side * 3, y + 0.07, mill.n + h, 1.2, 0.08, 3.2, blue)
      }
    }
    const chimney = x + 55
    box(chimney, y + 41, n + 26, 7, 30, 8, ink)
    for (const h of [46, 51, 56]) box(chimney, y + h, n + 26, 8, 2, 9, 0x3dbbce)
  }

  const edges = shoreline()
  let left = points(bands.length + 1), right = points(bands.length + 1)
  let clock = 0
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
          // Water bands only. Rock bands here overlapped the solid block
          // and the island skirt on near-coplanar faces, which aliased
          // into fine vertical moire striping on cliff faces.
          for (let j = 3; j < bands.length; j++) {
            quad(left[j], left[j + 1], right[j + 1], right[j], bands[j], 1, 0, 2)
          }
          // Surf breathing over the foot of the rock.
          quad(left[3], left[4], right[4], right[3], 0xffffff, 1, 0, 0.3 + 0.25 * Math.sin(clock / 25 + i))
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
      if (elevation(x, n) !== null) continue // never paint sea over the island
      project(corners[0], x, WATER, -n)
      const z = corners[0][2]
      if (z < -8 || z > 160 || Math.abs(corners[0][0]) > z + 14) continue
      const size = 1 - Math.max(0, z - 80) / 80
      for (let k = 0; k < 6; k++) {
        const px = x + (k % 3 - 1) * 4, pn = n + wave * k
        const r = (k === 1 ? 4 : 2) * size
        project(corners[0], px - r, WATER + 0.11, -pn)
        project(corners[1], px, WATER + 0.11, -pn + r * 0.2)
        project(corners[2], px + r, WATER + 0.11, -pn)
        project(corners[3], px, WATER + 0.11, -pn - r * 0.2)
        quad(corners[0], corners[1], corners[2], corners[3], k === 1 ? 0xf4fffc : 0xcfeef2, 1, 0, 0.5)
      }
    }
  }

  function wovenRoad(p) {
    const half = (p.length - p.pads[0].length) / 2
    box(p.x, p.y - 0.07, p.n, p.width, 0.2, p.length, 0xffb426, p.yaw)
    for (const sign of [-1, 1]) {
      const edge = sign * (p.width / 2 - 0.28)
      box(p.x + edge * p.cos, p.y - 0.03, p.n - edge * p.sin, 0.56, 0.14, 2 * half, 0xc75729, p.yaw)
    }
    function thread(start, end, from, to, radius, color) {
      for (let i = 0; i < 4; i++) {
        const across = (i < 2 ? from : to) + (i === 1 || i === 2 ? radius : -radius)
        const along = i < 2 ? start : end
        project(corners[i], p.x + across * p.cos + along * p.sin, p.y + 0.055,
          -p.n + across * p.sin - along * p.cos)
      }
      quad(corners[0], corners[1], corners[2], corners[3], color)
    }
    // Rope fence with red tassels along both edges, as in the concept art.
    for (const side of [-1, 1]) {
      const edge = side * (p.width / 2 - 0.28)
      for (let i = 0; i <= 8; i++) {
        const along = -half + i * half / 4
        const px = p.x + edge * p.cos + along * p.sin, pn = p.n - edge * p.sin + along * p.cos
        box(px, p.y + 0.55, pn, 0.14, 1.1, 0.14, 0x29394a)
        if (i < 8) {
          const mid = along + half / 8
          box(p.x + edge * p.cos + mid * p.sin, p.y + 0.95, p.n - edge * p.sin + mid * p.cos,
            0.07, 0.07, half / 4, 0x29394a, p.yaw)
          box(p.x + edge * p.cos + mid * p.sin, p.y + 0.72, p.n - edge * p.sin + mid * p.cos,
            0.16, 0.4, 0.16, 0xe34131)
        }
      }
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

  function drawJunctions() {
    // Connected junctions: one apron per meeting point, drawn over the
    // strip ends at a single height, so crossings read as one continuous
    // road surface instead of overlapping patches fighting for depth.
    // Bend apexes are not junctions: the centerline arcs past them, so an
    // apron and ring there sat beside the road as stray discs and chords.
    const onLine = j => roadLines.some(line => line.some(p => Math.hypot(p.x - j.x, p.n - j.n) < 1))
    for (const j of junctions.filter(onLine)) {
      for (const [radius, lift, color] of [[ROAD_WIDTH / 2 + 1.6, 0.01, 0x984d3d],
        [ROAD_WIDTH / 2 + 0.7, 0.02, 0xffefd2], [ROAD_WIDTH / 2 - 1.6, 0.03, 0xf7e3bc]]) {
        for (let i = 0; i < 36; i++) {
          const a = i * Math.PI / 18, b = (i + 1) * Math.PI / 18
          project(corners[0], j.x, j.y + lift, -j.n)
          project(corners[1], j.x + radius * Math.cos(a), j.y + lift, -j.n + radius * Math.sin(a))
          project(corners[2], j.x + radius * Math.cos(b), j.y + lift, -j.n + radius * Math.sin(b))
          quad(corners[0], corners[1], corners[2], corners[2], color)
        }
      }
      // Painted ring stitching the apron to the strips it joins.
      for (let i = 0; i < 36; i++) {
        const a = i * Math.PI / 18, b = (i + 1) * Math.PI / 18, r = ROAD_WIDTH / 2 - 0.6
        project(corners[0], j.x + r * Math.cos(a), j.y + 0.04, -j.n + r * Math.sin(a))
        project(corners[1], j.x + (r + 0.28) * Math.cos(a), j.y + 0.04, -j.n + (r + 0.28) * Math.sin(a))
        project(corners[2], j.x + (r + 0.28) * Math.cos(b), j.y + 0.04, -j.n + (r + 0.28) * Math.sin(b))
        project(corners[3], j.x + r * Math.cos(b), j.y + 0.04, -j.n + r * Math.sin(b))
        quad(corners[0], corners[1], corners[2], corners[3], 0x18737b)
      }
    }
  }

  // Natural island skirt: the walkable atlas stays rectangular strips, but
  // what the eye sees is an irregular coast. Each strip edge grows terraced
  // bands outward with noise-varied reach (headlands and coves), a beach
  // shelf at the waterline and rock outcrops, all below cap height so no
  // route, pad or surface check changes. Segments whose reach would enter
  // another strip are skipped, so land bridges stay clean.
  const hash2 = (x, n) => { const v = Math.sin(x * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v) }
  function insideStrip(q, x, n, grow = 0) {
    const dx = x - q.x, dn = n - q.n
    return Math.abs(dx * q.cos - dn * q.sin) <= q.width / 2 + grow &&
      Math.abs(dx * q.sin + dn * q.cos) <= q.length / 2 + grow
  }
  // Varied edge profiles, not one slope everywhere. Each profile is six
  // [reach fraction, height fraction cap->water, color] rows; a smooth
  // zone field along the coast picks and blends neighbouring profiles so
  // transitions ease instead of stepping. Zone overrides keep it logical:
  // quay wall at the harbor, basalt cliff at Needle, chalk cliff at Bell,
  // stepped pans at Fans.
  const edgeProfiles = [
    // chalk cliff: near vertical strata, narrow foot
    [[0.03, 0.24, 0xfff3d8], [0.06, 0.48, 0xe8d9b8], [0.09, 0.72, 0xc9805a],
     [0.14, 0.9, 0xa85a44], [0.34, 1.0, 0x8a5a4a], [0.6, 1.06, 0xf2e3c2]],
    // stepped terraces: flat treads, short risers
    [[0.2, 0.2, 0xe8d9b8], [0.23, 0.38, 0xc9805a], [0.46, 0.41, 0xdfc9a0],
     [0.49, 0.62, 0xa85a44], [0.74, 0.65, 0xc9a06a], [1.0, 0.98, 0xf2e3c2]],
    // boulder shore: broken grey-brown slope, rocks in the surf
    [[0.24, 0.28, 0x9a8a7a], [0.44, 0.52, 0x7a6a62], [0.64, 0.68, 0x8a7a6e],
     [0.86, 0.86, 0x6b5a52], [1.08, 1.0, 0x7d6a5c], [1.34, 1.05, 0xa08a72]],
    // sandy beach shelf: long gentle run into the water
    [[0.3, 0.16, 0xf7e7c2], [0.62, 0.36, 0xf2dcb2], [0.98, 0.56, 0xeed3a2],
     [1.34, 0.76, 0xe8c892], [1.7, 0.93, 0xdfbc82], [2.05, 1.01, 0xf2e3c2]],
    // grassy bank: green top easing to earth at the waterline
    [[0.26, 0.22, 0x7fae5e], [0.52, 0.42, 0x6d9d54], [0.8, 0.62, 0x8a9a58],
     [1.06, 0.8, 0xa88a5c], [1.3, 0.94, 0xc2a06e], [1.56, 1.02, 0xe6d2a8]],
    // harbor quay: vertical stone wall, coping, pilings in the water
    [[0.04, 0.28, 0xb8b0a0], [0.06, 0.52, 0x9a9484], [0.08, 0.76, 0x8a8474],
     [0.11, 0.95, 0x6e6a5e], [0.38, 1.0, 0x5e5a4e], [0.64, 1.05, 0x8a8474]]
  ]
  function edgeProfileAt(x, n) {
    // Slow field walks the coast through cliff, terrace, boulder, beach
    // and bank in long stretches. Zone overrides ease in over ~45 m so
    // strata bands morph into the next profile instead of stepping at a
    // hard radius boundary.
    const field = 2.5 + 2.5 * Math.sin(x * 0.0062 + n * 0.0048 + Math.sin(x * 0.0021 - n * 0.0027) * 2.4)
    let pick = Math.min(4.999, Math.max(0, field))
    const easeTo = (target, cx, cn, radius) => {
      const t = Math.min(1, Math.max(0, (radius + 22 - Math.hypot(x - cx, n - cn)) / 45))
      pick += (target - pick) * t * t * (3 - 2 * t)
    }
    easeTo(5, home.x, home.n, 120)   // quay wall at the harbor
    easeTo(0, needle.x, needle.n, 110) // cliff at Needle
    easeTo(0, bell.x, bell.n, 110)     // cliff at Bell
    easeTo(1, fans.x, fans.n, 110)     // stepped pans at Fans
    return pick
  }
  const mixRGB = (a, b, t) => [0, 1, 2].map(k =>
    ((a >> (16 - 8 * k)) & 255) / 255 * (1 - t) + ((b >> (16 - 8 * k)) & 255) / 255 * t)
  const packRGB = c => c.reduce((v, ch) => v * 256 + Math.round(Math.min(1, Math.max(0, ch)) * 255), 0)
  function islandSkirt(s) {
    for (const p of ground) {
      if (p.kind === 'stairs') continue
      if (Math.hypot(p.x - s.x, p.n - s.n) > p.length / 2 + (casting ? 120 : 230)) continue
      // One continuous coastline loop around the whole strip, not four
      // independent edges. Samples share vertices with their neighbours,
      // corners fan the outward normal around in steps (mitered, rounded
      // joins instead of sharp wedge spikes or gaps), and reach, profile
      // rows and strata colours are smoothed along arc length so bands
      // run unbroken across segment and profile boundaries.
      const hw = p.width / 2, hl = p.length / 2
      const rect = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]]
      const norms = [[0, -1], [1, 0], [0, 1], [-1, 0]]
      const samples = []
      for (let e = 0; e < 4; e++) {
        const a = rect[e], b = rect[(e + 1) % 4]
        const na = norms[e], nb = norms[(e + 1) % 4]
        const len = Math.hypot(b[0] - a[0], b[1] - a[1])
        const count = Math.max(2, Math.round(len / 4.5))
        for (let i = 0; i < count; i++) {
          const t = i / count
          samples.push({ a: a[0] + (b[0] - a[0]) * t, b: a[1] + (b[1] - a[1]) * t, na, corner: false })
        }
        // Corner fan: same base point, normal slerped to the next edge.
        for (let k = 0; k < 4; k++) {
          const t = k / 4
          const nx = na[0] + (nb[0] - na[0]) * t, ny = na[1] + (nb[1] - na[1]) * t
          const m = Math.hypot(nx, ny) || 1
          samples.push({ a: b[0], b: b[1], na: [nx / m, ny / m], corner: k > 0 })
        }
      }
      for (const sm of samples) {
        sm.ex = p.x + sm.a * p.cos + sm.b * p.sin
        sm.en = p.n + sm.b * p.cos - sm.a * p.sin
        sm.ey = p.y + p.grade * sm.b
        sm.ox = sm.na[0] * p.cos + sm.na[1] * p.sin
        sm.on = sm.na[1] * p.cos - sm.na[0] * p.sin
        // Low-frequency erosion only: neighbouring samples agree, so the
        // coast undulates in long swells instead of sawtooth shards.
        sm.wobble = 0.5 + 0.5 * Math.sin(sm.ex * 0.021 + sm.en * 0.017 +
          Math.sin(sm.ex * 0.006 - sm.en * 0.007) * 2.2)
        sm.reach = 5 + 3.6 * sm.wobble + 0.7 * Math.sin(sm.ex * 0.045 - sm.en * 0.038)
        const pick = edgeProfileAt(sm.ex, sm.en)
        const lo = Math.min(5, Math.floor(pick)), hi = Math.min(5, lo + 1)
        const mixT = pick - lo, ease = mixT * mixT * (3 - 2 * mixT)
        const profA = edgeProfiles[lo], profB = edgeProfiles[hi]
        sm.kind = Math.round(pick)
        // Rim row tucked 0.35 m inside the cap edge, 2 cm below it, so
        // the skirt laps over the solid block corner with no seam.
        sm.rows = [[sm.ex - sm.ox * 0.35, sm.ey - 0.02, sm.en - sm.on * 0.35]]
        sm.colors = []
        for (let j = 0; j < 6; j++) {
          const rf = profA[j][0] + (profB[j][0] - profA[j][0]) * ease
          const hf = profA[j][1] + (profB[j][1] - profA[j][1]) * ease
          sm.rows.push([sm.ex + sm.ox * sm.reach * rf,
            sm.ey + (WATER - sm.ey) * hf, sm.en + sm.on * sm.reach * rf])
          sm.colors.push(mixRGB(profA[j][2], profB[j][2], ease))
        }
      }
      // Smooth rows and colours along the loop (circular kernel, two
      // passes). Strata heights/reach and tints then flow across corners
      // and profile changes; no disconnected blocks, no hard seams.
      const total = samples.length
      for (let pass = 0; pass < 2; pass++) {
        const srcRows = samples.map(sm => sm.rows.map(r => r.slice()))
        const srcCols = samples.map(sm => sm.colors.map(c => c.slice()))
        for (let i = 0; i < total; i++) {
          for (let j = 0; j < 7; j++) for (let k = 0; k < 3; k++) {
            samples[i].rows[j][k] = (srcRows[(i + total - 1) % total][j][k] +
              2 * srcRows[i][j][k] + srcRows[(i + 1) % total][j][k]) / 4
          }
          for (let j = 0; j < 6; j++) for (let k = 0; k < 3; k++) {
            samples[i].colors[j][k] = (srcCols[(i + total - 1) % total][j][k] +
              2 * srcCols[i][j][k] + srcCols[(i + 1) % total][j][k]) / 4
          }
        }
      }
      for (let i = 0; i < total; i++) {
        const sm = samples[i], next = samples[(i + 1) % total]
        // Never skip a segment: where the skirt passes under a joining
        // strip the solid block hides it, and the visible part fills the
        // join instead of leaving a hole at the seam.
        for (let j = 0; j < 6; j++) {
          const a = sm.rows[j], b = sm.rows[j + 1], c = next.rows[j + 1], d = next.rows[j]
          project(corners[0], a[0], a[1], -a[2])
          project(corners[1], b[0], b[1], -b[2])
          project(corners[2], c[0], c[1], -c[2])
          project(corners[3], d[0], d[1], -d[2])
          quad(corners[0], corners[1], corners[2], corners[3], packRGB(sm.colors[j]))
        }
        const { ex, en, ey, ox, on, reach, kind, wobble } = sm
        const near = Math.hypot(ex - s.x, en - s.n) < 190
        if (!near || sm.corner) continue
        const seed = hash2(Math.round(ex / 6), Math.round(en / 6))
        if (kind === 5 && i % 2 === 0) {
          // Quay: coping stones on the lip, wooden pilings in the water.
          box(ex + ox * 0.5, ey - 0.18, en + on * 0.5, 2.6, 0.36, 1.1, 0xd8d0bc, Math.atan2(ox, on))
          const px = ex + ox * (reach * 0.42), pn = en + on * (reach * 0.42)
          box(px, (ey + WATER) / 2 - 0.6, pn, 0.42, ey - WATER + 1.6, 0.42, 0x5e4632)
          box(px, WATER + 0.55, pn, 0.55, 0.3, 0.55, 0x7a5c3e)
        } else if (kind === 2 && i % 2 === 0) {
          // Boulder shore: clustered rocks, some with tide pools between.
          const rx = ex + ox * reach * (0.7 + 0.4 * seed), rn = en + on * reach * (0.7 + 0.4 * seed)
          const size = 1.4 + 2.4 * seed
          box(rx, WATER + size * 0.2, rn, size * 1.5, size, size * 1.15, 0x6b5a52, seed * 6)
          box(rx + size * 0.75, WATER + size * 0.1, rn + size * 0.4, size * 0.85, size * 0.6, size * 0.7, 0x8a7a6e, seed * 9)
          if (seed > 0.62) box(rx - size * 0.9, WATER + 0.09, rn - size * 0.5, size * 1.3, 0.1, size, 0x3dbbce, seed * 4)
        } else if (kind === 0 && seed > 0.9 && i % 4 === 0) {
          // Cave notch in the cliff: dark recess under a rock lintel.
          const cx = ex + ox * reach * 0.1, cn = en + on * reach * 0.1
          const yaw = Math.atan2(ox, on)
          box(cx, WATER + 1.7, cn, 3.4, 3.6, 1.2, 0x2e2430, yaw)
          box(cx + ox * 0.7, WATER + 3.9, cn + on * 0.7, 4.4, 1.1, 2.2, 0xc9805a, yaw)
          box(cx + ox * 1.6, WATER + 0.3, cn + on * 1.6, 2.6, 0.9, 1.8, 0x8a5a4a, yaw + 0.4)
        } else if (kind === 4 && i % 2 === 0) {
          // Grassy bank: tufts and a worn dirt patch above the waterline.
          const gx = ex + ox * reach * 0.45, gn = en + on * reach * 0.45
          const gy = ey + (WATER - ey) * 0.5
          box(gx, gy + 0.35, gn, 0.9, 0.8, 0.9, 0x5a9d68, seed * 6)
          box(gx + 0.8, gy + 0.22, gn + 0.5, 0.6, 0.55, 0.6, 0x7fae5e, seed * 9)
        } else if (kind === 3 && seed > 0.78 && i % 3 === 0) {
          // Beach: a tide pool and scattered shells stones on the shelf.
          const tx = ex + ox * reach * 1.15, tn = en + on * reach * 1.15
          box(tx, WATER + 0.08, tn, 3.2, 0.1, 2.2, 0x5ae1cc, seed * 5)
          box(tx + 2.2, WATER + 0.18, tn + 1.1, 0.7, 0.4, 0.6, 0xfff3d8, seed * 8)
        } else if (wobble > 0.88 && i % 3 === 0) {
          // Rock outcrop on some headlands, half in the surf.
          const rx = ex + ox * reach * 0.95, rn = en + on * reach * 0.95
          const size = 1.6 + 2.6 * hash2(rx, rn)
          box(rx, WATER + size * 0.22, rn, size * 1.5, size, size * 1.15, 0x6b4a52, wobble * 6)
          box(rx + size * 0.7, WATER + size * 0.12, rn + size * 0.4, size * 0.85, size * 0.62, size * 0.7, 0x8a5a4a, wobble * 9)
          box(rx, WATER + size * 0.62, rn, size * 0.8, size * 0.34, size * 0.6, 0x5a9d68, wobble * 4)
        }
      }
    }
  }

  const scenery = createScenery((o, x, y, z) => project(o, x, y, z), corners, box, quad, LOW_POLY_DAY_LIGHTING)

  const sky = createClouds((o, x, y, z) => project(o, x, y, z), corners, quad, clouds)
  let last = performance.now()

  // One scene generation, two projections: from the sun into the shadow
  // map (casting: opaque casters only, no sky/water/decals), then from the
  // camera. Every asset that is drawn also casts, and every surface the
  // fragment shader lights also receives, so houses, props, trees, the
  // courier, trike, rays, bridges and terrain all throw dynamic shadows
  // along the in-game sun direction and moving things update every frame.
  function drawWorld(s) {
    frameS = s
  if (!casting) {
    // One water-shaded sea plane (alpha 2 selects waterShade in shader).
    project(corners[0], s.x - 1200, WATER, -s.n - 1200)
    project(corners[1], s.x + 1200, WATER, -s.n - 1200)
    project(corners[2], s.x + 1200, WATER, -s.n + 1200)
    project(corners[3], s.x - 1200, WATER, -s.n + 1200)
    quad(corners[0], corners[1], corners[2], corners[3], 0x18508e, 1, 0, 2)
    scenery.water(s)
  }
  for (const p of ground) {
    // Solid island: every walkable strip is a full block from its cap at
    // gameplay elevation down below the waterline, never a thin slab
    // floating over a hollow. Sides stay visible as cliff where the
    // organic skirt does not cover them.
    const height = p.y - (WATER - 3)
    box(p.x, p.y - height / 2, p.n, p.width, height, p.length,
      p.kind === 'stairs' ? 0xad654b : 0xd99158, p.yaw, p.grade)
    // Road paint sits within 2 cm of gameplay elevation so feet and
    // tires, which rest 4 cm above it, never sink under the texture.
    if (p.kind === 'road') box(p.x, p.y - 0.01, p.n, ROAD_WIDTH, 0.04, p.length, 0x984d3d, p.yaw, p.grade)
  }
  for (const p of ground) {
    if (p.kind === 'road') box(p.x, p.y, p.n, ROAD_WIDTH - 0.9, 0.04, p.length, 0xffefd2, p.yaw, p.grade)
  }
  if (!casting) drawShore()
  islandSkirt(s)
  if (!casting) { whitecaps(s); scenery.land(s); drawJunctions() }
  for (const span of spans) {
    for (const p of span.pads) {
      box(p.x, p.y - 0.05, p.n, p.width, 0.12, p.length, 0xffb426, p.yaw)
      box(p.x, p.y - 0.05, p.n, p.width - 0.8, 0.14, p.length - 0.8, 0x29394a, p.yaw)
      box(p.x, p.y - 0.04, p.n, p.width - 1.4, 0.14, p.length - 1.4, 0x65999b, p.yaw)
      for (const side of [-1, 1]) for (let i = -2; i <= 2; i++) {
        const x = side * 3
        box(p.x + x * p.cos + i * p.sin, p.y + 0.045, p.n - x * p.sin + i * p.cos,
          0.26, 0.03, 0.55, 0xffefd2, p.yaw)
      }
    }
  }
  for (const p of s.spans) wovenRoad(p)
  bellArch()
  limeKiln()
  basaltNeedle()
  saltFans(s)
  harborRails()
  dyeWorks()
  // Leave clearance for the follow camera when the courier passes under the spare.
  const rail = loft.y + 7
  for (const side of [-1, 1]) {
    box(loft.x + side * 3.2, (rail + WATER) / 2, loft.n, 0.2, rail - WATER, 0.2, 0x29394a)
  }
  box(loft.x, rail + 0.15, loft.n, 7, 0.3, 0.3, 0x29394a)
  if (!s.loftTaken) {
    box(loft.x, rail - 1.25, loft.n, 2.4, 2.5, 0.18, 0xffb426)
    box(loft.x, rail - 2, loft.n, 2.4, 0.14, 0.2, 0x29394a)
    // Spread the corners over the rail so the spare reads from either approach.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const edge = i & 1
        project(corners[i], loft.x + side * (edge ? 2.6 : 1.2),
          rail - (i & 2 ? 0 : edge ? 0.5 : 2.5), -loft.n + (i & 4 ? 0.09 : -0.09))
      }
      solid(0xffca33)
    }
  }
  box(home.x, 2, home.n, 0.13, 4, 0.13, 0x29394a)
  box(home.x - 0.87, s.result ? 3.45 : 1.8, home.n, 1.7, 0.96, 0.07, 0xe34131)
  scenery.village(s)
  scenery.dressing(s)
  scenery.life(s)
  // Splash: expanding foam rings and ballistic droplets where the fall
  // hit the water, sized by impact speed.
  if (s.splash && !casting) {
    const t = s.splash / 60, power = Math.min(1.6, (s.splashSpeed || 6) / 8)
    for (const [r, alpha] of [[1 + t * 7 * power, 0.55 * Math.exp(-t * 2.2)],
      [0.6 + t * 4 * power, 0.7 * Math.exp(-t * 2.8)]]) {
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6, b = (i + 1) * Math.PI / 6
        project(corners[0], s.x + r * Math.cos(a), WATER + 0.07, -s.n + r * Math.sin(a))
        project(corners[1], s.x + (r + 0.4) * Math.cos(a), WATER + 0.07, -s.n + (r + 0.4) * Math.sin(a))
        project(corners[2], s.x + (r + 0.4) * Math.cos(b), WATER + 0.07, -s.n + (r + 0.4) * Math.sin(b))
        project(corners[3], s.x + r * Math.cos(b), WATER + 0.07, -s.n + r * Math.sin(b))
        quad(corners[0], corners[1], corners[2], corners[3], 0xf5ffef, 1, 0, Math.max(0, alpha))
      }
    }
    for (let i = 0; i < 26; i++) {
      const angle = i * 2.4, speed = (1.5 + (i % 5)) * power
      const up = (5 + (i % 7)) * power
      const h = up * t - 4.9 * t * t
      if (h < 0) continue
      box(s.x + Math.cos(angle) * speed * t, WATER + h, s.n + Math.sin(angle) * speed * t,
        0.16, 0.3, 0.16, i % 3 ? 0xeafcff : 0x9fe3ea)
    }
  }
  const rig = s.parked ?? s
  scenery.shadow(rig.x, s.fall ? WATER : rig.y, rig.n, 1.7)
  if (s.parked) scenery.shadow(s.x, s.y, s.n, 0.7)
  for (const post of tethers) {
    const ray = rayPose(s, post)
    // Only over its own perch or the quay, where there is ground to catch it.
    if (ray.tethered) scenery.shadow(ray.x, post.y, ray.n, 1.8)
    else if (s.result) scenery.shadow(ray.x, home.y, ray.n, 1.8)
  }
  if (s.drifting && !casting) {
    const sin = Math.sin(s.heading), cos = Math.cos(s.heading)
    for (let i = 0; i < 10; i++) {
      const age = ((s.clock * 2 + i * 7) % 24) / 24
      const side = i % 2 ? 1 : -1
      const back = 0.8 + age * 3.2, out = side * (1 + age * 1.4)
      const dx = s.x + out * cos - back * sin, dn = s.n - out * sin - back * cos
      const size = 0.22 + age * 0.55
      box(dx, s.y + 0.18 + age * 0.55, dn, size, size * 0.55, size, 0xdcc7a0)
    }
  }
  drawFlock(s, project, corners, box, quad)
  drawCourier(s, project, corners, solid, quad)
  }

  return s => {
    const now = performance.now()
    updateLowPolyClouds((now - last) / 1000)
    last = now
    clock = s.clock
    const ratio = Math.min(2, window.devicePixelRatio)
    const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const { projectLight, matrix } = shadowSetup(s)
    if (shadowReady) {
      casting = true
      shadowCfg.casting = true
      project = (out, x, y, z) => {
        projectLight(out, x, y, z)
        out[3] = x
        out[4] = y
        out[5] = z
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo)
      gl.viewport(0, 0, shadowCfg.mapSize, shadowCfg.mapSize)
      gl.useProgram(shadowProgram)
      gl.disable(gl.BLEND)
      gl.depthMask(true)
      gl.clearColor(1, 1, 1, 1)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      drawWorld(s)
      flush()
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.enable(gl.BLEND)
      casting = false
      shadowCfg.casting = false
    }
    const camera = follow(s, w / h)
    project = (out, x, y, z) => {
      camera(out, x, y, z)
      out[3] = x
      out[4] = y
      out[5] = z
    }
    gl.viewport(0, 0, w, h)
    gl.useProgram(program)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, shadowTexture)
    gl.uniform1i(shadowMapLoc, 0)
    gl.uniformMatrix4fv(shadowMatrixLoc, false, matrix)
    gl.uniform1f(timeLoc, s.clock / HZ)
    gl.uniform3f(eyeLoc, s.x, s.y + s.aim + 2, -s.n)
    gl.uniform3f(shadowParamsLoc,
      1 / shadowCfg.mapSize, shadowCfg.strength, shadowReady ? 1 : 0)
    gl.clearColor(0.78, 0.88, 0.92, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniform1f(flatShade, 1)
    gl.depthMask(false)
    scenery.sky(s)
    sky(s)
    flush()
    gl.depthMask(true)
    gl.uniform1f(flatShade, 0)
    drawWorld(s)
    flush()
  }
}

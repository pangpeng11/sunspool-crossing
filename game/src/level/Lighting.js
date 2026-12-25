// Day lighting, sun, fog and shadow-map configuration.
export const LOW_POLY_DAY_LIGHTING = {
  exposure: 1,
  key: { color: 0xfff1d6, intensity: 2.2, from: [36, 16, 30] }, // SE, ~19 deg up
  hemisphere: { sky: 0x8ecae6, ground: 0x6b5b4b, intensity: 1.1 },
  rim: { color: 0xe0f2fe, intensity: 0.65, from: [-25, 20, -30] },
  fog: { color: 0xcfe9f7, near: 45, far: 160, maxFog: 0.55 },
  shadow: { color: 0x23285a, alpha: 0.2, mapSize: 2048, radius: 65, strength: 0.85 }
}

const rgb = c => [(c >> 16) / 255, (c >> 8 & 255) / 255, (c & 255) / 255]
const linear = c => rgb(c).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
export const unit = v => v.map(a => a / Math.hypot(...v))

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

export const clouds = { drift: 0 }
export function updateLowPolyClouds(delta) {
  clouds.drift += Math.min(0.1, delta) * 2.5
}


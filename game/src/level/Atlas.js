// Temporary harbor shelf, in meters east and north.
export const bank = { x: 2, n: -352, width: 16, length: 24 }
export const home = { x: 0, n: -360 }
export const tether = { x: 4, n: -345 }

export function shore(x, n, inset = 0) {
  return Math.abs(x - bank.x) <= bank.width / 2 - inset &&
         Math.abs(n - bank.n) <= bank.length / 2 - inset
}

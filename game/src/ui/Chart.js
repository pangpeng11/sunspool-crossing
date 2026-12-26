import { TRIKE } from '../core/Constants.js'
import { ground, roads, trails, sites, spans, tethers, loft, planRoute } from '../level/Atlas.js'
import { silhouettes } from '../level/Flock.js'
import { woven } from '../gameplay/Weave.js'

const degrees = angle => angle * 180 / Math.PI
const xy = p => p.x + ',' + -p.n
const move = p => 'translate(' + xy(p) + ')'
const lines = links => links.map(([a, b]) => 'M' + xy(a) + 'L' + xy(b)).join('')
const ink = '#102b42', gold = '#ffc43b', coral = '#ff5639'
const names = Object.keys(sites)

function shorePath(p) {
  const corners = [[1,1], [-1,1], [-1,-1], [1,-1]].map(([i, j]) => {
    const w = i * p.width / 2, l = j * p.length / 2
    return xy({ x: p.x + w * p.cos + l * p.sin, n: p.n - w * p.sin + l * p.cos })
  })
  return 'M' + corners.join('L') + 'Z'
}

function crossing(span, i) {
  const half = span.length / 2
  const stitch = Array.from({ length: 21 }, (_, j) => [j % 2 ? 5 : -5, half * (j / 10 - 1)])
  return `<g transform="${move(span)} rotate(${degrees(span.yaw)})">
    <polyline id="stitch${i}" points="${stitch.join(' ')}" fill="none" stroke="${ink}" stroke-width="4"/>
    <g id="proposal${i}" fill="${gold}">
      <path d="M-11 -51L0 -34L11 -51Z M-11 51L0 34L11 51Z"/>
      <text class="detail" transform="rotate(${span.cos < 0 ? 180 : 0})" y="-19"
        text-anchor="middle" font-size="24">${span.name} −${span.saves} m</text>
    </g>
    ${[-half, half].map(y => `<circle cy="${y}" r="10" fill="${ink}" stroke="${gold}" stroke-width="5"/>`).join('')}
  </g>`
}

const symbols = {
  Bell: 'M-20 12Q-13 6 -13 -5Q-13 -17 -4 -18V-23H4V-18Q13 -17 13 -5Q13 6 20 12ZM-6 16H6A6 6 0 0 1 -6 16',
  Needle: 'M-22 19L-4 -23L7 -28L21 19H5L2 -10L-5 19Z',
  Fans: 'M-2 4L-4 23H4L2 4ZM0 0L-6 -21L6 -21ZM0 0L21 5L15 16ZM0 0L-21 5L-15 16Z',
  'Hem Harbor': 'M-15 22V-22H-10V-18Q-2 -26 7 -19L20 -21V-2Q11 2 5 -2Q-2 -7 -10 -1V22Z',
  'Dye Works': 'M-21 16V-5L-8 -15V-5L5 -15V-5H11V-22H18V16ZM-15 3V10H-9V3ZM-4 3V10H2V3Z'
}

function landmark([name, p], i) {
  const side = p.x < 0 ? -1 : 1
  const ray = silhouettes[i]?.map(shape => [-1, 1].map(side =>
    'M' + shape.map(([u, f]) => side * u * 17 + ' ' + f * -14).join('L') + 'Z').join('')).join('')
  return `<g id="site${i}" role="button" aria-label="Pin ${name}" transform="${move(p)}">
    <g class="symbol">
      <circle r="31" fill="${ink}" stroke="#fff5dc" stroke-width="4"/>
      <path d="${symbols[name]}"/>
    </g>
    <text class="detail" x="${p === loft ? 0 : side * 60}" y="${p === loft ? 78 : 12}" text-anchor="${p === loft ? 'middle' : side < 0 ? 'end' : 'start'}"
      stroke="#10364c" stroke-width="8" paint-order="stroke" font-size="30">${name}</text>
    ${ray ? `<g id="ray${i}" transform="translate(${side * 94} 48)" fill="#89f4da">
      <path d="${ray}"/>
    </g>` : ''}
  </g>`
}

function chartFace() {
  return `<defs>
    <pattern id="grid" width="120" height="120" patternUnits="userSpaceOnUse">
      <path d="M120 0H0V120" fill="none" stroke="#245269" stroke-width="2"/>
    </pattern>
    <path id="land" d="${ground.map(shorePath).join('')}"/>
  </defs>
  <rect width="1800" height="1100" x="-1000" y="-510" fill="url(#grid)"/>
  <g stroke-linejoin="round">
    <use href="#land" stroke="#217383" stroke-width="23"/>
    <use href="#land" stroke="#60bbad" stroke-width="13"/>
    <use href="#land" stroke="#e1a866" stroke-width="6" fill="#edc783"/>
    <path stroke="#fff4dc" stroke-width="11" stroke-linecap="round" d="${lines(roads)}"/>
    ${spans.map((span, i) => `<path id="bridge${i}" d="${lines([span.pads])}" stroke="${gold}" stroke-width="26"/>`).join('')}
    <path id="approach" stroke="${coral}" stroke-width="7" stroke-dasharray="6 5"/>
    <polyline id="route" stroke="${coral}" stroke-width="12" fill="none"/>
    <path stroke="${ink}" stroke-width="5" stroke-dasharray="8 7" d="${lines(trails)}"/>
  </g>
  ${spans.map(crossing).join('')}
  <g id="pin" fill="none" stroke="${coral}" stroke-width="10">
    <circle r="44"/><path d="M-10 -66H10L0 -53Z" fill="${coral}"/>
  </g>
  ${Object.entries(sites).map(landmark).join('')}
  <g pointer-events="none">
    <g id="rig">
      <path d="M0 0h-72" stroke="white" stroke-width="3"/>
      <circle r="6" fill="white"/>
      <circle cx="-72" r="20" fill="${ink}" stroke="white" stroke-width="3"/>
      <text id="park" x="-72" y="9" text-anchor="middle" font-size="26">P</text>
    </g>
    <g id="player"><path class="symbol" d="M0 -34L21 22L0 12L-21 22Z"
      fill="${coral}" stroke="white" stroke-width="6" stroke-linejoin="round"/></g>
  </g>
  <g class="detail">
    <g transform="translate(466 -355)" text-anchor="middle">
      <text y="-61" font-size="28">N</text>
      <path d="M0 -46L17 20L0 10L-17 20Z"/><path d="M0 -46V10L17 20Z" fill="#6ec7bf"/>
    </g>
    <path d="M380 395v8h100v-8" stroke="#fff5dc" stroke-width="4" fill="none"/>
    <text x="430" y="385" text-anchor="middle">100 m</text>
    <g transform="translate(-837 -385)">
      <text fill="#8ee5d1" letter-spacing="4">SUNSPOOL</text>
      <text y="48" font-family="Georgia,serif" font-size="56" font-style="italic">Crossing</text>
      <path d="M0 87h300M0 293h300M0 470h300" stroke="#599598" stroke-width="2"/>
      <text y="133" fill="#ff997d" letter-spacing="3">PINNED</text>
      <text id="target" y="185" font-size="42"></text>
      <text id="distance" y="228"></text>
      <text id="arrival" y="262" fill="#94e8d5"></text>
      <text id="sails" x="86" y="345"></text>
      <text id="cost" y="395" fill="${gold}"></text>
      <text id="offer" y="431"></text>
      <path d="M0 515h55" stroke="#fff4dc" stroke-width="9"/><text x="78" y="523">Road</text>
      <path d="M0 564h55" stroke="#fff4dc" stroke-width="7" stroke-dasharray="9 7"/><text x="78" y="572">Footpath</text>
      <path d="M0 613h55" stroke="${gold}" stroke-width="14"/>
      <path d="M0 609l9 8 9 -8 9 8 9 -8 9 8 9 -8" stroke="${ink}" fill="none" stroke-width="3"/>
      <text x="78" y="621">Woven bridge</text>
      <path d="M0 652v20l16 -10Z M55 652v20l-16 -10Z" fill="${gold}"/>
      <text x="78" y="670">Open water</text>
      <text y="745">Click a site to pin</text>
      <text y="788" fill="#94e8d5">M / Esc · Resume</text>
    </g>
  </g>
  <g class="compact" font-size="62">
    <path d="M-490 423H490V690H-490Z" fill="${ink}"/>
    <text id="summary" x="-436" y="515"></text>
    <text x="-436" y="613" fill="#94e8d5">M · Map</text>
    <text id="limit" x="244" y="613" text-anchor="end"></text>
  </g>
  <g id="cloth" stroke="${gold}" stroke-width="4">
    <path id="wing0" d="M0 0V-39L-29 0Z"/><path id="wing1" d="M10 0V-39L39 0Z"/>
  </g>`
}

export function createChart(svg, pin) {
  svg.innerHTML = chartFace()
  const get = id => svg.querySelector('#' + id)
  function label(id, text) {
    const node = get(id)
    if (node.textContent !== text) node.textContent = text
  }
  const visible = (id, on) => get(id).setAttribute('display', on ? 'inline' : 'none')
  const position = (id, transform) => get(id).setAttribute('transform', transform)
  const markers = names.map((name, i) => {
    const node = get('site' + i)
    node.addEventListener('click', () => pin(name))
    node.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        pin(name)
      }
    })
    return node
  })

  let full, key, from, lastPose, parked
  return s => {
    const open = s.phase === 'map'
    if (open !== full) {
      full = open
      svg.setAttribute('class', open ? 'full' : '')
      svg.setAttribute('viewBox', open ? '-890 -490 1510 960' : '-490 -490 980 1160')
      markers.forEach(node => node.setAttribute('tabindex', open ? 0 : -1))
      // Start the keyboard on the pinned site, and don't leave it on a hidden one.
      if (open) markers[names.indexOf(s.pin)].focus()
      else if (svg.contains(document.activeElement)) document.activeElement.blur()
      position('cloth', open ? 'translate(-809 -39) scale(.85)' : 'translate(335 612) scale(1.55)')
    }
    const state = [s.pin, !!s.parked, s.spans.map(p => p.name), s.loftTaken, s.freed].join('|')
    if (state !== key) {
      key = state
      from = planRoute(s)
      lastPose = null
      position('pin', move(sites[s.pin]))
      label('target', s.pin)
      markers.forEach((node, i) => node.setAttribute('aria-pressed', names[i] === s.pin))
      tethers.forEach((p, i) => visible('ray' + i, s.freed.includes(p.name)))
      spans.forEach((span, i) => {
        const paid = woven(s, span)
        visible('bridge' + i, paid)
        visible('stitch' + i, paid)
        visible('proposal' + i, !paid)
      })
      const speed = TRIKE.caps[s.panels]
      const done = s.spans.length === spans.length
      label('sails', s.panels + (s.panels === 1 ? ' sail' : ' sails') + ' · ' + speed + ' m/s')
      label('limit', speed + ' m/s')
      label('cost', done ? 'All bridges woven' : s.panels ? speed + ' → ' + TRIKE.caps[s.panels - 1] + ' m/s' : 'No sails left')
      label('offer', done ? '' : s.panels ? 'Q · Weave for 1 sail' : 'Find the loft sail')
      for (let i = 0; i < 2; i++) get('wing' + i).setAttribute('fill', i < s.panels ? gold : 'none')
    }
    if (s.parked !== parked) {
      parked = s.parked
      visible('rig', parked)
      if (parked) {
        const angle = parked.x < -330 ? -90 : 0
        position('rig', move(parked) + ' rotate(' + angle + ')')
        position('park', 'rotate(' + -angle + ' -72 0)')
      }
    }
    const pose = [s.x, s.n, s.heading].join()
    if (pose === lastPose) return
    lastPose = pose
    position('player', move(s) + ' rotate(' + degrees(s.heading) + ')')
    const { path, distance, walk } = from(s)
    get('approach').setAttribute('d', s.fall ? '' : 'M' + xy(s) + 'L' + xy(path[0]))
    get('route').setAttribute('points', path.map(xy).join(' '))
    const length = Math.round(distance) + ' m'
    label('summary', s.pin + ' · ' + length)
    label('distance', (s.parked ? 'Walk ' : 'Ride ') + length)
    const onward = s.pin === 'Dye Works' ? 'loft' : 'tether'
    const note = s.freed.includes(s.pin) ? 'Ray freed' : ''
    label('arrival', walk ? 'Then walk ' + walk + ' m to ' + onward : note)
  }
}

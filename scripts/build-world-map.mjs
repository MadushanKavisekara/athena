// Regenerates src/lib/visitors/worldMap.json, the dots of the world map on the
// Visitors page. Run: node scripts/build-world-map.mjs
import { writeFileSync } from "node:fs"
import countries from "i18n-iso-countries/index.js"
import { getMapJSON } from "dotted-map"
import DottedMap from "dotted-map/without-countries"

const grid = {
  height: 78,
  grid: "vertical",
  projection: { name: "robinson" },
  // Ends just short of 180°: past it the projection wraps round and New Zealand is cut off.
  region: { lat: { min: -56, max: 78 }, lng: { min: -170, max: 179.9 } },
}

// Where a country's circle goes when the middle of its dots is a poor choice,
// or when it is too small to have a dot.
const CENTRES = {
  US: [39.5, -98], GB: [53, -1.8], CA: [56, -106], IN: [22, 79], AU: [-25, 134], NO: [61.5, 9.5], ID: [-1, 113.5],
  ES: [40.2, -3.6], JP: [36.3, 138.5], IE: [53.2, -8], PH: [13, 122.3], NZ: [-41.5, 173],
  SK: [48.7, 19.5], CY: [35, 33.2], LB: [33.9, 35.9], KW: [29.3, 47.6], QA: [25.3, 51.2], BN: [4.5, 114.7],
  JM: [18.1, -77.3], HT: [19, -72.5], PR: [18.2, -66.4], TT: [10.4, -61.3], SV: [13.7, -88.9],
  GM: [13.4, -15.4], GW: [12, -15], BI: [-3.4, 29.9], SZ: [-26.5, 31.5], FJ: [-17.8, 178], VU: [-16, 167],
  FK: [-51.7, -59.5],
  SG: [1.35, 103.8], HK: [22.3, 114.2], MO: [22.2, 113.5], BH: [26, 50.5], MT: [35.9, 14.4], MV: [3.2, 73.2],
  MU: [-20.3, 57.6], RE: [-21.1, 55.5], YT: [-12.8, 45.2], KM: [-11.7, 43.3], SC: [-4.7, 55.5], ST: [0.2, 6.6],
  CV: [15.1, -23.6], SH: [-15.9, -5.7], AD: [42.5, 1.5], MC: [43.7, 7.4], SM: [43.9, 12.5], VA: [41.9, 12.5],
  LI: [47.2, 9.5], LU: [49.8, 6.1], GI: [36.1, -5.3], JE: [49.2, -2.1], GG: [49.5, -2.6], IM: [54.2, -4.5],
  FO: [62, -6.9], AX: [60.2, 20], SJ: [77, 16], GP: [16.2, -61.5], MQ: [14.6, -61], DM: [15.4, -61.4],
  LC: [13.9, -61], VC: [13.2, -61.2], BB: [13.2, -59.5], GD: [12.1, -61.7], AG: [17.1, -61.8], KN: [17.3, -62.7],
  MS: [16.7, -62.2], AI: [18.2, -63], VG: [18.4, -64.6], VI: [18, -64.8], SX: [18, -63.1], MF: [18.1, -63.1],
  BL: [17.9, -62.8], BQ: [12.2, -68.3], CW: [12.2, -69], AW: [12.5, -70], KY: [19.3, -81.3], TC: [21.8, -71.8],
  BM: [32.3, -64.8], PM: [46.9, -56.3], GF: [4, -53], PS: [31.9, 35.2], XK: [42.6, 20.9], IO: [-7.3, 72.4],
  CX: [-10.5, 105.6], CC: [-12.2, 96.8], NF: [-29, 168], GU: [13.4, 144.8], MP: [15.2, 145.7], PW: [7.5, 134.6],
  FM: [6.9, 158.2], MH: [7.1, 171.2], KI: [1.4, 173], NR: [-0.5, 166.9], TV: [-8.5, 179.2], WF: [-13.3, -176.2],
  TK: [-9.2, -171.8], WS: [-13.8, -172.1], AS: [-14.3, -170.7], TO: [-21.2, -175.2], NU: [-19, -169.9],
  CK: [-21.2, -159.8], PF: [-17.6, -149.4], PN: [-25.1, -130.1], EH: [24.2, -12.9],
}

const world = JSON.parse(getMapJSON(grid))
const pins = new DottedMap({ map: world })
const key = (x, y) => `${x};${y}`

// Near the poles land from across the 180° line comes back as a flat strip out at sea.
const west = {}, east = {}
for (let lat = 78; lat >= -56; lat -= 0.05) {
  const a = pins.getPin({ lat, lng: -170 }), b = pins.getPin({ lat, lng: 179.99 })
  if (a) west[a.y] = Math.min(west[a.y] ?? Infinity, a.x)
  if (b) east[b.y] = Math.max(east[b.y] ?? -Infinity, b.x)
}
const left = new Map(Object.values(world.points).filter((p) => p.x >= west[p.y] && p.x <= east[p.y]).map((p) => [key(p.x, p.y), p]))
const points = [...left.values()]
const x0 = Math.min(...points.map((p) => p.x)), y0 = Math.min(...points.map((p) => p.y))
const width = Math.max(...points.map((p) => p.x)) - x0 + 1, height = Math.max(...points.map((p) => p.y)) - y0 + 1

/** The biggest group of dots that touch each other, so the US is not pulled toward Alaska. */
function mainland(dots) {
  const todo = new Map(dots.map((p) => [key(p.x, p.y), p]))
  let best = []
  while (todo.size) {
    const group = [], next = [todo.values().next().value]
    todo.delete(key(next[0].x, next[0].y))
    while (next.length) {
      const p = next.pop()
      group.push(p)
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const k = key(p.x + dx, p.y + dy)
        if (todo.has(k)) { next.push(todo.get(k)); todo.delete(k) }
      }
    }
    if (group.length > best.length) best = group
  }
  return best
}

const land = {}, centres = {}, missing = []
/** Dots as runs along a row: x, y and how many. */
const runs = (dots) => {
  const out = []
  for (const p of dots.sort((a, b) => a.y - b.y || a.x - b.x)) {
    const x = p.x - x0, y = p.y - y0, n = out.length
    if (n && out[n - 2] === y && out[n - 3] + out[n - 1] === x) out[n - 1]++
    else out.push(x, y, 1)
  }
  return out
}
for (const [code, code3] of [...Object.entries(countries.getAlpha2Codes()), ["XK", "XKX"]]) {
  let dots = []
  try {
    dots = Object.values(JSON.parse(getMapJSON({ ...grid, countries: [code3] })).points).filter((p) => left.has(key(p.x, p.y)))
  } catch {
    // The library has no outline for this one: it gets a circle but no dots.
  }
  for (const p of dots) left.delete(key(p.x, p.y))
  const main = mainland(dots)
  const middle = CENTRES[code]
    ? pins.getPin({ lat: CENTRES[code][0], lng: CENTRES[code][1] })
    : main.length && { x: main.reduce((s, p) => s + p.x, 0) / main.length, y: main.reduce((s, p) => s + p.y, 0) / main.length }
  if (dots.length) land[code] = runs(dots)
  if (!middle) { missing.push(code); continue }
  // On one of the country's own dots, so the circle never sits between two.
  const far = (p) => Math.hypot(p.x - middle.x, p.y - middle.y)
  const at = main.length ? main.reduce((a, b) => (far(b) < far(a) ? b : a)) : middle
  const x = at.x - x0, y = at.y - y0
  if (x < 0 || y < 0 || x >= width || y >= height) missing.push(code)
  else centres[code] = [x, y]
}
// Dots no country claimed, such as disputed land.
const rest = runs([...left.values()])
const out = JSON.stringify({ width, height, land, rest, centres })
writeFileSync(new URL("../src/lib/visitors/worldMap.json", import.meta.url), `${out}\n`)
console.log({ width, height, dots: points.length, countries: Object.keys(land).length, circles: Object.keys(centres).length, rest: rest.length / 3, noCircle: missing.join(" "), bytes: out.length })

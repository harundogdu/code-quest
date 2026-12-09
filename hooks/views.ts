// What the window looks out on. The sky behind it (the colour of the hour, sun and moon, stars, weather, sights) belongs
// to the room and is the same for every view; a view is only the land under it. Each view is drawn in the window's own
// units (x 214 to 326, y 10 to 70) and is clipped to the pane by the caller.

export type ViewId = 'hills' | 'mountains' | 'city' | 'sea'

export const DEFAULT_VIEW: ViewId = 'hills'

export const VIEWS: ReadonlyArray<{ id: ViewId; name: string; level: number }> = [
  { id: 'hills', name: 'Hills', level: 1 },
  { id: 'mountains', name: 'Mountains', level: 4 },
  { id: 'city', name: 'Rainy city', level: 8 },
  { id: 'sea', name: 'Sea', level: 11 },
]

export const isView = (id: unknown): id is ViewId => VIEWS.some(view => view.id === id)

// How long a view's slow loops take; the room hands over its wall-clock lock so a redraw never makes them jump.
export type Lock = (period: number, shift?: number) => string

// A colour for each part of the day, in the order of the sky's own layers: night, dawn, day, dusk.
type Hours = readonly [string, string, string, string]

const HOUR_CLASS = ['dawn', 'daysky', 'dusk'] as const

// A shape in the night colour that stays, with the other three hours laid over it and faded in and out by the same
// 24-hour animations as the sky, so the land turns with the light.
const shape = (d: string, colors: Hours, extra = '') =>
  `<path d="${d}" fill="${colors[0]}"${extra}/>` +
  HOUR_CLASS.map((hour, i) => `<path class="${hour}" d="${d}" fill="${colors[i + 1]}"${extra}/>`).join('')

// The same shape with its fill partly see-through: `fill-opacity` survives the hour animations, `opacity` would not.
const soft = (art: string, opacity: number) => art.replace(/fill="/g, `fill-opacity="${opacity}" fill="`)

// A snow cap: a triangle on a peak whose slopes are as steep as its own, with a ragged lower edge.
const cap = (x: number, y: number, h: number) =>
  `M${x} ${y}L${x - h} ${y + h}L${x - h * 0.45} ${y + h * 0.7}L${x} ${y + h}L${x + h * 0.45} ${y + h * 0.7}L${x + h} ${y + h}Z`

// ---------------------------------------------------------------- mountains

const mountainsArt = () => {
  const far: Hours = ['#2C3758', '#8B6B86', '#7B93B2', '#7A5472']
  const near: Hours = ['#1A2139', '#4A3D60', '#44607F', '#3B2B4B']
  const snowFar: Hours = ['#7F8DB6', '#E8BFB4', '#EAF1F8', '#E4A99A']
  const snowNear: Hours = ['#A3B0D6', '#F5D2C4', '#FAFCFE', '#F3BEA2']

  return (
    shape('M214 70V45L226 36L236 43L252 25L266 41L280 32L294 41L306 29L318 41L326 36V70z', far) +
    shape(`${cap(252, 25, 9)}${cap(306, 29, 8)}`, snowFar) +
    shape('M214 70V58L226 48L238 56L248 44L260 58L274 50L288 43L300 57L312 49L326 55V70z', near) +
    shape(`${cap(248, 44, 6.5)}${cap(288, 43, 6.5)}`, snowNear)
  )
}

// ---------------------------------------------------------------- the city in the rain

const cityArt = (lock: Lock) => {
  const far: Hours = ['#222B47', '#7A5F7C', '#6F86A6', '#6D4C69']
  const mid: Hours = ['#192039', '#4C3F62', '#4A6280', '#3C2D4D']
  const near: Hours = ['#121729', '#2F2745', '#2E4059', '#281D38']
  const farBlocks = [
    [214, 52, 10],
    [224, 46, 9],
    [233, 54, 8],
    [241, 44, 10],
    [251, 50, 9],
    [260, 42, 10],
    [270, 52, 9],
    [279, 47, 8],
    [287, 41, 10],
    [297, 51, 9],
    [306, 45, 10],
    [316, 53, 10],
  ]
  const midBlocks = [
    [214, 56, 12],
    [226, 48, 10],
    [236, 58, 9],
    [250, 50, 11],
    [276, 54, 10],
    [286, 46, 12],
    [298, 56, 10],
    [312, 49, 14],
  ]
  const nearBlocks = [
    [216, 60, 14],
    [232, 54, 12],
    [262, 58, 12],
    [294, 56, 13],
    [308, 60, 18],
  ]
  const rects = (blocks: number[][]) => blocks.map(([x = 0, y = 0, w = 0]) => `M${x} 70V${y}h${w}V70z`).join('')
  // A water tower on a mid roof, an aerial on a near one and a chimney on a far one: rooftops that are not just boxes.
  const roofs = (colors: Hours) =>
    shape('M288 46h8v-3h-8zM290 43v-3M294 43v-3', colors) +
    shape('M262 58V54M262 54h4M239 44h2v-4h-2z', colors)
  // Lit windows come on with the night and go out by morning, the same 24-hour fade as the lanterns' light.
  const windows = (blocks: number[][], rows: number, color: string) =>
    `<g class="night">${blocks
      .map(([x = 0, y = 0, w = 0], b) =>
        Array.from({ length: rows }, (_, r) =>
          [0, 1, 2]
            .filter(c => (b + r + c) % 2 === 0 && x + 3 + c * 4 + 2 <= x + w)
            .map(c => `<rect x="${x + 2.4 + c * 4}" y="${y + 4 + r * 6}" width="2" height="2.6" fill="${color}"/>`)
            .join(''),
        ).join(''),
      )
      .join('')}</g>`
  const drops = Array.from({ length: 14 }, (_, i) => {
    const x = 218 + ((i * 29) % 14) * 7.6 + (i % 2) * 3
    const y = 11 + ((i * 17) % 26)
    const seconds = 2.6 + (i % 3) * 0.3

    return `<path d="M${x} ${y}l-1.6 5.4" stroke="#A9CBEA" stroke-width=".9" stroke-linecap="round" style="animation:rain ${seconds}s linear ${lock(seconds, i * 0.37)} infinite"/>`
  }).join('')

  return (
    shape(rects(farBlocks), far) +
    shape(rects(midBlocks), mid) +
    roofs(mid) +
    shape(rects(nearBlocks), near) +
    windows(midBlocks, 3, '#FFD27A') +
    windows(nearBlocks, 3, '#FFE6A8') +
    // A thin mist over the streets, so the rain has a ground to fall on.
    soft(shape('M214 70V62Q270 56 326 62V70z', ['#3A4666', '#9B8296', '#8FA5BD', '#8A6C86']), 0.3) +
    drops
  )
}

// ---------------------------------------------------------------- the sea

const seaArt = (lock: Lock) => {
  const horizon = 46
  const deep: Hours = ['#16284A', '#6E5578', '#356A98', '#5E3E5E']
  const shallow: Hours = ['#223C66', '#B87F86', '#4C8DB8', '#9A5A68']
  const glint: Hours = ['#6F86B8', '#FFD9B5', '#D8EEFA', '#FFC9A0']
  const lines = (y: number, from: number, to: number, step: number) => {
    let d = ''
    for (let x = from; x < to; x += step * 2) {
      d += `M${x} ${y}q${step / 2} -1.6 ${step} 0t${step} 0`
    }

    return d
  }
  const lineArt = (y: number, from: number, step: number, shift: number) => {
    const colors = glint
    const d = lines(y, from, 336, step)
    const stroke = (c: string, cls = '') => `<path${cls} d="${d}" fill="none" stroke="${c}" stroke-width="1.1" stroke-linecap="round"/>`

    return (
      `<g opacity=".5" style="animation:creep ${11 + shift}s ease-in-out ${lock(11 + shift, shift)} infinite">` +
      stroke(colors[0]) +
      HOUR_CLASS.map((hour, i) => stroke(colors[i + 1] ?? colors[0], ` class="${hour}"`)).join('') +
      '</g>'
    )
  }
  // The sail is far off: two small triangles on the horizon, rocking a little.
  const sail =
    `<g style="animation:float 6s ease-in-out ${lock(6)} infinite">` +
    '<path d="M300 36L294 45h6z" fill="#F4EFE6"/><path d="M301.4 39l4.6 6h-4.6z" fill="#D9D2C6"/>' +
    '<path d="M292.4 45.2h14l-2.2 2.4h-9.6z" fill="#5B4636"/></g>'

  return (
    shape(`M214 ${horizon}H326V70H214z`, shallow) +
    shape(`M214 56H326V70H214z`, deep) +
    soft(shape(`M214 ${horizon - 0.6}H326V${horizon + 1}H214z`, glint), 0.7) +
    sail +
    lineArt(50, 214, 6, 0) +
    lineArt(54, 220, 8, 3) +
    lineArt(59, 214, 10, 6) +
    lineArt(64, 218, 12, 9)
  )
}

// The land under the sky. `hills` is the room's own first landscape, unchanged.
export const landscapeArt = (view: string, lock: Lock) => {
  switch (view) {
    case 'mountains':
      return mountainsArt()
    case 'city':
      return cityArt(lock)
    case 'sea':
      return seaArt(lock)
    default:
      return (
        '<path d="M214 70V56l10-9 8 6 10-12 10 11 9-7 12 10 10-8 11 9 9-6 11 9 12-8V70z" fill="#232B45"/>' +
        '<path d="M226 70l5-14 5 14zM300 70l6-16 6 16zM316 70l4-10 4 10z" fill="#0E131F" opacity=".7"/>'
      )
  }
}

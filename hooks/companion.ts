// The companion's species. Every body is drawn in the same 64 by 64 box as the classic one, on the same face anchor
// (eyes at 25.5 and 38.5 by 36, mouth under them), and fills with the shared `url(#mb)` gradient, so a face from
// `faceArt` lands on every one of them. Nothing here is imported from the room: the room asks for a body.

export type SpeciesId = 'classic' | 'fox' | 'ghost' | 'robo'

// The stages by their classic names: the key every table here is indexed by.
export type StageKey = 'Egg' | 'Sprout' | 'Bot' | 'Drake' | 'Legend'

export type Look = { light: string; body: string; line: string }

export const DEFAULT_SPECIES: SpeciesId = 'classic'

// `stages` are the names at Lv 5, 12, 21 and 30; the egg is everyone's and keeps the name Egg.
export const SPECIES: ReadonlyArray<{ id: SpeciesId; name: string; level: number; stages: readonly [string, string, string, string] }> = [
  { id: 'classic', name: 'Classic', level: 1, stages: ['Sprout', 'Bot', 'Drake', 'Legend'] },
  { id: 'fox', name: 'Fox', level: 5, stages: ['Kit', 'Fox', 'Kitsune', 'Ninetail'] },
  { id: 'ghost', name: 'Ghost', level: 10, stages: ['Wisp', 'Ghost', 'Phantom', 'Spectre'] },
  { id: 'robo', name: 'Robo', level: 15, stages: ['Chip', 'Robo', 'Mech', 'Titan'] },
]

const GROWN: readonly StageKey[] = ['Sprout', 'Bot', 'Drake', 'Legend']

export const isSpecies = (id: unknown): id is SpeciesId => SPECIES.some(species => species.id === id)

// What a stage is called for a species: the classic key in, the species' own word out.
export const stageNameOf = (key: StageKey, species: string) => {
  const at = GROWN.indexOf(key)

  return at < 0 ? key : (SPECIES.find(entry => entry.id === species)?.stages[at] ?? key)
}

// Each species' colours per stage. The classic stages and the egg keep the ones in `STAGES`.
const LOOKS: Record<Exclude<SpeciesId, 'classic'>, Record<Exclude<StageKey, 'Egg'>, Look>> = {
  fox: {
    Sprout: { light: '#FFE2B8', body: '#F4A64E', line: '#8A4A14' },
    Bot: { light: '#FFC796', body: '#EE7B30', line: '#85360F' },
    Drake: { light: '#FFC9AA', body: '#E4553A', line: '#7A2418' },
    Legend: { light: '#FFFBEF', body: '#F6CE78', line: '#9A6414' },
  },
  ghost: {
    Sprout: { light: '#F0F6FF', body: '#B5CCF2', line: '#4F68A8' },
    Bot: { light: '#F6F1FF', body: '#C6B6F2', line: '#65519E' },
    Drake: { light: '#E6FAF4', body: '#86D6C4', line: '#2B7466' },
    Legend: { light: '#FBEAFF', body: '#C78AF0', line: '#5E2F96' },
  },
  robo: {
    Sprout: { light: '#E2F6F0', body: '#7FCDB6', line: '#2C6D5E' },
    Bot: { light: '#DCE6F8', body: '#8CA2D8', line: '#35477F' },
    Drake: { light: '#EDEFF3', body: '#A3ACBD', line: '#464F63' },
    Legend: { light: '#D9D3F6', body: '#7A70D0', line: '#2E2A72' },
  },
}

export const lookOf = (species: string, key: StageKey): Look | null => {
  if (key === 'Egg' || species === 'classic') {
    return null
  }

  return LOOKS[species as Exclude<SpeciesId, 'classic'>]?.[key] ?? null
}

// Where each body's head starts (the nightcap's band) and how wide it is just under the mouth (the scarf), for the
// species that are not the classic one.
const WEAR_OF: Record<string, Partial<Record<StageKey, readonly [number, number]>>> = {
  fox: { Sprout: [26, 14.4], Bot: [25, 15.4], Drake: [24, 15.8], Legend: [24, 15.8] },
  ghost: { Sprout: [26, 13.6], Bot: [20, 16.2], Drake: [20, 16.2], Legend: [20, 16.2] },
  robo: { Sprout: [27, 15.2], Bot: [24, 17.2], Drake: [23, 17.8], Legend: [23, 17.8] },
}

export const wearOf = (species: string, key: StageKey) => WEAR_OF[species]?.[key]

const CREAM = '#FFF3E2'
const CHEEKS =
  '<ellipse cx="20.5" cy="41" rx="2.6" ry="1.6" fill="#FF8FA3" opacity=".55"/>' +
  '<ellipse cx="43.5" cy="41" rx="2.6" ry="1.6" fill="#FF8FA3" opacity=".55"/>'
const SOFT_SHADOW = '<ellipse cx="32" cy="57.4" rx="13" ry="1.9" fill="#000" opacity=".22"/>'

// A sparkle with four points; the room's own `star` is the same shape.
const sparkle = (x: number, y: number, r: number) => {
  const k = r * 0.3

  return `M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z`
}

// A row of rounded lobes hanging from the left edge to the right one at height `y`: a ghost's hem.
const lobes = (from: number, to: number, y: number, count: number, depth: number) => {
  const step = (to - from) / count
  let path = ''
  for (let i = 0; i < count; i += 1) {
    const right = to - i * step
    path += `Q${(right - step / 2).toFixed(1)} ${y + depth} ${(right - step).toFixed(1)} ${y}`
  }

  return path
}

// A hem of points instead of lobes, for the older ghosts.
const tatters = (from: number, to: number, y: number, count: number, depth: number) => {
  const step = (to - from) / count
  let path = ''
  for (let i = 0; i < count; i += 1) {
    const right = to - i * step
    path += `L${(right - step / 2).toFixed(1)} ${y + depth}L${(right - step).toFixed(1)} ${y}`
  }

  return path
}

type Parts = { fill: string; stroke: string; look: Look; ink: (width: number) => string }

const foxBody = (key: Exclude<StageKey, 'Egg'>, { fill, stroke, look, ink }: Parts) => {
  const tipOf = '#FFF6E8'
  const ear = (side: -1 | 1, top: number, width: number, tipDark: boolean) => {
    const x = (dx: number) => (32 + side * dx).toFixed(1)
    const base = top + 22
    const shape =
      `<path d="M${x(width + 1)} ${base}L${x(width + 1.4)} ${top}L${x(1)} ${base - 8}z" fill="${fill}" ${stroke} stroke-linejoin="round"/>` +
      `<path d="M${x(width - 2)} ${base - 2.5}L${x(width - 2.2)} ${top + 7}L${x(5)} ${base - 7}z" fill="#F7B7A3"/>`

    return shape + (tipDark ? `<path d="M${x(width + 1.3)} ${top + 7.5}L${x(width + 1.4)} ${top}L${x(width - 5.4)} ${top + 5.6}z" fill="#4A2A18"/>` : '')
  }
  const muzzle = (top: number, bottom: number, half: number) =>
    `<path d="M${32 - half} ${top + 3}Q32 ${top - 1.5} ${32 + half} ${top + 3}Q${32 + half + 1.5} ${bottom - 2} 32 ${bottom}Q${32 - half - 1.5} ${bottom - 2} ${32 - half} ${top + 3}z" fill="${CREAM}"/>`
  const paws = (color: string) =>
    `<ellipse cx="23" cy="54" rx="5.6" ry="2.6" fill="${color}"/><ellipse cx="41" cy="54" rx="5.6" ry="2.6" fill="${color}"/>`
  switch (key) {
    case 'Sprout':
      return (
        `<g class="tail"><path d="M45 51C55 53 60 45 56 36C54 42 50 44 44.5 44.5z" fill="${fill}" ${stroke} stroke-linejoin="round"/>` +
        `<path d="M56 36C54.6 41 52 43.4 49 44.2C53 45 58 42 56 36z" fill="${tipOf}"/></g>` +
        paws('#7A4420') +
        ear(-1, 15, 13, false) +
        ear(1, 15, 13, false) +
        `<ellipse cx="32" cy="39.5" rx="18" ry="15" fill="${fill}" ${stroke}/>` +
        muzzle(39.5, 53.5, 10) +
        CHEEKS
      )
    case 'Bot':
      return (
        `<g class="tail"><path d="M44 53C57 58 64 46 59 31C56.5 30 54.5 33.4 54.6 37.4C54 42 50 44 44 44z" fill="${fill}" ${stroke} stroke-linejoin="round"/>` +
        `<path d="M59 31C56.5 30 54.5 33.4 54.6 37.4C54.4 40.4 53 42.4 51 43.6C57 43.6 60.8 38 59 31z" fill="${tipOf}"/></g>` +
        paws('#5A2E14') +
        ear(-1, 9, 15, true) +
        ear(1, 9, 15, true) +
        `<ellipse cx="32" cy="39" rx="19.5" ry="16" fill="${fill}" ${stroke}/>` +
        muzzle(39.5, 54, 10.5) +
        CHEEKS
      )
    case 'Drake': {
      const fire = (x: number, y: number) =>
        `<circle class="star" cx="${x}" cy="${y}" r="6" fill="#8FE3FF" opacity=".3"/>` +
        `<path d="M${x} ${y + 5}C${x - 4.4} ${y + 3} ${x - 4.4} ${y - 1.6} ${x - 1.4} ${y - 6.5}C${x - 1.2} ${y - 3} ${x + 1.4} ${y - 2.6} ${x + 1.8} ${y - 5.4}C${x + 5.2} ${y - 1.8} ${x + 4.6} ${y + 3} ${x} ${y + 5}z" fill="#8FE3FF" stroke="#3E9FC8" stroke-width=".9" stroke-linejoin="round"/>` +
        `<path d="M${x} ${y + 3.4}C${x - 2} ${y + 2} ${x - 1.8} ${y - .2} ${x} ${y - 2.2}C${x + 2.2} ${y - .4} ${x + 2} ${y + 2} ${x} ${y + 3.4}z" fill="#EAFBFF"/>`

      return (
        `<path d="M20 52C8 57 0 46 5 31C7.6 30 9.6 33.4 9.4 37.4C10 42 14 44 20 44z" fill="${fill}" ${stroke} stroke-linejoin="round"/>` +
        `<path d="M5 31C7.6 30 9.6 33.4 9.4 37.4C9.6 40.4 11 42.4 13 43.6C7 43.6 3.2 38 5 31z" fill="${tipOf}"/>` +
        `<g class="tail"><path d="M44 53C57 58 64 46 59 31C56.5 30 54.5 33.4 54.6 37.4C54 42 50 44 44 44z" fill="${fill}" ${stroke} stroke-linejoin="round"/>` +
        `<path d="M59 31C56.5 30 54.5 33.4 54.6 37.4C54.4 40.4 53 42.4 51 43.6C57 43.6 60.8 38 59 31z" fill="${tipOf}"/></g>` +
        fire(8, 20) +
        fire(56, 18) +
        paws('#5A2E14') +
        ear(-1, 9, 15, true) +
        ear(1, 9, 15, true) +
        `<ellipse cx="32" cy="39" rx="20" ry="16.5" fill="${fill}" ${stroke}/>` +
        muzzle(39.5, 54.5, 10.5) +
        `<path d="M32 24.6l2.2 3.4-2.2 3.4-2.2-3.4z" fill="#E2463F"/>` +
        CHEEKS
      )
    }
    case 'Legend': {
      const plumes = [-72, -54, -36, -18, 0, 18, 36, 54, 72]
        .map((angle, i) => {
          const shade = i % 2 === 0 ? fill : look.light

          return (
            `<g transform="rotate(${angle} 32 50)">` +
            `<path d="M32 50C23.5 43 25 27 32 13C39 27 40.5 43 32 50z" fill="${shade}" ${ink(1.1)} stroke-linejoin="round"/>` +
            '<path d="M32 21C29.8 17.4 31 14.6 32 12C33 14.6 34.2 17.4 32 21z" fill="#B58CF0"/></g>'
          )
        })
        .join('')

      return (
        `<g class="tail">${plumes}</g>` +
        paws('#7A4F1A') +
        ear(-1, 10, 14, false) +
        ear(1, 10, 14, false) +
        `<ellipse cx="32" cy="39" rx="20" ry="16.5" fill="${fill}" ${stroke}/>` +
        muzzle(39.5, 54.5, 10.5) +
        '<path d="M28.4 29.4l3.6-6.6 3.6 6.6z" fill="#FFD84D" stroke="#9A6414" stroke-width="1" stroke-linejoin="round"/>' +
        '<circle cx="32" cy="27.4" r="1.3" fill="#E2463F"/>' +
        `<path class="star" d="${sparkle(8, 14, 3.4)}" fill="#FFE27A"/><path class="star" d="${sparkle(57, 12, 3)}" fill="#FFE27A"/>` +
        CHEEKS
      )
    }
  }
}

const ghostBody = (key: Exclude<StageKey, 'Egg'>, { fill, stroke, look, ink }: Parts) => {
  const arm = (side: -1 | 1, y: number) =>
    `<ellipse cx="${32 + side * 21.5}" cy="${y}" rx="4.6" ry="2.8" transform="rotate(${side * -28} ${32 + side * 21.5} ${y})" fill="${fill}" ${stroke}/>`
  // Two soft pairs of spectral wings, the upper one larger; `grow` scales them for the oldest.
  const wings = (grow: number) => {
    const pair = (side: -1 | 1) =>
      `<g class="w ${side < 0 ? 'wl' : 'wr'}" opacity=".88">` +
      `<ellipse cx="${32 + side * 24}" cy="26" rx="${(11 * grow).toFixed(1)}" ry="${(5.4 * grow).toFixed(1)}" transform="rotate(${side * 52} ${32 + side * 24} 26)" fill="${look.light}" ${stroke}/>` +
      `<ellipse cx="${32 + side * 25}" cy="39" rx="${(7.4 * grow).toFixed(1)}" ry="${(3.6 * grow).toFixed(1)}" transform="rotate(${side * -24} ${32 + side * 25} 39)" fill="${look.light}" ${ink(1.2)}/></g>`

    return pair(-1) + pair(1)
  }
  switch (key) {
    case 'Sprout':
      return (
        SOFT_SHADOW +
        `<path d="M16 41C16 30 23 23 32 23C41 23 48 30 48 41V52Z" fill="none"/>` +
        `<path d="M32 23C29 19 32.6 15.4 31 10C36.4 13 38 19 35 23z" fill="${fill}" ${stroke} stroke-linejoin="round"/>` +
        `<path d="M16 41C16 30 23 23 32 23C41 23 48 30 48 41V52.6${lobes(16, 48, 52.6, 3, 4.4)}z" fill="${fill}" ${stroke} stroke-linejoin="round"/>` +
        CHEEKS
      )
    case 'Bot':
      return (
        SOFT_SHADOW +
        arm(-1, 43) +
        arm(1, 43) +
        `<path d="M12 40C12 25 20 15.5 32 15.5C44 15.5 52 25 52 40V53${lobes(12, 52, 53, 4, 4.6)}z" fill="${fill}" ${stroke} stroke-linejoin="round"/>` +
        CHEEKS
      )
    case 'Drake':
      return (
        SOFT_SHADOW +
        wings(1) +
        arm(-1, 44) +
        arm(1, 44) +
        `<path d="M12 40C12 25 20 15.5 32 15.5C44 15.5 52 25 52 40V52${tatters(12, 52, 52, 5, 5.6)}z" fill="${fill}" ${stroke} stroke-linejoin="round"/>` +
        CHEEKS
      )
    case 'Legend':
      return (
        SOFT_SHADOW +
        '<radialGradient id="ag"><stop offset=".5" stop-color="#E3C2FF" stop-opacity=".34"/><stop offset="1" stop-color="#E3C2FF" stop-opacity="0"/></radialGradient>' +
        '<circle cx="32" cy="32" r="31" fill="url(#ag)"/>' +
        wings(1.18) +
        arm(-1, 44) +
        arm(1, 44) +
        `<path d="M12 40C12 25 20 16 32 16C44 16 52 25 52 40V52${tatters(12, 52, 52, 5, 5.6)}z" fill="${fill}" ${stroke} stroke-linejoin="round"/>` +
        [[23, 12], [32, 8], [41, 12]]
          .map(
            ([x = 0, y = 0], i) =>
              `<path d="M${x} ${y + 5}C${x - 3.6} ${y + 3} ${x - 3.4} ${y - 1.6} ${x - 1} ${y - 5.6}C${x - .8} ${y - 2.6} ${x + 1.2} ${y - 2.2} ${x + 1.4} ${y - 4.6}C${x + 4.4} ${y - 1.6} ${x + 3.8} ${y + 3} ${x} ${y + 5}z" fill="${i === 1 ? '#FFE08A' : '#9AE6FF'}" stroke="#7A5BB8" stroke-width=".8" stroke-linejoin="round"/>`,
          )
          .join('') +
        `<path class="star" d="${sparkle(8, 9, 3)}" fill="#FFE27A"/><path class="star" d="${sparkle(56, 7, 3)}" fill="#FFE27A"/>` +
        CHEEKS
      )
  }
}

const roboBody = (key: Exclude<StageKey, 'Egg'>, { fill, stroke, look, ink }: Parts) => {
  const visor = (x: number, y: number, w: number, h: number, r: number) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#CFE3EE" stroke="${look.line}" stroke-width="1"/>`
  const bolt = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="1.1" fill="${look.line}" opacity=".7"/>`
  const ball = (x: number, y: number, color = '#FFD84D') => `<circle cx="${x}" cy="${y}" r="1.9" fill="${color}" ${ink(1)}/>`
  const feet = (y: number, color: string) =>
    `<rect x="17" y="${y}" width="11" height="3.4" rx="1.7" fill="${color}" ${ink(1.1)}/>` +
    `<rect x="36" y="${y}" width="11" height="3.4" rx="1.7" fill="${color}" ${ink(1.1)}/>`
  const vent = (y: number) => `<path d="M25 ${y}h14M25 ${y + 2.2}h14" stroke="${look.line}" stroke-width="1" stroke-linecap="round" opacity=".75"/>`
  switch (key) {
    case 'Sprout': {
      const pins = [30, 37, 44]
        .map(
          y =>
            `<rect x="9.5" y="${y}" width="6" height="3" rx="1" fill="#C9D3DA" ${ink(1)}/>` +
            `<rect x="48.5" y="${y}" width="6" height="3" rx="1" fill="#C9D3DA" ${ink(1)}/>`,
        )
        .join('')

      return (
        `<path d="M32 25.5V20" ${stroke}/>${ball(32, 18, '#FF9A4A')}` +
        feet(52.6, look.body) +
        pins +
        `<rect x="14" y="25" width="36" height="29.5" rx="6" fill="${fill}" ${stroke}/>` +
        visor(18.5, 28.5, 27, 20.5, 5) +
        bolt(17.6, 51.4) +
        bolt(46.4, 51.4) +
        CHEEKS
      )
    }
    case 'Bot':
      return (
        `<path d="M32 20.5V13M32 13L26.5 7.6M32 13L37.5 7.6" fill="none" ${stroke} stroke-linecap="round"/>` +
        ball(26.5, 7.6) +
        ball(37.5, 7.6) +
        ball(32, 13, '#FF6B6B') +
        feet(53, look.body) +
        `<rect x="5.5" y="32.5" width="6.4" height="13" rx="2.6" fill="${look.body}" ${ink(1.2)}/>` +
        `<rect x="52.1" y="32.5" width="6.4" height="13" rx="2.6" fill="${look.body}" ${ink(1.2)}/>` +
        `<rect x="10.5" y="20" width="43" height="35" rx="6.5" fill="${fill}" ${stroke}/>` +
        visor(15.5, 26, 33, 23.5, 7) +
        bolt(14.4, 23.4) +
        bolt(49.6, 23.4) +
        bolt(14.4, 52.4) +
        bolt(49.6, 52.4) +
        vent(50.6) +
        CHEEKS
      )
    case 'Drake': {
      const fin = (side: -1 | 1) => {
        const x = (dx: number) => (32 + side * dx).toFixed(1)

        return (
          `<g class="w ${side < 0 ? 'wl' : 'wr'}">` +
          `<path d="M${x(19)} 34L${x(31)} 24L${x(31.4)} 41L${x(24)} 47L${x(19)} 45z" fill="${look.body}" ${stroke} stroke-linejoin="round"/>` +
          `<path d="M${x(19.6)} 37L${x(30)} 29.6M${x(19.6)} 42L${x(29.8)} 36" stroke="#F08A3C" stroke-width="2.2" stroke-linecap="round"/></g>`
        )
      }

      return (
        fin(-1) +
        fin(1) +
        `<path d="M24 19.5V10.5M40 19.5V10.5" fill="none" ${stroke} stroke-linecap="round"/>` +
        ball(24, 9, '#F08A3C') +
        `<circle class="led" cx="40" cy="9" r="1.9" fill="#FF6B6B" ${ink(1)}/>` +
        feet(53.4, look.body) +
        `<rect x="10.5" y="18.5" width="43" height="37" rx="7.5" fill="${fill}" ${stroke}/>` +
        '<rect x="16" y="21.4" width="32" height="3.2" rx="1.6" fill="#F08A3C"/>' +
        visor(15.5, 27, 33, 23, 7) +
        bolt(14.4, 53) +
        bolt(49.6, 53) +
        CHEEKS
      )
    }
    case 'Legend': {
      const fin = (side: -1 | 1) => {
        const x = (dx: number) => (32 + side * dx).toFixed(1)

        return (
          `<g class="w ${side < 0 ? 'wl' : 'wr'}">` +
          `<path d="M${x(19)} 33L${x(30)} 18.6L${x(31.8)} 40L${x(25)} 49L${x(19)} 46z" fill="${look.body}" ${stroke} stroke-linejoin="round"/>` +
          `<path d="M${x(19.8)} 36.6L${x(29)} 26M${x(19.8)} 41.4L${x(30)} 33.4" stroke="#7FF0FF" stroke-width="2.2" stroke-linecap="round"/>` +
          `<path d="M${x(21)} 33L${x(30.4)} 21" stroke="#FFD84D" stroke-width="1.6" stroke-linecap="round"/></g>`
        )
      }

      return (
        '<radialGradient id="ag"><stop offset=".5" stop-color="#7FF0FF" stop-opacity=".3"/><stop offset="1" stop-color="#7FF0FF" stop-opacity="0"/></radialGradient>' +
        '<circle cx="32" cy="33" r="31" fill="url(#ag)"/>' +
        fin(-1) +
        fin(1) +
        feet(53.4, '#FFD84D') +
        `<rect x="10.5" y="19.5" width="43" height="36" rx="7.5" fill="${fill}" ${stroke}/>` +
        `<path d="M17.5 20l2.8-10 5.2 5.4L32 6l6.5 9.4 5.2-5.4 2.8 10z" fill="#FFD84D" stroke="#9A6414" stroke-width="1.3" stroke-linejoin="round"/>` +
        '<circle cx="32" cy="14.6" r="1.8" fill="#E2463F"/>' +
        visor(15.5, 27, 33, 23, 7) +
        bolt(14.4, 53) +
        bolt(49.6, 53) +
        `<path class="star" d="${sparkle(8, 9, 3)}" fill="#FFE27A"/><path class="star" d="${sparkle(57, 8, 3)}" fill="#FFE27A"/>` +
        CHEEKS
      )
    }
  }
}

// The body of a species at a stage, or null where the classic art (and the egg) is drawn instead.
export const speciesBody = (species: string, key: StageKey, look: Look) => {
  if (key === 'Egg' || species === 'classic') {
    return null
  }
  const parts: Parts = {
    fill: 'url(#mb)',
    stroke: `stroke="${look.line}" stroke-width="1.6"`,
    look,
    ink: width => `stroke="${look.line}" stroke-width="${width}"`,
  }
  switch (species) {
    case 'fox':
      return foxBody(key, parts)
    case 'ghost':
      return ghostBody(key, parts)
    case 'robo':
      return roboBody(key, parts)
    default:
      return null
  }
}

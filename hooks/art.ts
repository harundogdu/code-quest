// The pictures: pure functions from slow-changing state to SVG strings, so a redraw of the same
// state hands the surface the same string and running animations are not restarted.
import type { Decor, Mood } from '../types'
import { DEFAULT_SPECIES, SPECIES, lookOf, speciesBody, stageNameOf, wearOf } from './companion'
import type { StageKey } from './companion'
import { DEFAULT_VIEW, VIEWS, landscapeArt } from './views'

// One place for every colour and size the band uses. `size` is for Svg text only: the host ignores a
// Text `size` in VS Code. Colours inside the room's own art (`nookSvg`) are part of the picture and stay there.
export const THEME = {
  color: {
    card: '#171717', // the host's band card: the room's edges fade into it
    accent: '#E8925C', // level, XP start, the active thing
    amber: '#F5B041', // XP end, combo, rewards, medal ring
    success: '#4ADE80', // claimed, done
    sky: '#8FB4D8', // visitor and sky line
    danger: '#D9534F', // the red "!" and a prompt that waits
    dangerText: '#E5675A', // the words beside the "!"
    white: '#FFFFFF',
    muted: '#9A9A9A', // secondary text on the host card
    faintText: '#8E8A99', // locked names and goals, an open seat: the only faint colour that may carry text
    faint: '#6B6675', // locked art, ghost seats, a missing keepsake's silhouette: never text
    line: '#3C3C3C', // card borders
    track: '#3A3A3D', // empty part of a bar
    chipBg: '#28282D', // Text backgroundColor, neutral pill: the reference's streak and context pills
    levelBg: '#3F312D', // Text backgroundColor, level pill: the reference's
    rewardBg: '#4A3A1C', // Text backgroundColor, +XP chip
    gold: ['#FFE08A', '#E8912D'], // medal face, top to bottom
    goldEdge: '#8A4B12',
    desk: '#8A6A44', // the desk line of the terminal's room
  },
  size: { svgMin: 11, caption: 11, footnote: 12, body: 13, heading: 15, title: 18 },
  radius: { pill: 6, card: 8, chip: 4, bar: 4 },
  stage: { Egg: '🥚', Sprout: '🌱', Bot: '🤖', Drake: '🐲', Legend: '🏆' },
  // The glyph before the title for a species that is not the classic one: one for every stage after the egg.
  species: { fox: '🦊', ghost: '👻', robo: '🤖' },
  // The glyphs of the terminal's status rows: a cup while idle, the streak, the quests.
  term: { idle: '☕', streak: '🔥', quests: '▣' },
  // The glyph before each part of the room in the customizer, keyed by Decor slot.
  part: { species: '🦊', wall: '🎨', desk: '🪵', computer: '💻', lamp: '💡', mug: '☕', plant: '🌱', pet: '🐾', view: '🌄' },
  swatch: { ink: '#4A5068', forest: '#3F7A5A', plum: '#7A4F8C', cocoa: '#8A6244', navy: '#3F6FA8' },
  ctx: { warnAt: 70, dangerAt: 90 }, // percent of the context window
  // The room is drawn on a 720 x 165 canvas and shown at the slot's width, at most `maxPx` tall; where the panel
  // has less height than that, it shrinks no further than `minPx`, and past that only to `tightPx`, when the band has
  // nothing else left to fold and the alternative is to take the customizer away.
  // `bleedPx`: the widest box a host may draw the room in at the height it was given. VS Code fills the band's
  // width whatever the columns say, so the wall and the string run on that far and the slice cuts only the sides.
  room: { width: 720, height: 165, maxPx: 165, minPx: 90, tightPx: 48, bleedPx: 1600 },
  // Measured on the owner's VS Code, in CSS px (its screenshots are 1.2 times that: the zoomed podium's steps, 68 units
  // apart at 1.5 px a unit, were 122 apart): the host showed `window` px of the band's content before it scrolled when
  // it gave the band `maxRows` 12 (the store's `band-seen`), and its rows of Buttons stood 18 px apart, kept here as
  // the 20 px a host row of that window is. Elsewhere a row is taken as 32 px, the desktop's larger Buttons with the
  // gap under them. A shorter host gets the same px a row; a taller one is held to `window`.
  band: { row: 32, rowOn: { vscode: 20 } as Partial<Record<string, number>>, window: 241, windowRows: 12 },
  // One cell across, as the host lays out a 13 px band: the slot's width in px is `bodyColumns` times this.
  px: { cell: 7.5 },
  // The badge wall: a medal row is 42 px of hexagon and 4 of air; a cell needs `cell` px so the longest name
  // (13 px bold) and goal (11 px) are never cut; the wall has 2 to 5 columns.
  badgeWall: { row: 46, cell: 156, minColumns: 2, maxColumns: 5 },
  // The podium is drawn in a 240 x 100 box and shown at `zoom` times that when the slot holds it, so its text stays 11 px or more.
  podium: { width: 240, height: 100, zoom: 1.5 },
  // The share card is drawn in 600 x 340 and shown at `scale`; its text is 19 units or more, so at 0.6 and up it stays 11 px or more.
  share: { width: 600, height: 340, scale: 0.62 },
} as const

export const VERSION = '0.28.4'

export const MOTION_OFF = '@media (prefers-reduced-motion:reduce){*{animation:none!important}}'
// The room's face, sky and clock hands get their state from where each animation stands, so with
// reduced motion they are held still at that frame instead of switched off.
const MOTION_HELD = '@media (prefers-reduced-motion:reduce){*{animation-play-state:paused!important}}'

export const EGG = { from: 1, name: 'Egg', light: '#FFF8E8', body: '#EADBB8', line: '#8B7550' } as const
export const STAGES = [
  { from: 30, name: 'Legend', light: '#FFE48A', body: '#F2B532', line: '#8A5A08' },
  { from: 21, name: 'Drake', light: '#FFC38F', body: '#F5833A', line: '#8E3F12' },
  { from: 12, name: 'Bot', light: '#C3D0FF', body: '#7D93F2', line: '#33449A' },
  { from: 5, name: 'Sprout', light: '#B8F0C2', body: '#5FC274', line: '#24673A' },
  EGG,
] as const
export type Stage = (typeof STAGES)[number]

export const stageOf = (level: number): Stage => STAGES.find(stage => level >= stage.from) ?? EGG

// What the stage a level is at is called for the chosen species: Sprout for the classic, Kit for the fox.
export const stageNameFor = (level: number, species: string) => stageNameOf(stageOf(level).name, species)

// The stage as the chosen species is drawn: its own colours for each stage, the egg's and the classic's the shared ones.
export const lookFor = (level: number, species: string) => {
  const stage = stageOf(level)
  const own = lookOf(species, stage.name)

  return own === null ? stage : { ...stage, ...own }
}

export const star = (x: number, y: number, r: number) => {
  const k = r * 0.3

  return `M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z`
}

export const INK = '#2B2118'

type Worn = { name: string; light: string; body: string; line: string }

export const bodyOf = (stage: Worn, species: string = DEFAULT_SPECIES) => {
  const own = speciesBody(species, stage.name as StageKey, stage)
  if (own !== null) {
    return own
  }
  const fill = 'url(#mb)'
  const stroke = `stroke="${stage.line}" stroke-width="1.6"`
  const cheeks = '<ellipse cx="20.5" cy="41" rx="2.6" ry="1.6" fill="#FF8FA3" opacity=".55"/>' +
    '<ellipse cx="43.5" cy="41" rx="2.6" ry="1.6" fill="#FF8FA3" opacity=".55"/>'
  switch (stage.name) {
    case 'Egg':
      return (
        `<ellipse cx="32" cy="36" rx="16" ry="20" fill="${fill}" ${stroke}/>` +
        `<path d="M17 28l5 3.5 4.5-4 5 4.5 5-4.5 4.5 4 5-3.5" fill="none" ${stroke} stroke-linejoin="round"/>` +
        cheeks
      )
    case 'Sprout':
      return (
        `<g class="leaf"><path d="M32 23v-7" ${stroke}/>` +
        `<path d="M32 17c-2-6-9-7-12-5 2 5 8 7 12 5zM32 16c3-5 9-6 11-3-2 4-8 5-11 3z" fill="#7FD98F" ${stroke}/></g>` +
        `<ellipse cx="32" cy="39" rx="19" ry="16" fill="${fill}" ${stroke}/>` +
        cheeks
      )
    case 'Bot':
      return (
        `<path d="M32 22v-8" ${stroke}/><circle class="led" cx="32" cy="12" r="3" fill="#FF6B6B" ${stroke}/>` +
        `<rect x="12" y="22" width="40" height="32" rx="13" fill="${fill}" ${stroke}/>` +
        '<rect x="18" y="29" width="28" height="18" rx="7" fill="#fff" opacity=".35"/>' +
        cheeks
      )
    default: {
      const wings =
        `<path class="w wl" d="M15 36C5 31 3 22 7 17c3 6 8 9 12 11z" fill="${stage.body}" ${stroke}/>` +
        `<path class="w wr" d="M49 36c10-5 12-14 8-19-3 6-8 9-12 11z" fill="${stage.body}" ${stroke}/>`
      const horns = `<path d="M23 25l-3-9 8 6zM41 25l3-9-8 6z" fill="${stage.light}" ${stroke} stroke-linejoin="round"/>`
      const crown =
        stage.name === 'Legend'
          ? `<path d="M21 21l3-10 8 7 8-7 3 10z" fill="#FFD84D" ${stroke} stroke-linejoin="round"/>` +
            '<circle cx="32" cy="17" r="1.8" fill="#E2463F"/>' +
            `<path class="s" d="${star(10, 10, 3)}" fill="#FFE27A"/><path class="s s2" d="${star(54, 8, 3)}" fill="#FFE27A"/>`
          : horns

      return wings + `<ellipse cx="32" cy="39" rx="18" ry="16" fill="${fill}" ${stroke}/>` + crown + cheeks
    }
  }
}

export const GOLD =
  '<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">' +
  `<stop offset="0" stop-color="${THEME.color.gold[0]}"/><stop offset="1" stop-color="${THEME.color.gold[1]}"/></linearGradient>`

export const celebrationSvg = (label: string) => {
  const size = label.length > 2 ? 14 : 18

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="56" height="56">' +
    '<style>' +
    '.ring{transform-origin:32px 32px;animation:spin 14s linear infinite}' +
    '.spark{animation:twinkle 2.4s ease-in-out infinite}' +
    '.s2{animation-delay:.6s}.s3{animation-delay:1.2s}.s4{animation-delay:1.8s}' +
    '.pop{transform-origin:32px 32px;animation:pop .7s cubic-bezier(.3,1.6,.5,1) both}' +
    '@keyframes pop{from{transform:scale(.2)}}' +
    '@keyframes spin{to{transform:rotate(360deg)}}' +
    '@keyframes twinkle{0%,100%{opacity:.25}50%{opacity:1}}' +
    MOTION_OFF +
    '</style>' +
    `<defs>${GOLD}</defs>` +
    '<circle class="ring" cx="32" cy="32" r="29" fill="none" stroke="#F4B740" stroke-width="2" ' +
    'stroke-dasharray="3 6" stroke-linecap="round"/>' +
    `<g class="pop"><path d="M32 10L51 21V43L32 54L13 43V21Z" fill="url(#gold)" stroke="${THEME.color.goldEdge}" stroke-width="2"/>` +
    `<text x="32" y="${(32 + size * 0.36).toFixed(1)}" text-anchor="middle" font-family="system-ui, sans-serif" ` +
    `font-size="${size}" font-weight="800" fill="#3B1D05">${label}</text></g>` +
    `<path class="spark" d="${star(9, 11, 4)}" fill="#FFC94D"/>` +
    `<path class="spark s2" d="${star(55, 9, 3)}" fill="#FFC94D"/>` +
    `<path class="spark s3" d="${star(57, 53, 4)}" fill="#FFC94D"/>` +
    `<path class="spark s4" d="${star(7, 52, 3)}" fill="#FFC94D"/>` +
    '</svg>'
  )
}

// The chest bursts open once: the lid swings back, coins fly, the prize pops in.
export const chestSvg = (xp: number, find?: Find) => {
  const coins = [
    [-34, -46, 0],
    [-14, -58, 0.08],
    [8, -62, 0.16],
    [28, -50, 0.04],
    [40, -30, 0.12],
    [-42, -24, 0.2],
  ]
    .map(
      ([dx, dy, delay], i) =>
        `<g style="--dx:${dx}px;--dy:${dy}px;animation-delay:${0.45 + (delay ?? 0)}s" class="coin c${i}">` +
        '<circle cx="80" cy="70" r="6" fill="#FFD447" stroke="#B9770E" stroke-width="1.4"/>' +
        '<path d="M80 66.5v7" stroke="#B9770E" stroke-width="1.4"/></g>',
    )
    .join('')

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" width="160" height="120">' +
    '<style>' +
    '.rays{transform-origin:80px 66px;animation:spin 9s linear infinite,fade .6s .3s both}' +
    '@keyframes spin{to{transform:rotate(360deg)}}@keyframes fade{from{opacity:0}}' +
    '.box{transform-origin:80px 104px;animation:shake .45s ease-in-out}' +
    '@keyframes shake{20%{transform:rotate(-5deg)}40%{transform:rotate(5deg)}60%{transform:rotate(-3deg)}80%{transform:rotate(2deg)}}' +
    '.lid{transform-box:fill-box;transform-origin:50% 100%;animation:open .5s .4s cubic-bezier(.3,1.5,.5,1) both}' +
    '@keyframes open{to{transform:translateY(-10px) rotate(-24deg)}}' +
    '.coin{opacity:0;animation:fly 1.1s ease-out both}' +
    '@keyframes fly{0%{opacity:0;transform:translate(0,0)}15%{opacity:1}80%{opacity:1;transform:translate(var(--dx),var(--dy))}' +
    '100%{opacity:0;transform:translate(var(--dx),calc(var(--dy) + 10px))}}' +
    '.prize{transform-origin:80px 40px;animation:pop .6s 1s cubic-bezier(.3,1.7,.5,1) both}' +
    '.found{transform-origin:80px 40px;animation:pop .7s 1.3s cubic-bezier(.3,1.7,.5,1) both}' +
    '@keyframes pop{from{transform:scale(.2)}}' +
    MOTION_OFF +
    '</style>' +
    `<defs>${GOLD}</defs>` +
    '<g class="rays" opacity=".5">' +
    Array.from({ length: 12 }, (_, i) => `<path d="M80 66L76 6h8z" fill="#FFE7A0" transform="rotate(${i * 30} 80 66)"/>`).join('') +
    '</g>' +
    coins +
    '<g class="box">' +
    '<rect x="48" y="70" width="64" height="38" rx="5" fill="#A0602B" stroke="#5B3212" stroke-width="2"/>' +
    '<rect x="48" y="80" width="64" height="7" fill="#C98B3E"/>' +
    '<rect x="74" y="76" width="12" height="14" rx="2" fill="url(#gold)" stroke="#5B3212" stroke-width="1.5"/>' +
    '<g class="lid"><path d="M46 72q34-26 68 0z" fill="#B97333" stroke="#5B3212" stroke-width="2"/>' +
    '<rect x="46" y="66" width="68" height="8" rx="3" fill="#C98B3E" stroke="#5B3212" stroke-width="2"/></g>' +
    '</g>' +
    (find === undefined
      ? '<g class="prize"><rect x="46" y="22" width="68" height="28" rx="14" fill="#2B2118" opacity=".85"/>' +
        `<text x="80" y="42" text-anchor="middle" font-family="system-ui,sans-serif" font-size="17" font-weight="800" fill="#FFD447">+${xp} XP</text></g>`
      : // A find rises out of the chest in its rarity's glow, the XP on a smaller tag above it.
        '<g class="prize"><rect x="54" y="2" width="52" height="20" rx="10" fill="#2B2118" opacity=".85"/>' +
        `<text x="80" y="16.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12.5" font-weight="800" fill="#FFD447">+${xp} XP</text></g>` +
        `<g class="found"><circle cx="80" cy="40" r="19" fill="${RARITY_COLOR[findOf(find)?.rarity ?? 'common']}" opacity=".28"/>` +
        `<g transform="translate(63 22) scale(1.7)">${findArt(find)}</g></g>`) +
    '</svg>'
  )
}

// Only the steps of the streak that change the room, so a new day does not redraw it for nothing.
export const streakTier = (streak: number) => (streak >= 14 ? 14 : streak >= 7 ? 7 : streak >= 3 ? 3 : streak >= 1 ? 1 : 0)

export type Keepsake = 'journal' | 'vial' | 'compass' | 'trophy' | 'moon' | 'hourglass'

export const KEEPSAKES: ReadonlyArray<readonly [Keepsake, readonly string[]]> = [
  ['journal', ['first-commit', 'first-pr', 'shipper']],
  ['vial', ['green-light', 'red-to-green', 'test-pilot']],
  ['compass', ['streak-5', 'streak-10']],
  ['hourglass', ['flow-25', 'unstoppable', 'refactor-storm']],
  ['moon', ['night-owl']],
  ['trophy', ['quest-master', 'centurion']],
]

export const keepsakesOf = (badges: readonly string[]): Keepsake[] =>
  KEEPSAKES.filter(([, from]) => from.some(id => badges.includes(id))).map(([keepsake]) => keepsake)

const keepsakeArt = (keepsake: Keepsake, x: number) => {
  const y = 36
  switch (keepsake) {
    case 'journal':
      return `<rect x="${x}" y="${y - 9}" width="9" height="9" rx="1" fill="#7A4B3A"/><rect x="${x + 2}" y="${y - 13}" width="8" height="4" rx="1" fill="#4E6A7A"/>`
    case 'vial':
      return `<path d="M${x + 3} ${y - 12}h4v3l2 4v4h-8v-4l2-4z" fill="#67C5B8" opacity=".9"/><rect x="${x + 2.5}" y="${y - 14}" width="5" height="2.5" rx="1" fill="#8E95A8"/>`
    case 'compass':
      return `<circle cx="${x + 5}" cy="${y - 5}" r="5" fill="#B9874B" stroke="#E7B76B" stroke-width="1"/><path d="M${x + 5} ${y - 9}l1.4 4-1.4 4-1.4-4z" fill="#E6E1D6"/>`
    case 'hourglass':
      return `<path d="M${x + 1} ${y - 13}h8M${x + 1} ${y}h8" stroke="#80634B" stroke-width="1.6"/><path d="M${x + 2} ${y - 12}h6l-3 5.5 3 5.5h-6l3-5.5z" fill="#E8D9B6" opacity=".85"/>`
    case 'moon':
      return `<circle cx="${x + 5}" cy="${y - 5}" r="5" fill="#C7CCE8"/><circle cx="${x + 7}" cy="${y - 7}" r="4.2" fill="#16181F"/>`
    case 'trophy':
      return `<path d="M${x + 1} ${y - 12}h8v3a4 4 0 0 1-8 0z" fill="#F2B532"/><rect x="${x + 4}" y="${y - 5}" width="2" height="3" fill="#C98A12"/><rect x="${x + 2}" y="${y - 2}" width="6" height="2" rx=".6" fill="#C98A12"/>`
  }
}

// ---------------------------------------------------------------- finds from the daily chest
// Each is drawn once in a 20 by 20 box standing on its bottom edge, and scaled for the shelf,
// the chest and the collection; they differ in shape and colour so they still read at shelf size.

export type Find = 'duck' | 'ramen' | 'crane' | 'die' | 'globe' | 'floppy' | 'bottle' | 'rocket' | 'orb' | 'egg'
export type Rarity = 'common' | 'rare' | 'legendary'

export const FINDS: ReadonlyArray<{ id: Find; name: string; rarity: Rarity }> = [
  { id: 'duck', name: 'Rubber duck', rarity: 'common' },
  { id: 'ramen', name: 'Ramen bowl', rarity: 'common' },
  { id: 'crane', name: 'Paper crane', rarity: 'common' },
  { id: 'die', name: 'Lucky die', rarity: 'common' },
  { id: 'globe', name: 'Snow globe', rarity: 'rare' },
  { id: 'floppy', name: 'Golden floppy', rarity: 'rare' },
  { id: 'bottle', name: 'Ship in a bottle', rarity: 'rare' },
  { id: 'rocket', name: 'Tin rocket', rarity: 'rare' },
  { id: 'orb', name: 'Crystal ball', rarity: 'legendary' },
  { id: 'egg', name: 'Dragon egg', rarity: 'legendary' },
]

export const RARITY_COLOR: Record<Rarity, string> = { common: '#B9B4C4', rare: '#6FB7E8', legendary: '#E7B76B' }

export const findOf = (id: string) => FINDS.find(find => find.id === id)

// The store outlives this file: only known finds, each once, in the order found.
export const toFinds = (raw: unknown): Find[] =>
  Array.isArray(raw)
    ? raw.filter((id, i): id is Find => typeof id === 'string' && findOf(id) !== undefined && raw.indexOf(id) === i)
    : []

export const findArt = (id: Find) => {
  switch (id) {
    case 'duck':
      return (
        '<ellipse cx="9" cy="15.5" rx="7.5" ry="4.5" fill="#FFD447"/><path d="M4.5 14q3.5-2.4 7 0" fill="none" stroke="#E0A92B" stroke-width="1.2"/>' +
        '<circle cx="13.5" cy="9" r="3.8" fill="#FFD447"/><path d="M16.8 9.2l3.2.8-3.2 1.2z" fill="#F08A24"/><circle cx="14.6" cy="8.2" r=".8" fill="#2B2118"/>'
      )
    case 'ramen':
      return (
        '<path d="M13 2.5l4 9M15.4 2l3.6 9.4" stroke="#8A5A2B" stroke-width="1.1" stroke-linecap="round"/>' +
        '<path d="M1.5 12h17q-.8 8-8.5 8t-8.5-8z" fill="#F3EEE6"/><rect x="2.6" y="14.4" width="14.8" height="1.8" fill="#D9534F"/>' +
        '<ellipse cx="10" cy="12" rx="8.5" ry="1.9" fill="#E7A55A"/><path d="M5 12q1.5-1.6 3 0t3 0 3 0" fill="none" stroke="#FFE7A0" stroke-width=".9"/>'
      )
    case 'crane':
      return (
        '<path d="M2 15l8-3.5 8 3.5-8 4.5z" fill="#F4A3B4"/><path d="M10 11.5L6.5 2l6.5 9z" fill="#F9C6D0"/>' +
        '<path d="M2 15L.6 8.5 4 14z" fill="#E98AA0"/><path d="M18 15l1.4-6.5-3.4 5.5z" fill="#E98AA0"/>'
      )
    case 'die':
      return (
        '<path d="M10 4l7.5 3.6-7.5 3.6-7.5-3.6z" fill="#FFFFFF"/><path d="M2.5 7.6l7.5 3.6V20l-7.5-3.6z" fill="#E6E1D6"/>' +
        '<path d="M17.5 7.6L10 11.2V20l7.5-3.6z" fill="#CFC8BA"/><ellipse cx="10" cy="7.6" rx="1.4" ry=".8" fill="#D9534F"/>' +
        '<circle cx="5" cy="12.6" r=".9" fill="#2B2118"/><circle cx="7.6" cy="15.8" r=".9" fill="#2B2118"/>' +
        '<circle cx="12.6" cy="13" r=".9" fill="#2B2118"/><circle cx="15" cy="11.8" r=".9" fill="#2B2118"/><circle cx="12.6" cy="16.6" r=".9" fill="#2B2118"/><circle cx="15" cy="15.4" r=".9" fill="#2B2118"/>'
      )
    case 'globe':
      return (
        '<circle cx="10" cy="10" r="7.6" fill="#A9D8F0" opacity=".5"/><path d="M10 5.5l3.2 6.5H6.8z" fill="#4F9D69"/>' +
        '<circle cx="6.5" cy="7" r=".7" fill="#FFFFFF"/><circle cx="13" cy="6" r=".6" fill="#FFFFFF"/><circle cx="12.5" cy="9.5" r=".6" fill="#FFFFFF"/>' +
        '<circle cx="10" cy="10" r="7.6" fill="none" stroke="#DFF3FF" stroke-width="1"/><path d="M4 16h12l1 4H3z" fill="#7A4B3A"/>'
      )
    case 'floppy':
      return (
        '<rect x="2.5" y="3" width="15" height="17" rx="1.6" fill="#F2B532" stroke="#8A5A08" stroke-width="1"/>' +
        '<rect x="6" y="3" width="8" height="5.5" fill="#C9CED8"/><rect x="11.2" y="4" width="1.8" height="3.5" fill="#8A93A6"/>' +
        '<rect x="5" y="11.5" width="10" height="7" rx=".8" fill="#FFF8E0"/>'
      )
    case 'bottle':
      return (
        '<rect x="1" y="8" width="15" height="11" rx="4.5" fill="#7FC8A9" opacity=".45"/>' +
        '<path d="M4.5 16h8.5l-1.6 2H6.1z" fill="#7A4B3A"/><path d="M8.8 9.5V16H5z" fill="#FFFFFF"/><path d="M9.6 10.5V16h3.2z" fill="#F3EEE6"/>' +
        '<rect x="1" y="8" width="15" height="11" rx="4.5" fill="none" stroke="#BDEBD8" stroke-width="1"/>' +
        '<rect x="16" y="11.3" width="2.4" height="4.4" fill="#7FC8A9" opacity=".6"/><rect x="18" y="11.6" width="2" height="3.8" rx=".5" fill="#A0602B"/>'
      )
    case 'rocket':
      return (
        '<path d="M10 1q4.2 4 4.2 10.5V16H5.8v-4.5Q5.8 5 10 1z" fill="#E6E1D6"/><path d="M7.4 4.6Q8.7 2.3 10 1q1.3 1.3 2.6 3.6z" fill="#E5655A"/>' +
        '<circle cx="10" cy="8.4" r="2" fill="#6FB7E8" stroke="#4E6A7A" stroke-width=".9"/>' +
        '<path d="M5.8 11.5L2.5 17h3.3zM14.2 11.5l3.3 5.5h-3.3z" fill="#E5655A"/><path d="M7.5 16h5L10 20z" fill="#FFCF70"/>'
      )
    case 'orb':
      return (
        '<circle cx="10" cy="9" r="9" fill="#B48CE0" opacity=".2"/><circle cx="10" cy="9" r="6.8" fill="#8E6FD0"/>' +
        '<circle cx="7.8" cy="6.8" r="2.2" fill="#E8DDFB" opacity=".75"/><path d="M5 20l2.2-4.6h5.6L15 20z" fill="#B9874B"/>'
      )
    case 'egg':
      return (
        '<ellipse cx="10" cy="12" rx="9.5" ry="8.5" fill="#7FE0C8" opacity=".18"/>' +
        '<path d="M10 1.5c4.2 0 6.8 7.2 6.8 11.4a6.8 6.8 0 0 1-13.6 0C3.2 8.7 5.8 1.5 10 1.5z" fill="#3FB39B"/>' +
        '<circle cx="7.6" cy="9" r="1.3" fill="#23786A"/><circle cx="12.6" cy="12.8" r="1.6" fill="#23786A"/><circle cx="8.4" cy="15.6" r="1" fill="#23786A"/>' +
        '<path d="M6.6 5.5q1.4-2.6 3.2-2.8" fill="none" stroke="#B8F3E4" stroke-width="1" stroke-linecap="round"/>'
      )
  }
}

// A keepsake not found yet is its own shape in one flat colour: a silhouette says what is missing without a "?".
// Colours are swapped in the art itself (no filter, which a host may strip), and an overlay's opacity goes with them.
const silhouetteOf = (art: string) =>
  art
    .replace(/(fill|stroke)="#[0-9A-Fa-f]{3,8}"/g, `$1="${THEME.color.faint}"`)
    .replace(/ opacity="[^"]*"/g, '')

const RARITY_LABEL: Record<Rarity, string> = { common: 'Common', rare: 'Rare', legendary: 'Legendary' }

// The keepsake shelf. Compact is one 46 px strip (6 px of air above ten 28 px keepsakes) for under the badge wall;
// named is two rows of five with each name, or for a keepsake not found yet its rarity, for the Relics filter.
export const relicsSvg = (found: readonly string[], width: number, isNamed = false) => {
  const perRow = isNamed ? 5 : FINDS.length
  const step = width / perRow
  const rowH = isNamed ? 70 : 46
  const rows = Math.ceil(FINDS.length / perRow)
  const cells = FINDS.map((find, i) => {
    const cx = step * (i % perRow) + step / 2
    const top = Math.floor(i / perRow) * rowH
    const isFound = found.includes(find.id)
    const art = `<g transform="translate(${cx - 14} ${top + 12}) scale(1.4)">${isFound ? findArt(find.id) : silhouetteOf(findArt(find.id))}</g>`
    const glow = isFound
      ? `<circle cx="${cx}" cy="${top + 26}" r="${Math.min(19, step / 2 - 1).toFixed(1)}" fill="${RARITY_COLOR[find.rarity]}" opacity=".16"/>`
      : ''
    if (!isNamed) {
      return glow + art
    }
    // A long name breaks at its middle space, so it stays inside its cell.
    const label = isFound ? find.name : RARITY_LABEL[find.rarity]
    const words = label.split(' ')
    const half = Math.ceil(words.length / 2)
    const lines = label.length > 11 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [label]
    const fill = isFound ? RARITY_COLOR[find.rarity] : THEME.color.faintText

    return (
      glow +
      art +
      `<text text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="600" fill="${fill}">` +
      lines.map((line, j) => `<tspan x="${cx}" y="${top + 54 + j * 12.5}">${escapeXml(line)}</tspan>`).join('') +
      '</text>'
    )
  }).join('')
  const height = rows * rowH

  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${cells}</svg>`,
    width,
    height,
  }
}

// ---------------------------------------------------------------- the room's catalogue

export type Slot = keyof Decor

type Option = { id: string; name: string; level: number }

export const DECOR: ReadonlyArray<{ slot: Slot; label: string; options: readonly Option[] }> = [
  {
    slot: 'species',
    label: 'Companion',
    options: SPECIES.map(({ id, name, level }) => ({ id, name, level })),
  },
  {
    slot: 'wall',
    label: 'Wall',
    options: [
      { id: 'ink', name: 'Ink', level: 1 },
      { id: 'forest', name: 'Forest', level: 1 },
      { id: 'plum', name: 'Plum', level: 1 },
      { id: 'cocoa', name: 'Cocoa', level: 1 },
      { id: 'navy', name: 'Navy', level: 1 },
    ],
  },
  {
    slot: 'desk',
    label: 'Desk',
    options: [
      { id: 'walnut', name: 'Walnut', level: 1 },
      { id: 'oak', name: 'Oak', level: 1 },
      { id: 'birch', name: 'Birch', level: 3 },
      { id: 'slate', name: 'Slate', level: 6 },
      { id: 'cherry', name: 'Cherry', level: 10 },
    ],
  },
  {
    slot: 'computer',
    label: 'Computer',
    options: [
      { id: 'laptop', name: 'Laptop', level: 1 },
      { id: 'monitor', name: 'Monitor', level: 4 },
      { id: 'crt', name: 'Retro CRT', level: 7 },
      { id: 'dual', name: 'Dual screens', level: 12 },
      { id: 'holo', name: 'Holo panel', level: 20 },
    ],
  },
  {
    slot: 'lamp',
    label: 'Light',
    options: [
      { id: 'brass', name: 'Brass lamp', level: 1 },
      { id: 'candle', name: 'Candle', level: 2 },
      { id: 'lava', name: 'Lava lamp', level: 6 },
      { id: 'paper', name: 'Paper lantern', level: 9 },
      { id: 'neon', name: 'Neon sign', level: 15 },
    ],
  },
  {
    slot: 'mug',
    label: 'Drink',
    options: [
      { id: 'coffee', name: 'Coffee', level: 1 },
      { id: 'tea', name: 'Turkish tea', level: 2 },
      { id: 'cocoa', name: 'Hot cocoa', level: 5 },
      { id: 'boba', name: 'Boba tea', level: 8 },
    ],
  },
  {
    slot: 'plant',
    label: 'Plant',
    options: [
      { id: 'sprout', name: 'Sprout', level: 1 },
      { id: 'succulent', name: 'Succulent', level: 5 },
      { id: 'cactus', name: 'Cactus', level: 8 },
      { id: 'monstera', name: 'Monstera', level: 13 },
      { id: 'bonsai', name: 'Bonsai', level: 21 },
    ],
  },
  {
    slot: 'pet',
    label: 'Pet',
    options: [
      { id: 'none', name: 'No pet', level: 1 },
      { id: 'fish', name: 'Goldfish', level: 3 },
      { id: 'cat', name: 'Cat', level: 6 },
    ],
  },
  {
    slot: 'view',
    label: 'View',
    options: VIEWS.map(({ id, name, level }) => ({ id, name, level })),
  },
]

export const DEFAULT_DECOR: Decor = {
  species: DEFAULT_SPECIES,
  wall: 'ink',
  desk: 'walnut',
  computer: 'laptop',
  lamp: 'brass',
  mug: 'coffee',
  plant: 'sprout',
  pet: 'none',
  view: DEFAULT_VIEW,
}

// The store outlives every version of the catalogue: an unknown choice falls back to the default.
export const toDecor = (raw: unknown): Decor => {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const decor: Decor = { ...DEFAULT_DECOR }
  for (const { slot, options } of DECOR) {
    const picked = r[slot]
    if (typeof picked === 'string' && options.some(option => option.id === picked)) {
      decor[slot] = picked
    }
  }

  return decor
}

// A room as a short code a friend can paste to visit it: the companion's stage, the decor and the
// shelf, and nothing else. Lowercase letters and digits only, so chat apps and Markdown leave it
// alone. `cq`, a version, then one character for the stage, one for each decor slot, and two each
// for the badge keepsakes and the finds as bit sets.
export type Visit = { level: number; decor: Decor; keepsakes: Keepsake[]; finds: Find[] }

const ROOM_CODE = 'cq2'
// The slots `cq1` held, in its own order: a code from that version is read against this list, whatever DECOR grows to.
const CQ1_SLOTS: readonly Slot[] = ['wall', 'desk', 'computer', 'lamp', 'mug', 'plant', 'pet']
const CODE_TAIL = 4
const bodyLength = (slots: number) => 1 + slots + CODE_TAIL
// A longer code than any version of ours made is not a room code; a later version's is told apart from junk by its number.
const CODE_MAX = 64
const STAGE_LADDER = [...STAGES].reverse().map(stage => stage.from)
const KEEPSAKE_IDS = KEEPSAKES.map(([keepsake]) => keepsake)
const FIND_IDS = FINDS.map(find => find.id)
const toBits = <T,>(all: readonly T[], have: readonly T[]) => all.reduce((n, item, i) => (have.includes(item) ? n | (1 << i) : n), 0)
const fromBits = <T,>(all: readonly T[], n: number) => all.filter((_, i) => ((n >> i) & 1) === 1)
const base36 = (n: number, width: number) => n.toString(36).padStart(width, '0')

// What a room code looks like today, for the line that turns a pasted word away.
export const ROOM_CODE_SHAPE = `It starts with ${ROOM_CODE} and is ${ROOM_CODE.length + bodyLength(DECOR.length)} letters and digits long.`

export const roomCodeOf = (v: Visit) =>
  ROOM_CODE +
  base36(Math.max(0, STAGE_LADDER.findLastIndex(from => v.level >= from)), 1) +
  DECOR.map(({ slot, options }) => base36(Math.max(0, options.findIndex(option => option.id === v.decor[slot])), 1)).join('') +
  base36(toBits(KEEPSAKE_IDS, v.keepsakes), 2) +
  base36(toBits(FIND_IDS, v.finds), 2)

// A pasted code is someone else's text: it only ever becomes ids from the tables above. `newer`
// is a code from a later version of Code Quest. A `cq1` code has no companion or view of its own,
// so those two fall back to their defaults.
export const readRoomCode = (text: string): Visit | 'newer' | null => {
  const code = text.trim().toLowerCase()
  if (code.length > CODE_MAX || !/^cq[0-9a-z]+$/.test(code)) {
    return null
  }
  const version = code[2]
  if (version !== '1' && version !== '2') {
    return version !== undefined && version >= '3' && version <= '9' ? 'newer' : null
  }
  const slots = version === '1' ? CQ1_SLOTS : DECOR.map(({ slot }) => slot)
  if (code.length !== ROOM_CODE.length + bodyLength(slots.length)) {
    return null
  }
  const at = (from: number, width: number) => parseInt(code.slice(ROOM_CODE.length + from, ROOM_CODE.length + from + width), 36)
  const level = STAGE_LADDER[at(0, 1)]
  if (level === undefined) {
    return null
  }
  const decor = toDecor(
    Object.fromEntries(slots.map((slot, i) => [slot, DECOR.find(entry => entry.slot === slot)?.options[at(1 + i, 1)]?.id])),
  )

  return {
    level,
    decor,
    keepsakes: fromBits(KEEPSAKE_IDS, at(1 + slots.length, 2)),
    finds: fromBits(FIND_IDS, at(3 + slots.length, 2)),
  }
}

// ---------------------------------------------------------------- the Lantern Nook
// The companion's room. Every moving thing is locked to the wall clock: each loop's delay is the
// phase it would have reached had it run since the epoch, and the day's sky runs on a 24-hour
// animation started at the seconds since midnight. A drawing made at any moment picks up exactly
// where the one before it was, so the clock tells the time and a redraw never makes anything jump.

export type Nook = {
  level: number
  now: number
  isWorking: boolean
  mood: Mood
  moodAt: number
  activeAt: number
  tier: number
  keepsakes: readonly Keepsake[]
  isChestReady: boolean
  badges: number
  quests: number
  decor: Decor
  finds: readonly Find[]
  helpers: number
  visitor: VisitorId | null
  /** A question or permission prompt waits on the person: a red mark pulses over the companion. */
  isWaiting?: boolean
  /** The slot's width in px: the picture is drawn for it, and past what the height cap allows the wall runs on to both sides. */
  width?: number
  /** The most px tall it may be drawn, where the panel has less height than the room's own cap. */
  maxPx?: number
  /**
   * What the agent is doing, as a slow state: the caller keys the scene on it, so it changes a few times per turn and
   * never per tool call. `done` is the cheer after an answer; `idle` is today's art, typing included while `isWorking`.
   */
  agent?: 'idle' | 'coding' | 'testing' | 'done'
  /** `/quest calm`: every loop is paused and the companion holds a neutral pose. */
  isCalm?: boolean
  /** When the level last went up: a ring of light leaves the companion once, time-locked to it. */
  levelUpAt?: number
}

// How long the level-up ring is drawn from its start.
export const RING_MS = 1700

// The size the room is drawn at for a slot `slotPx` wide: the canvas's own proportions, capped in height. When the
// cap is what limits it, the picture is wider than the canvas and the wall, the seams, the floor and the string of
// lights run on past both its sides; below the cap nothing of the canvas is cut.
// The px the band counts a row of text or Buttons as, on the surface it is drawn on.
export const bandRowOf = (surface: string) => THEME.band.rowOn[surface] ?? THEME.band.row

export const roomSizeOf = (slotPx: number = THEME.room.width, maxPx: number = THEME.room.maxPx) => {
  const { width: canvasWidth, height: canvasHeight } = THEME.room
  const width = Math.round(slotPx)
  const height = Math.max(1, Math.floor(Math.min(maxPx, (width * canvasHeight) / canvasWidth)))

  return { width, height, span: Math.max(canvasWidth, (width * canvasHeight) / height) }
}

const WALLS: Record<string, string> = {
  ink: '#1A1D29',
  forest: '#17241F',
  plum: '#241926',
  cocoa: '#241D1A',
  navy: '#151E2E',
}

// The room has no desk now, so the desk option tints three things instead and still changes the picture: the shelf, the
// top of the companion's stand and the floor strip.
const DESKS: Record<string, readonly [string, string, string]> = {
  walnut: ['#4E3B31', '#27272A', '#14151D'],
  oak: ['#6E533B', '#33302B', '#1A1815'],
  birch: ['#7D6E59', '#3A3833', '#191917'],
  slate: ['#3A404B', '#2B2E34', '#12151A'],
  cherry: ['#5E322B', '#32262A', '#1A1316'],
}

const LAMP_LIGHT: Record<string, string> = { lava: '#FF7A59', neon: '#FF5FA2' }

// The companion keeps the drawing it always had, with its dots, snippets, ring and mark placed around this anchor (the
// centre of its body and where its feet stand), and is set in the room as one group.
const CX = 124
const BASE = 71
// The spot on its stand where the reference's companion stands. Its body is 38 units wide where the reference's is
// about 44, hence the zoom. While it types, two arms reach from its side onto the keys at the computer's near end.
const COMPANION_AT = [248, 135] as const
const COMPANION_ZOOM = 1.15
const PAWS = [289, 299] as const
const PAW_Y = 138.6
const ARM_FROM = [262, 124] as const

// The string of lights: one bulb for each badge, spread over the string so that the first few are not bunched at one
// end. The bulbs hang at these places (ten on the left of the window, five on its right), and light in this order.
const BULBS = 15
const BULBS_LEFT = 10
const LIT_ORDER = [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7]

// A bulb hangs on the string, so its height is the curve's at its x.
const swagY = (x: number) => {
  const [x0, y0, cx, cy, x1, y1] = x <= 350 ? ([0, 15, 170, 36, 350, 14] as const) : ([350, 14, 530, 35, 720, 15] as const)
  let from = 0
  let to = 1
  for (let i = 0; i < 24; i += 1) {
    const t = (from + to) / 2
    if ((1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t ** 2 * x1 < x) {
      from = t
    } else {
      to = t
    }
  }
  const t = (from + to) / 2

  return (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t ** 2 * y1
}

// Where each body's head starts (the nightcap's band) and how wide it is just under the mouth
// (the scarf), in the body's own 64-unit drawing.
const WEAR: Record<string, readonly [number, number]> = { Egg: [20, 13.3], Sprout: [25, 15.8], Bot: [24, 18.3] }

// A nightcap, worn from midnight to six in the morning: its tip droops left, away from the z's.
const nightcapArt = (band: number) =>
  '<g class="cap">' +
  `<path d="M21 ${band - 1}C21 ${band - 12} 28 ${band - 15} 36 ${band - 13}C30 ${band - 13} 20 ${band - 11} 13 ${band - 4}L16 ${band - 2}` +
  `C22 ${band - 7} 28 ${band - 7} 30 ${band - 4}C36 ${band - 9} 42 ${band - 7} 43 ${band - 1}z" fill="#6C8EE0" stroke="#3E5BA8" stroke-width=".9" stroke-linejoin="round"/>` +
  `<rect x="19.5" y="${band - 2}" width="25" height="4.2" rx="2.1" fill="#EEF2FA" stroke="#B9C3D8" stroke-width=".6"/>` +
  `<circle cx="13.5" cy="${band - 2.5}" r="2.8" fill="#EEF2FA" stroke="#B9C3D8" stroke-width=".6"/>` +
  '</g>'

// A winter scarf under the mouth, its loose end swaying.
const scarfArt = (half: number) =>
  `<g class="scarf"><path d="M${32 + half - 8} 50l1.2 10.5h4.6l.6-10.5z" fill="#B83C33"/>` +
  `<path d="M${32 + half - 6.8} 57.6h4.8" stroke="#F2E6D8" stroke-width="1.1"/>` +
  `<path d="M${32 + half - 6.4} 60.6v1.6M${32 + half - 4.4} 60.6v1.6M${32 + half - 2.4} 60.6v1.6" stroke="#F2E6D8" stroke-width=".7" stroke-linecap="round"/></g>` +
  `<rect x="${32 - half}" y="47.6" width="${half * 2}" height="4.6" rx="2.3" fill="#C8453B"/>` +
  `<path d="M${32 - half + 4} 49.9h${half * 2 - 8}" stroke="#F2E6D8" stroke-width=".8" stroke-dasharray="2.4 2.4" opacity=".8"/>`

const SLEEP_AFTER_MS = 10 * 60 * 1000

const KEYFRAMES =
  '@keyframes spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}' +
  '@keyframes orbit{from{transform:rotate(-180deg)}to{transform:rotate(180deg)}}' +
  '@keyframes counter{from{transform:rotate(180deg)}to{transform:rotate(-180deg)}}' +
  '@keyframes on{from{opacity:0}to{opacity:1}}@keyframes off{from{opacity:1}to{opacity:0}}' +
  '@keyframes bob{0%,100%{transform:none}50%{transform:translateY(-1.5px) scaleY(1.02)}}' +
  '@keyframes hop{0%,100%{transform:none}40%{transform:translateY(-7px) scaleY(1.04)}75%{transform:scale(1.05,.93)}}' +
  '@keyframes blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}' +
  '@keyframes tap{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.5px)}}' +
  '@keyframes scroll{from{transform:translateY(0)}to{transform:translateY(-18px)}}' +
  '@keyframes dots{0%,100%{opacity:.15}40%{opacity:1}}' +
  '@keyframes rise{0%{opacity:0;transform:translate(0,0)}30%{opacity:.9}100%{opacity:0;transform:translate(5px,-10px)}}' +
  '@keyframes pop{0%{opacity:0;transform:scale(.3)}40%{opacity:1;transform:scale(1.15)}100%{opacity:0;transform:scale(.8)}}' +
  '@keyframes drop{0%{opacity:0;transform:translateY(0)}20%{opacity:.9}100%{opacity:0;transform:translateY(8px)}}' +
  '@keyframes snip{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}' +
  // The confetti is drawn whole where it fell; the animation only brings it down from above.
  '@keyframes confetti{from{transform:translateY(-7px)}to{transform:translateY(0)}}' +
  '@keyframes ring{0%{opacity:.9;transform:scale(.4)}100%{opacity:0;transform:scale(2.6)}}' +
  '@keyframes sway{0%,100%{transform:rotate(0)}50%{transform:rotate(3deg)}}' +
  '@keyframes swing{from{transform:rotate(-12deg)}to{transform:rotate(12deg)}}' +
  '@keyframes glow{0%,100%{opacity:1}50%{opacity:.7}}' +
  '@keyframes steam{0%{opacity:0;transform:translateY(2px)}40%{opacity:.4}100%{opacity:0;transform:translateY(-8px)}}' +
  '@keyframes twinkle{0%,100%{opacity:.25}50%{opacity:.95}}' +
  '@keyframes drift{from{transform:translateX(-60px)}to{transform:translateX(150px)}}' +
  '@keyframes wander{0%,100%{transform:translate(0,0);opacity:.2}30%{opacity:1}50%{transform:translate(14px,-6px);opacity:.8}75%{transform:translate(4px,4px);opacity:.3}}' +
  '@keyframes rain{from{transform:translateY(-14px);opacity:0}30%{opacity:.6}to{transform:translateY(40px);opacity:0}}' +
  '@keyframes halo{0%,100%{opacity:.18}50%{opacity:.55}}' +
  '@keyframes flap{0%,100%{transform:rotate(0)}50%{transform:rotate(-8deg)}}@keyframes flapr{0%,100%{transform:rotate(0)}50%{transform:rotate(8deg)}}' +
  '@keyframes led{0%,49%{fill:#FF6B6B}50%,100%{fill:#FFF6B0}}' +
  '@keyframes flicker{0%,100%{transform:scale(1,1)}35%{transform:scale(.9,1.1)}70%{transform:scale(1.06,.94)}}' +
  '@keyframes lava{0%,100%{transform:translateY(0)}50%{transform:translateY(-15px)}}' +
  '@keyframes neon{0%,100%,43%,47%{opacity:1}45%{opacity:.55}}' +
  '@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}' +
  '@keyframes swim{0%,100%{transform:translateX(-4px) scaleX(1)}45%{transform:translateX(4px) scaleX(1)}50%{transform:translateX(4px) scaleX(-1)}95%{transform:translateX(-4px) scaleX(-1)}}' +
  '@keyframes bubble{0%{opacity:0;transform:translateY(0)}20%{opacity:.8}100%{opacity:0;transform:translateY(-9px)}}' +
  '@keyframes tail{0%,100%{transform:rotate(0)}50%{transform:rotate(-16deg)}}' +
  '@keyframes breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.025,1.06)}}' +
  '@keyframes bird{0%{transform:translate(0,0);opacity:0}3%{opacity:1}22%{transform:translate(130px,-12px);opacity:1}23%,100%{opacity:0;transform:translate(130px,-12px)}}' +
  '@keyframes wings{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.3)}}' +
  '@keyframes shoot{0%{transform:translate(0,0);opacity:0}1%{opacity:1}4%{transform:translate(-46px,26px);opacity:0}100%{opacity:0;transform:translate(-46px,26px)}}' +
  // The day, as 24 hours of one animation: 0% is midnight.
  '@keyframes dawn{0%,17%{opacity:0}25%{opacity:1}33%,100%{opacity:0}}' +
  '@keyframes daysky{0%,25%{opacity:0}32%,68%{opacity:1}76%,100%{opacity:0}}' +
  '@keyframes dusk{0%,66%{opacity:0}74%{opacity:1}84%,100%{opacity:0}}' +
  '@keyframes night{0%,20%{opacity:1}28%,72%{opacity:0}82%,100%{opacity:1}}' +
  '@keyframes lit{0%,20%{opacity:1}30%,70%{opacity:.35}80%,100%{opacity:1}}' +
  '@keyframes clouds{0%,18%{opacity:.1}28%,72%{opacity:.7}82%,100%{opacity:.1}}' +
  '@keyframes bulb{0%,100%{opacity:.8}50%{opacity:1}}' +
  '@keyframes cap{0%,24.9%{opacity:1}25%,100%{opacity:0}}' +
  '@keyframes snow{from{transform:translate(0,-8px)}to{transform:translate(4px,66px)}}' +
  // A shower's streak stays a second, slower than the lone shooting star, so it reads as a fall, not a flicker.
  '@keyframes meteor{0%{transform:translate(0,0);opacity:0}2%{opacity:1}12%{transform:translate(-46px,26px);opacity:0}100%{opacity:0;transform:translate(-46px,26px)}}' +
  '@keyframes aurora{0%,100%{transform:translateX(0);opacity:.55}50%{transform:translateX(-12px);opacity:1}}' +
  '@keyframes balloon{0%,100%{transform:translate(0,0)}50%{transform:translate(36px,-5px)}}'

export type FaceName = 'idle' | 'sleep' | 'cheer' | 'sad' | 'work'

export const faceArt = (face: FaceName) => {
  switch (face) {
    case 'cheer':
      return (
        `<path d="M22 37l3.5-3.5 3.5 3.5M35 37l3.5-3.5 3.5 3.5" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>` +
        `<path d="M27 41q5 7 10 0z" fill="${INK}"/><path d="M29.5 43.5q2.5 2 5 0" fill="#F2777A"/>`
      )
    case 'sad':
      return (
        `<path d="M21 32l6-2.5M43 32l-6-2.5" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>` +
        `<ellipse cx="25.5" cy="37" rx="2.4" ry="2.8" fill="${INK}"/><ellipse cx="38.5" cy="37" rx="2.4" ry="2.8" fill="${INK}"/>` +
        `<path d="M28 45q4-3.5 8 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>` +
        '<path class="tear" d="M24 41q-1.6 2.6 0 3.6q1.6-1 0-3.6z" fill="#6EC3FF"/>'
      )
    case 'work':
      return (
        '<g class="e"><ellipse cx="25.5" cy="36" rx="3.6" ry="3.8" fill="#fff"/><ellipse cx="38.5" cy="36" rx="3.6" ry="3.8" fill="#fff"/>' +
        `<circle cx="27" cy="36.6" r="2" fill="${INK}"/><circle cx="40" cy="36.6" r="2" fill="${INK}"/></g>` +
        `<ellipse cx="32" cy="43.5" rx="1.6" ry="1.3" fill="${INK}"/>`
      )
    case 'sleep':
      return (
        `<path d="M22.5 37q3 2 6 0M35.5 37q3 2 6 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>` +
        `<ellipse cx="32" cy="43.5" rx="1.8" ry="1.4" fill="${INK}"/>` +
        '<text class="z" x="47" y="20" font-family="system-ui,sans-serif" font-size="8" font-weight="700" fill="#8AA0C8">z</text>' +
        '<text class="z z2" x="51" y="15" font-family="system-ui,sans-serif" font-size="6" font-weight="700" fill="#8AA0C8">z</text>' +
        '<text class="z z3" x="54" y="11" font-family="system-ui,sans-serif" font-size="5" font-weight="700" fill="#8AA0C8">z</text>'
      )
    default:
      return (
        `<ellipse class="e" cx="25.5" cy="36" rx="2.6" ry="3.4" fill="${INK}"/>` +
        `<ellipse class="e" cx="38.5" cy="36" rx="2.6" ry="3.4" fill="${INK}"/>` +
        '<circle cx="26.4" cy="34.8" r=".9" fill="#fff"/><circle cx="39.4" cy="34.8" r=".9" fill="#fff"/>' +
        `<path d="M28 42q4 3.4 8 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`
      )
  }
}

// Which face shows when, from now on: a mood for a while, then the resting face, then sleep.
type Seg = { face: FaceName; from: number; to: number | null }

// A surface may show the picture before its animations run, or hold it still: the face that is on now must be
// drawn at rest, so only the faces still to come start hidden.
const isShownAtRest = (seg: Seg): boolean => seg.from <= 0 && (seg.to === null || seg.to > 0)

const timelineOf = (n: Nook): Seg[] => {
  const segs: Seg[] = []
  let at = -10
  const push = (face: FaceName, until: number | null) => {
    if (until === null || until > at) {
      segs.push({ face, from: at, to: until })
      at = until ?? at
    }
  }
  const since = (n.now - n.moodAt) / 1000
  if (n.mood !== 'idle') {
    const lasts = n.isWorking ? { cheer: 3, sad: 8 } : { cheer: 6, sad: 90 }
    push(n.mood, lasts[n.mood] - since)
  }
  if (n.isWorking) {
    push('work', null)
  } else {
    push('idle', (n.activeAt + SLEEP_AFTER_MS - n.now) / 1000)
    push('sleep', null)
  }

  return segs
}

type Lock = (period: number, shift?: number) => string

// ---------------------------------------------------------------- the shared sky
// Everyone's window shows the same sky on the same date: the real moon, the real meteor showers,
// and now and then a comet, the northern lights, a rainbow or a balloon picked from the date.

const SYNODIC_DAYS = 29.530588853
const A_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14)
const DAY_MS = 86_400_000

// 0 is a new moon, 0.5 a full one; the mean month, so within a day of the real one.
export const moonPhase = (ms: number) => ((((ms - A_NEW_MOON) / DAY_MS / SYNODIC_DAYS) % 1) + 1) % 1

// The peak nights of the yearly showers, as [month, first day, last day, name].
const SHOWERS: ReadonlyArray<readonly [number, number, number, string]> = [
  [0, 3, 4, 'Quadrantids'],
  [3, 22, 23, 'Lyrids'],
  [7, 12, 13, 'Perseids'],
  [9, 21, 22, 'Orionids'],
  [10, 17, 18, 'Leonids'],
  [11, 13, 14, 'Geminids'],
]

export type SkyEventId = 'meteors' | 'fullmoon' | 'comet' | 'aurora' | 'rainbow' | 'balloon'
// `label` is for the card and the summary; `short` fits beside the level in the band; `stamp` and
// `name` are its page in the sky book, one per shower.
export type SkyEvent = { id: SkyEventId; label: string; short: string; isNight: boolean; stamp: string; name: string }

const RARE: readonly SkyEvent[] = [
  { id: 'comet', label: 'A comet tonight', short: 'Comet tonight', isNight: true, stamp: 'comet', name: 'Comet' },
  { id: 'aurora', label: 'Northern lights tonight', short: 'Northern lights', isNight: true, stamp: 'aurora', name: 'Northern lights' },
  { id: 'rainbow', label: 'A rainbow today', short: 'Rainbow', isNight: false, stamp: 'rainbow', name: 'Rainbow' },
  { id: 'balloon', label: 'A balloon drifting by today', short: 'Balloon', isNight: false, stamp: 'balloon', name: 'Balloon' },
]
// About one day in three brings one of the rare sights.
const RARE_EVERY = 3

// One number for a local date and a purpose: FNV-1a with a final mix, so neighbouring dates land
// far apart and everyone gets the same number on the same date.
const daySeed = (salt: string, d: Date) => {
  let seed = 2166136261
  for (const ch of `${salt} ${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`) {
    seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619)
  }
  seed = Math.imul(seed ^ (seed >>> 16), 2246822507)
  seed = Math.imul(seed ^ (seed >>> 13), 3266489909)

  return (seed ^ (seed >>> 16)) >>> 0
}

export const skyEventOf = (ms: number): SkyEvent | null => {
  const d = new Date(ms)
  const shower = SHOWERS.find(([month, from, to]) => d.getMonth() === month && d.getDate() >= from && d.getDate() <= to)
  if (shower !== undefined) {
    const name = shower[3]

    return { id: 'meteors', label: `${name} meteor shower tonight`, short: `${name} tonight`, isNight: true, stamp: name.toLowerCase(), name }
  }
  const dawn = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const dusk = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
  if (moonPhase(dawn) < 0.5 && moonPhase(dusk) >= 0.5) {
    return { id: 'fullmoon', label: 'Full moon tonight', short: 'Full moon', isNight: true, stamp: 'fullmoon', name: 'Full moon' }
  }
  const seed = daySeed('sky', d)
  if (seed % RARE_EVERY !== 0) {
    return null
  }

  return RARE[Math.floor(seed / RARE_EVERY) % RARE.length] ?? null
}

// What the band names today: a daytime sight is gone by evening, a night one is worth a look later
// so it stays all day. The sky book stamps exactly what the band named.
export const skyShownAt = (ms: number) => {
  const sky = skyEventOf(ms)

  return sky !== null && (sky.isNight || new Date(ms).getHours() < 19) ? sky : null
}

// About two days a week someone stops on the window sill all day, the same one for everyone.
export type VisitorId = 'robin' | 'snail' | 'hedgehog' | 'butterfly'
export const VISITORS: ReadonlyArray<{ id: VisitorId; name: string }> = [
  { id: 'robin', name: 'Robin' },
  { id: 'snail', name: 'Snail' },
  { id: 'hedgehog', name: 'Hedgehog' },
  { id: 'butterfly', name: 'Butterfly' },
]
const VISIT_DAYS_A_WEEK = 2

export const visitorOf = (ms: number) => {
  const seed = daySeed('visitor', new Date(ms))

  return seed % 7 < VISIT_DAYS_A_WEEK ? (VISITORS[Math.floor(seed / 7) % VISITORS.length] ?? null) : null
}

// The sky book: every shower, the full moon, the rare sights and the sill's visitors.
export const SIGHTINGS: ReadonlyArray<{ id: string; name: string }> = [
  ...SHOWERS.map(([, , , name]) => ({ id: name.toLowerCase(), name })),
  { id: 'fullmoon', name: 'Full moon' },
  ...RARE.map(event => ({ id: event.stamp, name: event.name })),
  ...VISITORS,
]

export const toSightings = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((id, i): id is string => SIGHTINGS.some(item => item.id === id) && raw.indexOf(id) === i) : []

// What a turn at this moment would stamp.
export const sightingsAt = (ms: number) =>
  [skyShownAt(ms)?.stamp, visitorOf(ms)?.id].filter((id): id is string => id !== undefined)

// The moon as it is tonight: the lit part over a faint whole disc, waxing on the right.
const moonArt = (phase: number) => {
  const rx = 8.9
  const ry = 5.5
  const inner = (rx * Math.abs(Math.cos(2 * Math.PI * phase))).toFixed(2)
  const isCrescent = phase < 0.25 || phase > 0.75
  const lit = `<path d="M0 ${-ry}A${rx} ${ry} 0 0 1 0 ${ry}A${inner} ${ry} 0 0 ${isCrescent ? 0 : 1} 0 ${-ry}z" fill="#FFEFB8"/>`
  // A warm halo whatever the phase, so the moon glows and never reads as a grey disc.
  const near = Math.abs(phase - 0.5) < 0.2
  const glow =
    '<radialGradient id="mh"><stop offset="0" stop-color="#FFE9A8" stop-opacity=".5"/><stop offset="1" stop-color="#FFE9A8" stop-opacity="0"/></radialGradient>' +
    `<ellipse rx="${near ? 24 : 19}" ry="${near ? 15 : 12}" fill="url(#mh)"/>`

  return (
    glow +
    `<ellipse rx="${rx}" ry="${ry}" fill="#4A5675" opacity=".7"/>` +
    (phase < 0.5 ? lit : `<g transform="scale(-1 1)">${lit}</g>`)
  )
}

const eventArt = (event: SkyEvent | null, lock: Lock) => {
  switch (event?.id) {
    case 'meteors':
      return (
        '<g class="night">' +
        [[248, 14], [284, 12], [318, 20], [266, 24], [302, 28]]
          .map(
            ([x, y], i) =>
              `<path d="M${x} ${y}l10-6" stroke="#FFF6D8" stroke-width="1.1" stroke-linecap="round" style="animation:meteor 9s ease-out ${lock(9, i * 1.8)} infinite"/>`,
          )
          .join('') +
        '</g>'
      )
    case 'comet':
      return (
        '<g class="night">' +
        '<linearGradient id="ct" gradientUnits="userSpaceOnUse" x1="298" y1="25" x2="258" y2="12"><stop offset="0" stop-color="#FFF8E0" stop-opacity=".9"/><stop offset="1" stop-color="#FFF8E0" stop-opacity="0"/></linearGradient>' +
        '<path d="M298 23.6L258 12l39 13.4z" fill="url(#ct)"/><path d="M298 24.6L262 18l35.6 7.4z" fill="url(#ct)" opacity=".5"/>' +
        '<circle cx="298" cy="24.6" r="3.6" fill="#FFF8E0" opacity=".22"/><circle class="star" cx="298" cy="24.6" r="1.5" fill="#FFFBEA"/>' +
        '</g>'
      )
    case 'aurora':
      return (
        '<g class="night"><g opacity=".6"><g class="aurora">' +
        '<path d="M200 22q14-9 28 0t28 0 28 0 28 0 28 0 28 0" fill="none" stroke="#5FE0B0" stroke-width="4" stroke-linecap="round" opacity=".7"/>' +
        '<path d="M200 31q14-6 28 0t28 0 28 0 28 0 28 0 28 0" fill="none" stroke="#7FC8E8" stroke-width="3" stroke-linecap="round" opacity=".45"/>' +
        '<path d="M200 15q14-5 28 0t28 0 28 0 28 0 28 0 28 0" fill="none" stroke="#B48CE0" stroke-width="2" stroke-linecap="round" opacity=".35"/>' +
        '</g></g></g>'
      )
    case 'rainbow':
      return (
        '<g class="daysky"><g opacity=".5">' +
        ['#E86A5C', '#F0A24E', '#F2D46B', '#7BC47F', '#6AA8E0', '#9A7FD1']
          .map((color, i) => {
            const r = 46 - i * 3

            return `<path d="M${276 - r} 72a${r} ${r} 0 0 1 ${2 * r} 0" fill="none" stroke="${color}" stroke-width="3.2"/>`
          })
          .join('') +
        '</g></g>'
      )
    case 'balloon':
      return (
        '<g class="daysky"><g class="balloon">' +
        '<path d="M246 18c-4.4 0-6.6 3.2-6.6 6.4 0 3.4 3.4 5.6 5.4 7.4h2.4c2-1.8 5.4-4 5.4-7.4 0-3.2-2.2-6.4-6.6-6.4z" fill="#E5655A"/>' +
        '<path d="M246 18c-1.6 1.4-2.4 3.8-2.4 6.4 0 3.2 1.2 5.4 2.4 7.4 1.2-2 2.4-4.2 2.4-7.4 0-2.6-.8-5-2.4-6.4z" fill="#FFCF70"/>' +
        '<path d="M244.8 31.8l.6 2.4M247.2 31.8l-.6 2.4" stroke="#5B4233" stroke-width=".5"/>' +
        '<rect x="244.9" y="34" width="2.2" height="1.8" rx=".4" fill="#7A5236"/>' +
        '</g></g>'
      )
    default:
      return ''
  }
}

// The window's own drawing units: the sky and the land are made in this 112 x 60 box, and the room puts it into its
// glass, scaled evenly to the glass's height so the sun, the moon and the sights stay round.
const PANE = { x: 214, y: 10, w: 112, h: 60 }
const GLASS = { x: 382, y: 28, w: 144, h: 98 }
const PANE_ZOOM = GLASS.h / PANE.h

const skyArt = (tier: number, isRaining: boolean, rainEnds: number, lock: Lock, isWinter: boolean, now: number, view: string) => {
  const layer = (id: string, top: string, bottom: string, cls: string) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>` +
    `<rect class="${cls}" x="${PANE.x}" y="${PANE.y}" width="${PANE.w}" height="${PANE.h}" fill="url(#${id})"/>`
  const stars = [
    [228, 18, 1.1, 0],
    [246, 30, 0.8, 1.6],
    [258, 14, 0.9, 3.1],
    [284, 24, 1, 0.8],
    [300, 34, 0.8, 2.3],
    [318, 16, 1, 4],
  ]
    .map(([x, y, r, shift]) => `<circle class="star" style="animation-delay:${lock(5, shift)}" cx="${x}" cy="${y}" r="${r}" fill="#F4E9C8"/>`)
    .join('')
  const flies =
    tier >= 7
      ? '<circle class="fly" cx="250" cy="52" r="1.3" fill="#FFD66B"/><circle class="fly fly2" cx="292" cy="46" r="1.2" fill="#FFD66B"/>'
      : ''
  const rain = isRaining
    ? `<g style="animation:off 2s ${rainEnds.toFixed(1)}s forwards">` +
      [222, 240, 262, 280, 300, 318]
        .map((x, i) => `<path class="rain r${(i % 3) + 1}" d="M${x} 10l-2 7" stroke="#9FC4E8" stroke-width="1.1" stroke-linecap="round"/>`)
        .join('') +
      '</g>'
    : ''
  // The snow that sits on the hills' peaks belongs to the hills; every view gets the flakes.
  const snow = isWinter
    ? (view === DEFAULT_VIEW
        ? [[224, 47], [242, 41], [261, 45], [283, 47], [303, 50], [326, 51]]
            .map(([x, y]) => `<path d="M${(x ?? 0) - 3.5} ${(y ?? 0) + 3}L${x} ${y}l3.5 3q-1.7 1-3.5 0-1.8 1-3.5 0z" fill="#E8EEF7"/>`)
            .join('')
        : '') +
      [0.9, 0.6, 1.1, 0.7, 0.9, 0.6, 1, 0.7, 0.9, 0.6, 1.1, 0.7]
        .map((r, i) => {
          const seconds = 9 + ((i * 7) % 6)

          return `<circle cx="${220 + i * 9}" cy="8" r="${r}" fill="#FFFFFF" opacity=".75" style="animation:snow ${seconds}s linear ${lock(seconds, i * 1.7)} infinite"/>`
        })
        .join('')
    : ''

  return (
    `<clipPath id="pane"><rect x="${GLASS.x}" y="${GLASS.y}" width="${GLASS.w}" height="${GLASS.h}" rx="3"/></clipPath>` +
    '<g clip-path="url(#pane)">' +
    `<g transform="translate(${GLASS.x + GLASS.w / 2} ${GLASS.y + GLASS.h / 2}) scale(${PANE_ZOOM.toFixed(4)}) translate(${-(PANE.x + PANE.w / 2)} ${-(PANE.y + PANE.h / 2)})">` +
    layer('sn', '#0F1526', '#24304D', '') +
    layer('sa', '#3B3A5A', '#D99577', 'dawn') +
    layer('sd', '#46617F', '#8DA5BA', 'daysky') +
    layer('su', '#3A2D4F', '#D0845E', 'dusk') +
    `<g class="night">${stars}<path class="shoot" d="M312 14l10-6" stroke="#FFF6D8" stroke-width="1.2" stroke-linecap="round"/></g>` +
    // Sun and moon on one wheel turning once a day, pivot under the hills; each counter-turns to stay upright.
    '<g transform="translate(270 104) scale(.62 1)"><g class="orbit">' +
    '<g transform="translate(0 -86)"><g class="counter"><ellipse rx="9.7" ry="6" fill="#FFE29A"/><ellipse rx="15" ry="9.3" fill="#FFE29A" opacity=".18"/></g></g>' +
    `<g transform="translate(0 86)"><g class="counter">${moonArt(moonPhase(now))}</g></g>` +
    '</g></g>' +
    eventArt(skyEventOf(now), lock) +
    '<g class="clouds"><g class="cloud"><ellipse cx="236" cy="24" rx="12" ry="4" fill="#DDE6EE" opacity=".6"/><ellipse cx="244" cy="21" rx="7" ry="4" fill="#DDE6EE" opacity=".6"/></g>' +
    '<g class="cloud cloud2"><ellipse cx="226" cy="36" rx="9" ry="3" fill="#DDE6EE" opacity=".45"/></g></g>' +
    '<g class="daysky"><g class="bird"><g class="wings"><path d="M200 34l4 2 4-2M206 30l3 1.5 3-1.5" fill="none" stroke="#2B3140" stroke-width="1.1" stroke-linecap="round"/></g></g></g>' +
    landscapeArt(view, lock) +
    snow +
    `<g class="night">${flies}</g>` +
    rain +
    '</g></g>'
  )
}

// The art below keeps the coordinates it was made in. A thing is put in the room by naming the point of its art that
// stands on the spot, the spot, and how much bigger it is drawn.
const placed = (art: string, anchor: readonly [number, number], at: readonly [number, number], zoom = 1) =>
  art === '' ? '' : `<g transform="translate(${at[0]} ${at[1]}) scale(${zoom}) translate(${-anchor[0]} ${-anchor[1]})">${art}</g>`

const flowersArt = (quests: number, lock: Lock) =>
  [232, 252, 272]
    .map((x, i) =>
      i < quests
        ? `<g class="sway" style="animation-delay:${lock(8.5, i * 2.1)}"><path d="M${x} 70v-7" stroke="#5E9A6A" stroke-width="1.4"/>` +
          `<circle cx="${x}" cy="61" r="3.6" fill="${['#F4A6A0', '#FFD66B', '#C7A6F4'][i] ?? '#F4A6A0'}"/><circle cx="${x}" cy="61" r="1.3" fill="#FFF1C2"/></g>`
        : `<path d="M${x} 70v-4" stroke="#5E7A5F" stroke-width="1.3"/><ellipse cx="${x}" cy="65.5" rx="1.6" ry="2.2" fill="#5E7A5F"/>`,
    )
    .join('')

// A little helper bot for each agent at work, on the floor in front of the laptop and the window, so none of them
// stands across the sill.
const HELPERS = [
  [238, '#B9C6E4', '#6C7FA8'],
  [262, '#E6CDB8', '#A27C62'],
  [286, '#C3E2BE', '#6E9A68'],
] as const
const HELPER_FOOT = 81
export const MAX_HELPERS = HELPERS.length

const helpersArt = (count: number, lock: Lock) =>
  HELPERS.slice(0, count)
    .map(([x, body, line], i) => {
      const y = HELPER_FOOT

      return (
        `<ellipse cx="${x}" cy="${y + 0.4}" rx="5" ry="1" fill="#000" opacity=".3"/>` +
        `<g class="helper" style="animation-delay:${lock(2.4, i * 0.8)}">` +
        `<rect x="${x - 4}" y="${y - 2.6}" width="3" height="2.6" rx="1" fill="#4A5266"/><rect x="${x + 1}" y="${y - 2.6}" width="3" height="2.6" rx="1" fill="#4A5266"/>` +
        `<path d="M${x} ${y - 11.8}v-2.6" stroke="${line}" stroke-width=".8"/><circle class="led2" cx="${x}" cy="${y - 15}" r="1.1" fill="#7FE0C8"/>` +
        `<rect x="${x - 5}" y="${y - 12}" width="10" height="9.8" rx="3" fill="${body}" stroke="${line}" stroke-width=".8"/>` +
        `<rect x="${x - 3.4}" y="${y - 9.8}" width="6.8" height="4" rx="1.6" fill="#27304A"/>` +
        `<circle cx="${x - 1.6}" cy="${y - 7.8}" r=".8" fill="#7FE0C8"/><circle cx="${x + 1.6}" cy="${y - 7.8}" r=".8" fill="#7FE0C8"/></g>`
      )
    })
    .join('')

// The day's visitor sits on the right of the sill, between the third flower and the pet, its
// feet on the sill's top at y 70.
const visitorArt = (id: VisitorId | null) => {
  switch (id) {
    case 'robin':
      return (
        '<g class="visitor">' +
        '<path d="M286.6 66.4l-3.2 1.6 3.2.6z" fill="#5E4636"/>' +
        '<ellipse cx="290.6" cy="66.2" rx="4.4" ry="3.3" fill="#7A5A44"/><ellipse cx="292.5" cy="66.8" rx="2.4" ry="2.2" fill="#E2703A"/>' +
        '<circle cx="294" cy="62.8" r="2.4" fill="#7A5A44"/><circle cx="294.7" cy="62.4" r=".5" fill="#1B1A22"/>' +
        '<path d="M296.2 62.7l1.8.5-1.8.5z" fill="#E8B04A"/>' +
        '<path d="M289.6 69.3v.8M291.6 69.3v.8" stroke="#5E4636" stroke-width=".6"/></g>'
      )
    case 'snail':
      return (
        '<g class="creep">' +
        '<path d="M284.6 70q0-2.2 2.4-2.2h8.4q1.8 0 2.4-1.8l.7 1.3q-.6 2.7-3 2.7z" fill="#C8C59A"/>' +
        '<path d="M296.8 66.4l.6-2.6M297.8 66.8l1.6-2" stroke="#C8C59A" stroke-width=".6" stroke-linecap="round"/>' +
        '<circle cx="290.2" cy="65.6" r="3.8" fill="#C98B4E" stroke="#8A5A2E" stroke-width=".7"/>' +
        '<path d="M290.2 65.6m-1.7 0a1.7 1.7 0 1 0 1.7-1.7a2.8 2.8 0 0 1 2.6 2.4" fill="none" stroke="#8A5A2E" stroke-width=".6"/></g>'
      )
    case 'hedgehog':
      return (
        '<g class="visitor">' +
        '<path d="M284.2 70q0-6.6 7-6.9 5.4.2 6.4 4.6l-1.2 2.3z" fill="#6B5444"/>' +
        '<path d="M286.4 66.4l-1.4-1.4M289 64.6l-.8-1.8M292 64.2l.2-1.9M294.8 65.2l1-1.6" stroke="#4A3A2E" stroke-width=".8" stroke-linecap="round"/>' +
        '<path d="M295.2 67q2.8.3 3.4 2.6l-2.8.4z" fill="#D9B89A"/>' +
        '<circle cx="298.6" cy="69.4" r=".6" fill="#1B1A22"/><circle cx="296.3" cy="67.8" r=".45" fill="#1B1A22"/></g>'
      )
    case 'butterfly':
      return (
        '<g class="hover">' +
        '<g class="flutter fl"><path d="M292 63q-5.2-5-6.4-1 0 2.6 6.4 1.6z" fill="#F4A6C8"/><path d="M292 63.6q-3.8 3.6-1.4 4.4 1.4 0 1.4-4z" fill="#F7C6DC"/></g>' +
        '<g class="flutter fr"><path d="M292 63q5.2-5 6.4-1 0 2.6-6.4 1.6z" fill="#9FD3F4"/><path d="M292 63.6q3.8 3.6 1.4 4.4-1.4 0-1.4-4z" fill="#C6E5F7"/></g>' +
        '<rect x="291.6" y="60.8" width=".8" height="5.4" rx=".4" fill="#3A3048"/>' +
        '<path d="M291.8 61l-1-1.6M292.2 61l1-1.6" stroke="#3A3048" stroke-width=".4" stroke-linecap="round"/></g>' +
        '<ellipse cx="292" cy="70.2" rx="3" ry=".6" fill="#000" opacity=".2"/>'
      )
    default:
      return ''
  }
}

const petArt = (pet: string) => {
  if (pet === 'fish') {
    return placed(
      '<ellipse cx="312" cy="70" rx="7" ry="1.4" fill="#000" opacity=".25"/>' +
        '<circle cx="312" cy="62" r="8" fill="#67C5B8" fill-opacity=".22" stroke="#9FD9D0" stroke-width="1"/>' +
        '<path d="M305 59h14" stroke="#9FD9D0" stroke-width=".8" opacity=".7"/>' +
        '<g class="fish"><ellipse cx="312" cy="63.5" rx="3.2" ry="2" fill="#FF9A4A"/><path d="M308.8 63.5l-2.4-2v4z" fill="#FF9A4A"/></g>' +
        '<circle class="bubble" cx="315" cy="60" r=".9" fill="#DDF6F2"/><circle class="bubble b2" cx="310" cy="61" r=".7" fill="#DDF6F2"/>',
      [312, 70],
      [498, 128],
      1.5,
    )
  }
  if (pet === 'cat') {
    return (
      '<g transform="translate(482 112)">' +
      '<g class="tail"><path d="M26 12 Q32 9 30 5" stroke="#E8925C" stroke-width="2.6" fill="none" stroke-linecap="round"/></g>' +
      '<g class="purr"><ellipse cx="15" cy="12" rx="12" ry="7" fill="#E8925C"/></g>' +
      '<circle cx="7" cy="9.5" r="6" fill="#F29E6B"/>' +
      '<polygon points="2.5,5 4.5,0.5 8,5" fill="#E8925C"/><polygon points="7,5 10,0.5 12,5" fill="#E8925C"/>' +
      '</g>'
    )
  }

  return ''
}

// The floor lamp stands at one spot, and each light is a variant of it; every one throws its glow down the same cone, in
// its own colour. The wide cone is the light, so a light that is lower than the lamp lowers its cone with it.
const lampArt = (lamp: string) => {
  const light = LAMP_LIGHT[lamp] ?? '#F5B041'
  const cone = (drop = 0) =>
    `<radialGradient id="lg" cx="50%" cy="15%" r="68%"><stop offset="0" stop-color="${light}" stop-opacity=".38"/>` +
    `<stop offset=".58" stop-color="${lamp === 'lava' || lamp === 'neon' ? light : '#E8925C'}" stop-opacity=".14"/>` +
    `<stop offset="1" stop-color="${light}" stop-opacity="0"/></radialGradient>` +
    `<g class="lit"><polygon points="78,${90 + drop} 40,${140 + drop} 128,${140 + drop} 94,${90 + drop}" fill="url(#lg)"/></g>`
  switch (lamp) {
    case 'candle':
      return (
        cone(14) +
        '<ellipse cx="72" cy="137" rx="9" ry="2" fill="#B9874B"/><rect x="67.5" y="115" width="9" height="22" rx="1.8" fill="#F1E6CF"/>' +
        `<path d="M72 115v-3" stroke="${INK}" stroke-width=".9"/>` +
        '<g transform="translate(72 112.5) scale(1.6)"><path class="flame" d="M0 0c-2.6-2.4-2.4-5.6 0-8.6 2.4 3 2.6 6.2 0 8.6z" fill="#FFB454"/></g>'
      )
    case 'lava':
      return (
        cone() +
        placed(
          '<path d="M37 76l2-6h10l2 6z" fill="#2B3140"/><path d="M39 70l2.6-25h4.8L49 70z" fill="#3B1E4A" stroke="#5A3A6A" stroke-width=".8"/>' +
            '<path d="M41 45h6l-.6-3h-4.8z" fill="#2B3140"/>' +
            '<g class="blob"><ellipse cx="44" cy="64" rx="2.8" ry="3.4" fill="#FF7A59"/></g>' +
            '<g class="blob blob2"><ellipse cx="43" cy="60" rx="1.9" ry="2.3" fill="#FF9A6A"/></g>',
          [44, 76],
          [72, 137],
          1.7,
        )
      )
    case 'paper':
      return (
        cone() +
        '<path d="M72 16V75" stroke="#3B3654" stroke-width=".8"/>' +
        '<g class="lantern"><ellipse cx="72" cy="88" rx="12" ry="13" fill="#F4C26B"/>' +
        '<path d="M64.5 77q-3.5 11 0 22M72 75v26M79.5 77q3.5 11 0 22" stroke="#D99A3E" stroke-width=".8" fill="none"/>' +
        '<rect x="67.5" y="73" width="9" height="3" rx="1" fill="#8A5A2B"/><rect x="67.5" y="100" width="9" height="3" rx="1" fill="#8A5A2B"/></g>'
      )
    case 'neon':
      return (
        cone() +
        '<g class="neon">' +
        '<text x="72" y="108" text-anchor="middle" font-family="ui-monospace,monospace" font-size="24" font-weight="700" fill="none" stroke="#FF5FA2" stroke-width="5" opacity=".25">&lt;/&gt;</text>' +
        '<text x="72" y="108" text-anchor="middle" font-family="ui-monospace,monospace" font-size="24" font-weight="700" fill="none" stroke="#FF9BC8" stroke-width="1.5">&lt;/&gt;</text>' +
        '</g>'
      )
    default:
      return (
        cone() +
        '<path d="M72 136 L82 104 L86 90" fill="none" stroke="#B88A58" stroke-width="2.8" stroke-linecap="round"/>' +
        '<ellipse cx="72" cy="137" rx="12" ry="3" fill="#9A7045"/><path d="M77 82 H95 L101 93 H71 Z" fill="#E8B974"/>'
      )
  }
}

const mugArt = (mug: string, tier: number) => {
  const steam = (x: number) =>
    tier >= 1
      ? `<path class="steam" d="M${x} 58c-2-3 2-4 0-8" fill="none" stroke="#E6E1D6" stroke-width="1.2" stroke-linecap="round"/>` +
        `<path class="steam steam2" d="M${x + 5} 58c-2-3 2-4 0-8" fill="none" stroke="#E6E1D6" stroke-width="1.2" stroke-linecap="round"/>`
      : ''
  switch (mug) {
    case 'tea':
      return (
        '<ellipse cx="71" cy="76" rx="8.5" ry="1.8" fill="#C9A66B"/>' +
        '<path d="M66 61h10c0 3-2.2 5-2.2 7s2 4 1.2 7h-8c-.8-3 1.2-5 1.2-7s-2.2-4-2.2-7z" fill="#B5482A" stroke="#E9D7C0" stroke-width=".7" stroke-opacity=".7"/>' +
        '<path d="M66.4 62.4h9.2" stroke="#E9A56A" stroke-width="1.2" opacity=".8"/><path d="M68 64q-.6 2 .8 4" stroke="#fff" stroke-width=".7" opacity=".5" fill="none"/>' +
        steam(69)
      )
    case 'cocoa':
      return (
        '<path d="M63 63h16v11a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2z" fill="#8A5A44"/><path d="M79 65h2.5a3 3 0 0 1 0 6H79" fill="none" stroke="#8A5A44" stroke-width="1.8"/>' +
        '<rect x="65" y="60.5" width="4" height="3.2" rx="1" fill="#FFF7EE"/><rect x="69.5" y="59.8" width="4" height="3.4" rx="1" fill="#FFE9F0"/><rect x="74" y="60.6" width="3.6" height="3" rx="1" fill="#FFF7EE"/>' +
        steam(67)
      )
    case 'boba':
      return (
        '<path d="M73.5 49l-2 12" stroke="#FF8FA3" stroke-width="2.2" stroke-linecap="round"/>' +
        '<path d="M64.5 60h13l-1.6 16h-9.8z" fill="#E8C9A6" fill-opacity=".9"/><path d="M64 58.5q7.5-4 14 0v1.5h-14z" fill="#F4F0EA" opacity=".8"/>' +
        [67.5, 70.5, 73.5, 69, 72].map((x, i) => `<circle cx="${x}" cy="${i < 3 ? 73.5 : 71}" r="1.3" fill="#3A2418"/>`).join('')
      )
    default:
      return (
        '<path d="M64 64h11v10a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2z" fill="#C4694E"/><path d="M75 66h2.5a2.5 2.5 0 0 1 0 6H75" fill="none" stroke="#C4694E" stroke-width="1.6"/>' +
        steam(67)
      )
  }
}

const plantArt = (plant: string) => {
  const pot = '<path d="M344 64h20l-2.5 12h-15z" fill="#A65F45"/><rect x="342" y="62" width="24" height="4" rx="1.5" fill="#B8704F"/>'
  const stands = (art: string) => placed(art, [354, 76], [627, 139])
  switch (plant) {
    case 'succulent':
      return stands(
        pot +
        '<g class="sway">' +
        [-50, -25, 0, 25, 50].map(a => `<path d="M354 62l-3-10 3-3 3 3z" fill="#8DC596" transform="rotate(${a} 354 62)"/>`).join('') +
        '<path d="M354 62l-2-7 2-2 2 2z" fill="#B5E3BC"/></g>'
      )
    case 'cactus':
      return stands(
        pot +
        '<g class="sway"><rect x="350" y="42" width="8" height="21" rx="4" fill="#5FA36C"/>' +
        '<path d="M350 52h-3a2 2 0 0 1-2-2v-4" stroke="#5FA36C" stroke-width="3.4" fill="none" stroke-linecap="round"/>' +
        '<path d="M358 49h3a2 2 0 0 0 2-2v-3" stroke="#5FA36C" stroke-width="3.4" fill="none" stroke-linecap="round"/>' +
        '<circle cx="354" cy="41" r="2.6" fill="#F4A6C8"/></g>'
      )
    case 'monstera':
      return stands(
        pot +
        '<g class="sway"><path d="M354 62c-2-8-6-12-6-18M354 62c2-8 6-12 7-20" stroke="#3F7A4C" stroke-width="1.4" fill="none"/>' +
        '<path d="M348 44c-9-1-12-9-8-14 5 0 10 5 8 14z" fill="#4E9A5E"/><path d="M361 42c8-3 10-11 5-15-5 1-9 7-5 15z" fill="#5FAE6E"/>' +
        '<path d="M343 36l3 2M345 33l3 3M364 33l-3 3M366 36l-3 2" stroke="#16181F" stroke-width="1.2"/></g>'
      )
    case 'bonsai':
      return stands(
        pot +
        '<g class="sway"><path d="M354 62c0-8-4-12 0-18" stroke="#6B4A33" stroke-width="2.4" fill="none"/>' +
        '<ellipse cx="350" cy="44" rx="9" ry="5" fill="#5E9A6A"/><ellipse cx="360" cy="40" rx="8" ry="4.6" fill="#7FB685"/><ellipse cx="354" cy="35" rx="6" ry="3.6" fill="#8DC596"/></g>'
      )
    default:
      return (
        '<g transform="translate(615 108)"><g class="sway"><path d="M12 12 C12 6 18 4 21 7 C19 10 15 12 12 12 Z" fill="#22C55E"/>' +
        '<path d="M12 12 C12 6 6 4 3 7 C5 10 9 12 12 12 Z" fill="#4ADE80"/></g>' +
        '<polygon points="4,18 20,18 18,31 6,31" fill="#B45B3E"/></g>'
      )
  }
}

const TEST_ROW_WIDTH = [0.7, 0.5, 0.6]

type Agent = NonNullable<Nook['agent']>

// A screen's picture: test rows while the tests run, code scrolling while the companion works, a dim glow otherwise.
const screenArt = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  isWorking: boolean,
  ink: readonly string[],
  agent: Agent = 'idle',
) => {
  if (agent === 'testing') {
    // Two rows passed, one still running. Static, so the screen is complete at the first frame.
    const pitch = Math.min(5.2, (h - 6) / 2)
    const rows = [0, 1, 2]
      .map(i => {
        const isPassed = i < 2
        const top = y + 3 + i * pitch

        return (
          (isPassed
            ? `<path d="M${x + 2.4} ${top + 1.2}l1.4 1.5 2.6-3" fill="none" stroke="#4ADE80" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>`
            : `<circle cx="${x + 4}" cy="${top + 1.2}" r="1.3" fill="#F5B041"/>`) +
          `<rect x="${x + 8}" y="${top}" width="${((w - 12) * (TEST_ROW_WIDTH[i] ?? 0.6)).toFixed(1)}" height="2" rx="1" fill="${isPassed ? '#9BE8B4' : '#F5C26B'}"/>`
        )
      })
      .join('')

    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="#0F2A1E"/>${rows}`
  }
  const lines = Array.from({ length: 6 }, (_, i) => {
    const width = [0.55, 0.8, 0.4, 0.7, 0.5, 0.65][i] ?? 0.5
    const indent = [0, 3, 3, 6, 3, 0][i] ?? 0

    return `<rect x="${x + 2 + indent}" y="${y + 3 + i * 6}" width="${((w - 6 - indent) * width).toFixed(1)}" height="2" rx="1" fill="${ink[i % ink.length] ?? '#67C5B8'}"/>`
  }).join('')

  return (
    `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5"/></clipPath>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${agent === 'coding' ? '#0E2C38' : '#0D1117'}"/>` +
    `<g clip-path="url(#${id})"><g class="${isWorking ? 'code' : 'idlecode'}">${lines}${isWorking ? lines.replace(/y="([\d.]+)"/g, (_, v: string) => `y="${(Number(v) + 18).toFixed(1)}"`) : ''}</g></g>`
  )
}

const halo = (isWorking: boolean, cx: number, cy: number, color: string) =>
  isWorking
    ? `<radialGradient id="h${color.slice(1)}"><stop offset="0" stop-color="${color}" stop-opacity=".6"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>` +
      `<g opacity=".45"><ellipse class="glow" cx="${cx}" cy="${cy}" rx="32" ry="20" fill="url(#h${color.slice(1)})"/></g>`
    : ''

const CODE_INK = ['#67C5B8', '#E09F4B', '#C7A6F4']

// The computers other than the laptop, in the coordinates they were made in: each stands at x 178 with its foot at y 76.
const computerBody = (computer: string, isWorking: boolean, agent: Agent) => {
  switch (computer) {
    case 'monitor':
      return (
        halo(isWorking, 178, 60, '#67C5B8') +
        '<rect x="156" y="48" width="44" height="25" rx="3" fill="#2B3140" stroke="#3E4658" stroke-width="1.2"/>' +
        screenArt('scr1', 159, 51, 38, 19, isWorking, CODE_INK, agent) +
        '<rect x="175" y="73" width="6" height="3" fill="#3E4658"/><ellipse cx="178" cy="76" rx="9" ry="1.4" fill="#3E4658"/>'
      )
    case 'crt':
      return (
        halo(isWorking, 178, 60, '#7CFF9B') +
        '<rect x="156" y="47" width="44" height="29" rx="5" fill="#CDBF9F" stroke="#8B7550" stroke-width="1.2"/>' +
        screenArt('scr1', 160, 51, 31, 21, isWorking, ['#7CFF9B', '#4FD27A'], agent) +
        '<circle cx="195.5" cy="56" r="1.8" fill="#8B7550"/><circle cx="195.5" cy="62" r="1.8" fill="#8B7550"/><path d="M193 68h5M193 70h5" stroke="#8B7550" stroke-width=".8"/>'
      )
    case 'dual':
      return (
        halo(isWorking, 178, 60, '#67C5B8') +
        '<rect x="152" y="51" width="25" height="19" rx="2.5" fill="#2B3140" stroke="#3E4658" stroke-width="1.1"/>' +
        screenArt('scr1', 154.5, 53.5, 20, 14, isWorking, CODE_INK, agent) +
        '<rect x="179" y="51" width="25" height="19" rx="2.5" fill="#2B3140" stroke="#3E4658" stroke-width="1.1"/>' +
        screenArt('scr2', 181.5, 53.5, 20, 14, isWorking, ['#C7A6F4', '#67C5B8'], agent) +
        '<path d="M164.5 70v6M191.5 70v6" stroke="#3E4658" stroke-width="2.4"/><path d="M158 76h13M185 76h13" stroke="#3E4658" stroke-width="1.6"/>'
      )
    default:
      return (
        '<path d="M170 75l-12-8h40l-12 8z" fill="#8FF5E6" opacity=".08"/>' +
        '<ellipse cx="178" cy="75" rx="10" ry="2.4" fill="#3E4658"/><ellipse cx="178" cy="74" rx="6" ry="1" fill="#8FF5E6" opacity=".8"/>' +
        '<g class="float">' +
        halo(isWorking, 178, 58, '#8FF5E6') +
        '<rect x="158" y="48" width="40" height="19" rx="2" fill="#67C5B8" fill-opacity=".12" stroke="#8FF5E6" stroke-opacity=".7" stroke-width=".9"/>' +
        `<g opacity=".85">${screenArt('scr1', 160, 50, 36, 15, isWorking, ['#8FF5E6', '#C7F9F1'], agent)}</g>` +
        '</g>'
      )
  }
}

// Each is scaled to fill the laptop's footprint; its status light sits over the middle of its top edge.
const COMPUTER_FIT: Record<string, readonly [number, number, number]> = {
  monitor: [1.3, 178, 45.6],
  crt: [1.3, 178, 44.6],
  dual: [1.2, 178, 48.6],
  holo: [1.4, 178, 45.6],
}

const laptopArt = (isWorking: boolean, agent: Agent) => {
  const resting =
    '<rect x="8" y="4" width="38" height="23" rx="1.5" fill="#141418"/>' +
    '<rect x="12" y="8" width="15" height="2" rx="1" fill="#4ADE80"/><rect x="12" y="13" width="22" height="2" rx="1" fill="#F5B041"/>' +
    '<rect x="15" y="18" width="17" height="2" rx="1" fill="#E8925C"/><rect x="12" y="23" width="12" height="2" rx="1" fill="#38BDF8"/>'
  const screen = agent === 'idle' && !isWorking ? resting : screenArt('scr1', 8, 4, 38, 23, isWorking, ['#4ADE80', '#F5B041', '#E8925C', '#38BDF8'], agent)

  return (
    '<g transform="translate(288 106)">' +
    '<radialGradient id="lapGlow" cx="50%" cy="50%" r="55%"><stop offset="0" stop-color="#4ADE80" stop-opacity=".24"/><stop offset="1" stop-color="#4ADE80" stop-opacity="0"/></radialGradient>' +
    '<ellipse cx="27" cy="20" rx="34" ry="22" fill="url(#lapGlow)"/>' +
    halo(isWorking, 27, 20, '#67C5B8') +
    '<rect x="4" y="0" width="46" height="31" rx="3.5" fill="#27272A" stroke="#52525B" stroke-width="1.4"/>' +
    screen +
    '<polygon points="0,31 54,31 59,36 -5,36" fill="#71717A"/>' +
    '</g>'
  )
}

const light = (cx: number, cy: number, color: string) =>
  `<circle cx="${cx}" cy="${cy}" r="3.6" fill="${color}" opacity=".3"/><circle cx="${cx}" cy="${cy}" r="1.9" fill="${color}"/>`

// A cyan light while it codes, a green and an amber one while the tests run: the state at a glance, with nothing moving.
const computerArt = (computer: string, isWorking: boolean, agent: Agent = 'idle') => {
  const fit = COMPUTER_FIT[computer]
  const [x, y] = fit === undefined ? [315, 103.4] : [fit[1], fit[2]]
  const lights =
    agent === 'testing'
      ? light(x - 3.5, y, '#4ADE80') + light(x + 3.5, y, '#F5B041')
      : agent === 'coding'
        ? light(x, y, '#67C5B8')
        : ''

  return fit === undefined
    ? laptopArt(isWorking, agent) + lights
    : placed(computerBody(computer, isWorking, agent) + lights, [178, 76], [315, 141.5], fit[0])
}

// The wall clock tells the real time: its hands turn once in 12 hours, an hour and a minute.
// It hangs on the right-hand wall, clear of the window, the plant and the chest.
const CLOCK_X = 382
const CLOCK_Y = 26
const clockArt = () =>
  `<g transform="translate(${CLOCK_X} ${CLOCK_Y + 10})"><g class="pend"><path d="M0 0v6" stroke="#B9874B" stroke-width="1.1"/><circle cy="8" r="2.2" fill="#E7B76B"/></g></g>` +
  `<rect x="${CLOCK_X - 8.5}" y="${CLOCK_Y - 9}" width="17" height="20" rx="4" fill="#5B4233" opacity=".55"/>` +
  `<circle cx="${CLOCK_X}" cy="${CLOCK_Y}" r="10" fill="#F3E6C8" stroke="#5B4233" stroke-width="2"/>` +
  [0, 90, 180, 270]
    .map(a => `<path d="M${CLOCK_X} ${CLOCK_Y - 8.2}v2.2" stroke="#5B4233" stroke-width="1.4" stroke-linecap="round" transform="rotate(${a} ${CLOCK_X} ${CLOCK_Y})"/>`)
    .join('') +
  `<g transform="translate(${CLOCK_X} ${CLOCK_Y})">` +
  `<g class="hh"><path d="M0 1V-5" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/></g>` +
  `<g class="mh"><path d="M0 1.2V-7.8" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/></g>` +
  '<g class="sh"><path d="M0 1.6V-8.2" stroke="#C4694E" stroke-width=".7" stroke-linecap="round"/></g>' +
  `<circle r="1.3" fill="${INK}"/></g>`

export const nookSvg = (n: Nook) => {
  const species = n.decor.species
  const stage = lookFor(n.level, species)
  const epoch = n.now / 1000
  const d = new Date(n.now)
  const local = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000
  const lock = (period: number, shift = 0) => `${(-((((epoch + shift) % period) + period) % period)).toFixed(2)}s`
  const day = (period: number) => `${(-(local % period)).toFixed(2)}s`
  const loop = (name: string, seconds: number, easing = 'ease-in-out', shift = 0) =>
    `${name} ${seconds}s ${easing} ${lock(seconds, shift)} infinite`
  const daily = (name: string) => `${name} 86400s linear ${day(86400)} infinite`
  const since = (n.now - n.moodAt) / 1000
  const sinceLevelUp = (n.now - (n.levelUpAt ?? 0)) / 1000
  const segs = timelineOf(n)
  const agent = n.agent ?? 'idle'
  const isBusy = agent === 'coding' || agent === 'testing'
  const isTyping = n.isWorking || isBusy

  const style =
    KEYFRAMES +
    `.dawn{animation:${daily('dawn')}}.daysky{animation:${daily('daysky')}}.dusk{animation:${daily('dusk')}}` +
    `.night{animation:${daily('night')}}.lit{animation:${daily('lit')}}.clouds{animation:${daily('clouds')}}` +
    `.orbit{animation:orbit 86400s linear ${day(86400)} infinite}.counter{animation:counter 86400s linear ${day(86400)} infinite}` +
    `.hh{animation:spin 43200s linear ${day(43200)} infinite}.mh{animation:spin 3600s linear ${day(3600)} infinite}` +
    `.sh{animation:spin 60s steps(60) ${day(60)} infinite}` +
    `.pend{animation:swing 1s ease-in-out ${lock(2)} infinite alternate}` +
    `.b{transform-box:fill-box;transform-origin:50% 100%;animation:${loop('bob', 4.2)}}` +
    (n.mood === 'cheer' && since < 2
      ? `.hop{transform-box:fill-box;transform-origin:50% 100%;animation:hop .9s cubic-bezier(.3,1.4,.5,1) ${(-since).toFixed(2)}s 1 both}`
      : '') +
    `.e{transform-box:fill-box;transform-origin:center;animation:${loop('blink', 6, 'linear')}}` +
    `.z{animation:${loop('rise', 5.5, 'ease-out')}}.z2{animation-delay:${lock(5.5, 1.8)}}.z3{animation-delay:${lock(5.5, 3.6)}}` +
    `.tear{animation:${loop('drop', 3, 'ease-in')}}` +
    `.spark{transform-box:fill-box;transform-origin:center;animation:pop 1.4s ease-out ${(-since).toFixed(2)}s 1 both}` +
    `.confetti{animation:confetti 1.2s ease-out ${(-since).toFixed(2)}s 1 backwards}` +
    `.ring{transform-box:fill-box;transform-origin:center;animation:ring 1.6s ease-out ${(-sinceLevelUp).toFixed(2)}s 1 both}` +
    `.snip{animation:${loop('snip', 3.6)}}.snip2{animation-delay:${lock(3.6, 1.8)}}` +
    `.sway,.lantern{transform-box:fill-box;transform-origin:50% 100%;animation:${loop('sway', 8.5)}}.lantern{transform-origin:50% 0}` +
    `.w{transform-box:fill-box;animation:${loop('flap', 2.4)}}.wl{transform-origin:100% 60%}.wr{transform-origin:0 60%;animation-name:flapr}` +
    `.leaf{transform-box:fill-box;transform-origin:50% 100%;animation:${loop('sway', 8.5)}}` +
    `.led{animation:${loop('led', 3, 'linear')}}` +
    `.glow{animation:${loop('glow', 7.5)}}` +
    `.steam{animation:${loop('steam', 6.5)}}.steam2{animation-delay:${lock(6.5, 3.2)}}` +
    `.star{animation:${loop('twinkle', 5)}}.bulb{animation:${loop('bulb', 4)}}` +
    `.cloud{animation:${loop('drift', 46, 'linear')}}.cloud2{animation:${loop('drift', 62, 'linear', 30)}}` +
    `.bird{animation:${loop('bird', 38, 'linear')}}.wings{transform-box:fill-box;transform-origin:center;animation:${loop('wings', 0.5)}}` +
    `.shoot{animation:${loop('shoot', 41, 'ease-out')}}` +
    `.fly{animation:${loop('wander', 9.5)}}.fly2{animation:${loop('wander', 11, 'ease-in-out', 4.7)}}` +
    `.rain{animation:${loop('rain', 2.4, 'linear')}}.r2{animation-delay:${lock(2.4, 0.8)}}.r3{animation-delay:${lock(2.4, 1.6)}}` +
    `.halo{animation:${loop('halo', 4.5)}}.cap{animation:${daily('cap')}}` +
    `.aurora{animation:${loop('aurora', 14)}}.balloon{animation:${loop('balloon', 70)}}` +
    `.scarf{transform-box:fill-box;transform-origin:50% 0;animation:${loop('sway', 6.5)}}` +
    `.flame{transform-box:fill-box;transform-origin:50% 100%;animation:${loop('flicker', 2.6)}}` +
    `.blob{animation:${loop('lava', 9)}}.blob2{animation:${loop('lava', 12, 'ease-in-out', 4)}}` +
    `.neon{animation:${loop('neon', 7, 'linear')}}.float{animation:${loop('float', 3.4)}}` +
    `.fish{transform-box:fill-box;transform-origin:center;animation:${loop('swim', 7)}}` +
    `.bubble{animation:${loop('bubble', 3.2, 'ease-out')}}.b2{animation-delay:${lock(3.2, 1.6)}}` +
    `.tail{transform-box:fill-box;transform-origin:0 100%;animation:${loop('tail', 3.6)}}` +
    `.purr{transform-box:fill-box;transform-origin:50% 100%;animation:${loop('breathe', 4.6)}}` +
    `.code{animation:${loop('scroll', 4, 'linear')}}.idlecode{opacity:.35}` +
    `.tap{transform-box:fill-box;animation:${loop('tap', 0.9)}}.tap2{animation:${loop('tap', 0.9, 'ease-in-out', 0.45)}}` +
    `.visitor{transform-box:fill-box;transform-origin:50% 100%;animation:${loop('bob', 2.6)}}` +
    `.creep{animation:${loop('creep', 14)}}.hover{animation:${loop('float', 2.2)}}` +
    `.flutter{transform-box:fill-box;animation:${loop('flutter', 0.4)}}.fl{transform-origin:100% 50%}.fr{transform-origin:0 50%}` +
    '@keyframes creep{0%,100%{transform:translateX(0)}50%{transform:translateX(-3px)}}' +
    '@keyframes flutter{0%,100%{transform:scaleX(1)}50%{transform:scaleX(.35)}}' +
    `.helper{transform-box:fill-box;transform-origin:50% 100%;animation:${loop('bob', 2.4)}}.led2{animation:${loop('dots', 2.1)}}` +
    `.dot{animation:${loop('dots', 2.1)}}.dot2{animation-delay:${lock(2.1, 0.7)}}.dot3{animation-delay:${lock(2.1, 1.4)}}` +
    `@keyframes ask{0%,100%{opacity:1}50%{opacity:.25}}.ask{animation:${loop('ask', 2)}}` +
    segs
      .map(
        seg =>
          `.f-${seg.face}{opacity:${isShownAtRest(seg) ? 1 : 0};animation:on .4s ${seg.from.toFixed(2)}s both` +
          (seg.to === null ? '}' : `,off .4s ${seg.to.toFixed(2)}s forwards}`),
      )
      .join('') +
    MOTION_HELD +
    (n.isCalm === true ? '*{animation-play-state:paused!important}' : '')

  const [shelfTone, standTone, floorTone] = DESKS[n.decor.desk] ?? ['#4E3B31', '#27272A', '#14151D']
  const isWinter = d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6)
  const { width: shownWidth, height: shownHeight, span: shownSpan } = roomSizeOf(n.width, n.maxPx)
  // The wall runs on past what the box was told, so a host that draws it wider at this height cuts only the sides:
  // at the width given the slice still shows `shownSpan`, as before.
  const span = Math.max(shownSpan, (THEME.room.bleedPx * THEME.room.height) / shownHeight)
  const left = Number((THEME.room.width / 2 - span / 2).toFixed(2))
  const right = left + span

  // The wall's faint seams: the reference's six, and the same rhythm on past both sides where the room is wider.
  const seams = [
    ...Array.from({ length: Math.max(0, Math.ceil(-left / 80)) }, (_, i) => -80 * (i + 1)),
    80, 160, 240, 320, 580, 650,
    ...Array.from({ length: Math.max(0, Math.ceil((right - 720) / 70)) }, (_, i) => 790 + 70 * i),
  ]
    .map(x => `<line x1="${x}" y1="0" x2="${x}" y2="138"/>`)
    .join('')
  // The string hangs from three anchors; past both sides it goes on in swags as wide, with no bulbs of its own.
  const swag = (from: number, to: number) =>
    `<path d="M ${from} 15 Q ${(from + to) / 2} 35 ${to} 15" fill="none" stroke="#3F3F4E" stroke-width="1.4"/>`
  const string =
    '<path d="M 0 15 Q 170 36 350 14 Q 530 35 720 15" fill="none" stroke="#3F3F4E" stroke-width="1.4"/>' +
    Array.from({ length: Math.max(0, Math.ceil(-left / 360)) }, (_, i) => swag(-360 * (i + 1), -360 * i)).join('') +
    Array.from({ length: Math.max(0, Math.ceil((right - 720) / 360)) }, (_, i) => swag(720 + 360 * i, 720 + 360 * (i + 1))).join('')
  // One bulb for each badge: a lit one for every badge earned, and a dark dot for the rest. They are spread
  // over the string so the first few are not bunched at one end, and none hangs behind the window.
  const bulbColors = isWinter ? ['#E5655A', '#6FBF8B', '#FFCF70'] : ['#E8925C', '#4ADE80', '#F5B041']
  const bulbs = Array.from({ length: BULBS }, (_, i) => {
    const x = i < BULBS_LEFT ? 20 + i * 36 : 560 + (i - BULBS_LEFT) * 36
    const color = bulbColors[i % bulbColors.length] ?? '#F5B041'
    const y = swagY(x)

    return n.badges > LIT_ORDER.indexOf(i)
      ? `<circle class="bulb" style="animation-delay:${lock(4, i * 1.3)}" cx="${x}" cy="${(y + 1.5).toFixed(1)}" r="3.2" fill="${color}"/>`
      : `<circle cx="${x}" cy="${(y + 2).toFixed(1)}" r="1.4" fill="#3B3550" opacity=".8"/>`
  }).join('')
  // Six places: the newest finds take up to three, more when there are fewer badge keepsakes, and
  // the badge keepsakes fill the rest from the left.
  const findPlaces = Math.min(n.finds.length, Math.max(3, 6 - n.keepsakes.length))
  const kept = n.keepsakes.slice(0, 6 - findPlaces)
  const newest = n.finds.slice(n.finds.length - findPlaces).reverse()
  const shelf =
    `<rect x="34" y="64" width="102" height="5" rx="2" fill="${shelfTone}"/>` +
    kept.map((keepsake, i) => placed(keepsakeArt(keepsake, 0), [0, 36], [38 + i * 16, 64], 1.2)).join('') +
    newest.map((find, j) => placed(findArt(find), [0, 20], [38 + (kept.length + j) * 16, 64], 0.8)).join('')
  // No guild yet: the banner carries the player's level. Past Lv 30 its pin is gold.
  const levelSize = n.level < 10 ? 22 : n.level < 100 ? 19 : 14
  const pennant =
    '<g transform="translate(154 34)">' +
    '<path d="M7 2 L24 -7 L41 2" fill="none" stroke="#9A7045" stroke-width="1.2"/>' +
    (n.level >= 30
      ? '<circle cx="24" cy="-7" r="3" fill="#F2B532" stroke="#8A5A08" stroke-width="1"/>'
      : '<circle cx="24" cy="-7" r="1.8" fill="#D6C7B2"/>') +
    '<rect x="2" y="1" width="44" height="4" rx="2" fill="#705644"/>' +
    '<path d="M6 5 H42 V48 L24 60 L6 48 Z" fill="#E8925C"/>' +
    '<path d="M9 8 H39 V46 L24 55.5 L9 46 Z" fill="none" stroke="#FFFFFF" stroke-opacity=".25" stroke-width="1"/>' +
    `<text x="24" y="${levelSize < 15 ? 29 : 33}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="${levelSize}" font-weight="700" fill="#FFFFFF">${n.level}</text>` +
    '<text x="24" y="44.5" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="7.5" font-weight="700" fill="#FFFFFF">LV</text>' +
    '</g>'
  const chest = n.isChestReady
    ? placed(
        '<radialGradient id="cg"><stop offset="0" stop-color="#F4C26B" stop-opacity=".5"/><stop offset="1" stop-color="#F4C26B" stop-opacity="0"/></radialGradient>' +
          '<ellipse class="halo" cx="384" cy="68" rx="16" ry="10" fill="url(#cg)"/>' +
          '<rect x="372" y="62" width="24" height="14" rx="2" fill="#8A5530" stroke="#4A2A12" stroke-width="1.2"/>' +
          '<path d="M371 63q13-10 26 0z" fill="#A0642F" stroke="#4A2A12" stroke-width="1.2"/>' +
          '<rect x="382" y="64" width="4" height="5" rx="1" fill="#E7B76B"/>',
        [384, 76],
        [170, 140],
        1.5,
      )
    : ''
  const faces = segs.map(seg => `<g class="f-${seg.face}">${faceArt(seg.face)}</g>`).join('')
  const sparkles =
    n.mood === 'cheer' && since < 2
      ? `<path class="spark" d="${star(9, 16, 4)}" fill="#FFC94D"/><path class="spark" d="${star(56, 12, 3.5)}" fill="#FFC94D"/>` +
        `<path class="spark" d="${star(55, 30, 3)}" fill="#FFC94D"/>`
      : ''
  const [capBand, scarfHalf] = wearOf(species, stage.name as StageKey) ?? WEAR[stage.name] ?? [25, 15.1]
  const wear = (isWinter ? scarfArt(scarfHalf) : '') + nightcapArt(capBand)
  const lean = agent === 'testing' ? `rotate(5 ${CX} ${BASE})` : ''
  const mascot = `<g transform="${lean}"><g transform="translate(${CX - 32} ${BASE - 55.5})"><g class="hop"><g class="${n.isCalm === true ? '' : 'b'}">${bodyOf(stage, species)}${faces}${wear}</g></g>${sparkles}</g></g>`
  // The thinking dots give way to the mark: Claude is not thinking now, it is waiting on you.
  const waiting = n.isWaiting === true
    ? `<g class="ask"><path d="M${CX + 33} 20l-5 6 1-6z" fill="#D9534F"/>` +
      `<circle cx="${CX + 34}" cy="12" r="8.5" fill="#D9534F" stroke="#FFE3DC" stroke-width="1.2"/>` +
      `<rect x="${CX + 32.7}" y="6" width="2.6" height="8" rx="1.3" fill="#FFFFFF"/>` +
      `<circle cx="${CX + 34}" cy="17" r="1.5" fill="#FFFFFF"/></g>`
    : ''
  // Two snippets float over the companion while it codes or tests: 8 units, so about 9 px in the room. They are
  // decoration (the pill and the title carry the state) and move a little every 3.6 s.
  const snippets = (first: string, second: string, firstColor: string, secondColor: string) =>
    `<g class="snip"><text x="${CX + 22}" y="35" font-family="ui-monospace,Menlo,monospace" font-size="8" font-weight="700" fill="${firstColor}">${first}</text></g>` +
    `<g class="snip snip2"><text x="${CX - 38}" y="47" font-family="ui-monospace,Menlo,monospace" font-size="8.5" font-weight="700" fill="${secondColor}">${second}</text></g>`
  const thoughts = isTyping
    ? (n.isWaiting === true
        ? ''
        : [0, 1, 2].map(i => `<circle class="dot${i > 0 ? ` dot${i + 1}` : ''}" cx="${CX + 24 + i * 5}" cy="${26 - i * 2}" r="1.3" fill="#E6E1D6"/>`).join('')) +
      (n.isWaiting === true || !isBusy
        ? ''
        : agent === 'testing'
          ? snippets('ok 12/14', '✓ ✓ …', '#7DE0A0', '#F5B041')
          : snippets('fn() =>', '{ }', '#7FD6E0', '#F5B041'))
    : ''
  // The arms go under the body and the keyboard, so only their reach shows; the paws tap on the keys at its near end.
  const arms = isTyping
    ? PAWS.map((x, i) => {
        const d = `M${ARM_FROM[0]} ${ARM_FROM[1] + i * 4}Q${x - 6} ${ARM_FROM[1] + 2 + i * 4} ${x} ${PAW_Y}`

        return `<path d="${d}" fill="none" stroke="${stage.line}" stroke-width="4.4" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${stage.body}" stroke-width="2.8" stroke-linecap="round"/>`
      }).join('')
    : ''
  // A computer without a laptop's deck has a keyboard of its own in front of it, typed on or not, kept clear of its foot.
  const keyboard = COMPUTER_FIT[n.decor.computer] !== undefined
    ? '<rect x="278" y="138" width="28" height="4" rx="1.2" fill="#52525B" stroke="#3F3F46" stroke-width=".6"/>'
    : ''
  const paws = isTyping
    ? `<g class="tap"><ellipse cx="${PAWS[0]}" cy="${PAW_Y}" rx="3.4" ry="2.4" fill="${stage.body}" stroke="${stage.line}" stroke-width=".8"/></g>` +
      `<g class="tap tap2"><ellipse cx="${PAWS[1]}" cy="${PAW_Y}" rx="3.4" ry="2.4" fill="${stage.body}" stroke="${stage.line}" stroke-width=".8"/></g>`
    : ''
  // The burst lands once and rests where it fell, so the picture is whole with no animation running.
  const confetti =
    agent === 'done'
      ? `<g class="confetti">${(
          [
            [-30, 14, '#FFC94D'], [-22, 6, '#6FB7E8'], [-12, 18, '#E8925C'], [-4, 5, '#7BC47F'], [6, 15, '#FFC94D'], [16, 7, '#E5655A'],
            [26, 17, '#6FB7E8'], [34, 9, '#7BC47F'], [-36, 30, '#E5655A'], [40, 28, '#FFC94D'], [-18, 28, '#7BC47F'], [22, 30, '#E8925C'],
          ] as const
        )
          .map(([dx, y, color], i) =>
            `<rect x="${CX + dx}" y="${y}" width="${i % 3 === 0 ? 3.2 : 2.4}" height="${i % 2 === 0 ? 1.6 : 2.6}" rx=".5" fill="${color}" transform="rotate(${i * 37} ${CX + dx} ${y})"/>`)
          .join('')}</g>`
      : ''
  // One ring of light leaves the companion when the level goes up. It starts invisible by design: it is
  // a flourish, not content, and a surface that holds the frame still shows it at the frame it is time-locked to.
  const ring =
    n.levelUpAt !== undefined && sinceLevelUp >= 0 && sinceLevelUp * 1000 < RING_MS && n.isCalm !== true
      ? `<circle class="ring" cx="${CX}" cy="50" r="14" fill="none" stroke="${THEME.color.amber}" stroke-width="2" opacity="0"/>`
      : ''
  const standX = COMPANION_AT[0] - 20
  const stand = `<rect x="${standX}" y="135" width="40" height="6.5" rx="2.5" fill="${standTone}" stroke="#3F3F46"/>`
  // The companion is built around its own anchor and set on the stand as one group.
  const companion = `<g transform="translate(${COMPANION_AT[0]} ${COMPANION_AT[1]}) scale(${COMPANION_ZOOM}) translate(${-CX} ${-(BASE - 0.5)})">${mascot}${confetti}${thoughts}${ring}${waiting}</g>`
  const pane =
    '<rect x="376" y="22" width="156" height="110" rx="5" fill="#523B32"/>' +
    skyArt(n.tier, n.mood === 'sad' && since < 90, 90 - since, lock, isWinter, n.now, n.decor.view) +
    '<line x1="454" y1="28" x2="454" y2="126" stroke="#523B32" stroke-width="3.8"/>' +
    '<line x1="382" y1="78" x2="526" y2="78" stroke="#523B32" stroke-width="3.8"/>' +
    '<rect x="370" y="128" width="168" height="6" rx="2" fill="#63483D"/>' +
    (isWinter ? '<path d="M371 128q10-3 20-1t22 0 24-1 26 .4 24-.6 22 .8 26-.4 18 .6l-2 2.6h-178z" fill="#DCE4EF" opacity=".85"/>' : '')

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} 0 ${span.toFixed(2)} ${THEME.room.height}" width="${shownWidth}" height="${shownHeight}" preserveAspectRatio="xMidYMid slice">` +
    `<style>${style}</style>` +
    '<defs><linearGradient id="mb" x1="0" y1="0" x2="0" y2="1">' +
    `<stop offset="0" stop-color="${stage.light}"/><stop offset="1" stop-color="${stage.body}"/></linearGradient></defs>` +
    `<rect x="${left}" y="0" width="${span.toFixed(2)}" height="138" fill="${WALLS[n.decor.wall] ?? '#1A1D29'}"/>` +
    `<g opacity=".03" stroke="#fff" stroke-width="1">${seams}</g>` +
    `<rect x="${left}" y="138" width="${span.toFixed(2)}" height="27" fill="${floorTone}"/>` +
    string +
    shelf +
    pennant +
    lampArt(n.decor.lamp) +
    pane +
    bulbs +
    placed(flowersArt(n.quests, lock), [232, 70], [394, 128], 1.3) +
    petArt(n.decor.pet) +
    placed(visitorArt(n.visitor), [290, 70], [466, 128], 1.2) +
    placed(clockArt(), [CLOCK_X, CLOCK_Y], [625, 54], 1.4) +
    chest +
    stand +
    arms +
    companion +
    computerArt(n.decor.computer, isTyping, agent) +
    keyboard +
    paws +
    placed(helpersArt(n.helpers, lock), [238, 81], [356, 160], 1.15) +
    placed(mugArt(n.decor.mug, n.tier), [70, 76], [574, 138], 1.5) +
    plantArt(n.decor.plant) +
    '</svg>'
  )
}

// ---------------------------------------------------------------- the podium

/** `tint` is the scarf: each player gets one, so three companions of the same stage still tell apart. */
export type Podium = { name: string; level: number; xp: number; isMe: boolean; tint?: string }

// Names come from other players: drawn as text, never as markup.
const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1)}…` : text)

// Scarf colours for the players who are not you; you wear the accent.
export const PODIUM_TINTS = ['#6FB7E8', '#7BC47F', '#C58AE0'] as const

// The outline of an open seat, a touch lighter than `faint` so a dashed line of 1.6 units still reads.
const GHOST = '#7A7589'

// Second, first, third from the left; the first step is tallest.
const STEPS = [
  { place: 2, cx: 52, top: 70, top2: '#D9DEE8', face: '#9AA3B5' },
  { place: 1, cx: 120, top: 60, top2: THEME.color.gold[0], face: '#E8A23A' },
  { place: 3, cx: 188, top: 78, top2: '#F0B48A', face: '#B86E3E' },
] as const
const PODIUM_FOOT = 98
const PODIUM_SCALE = 0.5

// The labels are 8 to 9 units, so they are drawn only when the podium is shown at its zoom: at 1x they would be
// under 11 px, and the caller lists the same names and XP as text instead.
export const podiumSvg = (top: readonly Podium[], isLabeled = true) => {
  const steps = STEPS.map(step => {
    const who = top[step.place - 1]
    const block =
      `<defs><linearGradient id="pg${step.place}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${step.top2}"/>` +
      `<stop offset="1" stop-color="${step.face}"/></linearGradient></defs>` +
      `<rect x="${step.cx - 32}" y="${step.top}" width="64" height="${PODIUM_FOOT - step.top}" rx="3" fill="url(#pg${step.place})" opacity=".7"/>` +
      `<rect x="${step.cx - 32}" y="${step.top}" width="64" height="2" rx="1" fill="${step.top2}" opacity=".9"/>` +
      `<text x="${step.cx}" y="${(step.top + PODIUM_FOOT) / 2 + 5}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" ` +
      `font-weight="800" fill="#FFFFFF" opacity=".55">${step.place}</text>`
    const place = `translate(${step.cx - 32 * PODIUM_SCALE} ${step.top - 55.5 * PODIUM_SCALE}) scale(${PODIUM_SCALE})`
    if (who === undefined) {
      // An open seat is a faint dashed outline of a companion, not a filled one: it waits, it is not unfinished.
      const ghost = bodyOf(EGG)
        .split(EGG.line)
        .join(GHOST)
        .replace(/url\(#mb\)/g, 'none')
        .replace(/fill="#FF8FA3"/g, 'fill="none"')
        .replace(/ opacity="[^"]*"/g, '')

      return (
        block +
        `<ellipse cx="${step.cx}" cy="${step.top}" rx="12" ry="1.6" fill="#000" opacity=".2"/>` +
        `<g transform="${place}" style="stroke-dasharray:3 2.4">${ghost}</g>` +
        (isLabeled
          ? `<text x="${step.cx}" y="${step.top - 31}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="8" font-weight="600" ` +
            `fill="${THEME.color.faintText}">Open seat</text>`
          : '')
      )
    }
    const stage = stageOf(who.level)
    const id = `pb${step.place}`
    const wearHalf = (WEAR[stage.name] ?? [25, 15.1])[1]
    const companion =
      `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${stage.light}"/>` +
      `<stop offset="1" stop-color="${stage.body}"/></linearGradient></defs>` +
      `<ellipse cx="${step.cx}" cy="${step.top}" rx="12" ry="1.6" fill="#000" opacity=".25"/>` +
      `<g transform="${place}"><g class="b" style="animation-delay:-${step.place * 1.3}s">${bodyOf(stage).replace(/url\(#mb\)/g, `url(#${id})`)}${faceArt('idle')}` +
      `${scarfArt(wearHalf).replace(/#C8453B|#B83C33/g, who.tint ?? '#C8453B')}</g></g>`
    const label = isLabeled
      ? `<text x="${step.cx}" y="${step.top - 31}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="9" ` +
        `font-weight="${who.isMe ? 800 : 600}" fill="${who.isMe ? THEME.color.amber : '#E8E2D6'}">${escapeXml(cut(who.name, 12))}</text>` +
        `<text x="${step.cx}" y="${step.top - 41}" text-anchor="middle" font-family="system-ui,sans-serif" ` +
        `font-size="8" font-weight="600" fill="#A8A2B6">${who.xp} XP · Lv ${who.level}</text>`
      : ''

    return block + companion + label
  }).join('')

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${THEME.podium.width} ${THEME.podium.height}" ` +
    `width="${THEME.podium.width}" height="${THEME.podium.height}">` +
    '<style>.b{transform-box:fill-box;transform-origin:50% 100%;animation:bob 4.2s ease-in-out infinite}' +
    '.leaf{transform-box:fill-box;transform-origin:50% 100%}' +
    '@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.5px)}}' +
    MOTION_OFF +
    '</style>' +
    `<rect x="14" y="${PODIUM_FOOT}" width="212" height="1.5" rx=".75" fill="#3A3446"/>` +
    steps +
    '</svg>'
  )
}

// ---------------------------------------------------------------- the badge wall

export type WallItem = {
  id: string
  name: string
  /** The goal on one line, so no hint is cut mid-word. */
  short: string
  kind: 'earned' | 'progress' | 'locked'
  /** How far along a counted badge is, as have and need. */
  progress: readonly [number, number] | null
}

const FLAME =
  '<path d="M0-9.5C.6-5 6-3.6 6 2.4A6 6 0 0 1-6 2.4C-6-.8-4-2.4-3.4-5.4C-2-4.2-1.2-3-1.2-1C1-3.2 1.2-6.6 0-9.5Z" fill="currentColor"/>'

// Each badge's own mark, drawn in a 24-unit box around the origin in one colour (`currentColor`). Digits and one
// letter are text, which every font has; the rest are paths, so a medal never depends on which symbols a font carries.
const GLYPHS: Record<string, string> = {
  'first-step': '<text y="6.2" text-anchor="middle" font-family="system-ui,sans-serif" font-size="17" font-weight="800" fill="currentColor">1</text>',
  'green-light': '<path d="M-7.5 .5L-2.5 5.5L7.5-5.5" fill="none" stroke="currentColor" stroke-width="2.6"/>',
  'red-to-green':
    '<path d="M6.6-2.6A7 7 0 1 0 7 2" fill="none" stroke="currentColor" stroke-width="2.2"/>' +
    '<path d="M7.8-8.2L6.8-2.2L.9-3.4" fill="none" stroke="currentColor" stroke-width="2.2"/>',
  'first-commit':
    '<circle r="3.8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M-9 0H-3.8M3.8 0H9" stroke="currentColor" stroke-width="2.2"/>',
  'first-pr': '<path d="M0 8V-7M-5.5-1.5L0-7L5.5-1.5" fill="none" stroke="currentColor" stroke-width="2.4"/>',
  'flow-25':
    '<path d="M-8-2.6q2-3.2 4 0t4 0t4 0t4 0M-8 3.6q2-3.2 4 0t4 0t4 0t4 0" fill="none" stroke="currentColor" stroke-width="2.2"/>',
  'refactor-storm': '<path d="M-7 7.5L-6.2 3L3-6.2L6.2-3L-3 6.2Z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  'night-owl': '<path d="M2-8.5A8.5 8.5 0 1 0 8.5 4.5A7 7 0 0 1 2-8.5Z" fill="currentColor"/>',
  'streak-5': FLAME,
  'streak-10': `<g transform="translate(-4.4 1) scale(.78)">${FLAME}</g><g transform="translate(4.6 -1) scale(.78)">${FLAME}</g>`,
  unstoppable:
    '<path d="M0 0C-2.6-5-8.6-5-8.6 0C-8.6 5-2.6 5 0 0C2.6-5 8.6-5 8.6 0C8.6 5 2.6 5 0 0Z" fill="none" stroke="currentColor" stroke-width="2.4"/>',
  'test-pilot':
    '<path d="M-2.6-8H2.6M-1.6-8V-2L-7 6.2Q-8 8.5-5.6 8.5H5.6Q8 8.5 7 6.2L1.6-2V-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M-4.6 3H4.6" stroke="currentColor" stroke-width="2"/>',
  shipper: '<path d="M-5 9V-8.5" stroke="currentColor" stroke-width="2.2"/><path d="M-5-8H7L3.6-3.4L7 1.2H-5Z" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>',
  centurion: '<text y="6" text-anchor="middle" font-family="system-ui,sans-serif" font-size="17" font-weight="800" fill="currentColor">C</text>',
  'quest-master': `<path d="${fivePointStar(0, 0.6, 9.6)}" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>`,
}

function fivePointStar(cx: number, cy: number, r: number) {
  const point = (i: number) => {
    const angle = (Math.PI / 5) * i - Math.PI / 2
    const radius = i % 2 === 0 ? r : r * 0.42

    return `${(cx + radius * Math.cos(angle)).toFixed(2)} ${(cy + radius * Math.sin(angle)).toFixed(2)}`
  }

  return `M${Array.from({ length: 10 }, (_, i) => point(i)).join('L')}Z`
}

const glyphOf = (id: string, ink: string, x: number, y: number, scale = 1) =>
  `<g transform="translate(${x} ${y}) scale(${scale})" color="${ink}">${GLYPHS[id] ?? '<circle r="3" fill="currentColor"/>'}</g>`

const hexPath = (cx: number, cy: number, r: number) =>
  `M${cx.toFixed(1)} ${(cy - r).toFixed(1)}` +
  [1, 2, 3, 4, 5]
    .map(i => `L${(cx + r * Math.sin((i * Math.PI) / 3)).toFixed(1)} ${(cy - r * Math.cos((i * Math.PI) / 3)).toFixed(1)}`)
    .join('') +
  'Z'

const svgText = (x: number, y: number, size: number, weight: number, fill: string, body: string, anchor = 'start') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="system-ui,sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${escapeXml(body)}</text>`

// The ink of a glyph on a gold face.
const GLYPH_INK = '#5A2F06'

// A gold hexagon with its mark: what you have earned.
const earnedMedal = (id: string, cx: number, cy: number, r: number, gradient: string) =>
  `<ellipse cx="${cx}" cy="${cy + r}" rx="${r * 0.67}" ry="2" fill="#000" opacity=".28"/>` +
  `<path d="${hexPath(cx, cy, r)}" fill="url(#${gradient})" stroke="${THEME.color.goldEdge}" stroke-width="1.6" stroke-linejoin="round"/>` +
  `<path d="${hexPath(cx, cy, r * 0.79)}" fill="none" stroke="#FFF1C2" stroke-width="1" opacity=".75" stroke-linejoin="round"/>` +
  `<path d="M${cx - r * 0.71} ${cy - r * 0.19}L${cx - r * 0.19} ${cy - r * 0.81}" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".35"/>` +
  glyphOf(id, GLYPH_INK, cx, cy, r / 21)

const GOLD_ID = 'wallGold'
const goldDefs = (id: string) =>
  `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${THEME.color.gold[0]}"/>` +
  `<stop offset="1" stop-color="${THEME.color.gold[1]}"/></linearGradient></defs>`

/** How many columns of medals the slot holds: each cell needs room for the longest name and goal at full size. */
export const wallColumns = (slotPx: number) =>
  Math.max(THEME.badgeWall.minColumns, Math.min(THEME.badgeWall.maxColumns, Math.floor(slotPx / THEME.badgeWall.cell)))

/**
 * The badge wall as real medals: a gold hexagon for what is earned, a dim face inside a progress ring for what is
 * closing in, an embossed lock for the rest. Static and complete the moment it is drawn. When `hidden` is above 0 the
 * last cell is a "more" chip standing for the ones that did not fit under the band's height.
 */
export const badgeWallSvg = (items: readonly WallItem[], width: number, columns: number, hidden = 0) => {
  const rowH = THEME.badgeWall.row
  const cellW = width / columns
  const cells = items.length + (hidden > 0 ? 1 : 0)
  const rows = Math.max(1, Math.ceil(cells / columns))
  const arc = 2 * Math.PI * 21
  const body = items
    .map((item, i) => {
      const cx = (i % columns) * cellW + 28
      const cy = Math.floor(i / columns) * rowH + rowH / 2
      const tx = cx + 30
      if (item.kind === 'earned') {
        return (
          earnedMedal(item.id, cx, cy, 21, GOLD_ID) + svgText(tx, cy - 2, 13, 700, '#F2C15C', item.name) + svgText(tx, cy + 13, 11, 500, '#BFA05C', item.short)
        )
      }
      if (item.kind === 'progress' && item.progress !== null) {
        const [have, need] = item.progress
        const share = Math.min(1, have / need)

        return (
          `<circle cx="${cx}" cy="${cy}" r="21" fill="none" stroke="#3A3A3D" stroke-width="3"/>` +
          `<circle cx="${cx}" cy="${cy}" r="21" fill="none" stroke="#E09F4B" stroke-width="3" stroke-linecap="round" ` +
          `stroke-dasharray="${(arc * share).toFixed(1)} ${arc.toFixed(1)}" transform="rotate(-90 ${cx} ${cy})"/>` +
          `<path d="${hexPath(cx, cy, 15)}" fill="#24222C" stroke="#55515F" stroke-width="1.4" stroke-linejoin="round"/>` +
          glyphOf(item.id, '#A29DAE', cx, cy, 0.72) +
          svgText(tx, cy - 2, 13, 700, '#C9C5D2', item.name) +
          svgText(tx, cy + 13, 11, 500, '#B58A4A', `${Math.min(have, need)}/${need}`)
        )
      }

      return (
        `<path d="${hexPath(cx, cy, 19)}" fill="#24222C" stroke="#55515F" stroke-width="1.5" stroke-linejoin="round"/>` +
        `<path d="${hexPath(cx, cy, 19)}" fill="none" stroke="#33303C" stroke-width="1" transform="translate(0 1.2)" stroke-linejoin="round"/>` +
        `<rect x="${cx - 5}" y="${cy - 1}" width="10" height="8" rx="1.6" fill="#6A6575"/>` +
        `<path d="M${cx - 3} ${cy - 1}v-2.6a3 3 0 0 1 6 0v2.6" fill="none" stroke="#6A6575" stroke-width="1.6"/>` +
        svgText(tx, cy - 2, 13, 600, THEME.color.faintText, item.name) +
        svgText(tx, cy + 13, 11, 500, THEME.color.faintText, item.short)
      )
    })
    .join('')
  const more =
    hidden > 0
      ? (() => {
          const cx = (items.length % columns) * cellW + 28
          const cy = Math.floor(items.length / columns) * rowH + rowH / 2

          return (
            `<path d="${hexPath(cx, cy, 19)}" fill="none" stroke="#55515F" stroke-width="1.5" stroke-dasharray="4 3" stroke-linejoin="round"/>` +
            svgText(cx, cy + 4.5, 13, 800, THEME.color.faintText, `+${hidden}`, 'middle') +
            svgText(cx + 30, cy - 2, 13, 600, THEME.color.faintText, 'more') +
            svgText(cx + 30, cy + 13, 11, 500, THEME.color.faintText, 'use a filter above')
          )
        })()
      : ''
  const height = rows * rowH

  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${goldDefs(GOLD_ID)}${body}${more}</svg>`,
    width,
    height,
  }
}

// ---------------------------------------------------------------- the share card

export type ShareCard = {
  level: number
  title: string
  /** How many days in a row; the streak line is left out at 0. */
  streak: number
  /** The best badges earned, three at most. */
  medals: readonly { id: string; name: string }[]
  /** One line under the medals. */
  caption: string
  /** The chosen companion; the classic one when left out. */
  species?: string
}

// A picture of today to post, drawn from counts only: there is no nickname, no path and no repository in it, as in
// the card of text. Its text is 19 units or more, so the host's scaling down to 0.6 keeps it at 11 px.
export const shareCardSvg = (card: ShareCard) => {
  const species = card.species ?? DEFAULT_SPECIES
  const stage = lookFor(card.level, species)
  const { width, height } = THEME.share
  const medals = card.medals.slice(0, 3)
  const spread = width / Math.max(medals.length, 1)
  const medalRow =
    medals.length === 0
      ? svgText(width / 2, 256, 21, 600, THEME.color.faintText, 'Earn a first badge to show it here', 'middle')
      : medals
          .map((medal, i) => {
            const cx = spread * i + spread / 2

            return earnedMedal(medal.id, cx, 250, 24, GOLD_ID) + svgText(cx, 298, 20, 700, '#F2C15C', cut(medal.name, 16), 'middle')
          })
          .join('')

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    goldDefs(GOLD_ID) +
    `<defs><linearGradient id="shareBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${stage.light}"/>` +
    `<stop offset="1" stop-color="${stage.body}"/></linearGradient>` +
    '<radialGradient id="sharePlate" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#34343C"/><stop offset="1" stop-color="#1D1D21"/></radialGradient></defs>' +
    `<rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="18" fill="#1D1D21" stroke="${THEME.color.line}"/>` +
    '<circle cx="136" cy="112" r="96" fill="url(#sharePlate)"/>' +
    `<g transform="translate(${136 - 32 * 2.5} ${112 - 32 * 2.5 + 6}) scale(2.5)">${bodyOf(stage, species).replace(/url\(#mb\)/g, 'url(#shareBody)')}${faceArt('cheer')}</g>` +
    svgText(268, 50, 22, 700, THEME.color.muted, 'Code Quest') +
    svgText(266, 126, 76, 800, THEME.color.accent, `Lv ${card.level}`) +
    svgText(268, 164, 26, 600, '#E8E2D6', `${card.title} · ${stageNameFor(card.level, species)}`) +
    (card.streak > 0
      ? glyphOf('streak-5', THEME.color.amber, 281, 192, 1.1) + svgText(298, 200, 23, 700, THEME.color.amber, `${card.streak}-day streak`)
      : '') +
    `<rect x="24" y="222" width="${width - 48}" height="1" fill="${THEME.color.line}"/>` +
    medalRow +
    svgText(width / 2, 330, 20, 500, THEME.color.muted, card.caption, 'middle') +
    '</svg>'
  )
}

// ---------------------------------------------------------------- the xp bar

// Static on purpose: no class and no animation, so a redraw never restarts the room beside it, and the
// bar is complete at the first frame. The caller redraws it only when the whole-pixel fill moves.
export const xpBarSvg = (into: number, need: number, width = 112, height = 8) => {
  const fill = Math.max(0, Math.min(width, Math.round((into / Math.max(1, need)) * width)))
  const r = height / 2

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<defs><linearGradient id="xg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${THEME.color.accent}"/>` +
    `<stop offset="1" stop-color="${THEME.color.amber}"/></linearGradient></defs>` +
    `<rect width="${width}" height="${height}" rx="${r}" fill="${THEME.color.track}"/>` +
    (fill > 0 ? `<rect width="${Math.max(fill, height)}" height="${height}" rx="${r}" fill="url(#xg)"/>` : '') +
    '</svg>'
  )
}

// The terminal has no picture: the same bar in block characters.
export const xpTextBar = (into: number, need: number, cells = 10) => {
  const filled = Math.max(0, Math.min(cells, Math.round((into / Math.max(1, need)) * cells)))

  return '█'.repeat(filled) + '░'.repeat(cells - filled)
}

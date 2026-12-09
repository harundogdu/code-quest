// The terminal's band: Text rows only, built from plain data so that each form can be tested on its own.
// The terminal has no picture, so the "room" is a few characters wide and the status sits beside it.
import { THEME, STAGES, xpTextBar } from './art'
import type { Collapse } from '../types'

export type Seg = { text: string; color?: string; isBold?: boolean; isDim?: boolean }
export type Line = Seg[]
// Scene is the five-row room, Compact the status row and the quests row, Mini the status row alone.
export type TermForm = 'scene' | 'compact' | 'mini'
type StageName = (typeof STAGES)[number]['name']
type AgentId = 'idle' | 'working' | 'coding' | 'testing' | 'done' | 'waiting'

export const TERM = {
  // Under this many columns, or with NO_COLOR, the rows drop the emoji and the art.
  plainBelow: 64,
  artCells: 16,
  // The art, two blank cells, then a two-cell glyph and one blank: every status row starts at the same cell, whatever
  // width the emoji in the glyph gutter has.
  artGap: 2,
  glyphCells: 2,
  glyphGap: 1,
  bar: [10, 8, 6, 4],
  hint: '/quest full · room · line',
  sep: ' · ',
} as const

export const TERM_TEXT_COL = TERM.artCells + TERM.artGap + TERM.glyphCells + TERM.glyphGap

// The terminal counts a colour emoji as two cells and the joiners as none; a plain glyph is one.
const isWide = (code: number) => (code >= 0x1f300 && code <= 0x1faff) || code === 0x2615
export const cellsOf = (text: string) => {
  let cells = 0
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    cells += code === 0xfe0f || code === 0x200d ? 0 : isWide(code) ? 2 : 1
  }

  return cells
}
export const widthOf = (line: Line) => line.reduce((sum, seg) => sum + cellsOf(seg.text), 0)
export const textOf = (line: Line) => line.map(seg => seg.text).join('')

const dim = (text: string): Seg => ({ text, isDim: true })
const sep = (): Seg => dim(TERM.sep)

// ---------------------------------------------------------------- how many rows each form takes

export type TermPlan = {
  form: TermForm
  hasWait: boolean
  hasVisit: boolean
  hasNote: boolean
  /** How many of the agents' rows (the tally included) there is room for. */
  crew: number
}

export type TermExtras = { hasWait: boolean; hasVisit: boolean; hasNote: boolean; crew: number }

const SCENE_ROWS = 5
const COMPACT_ROWS = 2

// The band never takes more than `maxRows`. The one status row is always kept; what the person has to act on comes
// next (a prompt that waits, the way home from a visit, a note), then the height they chose, then the agents' rows.
// A form that does not fit falls back to the next one down.
export const termPlanOf = (mode: Collapse, maxRows: number, isPlain: boolean, extras: TermExtras): TermPlan => {
  let free = Math.max(1, Math.floor(maxRows)) - 1
  const take = (rows: number) => {
    if (rows > free) {
      return false
    }
    free -= rows

    return true
  }
  const hasWait = extras.hasWait && take(1)
  const hasVisit = extras.hasVisit && take(1)
  const hasNote = extras.hasNote && take(1)
  // A friend's visit has no room of its own to draw here, and without art the room has nothing to show.
  const canScene = mode === 'room' && !isPlain && !extras.hasVisit
  let form: TermForm = 'mini'
  if (canScene && take(SCENE_ROWS - 1)) {
    form = 'scene'
  } else if (mode !== 'line' && take(COMPACT_ROWS - 1)) {
    form = 'compact'
  }

  return { form, hasWait, hasVisit, hasNote, crew: Math.min(extras.crew, free) }
}

// ---------------------------------------------------------------- the status row

export type StatusInput = {
  stage: StageName
  level: number
  into: number
  need: number
  streak: number
  combo: number
  state: { id: AgentId; label: string; color: string }
  /** The percent of the context window, or null when the pill is off. */
  ctx: number | null
  quests: { claimed: number; total: number; isReady: boolean }
  isPlain: boolean
}

const streakGlyph = (isPlain: boolean) => (isPlain ? '*' : '🔥')

const ctxColor = (ctx: number) => (ctx >= THEME.ctx.dangerAt ? THEME.color.dangerText : ctx >= THEME.ctx.warnAt ? THEME.color.amber : undefined)

const stateSegs = (s: StatusInput): Seg[] => {
  const label = s.state.label.toLowerCase()
  if (s.isPlain) {
    return [{ text: label, color: s.state.color, isDim: s.state.id === 'idle' }]
  }

  return s.state.id === 'idle' ? [dim(`${THEME.term.idle} ${label}`)] : [{ text: '●', color: s.state.color }, { text: ` ${label}`, color: s.state.color }]
}

export const questsText = (s: StatusInput) => `Quests ${s.quests.claimed}/${s.quests.total}${s.quests.isReady ? ' ●' : ''}`

type Parts = { barCells: number; hasCombo: boolean; hasCtx: boolean; hasEmoji: boolean; hasFigure: boolean; hasQuests: boolean; hasState: boolean; hasStreak: boolean }

const statusOf = (s: StatusInput, p: Parts): Line => {
  const head: Seg[] = []
  if (p.hasEmoji) {
    head.push({ text: `${THEME.stage[s.stage]} ` })
  }
  head.push({ text: `Lv ${s.level}`, color: THEME.color.accent, isBold: true }, { text: ` ${xpTextBar(s.into, s.need, p.barCells)}`, color: THEME.color.amber })
  if (p.hasFigure) {
    head.push({ text: ` ${s.into}/${s.need}` })
  }
  const groups: Seg[][] = []
  if (p.hasStreak && s.streak > 0) {
    groups.push([{ text: `${streakGlyph(s.isPlain)} ${s.streak}d` }])
  }
  if (p.hasCombo && s.combo >= 3) {
    groups.push([{ text: `combo ${s.combo}`, color: THEME.color.amber }])
  }
  if (p.hasState) {
    groups.push(stateSegs(s))
  }
  if (p.hasCtx && s.ctx !== null) {
    groups.push([{ text: `ctx ${s.ctx}%`, color: ctxColor(s.ctx), isDim: ctxColor(s.ctx) === undefined }])
  }
  if (p.hasQuests) {
    groups.push([{ text: questsText(s), color: s.quests.isReady ? THEME.color.amber : undefined }])
  }

  return groups.reduce<Line>((line, group) => [...line, sep(), ...group], head)
}

// The least that goes first: the quests count, the context pill, the combo, the state, the streak, the figure, the
// emoji; then the bar itself gets shorter. The level and the bar stay whatever the width.
const DROPS = ['hasQuests', 'hasCtx', 'hasCombo', 'hasState', 'hasStreak', 'hasFigure', 'hasEmoji'] as const

/**
 * The status row for `budget` cells. `hasQuests` is for the 1-line form, whose row is the only place the quests
 * count has; the other forms have a row of their own for it.
 */
export const statusLine = (s: StatusInput, budget: number, hasQuests: boolean): Line => {
  const parts: Parts = {
    barCells: TERM.bar[0],
    hasCombo: true,
    hasCtx: true,
    hasEmoji: !s.isPlain,
    hasFigure: true,
    hasQuests,
    hasState: true,
    hasStreak: true,
  }
  let line = statusOf(s, parts)
  for (const drop of DROPS) {
    if (widthOf(line) <= budget) {
      return line
    }
    parts[drop] = false
    line = statusOf(s, parts)
  }
  for (const cells of TERM.bar.slice(1)) {
    if (widthOf(line) <= budget) {
      break
    }
    parts.barCells = cells
    line = statusOf(s, parts)
  }

  return line
}

// ---------------------------------------------------------------- the quests row

export type QuestInput = { name: string; done: number; target: number; isClaimed: boolean; isReady: boolean }

const QUEST_NAMES: Record<string, string> = {
  builds: 'Builds',
  combo: 'Combo',
  commits: 'Commits',
  edits: 'Edits',
  prs: 'PRs',
  pushes: 'Pushes',
  tests: 'Tests',
  tools: 'Tools',
  turns: 'Turns',
  xp: 'XP',
}
export const questName = (kind: string) => QUEST_NAMES[kind] ?? kind

// ✓ for a claimed quest, ● for one that waits to be claimed, ○ for the rest.
const questMark = (q: QuestInput): Seg =>
  q.isClaimed ? { text: '✓', color: THEME.color.success } : q.isReady ? { text: '●', color: THEME.color.amber } : dim('○')

const questsOf = (s: StatusInput, quests: readonly QuestInput[], hasNames: boolean): Line =>
  quests.reduce<Line>(
    (line, q, i) => [
      ...line,
      ...(i === 0 ? [] : [dim(' | ')]),
      questMark(q),
      { text: ` ${hasNames ? `${q.name} ` : ''}${q.done}/${q.target}`, isDim: q.isClaimed },
    ],
    [{ text: `Quests ${s.quests.claimed}/${s.quests.total}: ` }],
  )

export const questsLine = (s: StatusInput, quests: readonly QuestInput[], budget: number): Line => {
  const withNames = questsOf(s, quests, true)
  if (widthOf(withNames) <= budget) {
    return withNames
  }
  const bare = questsOf(s, quests, false)

  return widthOf(bare) <= budget ? bare : [{ text: questsText(s) }]
}

// ---------------------------------------------------------------- the room, in characters

const TOPS: Record<StageName, string> = { Egg: '.-.', Sprout: '\\|/', Bot: '-┬-', Drake: '/^\\', Legend: '\\*/' }
const FACES: Record<AgentId, string> = {
  idle: '•‿•',
  working: '•_•',
  coding: '•_•',
  testing: '•o•',
  done: '^‿^',
  waiting: '°o°',
}
const SCREENS: Record<AgentId, string> = {
  idle: ' >_  ',
  working: ' >_▌ ',
  coding: ' >_▌ ',
  testing: ' ..✓ ',
  done: ' ✓✓✓ ',
  waiting: ' ?   ',
}
// The cup always stands on the desk; a pet sits at the screen's other edge.
const CUP = 'u'
const PETS: Record<string, string> = { none: ' ', fish: '~', cat: '^' }
const SKY = '  ·  *   ☾   *  '
const DESK = `${'▔'.repeat(8)}└─────┘▔`

export type SceneRow = { art: Line; glyph: string; glyphColor?: string; text: Line }

export type SceneInput = {
  status: StatusInput
  pet: string
  /** Today's sight or the visitor on the sill; empty for none. */
  sky: string
}

// Four rows of exactly `TERM.artCells` cells: the sky, the companion and the screen, the face, the desk. The companion takes the
// colour of its stage and follows what the agent is doing; the rest is dim.
export const sceneRows = (i: SceneInput): SceneRow[] => {
  const s = i.status
  const body = STAGES.find(stage => stage.name === s.stage)?.body
  const left = (text: string): Seg => ({ text, color: body })
  const pet = PETS[i.pet] ?? ' '
  const label = s.state.label.toLowerCase()
  const paceParts: Seg[][] = []
  paceParts.push(s.streak > 0 ? [{ text: `${s.streak}d streak` }] : [dim('no streak yet')])
  if (s.combo >= 3) {
    paceParts.push([{ text: `combo ${s.combo}`, color: THEME.color.amber }])
  }
  if (s.ctx !== null) {
    paceParts.push([{ text: `ctx ${s.ctx}%`, color: ctxColor(s.ctx), isDim: ctxColor(s.ctx) === undefined }])
  }
  const quests: Line = [{ text: 'Quests ' }, { text: `${s.quests.claimed}/${s.quests.total}${s.quests.isReady ? ' ●' : ''}`, color: THEME.color.amber }]
  if (i.sky !== '') {
    quests.push(sep(), dim(i.sky))
  }

  return [
    {
      art: [dim(SKY)],
      glyph: THEME.stage[s.stage],
      text: [
        { text: `Lv ${s.level}`, color: THEME.color.accent, isBold: true },
        { text: ` ${xpTextBar(s.into, s.need, TERM.bar[0])}`, color: THEME.color.amber },
        { text: ` ${s.into}/${s.need} XP` },
      ],
    },
    {
      art: [left(`   ${TOPS[s.stage]}  `), dim(`┌─────┐${pet}`)],
      glyph: THEME.term.streak,
      text: paceParts.reduce<Line>((line, part, n) => (n === 0 ? part : [...line, sep(), ...part]), []),
    },
    {
      art: [left(`  (${FACES[s.state.id]}) `), dim(`│${SCREENS[s.state.id]}│${CUP}`)],
      glyph: s.state.id === 'idle' ? THEME.term.idle : '●',
      glyphColor: s.state.id === 'idle' ? undefined : s.state.color,
      text: [s.state.id === 'idle' ? dim(label) : { text: label, color: s.state.color }],
    },
    { art: [{ text: DESK, color: THEME.color.desk }], glyph: THEME.term.quests, text: quests },
  ]
}

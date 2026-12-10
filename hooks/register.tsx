import { atom, read, update } from 'claude-code'
import type { AgentInfo, Elements, EngineInterface, Register, RenderElement, RenderSurface, TurnCompleteInput } from 'claude-code'

import {
  DECOR,
  DEFAULT_DECOR,
  FINDS,
  MAX_HELPERS,
  PODIUM_TINTS,
  RARITY_COLOR,
  RING_MS,
  SIGHTINGS,
  THEME,
  VERSION,
  badgeWallSvg,
  celebrationSvg,
  chestSvg,
  findOf,
  keepsakesOf,
  nookSvg,
  podiumSvg,
  readRoomCode,
  ROOM_CODE_SHAPE,
  relicsSvg,
  roomCodeOf,
  roomSizeOf,
  shareCardSvg,
  sightingsAt,
  skyEventOf,
  skyShownAt,
  stageNameFor,
  stageOf,
  streakTier,
  toDecor,
  toFinds,
  toSightings,
  visitorOf,
  wallColumns,
  xpBarSvg,
} from './art'
import type { Nook, Podium, Rarity, SkyEvent, Slot, Stage, Visit, WallItem } from './art'
import { TERM, TERM_TEXT_COL, cellsOf, questName, questsLine, sceneRows, statusLine, termPlanOf } from './terminal'
import type { Line, QuestInput, SceneRow, StatusInput } from './terminal'
import type { AgentWork, BadgeFilter, Board, BoardRow, Collapse, Counts, Crew, Decor, Game, Gain, Live, Mood, Period, Profile, Seat, Tab, TurnTally } from '../types'

// ---------------------------------------------------------------- rules

const COUNT_KEYS = ['turns', 'tools', 'edits', 'tests', 'commits', 'pushes', 'prs', 'builds'] as const

const TURN_XP = 3
// Tool calls are Claude's work more than yours: they pay a little, and only for the first ones of the day. Turns,
// milestones, quests, badges and the chest are what carry the level.
const TOOL_XP_CALLS_A_DAY = 100
const BADGE_XP = 25
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const AGENT_TOOLS = new Set(['Agent', 'Task'])

const BADGES = [
  { id: 'first-step', name: 'First step', hint: 'Finish your first turn', short: 'finish a turn' },
  { id: 'green-light', name: 'Green light', hint: 'Run a passing test', short: 'pass a test' },
  { id: 'red-to-green', name: 'Red to green', hint: 'Fix a failing test in the same session', short: 'fix a red test' },
  { id: 'first-commit', name: 'First commit', hint: 'Make a commit', short: 'make a commit' },
  { id: 'first-pr', name: 'PR hunter', hint: 'Open a pull request', short: 'open a PR' },
  { id: 'flow-25', name: 'Flow state', hint: '25 tool calls in a row without an error', short: '25 calls, no error' },
  { id: 'refactor-storm', name: 'Refactor storm', hint: '15 edits in one turn', short: '15 edits in a turn' },
  { id: 'night-owl', name: 'Night owl', hint: 'Finish a turn after midnight', short: 'after midnight' },
  { id: 'streak-5', name: 'Five in a row', hint: 'Work five days in a row', short: '5 days in a row' },
  { id: 'streak-10', name: 'Ten in a row', hint: 'Work ten days in a row', short: '10 days in a row' },
  { id: 'unstoppable', name: 'Unstoppable', hint: '50 tool calls in a row without an error', short: '50 calls, no error' },
  { id: 'test-pilot', name: 'Test pilot', hint: 'Run the tests 50 times', short: 'run tests 50 times' },
  { id: 'shipper', name: 'Shipper', hint: 'Open 10 pull requests', short: 'open 10 PRs' },
  { id: 'centurion', name: 'Centurion', hint: 'Finish 100 turns', short: 'finish 100 turns' },
  { id: 'quest-master', name: 'Quest master', hint: 'Claim all three quests in one day', short: 'all 3 in a day' },
] as const
type BadgeId = (typeof BADGES)[number]['id']

const TITLES: ReadonlyArray<readonly [number, string]> = [
  [30, 'Legend'],
  [21, 'Master'],
  [16, 'Architect'],
  [12, 'Tech lead'],
  [8, 'Senior'],
  [5, 'Developer'],
  [3, 'Junior'],
  [1, 'Intern'],
]

type QuestKind = keyof Counts | 'xp' | 'combo'
type Quest = { id: string; text: string; kind: QuestKind; target: number; reward: number }

const QUESTS: readonly Quest[] = [
  { id: 'tests-3', text: 'Run the tests 3 times', kind: 'tests', target: 3, reward: 40 },
  { id: 'commits-2', text: 'Make 2 commits', kind: 'commits', target: 2, reward: 40 },
  { id: 'edits-10', text: 'Make 10 edits', kind: 'edits', target: 10, reward: 30 },
  { id: 'turns-5', text: 'Finish 5 turns', kind: 'turns', target: 5, reward: 25 },
  { id: 'tools-40', text: 'Make 40 tool calls', kind: 'tools', target: 40, reward: 30 },
  { id: 'push-1', text: 'Push a branch', kind: 'pushes', target: 1, reward: 25 },
  { id: 'build-2', text: 'Run 2 builds', kind: 'builds', target: 2, reward: 30 },
  { id: 'xp-150', text: 'Earn 150 XP today', kind: 'xp', target: 150, reward: 40 },
  { id: 'combo-20', text: 'Reach a 20 combo', kind: 'combo', target: 20, reward: 35 },
  { id: 'pr-1', text: 'Open a pull request', kind: 'prs', target: 1, reward: 60 },
]
const QUESTS_A_DAY = 3
const MAX_RESTS = 2

type Milestone = { kind: 'prs' | 'commits' | 'pushes' | 'tests' | 'builds'; xp: number; pattern: RegExp }

// A milestone counts only where a command starts (the line's start, or after &&, ||, ;, | or a
// paren, past VAR=value prefixes), so `cat jest.config.js` or `which tsc` earn nothing; badges
// are for good, so a mention must never unlock one.
const AT = String.raw`(?:^|&&|\|\||[;|(\n])\s*(?:\w+=\S*\s+)*`
const NOT_A_LOOK = String.raw`(?![^;&|\n]*\s--(?:version|help)\b)`
const GIT = String.raw`git\s+(?:-[Cc]\s+\S+\s+)*`
const startsWith = (body: string) => new RegExp(`${AT}(?:${body})${NOT_A_LOOK}`)

// Quoted text is what a command says, not what it runs: `echo "yarn test"` runs no tests. A heredoc's body is text
// written into a file or a pipe, so it goes first, up to its closing word; what follows that word still runs.
const unquoted = (command: string) =>
  command
    .replace(/<<-?[ \t]*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2(?!\w)/g, '$3')
    .replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, "''")

const MILESTONES: readonly Milestone[] = [
  { kind: 'prs', xp: 25, pattern: startsWith(String.raw`(?:az\s+repos|gh)\s+pr\s+create\b|glab\s+mr\s+create\b|hub\s+pull-request\b`) },
  { kind: 'commits', xp: 15, pattern: startsWith(String.raw`${GIT}commit\b`) },
  { kind: 'pushes', xp: 10, pattern: startsWith(String.raw`${GIT}push\b`) },
  {
    kind: 'tests',
    xp: 15,
    // JS, .NET and Python first, then the other toolchains' own test commands. Maven and Gradle take their goals after
    // flags and `clean`; a workspace or filter names its package before the script.
    pattern: startsWith(
      String.raw`(?:(?:npx|bunx)\s+|(?:yarn|pnpm|bun)\s+(?:run\s+)?|(?:uv|poetry|pipenv)\s+run\s+|python3?\s+-m\s+)?(?:vitest|jest|pytest)\b` +
        String.raw`|(?:yarn|npm|pnpm|bun)\s+(?:(?:workspace|--filter|-F|-w)\s+\S+\s+)?(?:run\s+)?test\b|(?:npx\s+)?(?:dotnet|playwright|claude\s+plugin)\s+test\b` +
        String.raw`|(?:go|cargo|deno|swift|mix|make)\s+test\b|cargo\s+nextest\s+run\b|python3?\s+-m\s+unittest\b` +
        String.raw`|(?:mvn|\.\/mvnw)\s+(?:(?:-\S+|clean)\s+)*(?:test|verify)\b|(?:gradle|\.\/gradlew)\s+(?:(?:-\S+|clean)\s+)*test\b` +
        String.raw`|(?:bundle\s+exec\s+)?(?:rspec\b|rails\s+test\b)|(?:vendor\/bin\/)?phpunit\b`,
    ),
  },
  {
    kind: 'builds',
    xp: 10,
    pattern: startsWith(
      String.raw`(?:yarn|npm|pnpm|bun)\s+(?:(?:workspace|--filter|-F|-w)\s+\S+\s+)?(?:run\s+)?build\b|(?:dotnet|go|cargo|swift)\s+build\b` +
        String.raw`|(?:npx\s+)?tsc\s+(?:-p|-b|--build|--noEmit)\b|(?:mvn|\.\/mvnw)\s+(?:(?:-\S+|clean)\s+)*(?:package|install|compile)\b` +
        String.raw`|(?:gradle|\.\/gradlew)\s+(?:(?:-\S+|clean)\s+)*(?:build|assemble)\b|make\s+build\b`,
    ),
  },
]

const SPINNER_WORDS = [
  'Brewing tea',
  'Refilling the coffee',
  'Interrogating the bug',
  'Kneading the code',
  'Persuading the tests',
  'Reading the stack trace',
  'Negotiating with a merge conflict',
  'Searching for a variable name',
  'Calming the linter',
  'Sorting the imports',
  'Watering the plant',
  'Lighting the lanterns',
  'Waiting for webpack',
  'Explaining it to the rubber duck',
  'Winding the clock',
  'Petting the cat',
  'Untangling a regex',
  'Waiting for the build',
  'Polishing the README',
  'Counting semicolons',
  'Warming the cache',
  'Keeping promises',
  'Aligning pixels',
  'Feeding the mascot',
]

const BOARD_URL = 'https://code-quest.harundogdu06.workers.dev'
const NETWORK_TIMEOUT_MS = 4000
const SYNC_EVERY_MS = 60_000
const NAME_RULE = /^[\p{L}\p{N} ._-]{2,24}$/u

// ---------------------------------------------------------------- state

const EMPTY_COUNTS: Counts = { turns: 0, tools: 0, edits: 0, tests: 0, commits: 0, pushes: 0, prs: 0, builds: 0 }
const EMPTY_GAIN: Gain = { xp: 0, counts: {}, badges: [], bestCombo: 0 }
const EMPTY_TURN: TurnTally = { xp: 0, edits: 0, badges: [], levelUp: 0 }
const EMPTY_PROFILE: Profile = {
  xp: 0,
  day: '',
  todayXp: 0,
  streak: 0,
  bestStreak: 0,
  bestCombo: 0,
  counts: EMPTY_COUNTS,
  badges: [],
  today: EMPTY_COUNTS,
  todayCombo: 0,
  claimed: [],
  chestDay: '',
  chests: 0,
  rests: 0,
  restedOn: '',
  restsSpent: 0,
  workDay: '',
}
const EMPTY_GAME: Game = {
  profile: EMPTY_PROFILE,
  live: { combo: 0, hadRedTest: false, pending: EMPTY_GAIN, turn: EMPTY_TURN, mood: 'idle', moodAt: 0, activeAt: 0 },
}

// Bump the tag when Game's fields change: a reload keeps what the old code stored.
const game = atom({ plugin: 'code-quest', key: 'game' } as const, EMPTY_GAME, { shape: 'game-5' })
const word = atom({ plugin: 'code-quest', key: 'word' } as const, '')
const isHidden = atom({ plugin: 'code-quest', key: 'isHidden' } as const, false)
const tab = atom({ plugin: 'code-quest', key: 'tab' } as const, 'none' as Tab)
const collapse = atom({ plugin: 'code-quest', key: 'collapse' } as const, 'full' as Collapse)
const isCtxShown = atom({ plugin: 'code-quest', key: 'isCtxShown' } as const, false)
const isCalm = atom({ plugin: 'code-quest', key: 'isCalm' } as const, false)
// Open for this session only: a band that was left open does not grow by two rows next time.
const isCustomizing = atom({ plugin: 'code-quest', key: 'isCustomizing' } as const, false)
// Both session-only: a band that was left filtered or showing the share card does not open that way next time.
const badgeFilter = atom({ plugin: 'code-quest', key: 'badgeFilter' } as const, 'all' as BadgeFilter)
const isSharing = atom({ plugin: 'code-quest', key: 'isSharing' } as const, false)
const agentWork = atom({ plugin: 'code-quest', key: 'agentWork' } as const, 'idle' as AgentWork)
const doneAt = atom({ plugin: 'code-quest', key: 'doneAt' } as const, 0)
const levelUpAt = atom({ plugin: 'code-quest', key: 'levelUpAt' } as const, 0)
const chestWin = atom({ plugin: 'code-quest', key: 'chestWin' } as const, 0)
const chestFind = atom({ plugin: 'code-quest', key: 'chestFind' } as const, '')
const isChestFresh = atom({ plugin: 'code-quest', key: 'isChestFresh' } as const, false)
const finds = atom({ plugin: 'code-quest', key: 'finds' } as const, [] as string[])
const sightings = atom({ plugin: 'code-quest', key: 'sightings' } as const, [] as string[])
const seat = atom({ plugin: 'code-quest', key: 'seat' } as const, null as Seat | null)
const board = atom({ plugin: 'code-quest', key: 'board' } as const, null as Board | null)
const note = atom({ plugin: 'code-quest', key: 'note' } as const, '')
const decor = atom({ plugin: 'code-quest', key: 'decor' } as const, DEFAULT_DECOR as Decor)
const decorSlot = atom({ plugin: 'code-quest', key: 'decorSlot' } as const, '')
const isVisitOpen = atom({ plugin: 'code-quest', key: 'isVisitOpen' } as const, false)
// The room code of a friend's room being visited, for this session only; '' at home.
const visiting = atom({ plugin: 'code-quest', key: 'visiting' } as const, '')
const waitingOn = atom({ plugin: 'code-quest', key: 'waitingOn' } as const, '')
// Bumped every few minutes so the band redraws and the room's clock is drawn afresh.
const tick = atom({ plugin: 'code-quest', key: 'tick' } as const, 0)
const EMPTY_CREW: Crew = { rows: [], done: 0, stopped: 0 }
const crew = atom({ plugin: 'code-quest', key: 'crew' } as const, EMPTY_CREW)
const recaps = { plugin: 'code-quest', key: 'recaps' } as const

const STORE_KEY = 'profile'
// The leaderboard token lives apart, so no profile write can ever drop it.
const PLAYER_KEY = 'player'

// ---------------------------------------------------------------- levels and days

const xpToNext = (level: number) => 100 + 50 * (level - 1)

const levelOf = (xp: number) => {
  let level = 1
  let into = xp
  while (into >= xpToNext(level)) {
    into -= xpToNext(level)
    level += 1
  }

  return { level, into, need: xpToNext(level) }
}

const titleOf = (level: number) => TITLES.find(([from]) => level >= from)?.[1] ?? 'Intern'
const badgeName = (id: string) => BADGES.find(badge => badge.id === id)?.name ?? id

const pad = (n: number) => String(n).padStart(2, '0')

const dayKey = (ms: number) => {
  const d = new Date(ms)

  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Whole days from one day key to another, counted at local noon so a clock change cannot shift them.
const daysBetween = (from: string, to: string) => {
  const noon = (key: string) => {
    const [year = 0, month = 1, date = 1] = key.split('-').map(Number)

    return new Date(year, month - 1, date, 12).getTime()
  }

  return Math.round((noon(to) - noon(from)) / 86_400_000)
}

// A stored day is still today's when it is today, or one day ahead: a clock that moved west reads a date behind the
// one it wrote. More than that is a wrong clock once, and the day rolls on rather than stay stuck.
const isCurrentDay = (day: string, today: string) => day === today || (day > today && daysBetween(today, day) <= 1)

// The days nobody worked between the last worked day and today: 0 when that was yesterday.
const missedSince = (p: Profile, today: string) => (p.workDay === '' ? Number.POSITIVE_INFINITY : daysBetween(p.workDay, today) - 1)

// Starts today's counters: the day's XP, counts, combo and claims. Opening the chest or claiming a quest does this
// and no more, so a day with only the chest opened is not a day worked.
const rollCounters = (p: Profile, now: number): Profile => {
  const today = dayKey(now)
  if (isCurrentDay(p.day, today)) {
    return p
  }

  return { ...p, day: today, todayXp: 0, today: EMPTY_COUNTS, todayCombo: 0, claimed: [] }
}

// Counts today as worked: the streak goes on from the last worked day when rest days cover the days between, or
// starts again. A broken streak keeps its rest days for the next one. Only saved work, a finished turn or a call that
// ran, comes here.
const rollStreak = (p: Profile, now: number): Profile => {
  const today = dayKey(now)
  if (isCurrentDay(p.workDay, today)) {
    return p
  }
  const missed = missedSince(p, today)
  const isKept = p.streak > 0 && missed >= 0 && missed <= p.rests
  const spent = isKept ? missed : 0
  const streak = isKept ? p.streak + 1 : 1

  return {
    ...p,
    workDay: today,
    streak,
    bestStreak: Math.max(p.bestStreak, streak),
    rests: p.rests - spent,
    restedOn: spent > 0 ? today : p.restedOn,
    restsSpent: spent > 0 ? spent : p.restsSpent,
  }
}

const rollDay = (p: Profile, now: number): Profile => rollStreak(rollCounters(p, now), now)

// How many rest days this roll into today spent: none when the stored profile had already rolled.
const restsSpentBy = (before: Profile, after: Profile) =>
  after.workDay !== before.workDay && after.restedOn === after.workDay ? after.restsSpent : 0

// Before today's first turn the streak is still alive if yesterday counted, or rest days cover the gap.
const standingStreak = (p: Profile, now: number) => {
  const today = dayKey(now)
  const missed = missedSince(p, today)

  return isCurrentDay(p.workDay, today) || (missed >= 0 && missed <= p.rests) ? p.streak : 0
}

// Three quests a day, the same in every session: picked from the date.
const questsOf = (day: string): Quest[] => {
  let seed = 0
  for (const ch of day) {
    seed = (seed * 31 + ch.charCodeAt(0)) >>> 0
  }
  const pool = [...QUESTS]
  const picked: Quest[] = []
  while (picked.length < QUESTS_A_DAY && pool.length > 0) {
    // In 32-bit integer steps: a plain product passes 2^53, drops the seed's low bits and picks the same quest daily.
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
    const [quest] = pool.splice(seed % pool.length, 1)
    if (quest !== undefined) {
      picked.push(quest)
    }
  }

  return picked
}

// ---------------------------------------------------------------- gains

const addCounts = <T extends Partial<Counts>>(a: T, b: Partial<Counts>): T => {
  const sum: Partial<Counts> = { ...a }
  for (const key of COUNT_KEYS) {
    const add = b[key] ?? 0
    if (add !== 0) {
      sum[key] = (sum[key] ?? 0) + add
    }
  }

  return sum as T
}

const subtractGain = (a: Gain, b: Gain): Gain => {
  const counts: Partial<Counts> = {}
  for (const key of COUNT_KEYS) {
    const left = (a.counts[key] ?? 0) - (b.counts[key] ?? 0)
    if (left > 0) {
      counts[key] = left
    }
  }

  return {
    xp: a.xp - b.xp,
    counts,
    badges: a.badges.filter(id => !b.badges.includes(id)),
    bestCombo: a.bestCombo > b.bestCombo ? a.bestCombo : 0,
  }
}

const isEmptyGain = (g: Gain) =>
  g.xp === 0 && g.badges.length === 0 && COUNT_KEYS.every(key => (g.counts[key] ?? 0) === 0)

const applyGain = (p: Profile, g: Gain): Profile => ({
  ...p,
  xp: p.xp + g.xp,
  todayXp: p.todayXp + g.xp,
  bestCombo: Math.max(p.bestCombo, g.bestCombo),
  todayCombo: Math.max(p.todayCombo, g.bestCombo),
  counts: addCounts(p.counts, g.counts),
  today: addCounts(p.today, g.counts),
  badges: [...p.badges, ...g.badges.filter(id => !p.badges.includes(id))],
})

const toNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const toStrings = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

const toCounts = (raw: unknown): Counts => {
  const c = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const counts = { ...EMPTY_COUNTS }
  for (const key of COUNT_KEYS) {
    counts[key] = toNumber(c[key])
  }

  return counts
}

// The store outlives every version of this file, so it is read field by field.
const toProfile = (raw: unknown): Profile => {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}

  return {
    xp: toNumber(r.xp),
    day: typeof r.day === 'string' ? r.day : '',
    todayXp: toNumber(r.todayXp),
    streak: toNumber(r.streak),
    bestStreak: toNumber(r.bestStreak),
    bestCombo: toNumber(r.bestCombo),
    counts: toCounts(r.counts),
    badges: toStrings(r.badges),
    today: toCounts(r.today),
    todayCombo: toNumber(r.todayCombo),
    claimed: toStrings(r.claimed),
    chestDay: typeof r.chestDay === 'string' ? r.chestDay : '',
    chests: toNumber(r.chests),
    rests: Math.min(MAX_RESTS, Math.max(0, toNumber(r.rests))),
    restedOn: typeof r.restedOn === 'string' ? r.restedOn : '',
    restsSpent: toNumber(r.restsSpent),
    // Older versions kept one day for both: their last day is their last worked day.
    workDay: typeof r.workDay === 'string' ? r.workDay : typeof r.day === 'string' ? r.day : '',
  }
}

type Award = {
  xp: number
  counts: Partial<Counts>
  combo: number
  edits: number
  checks: Partial<Record<BadgeId, boolean>>
}

type Settled = { game: Game; fresh: BadgeId[]; levelUp: number }

const award = (g: Game, a: Award): Settled => {
  const { profile, live } = g
  const totals = addCounts(addCounts(profile.counts, live.pending.counts), a.counts)
  const checks: Partial<Record<BadgeId, boolean>> = {
    ...a.checks,
    centurion: totals.turns >= 100,
    'test-pilot': totals.tests >= 50,
    shipper: totals.prs >= 10,
  }
  const owned = new Set<string>([...profile.badges, ...live.pending.badges])
  const fresh = BADGES.filter(badge => checks[badge.id] === true && !owned.has(badge.id)).map(badge => badge.id)
  const xp = a.xp + fresh.length * BADGE_XP
  const shownXp = profile.xp + live.pending.xp
  const before = levelOf(shownXp).level
  const after = levelOf(shownXp + xp).level
  const levelUp = after > before ? after : 0

  return {
    fresh,
    levelUp,
    game: {
      profile,
      live: {
        ...live,
        pending: {
          xp: live.pending.xp + xp,
          counts: addCounts(live.pending.counts, a.counts),
          badges: [...live.pending.badges, ...fresh],
          bestCombo: Math.max(live.pending.bestCombo, a.combo),
        },
        turn: {
          xp: live.turn.xp + xp,
          edits: live.turn.edits + a.edits,
          badges: [...live.turn.badges, ...fresh],
          levelUp: levelUp > 0 ? levelUp : live.turn.levelUp,
        },
      },
    },
  }
}

// `isDenied`: the person refused the call, so nothing ran and nothing failed.
type Outcome = { tool: string; isOk: boolean; isDenied: boolean; milestones: readonly Milestone[]; now: number }

// From the 25th call in a row without an error, each call that pays pays 1 more: on calls worth 1 or 2 a percentage
// would round away.
const COMBO_FROM = 25
const comboBonus = (base: number, combo: number) => (base > 0 && combo >= COMBO_FROM ? 1 : 0)
// Reading and searching earn nothing; a shell command 1, an edit or a subagent 2.
const toolXp = (tool: string) => (EDIT_TOOLS.has(tool) || AGENT_TOOLS.has(tool) ? 2 : tool === 'Bash' ? 1 : 0)

const withMood = (s: Settled, mood: Mood, now: number): Settled => ({
  ...s,
  game: { ...s.game, live: { ...s.game.live, mood, moodAt: mood === 'idle' ? s.game.live.moodAt : now, activeAt: now } },
})

const settleTool = (g: Game, o: Outcome): Settled => {
  const kinds = new Set(o.milestones.map(m => m.kind))
  if (!o.isOk) {
    const hadRedTest = g.live.hadRedTest || (kinds.has('tests') && !o.isDenied)

    return { game: { ...g, live: { ...g.live, combo: 0, hadRedTest, mood: 'sad', moodAt: o.now, activeAt: o.now } }, fresh: [], levelUp: 0 }
  }
  const combo = g.live.combo + 1
  const isEdit = EDIT_TOOLS.has(o.tool)
  const isGreen = kinds.has('tests')
  const counts: Partial<Counts> = { tools: 1 }
  if (isEdit) {
    counts.edits = 1
  }
  for (const kind of kinds) {
    counts[kind] = 1
  }
  // A chained command counts all it ran, for the quests and the badges, and pays the biggest of them: a commit and a
  // push in one line is not worth more than the same work typed as two.
  const milestoneXp = Math.max(0, ...o.milestones.map(m => m.xp))
  const live: Live = { ...g.live, combo, hadRedTest: isGreen ? false : g.live.hadRedTest }
  const callsToday = rollDay(g.profile, o.now).today.tools + (g.live.pending.counts.tools ?? 0)
  const settled = award(
    { ...g, live },
    {
      xp: (callsToday < TOOL_XP_CALLS_A_DAY ? toolXp(o.tool) + comboBonus(toolXp(o.tool), combo) : 0) + milestoneXp,
      counts,
      combo,
      edits: isEdit ? 1 : 0,
      checks: {
        'green-light': isGreen,
        'red-to-green': isGreen && g.live.hadRedTest,
        'first-commit': kinds.has('commits'),
        'first-pr': kinds.has('prs'),
        'flow-25': combo >= 25,
        unstoppable: combo >= 50,
        'refactor-storm': g.live.turn.edits + (isEdit ? 1 : 0) >= 15,
      },
    },
  )
  const isBig = [...kinds].some(kind => kind !== 'builds')

  return withMood(settled, isBig || settled.fresh.length > 0 || settled.levelUp > 0 ? 'cheer' : 'idle', o.now)
}

const settleTurn = (g: Game, now: number): Settled => {
  const streak = rollDay(g.profile, now).streak

  return award(g, {
    xp: TURN_XP,
    counts: { turns: 1 },
    combo: 0,
    edits: 0,
    checks: {
      'first-step': true,
      'night-owl': new Date(now).getHours() < 5,
      'streak-5': streak >= 5,
      'streak-10': streak >= 10,
    },
  })
}

// What the band shows: the stored profile with this session's unsaved gain on top.
const viewOf = (g: Game, now: number) => {
  const { profile, live } = g
  const hasPending = !isEmptyGain(live.pending)
  // Rest days are spent by today's first saved work, so until then the stored count stands.
  const settled = hasPending ? rollDay(profile, now) : profile
  const shown = applyGain(settled, live.pending)
  const isToday = isCurrentDay(shown.day, dayKey(now))
  const { level, into, need } = levelOf(shown.xp)
  const today = isToday ? shown.today : EMPTY_COUNTS
  const todayXp = isToday ? shown.todayXp : 0
  // Today's calls already carry the run into the pending gain; a run that began before midnight is yesterday's.
  const todayCombo = isToday ? shown.todayCombo : 0
  const claimed = isToday ? shown.claimed : []
  const quests = questsOf(dayKey(now)).map(quest => {
    const done = quest.kind === 'xp' ? todayXp : quest.kind === 'combo' ? todayCombo : today[quest.kind]

    // Three claims a day, whichever three: a day that already had them has none left, as claimQuests holds it.
    return { ...quest, done: Math.min(done, quest.target), isClaimed: claimed.includes(quest.id) || claimed.length >= QUESTS_A_DAY }
  })

  return {
    level,
    into,
    need,
    title: titleOf(level),
    xp: shown.xp,
    streak: hasPending ? shown.streak : standingStreak(profile, now),
    bestStreak: shown.bestStreak,
    combo: live.combo,
    bestCombo: Math.max(shown.bestCombo, live.combo),
    todayXp,
    today,
    todayCombo,
    counts: shown.counts,
    badges: shown.badges,
    quests,
    isChestReady: !isCurrentDay(profile.chestDay, dayKey(now)),
    mood: live.mood,
    rests: settled.rests,
    restsSpentToday: settled.restedOn === dayKey(now) ? settled.restsSpent : 0,
  }
}

type View = ReturnType<typeof viewOf>

const claimable = (v: View) => v.quests.filter(quest => quest.done >= quest.target && !quest.isClaimed)

// How far along a counted badge is: what is done, what it needs and what the count is of.
type Progress = readonly [have: number, need: number, unit: string]

const badgeProgress = (id: BadgeId, v: View): Progress | null => {
  const c = v.counts
  switch (id) {
    case 'flow-25':
      return [v.bestCombo, 25, 'calls']
    case 'unstoppable':
      return [v.bestCombo, 50, 'calls']
    // Earned by the streak you are on, so counted from it: a best streak that broke is no part of the way there.
    case 'streak-5':
      return [v.streak, 5, 'days']
    case 'streak-10':
      return [v.streak, 10, 'days']
    case 'test-pilot':
      return [c.tests, 50, 'test runs']
    case 'shipper':
      return [c.prs, 10, 'PRs']
    case 'centurion':
      return [c.turns, 100, 'turns']
    default:
      return null
  }
}

const lockedByProgress = (v: View) => {
  const owned = new Set(v.badges)
  const open = BADGES.filter(badge => !owned.has(badge.id)).map(badge => {
    const progress = badgeProgress(badge.id, v)

    return { badge, progress, share: progress === null ? 0 : Math.min(1, progress[0] / progress[1]) }
  })
  open.sort((a, b) => b.share - a.share)

  return open
}

// What the host last handed the band, in its own units: `/quest` prints it, so a screenshot of a band that looks wrong
// comes with the numbers the layout was made from.
let bandSeen = ''
const BAND_SEEN_KEY = 'band-seen'

const summaryOf = (v: View, joined: Seat | null, sky: SkyEvent | null, found: readonly string[], book: string) => {
  const c = v.counts
  const owned = new Set(v.badges)

  return [
    `**Lv ${v.level} · ${v.title}** · ${v.into}/${v.need} XP · ${v.xp} XP in total`,
    '',
    `🔥 Streak: ${v.streak} days (best ${v.bestStreak}) · ⚡ Best combo: ${v.bestCombo} · Today: +${v.todayXp} XP`,
    '',
    `Rest days: ${v.rests} of ${MAX_RESTS} · claim all three quests in a day to bank one; a missed day spends one`,
    '',
    `Turns ${c.turns} · Edits ${c.edits} · Tests ${c.tests} · Commits ${c.commits} · Pushes ${c.pushes} · PRs ${c.prs} · Builds ${c.builds}`,
    '',
    ...(sky === null ? [] : [`Sky: ${sky.label}`, '']),
    '**Today’s quests**',
    '',
    ...v.quests.map(
      quest =>
        `- ${quest.isClaimed ? '✅' : quest.done >= quest.target ? '🎁' : '⬜'} ${quest.text} (${quest.done}/${quest.target}) · +${quest.reward} XP`,
    ),
    '',
    `**Badges ${BADGES.filter(badge => owned.has(badge.id)).length}/${BADGES.length}**`,
    '',
    ...BADGES.map(badge => (owned.has(badge.id) ? `- 🏆 ${badge.name}` : `- 🔒 ${badge.name}: ${badge.hint}`)),
    '',
    `**Keepsakes ${found.length}/${FINDS.length}**${found.length > 0 ? `: ${found.map(id => findOf(id)?.name ?? id).join(', ')}` : ', from the daily chest'}`,
    '',
    book,
    '',
    joined === null
      ? 'Leaderboard: not joined. `/quest join <nickname>` shares only your nickname, level, XP, streak and badge count.'
      : `Leaderboard: playing as **${joined.name}**. \`/quest leave\` removes you.`,
    '',
    '`/quest claim` · `/quest chest` · `/quest card` · `/quest ranks` · `/quest hide` · `/quest show`',
    ...(bandSeen === '' ? [] : ['', `Band: ${bandSeen}`]),
  ].join('\n')
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

// Today as a few plain lines to paste into a chat: counts and the room only, never a path, a
// repository or the nickname.
const cardOf = (v: View, sky: SkyEvent | null, found: number, species: string) => {
  const owned = BADGES.filter(badge => v.badges.includes(badge.id)).length
  const today = [
    `+${v.todayXp} XP`,
    v.today.turns > 0 ? plural(v.today.turns, 'turn') : '',
    v.today.tests > 0 ? plural(v.today.tests, 'test run') : '',
    v.today.commits > 0 ? plural(v.today.commits, 'commit') : '',
    v.today.prs > 0 ? plural(v.today.prs, 'pull request') : '',
    v.todayCombo >= 3 ? `best combo ${v.todayCombo}` : '',
    `quests ${v.quests.filter(quest => quest.isClaimed).length}/${QUESTS_A_DAY}`,
  ]

  return [
    `Code Quest · Lv ${v.level} ${v.title} · ${stageNameFor(v.level, species)} companion`,
    [v.streak > 0 ? `${v.streak}-day streak` : '', `${owned}/${BADGES.length} badges`, found > 0 ? `${found}/${FINDS.length} keepsakes` : '']
      .filter(part => part !== '')
      .join(' · '),
    `Today: ${today.filter(part => part !== '').join(' · ')}`,
    ...(sky === null ? [] : [`Sky: ${sky.label}`]),
  ].join('\n')
}

// ---------------------------------------------------------------- drawings

// The wall lists what is earned first, then what is under way, closest first, then the rest.
const wallItemsOf = (v: View): WallItem[] => {
  const owned = new Set(v.badges)
  const item = (badge: (typeof BADGES)[number], kind: WallItem['kind'], progress: Progress | null): WallItem => ({
    id: badge.id,
    name: badge.name,
    short: badge.short,
    kind,
    progress: progress === null ? null : [progress[0], progress[1]],
  })
  const earned = BADGES.filter(badge => owned.has(badge.id)).map(badge => item(badge, 'earned', null))
  const open = lockedByProgress(v)
  const underWay = open.filter(({ progress }) => progress !== null && progress[0] > 0).map(({ badge, progress }) => item(badge, 'progress', progress))
  const rest = open.filter(({ progress }) => progress === null || progress[0] === 0).map(({ badge }) => item(badge, 'locked', null))

  return [...earned, ...underWay, ...rest]
}

const BADGE_FILTERS: ReadonlyArray<readonly [BadgeFilter, string]> = [
  ['all', 'All'],
  ['unlocked', 'Unlocked'],
  ['progress', 'In progress'],
  ['relics', 'Relics'],
]

const wallKindOf: Record<Exclude<BadgeFilter, 'all' | 'relics'>, WallItem['kind']> = { unlocked: 'earned', progress: 'progress' }

const filterWall = (items: readonly WallItem[], filter: BadgeFilter) =>
  filter === 'relics' ? [] : filter === 'all' ? [...items] : items.filter(item => item.kind === wallKindOf[filter])

// The one line naming what is closest to done: how many more it takes, or for a badge with no count what earns it.
const nextLineOf = (v: View) => {
  const next = lockedByProgress(v)[0]
  if (next === undefined) {
    return `All ${BADGES.length} badges earned`
  }
  const { badge, progress } = next

  if (progress === null || progress[0] === 0) {
    return `Next: ${badge.name}, ${badge.short}`
  }
  // A streak that reached its count today is awarded when the turn ends; until then nothing is left to do.
  const left = progress[1] - progress[0]

  if (left <= 0) {
    return `Next: ${badge.name}, earned when this turn ends`
  }
  // A run of calls is counted from your best one, and the next run starts from nothing: say the best, not what is left.
  return progress[2] === 'calls' ? `Next: ${badge.name}, best run ${progress[0]} of ${progress[1]} calls` : `Next: ${badge.name}, ${left} more ${progress[2]}`
}

// The Relics filter's counts and the Next line need cells the filter row only has on a roomy band.
const FILTER_COUNTS_COLUMNS = 72

// The steps the band folds in, in order, until it fits the window: 0 as designed, 1 the agents on one row, 2 the header
// on one row, 3 the room below its floor, 4 the open tab as one row.
const TIGHT_ROOM_STEP = 3
const SUMMARY_STEP = 4

// What a drawn tree takes in height where there are pictures, by the band's ruler: a row for a line of text or a control,
// a picture at its own height, a frame one row more; a row of children as tall as the tallest, a column the sum. The
// band measures itself with it, so whatever it plans it is held to the window it is drawn in.
const drawnHeight = (node: unknown): number => {
  if (Array.isArray(node)) {
    return node.reduce((sum: number, child) => sum + drawnHeight(child), 0)
  }
  if (typeof node !== 'object' || node === null) {
    return 0
  }
  const { type, props = {}, children = [] } = node as { type?: string; props?: Record<string, unknown>; children?: unknown[] }
  if (type === 'Svg') {
    return Number(props.height ?? 0)
  }
  if (type !== 'Box') {
    return THEME.band.row
  }
  const kids = children.flat(Infinity).filter(child => typeof child === 'object' && child !== null)
  const heights = kids.map(drawnHeight)
  const inner = props.flexDirection === 'row' ? Math.max(0, ...heights) : heights.reduce((sum, h) => sum + h, 0)

  return inner + (props.borderStyle === undefined ? 0 : THEME.band.row)
}

// A sentence in lines of at most `cells`, broken at spaces: the host would wrap it as well, but a row it wraps onto is
// one the band cannot count, so it is laid out in rows the band draws and measures itself.
const wordLines = (text: string, cells: number): string[] =>
  text.split(' ').reduce<string[]>((lines, word) => {
    const last = lines[lines.length - 1]
    if (last !== undefined && cellsOf(last) + 1 + cellsOf(word) <= cells) {
      return [...lines.slice(0, -1), `${last} ${word}`]
    }

    return [...lines, word]
  }, [])
const JOIN_LINE = 'Join the global leaderboard. Only your nickname, level, XP, streak and badge count are shared.'

type WallPlan = { columns: number; shown: WallItem[]; hidden: number; hasBook: boolean; hasRelics: boolean }

// Fits the wall under `panelPx`, the height the tab body may take: every medal when they fit, otherwise the closest rows and a "more"
// chip. What is left over takes the sky book line, then the keepsake strip, which is the first thing to fold behind the Relics filter.
// The filter row above the wall is one text row; one row of medals stays whatever the height, as a wall of none would slice the list.
const planWall = (slotPx: number, items: readonly WallItem[], filter: BadgeFilter, panelPx: number): WallPlan => {
  const columns = wallColumns(slotPx)
  const { row: textRow } = THEME.band
  const room = panelPx - textRow
  // The Relics filter's shelf is the keepsakes with their names, whatever the height: the names are what it is for.
  if (filter === 'relics') {
    return { columns, shown: [], hidden: 0, hasBook: room - relicsSvg([], slotPx, true).height >= textRow, hasRelics: false }
  }
  const rows = Math.min(Math.ceil(items.length / columns), Math.max(1, Math.floor(room / THEME.badgeWall.row)))
  const slots = rows * columns
  const isCut = items.length > slots
  const left = room - rows * THEME.badgeWall.row
  const hasBook = left >= textRow
  const stripRow = relicsSvg([], slotPx).height

  return {
    columns,
    shown: isCut ? items.slice(0, slots - 1) : [...items],
    hidden: isCut ? items.length - (slots - 1) : 0,
    hasBook,
    hasRelics: filter === 'all' && left - (hasBook ? textRow : 0) >= stripRow,
  }
}

// The install row sits in a round frame: its line and the frame's two edges.
const INSTALL_ROWS = 2

type RanksPlan = { isPicture: boolean; isZoomed: boolean; zoom: number; hasInstall: boolean; listRows: number }

// Fits the ranks under `panelPx`, less the period row where it is in the panel: the zoomed podium where the slot is wide and
// it fits, then the podium at its own size with its places as text, then the places as a text list, as many of them as the height
// holds with a row kept for where you stand. The install row goes where it fits after what is drawn.
const planRanks = (slotPx: number, panelPx: number): RanksPlan => {
  const { row: textRow } = THEME.band
  const canZoom = slotPx >= PODIUM_ZOOM_PX
  const hasRight = canZoom && slotPx >= PODIUM_SIDE_PX
  // Without a column beside it, the podium has its places under it: one under a zoomed one, a few and you under a small one.
  const below = (hasRight ? 0 : PODIUM_LIST_BELOW) * textRow
  // The zoom gives way to the height down to where its labels would read under 11 px.
  const zoom = Math.min(THEME.podium.zoom, (panelPx - below) / THEME.podium.height)
  const zoomed = Math.round(THEME.podium.height * zoom) + below
  // An unlabeled podium has its names as text: beside it where the slot has the width, under it where it has not.
  const small = THEME.podium.height + (slotPx >= PODIUM_SMALL_SIDE_PX ? 0 : (PODIUM_LIST_NARROW + 1) * textRow)
  const install = INSTALL_ROWS * textRow
  if (canZoom && zoom >= PODIUM_LABEL_ZOOM) {
    return { isPicture: true, isZoomed: true, zoom, hasInstall: zoomed + install <= panelPx, listRows: RANK_ROWS }
  }
  if (small <= panelPx) {
    return { isPicture: true, isZoomed: false, zoom: 1, hasInstall: small + install <= panelPx, listRows: RANK_ROWS }
  }
  // One place stays whatever the height, as one row of the wall does.
  const listRows = Math.min(RANK_ROWS, Math.max(1, Math.floor(panelPx / textRow) - 1))

  return { isPicture: false, isZoomed: false, zoom: 1, hasInstall: (listRows + 1) * textRow + install <= panelPx, listRows }
}

// Whether the share card's picture fits under `panelPx` with the panel's own row of buttons; where it does not, the card's text lines stand for it.
const shareFits = (cardHeight: number, panelPx: number): boolean => cardHeight <= panelPx - THEME.band.row

// ---------------------------------------------------------------- engine glue

// A bug in a game must never get in the way of the work: it is said once, then kept quiet.
let hasReported = false
const reportOnce = ($: EngineInterface, error: unknown) => {
  if (hasReported) {
    return
  }
  hasReported = true
  $.ui.log(`code-quest: ${error instanceof Error ? error.message : String(error)}`)
}

const guarded = ($: EngineInterface, work: () => Promise<unknown>) => async () => {
  try {
    await work()
  } catch (error) {
    reportOnce($, error)
  }
}

const announce = ($: EngineInterface, s: { levelUp: number; fresh: readonly string[] }) => {
  const parts: string[] = []
  if (s.levelUp > 0) {
    parts.push(`Level ${s.levelUp}: ${titleOf(s.levelUp)}`)
  }
  if (s.fresh.length > 0) {
    parts.push(`New badge: ${s.fresh.map(badgeName).join(', ')}`)
  }
  if (parts.length > 0) {
    $.ui.toast(`🏆 ${parts.join(' · ')}`)
  }
}

// Said once, by the session whose write spent the rest days.
const announceRest = async ($: EngineInterface, spent: number, streak: number) => {
  if (spent > 0 && !(await read($, isHidden))) {
    $.ui.toast(`${spent === 1 ? 'A rest day' : `${spent} rest days`} kept your ${streak}-day streak going.`)
  }
}

// Several sessions share the store, so every write runs here one at a time: a versioned read,
// the change, a write that lands only on that version, again on a conflict.
let queue: Promise<unknown> = Promise.resolve()
const exclusive = <T,>(work: () => Promise<T>): Promise<T> => {
  const run = queue.then(work, work)
  queue = run.catch(() => undefined)

  return run
}

const refreshProfile = ($: EngineInterface) =>
  exclusive(async () => {
    const profile = toProfile(await $.store.get(STORE_KEY))
    await update($, game, g => ({ ...g, profile }))
  })

const commitProfile = async (
  $: EngineInterface,
  change: (p: Profile) => Profile | null,
  after: (saved: Profile) => Promise<void> = async () => undefined,
) => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const held = await $.store.get(STORE_KEY, { isVersioned: true })
    const next = change(toProfile(held.value))
    if (next === null) {
      return null
    }
    const written = await $.store.set(STORE_KEY, next, { ifVersion: held.version })
    if (written.isSet) {
      await after(next)

      return next
    }
  }

  return null
}

// `at` is when the pending work was done, where that is not now.
const flush = ($: EngineInterface, at?: number) =>
  exclusive(async () => {
    const taken = (await read($, game)).live.pending
    if (isEmptyGain(taken)) {
      return
    }
    const now = at ?? (await $.clock.now())
    const box = { spent: 0 }
    const saved = await commitProfile(
      $,
      p => {
        const rolled = rollDay(p, now)
        box.spent = restsSpentBy(p, rolled)

        // A badge another session saved first is listed once, and so it is paid once.
        const paid = taken.badges.filter(id => p.badges.includes(id)).length * BADGE_XP

        return applyGain(rolled, { ...taken, xp: taken.xp - paid })
      },
      kept => update($, game, g => ({ profile: kept, live: { ...g.live, pending: subtractGain(g.live.pending, taken) } })).then(() => undefined),
    )
    if (saved !== null) {
      await announceRest($, box.spent, saved.streak)
    }
  })

// Work done before midnight is that day's: a turn that runs past it saves what it had to the old day before the new
// day's first step is counted. Pending work only gathers within a turn, and each step moves `activeAt` on.
const keepTheDay = async ($: EngineInterface, now: number) => {
  const { live } = await read($, game)
  if (!isEmptyGain(live.pending) && live.activeAt > 0 && dayKey(live.activeAt) !== dayKey(now)) {
    await flush($, live.activeAt)
  }
}

// `Done` lasts a few seconds after an answered turn. Nothing else redraws the band when they pass, so one
// timer, re-armed by each answer, brings it back to `Idle`.
const DONE_MS = 6000
let doneTimer: { cancel: () => void } | undefined

const markDone = async ($: EngineInterface, now: number) => {
  await update($, doneAt, () => now)
  doneTimer?.cancel()
  doneTimer = $.clock.after(DONE_MS + 200, () => {
    update($, tick, n => n + 1).catch(() => undefined)
  })
}

// What the agent is at, kept only when it changes: an edit tool is coding, a test command is testing, and any other
// call leaves it as it was. The turn's end clears it.
const showWork = async ($: EngineInterface, work: AgentWork | null) => {
  try {
    if (work !== null && (await read($, agentWork)) !== work) {
      await update($, agentWork, () => work)
    }
  } catch (error) {
    reportOnce($, error)
  }
}

const settle = async ($: EngineInterface, step: (g: Game) => Settled) => {
  const box: { settled?: Settled } = {}
  await update($, game, g => {
    box.settled = step(g)

    return box.settled.game
  })
  if (box.settled !== undefined && !(await read($, isHidden))) {
    announce($, box.settled)
  }
}

const placeRecap = async ($: EngineInterface, key: string, recap: { xp: number; levelUp: number; badges: string[]; chest: number }) => {
  if (await read($, isHidden)) {
    return
  }
  const now = await $.clock.now()
  const id = `recap-${key.replace(/[^A-Za-z0-9_-]/g, '').slice(-40)}`
  if (recap.levelUp > 0) {
    await update($, levelUpAt, () => now)
  }
  await $.state.set({ ...recaps, id }, recap)
  await $.ui.place({ id })
}

type Reward = { xp: number; badges: string[]; levelUp: number; chest: number; rest: number }
type Won = Omit<Reward, 'levelUp'>

// A quest or a chest is decided against the stored profile, so two sessions cannot both pay it.
const rewardProfile = ($: EngineInterface, decide: (p: Profile, now: number) => (Won & { profile: Profile }) | null) =>
  exclusive(async (): Promise<Reward | null> => {
    const now = await $.clock.now()
    const box: { won?: Won } = {}
    const pending = (await read($, game)).live.pending.xp
    const saved = await commitProfile($, p => {
      // A prize starts the day's counters but is no work: the streak waits for the first turn or call.
      const outcome = decide(rollCounters(p, now), now)
      if (outcome === null) {
        return null
      }
      box.won = { xp: outcome.xp, badges: outcome.badges, chest: outcome.chest, rest: outcome.rest }

      return outcome.profile
    })
    if (saved === null || box.won === undefined) {
      await refreshProfile$($)

      return null
    }
    const before = levelOf(saved.xp - box.won.xp + pending).level
    const after = levelOf(saved.xp + pending).level
    await update($, game, g => ({ ...g, profile: saved, live: { ...g.live, mood: 'cheer' as Mood, moodAt: now, activeAt: now } }))

    return { ...box.won, levelUp: after > before ? after : 0 }
  })

// The plain read, for use inside the queue where `refreshProfile` would wait on itself.
const refreshProfile$ = async ($: EngineInterface) => {
  const profile = toProfile(await $.store.get(STORE_KEY))
  await update($, game, g => ({ ...g, profile }))
}

const claimQuests = async ($: EngineInterface) => {
  const won = await rewardProfile($, (p, now) => {
    const day = dayKey(now)
    const quests = questsOf(day)
    const todayCombo = p.todayCombo
    const ready = quests.filter(quest => {
      const done = quest.kind === 'xp' ? p.todayXp : quest.kind === 'combo' ? todayCombo : p.today[quest.kind]

      return done >= quest.target && !p.claimed.includes(quest.id)
    }).slice(0, Math.max(0, QUESTS_A_DAY - p.claimed.length))
    if (ready.length === 0) {
      return null
    }
    const claimed = [...p.claimed, ...ready.map(quest => quest.id)]
    // Counted, not matched against today's three: on a day the picks change under an update, the claims made before
    // it still count, so a day banks one rest day and pays three quests at most.
    const isAll = claimed.length >= QUESTS_A_DAY
    const badges = isAll && !p.badges.includes('quest-master') ? ['quest-master'] : []
    const xp = ready.reduce((sum, quest) => sum + quest.reward, 0) + badges.length * BADGE_XP
    // All three in a day banks a rest day; this claim is the one that finished the set.
    const rest = isAll && p.rests < MAX_RESTS ? 1 : 0

    return {
      profile: { ...p, xp: p.xp + xp, todayXp: p.todayXp + xp, claimed, badges: [...p.badges, ...badges], rests: p.rests + rest },
      xp,
      badges,
      chest: 0,
      rest,
    }
  })

  return won
}

// Small prizes are common, a big one is rare: 10 to 50 XP.
const rollChest = () => {
  const r = Math.random()

  return 10 + Math.round(40 * r * r)
}

const openChest = ($: EngineInterface) =>
  rewardProfile($, (p, now) => {
    const day = dayKey(now)
    if (isCurrentDay(p.chestDay, day)) {
      return null
    }
    const xp = rollChest()

    return { profile: { ...p, xp: p.xp + xp, todayXp: p.todayXp + xp, chestDay: day, chests: p.chests + 1 }, xp, badges: [], chest: xp, rest: 0 }
  })

// ---------------------------------------------------------------- leaderboard
// Nothing is sent before `/quest join`; then only the nickname, level, XP, streak and badge count.

type Player = { id: string; name: string; token: string }

const toPlayer = (raw: unknown): Player | null => {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}

  return typeof r.id === 'string' && typeof r.name === 'string' && typeof r.token === 'string'
    ? { id: r.id, name: r.name, token: r.token }
    : null
}

const parse = (text: string): Record<string, unknown> => {
  try {
    const value: unknown = JSON.parse(text)

    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

const call = async ($: EngineInterface, path: string, init: { method?: string; body?: unknown; token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (init.token !== undefined) {
    headers.authorization = `Bearer ${init.token}`
  }
  const response = await $.http.fetch(`${BOARD_URL}${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    timeoutMs: NETWORK_TIMEOUT_MS,
  })

  return { status: response.status, ok: response.ok, data: parse(response.text) }
}

const loadSeat = async ($: EngineInterface) => {
  const player = toPlayer(await $.store.get(PLAYER_KEY))
  await update($, seat, () => (player === null ? null : { id: player.id, name: player.name }))

  return player
}

let lastSync = 0
const sync = async ($: EngineInterface, isForced = false) => {
  const player = toPlayer(await $.store.get(PLAYER_KEY))
  if (player === null) {
    return
  }
  const now = await $.clock.now()
  if (!isForced && now - lastSync < SYNC_EVERY_MS) {
    return
  }
  lastSync = now
  const v = viewOf(await read($, game), now)
  await call($, '/api/score', { method: 'POST', token: player.token, body: { xp: v.xp, streak: v.streak, badges: v.badges.length } })
}

const toRow = (raw: unknown): BoardRow | null => {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}

  return typeof r.name === 'string'
    ? { rank: toNumber(r.rank), name: r.name.slice(0, 24), level: toNumber(r.level), xp: toNumber(r.xp), streak: toNumber(r.streak), badges: toNumber(r.badges) }
    : null
}

const loadBoard = async ($: EngineInterface, period: Period) => {
  const player = toPlayer(await $.store.get(PLAYER_KEY))
  const now = await $.clock.now()
  try {
    const query = player === null ? '' : `&me=${encodeURIComponent(player.id)}`
    const answer = await call($, `/api/board?period=${period}${query}`)
    const rows = Array.isArray(answer.data.rows) ? answer.data.rows.map(toRow).filter((row): row is BoardRow => row !== null) : []
    await update($, board, () => ({
      period,
      rows,
      me: toRow(answer.data.me),
      at: now,
      error: answer.ok ? '' : 'The leaderboard did not answer. Try again in a minute.',
    }))
  } catch {
    await update($, board, () => ({ period, rows: [], me: null, at: now, error: 'The leaderboard is out of reach right now.' }))
  }
}

const join = async ($: EngineInterface, name: string): Promise<string> => {
  const clean = name.trim().replace(/\s+/g, ' ')
  if (!NAME_RULE.test(clean)) {
    return 'A nickname is 2 to 24 letters, digits, spaces, dots, dashes or underscores.'
  }
  const held = toPlayer(await $.store.get(PLAYER_KEY))
  try {
    if (held !== null) {
      const answer = await call($, '/api/name', { method: 'POST', token: held.token, body: { name: clean } })
      if (answer.status === 409) {
        return `“${clean}” is taken. Pick another nickname.`
      }
      if (!answer.ok) {
        return 'The leaderboard did not take the new nickname. Try again in a minute.'
      }
      await $.store.set(PLAYER_KEY, { ...held, name: clean })
    } else {
      const answer = await call($, '/api/join', { method: 'POST', body: { name: clean } })
      if (answer.status === 409) {
        return `“${clean}” is taken. Pick another nickname.`
      }
      const { id, token } = answer.data
      if (!answer.ok || typeof id !== 'string' || typeof token !== 'string') {
        return 'The leaderboard did not answer. Try again in a minute.'
      }
      await $.store.set(PLAYER_KEY, { id, name: clean, token })
    }
    await loadSeat($)
    await sync($, true)
    await loadBoard($, 'week')
  } catch {
    return 'The leaderboard is out of reach right now. Try again in a minute.'
  }

  return held === null
    ? `You joined the leaderboard as ${clean}. Only your nickname, level, XP, streak and badge count are shared.`
    : `Your nickname is now ${clean}.`
}

const leave = async ($: EngineInterface): Promise<string> => {
  const held = toPlayer(await $.store.get(PLAYER_KEY))
  if (held === null) {
    return 'You are not on the leaderboard.'
  }
  try {
    const answer = await call($, '/api/leave', { method: 'POST', token: held.token })
    if (!answer.ok && answer.status !== 401) {
      return 'The leaderboard did not answer. Your entry is still there; try again in a minute.'
    }
  } catch {
    return 'The leaderboard is out of reach right now. Your entry is still there; try again in a minute.'
  }
  await $.store.delete(PLAYER_KEY)
  await loadSeat($)
  await update($, board, () => null)

  return 'You left the leaderboard and your entry was deleted.'
}

// ---------------------------------------------------------------- turns

const finishTurn = async ($: EngineInterface, e: TurnCompleteInput) => {
  if (e.reason === 'answer' && !e.isAborted) {
    const now = await $.clock.now()
    await keepTheDay($, now)
    await settle($, g => settleTurn(g, now))
  }
  const tally = (await read($, game)).live.turn
  const endedAt = await $.clock.now()
  await update($, game, g => ({ ...g, live: { ...g.live, turn: EMPTY_TURN, activeAt: endedAt } }))
  // The turn is over whatever way it ended: nothing is being typed or tested now. Only an answer is "done".
  await update($, agentWork, () => 'idle' as AgentWork)
  if (e.reason === 'answer' && !e.isAborted) {
    await markDone($, endedAt)
  }
  await flush($)
  if (tally.levelUp > 0 || tally.badges.length > 0) {
    await placeRecap($, e.turnId, { xp: tally.xp, levelUp: tally.levelUp, badges: tally.badges, chest: 0 })
  }
  try {
    await sync($)
  } catch {
    // The leaderboard is a nicety: an unreachable one waits for the next turn.
  }
}

const rewardNote = (won: Reward | null, nothing: string) => {
  if (won === null) {
    return nothing
  }
  const extras = won.badges.length > 0 ? ` · new badge: ${won.badges.map(badgeName).join(', ')}` : ''

  const rest = won.rest > 0 ? ' · a rest day banked' : ''

  return `+${won.xp} XP${extras}${rest}${won.levelUp > 0 ? ` · level ${won.levelUp}!` : ''}`
}

const celebrateReward = async ($: EngineInterface, won: Reward | null, key: string) => {
  if (won === null) {
    return
  }
  if (!(await read($, isHidden))) {
    announce($, { levelUp: won.levelUp, fresh: won.badges })
  }
  if (won.levelUp > 0 || won.badges.length > 0) {
    await placeRecap($, `${key}-${await $.clock.now()}`, { xp: won.xp, levelUp: won.levelUp, badges: won.badges, chest: won.chest })
  }
  try {
    await sync($, true)
  } catch {
    // Sent with the next turn instead.
  }
}

const doClaim = async ($: EngineInterface) => {
  // What this session earned but has not saved yet must count toward the quests.
  await flush($)
  const won = await claimQuests($)
  await update($, note, () => rewardNote(won, 'No finished quest to claim yet.'))
  await celebrateReward($, won, 'claim')

  return won
}

// Finds live under their own key, apart from the profile, so a session on older code that
// rewrites the profile cannot drop them.
const FINDS_KEY = 'finds'
// The first chest always holds a find; after that about two in five do.
const FIND_CHANCE = 0.4
const RARITY_WEIGHT: Record<Rarity, number> = { common: 6, rare: 3, legendary: 1 }

const loadFinds = async ($: EngineInterface) => {
  const stored = toFinds(await $.store.get(FINDS_KEY))
  await update($, finds, () => stored)
}

// Runs only for the session whose profile write opened today's chest: a find it does not hold
// yet, or none. Nothing expires and nothing comes twice.
const dropFind = async ($: EngineInterface) => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const held = await $.store.get(FINDS_KEY, { isVersioned: true })
    const owned = toFinds(held.value)
    const left = FINDS.filter(find => !owned.includes(find.id))
    if (left.length === 0 || (owned.length > 0 && Math.random() >= FIND_CHANCE)) {
      return null
    }
    let roll = Math.random() * left.reduce((sum, find) => sum + RARITY_WEIGHT[find.rarity], 0)
    const picked = left.find(find => (roll -= RARITY_WEIGHT[find.rarity]) < 0) ?? left[left.length - 1]
    if (picked === undefined) {
      return null
    }
    const written = await $.store.set(FINDS_KEY, [...owned, picked.id], { ifVersion: held.version })
    if (written.isSet) {
      await update($, finds, () => [...owned, picked.id])

      return picked
    }
  }

  return null
}

const findLine = (find: { name: string; rarity: Rarity }) => `${find.name} (${find.rarity})`

const doChest = async ($: EngineInterface) => {
  const won = await openChest($)
  const found = won === null ? null : await dropFind($)
  if (won !== null) {
    await update($, chestWin, () => won.chest)
    await update($, chestFind, () => found?.id ?? '')
    await update($, isChestFresh, () => true)
    await update($, tab, () => 'chest' as Tab)
  }
  await update($, note, () => (won === null ? 'The chest is empty until tomorrow.' : ''))
  if (found !== null && !(await read($, isHidden))) {
    $.ui.toast(`Found in the chest: ${findLine(found)}`)
  }
  await celebrateReward($, won, 'chest')

  return won === null ? null : { ...won, found }
}

// One line under the quests: what the rest days did today, or what they are for.
const restLineOf = (v: View) => {
  if (v.restsSpentToday > 0) {
    const spent = v.restsSpentToday === 1 ? 'A rest day' : `${v.restsSpentToday} rest days`

    return `${spent} kept your streak · ${v.rests} of ${MAX_RESTS} left`
  }

  return v.rests > 0
    ? `Rest days ${v.rests} of ${MAX_RESTS}: a missed day will not break the streak`
    : 'Claim all three to bank a rest day for a missed one'
}

const copyCard = async ($: EngineInterface, surface?: RenderSurface) => {
  const now = await $.clock.now()
  const text = cardOf(viewOf(await read($, game), now), skyEventOf(now), toFinds(await read($, finds)).length, (await read($, decor)).species)
  const copied = await $.ui.copy({ text, surface })

  return { text, isCopied: copied.isCopied }
}

const pressCopyCard = async ($: EngineInterface, surface: RenderSurface) => {
  const { isCopied } = await copyCard($, surface)
  await update($, note, () => (isCopied ? 'Today’s card is on the clipboard.' : 'The card could not be copied here. /quest card prints it.'))
}

const pressCopyInstall = async ($: EngineInterface, surface: RenderSurface) => {
  const { isCopied } = await $.ui.copy({ text: INSTALL_LINE, surface })
  await update($, note, () => (isCopied ? 'The install command is on the clipboard.' : 'The install command could not be copied here.'))
}

const summaryNow = async ($: EngineInterface) => {
  const now = await $.clock.now()

  return summaryOf(
    viewOf(await read($, game), now),
    await read($, seat),
    skyEventOf(now),
    toFinds(await read($, finds)),
    bookLineOf(toSightings(await read($, sightings)), now, true),
  )
}

// The tabs are a segmented control: a press selects, and pressing the open one keeps it open. Only the
// terminal, which has no collapse buttons, lets the open tab close again.
// Opens or closes the share panel. A note of the panel's own, such as "on the clipboard", goes with it.
const setSharing = async ($: EngineInterface, change: (was: boolean) => boolean) => {
  await update($, isSharing, change)
  await update($, note, () => '')
}

const showTab = async ($: EngineInterface, next: Tab, canClose = false) => {
  // Cleared first: a tab that is already open returns below, and the share panel sits in its place.
  await update($, isSharing, () => false)
  const current = await read($, tab)
  if (current === next && !canClose) {
    return
  }
  const target = current === next ? 'none' : next
  await update($, tab, () => target)
  await update($, note, () => '')
  if (target === 'ranks' && (await read($, seat)) !== null) {
    await loadBoard($, (await read($, board))?.period ?? 'week')
  }
}

// How tall the band is, kept for every session: it opens the way it was left. `look` is the key an older
// version wrote; it is read when `collapse` is missing, and written beside it so an older session follows.
const COLLAPSE_KEY = 'collapse'
const LOOK_KEY = 'look'
const COLLAPSES: readonly Collapse[] = ['full', 'room', 'line']
const toCollapse = (raw: unknown, legacy: unknown): Collapse => COLLAPSES.find(mode => mode === raw) ?? (legacy === 'summary' ? 'line' : 'full')

const loadCollapse = async ($: EngineInterface) => {
  const stored = toCollapse(await $.store.get(COLLAPSE_KEY), await $.store.get(LOOK_KEY))
  await update($, collapse, () => stored)
}

const setCollapse = async ($: EngineInterface, mode: Collapse) => {
  await update($, collapse, () => mode)
  await update($, isSharing, () => false)
  await $.store.set(COLLAPSE_KEY, mode)
  await $.store.set(LOOK_KEY, mode === 'line' ? 'summary' : 'picture')
}

const COLLAPSE_NOTES: Record<Collapse, string> = {
  full: 'Full band: header, tabs and room.',
  room: 'Room band: header and room.',
  line: '1-Line band: one row.',
}

// Off until asked: the pill is one more number to watch while working.
const CTX_KEY = 'ctx'

const loadCtx = async ($: EngineInterface) => {
  const stored = (await $.store.get(CTX_KEY)) === true
  await update($, isCtxShown, () => stored)
}

// Read only while the pill is on, so a band that does not show it asks for nothing. A reading that fails is no pill.
const ctxPercent = async ($: EngineInterface) => {
  try {
    const { percent, tokens } = (await $.session.usage()).context

    return typeof percent === 'number' ? { percent: Math.round(percent), tokens: typeof tokens === 'number' ? tokens : null } : null
  } catch {
    return null
  }
}

const setCtx = async ($: EngineInterface, isShown: boolean) => {
  await update($, isCtxShown, () => isShown)
  await $.store.set(CTX_KEY, isShown)
}

// NO_COLOR is on when it is set to anything (no-color.org). A terminal that says so wants no emoji either; an engine that
// cannot answer is no reason to draw less, so the band then goes by its width alone.
const isColorless = async ($: EngineInterface) => {
  try {
    return ((await $.env.get('NO_COLOR')) ?? '') !== ''
  } catch {
    return false
  }
}

// Calm pauses every loop in the room, for the person who finds the movement distracting. Off until asked.
const CALM_KEY = 'calm'

const loadCalm = async ($: EngineInterface) => {
  const stored = (await $.store.get(CALM_KEY)) === true
  await update($, isCalm, () => stored)
}

const setCalm = async ($: EngineInterface, isOn: boolean) => {
  await update($, isCalm, () => isOn)
  await $.store.set(CALM_KEY, isOn)
}

// ---------------------------------------------------------------- the room

const DECOR_KEY = 'decor'
const SCENE_MAX_AGE_MS = 5 * 60 * 1000

const loadDecor = async ($: EngineInterface) => {
  const stored = toDecor(await $.store.get(DECOR_KEY))
  await update($, decor, () => stored)
}

// The person's pick for a slot, saved for every session. A choice the level has not reached yet
// is only named: the room stays as it was, and the redraw puts the picker back on the worn choice.
const pickDecor = async ($: EngineInterface, slot: Slot, id: string, level: number) => {
  const option = DECOR.find(item => item.slot === slot)?.options.find(choice => choice.id === id)
  if (option === undefined) {
    return
  }
  if (option.level > level) {
    await update($, note, () => `${option.name} unlocks at Lv ${option.level}.`)

    return
  }
  const chosen: Decor = { ...(await read($, decor)), [slot]: option.id }
  await update($, decor, () => chosen)
  await update($, note, () => '')
  await $.store.set(DECOR_KEY, chosen)
}

// ---------------------------------------------------------------- the sky book

const SIGHTINGS_KEY = 'sightings'

const loadSightings = async ($: EngineInterface) => {
  const stored = toSightings(await $.store.get(SIGHTINGS_KEY))
  await update($, sightings, () => stored)
}

// A main-loop turn on a day the band names a sight, or a visitor sits on the sill, stamps it once.
// Its own store key, so a session on an older version cannot drop it with the profile.
const stampSightings = async ($: EngineInterface) => {
  const seen = sightingsAt(await $.clock.now())
  for (let attempt = 0; attempt < 5 && seen.length > 0; attempt += 1) {
    const held = await $.store.get(SIGHTINGS_KEY, { isVersioned: true })
    const owned = toSightings(held.value)
    const fresh = seen.filter(id => !owned.includes(id))
    if (fresh.length === 0) {
      await update($, sightings, () => owned)

      return
    }
    const written = await $.store.set(SIGHTINGS_KEY, [...owned, ...fresh], { ifVersion: held.version })
    if (written.isSet) {
      await update($, sightings, () => [...owned, ...fresh])
      if (!(await read($, isHidden))) {
        const names = fresh.map(id => SIGHTINGS.find(item => item.id === id)?.name ?? id).join(' and ')
        $.ui.toast(`In your sky book: ${names} (${owned.length + fresh.length}/${SIGHTINGS.length})`)
      }

      return
    }
  }
}

// Tomorrow's sight and visitor, the same for everyone, as a reason to look in.
const forecastOf = (now: number) => {
  const d = new Date(now)
  const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12).getTime()
  const guest = visitorOf(noon)

  return [skyEventOf(noon)?.name, guest === null ? undefined : `a ${guest.name.toLowerCase()} on the sill`]
    .filter((part): part is string => part !== undefined)
    .join(' and ')
}

const bookLineOf = (stamped: readonly string[], now: number, isBold = false) => {
  const latest = SIGHTINGS.find(item => item.id === stamped[stamped.length - 1])?.name
  const tomorrow = forecastOf(now)
  const head = `Sky book ${stamped.length}/${SIGHTINGS.length}`

  return (
    (isBold ? `**${head}**` : head) +
    (latest === undefined ? ': work on a day with a sight to stamp it' : `, latest ${latest}`) +
    (tomorrow === '' ? '' : ` · Tomorrow: ${tomorrow}`)
  )
}

// ---------------------------------------------------------------- visiting

const roomCodeNow = async ($: EngineInterface) => {
  const v = viewOf(await read($, game), await $.clock.now())

  return roomCodeOf({ level: v.level, decor: await read($, decor), keepsakes: keepsakesOf(v.badges), finds: toFinds(await read($, finds)) })
}

// Printed by the command either way, so a surface without a clipboard still shows the code.
const copyRoomCode = async ($: EngineInterface, surface?: RenderSurface) => {
  const code = await roomCodeNow($)
  const { isCopied } = await $.ui.copy({ text: code, surface })

  return { code, isCopied }
}

const pressCopyRoom = async ($: EngineInterface, surface: RenderSurface) => {
  const { code, isCopied } = await copyRoomCode($, surface)
  await update($, note, () => (isCopied ? `Room code copied: ${code}` : `Your room code: ${code}`))
}

// Every surface calls the companion's part Avatar, as the reference's panel does.
const PART_LABEL: Partial<Record<Slot, string>> = { species: 'Avatar' }
const COPY_ROOM_LABEL = 'Copy room code'
// A friend's visit shows one row with the way home, in a frame that takes a second row.
const GUEST_ROWS = 2

const optionName = (slot: Slot, id: string) => DECOR.find(entry => entry.slot === slot)?.options.find(option => option.id === id)?.name ?? id

// What a visit shows in words, for the band beside the picture and for the terminal without one.
const roomWords = (guest: Visit) =>
  [
    stageNameFor(guest.level, guest.decor.species),
    optionName('computer', guest.decor.computer),
    optionName('pet', guest.decor.pet),
    plural(guest.keepsakes.length + guest.finds.length, 'keepsake'),
  ].join(' · ')

// Only shows: the friend's room stands in for yours in this session, and nothing of yours is saved
// or changed. The next prompt, or Back home, brings yours back.
const startVisit = async ($: EngineInterface, text: string) => {
  const guest = readRoomCode(text)
  if (guest === 'newer') {
    return { isVisiting: false, text: 'That room code is from a newer Code Quest. Update to visit it.' }
  }
  if (guest === null) {
    return { isVisiting: false, text: `That does not look like a room code. ${ROOM_CODE_SHAPE}` }
  }
  await update($, visiting, () => text.trim().toLowerCase())

  return { isVisiting: true, text: `Visiting a friend's room: ${roomWords(guest)}. Back home returns you, and so does your next prompt.` }
}

const leaveVisit = async ($: EngineInterface) => {
  await update($, visiting, () => '')
}

// The room is drawn afresh only when something in it changed, or every few minutes: a drawing
// that is handed over unchanged keeps running, and a fresh one starts where the old one was.
let sceneCache = { key: '', source: '', madeAt: 0 }
const sceneOf = (input: Nook) => {
  const { now, ...rest } = input
  // The key holds only what the picture shows. While Claude works, `activeAt` moves with every tool call and the
  // timeline ignores it; `moodAt` matters only while there is a mood. Left in, each call would swap the source
  // and the host would restart the room's animations.
  const key = JSON.stringify({ ...rest, activeAt: input.isWorking ? 0 : input.activeAt, moodAt: input.mood === 'idle' ? 0 : input.moodAt })
  if (key !== sceneCache.key || now - sceneCache.madeAt >= SCENE_MAX_AGE_MS) {
    sceneCache = { key, source: nookSvg(input), madeAt: now }
  }

  return sceneCache.source
}

let ticker: { cancel: () => void } | undefined

// ---------------------------------------------------------------- waiting on the person

// These tools stop the turn to ask the person, whatever the permission mode.
const ASKS_PERSON: ReadonlySet<string> = new Set(['AskUserQuestion', 'ExitPlanMode'])

const waitLineOf = (tool: string) =>
  tool === 'AskUserQuestion'
    ? 'Claude asked you a question'
    : tool === 'ExitPlanMode'
      ? 'Claude’s plan waits for your approval'
      : `Claude needs your OK to use ${tool}`

const raiseWait = async ($: EngineInterface, tool: string) => {
  try {
    await update($, waitingOn, () => tool)
  } catch (error) {
    reportOnce($, error)
  }
}

// Only the call that raised it lowers it, so another tool finishing meanwhile leaves it up.
const lowerWait = async ($: EngineInterface, tool?: string) => {
  try {
    await update($, waitingOn, was => (tool === undefined || was === tool ? '' : was))
  } catch (error) {
    reportOnce($, error)
  }
}

// ---------------------------------------------------------------- the crew

const CREW_ROWS = 3
const CREW_LABEL_MAX = 120
const CREW_REFRESH_MS = 3000
const CREW_TICK_MS = 15_000
const AT_WORK: ReadonlySet<AgentInfo['status']> = new Set(['pending', 'running', 'waiting'])

let crewAt = 0
let crewTicker: { cancel: () => void } | undefined

// The label is a model's progress summary: its first line is enough for one row.
const labelOf = (agent: AgentInfo) => {
  const line = agent.label.split('\n').find(part => part.trim() !== '')?.trim() ?? ''

  return (line === '' ? agent.description : line).slice(0, CREW_LABEL_MAX)
}

const elapsedOf = (minutes: number) => (minutes < 1 ? '<1m' : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`)

// Only watches: reads the session's agents and keeps what the strip shows. The atom is written
// only when that changed, so the band redraws when a status, a label or a whole minute moves.
const refreshCrew = async ($: EngineInterface, isForced = false) => {
  const now = await $.clock.now()
  if (!isForced && now - crewAt < CREW_REFRESH_MS) {
    return
  }
  crewAt = now
  const agents = await $.agent.list()
  const working = agents.filter(agent => AT_WORK.has(agent.status)).sort((a, b) => a.startTime - b.startTime)
  const seen: Crew =
    working.length === 0
      ? EMPTY_CREW
      : {
          rows: working.map(agent => ({
            id: agent.id,
            // A teammate is known by its name in the team; a subagent by its type.
            type: agent.kind === 'in_process_teammate' ? (agent.name ?? agent.type) : agent.type,
            label: labelOf(agent),
            isRunning: agent.status === 'running',
            minutes: Math.max(0, Math.floor((now - agent.startTime) / 60_000)),
          })),
          done: agents.filter(agent => agent.status === 'completed').length,
          stopped: agents.filter(agent => agent.status === 'failed' || agent.status === 'killed').length,
        }
  if (JSON.stringify(await read($, crew)) !== JSON.stringify(seen)) {
    await update($, crew, () => seen)
  }
}

// ---------------------------------------------------------------- the band

const MEDALS = ['🥇', '🥈', '🥉']
const INSTALL_LINE = '/plugin install code-quest --marketplace harundogdu/code-quest'
const RANK_ROWS = 5
// The fewest cells a name in a rank row keeps.
const RANK_NAME_CELLS = 6
// Beside the podium, the places after the first three: as many rows as the podium is tall, you among them.
const PODIUM_LIST = Math.floor(Math.round(THEME.podium.height * THEME.podium.zoom) / THEME.band.row)
// The podium shows at its zoom from this slot width; narrower, it is drawn without its labels and the names are listed.
const PODIUM_ZOOM_PX = Math.round(THEME.podium.width * THEME.podium.zoom)
// The podium's smallest label is 8 units, and no drawn text goes under 11 px: the least zoom that still labels it.
const PODIUM_LABEL_ZOOM = 11 / 8
// With room beside the podium, its two side columns go on one row with it; with less, only the right one; with
// less still, none. Decided from the slot, not left to wrapping, which a row of the band's height test cannot see.
const PODIUM_SIDES_PX = PODIUM_ZOOM_PX + 280
// Places listed as text where the band's height leaves room for no more: under a zoomed podium, or with an unlabeled one.
const PODIUM_LIST_BELOW = 1
const PODIUM_LIST_NARROW = 3
// The share panel lists its card as text beside the picture from this much more width.
const SHARE_TEXT_PX = 220
const PODIUM_SIDE_PX = PODIUM_ZOOM_PX + 120
// The unlabeled podium has its names beside it from this slot width, so it needs no rows under it.
const PODIUM_SMALL_SIDE_PX = THEME.podium.width + 120

// ---------------------------------------------------------------- the header, the tabs and the one row

// The tab row shows the version from this width; the header itself never drops a part for want of width.
const ROOMY_COLUMNS = 64
const WIDE_COLUMNS = 100
// Under this the height buttons are glyphs: the three labels no longer fit a row beside anything.
const GLYPH_BELOW_COLUMNS = 40
// A Button is its label in `[ ]` on the terminal, and about that much padding in an editor.
const BUTTON_PAD_CELLS = 4
// The title may be cut to this many cells before the header's two top rows stop sharing one row.
const TITLE_MERGE_CELLS = 12
// A cell left free at the row's end: the host's padding is not in the slot's width.
const EDGE_CELLS = 1
const BAR_MIN_PX = 48
// In the 1-Line height the bar is the facts' companion, not the row's filler.
const BAR_LINE_MAX_PX = 160
const BAR_HEIGHT = 8
// A quest's bar in the Quests tab: thin, so the row stays one row, and wide enough to read a third from a half.
const QUEST_BAR_PX = 96
const QUEST_BAR_HEIGHT = 6
// The fresh chest's three lines and the frame round them; the last line is the first to go where the band's window has no room for it.
const CHEST_FRESH_ROWS = 4

type Ui = Pick<Elements[RenderSurface], 'Box' | 'Button' | 'Text'>

type AgentState = { id: 'idle' | 'working' | 'coding' | 'testing' | 'done' | 'waiting'; label: string; color: string }

// What the agent is doing, from what the band already knows. A prompt that waits wins, then work in progress:
// Coding after an edit tool, Testing on a test command, and plain Working for a turn that only reads or answers.
// `Done` is the few seconds after a turn ended in an answer, so it never claims the work is over while it runs.
const agentStateOf = (isWorking: boolean, work: AgentWork, doneAtMs: number, now: number, waitedOn: string): AgentState => {
  if (waitedOn !== '') {
    return { id: 'waiting', label: 'Waiting', color: THEME.color.danger }
  }
  if (isWorking) {
    return work === 'coding'
      ? { id: 'coding', label: 'Coding', color: THEME.color.accent }
      : work === 'testing'
        ? { id: 'testing', label: 'Testing', color: THEME.color.sky }
        : { id: 'working', label: 'Working', color: THEME.color.accent }
  }
  if (doneAtMs > 0 && now - doneAtMs < DONE_MS) {
    return { id: 'done', label: 'Done', color: THEME.color.success }
  }

  return { id: 'idle', label: 'Idle', color: THEME.color.muted }
}

// The title slot says what the companion is at while nothing else (a sight, a visitor) has the slot.
const sentenceOf = (state: AgentState, name: string, rank: string) =>
  state.id === 'coding' ? `${name} is typing` : state.id === 'testing' ? `${name} is testing` : state.id === 'done' ? `${name} is done` : rank

// What the person can press. Each is already guarded, so a builder never handles an error.
type Acts = {
  chest: () => Promise<void>
  claim: () => Promise<void>
  collapse: (mode: Collapse) => () => Promise<void>
  share: () => Promise<void>
  tab: (next: Tab) => () => Promise<void>
}

type BandInput = {
  acts: Acts
  /** The XP bar at a width in px; the terminal has no picture, so it gets none. */
  bar: (width: number) => RenderElement | null
  columns: number
  /** The percent of the context window, or null when the pill is off or the engine has no reading. */
  ctx: number | null
  /** The tokens in the context window, when the engine counts them. */
  ctxTokens: number | null
  hasArt: boolean
  /** Today's sight or the visitor, which wins over the title. */
  isSky: boolean
  /** The share panel is open: it is selected in the header and no tab is. */
  isSharing: boolean
  label: string
  mode: Collapse
  open: Tab
  owned: number
  ready: ReturnType<typeof claimable>
  slot: RenderElement | null
  stage: Stage
  /** The emoji before the level: the egg's, or the chosen species'. */
  stageGlyph: string
  state: AgentState
  /** The Room tab carries its Customize button at the tab row's end: the parts and the room code show only while it is on. */
  tabEnd: RenderElement | null
  /** The Ranks tab's period buttons, at the tab row's end where it holds them on one row; otherwise the panel's own row has them. */
  period: { value: Period; onPress: (period: Period) => () => Promise<void> } | null
  v: View
  /** The way into a friend's room, at the end of the tab row while the Room tab is open; the parts row has no room for it. */
  visit: { isAsking: boolean; onPress: () => Promise<void> } | null
}

// The egg is everyone's; after it the glyph is the chosen species' own.
const stageGlyphOf = (stage: Stage['name'], species: string) =>
  stage === 'Egg' ? THEME.stage.Egg : (THEME.species[species as keyof typeof THEME.species] ?? THEME.stage[stage])

const tabLabels = (b: Pick<BandInput, 'owned' | 'ready' | 'v'>, hasCounts = true) =>
  [
    ['room', 'Room'],
    ['quests', `Quests${hasCounts ? ` ${b.v.quests.filter(quest => quest.isClaimed).length}/${QUESTS_A_DAY}` : ''}${b.ready.length > 0 ? ' ●' : ''}`],
    ['badges', `Badges${hasCounts ? ` ${b.owned}/${BADGES.length}` : ''}`],
    ['ranks', 'Ranks'],
  ] as const

// A piece of a row and the cells it takes, so a row is laid out from what it holds and not left to wrap.
type Unit = { cells: number; el: RenderElement }

const levelText = (v: View) => ` Lv ${v.level} `
const stateText = (b: BandInput) => ` ● ${b.state.label} `
const xpText = (v: View) => `${v.into}/${v.need} to Lv ${v.level + 1}`
const tokensText = (tokens: number) => (tokens < 1000 ? `${tokens}` : `${Math.round(tokens / 1000)}k`)
const ctxText = (ctx: number, tokens: number | null) => ` ctx ${ctx}%${tokens === null ? '' : ` · ${tokensText(tokens)} tok`} `
const buttonCells = (label: string) => cellsOf(label) + BUTTON_PAD_CELLS
// Cells of a row: what it holds and one cell between neighbours.
const spanOf = (units: readonly { cells: number }[]) => units.reduce((sum, unit) => sum + unit.cells, 0) + Math.max(0, units.length - 1)

const glyphUnit = (ui: Ui, b: BandInput): Unit => ({ cells: cellsOf(b.stageGlyph), el: <ui.Text key="glyph">{b.stageGlyph}</ui.Text> })

const levelUnit = (ui: Ui, v: View): Unit => ({
  cells: cellsOf(levelText(v)),
  el: (
    <ui.Text key="level" bold color={THEME.color.accent} backgroundColor={THEME.color.levelBg}>
      {levelText(v)}
    </ui.Text>
  ),
})

const stateUnit = (ui: Ui, b: BandInput): Unit => ({
  cells: cellsOf(stateText(b)),
  el: (
    <ui.Text
      key="state"
      color={b.state.id === 'waiting' ? THEME.color.white : b.state.color}
      backgroundColor={b.state.id === 'waiting' ? THEME.color.danger : THEME.color.chipBg}
    >
      {stateText(b)}
    </ui.Text>
  ),
})

// The streak and the combo are one pill: the days, and the run of calls without an error in amber.
const paceUnit = (ui: Ui, b: BandInput, isShort = false): Unit | null => {
  const hasStreak = b.v.streak > 0
  const hasCombo = b.v.combo >= 3
  if (!hasStreak && !hasCombo) {
    return null
  }
  const days = hasStreak ? ` 🔥 ${isShort ? `${b.v.streak}d` : `${b.v.streak}-day streak`} ${hasCombo ? '· ' : ''}` : ''
  const combo = hasCombo ? `${hasStreak ? '' : ' '}combo ${b.v.combo} ` : ''

  return {
    cells: cellsOf(days) + cellsOf(combo),
    el: (
      <ui.Box key="pace" flexDirection="row" gap={0}>
        {hasStreak && <ui.Text backgroundColor={THEME.color.chipBg}>{days}</ui.Text>}
        {hasCombo && (
          <ui.Text bold color={THEME.color.amber} backgroundColor={THEME.color.chipBg}>
            {combo}
          </ui.Text>
        )}
      </ui.Box>
    ),
  }
}

const ctxUnit = (ui: Ui, b: BandInput): Unit | null => {
  if (b.ctx === null) {
    return null
  }
  const color = b.ctx >= THEME.ctx.dangerAt ? THEME.color.danger : b.ctx >= THEME.ctx.warnAt ? THEME.color.amber : THEME.color.muted

  return {
    cells: cellsOf(ctxText(b.ctx, b.ctxTokens)),
    el: (
      <ui.Text key="ctx" mono color={color} backgroundColor={THEME.color.chipBg}>
        {ctxText(b.ctx, b.ctxTokens)}
      </ui.Text>
    ),
  }
}

const HEIGHTS = [
  ['full', 'Full', '▣'],
  ['room', 'Room', '▭'],
  ['line', '1-Line', '▬'],
] as const

const shareUnit = (ui: Ui, b: BandInput): Unit => ({
  cells: buttonCells('↗'),
  el: <ui.Button key="share" label="↗" dimColor={!b.isSharing} onPress={b.acts.share} />,
})

// The three heights as the labelled switch (selected is the plain Button, the others dim), or as glyphs when even the
// labels would not fit. `isGlyph` is decided by the caller, who knows the row.
const switchUnit = (ui: Ui, b: BandInput, isGlyph: boolean): Unit => {
  const labels = HEIGHTS.map(([, label, glyph]) => (isGlyph ? glyph : label))

  return {
    cells: spanOf(labels.map(label => ({ cells: buttonCells(label) }))),
    el: (
      <ui.Box key="switch" flexDirection="row" alignItems="center" gap={1}>
        {HEIGHTS.map(([mode], i) => (
          <ui.Button key={`collapse-${mode}`} label={labels[i] ?? ''} dimColor={b.mode !== mode} onPress={b.acts.collapse(mode)} />
        ))}
      </ui.Box>
    ),
  }
}

// One slot for what is waiting to be taken: the chest in every height, or a finished quest while the
// Quests tab, which has its own Claim button, is not the one open.
const actionSlot = (ui: Ui, b: Pick<BandInput, 'acts' | 'mode' | 'open' | 'ready' | 'v'>, isGuest: boolean) => {
  if (b.v.isChestReady) {
    return <ui.Button key="chest" variant="primary" label="Open chest" onPress={b.acts.chest} />
  }
  const isClaimInBody = b.mode === 'full' && b.open === 'quests' && !isGuest
  if (b.ready.length === 0 || isClaimInBody) {
    return null
  }

  return (
    <ui.Button
      key="action-claim"
      variant="primary"
      label={`Claim +${b.ready.reduce((sum, quest) => sum + quest.reward, 0)}`}
      onPress={b.acts.claim}
    />
  )
}

const slotUnit = (b: BandInput): Unit | null =>
  b.slot === null ? null : { cells: buttonCells(b.slot.type === 'Button' ? String(b.slot.props.label) : ''), el: b.slot }

const rowOf = (ui: Ui, key: string, children: readonly RenderElement[]) => (
  <ui.Box key={key} flexDirection="row" alignItems="center" gap={1}>
    {children}
  </ui.Box>
)

// The header is a column of rows chosen from the cells each part takes, so nothing is dropped and the row count is
// known to the tests. Row A is the level, which comes first, and the title; row B the pace, the
// context, the share button and the height switch with what is waiting to be taken; row C the XP bar stretched over
// what is free, its figures and the state. A and B share one row when they fit with a short title; B goes onto a row
// of its own, or two, when they do not.
// The token count is a nicety: it shows only where it costs the header no row.
const headerRows = (ui: Ui, b: BandInput): RenderElement[] => {
  const rows = headerRowsOf(ui, b)
  if (b.ctxTokens === null) {
    return rows
  }
  const lean = headerRowsOf(ui, { ...b, ctxTokens: null })

  return lean.length < rows.length ? lean : rows
}

const headerRowsOf = (ui: Ui, b: BandInput): RenderElement[] => {
  const room = b.columns - EDGE_CELLS
  const level = levelUnit(ui, b.v)
  const title: Unit = {
    cells: cellsOf(b.label),
    el: (
      <ui.Box key="title" flexShrink={1}>
        <ui.Text bold color={b.isSky ? THEME.color.sky : undefined} wrap="truncate-end">
          {b.label}
        </ui.Text>
      </ui.Box>
    ),
  }
  const pace = paceUnit(ui, b)
  const ctx = ctxUnit(ui, b)
  const slot = slotUnit(b)
  const switcher = switchUnit(ui, b, b.columns < GLYPH_BELOW_COLUMNS)
  // The pace, the context and the share button lead; the switch and what is waiting to be taken end the row.
  const lead = [pace, ctx, shareUnit(ui, b)].filter((unit): unit is Unit => unit !== null)
  const end = [switcher, slot].filter((unit): unit is Unit => unit !== null)
  const isMerged = spanOf([level, { ...title, cells: Math.min(title.cells, TITLE_MERGE_CELLS) }]) + 1 + spanOf([...lead, ...end]) <= room
  const spacer = <ui.Box key="spacer" flexGrow={1} />
  const state = stateUnit(ui, b)
  const xp: Unit = {
    cells: cellsOf(xpText(b.v)),
    el: (
      <ui.Text key="xp" mono color={THEME.color.muted}>
        {xpText(b.v)}
      </ui.Text>
    ),
  }
  const barPx = Math.max(BAR_MIN_PX, Math.floor((room - spanOf([xp, state]) - 1) * THEME.px.cell))
  const bar = b.bar(barPx)
  const rowC = rowOf(ui, 'header-xp', [...(bar === null ? [] : [bar]), xp.el, state.el])
  if (isMerged) {
    return [rowOf(ui, 'header-top', [level.el, title.el, spacer, ...lead.map(unit => unit.el), ...end.map(unit => unit.el)]), rowC]
  }
  // Pack B left to right into rows that hold the cells they are given; whole on one row, the switch sits at its end.
  const packed: Unit[][] = []
  for (const unit of [...lead, ...end]) {
    const last = packed[packed.length - 1]
    if (last !== undefined && spanOf([...last, unit]) <= room) {
      last.push(unit)
    } else {
      packed.push([unit])
    }
  }
  const rowsB = packed.map((units, i) =>
    rowOf(
      ui,
      `header-pills-${i}`,
      packed.length === 1 ? [...lead.map(unit => unit.el), spacer, ...end.map(unit => unit.el)] : units.map(unit => unit.el),
    ),
  )

  return [rowOf(ui, 'header-top', [level.el, title.el]), ...rowsB, rowC]
}

// The level, the title, the pace and the controls, then the XP bar with its figures and the state.
const headerRow = (ui: Ui, b: BandInput) => (
  <ui.Box key="header" flexDirection="column" rowGap="sm">
    {headerRows(ui, b)}
  </ui.Box>
)

// The 1-Line height: the same facts in one row, with the quests as a count since there are no tabs. The level, the bar,
// the controls and what waits to be taken always show; the figures, the state, the pace, the quests and the context
// join them in that order while the row has the cells, so the row never wraps onto a second line. The switch is
// glyphs when that keeps more of the facts than its labels would.
const miniRow = (ui: Ui, b: BandInput) => {
  const room = b.columns - EDGE_CELLS
  const level = levelUnit(ui, b.v)
  const slot = slotUnit(b)
  const quests = b.v.quests.filter(quest => quest.isClaimed).length
  const questsText = `Quests ${quests}/${QUESTS_A_DAY}${b.ready.length > 0 ? ' ●' : ''}`
  const barMinCells = Math.ceil(BAR_MIN_PX / THEME.px.cell)
  const share = shareUnit(ui, b)
  const optional: [string, Unit | null][] = [
    ['glyph', glyphUnit(ui, b)],
    [
      'figures',
      {
        cells: cellsOf(`${b.v.into}/${b.v.need}`),
        el: (
          <ui.Text key="xp" mono color={THEME.color.muted}>
            {`${b.v.into}/${b.v.need}`}
          </ui.Text>
        ),
      },
    ],
    ['state', stateUnit(ui, b)],
    ['pace', paceUnit(ui, b, true)],
    ['quests', { cells: cellsOf(questsText), el: <ui.Text key="quests" dimColor>{questsText}</ui.Text> }],
    ['ctx', ctxUnit(ui, { ...b, ctxTokens: null })],
  ]
  const plan = (isGlyph: boolean) => {
    const switcher = switchUnit(ui, b, isGlyph)
    const kept = new Map<string, Unit>()
    let used = spanOf([level, { cells: barMinCells }, share, switcher, ...(slot === null ? [] : [slot])])
    for (const [name, unit] of optional) {
      if (unit !== null && used + 1 + unit.cells <= room) {
        kept.set(name, unit)
        used += 1 + unit.cells
      }
    }

    return { switcher, kept, used }
  }
  const labelled = plan(false)
  const glyphs = plan(true)
  const { switcher, kept, used } = glyphs.kept.size > labelled.kept.size ? glyphs : labelled
  // The bar takes what the kept parts leave, up to a modest length.
  const barPx = Math.min(BAR_LINE_MAX_PX, Math.max(BAR_MIN_PX, Math.floor((room - used + barMinCells) * THEME.px.cell)))

  return (
    <ui.Box key="mini" flexDirection="row" alignItems="center" gap={1}>
      {kept.get('glyph')?.el}
      {level.el}
      {b.bar(barPx)}
      {optional.map(([name]) => (name === 'glyph' ? null : kept.get(name)?.el))}
      <ui.Box flexGrow={1} />
      {slot?.el}
      {share.el}
      {switcher.el}
    </ui.Box>
  )
}

// A segmented control: the open tab is the plain button and the others are dim. Counts are part of the label.
// rowGap "sm" is 0 cells in VS Code and the terminal; the desktop app spaces it, as its Buttons stand taller than a row.
// The terminal has one row for it: the counts go first when the Buttons do not fit with them, and the version
// shows only where it fits, so the row never wraps because of it. The band in an editor has no version in its tab row.
type TabsFit = { hasCounts: boolean; hasVersion: boolean }
const VERSION_LABEL = `code-quest v${VERSION}`
const CUSTOMIZE_LABEL = 'Customize'
const CUSTOMIZE_CELLS = 15
type TabFacts = Pick<BandInput, 'owned' | 'ready' | 'v'>
// A Button is its label in `[ ]`; the spacer between the Buttons and what follows costs a gap on each side.
const tabsSpan = (b: TabFacts, isCounted: boolean) =>
  tabLabels(b, isCounted).reduce((sum, [, label]) => sum + cellsOf(label) + BUTTON_PAD_CELLS, 0) + tabLabels(b).length - 1
const tabsFitOf = (b: BandInput): TabsFit => {
  const hasCounts = tabsSpan(b, true) + (b.tabEnd === null ? 0 : CUSTOMIZE_CELLS + 2) <= b.columns

  return { hasCounts, hasVersion: b.tabEnd === null && b.columns >= ROOMY_COLUMNS && tabsSpan(b, hasCounts) + 2 + cellsOf(VERSION_LABEL) <= b.columns }
}

// A row of Buttons that wraps, laid out from the cells each takes: the units go onto the same row while they fit, one cell
// apart, and every row is a Box of its own, so the planners and the tests count the rows the host draws, as the header's
// are. The unit at `endFrom` and those after it are pushed to the end of the row the first of them lands on.
const wrapRows = (ui: Ui, key: string, units: readonly Unit[], endFrom: number, room: number) => {
  const packed: Unit[][] = []
  let used = 0
  for (const unit of units) {
    const last = packed[packed.length - 1]
    if (last !== undefined && used + 1 + unit.cells <= room) {
      last.push(unit)
      used += 1 + unit.cells
    } else {
      packed.push([unit])
      used = unit.cells
    }
  }
  let index = 0
  const rows = packed.map((row, i) => (
    <ui.Box key={packed.length === 1 ? key : `${key}-${i}`} flexDirection="row" alignItems="center" gap={1}>
      {row.map(unit => {
        index += 1

        return index - 1 === endFrom ? [<ui.Box key={`${key}-spacer`} flexGrow={1} />, unit.el] : unit.el
      })}
    </ui.Box>
  ))

  return {
    rows: rows.length,
    el: rows.length === 1 ? rows[0] : (
      <ui.Box key={key} flexDirection="column" rowGap="sm">
        {rows}
      </ui.Box>
    ),
  }
}

// The Ranks tab's two period buttons, in the tab row or in the panel's first row.
const PERIODS = [
  ['week', 'This week'],
  ['all', 'All time'],
] as const
const PERIOD_CELLS = spanOf(PERIODS.map(([, label]) => ({ cells: buttonCells(label) })))
const periodFitsTabs = (b: TabFacts & Pick<BandInput, 'columns'>) => tabsSpan(b, true) + 1 + PERIOD_CELLS <= b.columns - EDGE_CELLS

const periodButtons = (ui: Ui, value: Period, onPress: (period: Period) => () => Promise<void>) =>
  PERIODS.map(([id, label]) => <ui.Button key={`period-${id}`} label={label} dimColor={value !== id} onPress={onPress(id)} />)

// The way into a friend's room says "Visit a friend" where the tab row holds it beside the tabs and Customize, and "Visit"
// where it would only wrap onto a row of its own; "Cancel visit" while the code field is open.
const VISIT_LABEL = 'Visit a friend'
const visitLabelOf = (b: BandInput) =>
  b.visit?.isAsking === true
    ? 'Cancel visit'
    : tabsSpan(b, true) + (b.tabEnd === null ? 0 : 1 + buttonCells(CUSTOMIZE_LABEL)) + 1 + buttonCells(VISIT_LABEL) <= b.columns - EDGE_CELLS
      ? VISIT_LABEL
      : 'Visit'

// The tab row and the rows it takes. In the editors it is packed from the cells: the tabs, then what sits at the end of the
// row. The terminal has one row for it, which `fit` has already made to hold.
const tabsLayout = (ui: Ui, b: BandInput, fit?: TabsFit) => {
  const tabs: Unit[] = tabLabels(b, fit?.hasCounts).map(([id, label]) => ({
    cells: buttonCells(label),
    el: <ui.Button key={`tab-${id}`} label={label} dimColor={b.open !== id} onPress={b.acts.tab(id)} />,
  }))
  const end: Unit[] = [
    ...(b.period === null
      ? []
      : [
          {
            cells: PERIOD_CELLS,
            el: (
              <ui.Box key="period" flexDirection="row" alignItems="center" gap={1}>
                {periodButtons(ui, b.period.value, b.period.onPress)}
              </ui.Box>
            ),
          },
        ]),
    ...(b.tabEnd === null ? [] : [{ cells: buttonCells(CUSTOMIZE_LABEL), el: b.tabEnd }]),
    ...(fit?.hasVersion === true
      ? [
          {
            cells: cellsOf(VERSION_LABEL),
            el: (
              <ui.Text key="version" mono dimColor>
                {VERSION_LABEL}
              </ui.Text>
            ),
          },
        ]
      : []),
    ...(b.visit === null ? [] : [{ cells: buttonCells(visitLabelOf(b)), el: <ui.Button key="visit-open" label={visitLabelOf(b)} dimColor onPress={b.visit.onPress} /> }]),
  ]
  if (!b.hasArt) {
    return {
      rows: 1,
      el: (
        <ui.Box key="tabs" flexDirection="row" alignItems="center" gap={1} flexWrap="wrap" rowGap="sm">
          {tabs.map(unit => unit.el)}
          <ui.Box flexGrow={1} />
          {end.map(unit => unit.el)}
        </ui.Box>
      ),
    }
  }

  return wrapRows(ui, 'tabs', [...tabs, ...end], tabs.length, b.columns - EDGE_CELLS)
}

const tabsRow = (ui: Ui, b: BandInput, fit?: TabsFit) => tabsLayout(ui, b, fit).el

// ---------------------------------------------------------------- the terminal's rows

// A row of coloured parts in one Text, which cuts at the edge instead of wrapping onto a second row.
const lineText = (ui: Ui, key: string, line: Line) => (
  <ui.Text key={key} wrap="truncate-end">
    {line.map((seg, i) => (
      <ui.Text key={`${key}-${i}`} color={seg.color} bold={seg.isBold} dimColor={seg.isDim}>
        {seg.text}
      </ui.Text>
    ))}
  </ui.Text>
)

// A row with the one thing waiting to be taken at its end; the line was fitted to what the Button leaves.
const termRow = (ui: Ui, key: string, line: Line, slot: RenderElement | null) => (
  <ui.Box key={key} flexDirection="row" gap={slot === null ? 0 : 1}>
    <ui.Box flexShrink={1}>{lineText(ui, `${key}-line`, line)}</ui.Box>
    {slot}
  </ui.Box>
)

// The room in characters beside its status: the art and the glyph gutter have fixed widths, so no emoji can push
// the text out of its column.
const termSceneRow = (ui: Ui, key: string, row: SceneRow, slot: RenderElement | null) => (
  <ui.Box key={key} flexDirection="row">
    <ui.Box width={TERM.artCells + TERM.artGap} flexShrink={0}>
      {lineText(ui, `${key}-art`, row.art)}
    </ui.Box>
    <ui.Box width={TERM.glyphCells + TERM.glyphGap} flexShrink={0}>
      <ui.Text color={row.glyphColor}>{row.glyph}</ui.Text>
    </ui.Box>
    <ui.Box flexShrink={1}>{lineText(ui, `${key}-text`, row.text)}</ui.Box>
    {slot !== null && <ui.Box flexShrink={0} paddingLeft={1}>{slot}</ui.Box>}
  </ui.Box>
)

// A terminal has no buttons for the heights, so the last row of the room names the commands.
const termHintRow = (ui: Ui) => (
  <ui.Box key="hint" flexDirection="row">
    <ui.Box width={TERM_TEXT_COL} flexShrink={0} />
    <ui.Text dimColor wrap="truncate-end">
      {TERM.hint}
    </ui.Text>
  </ui.Box>
)

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({
        name: 'quest',
        description: 'Code Quest: level, quests, badges, daily chest and the leaderboard',
        argumentHint: '[quests | claim | chest | card | badges | ranks | full | room [code] | line | ctx [on|off] | calm [on|off] | visit <code> | join <nickname> | leave | hide | show]',
        immediate: true,
      })
      await refreshProfile($)
      await loadSeat($)
      await loadDecor($)
      await loadCollapse($)
      await loadCtx($)
      await loadCalm($)
      await loadFinds($)
      await loadSightings($)
      // A reload keeps the session's state: a prompt answered meanwhile must not leave the mark up.
      await lowerWait($)
      const startedAt = await $.clock.now()
      await update($, game, g => ({ ...g, live: { ...g.live, activeAt: startedAt } }))
      ticker?.cancel()
      ticker = $.clock.every(SCENE_MAX_AGE_MS, () => {
        update($, tick, n => n + 1).catch(() => undefined)
      })
      // While agents work, their minutes move and a finish no hook saw clears the strip within seconds.
      crewTicker?.cancel()
      crewTicker = $.clock.every(CREW_TICK_MS, () => {
        read($, crew)
          .then(seen => (seen.rows.length > 0 ? refreshCrew($, true) : undefined))
          .catch(() => undefined)
      })
      await refreshCrew($, true)
    } catch (error) {
      reportOnce($, error)
    }

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      try {
        const picked = SPINNER_WORDS[Math.floor(Math.random() * SPINNER_WORDS.length)] ?? ''
        const now = await $.clock.now()
        await update($, word, () => picked)
        // The chest's big moment lasts until the next prompt, then it folds into one line.
        await update($, isChestFresh, () => false)
        await lowerWait($)
        await leaveVisit($)
        await update($, game, g => ({ ...g, live: { ...g.live, turn: EMPTY_TURN, mood: 'idle' as Mood, activeAt: now } }))
        // A new turn starts from nothing done and nothing typed, so a turn cut short never repeats the last one's Done.
        await update($, agentWork, () => 'idle' as AgentWork)
        await update($, doneAt, () => 0)
        await refreshProfile($)
        await loadDecor($)
        await loadFinds($)
        await loadSightings($)
        await refreshCrew($, true)
      } catch (error) {
        reportOnce($, error)
      }
    } else {
      try {
        await refreshCrew($, true)
      } catch (error) {
        reportOnce($, error)
      }
    }

    return next(e)
  })

  // Watches only: the call runs and its result goes back exactly as the engine answered it.
  on('tool.call', async ($, e, next) => {
    const tool = String(e.tool)
    if (ASKS_PERSON.has(tool)) {
      await raiseWait($, tool)
    }
    let milestones: readonly Milestone[] = []
    try {
      // A background run answers at launch, before anything has passed.
      const command = e.tool === 'Bash' && e.run_in_background !== true ? unquoted(e.command) : ''
      milestones = command === '' ? [] : MILESTONES.filter(m => m.pattern.test(command))
      // Said before the call runs, so the room shows the tests while they run and not after they are done.
      await showWork($, EDIT_TOOLS.has(tool) ? 'coding' : milestones.some(m => m.kind === 'tests') ? 'testing' : null)
    } catch (error) {
      reportOnce($, error)
    }
    const ran = await next(e)
    // Answered, refused or cancelled: the call is over either way.
    await lowerWait($, tool)
    try {
      const outcome: Outcome = {
        tool,
        isOk: ran.deny === undefined && ran.isError !== true,
        isDenied: ran.deny !== undefined,
        milestones,
        now: await $.clock.now(),
      }
      await keepTheDay($, outcome.now)
      await settle($, g => settleTool(g, outcome))
      // A subagent's steps refresh the strip now and then; the main loop's Agent call at once,
      // as a background agent has just started and a foreground one has just finished.
      if (e.agentId !== undefined) {
        await refreshCrew($)
      } else if (AGENT_TOOLS.has(tool)) {
        await refreshCrew($, true)
      }
    } catch (error) {
      reportOnce($, error)
    }

    return ran
  })

  // The engine is about to show the person a permission prompt, unless a hook beneath answers it first.
  on('classic.PermissionRequest', async ($, e, next) => {
    const answer = await next(e)
    if (answer.decision === undefined) {
      await raiseWait($, e.tool_name)
    }

    return answer
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    try {
      if (e.agentId === undefined) {
        // An interrupted turn ends with its prompt unanswered.
        await lowerWait($)
        await finishTurn($, e)
        await stampSightings($)
      }
      await refreshCrew($, true)
    } catch (error) {
      reportOnce($, error)
    }

    return done
  })

  on('session.end', async ($, e, next) => {
    try {
      await flush($)
    } catch (error) {
      reportOnce($, error)
    }

    return next(e)
  })

  on('command.run', { command: 'quest' }, async ($, e) => {
    const [verb = '', ...rest] = e.args.trim().split(/\s+/)
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })
    switch (verb.toLowerCase()) {
      case 'hide':
        await update($, isHidden, () => true)

        return say('Code Quest is muted: the band, spinner words, toasts and cards are off. XP still counts. `/quest show` brings it back.')
      case 'show':
        await update($, isHidden, () => false)

        return say('Code Quest is back.')
      case 'claim':
        return say(rewardNote(await doClaim($), 'No finished quest to claim yet.'))
      case 'chest': {
        const won = await doChest($)

        if (won === null) {
          return say('The chest is empty until tomorrow.')
        }

        return say(won.found === null ? `The chest held +${won.chest} XP.` : `The chest held +${won.chest} XP and a ${findLine(won.found)}.`)
      }
      case 'card':
        // Printed either way, so a surface without a clipboard still has the text to select.
        return say((await copyCard($)).text)
      case 'visit':
        return say((await startVisit($, rest.join(' '))).text)
      case 'join':
        return say(await join($, rest.join(' ')))
      case 'leave':
        return say(await leave($))
      case 'full':
      case 'line':
        await setCollapse($, verb.toLowerCase() as Collapse)

        return say(COLLAPSE_NOTES[verb.toLowerCase() as Collapse])
      case 'ctx': {
        const wanted = rest[0]?.toLowerCase()
        if (wanted !== undefined && wanted !== 'on' && wanted !== 'off') {
          return say('Use `/quest ctx`, `/quest ctx on` or `/quest ctx off`.')
        }
        const isShown = wanted === undefined ? !(await read($, isCtxShown)) : wanted === 'on'
        await setCtx($, isShown)

        return say(
          isShown
            ? 'The context pill is on: `ctx 24%` shows how full the context window is, on a wide band.'
            : 'The context pill is off.',
        )
      }
      case 'calm': {
        const wanted = rest[0]?.toLowerCase()
        if (wanted !== undefined && wanted !== 'on' && wanted !== 'off') {
          return say('Use `/quest calm`, `/quest calm on` or `/quest calm off`.')
        }
        const isOn = wanted === undefined ? !(await read($, isCalm)) : wanted === 'on'
        await setCalm($, isOn)

        return say(
          isOn
            ? 'Calm is on: the room holds still, with no moving loops, and the companion keeps a neutral pose.'
            : 'Calm is off: the room moves again.',
        )
      }
      case 'room': {
        if (rest[0]?.toLowerCase() === 'code') {
          const { code } = await copyRoomCode($)

          return say(`Your room code: ${code}\nA friend visits it with /quest visit ${code}`)
        }
        await setCollapse($, 'room')

        return say(COLLAPSE_NOTES.room)
      }
      case 'quests':
      case 'badges':
      case 'ranks': {
        const wanted = verb.toLowerCase() as Tab
        // A tab shows only in the Full band: it opens for this session, and the stored height stays.
        await update($, collapse, () => 'full' as Collapse)
        await setSharing($, () => false)
        await update($, tab, () => wanted)
        if (wanted === 'ranks' && (await read($, seat)) !== null) {
          await loadBoard($, 'week')
        }

        return say(await summaryNow($))
      }
      default:
        return say(await summaryNow($))
    }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const view = e.viewport === undefined ? '' : ` · viewport ${e.viewport.columns}x${e.viewport.rows}`
    const seen = `${e.surface} v${VERSION} · ${e.props.bodyColumns} columns · maxRows ${e.props.maxRows} · window ${e.props.scroll.bodyRows} rows${view}`
    if (seen !== bandSeen) {
      bandSeen = seen
      // Kept per surface in the store too, written only when the numbers change: the band's window is to be worked out
      // from them, and they can be read back from any session without a screenshot.
      try {
        const kept = await $.store.get(BAND_SEEN_KEY)
        const bySurface = typeof kept === 'object' && kept !== null && !Array.isArray(kept) ? (kept as Record<string, unknown>) : {}
        await $.store.set(BAND_SEEN_KEY, { ...bySurface, [e.surface]: seen })
      } catch {
        // A store that cannot be written loses a diagnostic, never the band.
      }
    }
    if (e.props.hasSurvey || (await read($, isHidden))) {
      return next(e)
    }
    const now = await $.clock.now()
    // The px the host shows before it scrolls, from the rows it gives the band: as many px a row as were measured, and
    // never more than the window measured, so a tall host does not get a band no one has seen fit.
    const windowPx = Math.min(THEME.band.window, Math.round((e.props.maxRows * THEME.band.window) / THEME.band.windowRows))
    const v = viewOf(await read($, game), now)
    const mode = await read($, collapse)
    const said = await read($, note)
    const joined = await read($, seat)
    const isRoomy = e.props.bodyColumns >= 64
    const hasArt = e.surface !== 'terminal'
    // Colourless terminals, and ones too narrow for the art, get no emoji and no room. Only the terminal is asked.
    const isPlain = !hasArt && (e.props.bodyColumns < TERM.plainBelow || (await isColorless($)))
    const { Box, Button, Code, Input, Progress, Text } = $.ui.resolve(e)
    const art = (source: string, alt: string, width?: number, height?: number): RenderElement | null => {
      if (!hasArt) {
        return null
      }
      const { Svg } = $.ui.resolve(e)

      return <Svg source={source} alt={alt} width={width} height={height} />
    }
    const ready = claimable(v)
    const guestOnSill = visitorOf(now)
    const skyLine = skyShownAt(now)?.short ?? (guestOnSill === null ? '' : `${guestOnSill.name} on the sill`)
    const doneCount = v.quests.filter(quest => quest.isClaimed).length
    const owned = BADGES.filter(badge => v.badges.includes(badge.id)).length
    const stage = stageOf(v.level)
    const room = await read($, decor)
    // What the companion is called at this level, in the chosen species' own words.
    const named = stageNameFor(v.level, room.species)
    const foundNow = toFinds(await read($, finds))
    const team = await read($, crew)
    // The agents' rows: one each up to the limit, and one for the tally of the ones that are over or done.
    const crewRows = team.rows.length === 0 ? 0 : Math.min(team.rows.length, CREW_ROWS) + (team.rows.length > CREW_ROWS || team.done > 0 || team.stopped > 0 ? 1 : 0)
    const code = await read($, visiting)
    const visit = code === '' ? null : readRoomCode(code)
    const guest = visit === null || visit === 'newer' ? null : visit
    await read($, tick)
    const waitedOn = await read($, waitingOn)
    const live = (await read($, game)).live
    const calm = await read($, isCalm)
    const work = await read($, agentWork)
    const endedAt = await read($, doneAt)
    // The state comes from the turn's own prop first: a stale `work` after a crash never shows once Claude is idle.
    const state = agentStateOf(e.props.isWorking, work, endedAt, now, waitedOn)
    const lastLevelUp = await read($, levelUpAt)
    // The Quests tab body has its own Claim button, and a chest that is ready again leaves the chest panel.
    const tabNow = await read($, tab)
    const shownTab = tabNow === 'chest' && v.isChestReady ? 'none' : tabNow
    // The share card is a picture, so the terminal never has it; a visit's own row wins over it.
    const isShareOpen = hasArt && guest === null && (await read($, isSharing))
    // Full opens the Room tab unless another is chosen; the terminal has no room, so there no tab is open until chosen.
    // While the share panel is up no tab is the open one: the panel is in the tab body's place.
    const open: Tab = mode !== 'full' || isShareOpen ? 'none' : shownTab === 'none' ? (hasArt ? 'room' : 'none') : shownTab
    const showsScene = hasArt && !isShareOpen && (mode === 'room' || (mode === 'full' && (open === 'room' || guest !== null)))
    const shownBoard = open === 'ranks' ? await read($, board) : null
    // The period buttons sit at the end of the tab row when it holds them on one row; if not, the panel's first row has them.
    const isPeriodInTabs =
      hasArt && mode === 'full' && guest === null && open === 'ranks' && joined !== null && periodFitsTabs({ columns: e.props.bodyColumns, owned, ready, v })
    // The room is drawn for the slot's width, so its sides and its height follow the panel.
    const roomPx = e.props.bodyColumns * THEME.px.cell
    // A friend's room is shown as it stands at rest, every lantern lit for the visit.
    const sceneAt = (maxPx: number) => !showsScene ? '' : guest !== null ? sceneOf({
      level: guest.level,
      now,
      isWorking: false,
      mood: 'idle',
      moodAt: 0,
      activeAt: now,
      tier: 0,
      keepsakes: guest.keepsakes,
      isChestReady: false,
      badges: BADGES.length,
      quests: QUESTS_A_DAY,
      decor: guest.decor,
      finds: guest.finds,
      helpers: 0,
      visitor: guestOnSill?.id ?? null,
      isCalm: calm,
      width: roomPx,
      maxPx,
    }) : sceneOf({
      level: v.level,
      now,
      isWorking: e.props.isWorking,
      // Done is the cheer of an answered turn, timed from the answer, whatever mood the last call left.
      mood: state.id === 'done' ? 'cheer' : live.mood,
      moodAt: state.id === 'done' ? endedAt : live.moodAt,
      activeAt: live.activeAt,
      tier: streakTier(v.streak),
      keepsakes: keepsakesOf(v.badges),
      isChestReady: v.isChestReady,
      badges: owned,
      quests: doneCount,
      decor: room,
      finds: foundNow,
      helpers: Math.min(MAX_HELPERS, team.rows.length),
      visitor: guestOnSill?.id ?? null,
      isWaiting: waitedOn !== '',
      agent: state.id === 'coding' || state.id === 'testing' || state.id === 'done' ? state.id : 'idle',
      isCalm: calm,
      // Only while the ring is drawn: afterwards it is gone from the source, and so from the scene's key.
      levelUpAt: lastLevelUp > 0 && now - lastLevelUp < RING_MS ? lastLevelUp : undefined,
      width: roomPx,
      maxPx,
    })

    // The band has little height in an editor, so every panel is a handful of one-line rows.
    const isCustomOpen = await read($, isCustomizing)
    const isAsking = await read($, isVisitOpen)
    const visitOpen = (
      <Button
        key="visit-open"
        label={isAsking ? 'Cancel visit' : VISIT_LABEL}
        dimColor
        onPress={guarded($, () => update($, isVisitOpen, was => !was))}
      />
    )

    // The header, the tabs and the action slot are built from what the band knows, so each is tested alone.
    const ui = $.ui.resolve(e)
    const acts: Acts = {
      chest: guarded($, async () => {
        const won = await doChest($)
        // Only the Full band has a tab to show the prize in; the others say it in the line beneath.
        if (won !== null && mode !== 'full') {
          await update($, note, () => `Daily chest: +${won.chest} XP`)
        }
      }),
      claim: guarded($, () => doClaim($)),
      collapse: height =>
        guarded($, async () => {
          await setCollapse($, height)
          // The shorter heights have no tab to clear a note, and 1-Line must stay one row.
          await update($, note, () => '')
        }),
      share: guarded($, () => setSharing($, was => !was)),
      tab: target => guarded($, () => showTab($, target, !hasArt)),
    }
    const isSky = hasArt && skyLine !== ''
    const ctxReading = (await read($, isCtxShown)) ? await ctxPercent($) : null
    const band: BandInput = {
      acts,
      bar: width => art(xpBarSvg(v.into, v.need, Math.round(width), BAR_HEIGHT), `${v.into} of ${v.need} XP to Lv ${v.level + 1}`, Math.round(width), BAR_HEIGHT),
      columns: e.props.bodyColumns,
      ctx: ctxReading?.percent ?? null,
      ctxTokens: ctxReading?.tokens ?? null,
      hasArt,
      isSky,
      isSharing: isShareOpen,
      label: isSky ? skyLine : sentenceOf(state, named, `${v.title} · ${named}`),
      mode,
      open,
      owned,
      ready,
      slot: actionSlot(ui, { acts, mode, open, ready, v }, guest !== null),
      stage,
      stageGlyph: stageGlyphOf(stage.name, room.species),
      state,
      period: isPeriodInTabs ? { value: shownBoard?.period ?? 'week', onPress: wanted => guarded($, () => loadBoard($, wanted)) } : null,
      tabEnd:
        mode === 'full' && open === 'room' && guest === null ? (
          <Button
            key="customize"
            label={isCustomOpen ? 'Done' : CUSTOMIZE_LABEL}
            dimColor={!isCustomOpen}
            onPress={guarded($, () => update($, isCustomizing, was => !was))}
          />
        ) : null,
      v,
      visit:
        hasArt && mode === 'full' && open === 'room' && guest === null
          ? { isAsking, onPress: guarded($, () => update($, isVisitOpen, was => !was)) }
          : null,
    }

    // What the open tab may take: the band's window less the rows the header, the tab row and the strays stack around it.
    // The header and the tab row wrap where the slot is narrow; their rows are counted from the cells, as they are drawn.
    const headerRowCount = !hasArt ? 0 : mode === 'line' ? 1 : headerRows(ui, band).length
    const tabRowCount = hasArt && mode === 'full' ? tabsLayout(ui, band).rows : 0
    const aroundRows = headerRowCount + tabRowCount + (waitedOn === '' ? 0 : 1) + crewRows
    // The share panel, and the ranks with their period row in the panel, say a note in a row of their own, so a copy's
    // "on the clipboard" costs no height. With the period buttons in the tab row, the note stands beside the podium where the
    // zoomed one has a column beside it; anywhere else it is a row under the band, like the other tabs'.
    const isNoteBeside =
      said !== '' && isPeriodInTabs && shownBoard !== null && shownBoard.error === '' && shownBoard.rows.length > 0 && roomPx >= PODIUM_SIDE_PX && planRanks(roomPx, windowPx - aroundRows * THEME.band.row).isZoomed
    const isNoteInPanel = hasArt && guest === null && (isShareOpen || (open === 'ranks' && joined !== null && (!isPeriodInTabs || isNoteBeside)))
    // The text rows the band stacks around the open tab: a waiting prompt, the agents at work, a note under the band.
    const strayRows = (waitedOn === '' ? 0 : 1) + crewRows + (said === '' || isNoteInPanel ? 0 : 1)
    const fixedRows = headerRowCount + tabRowCount + strayRows
    // The open tab, planned for the height it is given. The band is built again with less height when the whole of it
    // does not fit the window, so this is a function of that height and nothing else that changes.
    const buildPanel = async (panelPx: number): Promise<{ panel: RenderElement | null; underRoomRows: number }> => {
      // The rows a panel stacks under the room, which the room gives its height up for.
      let underRoomRows = 0

      let panel: RenderElement | null = null
      if (open === 'quests') {
        const chipOf = (quest: (typeof v.quests)[number]) =>
          quest.isClaimed ? (
            <Text color={THEME.color.success} backgroundColor={THEME.color.chipBg}>
              {' ✓ claimed '}
            </Text>
          ) : quest.done >= quest.target ? (
            <Text bold color={THEME.color.amber} backgroundColor={THEME.color.rewardBg}>
              {' ready '}
            </Text>
          ) : (
            <Text color={THEME.color.amber} backgroundColor={THEME.color.rewardBg}>
              {` +${quest.reward} XP `}
            </Text>
          )
        // The editors give each quest one row, with no frame, so the three and the footer fit the band's window; the
        // terminal keeps its framed cards. The rest-days line goes first when the rows do not fit, and the whole
        // footer too, unless a claim waits in it: the header's Claim button is put away while this tab is open.
        const isFooterFit = panelPx >= (QUESTS_A_DAY + 1) * THEME.band.row
        const hasFooter = !hasArt || isFooterFit || ready.length > 0
        panel = (
          <Box flexDirection="column" rowGap="sm">
            {v.quests.map(quest =>
              hasArt ? (
                <Box key={quest.id} flexDirection="row" alignItems="center" gap={1}>
                  <Box flexGrow={1} flexShrink={1}>
                    <Text wrap="truncate-end">{quest.text}</Text>
                  </Box>
                  {art(
                    xpBarSvg(quest.done, quest.target, QUEST_BAR_PX, QUEST_BAR_HEIGHT),
                    `${quest.text}: ${quest.done} of ${quest.target}`,
                    QUEST_BAR_PX,
                    QUEST_BAR_HEIGHT,
                  )}
                  <Text mono dimColor>{`${quest.done}/${quest.target}`}</Text>
                  {chipOf(quest)}
                </Box>
              ) : (
                <Box
                  key={quest.id}
                  flexDirection="row"
                  alignItems="center"
                  gap={1}
                  borderStyle="round"
                  borderColor={quest.isClaimed ? THEME.color.success : THEME.color.line}
                  paddingX={1}
                >
                  <Box flexGrow={1}>
                    <Progress
                      label={quest.text}
                      value={quest.done}
                      max={quest.target}
                      valueText={`${quest.done}/${quest.target}`}
                      color={quest.isClaimed ? THEME.color.success : THEME.color.amber}
                    />
                  </Box>
                  {chipOf(quest)}
                </Box>
              ),
            )}
            {hasFooter && (
              <Box flexDirection="row" alignItems="center" gap={1}>
                {!isPlain && (!hasArt || isFooterFit) && <Text>🛡</Text>}
                <Box flexGrow={1}>
                  {(!hasArt || isFooterFit) && (
                    <Text dimColor wrap="truncate-end">
                      {restLineOf(v)}
                    </Text>
                  )}
                </Box>
                {/* One claim takes every finished quest, so one button. */}
                {ready.length > 0 && (
                  <Button
                    key="claim"
                    variant="primary"
                    label={`Claim +${ready.reduce((sum, quest) => sum + quest.reward, 0)}`}
                    onPress={guarded($, () => doClaim($))}
                  />
                )}
                <Button key="copy-card" label="Copy today’s card" dimColor onPress={press => guarded($, () => pressCopyCard($, press.surface))()} />
              </Box>
            )}
          </Box>
        )
      } else if (open === 'badges') {
        const filter = await read($, badgeFilter)
        const everyItem = wallItemsOf(v)
        const filtered = filterWall(everyItem, filter)
        const slotPx = e.props.bodyColumns * THEME.px.cell
        const counts: Record<BadgeFilter, string> = {
          all: String(BADGES.length),
          unlocked: String(owned),
          progress: String(everyItem.filter(item => item.kind === 'progress').length),
          relics: `${foundNow.length}/${FINDS.length}`,
        }
        const hasCounts = e.props.bodyColumns >= FILTER_COUNTS_COLUMNS
        const hasNext = hasArt && e.props.bodyColumns >= WIDE_COLUMNS
        // Where the slot is narrow the filters take two rows; they are laid out in rows here, so the wall is planned for them.
        const filterUnits: Unit[] = BADGE_FILTERS.map(([id, text]) => {
          const label = hasCounts ? `${text} ${counts[id]}` : text

          return {
            cells: buttonCells(label),
            el: <Button key={`filter-${id}`} label={label} dimColor={filter !== id} onPress={guarded($, () => update($, badgeFilter, () => id))} />,
          }
        })
        const filters = hasArt && !hasNext ? wrapRows(ui, 'filters', filterUnits, filterUnits.length, e.props.bodyColumns - EDGE_CELLS) : null
        const plan = planWall(slotPx, filtered, filter, panelPx - ((filters?.rows ?? 1) - 1) * THEME.band.row)
        const wall = badgeWallSvg(plan.shown, slotPx, plan.columns, plan.hidden)
        const empty =
          filter === 'unlocked'
            ? 'No badge earned yet: finish a turn to get the first.'
            : 'Nothing is under way yet: a badge with a count shows here once you start it.'
        const sky = bookLineOf(toSightings(await read($, sightings)), now)
        panel = (
          <Box flexDirection="column" rowGap="sm">
            {filters !== null ? (
              filters.el
            ) : (
              <Box flexDirection="row" alignItems="center" gap={1} flexWrap="wrap" rowGap="sm">
                {filterUnits.map(unit => unit.el)}
                <Box flexGrow={1} />
                {hasNext && (
                  <Box flexShrink={1}>
                    <Text dimColor wrap="truncate-end">
                      {nextLineOf(v)}
                    </Text>
                  </Box>
                )}
              </Box>
            )}
            {hasArt && filter !== 'relics' && (filtered.length === 0 ? <Text dimColor>{empty}</Text> : art(wall.source, `${owned} of ${BADGES.length} badges earned`, wall.width, wall.height))}
            {hasArt && filter === 'relics' && art(relicsSvg(foundNow, slotPx, true).source, `${foundNow.length} of ${FINDS.length} keepsakes found`, slotPx, relicsSvg(foundNow, slotPx, true).height)}
            {hasArt && plan.hasRelics && art(relicsSvg(foundNow, slotPx).source, `${foundNow.length} of ${FINDS.length} keepsakes found`, slotPx, relicsSvg(foundNow, slotPx).height)}
            {!hasArt &&
              filtered.map(item => (
                <Text key={item.id} dimColor={item.kind !== 'earned'}>
                  {item.kind === 'earned' ? `★ ${item.name}` : `· ${item.name}: ${BADGES.find(badge => badge.id === item.id)?.hint ?? ''}`}
                </Text>
              ))}
            {(!hasArt || plan.hasBook) && (
              <Box flexDirection="row" alignItems="center" gap={2}>
                <Text dimColor>{`Keepsakes ${foundNow.length}/${FINDS.length}${foundNow.length === FINDS.length ? ': complete' : ''}`}</Text>
                <Box flexGrow={1} flexShrink={1}>
                  <Text dimColor wrap="truncate-end">
                    {sky}
                  </Text>
                </Box>
              </Box>
            )}
          </Box>
        )
      } else if (open === 'ranks') {
        const shown = shownBoard
        const period = shown?.period ?? 'week'
        const name = joined?.name ?? ''
        const slotPx = e.props.bodyColumns * THEME.px.cell
        // The terminal's band is cut to its rows elsewhere; the others give the podium up before they grow past their height.
        // The period row takes one of the panel's rows unless the tab row has the buttons.
        const fit = hasArt
          ? planRanks(slotPx, panelPx - (isPeriodInTabs ? 0 : THEME.band.row))
          : { isPicture: false, isZoomed: false, zoom: 1, hasInstall: true, listRows: RANK_ROWS }
        const isPictured = hasArt && fit.isPicture
        const isZoomed = isPictured && fit.isZoomed
        const hasLeft = isZoomed && slotPx >= PODIUM_SIDES_PX
        const hasRight = isPictured && slotPx >= (isZoomed ? PODIUM_SIDE_PX : PODIUM_SMALL_SIDE_PX)
        const rankRow = (row: BoardRow) => {
          const isMe = row.name === name

          return (
            <Box key={`row-${row.rank}-${row.name}`} flexDirection="row" gap={1}>
              <Text dimColor={!isPictured || row.rank > 3} tabular>
                {!isPictured && !isPlain && row.rank <= 3 ? (MEDALS[row.rank - 1] ?? '') : `${row.rank}.`.padStart(3)}
              </Text>
              {/* A name keeps a few cells where the row is narrow: a place without a name says nothing. */}
              <Box flexGrow={1} flexShrink={1} minWidth={RANK_NAME_CELLS}>
                <Text bold={isMe} color={isMe ? 'claude' : undefined} wrap="truncate-end">
                  {row.name}
                </Text>
              </Box>
              <Text dimColor>{`Lv ${row.level}`}</Text>
              <Text tabular>{`${row.xp} XP`}</Text>
              {(isRoomy || hasArt) && !isPlain && <Text dimColor>{`🔥${row.streak}`}</Text>}
            </Box>
          )
        }
        // Rows the panel lists as text: beside the podium, under it when there is no room beside it, or all of them
        // when the podium has no labels or no picture at all.
        const textFrom = isPictured && isZoomed ? 3 : 0
        const textRows = !isPictured ? fit.listRows : !isZoomed ? PODIUM_LIST_NARROW : hasRight ? PODIUM_LIST : PODIUM_LIST_BELOW
        const isMineOutside =
          shown !== null && shown.me !== null && !hasLeft && !shown.rows.slice(0, textFrom + textRows).some(row => row.name === name)
        // Beside the podium the places and your own line share its height, so your line takes one of the places' rows.
        const listedRows = shown === null ? [] : shown.rows.slice(textFrom, textFrom + textRows - (hasRight && isMineOutside ? 1 : 0))
        const mine =
          isMineOutside && shown !== null && shown.me !== null ? <Text color="claude">{`You: #${shown.me.rank} · ${shown.me.xp} XP`}</Text> : null
        const myRow = shown === null ? null : (shown.me ?? shown.rows.find(row => row.name === name) ?? null)
        const others = shown === null ? [] : shown.rows.filter(row => row.name !== name)
        const myXp = myRow?.xp ?? 0
        const seats = shown === null ? 0 : Math.max(0, 3 - shown.rows.length)
        const isAhead = others.some(row => row.xp > myXp)
        // The closest two by XP: who to catch, or who is catching you.
        const nearest = [...others].sort((a, b) => Math.abs(a.xp - myXp) - Math.abs(b.xp - myXp)).slice(0, 2)
        const nearWords = (row: BoardRow) => `${row.name} · ${Math.abs(row.xp - myXp)} XP ${row.xp > myXp ? 'ahead' : 'behind'}`
        const sideLines: (RenderElement | false)[] = [
          seats > 0 && (
            <Text key="seats" bold>
              {`${plural(seats, 'seat')} open`}
            </Text>
          ),
          ...(others.length === 0
            ? fit.hasInstall
              ? [
                  <Text key="invite-a" dimColor>
                    Friends who run the command
                  </Text>,
                  <Text key="invite-b" dimColor>
                    below appear here at once.
                  </Text>,
                ]
              : [
                  // The install row has no height here, so the way to pass the command on is a button beside the podium.
                  <Button key="copy-install" label="Copy install command" dimColor onPress={press => guarded($, () => pressCopyInstall($, press.surface))()} />,
                  <Text key="invite-b" dimColor>
                    Friends who join appear here.
                  </Text>,
                ]
            : [
                <Text key="near" dimColor>
                  {isAhead ? 'Next up' : 'Chasing you'}
                </Text>,
                ...nearest.map((row, i) => (
                  <Text key={`near-${row.rank}-${row.name}`} bold={i === 0} dimColor={i > 0} wrap="truncate-end">
                    {nearWords(row)}
                  </Text>
                )),
              ]),
        ]
        const hasMoreRows = shown !== null && shown.rows.length > 3
        // A note stands in the side column's last row, so the column keeps the podium's height.
        const noteLine = (
          <Text key="note-beside" color={THEME.color.amber} wrap="truncate-end">
            {said}
          </Text>
        )
        const withNote = (lines: readonly (RenderElement | false)[]) => {
          const kept = lines.filter((line): line is RenderElement => line !== false)

          return isNoteBeside ? [...kept.slice(0, -1), noteLine] : kept
        }
        const podiumTop: Podium[] =
          shown === null
            ? []
            : (() => {
                let scarf = 0

                return shown.rows.slice(0, 3).map(row => {
                  const isMe = row.name === name
                  const tint = isMe ? THEME.color.accent : PODIUM_TINTS[scarf++ % PODIUM_TINTS.length]

                  return { name: row.name, level: row.level, xp: row.xp, isMe, tint }
                })
              })()
        const podiumWidth = Math.round(THEME.podium.width * (isZoomed ? fit.zoom : 1))
        const podiumHeight = Math.round(THEME.podium.height * (podiumWidth / THEME.podium.width))
        const install = (
          <Box flexDirection="row" alignItems="center" gap={1} borderStyle="round" borderColor={THEME.color.line} paddingX={1}>
            <Box flexGrow={1} flexShrink={1}>
              <Code source={INSTALL_LINE} language="bash" wrap="truncate-end" />
            </Box>
            <Button key="copy-install" label="Copy" dimColor onPress={press => guarded($, () => pressCopyInstall($, press.surface))()} />
          </Box>
        )
        panel =
          joined === null ? (
            <Box flexDirection="column" rowGap="sm">
              {wordLines(JOIN_LINE, e.props.bodyColumns - EDGE_CELLS).map((text, i) => (
                <Text key={`join-${i}`}>{text}</Text>
              ))}
              <Input
                key="nickname"
                placeholder="Nickname, then Enter (or /quest join <name>)"
                submitLabel="Join"
                onSubmit={value =>
                  void guarded($, async () => {
                    const answer = await join($, value)
                    await update($, note, () => answer)
                  })()
                }
              />
            </Box>
          ) : (
            <Box flexDirection="column" rowGap="sm">
              {!isPeriodInTabs && (
                <Box flexDirection="row" alignItems="center" gap={1}>
                  {periodButtons(ui, period, wanted => guarded($, () => loadBoard($, wanted)))}
                  <Box flexGrow={1} />
                  <Box flexShrink={1}>
                    {isNoteInPanel && said !== '' ? (
                      <Text color={THEME.color.amber} wrap="truncate-end">
                        {said}
                      </Text>
                    ) : (
                      <Text dimColor wrap="truncate-end">{`you: ${joined.name}`}</Text>
                    )}
                  </Box>
                </Box>
              )}
              {shown === null ? (
                <Text dimColor>Loading…</Text>
              ) : shown.error !== '' ? (
                <Text color="error">{shown.error}</Text>
              ) : shown.rows.length === 0 ? (
                <Text dimColor>{period === 'week' ? 'Nobody has scored this week yet. Be the first.' : 'Nobody has scored yet. Be the first.'}</Text>
              ) : (
                <Box flexDirection="column" rowGap="sm">
                  {isPictured && (
                    // The first three stand on the podium; your week and the places after them sit beside it.
                    <Box flexDirection="row" alignItems="center" gap={2} flexWrap="wrap" rowGap="sm">
                      {hasLeft && (
                        <Box flexDirection="column" rowGap="sm" flexGrow={1} flexShrink={1} minWidth={16} alignItems="flex-end">
                          <Text dimColor wrap="truncate-end">
                            {`${period === 'week' ? 'Your week' : 'All time'}${myRow !== null && myRow.rank > 3 ? ` · #${myRow.rank}` : ''}`}
                          </Text>
                          <Text bold color={THEME.color.amber}>{`${myXp} XP`}</Text>
                          <Text dimColor wrap="truncate-end">{`Next: Lv ${v.level + 1} in ${v.need - v.into} XP`}</Text>
                        </Box>
                      )}
                      {art(
                        podiumSvg(podiumTop, isZoomed),
                        `Podium: ${shown.rows.slice(0, 3).map(row => `${row.rank}. ${row.name}, ${row.xp} XP`).join('; ')}`,
                        podiumWidth,
                        podiumHeight,
                      )}
                      {hasRight && (
                        <Box flexDirection="column" rowGap="sm" flexGrow={1} flexShrink={1} minWidth={16}>
                          {withNote(hasMoreRows || !isZoomed ? [...listedRows.map(row => rankRow(row)), mine ?? false] : sideLines)}
                        </Box>
                      )}
                    </Box>
                  )}
                  {(!isPictured || !hasRight) && (
                    <Box flexDirection="column" rowGap="sm">
                      {/* Under a zoomed podium the band has height for one row: where you stand, or else the next place. */}
                      {isPictured && isZoomed && mine !== null ? mine : listedRows.map(row => rankRow(row))}
                      {!(isPictured && isZoomed) && mine}
                    </Box>
                  )}
                  {fit.hasInstall && install}
                </Box>
              )}
            </Box>
          )
      } else if (open === 'room') {
        // The parts and the room code show while Customize is on, as buttons; pressing a part opens its choices in a row
        // under them in the editors, and pressing it again closes it. The room gives its height up to what shows
        // under it. The terminal holds one part open. A locked choice stays dim and, pressed, says the level it opens at.
        const held = await read($, decorSlot)
        const entry = DECOR.find(item => item.slot === held) ?? (hasArt ? undefined : DECOR[0])
        const partLabel = (item: (typeof DECOR)[number]) =>
          hasArt || isPlain ? (PART_LABEL[item.slot] ?? item.label) : `${THEME.part[item.slot]} ${PART_LABEL[item.slot] ?? item.label}`
        const choiceLabel = (item: (typeof DECOR)[number], option: (typeof DECOR)[number]['options'][number]) =>
          option.level > v.level ? `${option.name} · Lv ${option.level}` : room[item.slot] === option.id ? `✓ ${option.name}` : option.name
        const copyRoom = (
          <Button key="copy-room" label={COPY_ROOM_LABEL} dimColor onPress={press => guarded($, () => pressCopyRoom($, press.surface))()} />
        )
        // The way into a friend's room opens its code field under the room even with the parts put away.
        const isAskingAlone = hasArt && isAsking && !isCustomOpen
        const cells = e.props.bodyColumns - EDGE_CELLS
        // In the editors the parts and the choices wrap into rows counted from their cells, the room code pushed to the end of
        // the parts' last line, as the reference does, not a line of its own.
        const partUnits: Unit[] = DECOR.map(item => ({
          cells: buttonCells(partLabel(item)),
          el: (
            <Button
              key={`decor-part-${item.slot}`}
              label={partLabel(item)}
              dimColor={item.slot !== entry?.slot}
              onPress={guarded($, () => update($, decorSlot, was => (hasArt && was === item.slot ? '' : item.slot)))}
            />
          ),
        }))
        const choiceUnits: Unit[] =
          entry === undefined
            ? []
            : entry.options.map(option => ({
                cells: buttonCells(choiceLabel(entry, option)),
                el: (
                  <Button
                    key={`decor-${entry.slot}-${option.id}`}
                    label={choiceLabel(entry, option)}
                    dimColor={room[entry.slot] !== option.id}
                    onPress={guarded($, () => pickDecor($, entry.slot, option.id, v.level))}
                  />
                ),
              }))
        const parts = wrapRows(ui, 'parts', [...partUnits, { cells: buttonCells(COPY_ROOM_LABEL), el: copyRoom }], partUnits.length, cells)
        const choices = wrapRows(ui, 'choices', choiceUnits, Number.POSITIVE_INFINITY, cells)
        if (hasArt) {
          underRoomRows = (isCustomOpen ? parts.rows : 0) + (isAsking ? 1 : isCustomOpen && entry !== undefined ? choices.rows : 0)
        }
        panel = !isCustomOpen && !isAskingAlone ? null : (
          <Box flexDirection="column" rowGap="sm">
            {isCustomOpen &&
              (hasArt ? (
                parts.el
              ) : (
                <Box flexDirection="row" alignItems="center" gap={1} flexWrap="wrap" rowGap="sm">
                  {partUnits.map(unit => unit.el)}
                </Box>
              ))}
            {isAsking ? (
              <Input
                key="visit-code"
                placeholder="Paste a friend's room code"
                submitLabel="Visit"
                onSubmit={value =>
                  void guarded($, async () => {
                    const answer = await startVisit($, value)
                    // On a visit the band says so itself; only a code that failed needs a word.
                    await update($, note, () => (answer.isVisiting ? '' : answer.text))
                    await update($, isVisitOpen, () => !answer.isVisiting)
                  })()
                }
              />
            ) : (
              isCustomOpen &&
              entry !== undefined &&
              (hasArt ? (
                choices.el
              ) : (
                <Box flexDirection="row" alignItems="center" gap={1} flexWrap="wrap" rowGap="sm">
                  {choiceUnits.map(unit => unit.el)}
                </Box>
              ))
            )}
            {!hasArt && (
              <Box flexDirection="row" alignItems="center" gap={1}>
                {copyRoom}
                {visitOpen}
              </Box>
            )}
          </Box>
        )
      } else if (open === 'chest' && !v.isChestReady) {
        const won = await read($, chestWin)
        const found = findOf(await read($, chestFind))
        panel = !(await read($, isChestFresh)) ? (
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Text color={THEME.color.amber}>{`Daily chest: +${won} XP`}</Text>
            {found !== undefined && <Text color={RARITY_COLOR[found.rarity]}>{`· ${findLine(found)}`}</Text>}
            <Box flexGrow={1} />
            <Button
              key="collection"
              label="Collection"
              onPress={guarded($, async () => {
                await showTab($, 'badges')
                await update($, badgeFilter, () => 'relics' as BadgeFilter)
              })}
            />
          </Box>
        ) : (
          <Box flexDirection="row" alignItems="center" gap={2}>
            {art(chestSvg(won, found?.id), found === undefined ? `The chest held ${won} XP` : `The chest held ${won} XP and a ${found.name}`, 112, 84)}
            <Box flexDirection="column" rowGap="sm">
              <Text bold color={THEME.color.amber}>{`Daily chest: +${won} XP`}</Text>
              {found !== undefined && <Text color={RARITY_COLOR[found.rarity]}>{`and a ${findLine(found)}. It is on your shelf now.`}</Text>}
              {(!hasArt || panelPx >= CHEST_FRESH_ROWS * THEME.band.row) && <Text dimColor>A new chest waits on the sill tomorrow.</Text>}
            </Box>
          </Box>
        )
      }

      // The share panel takes the tab body's place. Copying the text is the main act; the picture shows what the text
      // stands for, and where the slot is too narrow for it the text lines are the card.
      if (isShareOpen) {
        const slotPx = e.props.bodyColumns * THEME.px.cell
        const cardLines = cardOf(v, skyEventOf(now), foundNow.length, room.species).split('\n')
        const earnedIds = BADGES.filter(badge => v.badges.includes(badge.id))
        // The badges later in the list are the harder ones: the card shows the last three earned.
        const best = earnedIds.slice(-3).map(badge => ({ id: badge.id, name: badge.name }))
        const card = shareCardSvg({
          level: v.level,
          title: v.title,
          streak: v.streak,
          medals: best,
          caption: `Today: +${v.todayXp} XP · ${v.quests.filter(quest => quest.isClaimed).length}/${QUESTS_A_DAY} quests`,
          species: room.species,
        })
        const cardWidth = Math.round(THEME.share.width * THEME.share.scale)
        const cardHeight = Math.round(THEME.share.height * THEME.share.scale)
        const hasPicture = slotPx >= cardWidth && shareFits(cardHeight, panelPx)
        // Beside the picture only when the text has room to be read; under it would add rows the band has no height for.
        const hasLines = !hasPicture || slotPx >= cardWidth + SHARE_TEXT_PX
        // Where the words stand for the card, as many of its lines as the height holds under the panel's row of buttons;
        // Copy card text copies all of them.
        const shownLines = hasPicture ? cardLines : cardLines.slice(0, Math.max(1, Math.floor((panelPx - THEME.band.row) / THEME.band.row)))
        panel = (
          <Box flexDirection="column" rowGap="sm">
            <Box flexDirection="row" alignItems="center" gap={1} flexWrap="wrap" rowGap="sm">
              <Button key="share-copy" variant="primary" label="Copy card text" onPress={press => guarded($, () => pressCopyCard($, press.surface))()} />
              <Button key="share-close" label="Close" dimColor onPress={guarded($, () => setSharing($, () => false))} />
              <Box flexGrow={1} />
              <Box flexShrink={1}>
                {said !== '' ? (
                  <Text color={THEME.color.amber} wrap="truncate-end">
                    {said}
                  </Text>
                ) : (
                  <Text dimColor wrap="truncate-end">
                    Counts only: no name, no path.
                  </Text>
                )}
              </Box>
            </Box>
            <Box flexDirection="row" alignItems="flex-start" gap={2} flexWrap="wrap" rowGap="sm">
              {hasPicture &&
                art(
                  card,
                  `Share card: Lv ${v.level} ${v.title}${v.streak > 0 ? `, ${v.streak}-day streak` : ''}, ${best.length} best badges`,
                  cardWidth,
                  cardHeight,
                )}
              {hasLines && (
                <Box flexDirection="column" rowGap="sm" flexGrow={1} flexShrink={1} minWidth={24}>
                  {shownLines.map((line, i) => (
                    <Text key={`card-${i}`} bold={i === 0} dimColor={i > 0} wrap="truncate-end">
                      {line}
                    </Text>
                  ))}
                </Box>
              )}
            </Box>
          </Box>
        )
      }

      // While visiting, the friend's room replaces the panel: no pickers, one way home.
      if (guest !== null) {
        // The row and its frame, which the room's height gives way to.
        underRoomRows = GUEST_ROWS
        panel = (
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Box flexGrow={1} flexShrink={1}>
              <Text color={THEME.color.sky} wrap="truncate-end">
                {`Visiting a friend's room: ${roomWords(guest)}`}
              </Text>
            </Box>
            <Button key="back-home" variant="primary" label="Back home" onPress={guarded($, () => leaveVisit($))} />
          </Box>
        )
      }

      return { panel, underRoomRows }
    }

    // The terminal's band is cut to its height before anything else is drawn; the other surfaces scroll what is taller.
    const plan = hasArt
      ? null
      : termPlanOf(mode, e.props.maxRows, isPlain, { hasWait: waitedOn !== '', hasVisit: guest !== null, hasNote: said !== '', crew: crewRows })
    const crewAllowed = plan === null ? CREW_ROWS + 1 : plan.crew
    const agentRows = Math.min(team.rows.length, CREW_ROWS, crewAllowed)

    // The agents at work, one row each, only while there are any: no tab to open, nothing to press.
    const extra = team.rows.length - CREW_ROWS
    const tally = [
      extra > 0 ? `+${extra} more at work` : '',
      team.done > 0 ? `${team.done} done` : '',
      team.stopped > 0 ? `${team.stopped} stopped` : '',
    ]
      .filter(part => part !== '')
      .join(' · ')
    // Where the band is short of height, the agents share one row: how many, and what each is on.
    const crewRow =
      agentRows === 0 ? null : (
        <Box key="crew-row" flexDirection="row" gap={1}>
          <Text color="claude">●</Text>
          <Box flexGrow={1} flexShrink={1}>
            <Text dimColor wrap="truncate-end">
              {[`${plural(team.rows.length, 'agent')} at work`, ...team.rows.map(row => row.label), tally].filter(part => part !== '').join(' · ')}
            </Text>
          </Box>
        </Box>
      )
    const crewStrip =
      agentRows === 0 ? null : (
        <Box flexDirection="column" rowGap="sm">
          {team.rows.slice(0, agentRows).map(row => (
            <Box key={`agent-${row.id}`} flexDirection="row" gap={1}>
              <Text color={row.isRunning ? 'claude' : undefined} dimColor={!row.isRunning}>
                {row.isRunning ? '●' : '◌'}
              </Text>
              <Text bold>{row.type}</Text>
              <Box flexGrow={1} flexShrink={1}>
                <Text dimColor wrap="truncate-end">
                  {row.isRunning ? row.label : `waiting · ${row.label}`}
                </Text>
              </Box>
              <Text dimColor tabular>
                {elapsedOf(row.minutes)}
              </Text>
            </Box>
          ))}
          {tally !== '' && crewAllowed > agentRows && <Text dimColor>{tally}</Text>}
        </Box>
      )

    // A panel sits in a round frame, except where its own rows are cards (the room's pickers) or it is drawn edge
    // to edge (the quests, the badge wall, the podium, the share card): the host's own card is frame enough, and a
    // second border would cost a row the band's height has no room for.
    const isFramed = open === 'chest' || guest !== null
    const frame = (panel: RenderElement | null) =>
      panel === null ? null : hasArt && isFramed ? (
        <Box flexDirection="column" rowGap="sm" borderStyle="round" borderColor={THEME.color.line} paddingX={1}>
          {panel}
        </Box>
      ) : (
        panel
      )

    // First in the band, on every surface: a tab may hide the strip, and the terminal has no picture.
    const waitRow =
      waitedOn === '' ? null : (
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Text bold color={THEME.color.white} backgroundColor={THEME.color.danger}>
            {' ! '}
          </Text>
          <Box flexGrow={1} flexShrink={1}>
            <Text bold color={THEME.color.dangerText} wrap="truncate-end">
              {waitLineOf(waitedOn)}
            </Text>
          </Box>
        </Box>
      )

    // The terminal has no picture and no height buttons: text rows that fit `maxRows`, the commands named in the room.
    if (plan !== null) {
      const framed = frame((await buildPanel(windowPx - fixedRows * THEME.band.row)).panel)
      const slotCells = band.slot !== null && band.slot.type === 'Button' ? cellsOf(band.slot.props.label) + 4 : 0
      const status: StatusInput = {
        stage: stage.name,
        level: v.level,
        into: v.into,
        need: v.need,
        streak: v.streak,
        combo: v.combo,
        state: { id: state.id, label: state.label, color: state.color },
        ctx: band.ctx,
        quests: { claimed: doneCount, total: QUESTS_A_DAY, isReady: ready.length > 0 },
        isPlain,
      }
      const questRows: QuestInput[] = v.quests.map(quest => ({
        name: questName(quest.kind),
        done: quest.done,
        target: quest.target,
        isClaimed: quest.isClaimed,
        isReady: quest.done >= quest.target && !quest.isClaimed,
      }))
      const columns = e.props.bodyColumns
      const statusRow = termRow(ui, 'status', statusLine(status, columns - (slotCells > 0 ? slotCells + 1 : 0), plan.form === 'mini'), band.slot)
      const rows =
        plan.form === 'scene'
          ? [
              ...sceneRows({ status, pet: room.pet, sky: skyLine }).map((row, i) => termSceneRow(ui, `scene-${i}`, row, i === 2 ? band.slot : null)),
              termHintRow(ui),
            ]
          : [
              statusRow,
              plan.form === 'mini' ? null : mode === 'full' ? tabsRow(ui, band, tabsFitOf(band)) : termRow(ui, 'quests', questsLine(status, questRows, columns), null),
            ]

      return (
        <Box flexDirection="column" rowGap="sm">
          {plan.hasWait && waitRow}
          {rows}
          {/* A tab body is the Full band's; a visit's row replaces it, and is kept before the agents' rows. */}
          {guest === null ? (plan.form === 'mini' ? null : framed) : plan.hasVisit && framed}
          {crewStrip}
          {plan.hasNote && (
            <Text color={THEME.color.amber} wrap="truncate-end">
              {said}
            </Text>
          )}
        </Box>
      )
    }

    // In the last step of fitting, an open tab says what it holds in one row, with the button it cannot do without.
    const summaryOf = (): RenderElement | null => {
      const line = (text: string, buttons: RenderElement | readonly RenderElement[] | null = null) => (
        <Box key="summary" flexDirection="row" alignItems="center" gap={1}>
          <Box flexGrow={1} flexShrink={1}>
            <Text dimColor wrap="truncate-end">
              {text}
            </Text>
          </Box>
          {buttons}
        </Box>
      )
      if (isShareOpen) {
        return line('Your card, as text to paste', [
          <Button key="share-copy" variant="primary" label="Copy card text" onPress={press => guarded($, () => pressCopyCard($, press.surface))()} />,
          <Button key="share-close" label="Close" dimColor onPress={guarded($, () => setSharing($, () => false))} />,
        ])
      }
      if (open === 'chest') {
        return line('Daily chest opened. A new chest waits on the sill tomorrow.')
      }
      if (open === 'quests') {
        return line(
          `Quests ${doneCount}/${QUESTS_A_DAY} · ${restLineOf(v)}`,
          ready.length > 0 ? (
            <Button
              key="claim"
              variant="primary"
              label={`Claim +${ready.reduce((sum, quest) => sum + quest.reward, 0)}`}
              onPress={guarded($, () => doClaim($))}
            />
          ) : null,
        )
      }
      if (open === 'badges') {
        return line([`Badges ${owned}/${BADGES.length}`, nextLineOf(v)].filter(part => part !== '').join(' · '))
      }
      if (open === 'ranks') {
        const me = shownBoard?.me ?? shownBoard?.rows.find(row => row.name === joined?.name) ?? null
        return line(joined === null ? 'Join the leaderboard: /quest join <nickname>' : me === null ? `Leaderboard · ${joined.name}` : `Leaderboard · you are #${me.rank} · ${me.xp} XP`)
      }

      return line('The room comes back when the band has the height for it.')
    }

    // Full is the header, the tabs and the open tab; Room is the header and the room; 1-Line is one row.
    // A friend's visit keeps the picture where there is one, and the way home in every height. The room is as tall as it
    // is drawn, less what the panel needs under it, and never under its floor.
    // The host scrolls a band taller than its window, so the band is held to it: built as designed, then again with less
    // until it fits. The agents share one row first, then the header folds to one row, then the room gives up its floor,
    // and last the open tab says what it holds in a row. The waiting prompt and the way home from a visit are never
    // given up.
    const noteRows = said === '' || isNoteInPanel ? 0 : 1
    const waitRows = waitedOn === '' ? 0 : 1
    const isSummarized = (step: number) => step >= SUMMARY_STEP && guest === null
    // The room's picture is made only for the step that is shown: made at every step it would miss its cache each time,
    // and the host would start the room's animations again on every draw. A stand-in of the same height is measured.
    const bandAt = async (step: number, isShown: boolean) => {
      const isCrewRow = step >= 1
      const isHeaderFolded = step >= 2 && mode !== 'line'
      const headerCount = mode === 'line' || isHeaderFolded ? 1 : headerRowCount
      const crewCount = isCrewRow ? (agentRows === 0 ? 0 : 1) : crewRows
      const panelPx = windowPx - (headerCount + tabRowCount + waitRows + crewCount + noteRows) * THEME.band.row
      const built = isSummarized(step) ? { panel: summaryOf(), underRoomRows: 0 } : await buildPanel(panelPx)
      const roomCap = Math.max(step >= TIGHT_ROOM_STEP ? THEME.room.tightPx : THEME.room.minPx, Math.min(THEME.room.maxPx, panelPx - built.underRoomRows * THEME.band.row))
      const hasScene = showsScene && !(isSummarized(step) && open === 'room')

      return (
        <Box flexDirection="column" rowGap="sm">
          {waitRow}
          {mode === 'line' || isHeaderFolded ? miniRow(ui, band) : headerRow(ui, band)}
          {mode === 'full' && tabsRow(ui, band)}
          {hasScene &&
            art(
              isShown ? sceneAt(roomCap) : '',
              guest !== null ? `A friend's room: ${roomWords(guest)}` : `The Lantern Nook: your ${named} companion's room`,
              undefined,
              roomSizeOf(roomPx, roomCap).height,
            )}
          {isSummarized(step) ? built.panel : frame(built.panel)}
          {isCrewRow ? crewRow : crewStrip}
          {said !== '' && !isNoteInPanel && (
            <Text color={THEME.color.amber} wrap="truncate-end">
              {said}
            </Text>
          )}
        </Box>
      )
    }
    for (let step = 0; step < SUMMARY_STEP; step += 1) {
      // Only a room has a floor to lower.
      if (step === TIGHT_ROOM_STEP && !showsScene) {
        continue
      }
      if (drawnHeight(await bandAt(step, false)) <= windowPx) {
        return bandAt(step, true)
      }
    }

    return bandAt(SUMMARY_STEP, true)
  })

  // On the desktop the word is the step's real text (`Creating notes.md`), so it stays.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    if (e.props.message !== null || e.surface === 'desktop' || (await read($, isHidden))) {
      return next(e)
    }
    const picked = await read($, word)

    return picked === '' ? next(e) : next({ ...e, props: { ...e.props, word: picked } })
  })

  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    if (e.props.plugin !== 'code-quest') {
      return next(e)
    }
    const { value: recap } = await $.state.get({ ...recaps, id: e.props.id })
    if (recap === undefined) {
      return next(e)
    }
    const names = recap.badges.map(badgeName).join(', ')
    const evolved = stageNameFor(recap.levelUp, (await read($, decor)).species)
    const title = recap.levelUp > 0 ? `Level up: Lv ${recap.levelUp} · ${titleOf(recap.levelUp)}` : `New badge: ${names}`
    const { Box, Text } = $.ui.resolve(e)
    let picture: RenderElement | null = null
    if (e.surface !== 'terminal') {
      const { Svg } = $.ui.resolve(e)
      picture = <Svg source={celebrationSvg(recap.levelUp > 0 ? String(recap.levelUp) : '★')} alt={title} width={56} height={56} />
    }

    return (
      <Box flexDirection="row" alignItems="center" gap={2} borderStyle="round" borderColor="warning" paddingX={1}>
        {picture}
        <Box flexDirection="column" rowGap="sm">
          <Text bold color="warning">{title}</Text>
          {recap.levelUp > 0 && recap.badges.length > 0 && <Text>{`New badge: ${names}`}</Text>}
          {recap.levelUp > 0 && stageOf(recap.levelUp).from === recap.levelUp && recap.levelUp > 1 && (
            <Text color="claude">{`Your companion evolved into a ${evolved}!`}</Text>
          )}
          <Text dimColor>{recap.chest > 0 ? `Daily chest +${recap.xp} XP` : `This turn +${recap.xp} XP`}</Text>
        </Box>
      </Box>
    )
  })
}

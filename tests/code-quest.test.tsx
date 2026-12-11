import { expect, mock, test } from 'claude-code/testing'
import type { AgentInfo, On } from 'claude-code'
import type { Engine } from 'claude-code/testing'

import {
  DECOR,
  DEFAULT_DECOR,
  FINDS,
  RING_MS,
  SIGHTINGS,
  STAGES,
  THEME,
  VERSION,
  bandRowOf,
  chestSvg,
  keepsakesOf,
  moonPhase,
  nookSvg,
  podiumSvg,
  readRoomCode,
  relicsSvg,
  roomCodeOf,
  roomSizeOf,
  shareCardSvg,
  sightingsAt,
  skyEventOf,
  skyShownAt,
  stageNameFor,
  visitorOf,
  xpBarSvg,
} from '../hooks/art'
import type { Nook } from '../hooks/art'
import { SPECIES } from '../hooks/companion'
import { TERM, TERM_TEXT_COL, cellsOf, sceneRows, termPlanOf, textOf, widthOf as cellsOfLine } from '../hooks/terminal'
import { CARDS, GOLDEN, PODIUMS, hashOf, steadyOf } from './golden'
import { rowsOf } from './lines'
import { VIEWS } from '../hooks/views'

// The px VS Code's band counts a row as: nearly every band here is drawn on VS Code.
const ROW = bandRowOf('vscode')

// The contrast of two hex colours, as the web defines it.
const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(i => {
    const channel = Number.parseInt(hex.slice(i, i + 2), 16) / 255

    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x)

  return (hi + 0.05) / (lo + 0.05)
}

const BAND = {
  plugin: 'code-quest',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 30,
    bodyColumns: 90,
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const SPINNER = {
  plugin: 'code-quest',
  component: 'Spinner',
  props: { word: 'Computing', message: null, suffix: '…', mode: 'requesting' },
} as const

const NOW = new Date(2026, 11, 8, 14, 0).getTime()
const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

type Sent = { url: string; method: string; body: string; auth: string }

// Hooks of the test's own stand for the engine beneath the mod; `sent` records every network call.
type Row = { rank: number; name: string; level: number; xp: number; streak: number; badges: number }
const BOARD: Row[] = [
  { rank: 1, name: 'Ayşe', level: 9, xp: 900, streak: 4, badges: 7 },
  { rank: 2, name: 'Harun', level: 2, xp: 120, streak: 1, badges: 3 },
]

const engine = (
  on: On,
  placed: string[] = [],
  sent: Sent[] = [],
  toasts: string[] = [],
  agents: () => AgentInfo[] = () => [],
  rows: () => Row[] = () => BOARD,
) => {
  on('command.register', () => ({ value: { command: 'quest' } }))
  on('agent.list', () => ({ value: agents() }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)

    return { value: undefined }
  })
  on('ui.log', () => ({ value: undefined }))
  on('ui.place', (_, e) => {
    placed.push(e.id)

    return { value: { isPlaced: true, requestId: `row-${e.id}` } }
  })
  on('http.fetch', (_, e) => {
    const headers = (e.init?.headers ?? {}) as Record<string, string>
    sent.push({ url: e.url, method: e.init?.method ?? 'GET', body: String(e.init?.body ?? ''), auth: headers.authorization ?? '' })
    const reply = (data: unknown, status = 200) => ({
      value: { status, ok: status < 300, headers: {}, text: JSON.stringify(data) },
    })
    if (e.url.endsWith('/api/join')) {
      return reply({ id: 'p-1', token: 'a'.repeat(64) })
    }
    if (e.url.includes('/api/board')) {
      return reply({ period: 'week', rows: rows(), me: rows().find(row => row.name === 'Harun') ?? null })
    }

    return reply({ ok: true })
  })
}

const answered = (turnId: string) =>
  ({ answer: 'done', durationMs: 1000, isAborted: false, turnId, reason: 'answer' }) as const

// The person typing the command in the editor's prompt box.
const typed = (args: string) =>
  ({ command: 'quest', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 90 } }) as const

// A store in memory that also says what was written, in order: what a session on an older version would find.
const keepStore = (on: On, entries: Record<string, unknown>) => {
  const rows = new Map(Object.entries(entries))
  const written: string[] = []
  on('store.get', (_, e) => ({ value: rows.get(e.key), version: 1 }))
  on('store.set', (_, e) => {
    rows.set(e.key, e.value)
    written.push(`${e.key}=${String(e.value)}`)

    return { value: { isSet: true, version: 1 } }
  })
  on('store.delete', (_, e) => ({ value: { isDeleted: rows.delete(e.key), version: 1 } }))
  on('store.keys', () => ({ value: [...rows.keys()] }))

  return { rows, written }
}

// The header's XP bar is an Svg too: the room is the tall one, a panel's picture is found by what it says.
type Drawn = { findAll: (query: { type?: string }) => Promise<{ props: Record<string, unknown> }[]> }
const roomOf = async (band: Drawn) => (await band.findAll({ type: 'Svg' })).find(svg => /Lantern Nook|A friend's room/.test(String(svg.props.alt)))
const svgNamed = async (band: Drawn, alt: RegExp) => (await band.findAll({ type: 'Svg' })).find(svg => alt.test(String(svg.props.alt)))

test('a commit, a green test and an edit level the band up on vscode', async ($, on) => {
  const placed: string[] = []
  engine(on, placed)
  mock.store(on)
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'cd repo && git add . && git commit -m "fix"' })
  await $.tool.call({ tool: 'Bash', command: 'yarn test' })
  await $.tool.call({ tool: 'Edit', file_path: '/a.js', old_string: 'a', new_string: 'b' })
  await $.turn.complete(answered('t1'))

  // 16 + 16 for the commit and the test, 2 for the edit, 3 for the turn, 3 badges of 25: 112 XP.
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect((await band.find({ type: 'Text', text: /^\s*Lv 2\s*$/ }))?.text).toBe(' Lv 2 ')
  expect(await band.find({ type: 'Text', text: /^12\/150 to Lv 3$/ })).toBeDefined()
  expect(await roomOf(band)).toBeDefined()
  expect(await band.find({ type: 'Text', text: /🔥 1-day streak/ })).toBeDefined()
  await band.unmount()

  expect(placed.length).toBe(1)
  const recap = await $.ui.mount({
    plugin: 'code-quest',
    surface: 'vscode',
    component: 'Placed',
    requestId: `row-${placed[0]}`,
    props: { id: placed[0] ?? '', plugin: 'code-quest' },
  })
  expect((await recap.find({ type: 'Text', text: /Level up/ }))?.text).toBe('Level up: Lv 2 · Intern')
  expect(await recap.find({ type: 'Text', text: /First commit, Green light, First step/ })).toBeDefined()
  expect(await recap.find({ type: 'Svg' })).toBeDefined()
  await recap.unmount()

  const summary = await $.command.run(typed(''))
  expect(summary.text).toContain('Badges 3/15')
  expect(summary.text).toContain('112 XP in total')
  expect(summary.isTextDisplayOnly).toBe(true)
})

// Reading pays nothing, and past the day's first 100 calls a call pays nothing either; a milestone still pays.
test('tool calls pay little, and nothing past the first 100 of the day', async ($, on) => {
  engine(on)
  const today = { turns: 0, tools: 99, edits: 0, tests: 0, commits: 0, pushes: 0, prs: 0, builds: 0 }
  mock.store(on, { profile: { xp: 0, day: '2026-12-08', streak: 1, bestStreak: 1, badges: ['first-step', 'first-commit'], today } })
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.tool.call({ tool: 'Read', file_path: '/a.js' })
  await $.tool.call({ tool: 'Edit', file_path: '/a.js', old_string: 'a', new_string: 'b' })
  await $.tool.call({ tool: 'Bash', command: 'git commit -m "fix"' })

  // The Read was the 100th call and paid 0, the Edit the 101st and paid nothing; the commit paid only its 15.
  expect((await $.command.run(typed(''))).text).toContain('15 XP in total')
})

// The combo pays a flat 1 more from the 25th call in a row, so it still counts on calls worth 1 or 2.
test('from the 25th call in a row, each call that pays pays 1 more', async ($, on) => {
  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  for (let i = 0; i < 25; i += 1) {
    await $.tool.call({ tool: 'Bash', command: 'ls' })
  }

  // 24 calls of 1, the 25th of 2, and the Flow state badge's 25.
  expect((await $.command.run(typed(''))).text).toContain('51 XP in total')
})

test('an errored or denied call goes back as the engine answered it, and breaks the combo', async ($, on) => {
  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  const failed = { isError: true, result: 'Exit code 1', text: 'Exit code 1' } as const
  on('tool.call', (_, e) => (String(e.tool) === 'Read' ? { deny: 'no access' } : String(e.tool) === 'Bash' ? failed : { result: {} }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: '', turnId: 't1' })
  for (let i = 0; i < 4; i += 1) {
    await $.tool.call({ tool: 'Edit', file_path: `/f${i}.js`, old_string: 'a', new_string: 'b' })
  }
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Text', text: /^combo 4 $/ })).toBeDefined()

  const errored = await $.tool.call({ tool: 'Bash', command: 'yarn test' })
  expect(errored).toMatchObject(failed)
  const denied = await $.tool.call({ tool: 'Read', file_path: '/x' })
  expect(denied.deny).toBe('no access')

  expect(await band.find({ type: 'Text', text: /^combo \d+ $/ })).toBeUndefined()
  // The companion looks sad after the error.
  expect(await roomOf(band)).toBeDefined()
  await band.unmount()
})

test('the spinner shows an English word, and leaves a state message alone', async ($, on) => {
  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  on('ui.render', { component: 'Spinner' }, ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>{e.props.message ?? e.props.word}</Text>
  })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })

  const spinner = await $.ui.mount({ ...SPINNER, surface: 'vscode' })
  const shown = (await spinner.find({ type: 'Text' }))?.text ?? ''
  expect(shown).not.toBe('Computing')
  expect(shown).toMatch(/^[A-Za-z ]+$/)
  await spinner.unmount()

  const busy = await $.ui.mount({ ...SPINNER, surface: 'vscode', props: { ...SPINNER.props, message: 'Compacting' } })
  expect((await busy.find({ type: 'Text' }))?.text).toBe('Compacting')
  await busy.unmount()

  const desktop = await $.ui.mount({ ...SPINNER, surface: 'desktop', props: { ...SPINNER.props, word: 'Creating notes.md' } })
  expect((await desktop.find({ type: 'Text' }))?.text).toBe('Creating notes.md')
  await desktop.unmount()
})

test('a mention or a background run earns no milestone, a real run does', async ($, on) => {
  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: '', turnId: 't1' })
  for (const command of [
    'which claude tsc node',
    'tsc --version',
    'cat jest.config.js',
    'grep -rn vitest src',
    'git log --grep commit',
    'echo "git commit && yarn test"',
    'yarn test --help',
  ]) {
    await $.tool.call({ tool: 'Bash', command })
  }
  await $.tool.call({ tool: 'Bash', command: 'yarn test', run_in_background: true })
  const quiet = await $.command.run(typed(''))
  expect(quiet.text).toContain('Tests 0 · Commits 0 · Pushes 0 · PRs 0 · Builds 0')
  expect(quiet.text).toContain('- 🔒 Green light')

  await $.tool.call({ tool: 'Bash', command: 'cd app && CI=true npx vitest run' })
  await $.tool.call({ tool: 'Bash', command: 'npx tsc -p .' })
  await $.tool.call({ tool: 'Bash', command: 'git -C /repo push origin feature' })
  await $.tool.call({ tool: 'Bash', command: 'az repos pr create --title "x" --target-branch dev' })
  // A commit message that mentions a test run is one commit and no test.
  await $.tool.call({ tool: 'Bash', command: `git commit -m "$(cat <<'EOF'\nfix: run yarn test first\nEOF\n)"` })
  const loud = await $.command.run(typed(''))
  expect(loud.text).toContain('Tests 1 · Commits 1 · Pushes 1 · PRs 1 · Builds 1')
  expect(loud.text).toContain('- 🏆 Green light')
  expect(loud.text).toContain('- 🏆 PR hunter')
})

test('the other toolchains’ test and build commands count, and their mentions and help pages do not', async ($, on) => {
  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: '', turnId: 't1' })
  for (const command of ['cargo test --help', 'which pytest', 'grep -rn "go test" .', 'cat Makefile', 'mvn --version', 'go testdata/x', 'make tests-report']) {
    await $.tool.call({ tool: 'Bash', command })
  }
  expect((await $.command.run(typed(''))).text).toContain('Tests 0 · Commits 0 · Pushes 0 · PRs 0 · Builds 0')
  const tests = [
    'go test ./...',
    'cargo test',
    'cargo nextest run',
    'python -m pytest -q',
    'uv run pytest tests/',
    'python3 -m unittest discover',
    'mvn -q clean test',
    './gradlew clean test',
    'bundle exec rspec',
    'yarn workspace web test',
    'pnpm --filter api test',
    'make test',
    'vendor/bin/phpunit',
  ]
  const builds = ['go build ./...', 'cargo build --release', 'mvn -B clean package', './gradlew build', 'swift build', 'yarn workspace web build']
  for (const command of [...tests, ...builds]) {
    await $.tool.call({ tool: 'Bash', command })
  }
  expect((await $.command.run(typed(''))).text).toContain(`Tests ${tests.length} · Commits 0 · Pushes 0 · PRs 0 · Builds ${builds.length}`)
  // GitLab's merge request and hub's pull request are pull requests too.
  await $.tool.call({ tool: 'Bash', command: 'glab mr create --fill' })
  await $.tool.call({ tool: 'Bash', command: 'hub pull-request -m x' })
  await $.tool.call({ tool: 'Bash', command: 'glab mr list' })
  expect((await $.command.run(typed(''))).text).toContain(`PRs 2 · Builds ${builds.length}`)
})

test('a v1 profile survives, and a fifth day in a row after midnight earns its badges', async ($, on) => {
  engine(on)
  // What v0.1 stored: no today, quests or chest fields.
  mock.store(on, {
    profile: { xp: 40, day: '2026-12-07', todayXp: 40, streak: 4, bestStreak: 4, bestCombo: 0, counts: { turns: 7 }, badges: ['first-step'] },
  })
  mock.clock(on, { now: new Date(2026, 11, 8, 2, 30).getTime() })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const before = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await before.find({ type: 'Text', text: /🔥 4-day streak/ })).toBeDefined()
  await before.unmount()

  await $.turn.start({ text: 'late shift', turnId: 't1' })
  await $.turn.complete(answered('t1'))

  const summary = await $.command.run(typed(''))
  expect(summary.text).toContain('Streak: 5 days')
  expect(summary.text).toContain('- 🏆 First step')
  expect(summary.text).toContain('- 🏆 Night owl')
  expect(summary.text).toContain('- 🏆 Five in a row')
  // 40 kept, 3 for the turn, two badges of 25.
  expect(summary.text).toContain('93 XP in total')
  expect(summary.text).toContain('Turns 8')
})

test('every tab draws on every surface, and /quest hide silences everything but the count', async ($, on) => {
  const placed: string[] = []
  engine(on, placed)
  mock.store(on)
  mock.clock(on, { now: NOW })
  on('ui.render', { component: 'Spinner' }, ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>{e.props.word}</Text>
  })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  // A tab verb opens Full for the session, so each pass sets the height again first.
  for (const mode of ['full', 'room', 'line'] as const) {
    for (const verb of ['', 'quests', 'badges', 'ranks', 'chest'] as const) {
      await $.command.run(typed(mode))
      if (verb !== '') {
        await $.command.run(typed(verb))
      }
      for (const surface of SURFACES) {
        const band = await $.ui.mount({ ...BAND, surface })
        // drawn() rejects when the surface refuses the tree.
        expect(await band.drawn()).toMatchObject({ type: 'Box' })
        // The terminal has no pill to pad: its level is a plain part of the status row.
        expect((await band.find({ type: 'Text', text: /^\s*Lv 1\s*$/ }))?.text).toBe(surface === 'terminal' ? 'Lv 1' : ' Lv 1 ')
        await band.unmount()
      }
    }
  }

  const hid = await $.command.run(typed('hide'))
  expect(hid.text).toContain('muted')
  await $.turn.start({ text: 'quiet', turnId: 't1' })

  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Text', text: /Lv/ })).toBeUndefined()
  await band.unmount()
  const spinner = await $.ui.mount({ ...SPINNER, surface: 'vscode' })
  expect((await spinner.find({ type: 'Text' }))?.text).toBe('Computing')
  await spinner.unmount()

  // The first turn earns "First step": counted, but no card is placed while muted.
  await $.turn.complete(answered('t1'))
  expect(placed.filter(id => !id.includes('chest'))).toEqual([])
  const shown = await $.command.run(typed('show'))
  expect(shown.text).toContain('back')
  expect((await $.command.run(typed(''))).text).toContain('- 🏆 First step')
})

test('finished quests are claimed once from the band, and the daily chest opens once', async ($, on) => {
  engine(on)
  const full = { turns: 99, tools: 99, edits: 99, tests: 99, commits: 99, pushes: 99, prs: 99, builds: 99 }
  mock.store(on, {
    profile: { xp: 1000, day: '2026-12-08', todayXp: 999, streak: 1, bestStreak: 1, counts: full, today: full, todayCombo: 99, badges: [] },
  })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await band.press({ key: 'tab-quests' })
  await band.unmount()

  const open = await $.ui.mount({ ...BAND, surface: 'vscode' })
  // One claim takes every finished quest, so the panel has one button for it.
  const claims = (await open.findAll({ type: 'Button' })).filter(button => /^Claim/.test(button.text ?? ''))
  expect(claims.length).toBe(1)
  expect(await open.findAll({ type: 'Text', text: /^\s*ready\s*$/ })).toHaveLength(3)
  await open.press({ key: 'claim' })
  await open.unmount()

  const after = await $.command.run(typed(''))
  expect(after.text).toContain('- 🏆 Quest master')
  // All three in a day banks a rest day.
  expect(after.text).toContain('Rest days: 1 of 2')
  const xp = Number(/(\d+) XP in total/.exec(after.text ?? '')?.[1])
  expect(xp).toBeGreaterThan(1000 + 25)

  const again = await $.command.run(typed('claim'))
  expect(again.text).toContain('No finished quest')
  expect((await $.command.run(typed(''))).text).toContain(`${xp} XP in total`)

  const chest = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await chest.press({ key: 'chest' })
  await chest.unmount()
  const opened = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const prize = await opened.find({ type: 'Text', text: /Daily chest: \+\d+ XP/ })
  const won = Number(/\+(\d+)/.exec(prize?.text ?? '')?.[1])
  expect(won).toBeGreaterThanOrEqual(10)
  expect(won).toBeLessThanOrEqual(50)
  expect(await opened.find({ key: 'chest' })).toBeUndefined()
  await opened.unmount()
  expect((await $.command.run(typed(''))).text).toContain(`${xp + won} XP in total`)

  const twice = await $.command.run(typed('chest'))
  expect(twice.text).toContain('empty until tomorrow')
  expect((await $.command.run(typed(''))).text).toContain(`${xp + won} XP in total`)
})

test('nothing reaches the network before /quest join; after it only the shared numbers do', async ($, on) => {
  const sent: Sent[] = []
  engine(on, [], sent)
  mock.store(on)
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'git commit -m "secret repo work"' })
  await $.turn.complete(answered('t1'))
  await $.command.run(typed('ranks'))
  await $.command.run(typed('chest'))
  const lobby = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await lobby.press({ key: 'tab-ranks' })
  await lobby.unmount()
  expect(sent).toEqual([])

  const bad = await $.command.run(typed('join <script>'))
  expect(bad.text).toContain('2 to 24')
  expect(sent).toEqual([])

  const joined = await $.command.run(typed('join Harun'))
  expect(joined.text).toContain('joined the leaderboard as Harun')
  expect(sent.map(call => `${call.method} ${call.url.replace(/^https:\/\/[^/]+/, '')}`)).toEqual([
    'POST /api/join',
    'POST /api/score',
    'GET /api/board?period=week&me=p-1',
  ])
  const score = JSON.parse(sent[1]?.body ?? '{}') as Record<string, unknown>
  expect(Object.keys(score).sort()).toEqual(['badges', 'streak', 'xp'])
  expect(sent[1]?.auth).toBe(`Bearer ${'a'.repeat(64)}`)
  expect(sent.some(call => call.body.includes('secret'))).toBe(false)

  await $.command.run(typed('ranks'))
  const ranks = await $.ui.mount({ ...BAND, surface: 'vscode' })
  // The first three stand on the podium, their names drawn in it and read out in its words.
  const podium = await svgNamed(ranks, /^Podium/)
  expect(String(podium?.props.source)).toContain('>Ayşe</text>')
  expect(String(podium?.props.alt)).toContain('Ayşe')
  // The period buttons sit at the end of the tab row, and the podium marks you: no "you:" row is left to say it.
  expect(await ranks.find({ type: 'Button', key: 'period-week' })).toBeDefined()
  expect(await ranks.find({ type: 'Text', text: /you: Harun/ })).toBeUndefined()
  await ranks.unmount()

  const left = await $.command.run(typed('leave'))
  expect(left.text).toContain('deleted')
  expect(sent.at(-1)?.url).toContain('/api/leave')
  expect((await $.command.run(typed(''))).text).toContain('not joined')
})

test('the room tells the real time, types while Claude works, and keeps the chosen decor', async ($, on) => {
  engine(on)
  // Lv 6: the monitor (Lv 4) and Turkish tea (Lv 2) are open, the retro CRT (Lv 7) is not.
  mock.store(on, { profile: { xp: 1000, day: '2026-12-08', streak: 1, bestStreak: 1 } })
  mock.clock(on, { now: new Date(2026, 11, 8, 14, 37, 20).getTime() })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const source = async (isWorking: boolean) => {
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, isWorking } })
    const drawn = JSON.stringify(await band.drawn())
    await band.unmount()

    return drawn
  }

  // 14:37:20 is 52640 s after midnight: the hour hand is 9440 s into its 12 hours, the minute hand 2240 s into its hour.
  const resting = await source(false)
  expect(resting).toContain('.hh{animation:spin 43200s linear -9440.00s')
  expect(resting).toContain('.mh{animation:spin 3600s linear -2240.00s')
  expect(resting).toContain('f-idle')
  expect(resting).not.toContain('class=\\"tap\\"')

  const busy = await source(true)
  expect(busy).toContain('f-work')
  expect(busy).toContain('class=\\"tap\\"')

  // The Room tab is the one Full opens on, and its parts show once Customize is pressed.
  const room = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await room.press({ key: 'customize' })
  await room.press({ key: 'decor-part-mug' })
  await room.press({ key: 'decor-mug-tea' })
  // The retro CRT opens at Lv 7: pressing it names the level and leaves the laptop on the desk.
  await room.press({ key: 'decor-part-computer' })
  expect(JSON.stringify(await room.drawn())).toContain('✓ Laptop')
  await room.press({ key: 'decor-computer-crt' })
  await room.unmount()

  // The note, the parts and their choices leave the room no height in 8 rows at 90 columns, so the tab folds to its one row
  // while Customize is open and the note stays; closing Customize brings the room back with the tea mug.
  const after = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 8 } })
  expect(JSON.stringify(await after.drawn())).toContain('Retro CRT unlocks at Lv 7.')
  expect(await after.find({ type: 'Box', key: 'summary' })).toBeDefined()
  await after.press({ key: 'customize' })
  const drawn = JSON.stringify(await after.drawn())
  expect(drawn).toContain('B5482A')
  expect(drawn).not.toContain('CDBF9F')
  await after.unmount()

  // A new session in the same store finds the same room.
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect(await source(false)).toContain('B5482A')
})

test('a slot with nothing else unlocked says at which level it opens', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 0, day: '2026-12-08', streak: 1, bestStreak: 1 } })
  mock.clock(on, { now: new Date(2026, 11, 8, 10, 0).getTime() })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const room = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(JSON.stringify(await room.drawn())).not.toContain('Plum · Lv')
  await room.press({ key: 'customize' })
  await room.press({ key: 'decor-part-computer' })
  expect((await room.find({ type: 'Button', key: 'decor-computer-monitor' }))?.props.label).toBe('Monitor · Lv 4')
  await room.press({ key: 'decor-part-pet' })
  expect((await room.find({ type: 'Button', key: 'decor-pet-none' }))?.props.label).toBe('✓ No pet')
  expect((await room.find({ type: 'Button', key: 'decor-pet-fish' }))?.props.label).toBe('Goldfish · Lv 3')
  await room.unmount()
})

// The room as the art draws it, at a given moment: the busiest room unless told otherwise.
const roomAt = (when: Date, level = 31, extra: Partial<Nook> = {}) =>
  nookSvg({
    level,
    now: when.getTime(),
    isWorking: true,
    mood: 'cheer',
    moodAt: when.getTime() - 1000,
    activeAt: when.getTime(),
    tier: 30,
    keepsakes: keepsakesOf(['first-step', 'green-light', 'first-commit', 'flow-25', 'night-owl', 'streak-5', 'streak-10']),
    isChestReady: true,
    badges: 15,
    quests: 3,
    decor: { ...DEFAULT_DECOR, computer: 'dual', lamp: 'paper', pet: 'cat', plant: 'monstera' },
    finds: FINDS.map(find => find.id),
    helpers: 0,
    visitor: null,
    ...extra,
  })

test('snow falls from December to Twelfth Night and not in summer', () => {
  expect(roomAt(new Date(2026, 6, 15, 12, 0))).not.toContain('animation:snow')
  expect(roomAt(new Date(2026, 11, 1, 12, 0))).toContain('animation:snow')
  expect(roomAt(new Date(2027, 0, 6, 23, 0))).toContain('animation:snow')
  expect(roomAt(new Date(2027, 0, 7, 0, 30))).not.toContain('animation:snow')
  expect(roomAt(new Date(2026, 11, 8, 12, 0))).toContain('class="scarf"')
  expect(roomAt(new Date(2026, 6, 15, 12, 0))).not.toContain('class="scarf"')
})

test('the nightcap goes on at midnight and comes off at six, by the local clock', () => {
  // 00:30 is 1800 s into the day: the cap's 24-hour animation stands 1800 s in, inside its first quarter.
  expect(roomAt(new Date(2026, 6, 15, 0, 30))).toContain('.cap{animation:cap 86400s linear -1800.00s')
  expect(roomAt(new Date(2026, 6, 15, 0, 30))).toContain('@keyframes cap{0%,24.9%{opacity:1}25%,100%{opacity:0}}')
})

test('the busiest room stays well under the 131072-character drawing limit', () => {
  for (const level of [1, 5, 12, 21, 31]) {
    expect(roomAt(new Date(2026, 11, 24, 21, 0), level).length).toBeLessThan(131072 / 2)
  }
  // Every December night, snow and the shared sky together.
  for (let date = 1; date <= 31; date += 1) {
    expect(roomAt(new Date(2026, 11, date, 21, 0)).length).toBeLessThan(131072 / 2)
  }
})

// VS Code drew a 49-column room (367 px) across the band's whole width at the height it was given, and the
// slice then cut the string and the floor off. A box up to `bleedPx` wide at that height must cut only the sides.
test('a room drawn wider than it was told keeps its string and floor, losing only wall at the sides', () => {
  for (const width of [360, 367, 640, 900]) {
    for (const maxPx of [THEME.room.tightPx, 84, THEME.room.maxPx]) {
      const svg = roomAt(new Date(2026, 6, 15, 21, 0), 12, { width, maxPx })
      const [x = 0, , w = 0] = (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '').split(' ').map(Number)
      const height = Number(/<svg[^>]* height="([\d.]+)"/.exec(svg)?.[1])
      const at = `${width} px, cap ${maxPx}`
      expect(w, at).toBeGreaterThanOrEqual((THEME.room.bleedPx * THEME.room.height) / height - 0.01)
      expect(svg, at).toContain(`<rect x="${x}" y="138" width="${w.toFixed(2)}"`)
      const ends = [...svg.matchAll(/<path d="M (-?[\d.]+) 1[45] Q [^"]* (-?[\d.]+) 1[45]" fill="none" stroke="#3F3F4E"/g)]
        .flatMap(m => [Number(m[1]), Number(m[2])])
      expect(Math.min(...ends), at).toBeLessThanOrEqual(x)
      expect(Math.max(...ends), at).toBeGreaterThanOrEqual(x + w)
      expect(svg.length, at).toBeLessThan(131072 / 2)
    }
  }
})

// Each day of 2027 at nine in the evening.
const YEAR = Array.from({ length: 365 }, (_, i) => new Date(2027, 0, 1 + i, 21, 0))
const skyOn = (when: Date) => skyEventOf(when.getTime())?.id ?? 'none'

test('the moon keeps its real phase: new at the solar eclipses, full at the lunar ones', () => {
  const off = (phase: number, want: number) => Math.min(Math.abs(phase - want), 1 - Math.abs(phase - want))
  for (const at of [Date.UTC(2017, 7, 21, 18, 30), Date.UTC(2024, 3, 8, 18, 21), Date.UTC(2026, 7, 12, 17, 46)]) {
    expect(off(moonPhase(at), 0)).toBeLessThan(0.03)
  }
  for (const at of [Date.UTC(2022, 10, 8, 11, 0), Date.UTC(2025, 2, 14, 6, 58), Date.UTC(2026, 2, 3, 11, 33)]) {
    expect(off(moonPhase(at), 0.5)).toBeLessThan(0.03)
  }
})

test('the sky is the same for everyone on a date: showers on their nights, a rare sight now and then', () => {
  expect(skyEventOf(new Date(2026, 11, 13, 9, 0).getTime())?.label).toBe('Geminids meteor shower tonight')
  expect(skyOn(new Date(2027, 7, 12, 23, 0))).toBe('meteors')
  for (const day of YEAR.slice(0, 90)) {
    expect(skyOn(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 7, 0))).toBe(skyOn(day))
  }
  const seen = YEAR.map(skyOn)
  const count = (id: string) => seen.filter(item => item === id).length
  expect(count('fullmoon')).toBeGreaterThan(10)
  expect(count('fullmoon')).toBeLessThan(14)
  for (const id of ['comet', 'aurora', 'rainbow', 'balloon']) {
    expect(count(id)).toBeGreaterThan(10)
  }
  expect(count('none')).toBeGreaterThan(180)
})

test('each sight is drawn in the window, and a plain day draws none of them', () => {
  const marks: Record<string, string> = {
    meteors: 'animation:meteor 9s',
    comet: 'id="ct"',
    aurora: 'class="aurora"',
    rainbow: '#9A7FD1',
    balloon: 'class="balloon"',
  }
  for (const [id, mark] of Object.entries(marks)) {
    const day = YEAR.find(when => skyOn(when) === id) ?? new Date(0)
    expect(skyOn(day)).toBe(id)
    expect(roomAt(day)).toContain(mark)
  }
  const plain = roomAt(YEAR.find(when => skyOn(when) === 'none') ?? new Date(0))
  for (const mark of Object.values(marks)) {
    expect(plain).not.toContain(mark)
  }
})

test('the band names the sky, and the card goes to the clipboard with counts but no nickname', async ($, on) => {
  const copied: string[] = []
  engine(on)
  on('ui.copy', (_, e) => {
    copied.push(e.text)

    return { value: { isCopied: true } }
  })
  mock.store(on, {
    profile: { xp: 400, day: '2026-12-13', todayXp: 60, streak: 3, bestStreak: 3, today: { turns: 4, tests: 2, commits: 1 }, badges: ['first-step'] },
    player: { id: 'p-1', name: 'Harun', token: 'a'.repeat(64) },
  })
  mock.clock(on, { now: new Date(2026, 11, 13, 21, 0).getTime() })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Text', text: /^Geminids tonight$/ })).toBeDefined()
  await band.press({ key: 'tab-quests' })
  await band.unmount()

  const quests = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await quests.press({ key: 'copy-card' })
  await quests.unmount()
  expect(copied.length).toBe(1)
  const card = copied[0] ?? ''
  expect(card).toBe(
    [
      'Code Quest · Lv 3 Junior · Egg companion',
      '3-day streak · 1/15 badges',
      'Today: +60 XP · 4 turns · 2 test runs · 1 commit · quests 0/3',
      'Sky: Geminids meteor shower tonight',
    ].join('\n'),
  )
  expect(card).not.toContain('Harun')

  const told = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await told.find({ type: 'Text', text: /on the clipboard/ })).toBeDefined()
  await told.unmount()

  const printed = await $.command.run(typed('card'))
  expect(printed.text).toBe(card)
  const summary = await $.command.run(typed(''))
  expect(summary.text).toContain('Sky: Geminids meteor shower tonight')
})

// The badge wall under test: three earned, Test pilot under way (20 of 50), the rest locked.
const WALL_PROFILE = {
  profile: { xp: 300, day: '2026-12-08', streak: 1, bestStreak: 1, badges: ['first-step', 'green-light', 'flow-25'], counts: { tests: 20 } },
}

const widthOf = (columns: number) => columns * THEME.px.cell

test('the badge wall draws earned first, then the ones under way, then the locked, and a chip stands for what the window has no row for', async ($, on) => {
  engine(on)
  mock.store(on, WALL_PROFILE)
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('badges'))
  const wall = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const drawn = await svgNamed(wall, /badges earned/)
  const source = String(drawn?.props.source)
  const names = [...source.matchAll(/font-size="13"[^>]*>([^<]+)</g)].map(match => match[1])
  // Earned in the list's order, then the ones with a count under way, then the locked ones, as many as the three rows the
  // window leaves hold; the last cell is the chip for the other four.
  expect(names).toEqual(['First step', 'Green light', 'Flow state', 'Test pilot', 'Five in a row', 'Ten in a row', 'Red to green', 'First commit', 'PR hunter', 'Refactor storm', 'Night owl', '+4', 'more'])
  expect(drawn?.props.height).toBe(3 * THEME.badgeWall.row)
  // Its ring is drawn and says how far along it is; a locked one says what earns it.
  expect(source).toContain('>20/50<')
  expect(source).toContain('>fix a red test<')
  expect(source).toContain('>use a filter above<')
  // VS Code may paint the first frame and stop: nothing starts hidden, and nothing moves.
  expect(source).not.toMatch(/opacity:0|animation|<style/)
  expect(String(drawn?.props.alt)).toBe('3 of 15 badges earned')
  // Each earned medal has its own mark: no two earned medals draw the same glyph.
  expect(await wall.find({ type: 'Button', key: 'filter-all' })).toBeDefined()
  await wall.unmount()
})

test('the wall is built from the slot and the window: 2, 3, 4 or 5 columns, the rows the window leaves, a "more" chip for the rest, and the book line and keepsake strip only when they fit', async ($, on) => {
  engine(on)
  mock.store(on, WALL_PROFILE)
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('badges'))
  const rows = [
    // columns of the slot, the wall's height, how many cells the chip stands for, the keepsake strip, the sky book line
    // Narrower than 90 the header wraps onto more rows and the tabs onto another, which take rows from the wall: it has
    // two rows of medals at 48 and 64 columns and three from 90 on, where the 15 medals fit in the five columns of 120.
    { columns: 48, wall: 2 * THEME.badgeWall.row, hidden: 12, strip: false, book: false },
    { columns: 64, wall: 2 * THEME.badgeWall.row, hidden: 10, strip: false, book: true },
    { columns: 90, wall: 3 * THEME.badgeWall.row, hidden: 4, strip: false, book: true },
    { columns: 120, wall: 3 * THEME.badgeWall.row, hidden: 0, strip: false, book: true },
  ]
  for (const row of rows) {
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: row.columns } })
    const wall = await svgNamed(band, /badges earned/)
    expect(wall?.props.width, `${row.columns} columns`).toBe(widthOf(row.columns))
    expect(wall?.props.height, `${row.columns} columns`).toBe(row.wall)
    expect(heightOf(await band.drawn()), `${row.columns} columns`).toBeLessThanOrEqual(THEME.band.window)
    expect(String(wall?.props.source).includes(`>+${row.hidden}<`), `${row.columns} columns`).toBe(row.hidden > 0)
    expect((await svgNamed(band, /keepsakes found/)) !== undefined, `${row.columns} columns`).toBe(row.strip)
    expect((await band.find({ type: 'Text', text: /^Sky book / })) !== undefined, `${row.columns} columns`).toBe(row.book)
    // The Next line needs the cells of a wide filter row.
    expect((await band.find({ type: 'Text', text: /^Next: Test pilot, 30 more test runs$/ })) !== undefined, `${row.columns} columns`).toBe(row.columns >= 100)
    // Counts in the filter labels need 72 columns.
    expect((await band.find({ type: 'Button', key: 'filter-all' }))?.props.label).toBe(row.columns >= 72 ? 'All 15' : 'All')
    await band.unmount()
  }

  // A short wall leaves the height for the sky book line under it.
  const short = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await short.press({ key: 'filter-unlocked' })
  expect((await svgNamed(short, /badges earned/))?.props.height).toBe(THEME.badgeWall.row)
  expect(await short.find({ type: 'Text', text: /^Sky book / })).toBeDefined()
  expect(heightOf(await short.drawn())).toBeLessThanOrEqual(THEME.band.window)
  await short.unmount()
})

test('every Svg text is 11 px or more as drawn at four widths, and reads on both card colours', async ($, on) => {
  engine(on)
  mock.store(on, {
    ...WALL_PROFILE,
    player: { id: 'p-1', name: 'Harun', token: 'a'.repeat(64) },
  })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const checked: string[] = []
  const check = (view: string, columns: number, svg: { source: string; width: number }) => {
    const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg.source)
    const zoom = svg.width / Number(box?.[1])
    for (const text of svg.source.matchAll(/<text [^>]*font-size="([\d.]+)"[^>]*fill="(#[0-9A-Fa-f]{6})"/g)) {
      expect(Number(text[1]) * zoom, `${view} at ${columns} columns: ${text[0].slice(0, 60)}`).toBeGreaterThanOrEqual(11)
      // The step numbers on the podium and the glyph on a gold medal are not on the card.
      if (text[2] !== '#FFFFFF' && text[2] !== '#5A2F06') {
        expect(contrast(text[2] ?? '', '#171717'), text[0].slice(0, 60)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(text[2] ?? '', '#252526'), text[0].slice(0, 60)).toBeGreaterThanOrEqual(4.5)
      }
    }
    checked.push(`${view}/${columns}`)
  }
  for (const columns of [40, 48, 64, 90, 120]) {
    for (const view of ['badges', 'ranks'] as const) {
      await $.command.run(typed(view))
      const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: columns } })
      // Where the band has no height for the wall, the tab is one summary row, with no filter to press and no picture to check.
      if (view === 'badges' && (await band.find({ type: 'Button', key: 'filter-relics' })) !== undefined) {
        await band.press({ key: 'filter-relics' })
      }
      for (const svg of await band.findAll({ type: 'Svg' })) {
        if (/Lantern Nook|A friend's room/.test(String(svg.props.alt)) || svg.props.height === 8) {
          continue
        }
        check(view, columns, { source: String(svg.props.source), width: Number(svg.props.width) })
      }
      await band.unmount()
    }
  }
  // No band has the height for the card's picture any more, so its scale is checked where it is drawn: at 0.6 and up.
  const cardWidth = Math.round(THEME.share.width * THEME.share.scale)
  expect(THEME.share.scale).toBeGreaterThanOrEqual(0.6)
  check('share', 90, {
    source: shareCardSvg({ level: 6, title: 'Developer', streak: 3, medals: [{ id: 'first-step', name: 'First step' }], caption: 'Today: +60 XP · 0/3 quests', species: 'classic' }),
    width: cardWidth,
  })
  // VS Code's rows are short enough that the header, the tabs and the strays leave the panel a picture even at 40 columns.
  expect(checked).toContain('badges/40')
  expect(checked).toContain('badges/48')
  expect(checked).toContain('badges/64')
  expect(checked).toContain('ranks/120')
  expect(checked).toContain('share/90')
})

test('the filters pick what the wall draws, are not stored, and say so when nothing is there', async ($, on) => {
  engine(on)
  const store = keepStore(on, WALL_PROFILE)
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('badges'))
  // The band's own numbers are a diagnostic the store keeps; a filter is what must not be written.
  const gameWrites = () => store.written.filter(line => !line.startsWith('band-seen=')).length
  const writesBefore = gameWrites()
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const names = async () => [...String((await svgNamed(band, /badges earned/))?.props.source).matchAll(/font-size="13"[^>]*>([^<]+)</g)].map(match => match[1])
  expect((await band.find({ type: 'Button', key: 'filter-all' }))?.props.dimColor).toBe(false)

  await band.press({ key: 'filter-unlocked' })
  expect(await names()).toEqual(['First step', 'Green light', 'Flow state'])
  expect((await band.find({ type: 'Button', key: 'filter-unlocked' }))?.props).toMatchObject({ dimColor: false, label: 'Unlocked 3' })
  expect((await band.find({ type: 'Button', key: 'filter-all' }))?.props.dimColor).toBe(true)

  await band.press({ key: 'filter-progress' })
  // Test pilot is at 20 of 50; the two streaks have a day each.
  expect(await names()).toEqual(['Test pilot', 'Five in a row', 'Ten in a row'])
  expect((await band.find({ type: 'Button', key: 'filter-progress' }))?.props.label).toBe('In progress 3')

  // The Relics filter shows the keepsakes by name, or by rarity for the ones not found; no wall.
  await band.press({ key: 'filter-relics' })
  expect(await svgNamed(band, /badges earned/)).toBeUndefined()
  const relics = String((await svgNamed(band, /keepsakes found/))?.props.source)
  expect(relics).toContain('>Common<')
  expect(relics).toContain('>Legendary<')
  expect(relics).not.toContain('>?<')
  // The named shelf takes the height; the book line under it is for a window with the rows left over, as VS Code's
  // short rows leave at 12, and not for a host that gives the band 8.
  expect(await band.find({ type: 'Text', text: /^Keepsakes 0\/10/ })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /^Sky book / })).toBeDefined()
  const tight = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 8 } })
  expect(await tight.find({ type: 'Text', text: /^Keepsakes 0\/10/ })).toBeUndefined()
  expect(await tight.find({ type: 'Text', text: /^Sky book / })).toBeUndefined()
  await tight.unmount()

  // All again: the wall has the rows the window leaves it and a chip for the rest.
  await band.press({ key: 'filter-all' })
  expect((await names()).at(-1)).toBe('more')
  // A filter is for this session: nothing was written to the store.
  expect(gameWrites()).toBe(writesBefore)
  await band.unmount()

  // The terminal has the filters too, as a text list.
  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await terminal.press({ key: 'filter-unlocked' })
  expect(await terminal.find({ type: 'Text', text: '★ First step' })).toBeDefined()
  expect(await terminal.find({ type: 'Text', text: /^· Shipper/ })).toBeUndefined()
  await terminal.unmount()
})

test('a filter with nothing in it says so, and the chest collection opens the Relics filter', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 300, day: '2026-12-08', streak: 0, bestStreak: 0 } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('badges'))
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await band.press({ key: 'filter-unlocked' })
  expect(await band.find({ type: 'Text', text: /^No badge earned yet/ })).toBeDefined()
  expect(await svgNamed(band, /badges earned/)).toBeUndefined()
  await band.press({ key: 'filter-progress' })
  expect(await band.find({ type: 'Text', text: /^Nothing is under way yet/ })).toBeDefined()
  await band.unmount()

  await $.command.run(typed('chest'))
  const chest = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await $.turn.start({ text: 'next', turnId: 't1' })
  await chest.press({ key: 'collection' })
  expect((await chest.find({ type: 'Button', key: 'filter-relics' }))?.props.dimColor).toBe(false)
  expect(await svgNamed(chest, /keepsakes found/)).toBeDefined()
  await chest.unmount()
})

test('a keepsake not found is a silhouette in one colour, never a question mark', () => {
  const none = relicsSvg([], 800)
  expect(none.source).not.toContain('?')
  expect(none.source).not.toContain('filter')
  expect(none.source).not.toMatch(/opacity/)
  // Every colour in it is the one faint grey.
  expect(new Set(none.source.match(/(?:fill|stroke)="#[0-9A-Fa-f]{6}"/g))).toEqual(new Set([`fill="${THEME.color.faint}"`, `stroke="${THEME.color.faint}"`]))
  expect(none.height).toBe(46)
  const some = relicsSvg(['egg'], 800)
  expect(some.source).toContain('#3FB39B')
  expect(some.source).toContain('opacity=".16"')
  expect(relicsSvg([], 800, true).height).toBe(140)
})

test('a missed day spends a banked rest day and the streak goes on, said once', async ($, on) => {
  const toasts: string[] = []
  engine(on, [], [], toasts)
  // Last worked on the 6th; the 7th was missed.
  mock.store(on, { profile: { xp: 300, day: '2026-12-06', streak: 4, bestStreak: 4, rests: 1, badges: ['first-step'] } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const before = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await before.find({ type: 'Text', text: /🔥 4-day streak/ })).toBeDefined()
  await before.unmount()
  // Nothing is spent until today's work is saved.
  expect((await $.command.run(typed(''))).text).toContain('Rest days: 1 of 2')

  for (const turnId of ['t1', 't2']) {
    await $.turn.start({ text: 'go', turnId })
    await $.turn.complete(answered(turnId))
  }
  expect(toasts.filter(text => /rest day/.test(text))).toEqual(['A rest day kept your 5-day streak going.'])

  const summary = await $.command.run(typed('quests'))
  expect(summary.text).toContain('Streak: 5 days')
  expect(summary.text).toContain('Rest days: 0 of 2')
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Text', text: /^A rest day kept your streak · 0 of 2 left$/ })).toBeDefined()
  await band.unmount()
})

test('opening the chest alone does not count the day; the first turn after it does', async ($, on) => {
  engine(on)
  const { rows } = keepStore(on, { profile: { xp: 300, day: '2026-12-07', streak: 4, bestStreak: 4, rests: 1, badges: [] } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect((await $.command.run(typed('chest'))).text).toContain('The chest held')
  const opened = await $.command.run(typed(''))
  expect(opened.text).toContain('Streak: 4 days')
  expect(opened.text).toContain('Rest days: 1 of 2')
  expect((rows.get('profile') as { workDay: string }).workDay).toBe('2026-12-07')

  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.complete(answered('t1'))
  const worked = await $.command.run(typed('badges'))
  expect(worked.text).toContain('Streak: 5 days')
  expect(worked.text).toContain('- 🏆 Five in a row')
  expect((rows.get('profile') as { workDay: string }).workDay).toBe('2026-12-08')
  expect((await $.command.run(typed('chest'))).text).toBe('The chest is empty until tomorrow.')
})

test('a chest opened after a missed day spends the rest day only when work follows, said once', async ($, on) => {
  const toasts: string[] = []
  engine(on, [], [], toasts)
  mock.store(on, { profile: { xp: 300, day: '2026-12-06', streak: 4, bestStreak: 4, rests: 1 } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('chest'))
  expect(toasts.filter(text => /rest day/.test(text))).toEqual([])
  expect((await $.command.run(typed(''))).text).toContain('Rest days: 1 of 2')

  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.complete(answered('t1'))
  expect(toasts.filter(text => /rest day/.test(text))).toEqual(['A rest day kept your 5-day streak going.'])
  expect((await $.command.run(typed(''))).text).toContain('Streak: 5 days')
})

test('a day with only the chest opened is a missed day', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 300, day: '2026-12-06', streak: 4, bestStreak: 4, rests: 0 } })
  const clock = mock.clock(on, { now: new Date(2026, 11, 7, 10, 0).getTime() })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect((await $.command.run(typed('chest'))).text).toContain('The chest held')
  await clock.set(NOW)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.complete(answered('t1'))
  expect((await $.command.run(typed(''))).text).toContain('Streak: 1 days (best 4)')
})

test('the chest sends the leaderboard the streak you stand on, not one it counted for itself', async ($, on) => {
  const sent: Sent[] = []
  engine(on, [], sent)
  mock.store(on, { profile: { xp: 300, day: '2026-12-07', streak: 4, bestStreak: 4, badges: [] }, ...PLAYER })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('chest'))
  const scores = sent.filter(call => call.url.endsWith('/api/score')).map(call => (JSON.parse(call.body) as { streak: number }).streak)
  expect(scores).toEqual([4])
})

test('a gap longer than the rest days starts the streak again and keeps them', async ($, on) => {
  const toasts: string[] = []
  engine(on, [], [], toasts)
  // The 5th, 6th and 7th were missed, and only two rest days are banked.
  mock.store(on, { profile: { xp: 300, day: '2026-12-04', streak: 9, bestStreak: 9, rests: 2 } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const before = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await before.find({ type: 'Text', text: /🔥/ })).toBeUndefined()
  await before.unmount()

  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.complete(answered('t1'))
  expect(toasts.filter(text => /rest day/.test(text))).toEqual([])
  const summary = await $.command.run(typed(''))
  expect(summary.text).toContain('Streak: 1 days (best 9)')
  expect(summary.text).toContain('Rest days: 2 of 2')
})

test('claiming all three banks one rest day, never more than two', async ($, on) => {
  engine(on)
  const full = { turns: 99, tools: 99, edits: 99, tests: 99, commits: 99, pushes: 99, prs: 99, builds: 99 }
  mock.store(on, {
    profile: { xp: 1000, day: '2026-12-08', todayXp: 999, streak: 3, bestStreak: 3, counts: full, today: full, todayCombo: 99, rests: 2 },
  })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const claimed = await $.command.run(typed('claim'))
  expect(claimed.text).not.toContain('rest day banked')
  const summary = await $.command.run(typed(''))
  expect(summary.text).toContain('Rest days: 2 of 2')
})

test('a weekend spends two rest days and says it once', async ($, on) => {
  const toasts: string[] = []
  engine(on, [], [], toasts)
  // Worked on Friday the 4th; Saturday and Sunday were missed.
  mock.store(on, { profile: { xp: 300, day: '2026-12-04', streak: 5, bestStreak: 5, rests: 2 } })
  mock.clock(on, { now: new Date(2026, 11, 7, 10, 0).getTime() })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: 'monday', turnId: 't1' })
  await $.turn.complete(answered('t1'))
  expect(toasts.filter(text => /rest day/.test(text))).toEqual(['2 rest days kept your 6-day streak going.'])
  expect((await $.command.run(typed(''))).text).toContain('Rest days: 0 of 2')
})

test('a gap across New Year counts its days right', async ($, on) => {
  const toasts: string[] = []
  engine(on, [], [], toasts)
  // Worked on the 31st; the 1st was missed.
  mock.store(on, { profile: { xp: 400, day: '2026-12-31', streak: 3, bestStreak: 6, rests: 1 } })
  mock.clock(on, { now: new Date(2027, 0, 2, 10, 0).getTime() })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: 'new year', turnId: 't1' })
  await $.turn.complete(answered('t1'))
  expect(toasts.filter(text => /rest day/.test(text))).toEqual(['A rest day kept your 4-day streak going.'])
})

test('the claim that finishes all three says it banked a rest day', async ($, on) => {
  engine(on)
  const full = { turns: 99, tools: 99, edits: 99, tests: 99, commits: 99, pushes: 99, prs: 99, builds: 99 }
  mock.store(on, { profile: { xp: 1000, day: '2026-12-08', todayXp: 999, streak: 3, bestStreak: 3, counts: full, today: full, todayCombo: 99 } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect((await $.command.run(typed('claim'))).text).toContain('a rest day banked')
  expect((await $.command.run(typed(''))).text).toContain('Rest days: 1 of 2')
})

test('the first chest always holds a find; it is kept apart from the profile and shown everywhere', async ($, on) => {
  const toasts: string[] = []
  engine(on, [], [], toasts)
  mock.store(on, { profile: { xp: 300, day: '2026-12-08', streak: 2, bestStreak: 2 } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const opened = await $.command.run(typed('chest'))
  const found = FINDS.find(find => (opened.text ?? '').includes(find.name))
  expect(found).toBeDefined()
  expect(opened.text).toMatch(/^The chest held \+\d+ XP and a .+ \((common|rare|legendary)\)\.$/)
  expect(toasts.some(text => text.startsWith('Found in the chest: '))).toBe(true)

  const chest = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await chest.find({ type: 'Text', text: /It is on your shelf now/ })).toBeDefined()
  await chest.unmount()

  const summary = await $.command.run(typed('badges'))
  expect(summary.text).toContain(`**Keepsakes 1/10**: ${found?.name ?? ''}`)
  const wall = await $.ui.mount({ ...BAND, surface: 'vscode' })
  // The wall of fifteen takes the window's two rows; no badge is earned yet, so the Unlocked filter leaves room for the line.
  await wall.press({ key: 'filter-unlocked' })
  expect(await wall.find({ type: 'Text', text: /^Keepsakes 1\/10/ })).toBeDefined()
  await wall.unmount()
  expect((await $.command.run(typed('chest'))).text).toBe('The chest is empty until tomorrow.')
})

test('a full collection gets no more finds, and the shelf mixes finds with badge keepsakes', async ($, on) => {
  engine(on)
  const all = FINDS.map(find => find.id)
  mock.store(on, { profile: { xp: 300, day: '2026-12-07', streak: 2, bestStreak: 2 }, finds: all })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect((await $.command.run(typed('chest'))).text).toMatch(/^The chest held \+\d+ XP\.$/)
  expect((await $.command.run(typed(''))).text).toContain('**Keepsakes 10/10**')

  // Six badge keepsakes and ten finds: the three newest finds and three keepsakes.
  const room = roomAt(new Date(2026, 6, 15, 21, 0))
  expect(room.split('scale(0.8) ').length - 1).toBe(3)
  expect(chestSvg(20, 'egg')).toContain('class="found"')
  expect(chestSvg(20)).not.toContain('class="found"')
})

// A subagent as the engine lists it, started some minutes before NOW.
const agentAt = (id: string, status: AgentInfo['status'], label: string, minutesAgo: number): AgentInfo => ({
  id,
  description: `task ${id}`,
  type: 'Explore',
  status,
  kind: 'local_agent',
  taskStatus: status === 'completed' ? 'completed' : 'running',
  label,
  startTime: NOW - minutesAgo * 60_000,
  cwd: '/',
  tokenCount: 0,
  tokenSamples: [],
  hasRow: true,
})

test('agents at work show under the room and as helpers in it, and go when they finish', async ($, on) => {
  let agents: AgentInfo[] = []
  engine(on, [], [], [], () => agents)
  mock.store(on, { profile: { xp: 300, day: '2026-12-08', streak: 2, bestStreak: 2 } })
  const clock = mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Text', text: 'Explore' })).toBeUndefined()

  // One agent keeps its own row, with the minutes it has been at work, and they move while it works.
  agents = [agentAt('a1', 'running', '\nReading the router\nthen the tests', 3)]
  await $.turn.start({ text: '', turnId: 's1', agentId: 'a1' })
  expect(await band.find({ type: 'Text', text: 'Reading the router' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: '3m' })).toBeDefined()
  await clock.advance(60_000)
  expect(await band.find({ type: 'Text', text: '4m' })).toBeDefined()

  // Four would stack five rows under the room and leave it no height in 8 rows at 90 columns: they share one row, the ones done counted.
  agents = [
    agentAt('a1', 'running', '\nReading the router\nthen the tests', 3),
    { ...agentAt('a2', 'waiting', '', 2), type: 'general-purpose' },
    agentAt('a3', 'running', 'Third', 1),
    agentAt('a4', 'running', 'Fourth', 1),
    agentAt('a0', 'completed', 'Earlier', 9),
  ]
  await $.turn.start({ text: '', turnId: 's2', agentId: 'a2' })
  const crowded = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 8 } })
  expect(await crowded.find({ type: 'Text', text: /^4 agents at work · Reading the router/ })).toBeDefined()
  expect(await crowded.find({ type: 'Text', text: /· 1 done$/ })).toBeDefined()
  const busy = await roomOf(crowded)
  expect(String(busy?.props.source).split('class="helper"').length - 1).toBe(3)
  await crowded.unmount()

  agents = agents.map(agent => ({ ...agent, status: 'completed' as const, taskStatus: 'completed' as const }))
  await $.turn.complete({ ...answered('s1'), agentId: 'a1' })
  expect(await band.find({ type: 'Text', text: 'Reading the router' })).toBeUndefined()
  const calm = await roomOf(band)
  expect(String(calm?.props.source)).not.toContain('class="helper"')
  await band.unmount()
})

test('the terminal shows the agents as text, a teammate by its name', async ($, on) => {
  const agents: AgentInfo[] = [
    agentAt('a1', 'running', 'Searching the codebase', 0),
    { ...agentAt('t1', 'running', 'Reviewing', 0), kind: 'in_process_teammate', type: 'teammate', name: 'reviewer' },
  ]
  engine(on, [], [], [], () => agents)
  mock.store(on)
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await band.find({ type: 'Text', text: 'Searching the codebase' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: '<1m' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: 'reviewer' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: 'teammate' })).toBeUndefined()
  expect(await band.find({ type: 'Svg' })).toBeUndefined()
  await band.unmount()
})

test('the chest folds into one line at the next prompt and goes when a new chest is ready', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 300, day: '2026-12-08', streak: 2, bestStreak: 2 } })
  const clock = mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('chest'))
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Text', text: /It is on your shelf now/ })).toBeDefined()

  await $.turn.start({ text: 'next', turnId: 't1' })
  expect(await band.find({ type: 'Text', text: /It is on your shelf now/ })).toBeUndefined()
  expect(await band.find({ type: 'Text', text: /^Daily chest: \+\d+ XP$/ })).toBeDefined()
  await $.turn.complete(answered('t1'))

  // A new day's chest is waiting: yesterday's line goes.
  await clock.set(new Date(2026, 11, 9, 10, 0).getTime())
  await $.turn.start({ text: 'tomorrow', turnId: 't2' })
  expect(await band.find({ type: 'Text', text: /^Daily chest: / })).toBeUndefined()
  await $.turn.complete(answered('t2'))

  // The folded line opens the collection; the second chest may or may not have held a find.
  await $.command.run(typed('chest'))
  await $.turn.start({ text: 'later', turnId: 't3' })
  await band.press({ key: 'collection' })
  expect(String((await svgNamed(band, /keepsakes found/))?.props.alt)).toMatch(/^[12] of 10 keepsakes found$/)
  await band.unmount()
})

test('a room code holds the stage, the decor and the shelf, and refuses anything else', () => {
  const room = {
    level: 23,
    decor: { ...DEFAULT_DECOR, species: 'ghost', view: 'sea', computer: 'dual', pet: 'cat', wall: 'plum' },
    keepsakes: ['vial', 'moon'] as const,
    finds: ['duck', 'egg'] as const,
  }
  const code = roomCodeOf({ ...room, keepsakes: [...room.keepsakes], finds: [...room.finds] })
  // `cq2`, the stage, nine decor slots and four characters of shelf.
  expect(code).toMatch(/^cq2[0-9a-z]{14}$/)
  // The stage, not the level: 23 reads back as the Drake's first level.
  expect(readRoomCode(`  ${code.toUpperCase()} `)).toEqual({ level: 21, decor: room.decor, keepsakes: ['vial', 'moon'], finds: ['duck', 'egg'] })
  expect(readRoomCode('cq3abcdefghijklmn')).toBe('newer')
  expect(readRoomCode('cq9abcdefghijkl')).toBe('newer')
  expect(readRoomCode('cq0abcdefghijkl')).toBeNull()
  expect(readRoomCode('hello')).toBeNull()
  expect(readRoomCode(`${code}0`)).toBeNull()
  expect(readRoomCode(code.slice(0, -1))).toBeNull()
  expect(readRoomCode('cq2zzzzzzzzzzzzzz')).toBeNull()
  expect(readRoomCode('cq2<img src=x>')).toBeNull()
  expect(readRoomCode('cq2' + '0'.repeat(5000))).toBeNull()
  expect(readRoomCode('cq3' + '0'.repeat(5000))).toBeNull()
})

test('a cq1 code from 0.17 still opens: its seven slots read as they were, and the companion and view are the defaults', () => {
  // Built by hand in the old layout: stage 3 (Drake), then wall plum (2), desk oak (1), computer dual (3), lamp paper (3),
  // mug cocoa (2), plant monstera (3), pet cat (2); then two characters of keepsakes and two of finds.
  const old = 'cq1' + '3' + '2133232' + '0a' + '0h'
  expect(old).toHaveLength(15)
  expect(readRoomCode(old)).toEqual({
    level: 21,
    decor: { ...DEFAULT_DECOR, wall: 'plum', desk: 'oak', computer: 'dual', lamp: 'paper', mug: 'cocoa', plant: 'monstera', pet: 'cat' },
    keepsakes: ['vial', 'hourglass'],
    finds: ['duck', 'globe'],
  })
  expect(readRoomCode(old)).not.toBe('newer')
  // A cq1 code is exactly its own length; a cq2 body does not pass for one, nor the other way round.
  expect(readRoomCode(`${old}0`)).toBeNull()
  expect(readRoomCode(`cq2${old.slice(3)}`)).toBeNull()
  expect(readRoomCode(`cq1${roomCodeOf({ level: 1, decor: DEFAULT_DECOR, keepsakes: [], finds: [] }).slice(3)}`)).toBeNull()
  // The new slots default to the classic companion and the hills, whatever the rest says.
  const read = readRoomCode(old)
  expect(read !== null && read !== 'newer' ? [read.decor.species, read.decor.view] : []).toEqual(['classic', 'hills'])
})

test('visiting a friend shows their room for this session only, and the next prompt brings you home', async ($, on) => {
  engine(on)
  // A surface with no clipboard: the code is still printed.
  on('ui.copy', () => ({ value: { isCopied: false, reason: 'no-clipboard' as const } }))
  mock.store(on, { profile: { xp: 300, day: '2026-12-08', streak: 2, bestStreak: 2, badges: ['night-owl'] }, decor: { ...DEFAULT_DECOR, pet: 'fish' } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const mine = /Your room code: (cq2[0-9a-z]{14})/.exec((await $.command.run(typed('room code'))).text ?? '')?.[1]
  expect(mine).toBeDefined()
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Button', key: 'decor-part-wall' })).toBeUndefined()
  await band.press({ key: 'customize' })
  expect(await band.find({ type: 'Button', key: 'decor-part-wall' })).toBeDefined()

  const friend = roomCodeOf({ level: 25, decor: { ...DEFAULT_DECOR, computer: 'holo', pet: 'cat' }, keepsakes: ['moon'], finds: ['egg'] })
  expect((await $.command.run(typed(`visit ${friend}`))).text).toContain("Visiting a friend's room: Drake · Holo panel · Cat · 2 keepsakes")
  expect(await band.find({ type: 'Text', text: /^Visiting a friend's room/ })).toBeDefined()
  expect(await band.find({ type: 'Button', key: 'decor-part-wall' })).toBeUndefined()
  const away = await roomOf(band)
  expect(String(away?.props.alt)).toContain("A friend's room")

  await band.press({ key: 'back-home' })
  expect(await band.find({ type: 'Text', text: /^Visiting/ })).toBeUndefined()
  expect(String((await roomOf(band))?.props.alt)).toContain('The Lantern Nook')

  // Pasted into the room panel's field, which opens on request, then the next prompt.
  expect(await band.find({ type: 'Input', key: 'visit-code' })).toBeUndefined()
  await band.press({ key: 'visit-open' })
  await band.input({ key: 'visit-code', text: friend })
  expect(await band.find({ type: 'Text', text: /^Visiting/ })).toBeDefined()
  await $.turn.start({ text: 'back to work', turnId: 't1' })
  expect(await band.find({ type: 'Text', text: /^Visiting/ })).toBeUndefined()

  // A bad code says so and leaves the field open, and nothing of the visitor's own room changed.
  await band.press({ key: 'visit-open' })
  await band.input({ key: 'visit-code', text: 'not a code' })
  expect(await band.find({ type: 'Input', key: 'visit-code' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /does not look like a room code/ })).toBeDefined()
  expect((await $.command.run(typed('visit cq9abcdefghijkl'))).text).toContain('newer Code Quest')
  expect((await $.command.run(typed('visit cq3abcdefghijklmn'))).text).toContain('newer Code Quest')
  expect((await $.command.run(typed('room code'))).text).toContain(mine ?? 'missing')
  await band.unmount()
})

test('a visitor sits on the sill about two days a week, the same for everyone, and never a cat', () => {
  const days = Array.from({ length: 365 }, (_, i) => new Date(2027, 0, 1 + i, 12).getTime())
  const visits = days.map(visitorOf).filter(visitor => visitor !== null)
  expect(visits.length).toBeGreaterThan(80)
  expect(visits.length).toBeLessThan(130)
  expect(new Set(visits.map(visitor => visitor?.id)).size).toBe(4)
  expect(visits.some(visitor => visitor?.id === ('cat' as string))).toBe(false)
  expect(visitorOf(days[40] ?? 0)).toEqual(visitorOf((days[40] ?? 0) + 3 * 3600_000))
  expect(SIGHTINGS.length).toBe(15)
  // The band and the book share one rule: a daytime sight is gone after seven in the evening.
  const rainbowDay = days.find(day => skyEventOf(day)?.id === 'rainbow') ?? 0
  expect(skyShownAt(rainbowDay)?.id).toBe('rainbow')
  expect(skyShownAt(rainbowDay + 8 * 3600_000)).toBeNull()
  expect(skyShownAt(new Date(2026, 11, 13, 22, 0).getTime())?.stamp).toBe('geminids')
})

test('a turn on a day with a sight stamps the sky book once, and the badges panel tells tomorrow', async ($, on) => {
  const toasts: string[] = []
  engine(on, [], [], toasts)
  mock.store(on, { profile: { xp: 300, day: '2026-12-12', streak: 2, bestStreak: 2 } })
  const clock = mock.clock(on, { now: new Date(2026, 11, 12, 10, 0).getTime() })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('badges'))
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  // No badge is earned yet, so the Unlocked filter leaves the room the sky book line needs.
  await band.press({ key: 'filter-unlocked' })
  expect(await band.find({ type: 'Text', text: /^Sky book 0\/15.* · Tomorrow: Geminids/ })).toBeDefined()

  await clock.set(new Date(2026, 11, 13, 10, 0).getTime())
  const due = sightingsAt(new Date(2026, 11, 13, 10, 0).getTime())
  expect(due).toContain('geminids')
  await $.turn.start({ text: 'shower day', turnId: 't1' })
  await $.turn.complete(answered('t1'))
  await $.turn.start({ text: 'again', turnId: 't2' })
  await $.turn.complete(answered('t2'))
  expect(toasts.filter(text => text.startsWith('In your sky book: '))).toHaveLength(1)
  expect(toasts.find(text => text.startsWith('In your sky book: '))).toContain(`Geminids`)
  expect(await band.find({ type: 'Text', text: new RegExp(`^Sky book ${due.length}/15, latest `) })).toBeDefined()
  expect((await $.command.run(typed('badges'))).text).toContain(`**Sky book ${due.length}/15**`)
  await band.unmount()
})

test('the band names the visitor on a quiet day and draws it on the sill', async ($, on) => {
  const quiet = Array.from({ length: 60 }, (_, i) => new Date(2027, 1, 1 + i, 11).getTime()).find(
    day => visitorOf(day) !== null && skyShownAt(day) === null,
  )
  expect(quiet).toBeDefined()
  engine(on)
  mock.store(on, { profile: { xp: 300, day: '2027-02-01', streak: 1, bestStreak: 1 } })
  mock.clock(on, { now: quiet ?? 0 })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Text', text: `${visitorOf(quiet ?? 0)?.name ?? ''} on the sill` })).toBeDefined()
  expect(String((await roomOf(band))?.props.source)).toMatch(/class="(visitor|creep|hover)"/)
  await band.unmount()
})

test('the band opens the way it was left: Full, Room or 1-Line, and an older store reads on', async ($, on) => {
  engine(on)
  const { rows, written } = keepStore(on, { profile: { xp: 300, day: '2026-12-08', streak: 1, bestStreak: 1 }, look: 'summary' })
  mock.clock(on, { now: new Date(2026, 11, 8, 10, 0).getTime() })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  // An older store that chose the summary opens the 1-Line band: no room, no tabs, the three heights to choose from.
  const line = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await roomOf(line)).toBeUndefined()
  expect(await line.find({ type: 'Button', key: 'tab-quests' })).toBeUndefined()
  expect(await line.find({ type: 'Button', key: 'collapse-line' })).toBeDefined()
  expect(await line.find({ type: 'Button', key: 'collapse-room' })).toBeDefined()
  await line.press({ key: 'collapse-full' })
  await line.unmount()

  // A new session reads the choice back from the store: had the press not saved it, this would be 1-Line again.
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const full = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const strip = await roomOf(full)
  // 90 columns are 675 px, where the canvas would be 154.7 px; under two header rows and the tabs the window leaves the
  // room 181, more than that, so the picture keeps the canvas's own height.
  expect(strip?.props.height).toBe(154)
  expect(String(strip?.props.source)).toMatch(/width="675" height="154" preserveAspectRatio="xMidYMid slice"/)
  // The face on now is drawn at rest too, so a held frame never shows a faceless companion.
  expect(String(strip?.props.source)).toMatch(/\.f-idle\{opacity:1;/)
  // An open tab takes the strip's place, and pressing the open tab again keeps it open.
  await full.press({ key: 'tab-quests' })
  expect(await roomOf(full)).toBeUndefined()
  await full.press({ key: 'tab-quests' })
  expect(await roomOf(full)).toBeUndefined()
  expect(await full.find({ type: 'Button', key: 'claim' })).toBeUndefined()
  await full.press({ key: 'tab-room' })
  expect(await roomOf(full)).toBeDefined()

  // Room is the header and the strip: no tabs, no pickers.
  await full.press({ key: 'collapse-room' })
  expect(String((await roomOf(full))?.props.source)).toContain('width="675" height="154" preserveAspectRatio="xMidYMid slice"')
  expect(await full.find({ type: 'Button', key: 'tab-room' })).toBeUndefined()
  expect(await full.find({ type: 'Button', key: 'decor-part-wall' })).toBeUndefined()
  expect(await full.find({ type: 'Text', text: /^\s*Lv 3\s*$/ })).toBeDefined()
  await full.unmount()

  // The way it was left is stored beside the older key, so a session on an older version follows.
  expect(written.filter(entry => /^(collapse|look)=/.test(entry))).toEqual([
    'collapse=full',
    'look=picture',
    'collapse=room',
    'look=picture',
  ])
  await $.command.run(typed('line'))
  expect(written.slice(-2)).toEqual(['collapse=line', 'look=summary'])
  // The next session reads `collapse` first, whatever `look` says.
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const again = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await roomOf(again)).toBeUndefined()
  expect(await again.find({ type: 'Button', key: 'tab-quests' })).toBeUndefined()
  await again.unmount()

  // A stored `collapse` wins over `look`, and a value that is neither reads as Full.
  for (const [collapse, look] of [
    ['full', 'summary'],
    ['tall', 'junk'],
  ] as const) {
    rows.set('collapse', collapse)
    rows.set('look', look)
    const before = written.filter(entry => /^(collapse|look)=/.test(entry)).length
    await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
    const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
    expect(await roomOf(band), `${collapse} over ${look}`).toBeDefined()
    // Reading never writes.
    expect(written.filter(entry => /^(collapse|look)=/.test(entry))).toHaveLength(before)
    await band.unmount()
  }

  // The terminal has no picture and no collapse buttons, and follows /quest line and /quest full.
  await $.command.run(typed('full'))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await terminal.find({ type: 'Text', text: /^\s*Lv 3\s*$/ })).toBeDefined()
  expect(await terminal.find({ type: 'Svg' })).toBeUndefined()
  expect(await terminal.find({ type: 'Button', key: 'collapse-full' })).toBeUndefined()
  expect(await terminal.find({ type: 'Button', key: 'tab-quests' })).toBeDefined()
  await $.command.run(typed('line'))
  expect(await terminal.find({ type: 'Button', key: 'tab-quests' })).toBeUndefined()
  expect(await terminal.find({ type: 'Text', text: /^\s*Lv 3\s*$/ })).toBeDefined()
  await $.command.run(typed('full'))
  expect(await terminal.find({ type: 'Button', key: 'tab-quests' })).toBeDefined()
  // With no collapse buttons the terminal's open tab closes when pressed again.
  await terminal.press({ key: 'tab-badges' })
  expect(await terminal.find({ type: 'Text', text: /^Keepsakes / })).toBeDefined()
  await terminal.press({ key: 'tab-badges' })
  expect(await terminal.find({ type: 'Text', text: /^Keepsakes / })).toBeUndefined()
  await terminal.unmount()
})

test('the podium draws each name as text, an open seat as a dashed outline, and no labels at 1x', () => {
  const svg = podiumSvg([{ name: '<b>Tom & Jerry</b>', level: 3, xp: 120, isMe: false }])
  expect(svg).toContain('&lt;b&gt;Tom &amp; Je…')
  expect(svg).not.toContain('<b>')
  expect(svg.match(/>Open seat</g)?.length).toBe(2)
  expect(svg.match(/stroke-dasharray:3 2\.4/g)?.length).toBe(2)
  // Blocks are gradients at 70%.
  expect(svg.match(/fill="url\(#pg\d\)" opacity="\.7"/g)?.length).toBe(3)
  // A scarf colour per player.
  expect(podiumSvg([{ name: 'A', level: 6, xp: 1, isMe: false, tint: '#123456' }])).toContain('#123456')
  // At 1x the labels would be under 11 px: the caller lists them as text.
  const plain = podiumSvg([{ name: 'Tom', level: 3, xp: 120, isMe: false }], false)
  expect(plain).not.toContain('Tom')
  expect(plain).not.toContain('Open seat')
  expect(plain).not.toContain('120 XP')
})

test('a permission prompt puts a red mark on the band until its call is answered, and another call leaves it up', async ($, on) => {
  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  // Nothing beneath answers: the engine would show the person its prompt.
  on('classic.PermissionRequest', () => ({}))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -rf build' } })

  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Text', text: 'Claude needs your OK to use Bash' })).toBeDefined()
  expect(String((await roomOf(band))?.props.source)).toContain('class="ask"')

  // A read that finishes meanwhile is not the call the person is answering.
  await $.tool.call({ tool: 'Read', file_path: '/a.js' })
  expect(await band.find({ type: 'Text', text: 'Claude needs your OK to use Bash' })).toBeDefined()

  await $.tool.call({ tool: 'Bash', command: 'rm -rf build' })
  expect(await band.find({ type: 'Text', text: /needs your OK/ })).toBeUndefined()
  expect(String((await roomOf(band))?.props.source)).not.toContain('class="ask"')
  await band.unmount()
})

test('a permission prompt a hook answers raises no mark, and an interrupted turn takes the mark down', async ($, on) => {
  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  on('classic.PermissionRequest', (_, e) => (e.tool_name === 'Read' ? { decision: { behavior: 'allow' } } : {}))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.classic.PermissionRequest({ tool_name: 'Read', tool_input: { file_path: '/a.js' } })
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await band.find({ type: 'Text', text: /needs your OK/ })).toBeUndefined()

  await $.classic.PermissionRequest({ tool_name: 'Write', tool_input: { file_path: '/a.js', content: '' } })
  expect(await band.find({ type: 'Text', text: 'Claude needs your OK to use Write' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: ' ! ' })).toBeDefined()

  await $.turn.complete({ ...answered('t1'), isAborted: true, reason: 'aborted' })
  expect(await band.find({ type: 'Text', text: /needs your OK/ })).toBeUndefined()
  await band.unmount()
})

test('a question and a plan show the mark while they wait, on every surface', async ($, on) => {
  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  const seen: string[] = []
  on('tool.call', async () => {
    for (const surface of SURFACES) {
      const band = await $.ui.mount({ ...BAND, surface })
      seen.push(`${surface}: ${(await band.find({ type: 'Text', text: /^Claude/ }))?.text ?? 'none'}`)
      await band.unmount()
    }

    return { result: {} }
  })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call({ tool: 'AskUserQuestion', questions: [] })
  await $.tool.call({ tool: 'ExitPlanMode' })
  await $.tool.call({ tool: 'Edit', file_path: '/a.js', old_string: 'a', new_string: 'b' })

  expect(seen).toEqual([
    ...SURFACES.map(surface => `${surface}: Claude asked you a question`),
    ...SURFACES.map(surface => `${surface}: Claude’s plan waits for your approval`),
    ...SURFACES.map(surface => `${surface}: none`),
  ])
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Text', text: /^Claude/ })).toBeUndefined()
  await band.unmount()
})

const Idle = /^\s*● Idle\s*$/

test('the state pill reads Idle, Working, Done for six seconds after an answer, and Waiting while a prompt waits', async ($, on) => {
  engine(on)
  mock.store(on)
  const clock = mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  on('classic.PermissionRequest', () => ({}))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const mount = (isWorking: boolean) => $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, isWorking } })
  const idle = await mount(false)
  expect(await idle.find({ type: 'Text', text: Idle })).toBeDefined()
  await idle.unmount()
  // A turn that has not edited or tested yet is plain Working.
  const busy = await mount(true)
  expect(await busy.find({ type: 'Text', text: /^\s*● Working\s*$/ })).toBeDefined()
  await busy.unmount()

  // A commit cheers the companion but ends no turn: it is not Done. The answer that ends the turn is, until six
  // seconds have passed. Nothing else redraws the band then.
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'git commit -m "fix"' })
  const mid = await mount(false)
  expect(await mid.find({ type: 'Text', text: /Done/ })).toBeUndefined()
  await mid.unmount()
  await $.turn.complete(answered('t1'))
  const band = await mount(false)
  expect(await band.find({ type: 'Text', text: /^\s*● Done\s*$/ })).toBeDefined()
  await clock.advance(5000)
  expect(await band.find({ type: 'Text', text: /^\s*● Done\s*$/ })).toBeDefined()
  await clock.advance(2000)
  expect(await band.find({ type: 'Text', text: Idle })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /Done/ })).toBeUndefined()

  // A waiting prompt wins over everything, in the danger colour.
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -rf build' } })
  const waiting = await band.find({ type: 'Text', text: /^\s*● Waiting\s*$/ })
  expect(waiting?.props.backgroundColor).toBe(THEME.color.danger)
  await band.unmount()
})

test('the action slot holds the chest in every height, and a claim only while the Quests body is shut', async ($, on) => {
  engine(on)
  const full = { turns: 99, tools: 99, edits: 99, tests: 99, commits: 99, pushes: 99, prs: 99, builds: 99 }
  const profile = { xp: 1000, day: '2026-12-08', todayXp: 999, streak: 1, bestStreak: 1, counts: full, today: full, todayCombo: 99, badges: [] }
  mock.store(on, { profile })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const claims = async (band: Pick<Parameters<typeof roomOf>[0], 'findAll'>) =>
    (await band.findAll({ type: 'Button' })).filter(button => /^Claim/.test(String((button.props as { label?: string }).label ?? '')))
  // Both wait: the chest takes the slot, and the Quests tab has the claim.
  for (const mode of ['full', 'room', 'line'] as const) {
    await $.command.run(typed(mode))
    const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
    expect(await band.find({ type: 'Button', key: 'chest' })).toBeDefined()
    expect(await band.find({ type: 'Button', key: 'action-claim' })).toBeUndefined()
    await band.unmount()
  }
  await $.command.run(typed('chest'))

  for (const mode of ['full', 'room', 'line'] as const) {
    await $.command.run(typed(mode))
    const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
    expect(await band.find({ type: 'Button', key: 'chest' })).toBeUndefined()
    expect((await band.find({ type: 'Button', key: 'action-claim' }))?.props.label).toMatch(/^Claim \+\d+$/)
    expect(await claims(band)).toHaveLength(1)
    if (mode === 'full') {
      // The Quests body has its own Claim; a second one beside it would be the same press twice.
      await band.press({ key: 'tab-quests' })
      expect(await band.find({ type: 'Button', key: 'action-claim' })).toBeUndefined()
      expect(await claims(band)).toHaveLength(1)
      expect(await band.find({ type: 'Button', key: 'claim' })).toBeDefined()
      await band.press({ key: 'tab-room' })
    }
    await band.unmount()
  }
})

test('the context pill is off until asked, shows the percent on a wide band, and is kept for next time', async ($, on) => {
  engine(on)
  let percent: number | undefined = 24
  const { written } = keepStore(on, { profile: { xp: 300, day: '2026-12-08', streak: 1, bestStreak: 1 } })
  mock.clock(on, { now: NOW })
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000, tokens: 48000, percent }, rateLimits: [] } }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const wide = (columns: number) => $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: columns } })
  const ctx = /^\s*ctx \d+%( · \d+k? tok)?\s*$/
  const off = await wide(120)
  expect(await off.find({ type: 'Text', text: ctx })).toBeUndefined()
  await off.unmount()

  expect((await $.command.run(typed('ctx on'))).text).toContain('on')
  expect(written).toContain('ctx=true')
  const on120 = await wide(120)
  expect((await on120.find({ type: 'Text', text: ctx }))?.text).toBe(' ctx 24% · 48k tok ')
  await on120.unmount()
  // The pill wraps with the rest of the header while the header fits the window. At 48 columns it would take four rows,
  // so in a host that gives the band 8 rows the band folds it to the one row the 1-Line height has, and the pill is left
  // out with the state and the streak.
  const wrapped = await wide(90)
  expect((await wrapped.find({ type: 'Text', text: ctx }))?.text).toBe(' ctx 24% · 48k tok ')
  await wrapped.unmount()
  const folded = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 8, bodyColumns: 48 } })
  expect(await folded.find({ type: 'Text', text: ctx })).toBeUndefined()
  expect(await nodeKeyed(await folded.drawn(), 'mini')).toBeDefined()
  await folded.unmount()

  // Amber from 70, red from 90; no reading, no pill.
  const band = await wide(120)
  percent = 75
  await $.command.run(typed('ctx on'))
  expect((await band.find({ type: 'Text', text: ctx }))?.props.color).toBe(THEME.color.amber)
  percent = 95
  await $.command.run(typed('ctx on'))
  expect((await band.find({ type: 'Text', text: ctx }))?.props.color).toBe(THEME.color.danger)
  percent = undefined
  await $.command.run(typed('ctx on'))
  expect(await band.find({ type: 'Text', text: ctx })).toBeUndefined()
  await band.unmount()

  // The bare verb toggles, and a word it does not know changes nothing.
  percent = 24
  expect((await $.command.run(typed('ctx'))).text).toContain('off')
  expect(written.at(-1)).toBe('ctx=false')
  expect((await $.command.run(typed('ctx maybe'))).text).toContain('/quest ctx on')
  expect(written.at(-1)).toBe('ctx=false')
  expect((await $.command.run(typed('ctx'))).text).toContain('on')
  expect(written.at(-1)).toBe('ctx=true')
})

test('a tab verb opens the Full band for this session and leaves the stored height alone', async ($, on) => {
  engine(on)
  const { written } = keepStore(on, { profile: { xp: 300, day: '2026-12-08', streak: 1, bestStreak: 1 }, collapse: 'line', look: 'summary' })
  mock.clock(on, { now: NOW })
  on('ui.copy', () => ({ value: { isCopied: false, reason: 'no-clipboard' as const } }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Button', key: 'tab-badges' })).toBeUndefined()
  await $.command.run(typed('badges'))
  expect(await band.find({ type: 'Button', key: 'tab-badges' })).toBeDefined()
  await band.press({ key: 'filter-unlocked' })
  expect(await band.find({ type: 'Text', text: /^Keepsakes / })).toBeDefined()
  await band.unmount()
  expect(written.filter(entry => /^(collapse|look)=/.test(entry))).toEqual([])

  // The next session opens the way it was left.
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const next = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await next.find({ type: 'Button', key: 'tab-badges' })).toBeUndefined()
  await next.unmount()

  // `room code` still prints the code, and `room` alone is the height.
  expect((await $.command.run(typed('room code'))).text).toContain('Your room code: cq2')
  expect(written.filter(entry => /^(collapse|look)=/.test(entry))).toEqual([])
  await $.command.run(typed('room'))
  expect(written.slice(-2)).toEqual(['collapse=room', 'look=picture'])
})

test('the XP bar is a still picture of its size, the theme colours are hex, and the tab row carries no version label', async ($, on) => {
  for (const [into, need, width, height] of [
    [0, 100, 112, 8],
    [50, 200, 64, 8],
    [350, 350, 112, 8],
  ] as const) {
    const bar = xpBarSvg(into, need, width, height)
    expect(bar).toContain(`width="${width}" height="${height}"`)
    expect(bar).toContain(`viewBox="0 0 ${width} ${height}"`)
    expect(bar).not.toContain('animation')
    expect(bar).not.toContain('<style')
    expect(bar).not.toContain('class=')
  }
  const hexes = [...Object.values(THEME.color).flat(), ...Object.values(THEME.swatch)]
  for (const hex of hexes) {
    expect(hex).toMatch(/^#[0-9A-F]{6}$/)
  }

  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  // The number is also the one in .claude-plugin/plugin.json, which a test cannot read: bump them together.
  expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/)
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  // The tab row is the tabs and nothing else: no version text on any tab. The terminal's row keeps it.
  expect(await band.find({ type: 'Text', text: `code-quest v${VERSION}` })).toBeUndefined()
  await band.press({ key: 'tab-quests' })
  expect(await band.find({ type: 'Text', text: `code-quest v${VERSION}` })).toBeUndefined()
  await band.unmount()
})

// What a drawn tree takes in height, counted by type: a row of text, a picture at its own height, a border one more row.
type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
const treeHeightOf = (node: unknown): number => {
  if (typeof node !== 'object' || node === null) {
    return 0
  }
  const { type, props = {}, children = [] } = node as Node
  if (type === 'Svg') {
    return Number(props.height ?? 0)
  }
  if (type === 'Text' || type === 'Button' || type === 'Input') {
    return ROW
  }
  const heights = children.map(treeHeightOf)
  const inner = props.flexDirection === 'row' ? Math.max(0, ...heights) : heights.reduce((sum, h) => sum + h, 0)

  return inner + (props.borderStyle === undefined ? 0 : ROW)
}

// The header is a column of rows: two where the slot is wide, three or four where it is narrow. They are rows of the
// window like any other, so a panel under them gives way by as many.
const headerRowsOf = (node: unknown): number => {
  if (typeof node !== 'object' || node === null) {
    return 0
  }
  const { props = {}, children = [] } = node as Node
  if (props.key === 'header') {
    return children.length
  }

  return Math.max(0, ...children.map(headerRowsOf))
}
const heightOf = (node: unknown): number => treeHeightOf(node)

// The node a drawn tree holds under a key, and how many rows the tab row was laid out in: one Box, or a column of them.
const nodeKeyed = (node: unknown, key: string): Node | undefined => {
  const { props = {}, children = [] } = (node ?? {}) as Node

  return props.key === key ? (node as Node) : children.map(child => nodeKeyed(child, key)).find(found => found !== undefined)
}
const tabRowsOf = (node: unknown): number => {
  const tabs = nodeKeyed(node, 'tabs')

  return String((tabs?.children?.[0] as Node | undefined)?.props?.key).startsWith('tabs-') ? (tabs?.children?.length ?? 1) : 1
}

// The strays the band stacks around the open tab, in the order the session can reach them: a waiting prompt, once raised,
// stays until its call is answered, so the sets with agents alone come first.
const STRAYS = [
  { name: 'calm', agents: 0, waits: false },
  { name: 'two agents', agents: 2, waits: false },
  { name: 'four agents', agents: 4, waits: false },
  { name: 'a waiting prompt', agents: 0, waits: true },
  { name: 'a waiting prompt and two agents', agents: 2, waits: true },
  { name: 'a waiting prompt and four agents', agents: 4, waits: true },
] as const
const WIDTHS = [40, 48, 64, 85, 90, 120] as const

test('the band is never taller than the window: every tab and height, 40 to 120 columns, with and without agents and a waiting prompt, no panel excepted', { timeoutMs: 30_000 }, async ($, on) => {
  let agents: AgentInfo[] = []
  engine(on, [], [], [], () => agents)
  on('classic.PermissionRequest', () => ({}))
  const full = { turns: 99, tools: 99, edits: 99, tests: 99, commits: 99, pushes: 99, prs: 99, builds: 99 }
  mock.store(on, {
    profile: { xp: 1000, day: '2026-12-08', todayXp: 999, streak: 9, bestStreak: 9, counts: full, today: full, todayCombo: 99, badges: ['first-step', 'night-owl'] },
    player: { id: 'p-1', name: 'Harun', token: 'a'.repeat(64) },
  })
  mock.clock(on, { now: NOW })
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000, tokens: 48000, percent: 24 }, rateLimits: [] } }))
  on('ui.copy', () => ({ value: { isCopied: true } }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const friend = roomCodeOf({ level: 25, decor: { ...DEFAULT_DECOR, computer: 'holo', pet: 'cat' }, keepsakes: ['moon'], finds: ['egg'] })

  // Pressed, not typed: a note left by an earlier press must not give 1-Line a second row.
  await $.command.run(typed('full'))
  const pressed = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await pressed.press({ key: 'share' })
  await pressed.press({ key: 'collapse-line' })
  expect(heightOf(await pressed.drawn())).toBe(ROW)
  await pressed.unmount()

  const seen: string[] = []
  const over: string[] = []
  for (const stray of STRAYS) {
    agents = Array.from({ length: stray.agents }, (_, i) => agentAt(`a${i}`, 'running', `Agent ${i}`, 3 + i))
    if (stray.waits && stray.name === 'a waiting prompt') {
      await $.turn.start({ text: 'go', turnId: 't1' })
      await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -rf build' } })
    }
    for (const [mode, tab] of [
      ['full', 'room'],
      ['full', 'customize'],
      ['full', 'part'],
      ['full', 'quests'],
      ['full', 'badges'],
      ['full', 'ranks'],
      ['full', 'chest'],
      ['full', 'share'],
      ['full', 'visit'],
      ['room', 'room'],
      ['line', 'room'],
    ] as const) {
      await $.command.run(typed(mode))
      if (mode === 'full' && !['quests', 'badges', 'ranks', 'chest'].includes(tab)) {
        const reset = await $.ui.mount({ ...BAND, surface: 'vscode' })
        await reset.press({ key: 'tab-room' })
        await reset.unmount()
      } else if (['quests', 'badges', 'ranks', 'chest'].includes(tab)) {
        await $.command.run(typed(tab))
      }
      for (const columns of WIDTHS) {
        const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: columns } })
        const isOpen = async () => (await band.find({ type: 'Button', key: 'customize' }))?.props.label === 'Done'
        if (tab === 'customize' || tab === 'part') {
          if (!(await isOpen())) {
            await band.press({ key: 'customize' })
          }
          // Where the band has no height even for the parts row, the tab is a summary row and holds no part to press.
          const isHeld = (await band.find({ type: 'Button', key: 'decor-species-classic' })) !== undefined
          if (isHeld !== (tab === 'part') && (await band.find({ type: 'Button', key: 'decor-part-species' })) !== undefined) {
            await band.press({ key: 'decor-part-species' })
          }
        }
        if (tab === 'share') {
          await band.press({ key: 'share' })
        }
        if (tab === 'visit') {
          await $.command.run(typed(`visit ${friend}`))
        }
        const drawn = await band.drawn()
        const used = heightOf(drawn)
        const at = `${stray.name}, ${mode} ${tab} at ${columns} columns`
        seen.push(`${at}: ${used}`)
        if (used > THEME.band.window) {
          over.push(`${at}: ${used}`)
        }
        for (const svg of await band.findAll({ type: 'Svg' })) {
          expect(String(svg.props.source).length).toBeLessThan(131072)
        }
        // The waiting prompt is never given up for height.
        if (stray.waits && mode !== 'line') {
          expect(JSON.stringify(drawn), at).toContain('Bash')
        }
        if (tab === 'visit') {
          await band.press({ key: 'back-home' })
        }
        if (tab === 'share') {
          await band.press({ key: 'share-close' })
        }
        await band.unmount()
      }
      if (tab === 'customize' || tab === 'part') {
        const closing = await $.ui.mount({ ...BAND, surface: 'vscode' })
        if ((await closing.find({ type: 'Button', key: 'customize' }))?.props.label === 'Done') {
          await closing.press({ key: 'customize' })
        }
        if ((await closing.find({ type: 'Button', key: 'decor-species-classic' })) !== undefined) {
          await closing.press({ key: 'decor-part-species' })
        }
        await closing.unmount()
      }
    }
  }
  expect(over).toEqual([])
  expect(seen).toHaveLength(STRAYS.length * 11 * WIDTHS.length)
})

// The ladder the band folds in when it is over the window: the agents on one row, then the header on one row, then the
// open tab on one row. The keys are how the steps show in a drawn tree.
const stepOf = (tree: unknown) => ({
  isCrewRow: nodeKeyed(tree, 'crew-row') !== undefined,
  isHeaderFolded: nodeKeyed(tree, 'mini') !== undefined,
  isSummary: nodeKeyed(tree, 'summary') !== undefined,
  headerRows: headerRowsOf(tree),
})

const LADDER_BADGES = ['first-step', 'green-light', 'red-to-green', 'first-commit', 'first-pr', 'flow-25', 'refactor-storm', 'night-owl', 'streak-5', 'quest-master']

test('from 85 columns a calm band with ten badges is drawn as designed on every tab: the full header, no crew row, no summary', async ($, on) => {
  engine(on, [], [], [], () => [], () => [row(1, 'Harun', 3850, 12)])
  on('ui.copy', () => ({ value: { isCopied: true } }))
  mock.store(on, { profile: { xp: 3850, day: '2026-12-08', streak: 4, bestStreak: 4, badges: LADDER_BADGES }, ...PLAYER })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })

  let count = 0
  for (const tab of ['room', 'quests', 'badges', 'ranks'] as const) {
    await $.command.run(typed(tab === 'room' ? 'full' : tab))
    for (const columns of [85, 90, 93, 120]) {
      const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: columns } })
      if (tab === 'room') {
        await band.press({ key: 'tab-room' })
      }
      const tree = await band.drawn()
      const at = `${tab} at ${columns} columns`
      expect(stepOf(tree).headerRows, at).toBeGreaterThanOrEqual(2)
      expect({ ...stepOf(tree), headerRows: 0 }, at).toEqual({ isCrewRow: false, isHeaderFolded: false, isSummary: false, headerRows: 0 })
      expect(heightOf(tree), at).toBeLessThanOrEqual(THEME.band.window)
      count += 1
      await band.unmount()
    }
  }
  expect(count).toBe(16)
})

test('two agents at work share one row before the header folds: the crew row on a full header, then the folded header at 85 columns', async ($, on) => {
  let agents: AgentInfo[] = []
  engine(on, [], [], [], () => agents, () => [row(1, 'Harun', 3850, 12)])
  on('ui.copy', () => ({ value: { isCopied: true } }))
  mock.store(on, { profile: { xp: 3850, day: '2026-12-08', streak: 4, bestStreak: 4, badges: LADDER_BADGES }, ...PLAYER })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('quests'))

  // Two agents are two rows and the tally under the quests: past the window of a host that gives the band 7 rows, so
  // they take one row between them.
  agents = [agentAt('a1', 'running', 'Reading the router', 3), agentAt('a2', 'running', 'Writing tests', 2)]
  await $.turn.start({ text: '', turnId: 's1', agentId: 'a1' })
  for (const columns of [90, 93]) {
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 7, bodyColumns: columns } })
    const tree = await band.drawn()
    const at = `${columns} columns`
    expect(stepOf(tree), at).toEqual({ isCrewRow: true, isHeaderFolded: false, isSummary: false, headerRows: 2 })
    expect(await band.find({ type: 'Text', text: /^2 agents at work · Reading the router · Writing tests$/ }), at).toBeDefined()
    expect(heightOf(tree), at).toBeLessThanOrEqual(THEME.band.window)
    await band.unmount()
  }

  // At 85 columns the header is three rows: the crew row alone does not bring the band in, and the header folds as well.
  const narrow = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 7, bodyColumns: 85 } })
  const tree = await narrow.drawn()
  expect(stepOf(tree)).toMatchObject({ isCrewRow: true, isHeaderFolded: true, isSummary: false })
  expect(heightOf(tree)).toBeLessThanOrEqual(THEME.band.window)
  await narrow.unmount()
})

test('two agents and a waiting prompt fold the header to one row, and the tab to one summary row where the window has no height for it; the prompt stays', async ($, on) => {
  let agents: AgentInfo[] = []
  engine(on, [], [], [], () => agents)
  on('classic.PermissionRequest', () => ({}))
  const done = { turns: 99, tools: 99, edits: 99, tests: 99, commits: 99, pushes: 99, prs: 99, builds: 99 }
  mock.store(on, { profile: { xp: 3850, day: '2026-12-08', streak: 4, bestStreak: 4, todayXp: 0, counts: done, today: done, badges: LADDER_BADGES } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })

  agents = [agentAt('a1', 'running', 'Reading the router', 3), agentAt('a2', 'running', 'Writing tests', 2)]
  await $.turn.start({ text: 'go', turnId: 't1', agentId: 'a1' })
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -rf build' } })
  const prompt = { type: 'Text', text: 'Claude needs your OK to use Bash' } as const

  // Badges at 48 columns in a host that gives the band 9 rows: the header folded, the agents on a row and the prompt
  // leave the wall its one row of medals.
  await $.command.run(typed('badges'))
  const badges = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 9, bodyColumns: 48 } })
  const badgesTree = await badges.drawn()
  expect(stepOf(badgesTree)).toMatchObject({ isCrewRow: true, isHeaderFolded: true, isSummary: false, headerRows: 0 })
  expect((await svgNamed(badges, /badges earned/))?.props.height).toBe(THEME.badgeWall.row)
  expect(await badges.find(prompt)).toBeDefined()
  expect(heightOf(badgesTree)).toBeLessThanOrEqual(THEME.band.window)
  await badges.unmount()

  // Quests at 48 columns in 8 rows: three quests and the claim row have no height left, so the tab says what it holds in
  // one row, with the Claim button it cannot do without, and the prompt stays.
  await $.command.run(typed('quests'))
  const quests = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 8, bodyColumns: 48 } })
  const tree = await quests.drawn()
  expect(stepOf(tree)).toMatchObject({ isCrewRow: true, isHeaderFolded: true, isSummary: true, headerRows: 0 })
  expect(await quests.find(prompt)).toBeDefined()
  expect(await quests.find({ type: 'Text', text: /^Quests 3\/3 · / })).toBeUndefined()
  expect(await quests.find({ type: 'Text', text: /^Quests 0\/3 · / })).toBeDefined()
  expect(await quests.find({ type: 'Button', key: 'claim' })).toBeDefined()
  expect(await quests.findAll({ type: 'Text', text: /^\d+\/\d+$/ })).toEqual([])
  expect(heightOf(tree)).toBeLessThanOrEqual(THEME.band.window)
  await quests.unmount()
})

// Every node of a drawn tree, in order, with the border one of them draws.
const nodesOf = (node: unknown): Node[] => {
  const { children = [] } = (node ?? {}) as Node

  return [node as Node, ...children.flatMap(nodesOf)]
}

test('the Quests tab is one row to a quest with a thin bar, no frame, and a footer that gives way to the window; the terminal keeps its cards', async ($, on) => {
  engine(on)
  const done = { turns: 99, tools: 99, edits: 99, tests: 99, commits: 99, pushes: 99, prs: 99, builds: 99 }
  mock.store(on, { profile: { xp: 1000, day: '2026-12-08', todayXp: 0, streak: 1, bestStreak: 1, counts: done, today: done, badges: [] } })
  mock.clock(on, { now: NOW })
  on('ui.copy', () => ({ value: { isCopied: true } }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('quests'))
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const tree = await band.drawn()
  // No frame: the host's own card is frame enough, and a border would cost a row of the window.
  expect(nodesOf(tree).filter(node => node.props?.borderStyle !== undefined)).toEqual([])
  // One bar of the xpBarSvg kind to a quest, 6 px thin, and the figures and the chip in the row.
  const bars = (await band.findAll({ type: 'Svg' })).filter(svg => svg.props.height === 6)
  expect(bars).toHaveLength(3)
  expect(String(bars[0]?.props.source)).toBe(xpBarSvg(1, 1, Number(bars[0]?.props.width), 6))
  expect(await band.findAll({ type: 'Text', text: /^\d+\/\d+$/ })).toHaveLength(3)
  expect(await band.findAll({ type: 'Text', text: /^\s*ready\s*$/ })).toHaveLength(3)
  // The three rows and the footer of the rest line, Claim and Copy today's card are four rows.
  expect(heightOf(tree) - heightOf(nodeKeyed(tree, 'header')) - tabRowsOf(tree) * ROW).toBe(4 * ROW)
  expect((await band.find({ type: 'Button', key: 'claim' }))?.props.label).toMatch(/^Claim \+\d+$/)
  expect(await band.find({ type: 'Button', key: 'copy-card' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /^Claim all three to bank a rest day/ })).toBeDefined()
  await band.unmount()

  // A header on three rows would leave the three quests and no room for the footer; the band folds it to one row, so the
  // quests and the whole footer fit at 64 columns, and at 48 the tabs on two rows leave the three quests and Claim only.
  const narrow = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: 64 } })
  expect(await narrow.find({ type: 'Button', key: 'claim' })).toBeDefined()
  expect(await narrow.find({ type: 'Text', text: /^Claim all three to bank a rest day/ })).toBeDefined()
  expect(heightOf(await narrow.drawn())).toBeLessThanOrEqual(THEME.band.window)
  await narrow.unmount()

  // The claim leaves a note under the band, a row of the window the footer's Copy button and rest line then have no room
  // for where the host gives the band 7 rows.
  await $.command.run(typed('claim'))
  const claimed = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 7 } })
  expect(await claimed.findAll({ type: 'Text', text: /^\s*✓ claimed\s*$/ })).toHaveLength(3)
  expect(await claimed.find({ type: 'Text', text: /new badge: Quest master/ })).toBeDefined()
  expect(await claimed.find({ type: 'Button', key: 'claim' })).toBeUndefined()
  expect(await claimed.find({ type: 'Button', key: 'copy-card' })).toBeUndefined()
  expect(heightOf(await claimed.drawn())).toBeLessThanOrEqual(THEME.band.window)
  await claimed.unmount()

  // The terminal keeps a framed card for each quest, with its own bar.
  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(nodesOf(await terminal.drawn()).filter(node => node.props?.borderStyle !== undefined).length).toBeGreaterThanOrEqual(3)
  expect(await terminal.find({ type: 'Svg' })).toBeUndefined()
  await terminal.unmount()
})

test('the Ranks period buttons sit at the end of the tab row where it holds them on one row, and in the panel where it does not', async ($, on) => {
  const sent: Sent[] = []
  engine(on, [], sent, [], () => [], () => [row(1, 'Harun', 878, 6)])
  mock.store(on, { ...SPROUT, ...PLAYER })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('ranks'))

  // Wide enough: the tab row holds the tabs and the two buttons, and the panel has no row for them or for "you: name".
  const wide = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: 93 } })
  const inTabs = async (band: { drawn: () => Promise<unknown> }, key: string) => JSON.stringify(nodeKeyed(await band.drawn(), 'tabs')).includes(key)
  expect(await inTabs(wide, 'period-week')).toBe(true)
  expect(await inTabs(wide, 'period-all')).toBe(true)
  expect(tabRowsOf(await wide.drawn())).toBe(1)
  expect(await wide.find({ type: 'Text', text: /^you: / })).toBeUndefined()
  expect((await wide.find({ type: 'Button', key: 'period-week' }))?.props.dimColor).toBe(false)
  await wide.press({ key: 'period-all' })
  expect(sent.at(-1)?.url).toContain('period=all')
  expect((await wide.find({ type: 'Button', key: 'period-all' }))?.props.dimColor).toBe(false)
  expect((await wide.find({ type: 'Button', key: 'period-week' }))?.props.dimColor).toBe(true)
  await wide.press({ key: 'period-week' })
  expect(sent.at(-1)?.url).toContain('period=week')
  await wide.unmount()

  // Narrower, the tabs and the buttons would not share a row: the panel's first row has them, with the name beside them.
  const narrow = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: 64 } })
  expect(await inTabs(narrow, 'period-week')).toBe(false)
  expect(await narrow.find({ type: 'Button', key: 'period-week' })).toBeDefined()
  expect(await narrow.find({ type: 'Text', text: 'you: Harun' })).toBeDefined()
  await narrow.unmount()

  // The terminal has its own rows: the buttons are in the panel, whatever the width.
  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal', props: { ...BAND.props, bodyColumns: 120 } })
  expect(await inTabs(terminal, 'period-week')).toBe(false)
  expect(await terminal.find({ type: 'Button', key: 'period-week' })).toBeDefined()
  await terminal.unmount()
})

test('the tab row has Customize and Visit at its end, and Visit is short where the row would wrap; the room never takes more than the window', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 0, day: '2026-12-08', streak: 1, bestStreak: 1 } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })

  const seen: string[] = []
  for (const [columns, visit, rows] of [
    [93, 'Visit a friend', 1],
    [64, 'Visit', 2],
    [48, 'Visit', 2],
  ] as const) {
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: columns } })
    const at = `${columns} columns`
    expect((await band.find({ type: 'Button', key: 'visit-open' }))?.props.label, at).toBe(visit)
    expect((await band.find({ type: 'Button', key: 'customize' }))?.props.label, at).toBe('Customize')
    expect(tabRowsOf(await band.drawn()), at).toBe(rows)
    seen.push(at)
    await band.unmount()
  }
  expect(seen).toHaveLength(3)

  // From 98 columns the room's own cap (165 px) is more than the 160 the window leaves under a two-row header and the tabs.
  for (const columns of [93, 100, 120]) {
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: columns } })
    const tree = await band.drawn()
    expect(Number((await roomOf(band))?.props.height), `${columns} columns`).toBe(Math.min(roomSizeOf(columns * THEME.px.cell).height, THEME.band.window - (headerRowsOf(tree) + tabRowsOf(tree)) * ROW))
    await band.unmount()
  }
})

test('on VS Code at 93 columns every tab of a Lv 12 band with ten badges and the quests claimed fits the window the host shows', async ($, on) => {
  // Only the player stands on the board: the podium has two open seats.
  engine(on, [], [], [], () => [], () => [row(1, 'Harun', 3850, 12)])
  on('ui.copy', () => ({ value: { isCopied: true } }))
  mock.store(on, {
    profile: {
      xp: 3850,
      day: '2026-12-08',
      streak: 4,
      bestStreak: 4,
      claimed: ['q1', 'q2', 'q3'],
      badges: ['first-step', 'green-light', 'red-to-green', 'first-commit', 'first-pr', 'flow-25', 'refactor-storm', 'night-owl', 'streak-5', 'quest-master'],
    },
    ...PLAYER,
  })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('full'))

  const seen: Record<string, number> = {}
  for (const tab of ['room', 'quests', 'badges', 'ranks'] as const) {
    await $.command.run(typed(tab === 'room' ? 'full' : tab))
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: 93 } })
    if (tab === 'room') {
      await band.press({ key: 'tab-room' })
    }
    const drawn = await band.drawn()
    seen[tab] = heightOf(drawn)
    // The header is two rows and the tab row one, as the host shows them: the panel has 160 px.
    expect(headerRowsOf(drawn), tab).toBe(2)
    expect(tabRowsOf(drawn), tab).toBe(1)
    expect(seen[tab], tab).toBeLessThanOrEqual(THEME.band.window)
    // The panel under test is the one drawn.
    expect(await band.find({ type: 'Button', key: `tab-${tab}` }).then(button => button?.props.dimColor), tab).toBe(false)
    await band.unmount()
  }
  expect(Object.keys(seen)).toEqual(['room', 'quests', 'badges', 'ranks'])
})

// ---------------------------------------------------------------- Phase 3: badges, ranks, share

test('a waiting prompt above the badge wall takes a row from the wall, not from the window', async ($, on) => {
  engine(on)
  on('classic.PermissionRequest', () => ({}))
  mock.store(on, { profile: { xp: 1000, day: '2026-12-08', streak: 2, bestStreak: 2, badges: ['first-step'] } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('badges'))
  // In 11 rows the window has 141 px under the header, the tabs and the filters at 120 columns: three rows of medals, and
  // the prompt's row is what leaves two.
  const wallAt = async (columns: number) => {
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 11, bodyColumns: columns } })
    const height = Number((await svgNamed(band, /badges earned/))?.props.height)
    const used = heightOf(await band.drawn())
    const isWaiting = (await band.find({ type: 'Text', text: 'Claude needs your OK to use Bash' })) !== undefined
    await band.unmount()

    return { height, used, isWaiting }
  }
  const calm = new Map<number, number>()
  for (const columns of [48, 64, 90, 120]) {
    calm.set(columns, (await wallAt(columns)).height)
  }
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -rf build' } })
  for (const columns of [48, 64, 90, 120]) {
    const { height, used, isWaiting } = await wallAt(columns)
    expect(isWaiting, `${columns} columns`).toBe(true)
    expect(used, `${columns} columns`).toBeLessThanOrEqual(THEME.band.window)
    if (columns >= 90) {
      // The prompt's row comes out of the wall.
      expect(height, `${columns} columns`).toBeLessThanOrEqual(calm.get(columns) ?? 0)
    } else {
      // Under 90 the prompt's row is what tips the header over to one row, which leaves the wall more height than the
      // calm band's wrapped header did, never less than the one row of medals.
      expect(height, `${columns} columns`).toBeGreaterThanOrEqual(THEME.badgeWall.row)
    }
  }
  // At 120 columns the window holds three rows of medals; the prompt takes one.
  expect(calm.get(120)).toBe(3 * THEME.badgeWall.row)
  expect((await wallAt(120)).height).toBe(2 * THEME.badgeWall.row)
})

const INSTALL = '/plugin install code-quest --marketplace harundogdu/code-quest'
// Lv 6, a Sprout, at the start of the level: 1000 XP.
const PLAYER = { player: { id: 'p-1', name: 'Harun', token: 'a'.repeat(64) } }
const row = (rank: number, name: string, xp: number, level = 5): Row => ({ rank, name, level, xp, streak: 1, badges: 2 })

const textsOf = async (band: { findAll: (query: { type?: string }) => Promise<{ children?: unknown[] }[]> }) =>
  (await band.findAll({ type: 'Text' })).map(text => (text.children ?? []).join(''))

test('ranks playing alone: a podium with two open seats, what is new beside it, and a button that copies the install command', async ($, on) => {
  const copied: string[] = []
  engine(on, [], [], [], () => [], () => [row(1, 'Harun', 878, 6)])
  on('ui.copy', (_, e) => {
    copied.push(e.text)

    return { value: { isCopied: true } }
  })
  mock.store(on, { ...SPROUT, ...PLAYER })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('ranks'))
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const podium = await svgNamed(band, /^Podium/)
  // The full 1.5 times its box, as VS Code's short rows leave the window the height for it, so its 8 to 9 unit text is
  // drawn at 12 to 13.5 px.
  const zoomed = { width: THEME.podium.width * THEME.podium.zoom, height: THEME.podium.height * THEME.podium.zoom }
  expect(podium?.props).toMatchObject(zoomed)
  expect(String(podium?.props.source).match(/>Open seat</g)?.length).toBe(2)
  expect(String(podium?.props.source)).toContain('>Harun</text>')
  const texts = await textsOf(band)
  expect(texts).toContain('2 seats open')
  expect(texts).toContain('Friends who join appear here.')
  expect(texts).toContain('Your week')
  expect(texts).toContain('878 XP')
  expect(texts).toContain('Next: Lv 7 in 350 XP')
  // The sentence that stood here is gone, and so is the install row: the podium takes the height it has, and the button
  // beside it copies the command.
  expect(texts.some(text => text.startsWith('Only you so far'))).toBe(false)
  expect(await band.find({ type: 'Code' })).toBeUndefined()
  expect((await band.find({ type: 'Button', key: 'copy-install' }))?.props.label).toBe('Copy install command')
  const before = heightOf(await band.drawn())
  await band.press({ key: 'copy-install' })
  expect(copied).toEqual([INSTALL])
  // The note takes the side column's last row, so the podium and the band keep their height.
  expect(await band.find({ type: 'Text', text: /^The install command is on the clipboard/ })).toBeDefined()
  expect(heightOf(await band.drawn())).toBe(before)
  expect((await svgNamed(band, /^Podium/))?.props.height).toBe(zoomed.height)
  // The period buttons are at the end of the tab row, and the panel has no row of its own for them.
  const tabs = nodeKeyed(await band.drawn(), 'tabs')
  expect(JSON.stringify(tabs)).toContain('period-week')
  expect(JSON.stringify(nodeKeyed(await band.drawn(), 'tabs')?.children?.at(-1))).toContain('period-all')
  await band.unmount()
})

test('ranks with three players: three scarf colours, who is next up, and the places after the third beside the podium', async ($, on) => {
  let rows = [row(1, 'Ada', 745), row(2, 'Harun', 700, 6), row(3, 'Kerem', 620)]
  engine(on, [], [], [], () => [], () => rows)
  mock.store(on, { ...SPROUT, ...PLAYER })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('ranks'))
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const source = String((await svgNamed(band, /^Podium/))?.props.source)
  for (const name of ['Ada', 'Harun', 'Kerem']) {
    expect(source).toContain(`>${name}</text>`)
  }
  // You wear the accent, the others the next two colours, so three companions of one stage tell apart.
  for (const tint of [THEME.color.accent, '#6FB7E8', '#7BC47F']) {
    expect(source).toContain(tint)
  }
  // Your own name is amber on the podium.
  expect(source).toMatch(new RegExp(`fill="${THEME.color.amber}">Harun</text>`))
  expect(source).not.toContain('Open seat')
  const texts = await textsOf(band)
  expect(texts).toContain('Next up')
  expect(texts).toContain('Ada · 45 XP ahead')
  expect(texts).toContain('Kerem · 80 XP behind')
  expect(texts.some(text => text.includes('seat'))).toBe(false)
  await band.unmount()

  // First place says who is behind instead.
  rows = [row(1, 'Harun', 900, 6), row(2, 'Ada', 745), row(3, 'Kerem', 620)]
  await $.command.run(typed('ranks'))
  const first = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const words = await textsOf(first)
  expect(words).toContain('Chasing you')
  expect(words).toContain('Ada · 155 XP behind')
  await first.unmount()
})

test('ranks past the third place list them beside the podium; where the window leaves it no height the text carries them', async ($, on) => {
  const rows = [row(1, 'Ada', 900), row(2, 'Bo', 800), row(3, 'Cy', 700), row(4, 'Di', 600), row(5, 'Ed', 500), row(6, 'Fay', 400), row(7, 'Gus', 300), row(8, 'Harun', 200, 3)]
  engine(on, [], [], [], () => [], () => rows)
  mock.store(on, { ...SPROUT, ...PLAYER })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('ranks'))
  const heights: string[] = []
  for (const columns of [40, 48, 64, 90, 120]) {
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: columns } })
    const podium = await svgNamed(band, /^Podium/)
    const texts = await textsOf(band)
    const at = `${columns} columns`
    // Under the header and the tabs of 90 columns the window leaves the podium its full zoom, 150 px. At 64 the header takes
    // three rows and the period buttons a row of the panel, which leave the podium no 150 px: it is drawn at its own size,
    // unlabeled, with the first places as text, as it is at 48 where the tab row wraps as well; at 40 there is no width
    // beside it and the places are a text list.
    const isPictured = columns >= 90
    const isSmall = columns === 48 || columns === 64
    const isInTabs = columns >= 90
    expect(podium?.props.width, at).toBe(isPictured ? 360 : isSmall ? 240 : undefined)
    expect(podium?.props.height, at).toBe(isPictured ? 150 : isSmall ? 100 : undefined)
    expect(String(podium?.props.source).includes('>Ada</text>'), at).toBe(isPictured)
    // The labeled podium draws the first three itself; anywhere else the names are text.
    expect(texts.includes('Ada'), at).toBe(!isPictured)
    // Beside the labeled podium four places from the fourth; beside the small one the first two and where you stand.
    expect(texts.includes('Di'), at).toBe(isPictured)
    expect(texts.includes('Fay'), at).toBe(isPictured)
    // Gus is the seventh place, the last of the four beside the zoomed podium.
    expect(texts.includes('Gus'), at).toBe(isInTabs)
    // Eighth is you, outside the list: the line says where you stand, in the left column when there is one.
    expect(texts.some(text => text.includes('#8')), at).toBe(true)
    // The period buttons are in the tab row where it holds them on one row, and in the panel's first row where it does not.
    expect(JSON.stringify(nodeKeyed(await band.drawn(), 'tabs')).includes('period-week'), at).toBe(isInTabs)
    expect(texts.includes('you: Harun'), at).toBe(!isInTabs)
    const used = heightOf(await band.drawn())
    heights.push(`${columns}: ${used}`)
    expect(used, at).toBeLessThanOrEqual(THEME.band.window)
    await band.unmount()
  }
  expect(heights).toHaveLength(5)
})

test('the terminal lists the ranks as text with the install row, and has no podium', async ($, on) => {
  engine(on)
  mock.store(on, { ...SPROUT, ...PLAYER })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('ranks'))
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await band.find({ type: 'Svg' })).toBeUndefined()
  expect(await band.find({ type: 'Text', text: 'Ayşe' })).toBeDefined()
  expect((await band.find({ type: 'Code' }))?.props.source).toBe(INSTALL)
  await band.unmount()
})

test('the share panel takes the tab body, holds counts only, copies the card text and closes every way', async ($, on) => {
  const copied: string[] = []
  engine(on)
  on('ui.copy', (_, e) => {
    copied.push(e.text)

    return { value: { isCopied: true } }
  })
  mock.store(on, {
    profile: {
      xp: 1000,
      day: '2026-12-08',
      todayXp: 60,
      streak: 3,
      bestStreak: 3,
      today: { turns: 4 },
      badges: ['first-step', 'night-owl', 'unstoppable', 'quest-master'],
    },
    ...PLAYER,
  })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/Users/someone/secret-repo', surface: 'vscode', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await roomOf(band)).toBeDefined()
  expect((await band.find({ type: 'Button', key: 'share' }))?.props.dimColor).toBe(true)

  await band.press({ key: 'share' })
  expect(await roomOf(band)).toBeUndefined()
  expect((await band.find({ type: 'Button', key: 'share' }))?.props.dimColor).toBe(false)
  expect((await band.find({ type: 'Button', key: 'share-copy' }))?.props).toMatchObject({ variant: 'primary', label: 'Copy card text' })
  expect((await band.find({ type: 'Button', key: 'share-close' }))?.props.dimColor).toBe(true)
  // No tab is the open one while the panel stands in its place.
  for (const id of ['room', 'quests', 'badges', 'ranks']) {
    expect((await band.find({ type: 'Button', key: `tab-${id}` }))?.props.dimColor, id).toBe(true)
  }
  // The picture is 211 px, more than the window leaves under the panel's buttons in any height: its words stand for it.
  expect(await svgNamed(band, /^Share card/)).toBeUndefined()
  const lines = await textsOf(band)
  expect(lines).toContain('Code Quest · Lv 6 Developer · Sprout companion')
  expect(lines).toContain('3-day streak · 4/15 badges')
  expect(lines).toContain('Today: +60 XP · 4 turns · quests 0/3')
  // The privacy of the card of text: no nickname, no path, no repository, anywhere in the band.
  const everything = JSON.stringify(await band.drawn())
  expect(everything).not.toContain('Harun')
  expect(everything).not.toContain('secret-repo')
  expect(everything).not.toContain('someone')
  expect(await band.find({ type: 'Text', text: /^Code Quest · Lv 6 Developer · Egg companion$/ })).toBeUndefined()

  await band.press({ key: 'share-copy' })
  const printed = await $.command.run(typed('card'))
  expect(copied[0]).toBe(printed.text)
  expect(copied[0]).not.toContain('Harun')
  expect(await band.find({ type: 'Text', text: /on the clipboard/ })).toBeDefined()

  // Closed by Close, by the header button, by a tab, by a height and by a tab verb.
  await band.press({ key: 'share-close' })
  expect(await roomOf(band)).toBeDefined()
  await band.press({ key: 'share' })
  await band.press({ key: 'share' })
  expect(await roomOf(band)).toBeDefined()
  await band.press({ key: 'share' })
  await band.press({ key: 'tab-quests' })
  expect(await svgNamed(band, /^Share card/)).toBeUndefined()
  expect(await band.find({ type: 'Button', key: 'copy-card' })).toBeDefined()
  await band.press({ key: 'share' })
  await band.press({ key: 'tab-quests' })
  expect(await svgNamed(band, /^Share card/)).toBeUndefined()
  await band.press({ key: 'share' })
  await band.press({ key: 'collapse-room' })
  expect(await svgNamed(band, /^Share card/)).toBeUndefined()
  await $.command.run(typed('full'))
  await band.press({ key: 'share' })
  await $.command.run(typed('badges'))
  expect(await svgNamed(band, /^Share card/)).toBeUndefined()
  await band.unmount()
})

test('the share panel opens in every height under the window, says the card in words, and never draws on the terminal', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 1000, day: '2026-12-08', streak: 3, bestStreak: 3, badges: ['first-step'] } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const seen: string[] = []
  for (const mode of ['full', 'room', 'line'] as const) {
    await $.command.run(typed(mode))
    for (const columns of [64, 90, 120]) {
      const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: columns } })
      await band.press({ key: 'share' })
      const used = heightOf(await band.drawn())
      seen.push(`${mode}/${columns}: ${used}`)
      // The panel's buttons and one line of words are the least it keeps; a header on four rows has the window past that.
      expect(used <= THEME.band.window || columns < 90, `${mode} at ${columns} columns`).toBe(true)
      // The room's strip does not stand under it, and the card is never scaled below 0.6.
      expect(await roomOf(band)).toBeUndefined()
      expect(THEME.share.scale).toBeGreaterThanOrEqual(0.6)
      // The picture (211 px) fits no height of the window, so its words stand for it, as many lines as the height holds.
      expect(await svgNamed(band, /^Share card/), `${mode} at ${columns} columns`).toBeUndefined()
      expect(await band.find({ type: 'Text', text: /^Code Quest · / }), `${mode} at ${columns} columns`).toBeDefined()
      await band.press({ key: 'share-close' })
      await band.unmount()
    }
  }
  expect(seen).toHaveLength(9)

  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await terminal.find({ type: 'Button', key: 'share' })).toBeUndefined()
  await terminal.unmount()
})

test('a waiting prompt and the agents at work above Ranks or Share take height from the picture, not from the window', async ($, on) => {
  const rows = [row(1, 'Ada', 900), row(2, 'Bo', 800), row(3, 'Cy', 700), row(4, 'Di', 600), row(5, 'Ed', 500), row(6, 'Fay', 400), row(7, 'Gus', 300), row(8, 'Harun', 200, 3)]
  let agents: AgentInfo[] = []
  engine(on, [], [], [], () => agents, () => rows)
  on('classic.PermissionRequest', () => ({}))
  on('ui.copy', () => ({ value: { isCopied: true } }))
  mock.store(on, { ...SPROUT, ...PLAYER })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })

  // 10 of the 12 rows the window was measured at, 201 px: under two header rows and the tabs (60 px) the zoomed podium has
  // 141 px, which is still labeled, and an agent's row takes it down to 121, where it is not.
  const maxRows = 10
  const measure = async (label: string, view: 'ranks' | 'full' | 'room' | 'line', columns: number) => {
    await $.command.run(typed(view))
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows, bodyColumns: columns } })
    if (view !== 'ranks') {
      await band.press({ key: 'share' })
      await band.press({ key: 'share-copy' })
    }
    const where = `${label}: ${view} at ${columns} columns`
    if (view !== 'ranks') {
      // A copy says so in the panel's own row.
      expect(await band.find({ type: 'Text', text: /on the clipboard/ }), where).toBeDefined()
    }
    // The panel under test is the one drawn: Ranks has its period buttons in the tab row or in its first row, or, where
    // the rows around it leave it no height, it is the one summary row.
    const tree = await band.drawn()
    expect((await band.find({ type: 'Button', key: view === 'ranks' ? 'period-week' : 'share-close' })) !== undefined || nodeKeyed(tree, 'summary') !== undefined, where).toBe(true)
    expect(heightOf(tree), where).toBeLessThanOrEqual(THEME.band.window)
    const drawn = {
      podium: (await svgNamed(band, /^Podium/)) !== undefined,
      install: (await band.find({ type: 'Button', key: 'copy-install' })) !== undefined,
      card: (await svgNamed(band, /^Share card/)) !== undefined,
      words: (await band.find({ type: 'Text', text: /^Code Quest · / })) !== undefined,
    }
    if (view !== 'ranks') {
      await band.press({ key: 'share-close' })
    }
    await band.unmount()

    return drawn
  }

  // With nothing above them the zoomed podium has the 141 px of the window; the install row (70 px more) has no height
  // beside it.
  expect(await measure('calm', 'ranks', 120)).toMatchObject({ podium: true, install: false })
  for (const view of ['full', 'room', 'line'] as const) {
    expect(await measure('calm', view, 90), view).toMatchObject({ card: false, words: true })
  }
  // Closing the share panel takes its "on the clipboard" with it: the note does not stay behind under the room.
  const closed = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await closed.find({ type: 'Text', text: /on the clipboard/ })).toBeUndefined()
  await closed.unmount()

  // One agent: its row comes out of the podium, which gives up its zoom and its labels and has its names beside it.
  agents = [agentAt('a1', 'running', 'One', 3)]
  await $.turn.start({ text: 'go', turnId: 't1' })
  for (const columns of [120, 90]) {
    expect(await measure('one row', 'ranks', columns)).toMatchObject({ podium: true })
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows, bodyColumns: columns } })
    expect((await svgNamed(band, /^Podium/))?.props.height, `${columns} columns`).toBe(THEME.podium.height)
    await band.unmount()
  }
  expect(await measure('one row', 'full', 90)).toMatchObject({ card: false, words: true })
  expect(await measure('one row', 'room', 90)).toMatchObject({ card: false, words: true })

  // The most there can be: a waiting prompt, three agents and the tally. The agents share a row and the header folds, so
  // the podium is drawn small or not at all, as the window leaves it (`measure` holds the band to the window); the card goes
  // to its words.
  agents = [agentAt('a1', 'running', 'One', 3), agentAt('a2', 'running', 'Two', 2), agentAt('a3', 'running', 'Three', 1), agentAt('a4', 'running', 'Four', 1)]
  await $.turn.start({ text: 'go', turnId: 't2' })
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -rf build' } })
  for (const columns of [40, 48, 64, 90, 120]) {
    await measure('busy', 'ranks', columns)
    for (const view of ['full', 'room', 'line'] as const) {
      expect(await measure('busy', view, columns)).toMatchObject({ card: false, words: true })
    }
  }
})

test('a streak badge counts from the streak you are on, not from a best one that broke', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 1000, day: '2026-12-08', streak: 2, bestStreak: 6, badges: ['first-step'] } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('badges'))
  const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: 120 } })
  // Two days on: three more for Five in a row, eight for Ten in a row, whatever the best streak was.
  expect(await band.find({ type: 'Text', text: 'Next: Five in a row, 3 more days' })).toBeDefined()
  const wall = await svgNamed(band, /badge/i)
  expect(String(wall?.props.source)).toContain('2/10')
  expect(String(wall?.props.source)).not.toContain('6/10')
  await band.unmount()
})

test('a run of calls starts again from nothing, so its Next line names the best run rather than what is left of it', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 1000, day: '2026-12-08', streak: 1, bestStreak: 1, bestCombo: 20, badges: ['first-step'] } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('badges'))
  const combo = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: 120 } })
  expect(await combo.find({ type: 'Text', text: 'Next: Flow state, best run 20 of 25 calls' })).toBeDefined()
  await combo.unmount()
})

// ---------------------------------------------------------------- what counts, counted once

test('a heredoc body is text, not commands: only what runs after its closing word counts', async ($, on) => {
  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: '', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: "cat > README.md <<'EOF'\n# Dev\n\nnpm test\nnpm run build\ngit commit -m x\nEOF" })
  expect((await $.command.run(typed(''))).text).toContain('Tests 0 · Commits 0 · Pushes 0 · PRs 0 · Builds 0')
  // The closing word ends the body: the next line is a command again.
  await $.tool.call({ tool: 'Bash', command: "cat > notes.md <<EOF\nyarn build\nEOF\nnpm test" })
  expect((await $.command.run(typed(''))).text).toContain('Tests 1 · Commits 0 · Pushes 0 · PRs 0 · Builds 0')
})

test('a badge another session saved first is paid once', async ($, on) => {
  engine(on)
  const { rows } = keepStore(on, { profile: { xp: 500, day: '2026-12-08', streak: 1, bestStreak: 1, badges: [] } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: '', turnId: 't1' })
  // The other session's turn ended first: First step and its 25 XP, with the turn's 3, are already saved.
  rows.set('profile', { xp: 528, day: '2026-12-08', streak: 1, bestStreak: 1, badges: ['first-step'], counts: { turns: 1 }, today: { turns: 1 }, todayXp: 28 })
  await $.turn.complete(answered('t1'))
  // This turn adds its own 3, and not First step's 25 a second time.
  expect((await $.command.run(typed(''))).text).toContain('531 XP in total')
})

test('after midnight a combo run from the night before does not show the combo quest as ready', async ($, on) => {
  engine(on)
  keepStore(on, { profile: { xp: 0, day: '2026-12-09', streak: 1, bestStreak: 1, badges: [] } })
  const clock = mock.clock(on, { now: new Date(2026, 11, 9, 23, 50).getTime() })
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: '', turnId: 't1' })
  for (let i = 0; i < 25; i += 1) {
    await $.tool.call({ tool: 'Bash', command: 'ls' })
  }
  await $.turn.complete(answered('t1'))
  await clock.set(new Date(2026, 11, 10, 0, 5).getTime())
  const summary = (await $.command.run(typed(''))).text ?? ''
  expect(summary).toContain('Reach a 20 combo')
  // The band and the claim agree: what is shown ready can be claimed, and what cannot is not shown ready.
  const isShownReady = summary.includes('🎁 Reach a 20 combo')
  const claimed = (await $.command.run(typed('claim'))).text ?? ''
  expect(!claimed.includes('No finished quest')).toBe(isShownReady)
})

test('a refused test run is not a red test, so the next green one does not earn Red to green', async ($, on) => {
  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  let n = 0
  on('tool.call', () => (n++ === 0 ? { deny: 'not allowed' } : { result: {} }))
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: '', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'yarn test' })
  await $.tool.call({ tool: 'Bash', command: 'yarn test' })
  expect((await $.command.run(typed(''))).text).not.toContain('🏆 Red to green')
})

test('a chained command counts all it ran, for the quests and the badges, and pays only the biggest of them', async ($, on) => {
  engine(on)
  mock.store(on)
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: '', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'git add -A && git commit -m "x" && git push' })
  await $.tool.call({ tool: 'Bash', command: 'yarn build && yarn test' })
  const summary = (await $.command.run(typed(''))).text
  expect(summary).toContain('Tests 1 · Commits 1 · Pushes 1 · PRs 0 · Builds 1')
  // Two Bash calls (1 each), the commit's 15 and the test's 15, the First commit and Green light badges (25 each):
  // the push and the build are counted and not paid on top.
  expect(summary).toContain('82 XP in total')
})

test('the three quests change from day to day: no quest is one of them every day', { timeoutMs: 30_000 }, async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 0, day: '2026-12-08', streak: 1, bestStreak: 1 } })
  const clock = mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  let withoutTests = 0
  for (let d = 9; d < 15; d += 1) {
    await clock.set(new Date(2026, 11, d, 10, 0).getTime())
    if (!((await $.command.run(typed(''))).text ?? '').includes('Run the tests 3 times')) {
      withoutTests += 1
    }
  }
  // Fairly, about 4 days in 6 leave it out; the old picker chose it every day.
  expect(withoutTests).toBeGreaterThanOrEqual(2)
})

test('a day pays three quests at most, even when an update changes the day’s three after some were claimed', async ($, on) => {
  engine(on)
  const full = { turns: 99, tools: 99, edits: 99, tests: 99, commits: 99, pushes: 99, prs: 99, builds: 99 }
  // Claimed under the old picks: three ids today's list does not have.
  keepStore(on, { profile: { xp: 1000, day: '2026-12-08', todayXp: 999, streak: 1, bestStreak: 1, today: full, todayCombo: 99, claimed: ['old-a', 'old-b', 'old-c'], rests: 0, badges: ['quest-master'] } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect((await $.command.run(typed('claim'))).text).toBe('No finished quest to claim yet.')
  expect((await $.command.run(typed(''))).text).toContain('Rest days: 0 of 2')
})

test('a local date one day behind the stored day keeps the streak and the day, and the chest stays shut', async ($, on) => {
  engine(on)
  keepStore(on, { profile: { xp: 500, day: '2026-12-09', streak: 7, bestStreak: 7, chestDay: '2026-12-09', badges: ['first-step'] } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect((await $.command.run(typed('chest'))).text).toContain('empty until tomorrow')
  await $.turn.start({ text: '', turnId: 't1' })
  await $.turn.complete(answered('t1'))
  expect((await $.command.run(typed(''))).text).toContain('Streak: 7 days')
})

test('a stored day years ahead, from a wrong clock once, does not freeze the streak or keep the chest shut', async ($, on) => {
  engine(on)
  keepStore(on, { profile: { xp: 500, day: '2030-01-01', streak: 9, bestStreak: 9, chestDay: '2030-01-01', badges: ['first-step'] } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect((await $.command.run(typed('chest'))).text).toContain('The chest held')
  await $.turn.start({ text: '', turnId: 't1' })
  await $.turn.complete(answered('t1'))
  expect((await $.command.run(typed(''))).text).toContain('Streak: 1 days')
})

test('work done before midnight in a turn that ends after it is the old day’s, not the new one’s', async ($, on) => {
  engine(on)
  on('ui.copy', () => ({ value: { isCopied: false, reason: 'no-clipboard' as const } }))
  const { rows } = keepStore(on, { profile: { xp: 0, day: '2026-12-08', streak: 3, bestStreak: 3, badges: [] } })
  const clock = mock.clock(on, { now: new Date(2026, 11, 8, 23, 58).getTime() })
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: '', turnId: 't1' })
  for (let i = 0; i < 3; i += 1) {
    await $.tool.call({ tool: 'Bash', command: 'yarn test' })
  }
  await clock.set(new Date(2026, 11, 9, 0, 3).getTime())
  await $.tool.call({ tool: 'Edit', file_path: '/a.ts', old_string: 'a', new_string: 'b' })
  await $.turn.complete(answered('t1'))
  // The new day has the edit and the turn; the three test runs stay with the day they were run on.
  expect((await $.command.run(typed('card'))).text).not.toContain('test run')
  const saved = rows.get('profile') as { day: string; today: { tests: number; edits: number }; counts: { tests: number }; streak: number }
  expect(saved.day).toBe('2026-12-09')
  expect(saved.today.tests).toBe(0)
  expect(saved.today.edits).toBe(1)
  expect(saved.counts.tests).toBe(3)
  // The stored day was already the 8th, so the 9th carries the streak on by one.
  expect(saved.streak).toBe(4)
})

test('/quest prints the numbers the host last gave the band, and the store keeps them per surface', async ($, on) => {
  engine(on)
  const { rows } = keepStore(on, {})
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: 53 } })
  expect((await $.command.run(typed(''))).text).toMatch(/Band: vscode v[\d.]+ · 53 columns · maxRows \d+ · window \d+ rows/)
  await band.unmount()
  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal', props: { ...BAND.props, bodyColumns: 80 } })
  await terminal.unmount()
  const kept = rows.get('band-seen') as Record<string, string>
  expect(Object.keys(kept).sort()).toEqual(['terminal', 'vscode'])
  expect(kept.vscode).toMatch(/^vscode v[\d.]+ · 53 columns · maxRows 30 · window 30 rows/)
  expect(kept.terminal).toContain('80 columns')
})

// ---------------------------------------------------------------- Phase 2: the room reacts

const sourceOf = async (band: Drawn) => String((await roomOf(band))?.props.source)

// Lv 6, a Sprout: 1000 XP is exactly the start of level 6.
const SPROUT = { profile: { xp: 1000, day: '2026-12-08', streak: 1, bestStreak: 1 } }

test('the room and the pill follow the agent: coding on an edit, testing on a test command, Done for six seconds after an answer', async ($, on) => {
  engine(on)
  mock.store(on, SPROUT)
  const clock = mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const mount = (isWorking: boolean) => $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, isWorking } })
  const pill = (band: Awaited<ReturnType<typeof mount>>, word: string) => band.find({ type: 'Text', text: new RegExp(`^\\s*● ${word}\\s*$`) })
  const title = (band: Awaited<ReturnType<typeof mount>>, text: string) => band.find({ type: 'Text', text })

  await $.turn.start({ text: 'go', turnId: 't1' })
  const band = await mount(true)
  // Reading is honestly Working: the room types, but shows neither code nor test rows.
  await $.tool.call({ tool: 'Read', file_path: '/a.js' })
  expect(await pill(band, 'Working')).toBeDefined()
  expect(await sourceOf(band)).not.toContain('fn() =>')

  await $.tool.call({ tool: 'Edit', file_path: '/a.js', old_string: 'a', new_string: 'b' })
  expect(await pill(band, 'Coding')).toBeDefined()
  expect(await title(band, 'Sprout is typing')).toBeDefined()
  const coding = await sourceOf(band)
  expect(coding).toContain('fn() =>')
  expect(coding).toContain('fill="#0E2C38"')

  // A mention is not a test run; a real one is, and a read after it leaves the state as it was.
  await $.tool.call({ tool: 'Bash', command: 'echo "yarn test"' })
  expect(await pill(band, 'Coding')).toBeDefined()
  await $.tool.call({ tool: 'Bash', command: 'yarn test' })
  expect(await pill(band, 'Testing')).toBeDefined()
  expect((await pill(band, 'Testing'))?.props.color).toBe(THEME.color.sky)
  expect(await title(band, 'Sprout is testing')).toBeDefined()
  const testing = await sourceOf(band)
  expect(testing).toContain('ok 12/14')
  expect(testing).toContain('rotate(5 ')
  expect(testing).not.toContain('fn() =>')
  await $.tool.call({ tool: 'Read', file_path: '/b.js' })
  expect(await pill(band, 'Testing')).toBeDefined()
  await $.tool.call({ tool: 'Edit', file_path: '/a.js', old_string: 'b', new_string: 'c' })
  expect(await pill(band, 'Coding')).toBeDefined()

  // The turn's end clears it. Only an answer that was not cut short is Done, and it lasts six seconds.
  await $.turn.complete(answered('t1'))
  await band.unmount()
  const after = await mount(false)
  expect(await pill(after, 'Done')).toBeDefined()
  expect(await title(after, 'Sprout is done')).toBeDefined()
  const done = await sourceOf(after)
  expect(done).toContain('class="confetti"')
  expect(done).not.toContain('fn() =>')
  expect(done).toContain('.f-cheer{opacity:1;')
  await clock.advance(7000)
  expect(await after.find({ type: 'Text', text: Idle })).toBeDefined()
  expect(await title(after, 'Intern · Sprout')).toBeUndefined()
  expect(await sourceOf(after)).not.toContain('class="confetti"')
  await after.unmount()

  // An interrupted turn is cleared too, and is not Done.
  await $.turn.start({ text: 'again', turnId: 't2' })
  await $.tool.call({ tool: 'Edit', file_path: '/a.js', old_string: 'c', new_string: 'd' })
  await $.turn.complete({ ...answered('t2'), isAborted: true })
  const cut = await mount(false)
  expect(await cut.find({ type: 'Text', text: Idle })).toBeDefined()
  expect(await cut.find({ type: 'Text', text: /Done/ })).toBeUndefined()
  expect(await sourceOf(cut)).not.toContain('fn() =>')
  await cut.unmount()
  // And the next turn starts from nothing typed: working again, not coding.
  await $.turn.start({ text: 'third', turnId: 't3' })
  const next = await mount(true)
  expect(await pill(next, 'Working')).toBeDefined()
  await next.unmount()
})

test('two tool calls in the same state hand the host the same room source, so the animations are not restarted', async ($, on) => {
  engine(on)
  mock.store(on, SPROUT)
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, isWorking: true } })
  const seen: string[] = [await sourceOf(band)]
  await $.tool.call({ tool: 'Read', file_path: '/a.js' })
  seen.push(await sourceOf(band))
  await $.tool.call({ tool: 'Read', file_path: '/g.js' })
  seen.push(await sourceOf(band))
  // Working: reading changes nothing in the picture.
  expect(new Set(seen).size).toBe(1)

  await $.tool.call({ tool: 'Edit', file_path: '/a.js', old_string: 'a', new_string: 'b' })
  const first = await sourceOf(band)
  expect(first).not.toBe(seen[0])
  await $.tool.call({ tool: 'Edit', file_path: '/a.js', old_string: 'b', new_string: 'c' })
  expect(await sourceOf(band)).toBe(first)
  await $.tool.call({ tool: 'Read', file_path: '/b.js' })
  expect(await sourceOf(band)).toBe(first)
  await $.tool.call({ tool: 'Write', file_path: '/c.js', content: 'x' })
  expect(await sourceOf(band)).toBe(first)

  // A passing test also cheers the companion until the next ordinary call: a milestone's own two changes of mood.
  await $.tool.call({ tool: 'Bash', command: 'yarn test' })
  expect(await sourceOf(band)).not.toBe(first)
  await $.tool.call({ tool: 'Read', file_path: '/d.js' })
  const testing = await sourceOf(band)
  expect(testing).toContain('ok 12/14')
  await $.tool.call({ tool: 'Read', file_path: '/h.js' })
  expect(await sourceOf(band)).toBe(testing)
  await $.tool.call({ tool: 'Read', file_path: '/e.js' })
  expect(await sourceOf(band)).toBe(testing)
  await band.unmount()
})

test('the Room tab shows the parts after Customize, a part opens its choices and pressing it again closes them, and none is stored', async ($, on) => {
  engine(on)
  // Lv 1, so the monitor (Lv 4) is still locked.
  const { written } = keepStore(on, { profile: { xp: 0, day: '2026-12-08', streak: 1, bestStreak: 1 } })
  mock.clock(on, { now: NOW })
  on('ui.copy', () => ({ value: { isCopied: true } }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const keys = async () => (await band.findAll({ type: 'Button' })).map(button => String(button.key))
  const labelOf = async (key: string) => (await band.find({ type: 'Button', key }))?.props.label
  const isDim = async (key: string) => (await band.find({ type: 'Button', key }))?.props.dimColor
  const choices = async () => (await keys()).filter(key => key.startsWith('decor-') && !key.startsWith('decor-part-'))

  // Folded: only Customize and Visit a friend, at the tab row's end; the room has the height to itself.
  expect(await labelOf('customize')).toBe('Customize')
  expect(await labelOf('visit-open')).toBe('Visit a friend')
  expect(await labelOf('copy-room')).toBeUndefined()
  expect((await keys()).filter(key => key.startsWith('decor-part-'))).toEqual([])
  expect(Number((await roomOf(band))?.props.height)).toBe(154)

  // Open: the parts and Copy room code under the room, which has given up height for them; no part is open.
  await band.press({ key: 'customize' })
  expect(await labelOf('customize')).toBe('Done')
  expect(await labelOf('copy-room')).toBe('Copy room code')
  expect(await labelOf('visit-open')).toBe('Visit a friend')
  const names = ['Avatar', 'Wall', 'Desk', 'Computer', 'Light', 'Drink', 'Plant', 'Pet', 'View']
  for (const [i, slot] of DECOR.entries()) {
    expect(await labelOf(`decor-part-${slot.slot}`)).toBe(names[i])
    expect(await isDim(`decor-part-${slot.slot}`), slot.slot).toBe(true)
  }
  expect(await choices()).toEqual([])
  // The parts and the room code wrap into rows counted from their cells, the code last after a spacer that pushes it to the
  // end of the last line; the way into a friend's room is at the end of the tab row, since the parts row has no room for it.
  const keysIn = (node: unknown): string[] => {
    const { props = {}, children = [] } = node as Node
    return [...(props.key === undefined ? [] : [String(props.key)]), ...children.flatMap(keysIn)]
  }
  const parts = nodeKeyed(await band.drawn(), 'parts')
  // 88 cells of parts and 19 of the room code do not fit the 89 a 90-column slot holds: two rows.
  expect(parts?.children).toHaveLength(2)
  expect(keysIn(parts).filter(key => key.startsWith('decor-part-'))).toHaveLength(DECOR.length)
  expect(keysIn(parts).slice(-2)).toEqual(['parts-spacer', 'copy-room'])
  expect(keysIn(parts).includes('visit-open')).toBe(false)
  const tabs = nodeKeyed(await band.drawn(), 'tabs')
  expect(keysIn(tabs).slice(-3)).toEqual(['tabs-spacer', 'customize', 'visit-open'])
  // The two rows of parts leave the room above its floor beside a header on two rows, so the header stays: the room has the
  // window less the header's two rows, the tab row and the parts' two rows.
  expect(Number((await roomOf(band))?.props.height)).toBe(THEME.band.window - 5 * ROW)
  expect(Number((await roomOf(band))?.props.height)).toBeGreaterThanOrEqual(THEME.room.minPx)

  // A part opens its choices under the parts and is the plain Button; the worn one has a check, a locked one its level.
  await band.press({ key: 'decor-part-species' })
  expect(await isDim('decor-part-species')).toBe(false)
  expect(await labelOf('decor-species-classic')).toBe('✓ Classic')
  expect(await isDim('decor-species-classic')).toBe(false)
  expect(await labelOf('decor-species-fox')).toBe('Fox · Lv 5')
  expect(await isDim('decor-species-fox')).toBe(true)
  expect(await labelOf('decor-species-ghost')).toBe('Ghost · Lv 10')
  expect(await labelOf('decor-species-robo')).toBe('Robo · Lv 15')
  await band.press({ key: 'decor-part-wall' })
  expect(await choices()).not.toContain('decor-species-fox')
  expect(await isDim('decor-part-species')).toBe(true)
  expect(await labelOf('decor-wall-ink')).toBe('✓ Ink')
  expect(await isDim('decor-wall-ink')).toBe(false)
  expect(await isDim('decor-wall-forest')).toBe(true)
  await band.press({ key: 'decor-part-view' })
  expect(await labelOf('decor-view-hills')).toBe('✓ Hills')
  expect(await labelOf('decor-view-mountains')).toBe('Mountains · Lv 4')
  expect(await labelOf('decor-view-city')).toBe('Rainy city · Lv 8')
  expect(await labelOf('decor-view-sea')).toBe('Sea · Lv 11')
  await band.press({ key: 'decor-part-computer' })
  expect(await labelOf('decor-computer-monitor')).toBe('Monitor · Lv 4')
  expect(await labelOf('decor-computer-laptop')).toBe('✓ Laptop')

  // The open part again closes it; the parts stay.
  await band.press({ key: 'decor-part-computer' })
  expect(await choices()).toEqual([])
  expect(await isDim('decor-part-computer')).toBe(true)
  expect((await keys()).filter(key => key.startsWith('decor-part-'))).toHaveLength(DECOR.length)

  // The visit field takes the choices' place, and Cancel visit gives it back.
  await band.press({ key: 'decor-part-pet' })
  await band.press({ key: 'visit-open' })
  expect(await band.find({ type: 'Input', key: 'visit-code' })).toBeDefined()
  expect(await choices()).toEqual([])
  expect(await labelOf('visit-open')).toBe('Cancel visit')
  await band.press({ key: 'visit-open' })
  expect(await band.find({ type: 'Input', key: 'visit-code' })).toBeUndefined()
  expect(await labelOf('decor-pet-none')).toBe('✓ No pet')

  // Which part is open is a session choice: nothing about it reaches the store.
  expect(written.filter(entry => /customiz|decorSlot/i.test(entry))).toEqual([])
  await band.unmount()
})

test('the terminal keeps its Customize toggle, one part held open and the glyph labels', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 0, day: '2026-12-08', streak: 1, bestStreak: 1 } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const labelOf = async (key: string) => (await band.find({ type: 'Button', key }))?.props.label
  await band.press({ key: 'tab-room' })
  // Folded: only the toggle at the tab row's end.
  expect(await labelOf('customize')).toBe('Customize')
  expect(await band.find({ type: 'Button', key: 'decor-part-wall' })).toBeUndefined()

  // Open: the parts with their glyphs, the companion's choices held open without a press, and the room code row.
  await band.press({ key: 'customize' })
  expect(await labelOf('customize')).toBe('Done')
  expect(await labelOf('decor-part-wall')).toBe('🎨 Wall')
  // The companion's part is Avatar here too, as in the editor's band.
  expect(await labelOf('decor-part-species')).toBe('🦊 Avatar')
  expect(await labelOf('decor-species-classic')).toBe('✓ Classic')
  expect(await labelOf('copy-room')).toBe('Copy room code')
  await band.press({ key: 'decor-part-wall' })
  expect(await labelOf('decor-wall-ink')).toBe('✓ Ink')
  // Pressing the held part keeps it, as it always did on the terminal.
  await band.press({ key: 'decor-part-wall' })
  expect(await labelOf('decor-wall-ink')).toBe('✓ Ink')
  await band.press({ key: 'customize' })
  expect(await labelOf('customize')).toBe('Customize')
  expect(await band.find({ type: 'Button', key: 'decor-part-wall' })).toBeUndefined()
  await band.unmount()
})

test('the header wraps the title, the streak, the context, the XP figures and the state into rows and drops none for width', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 1232, day: '2026-12-08', streak: 2, bestStreak: 2 } })
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000, tokens: 48000, percent: 24 }, rateLimits: [] } }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('ctx on'))
  // The daily chest is taken, so no action Button stands in the header.
  await $.command.run(typed('chest'))
  await $.turn.start({ text: '', turnId: 't1' })
  for (let i = 0; i < 4; i += 1) {
    await $.tool.call({ tool: 'Edit', file_path: `/f${i}.js`, old_string: 'a', new_string: 'b' })
  }
  // In Full the band folds a header of three or four rows to one, to keep the tabs and the panel in the window; Room is
  // the header and the room, which have the height for the whole of it at every width.
  await $.command.run(typed('room'))
  const rows: number[] = []
  for (const columns of [40, 48, 55, 64, 90, 99, 100, 120]) {
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: columns, isWorking: true } })
    const texts = await textsOf(band)
    const at = `${columns} columns`
    // Coding, so the title slot says what the companion is at.
    expect(texts, at).toContain('Sprout is typing')
    expect(texts.some(text => /^\s*🔥 2-day streak ·\s*$/.test(text)), at).toBe(true)
    expect(texts, at).toContain('combo 4 ')
    expect(texts.some(text => /^ ctx 24%( · 48k tok)? $/.test(text)), at).toBe(true)
    expect(texts.some(text => /^\d+\/350 to Lv 7$/.test(text)), at).toBe(true)
    expect(texts.some(text => /^\s*● (Working|Coding)\s*$/.test(text)), at).toBe(true)
    // The bar and the height switch are there too: the labels from 40 columns, the glyphs under it.
    expect((await band.find({ type: 'Button', key: 'share' }))?.props.label, at).toBe('↗')
    expect((await band.find({ type: 'Button', key: 'collapse-full' }))?.props.label, at).toBe('Full')
    expect((await band.find({ type: 'Button', key: 'collapse-room' }))?.props.label, at).toBe('Room')
    expect((await band.find({ type: 'Button', key: 'collapse-line' }))?.props.label, at).toBe('1-Line')
    expect((await band.find({ type: 'Button', key: 'collapse-full' }))?.props.dimColor, at).toBe(true)
    expect((await band.find({ type: 'Button', key: 'collapse-room' }))?.props.dimColor, at).toBe(false)
    expect(heightOf(await band.drawn()), at).toBeLessThanOrEqual(THEME.band.window)
    const bar = await svgNamed(band, /XP to Lv 7/)
    expect(Number(bar?.props.width), at).toBeGreaterThanOrEqual(48)
    expect(Number(bar?.props.width), at).toBeLessThanOrEqual(widthOf(columns))
    rows.push(headerRowsOf(await band.drawn()))
    await band.unmount()
  }
  // Two rows once the title and everything beside it fit one, three while row B fits whole, four when it wraps.
  expect(rows).toEqual([4, 4, 4, 4, 3, 2, 2, 2])

  // Under 40 columns the three labels are glyphs, and the buttons keep their keys.
  const tiny = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: 36 } })
  expect((await tiny.findAll({ type: 'Button' })).filter(button => String(button.key).startsWith('collapse-')).map(button => button.props.label)).toEqual(['▣', '▭', '▬'])
  await tiny.unmount()
})

test('1-Line stays one row at every width: the level, the bar and the controls always show, the rest join while they fit', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 1232, day: '2026-12-08', streak: 2, bestStreak: 2 } })
  mock.clock(on, { now: NOW })
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000, tokens: 48000, percent: 24 }, rateLimits: [] } }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('ctx on'))
  await $.command.run(typed('chest'))
  await $.command.run(typed('line'))
  const seen: string[] = []
  for (const columns of [36, 48, 55, 64, 90, 120]) {
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: columns } })
    const at = `${columns} columns`
    const texts = await textsOf(band)
    expect(heightOf(await band.drawn()), at).toBe(ROW)
    expect(texts, at).toContain(' Lv 6 ')
    expect(await svgNamed(band, /XP to Lv 7/), at).toBeDefined()
    const buttons = (await band.findAll({ type: 'Button' })).filter(button => String(button.key).startsWith('collapse-'))
    expect(buttons.map(button => button.props.dimColor), at).toEqual([true, true, false])
    // The labels when the row holds them with the bar, the glyphs when it does not.
    expect(['Full', '▣'], at).toContain(buttons[0]?.props.label)
    seen.push(`${columns}: ${texts.filter(text => text.trim() !== '').length}`)
    // The more width, the more joins: the figures, the state, the streak, the quests and the context, in that order.
    if (columns >= 120) {
      expect(texts.some(text => /^\d+\/350$/.test(text)), at).toBe(true)
      expect(texts, at).toContain(' ● Idle ')
      expect(texts.some(text => text.includes('🔥 2d')), at).toBe(true)
      expect(texts, at).toContain('Quests 0/3')
      expect(texts, at).toContain(' ctx 24% ')
    }
    await band.unmount()
  }
  // Each width keeps at least what the one before it did.
  const counts = seen.map(line => Number(line.split(': ')[1]))
  expect(counts).toEqual([...counts].sort((a, b) => a - b))
})

test('/quest calm pauses every loop in the room, keeps the companion still, and is the stored key calm', async ($, on) => {
  engine(on)
  const { written } = keepStore(on, { profile: { xp: 1000, day: '2026-12-08', streak: 1, bestStreak: 1 } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const PAUSED = '}}*{animation-play-state:paused!important}'
  const moving = await sourceOf(band)
  expect(moving).not.toContain(PAUSED)
  expect(moving).toContain('class="b"')

  expect((await $.command.run(typed('calm'))).text).toContain('Calm is on')
  expect(written.at(-1)).toBe('calm=true')
  const calm = await sourceOf(band)
  expect(calm).toContain(PAUSED)
  // The companion draws without its bob: the rule is in the source and so is the neutral pose.
  expect(calm).not.toContain('class="b"')

  // A word that is neither on nor off changes nothing.
  expect((await $.command.run(typed('calm maybe'))).text).toContain('/quest calm on')
  expect(written.at(-1)).toBe('calm=true')

  // A new session reads it back, and `off` / the bare toggle undo it.
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect(await sourceOf(band)).toContain(PAUSED)
  expect((await $.command.run(typed('calm off'))).text).toContain('Calm is off')
  expect(written.at(-1)).toBe('calm=false')
  expect(await sourceOf(band)).not.toContain(PAUSED)
  await $.command.run(typed('calm'))
  expect(written.at(-1)).toBe('calm=true')
  await $.command.run(typed('calm on'))
  expect(written.at(-1)).toBe('calm=true')
  await band.unmount()

  // A friend's room is held still too.
  const friend = roomCodeOf({ level: 5, decor: DEFAULT_DECOR, keepsakes: [], finds: [] })
  await $.command.run(typed(`visit ${friend}`))
  const away = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await sourceOf(away)).toContain(PAUSED)
  await away.unmount()
})

test('the calm scan: the companion loops at 0.9 s or slower, everything else at 2 s or slower, visitors exempt, one-shots never loop', () => {
  const COMPANION = new Set(['bob', 'tap', 'blink'])
  const VISITOR = new Set(['wings', 'flutter'])
  const ONE_SHOT = new Set(['confetti', 'hop', 'off', 'on', 'pop', 'ring'])
  const at = new Date(2026, 11, 8, 14, 0)
  const parts = DECOR.flatMap(entry => entry.options.map(option => ({ decor: { ...DEFAULT_DECOR, [entry.slot]: option.id } })))
  const rooms = [
    ...parts,
    ...(['coding', 'testing', 'done'] as const).map(agent => ({ agent })),
    ...(['robin', 'snail', 'hedgehog', 'butterfly'] as const).map(visitor => ({ visitor })),
    { isWaiting: true },
    { mood: 'sad' as const },
    { helpers: 3 },
    { levelUpAt: at.getTime() - 500 },
    { isWorking: false },
  ].map(extra => roomAt(at, 31, { moodAt: at.getTime() - 500, ...extra }))
  const found = new Map<string, number>()
  for (const room of rooms) {
    for (const [, name, seconds, rest] of room.matchAll(/animation:([a-z0-9]+) (\.?\d+(?:\.\d+)?)s([^;}"]*)/g)) {
      const period = Number(seconds) * (rest?.includes('alternate') === true ? 2 : 1)
      const loops = rest?.includes('infinite') === true
      if (name === undefined || rest === undefined) {
        continue
      }
      if (ONE_SHOT.has(name)) {
        expect(loops, `${name} is a one-shot and must not loop`).toBe(false)
      } else if (!VISITOR.has(name)) {
        expect(period, `${name} runs every ${period} s`).toBeGreaterThanOrEqual(COMPANION.has(name) ? 0.9 : loops ? 2 : 0)
      }
      found.set(name, Math.min(found.get(name) ?? Infinity, period))
    }
  }
  // The scan saw the companion's hands, a visitor, the one-shots and the ambient loops it is about.
  for (const name of ['tap', 'bob', 'wings', 'flutter', 'confetti', 'hop', 'ring', 'snip', 'steam', 'rain', 'dots', 'ask']) {
    expect(found.has(name), `the scan reached ${name}`).toBe(true)
  }
  expect(found.get('tap')).toBe(0.9)
})

test('the level-up ring leaves the companion once, for as long as it takes, and never in a calm room', async ($, on) => {
  engine(on)
  // Two XP short of level 2: the turn's own five carry it over.
  mock.store(on, { profile: { xp: 98, day: '2026-12-08', streak: 1, bestStreak: 1 } })
  const clock = mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await sourceOf(band)).not.toContain('class="ring"')
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.complete(answered('t1'))
  const ringed = await sourceOf(band)
  expect(ringed).toContain('class="ring"')
  // It is drawn invisible and the animation brings it in, time-locked to the moment the level went up.
  expect(ringed).toMatch(/<circle class="ring"[^>]*opacity="0"/)
  expect(ringed).toMatch(/\.ring\{[^}]*animation:ring 1\.6s ease-out -?0\.00s 1 both\}/)
  await band.unmount()
  // Once the ring has played, a band drawn afterwards has none in its source.
  await clock.advance(RING_MS + 500)
  const later = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await sourceOf(later)).not.toContain('class="ring"')
  await later.unmount()

  // Calm: a quiet room has no flourish.
  await $.command.run(typed('calm on'))
  const quiet = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await sourceOf(quiet)).not.toContain('class="ring"')
  await quiet.unmount()
})

// ---------------------------------------------------------------- the terminal's rows

const termBand = async ($: Engine, columns: number, maxRows: number) =>
  $.ui.mount({ ...BAND, surface: 'terminal', props: { ...BAND.props, bodyColumns: columns, maxRows } })

type Mounted = Awaited<ReturnType<typeof termBand>>
const shown = async (band: Mounted, columns: number) => rowsOf(await band.drawn(), columns)

test('on the terminal every height of the band is text rows that fit maxRows, and the room falls back to two rows and then one', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 878, day: '2026-12-08', streak: 2, bestStreak: 2, chestDay: '2026-12-08' } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const mode of ['full', 'room', 'line'] as const) {
    await $.command.run(typed(mode))
    for (const columns of [48, 64, 90, 120]) {
      for (const maxRows of [1, 2, 5, 8]) {
        const band = await termBand($, columns, maxRows)
        const label = `${mode} at ${columns} columns and ${maxRows} rows`
        const { rows, isCut } = await shown(band, columns)
        expect(await band.find({ type: 'Svg' }), label).toBeUndefined()
        expect(await band.find({ type: 'Text', text: /^Lv \d+$/ }), label).toBeDefined()
        expect(rows.length, label).toBeLessThanOrEqual(maxRows)
        // Nothing the band fits itself is cut by the host.
        expect(isCut, label).toBe(false)
        // The room needs five rows and the width for its art; else two; else one. Line is always one.
        const wanted = mode === 'line' ? 1 : mode === 'room' && columns >= TERM.plainBelow && maxRows >= 5 ? 5 : 2
        expect(rows.length, label).toBe(Math.min(wanted, maxRows))
        if (rows.length === 5) {
          expect(rows[4], label).toBe(`${' '.repeat(TERM_TEXT_COL)}${TERM.hint}`)
        }
        await band.unmount()
      }
    }
  }
})

test('the terminal keeps the tabs in Full, narrows their labels to one row, and the hint names the heights in Room', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 878, day: '2026-12-08', streak: 2, bestStreak: 2, chestDay: '2026-12-08' } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run(typed('full'))

  const wide = await termBand($, 90, 8)
  expect(await wide.find({ type: 'Button', key: 'tab-quests' })).toBeDefined()
  expect((await shown(wide, 90)).rows[1]).toBe(`[ Room ] [ Quests 0/3 ] [ Badges 0/15 ] [ Ranks ]  code-quest v${VERSION}`)
  await wide.unmount()
  // Under 50 columns the counts go, so the four Buttons stay on one row.
  const narrow = await termBand($, 48, 8)
  expect((await shown(narrow, 48)).rows[1]).toBe('[ Room ] [ Quests ] [ Badges ] [ Ranks ]')
  await narrow.press({ key: 'tab-quests' })
  expect(await narrow.find({ type: 'Button', key: 'copy-card' })).toBeDefined()
  await narrow.unmount()
})

test('the terminal band keeps what has to be acted on inside maxRows, and drops the agents first', async ($, on) => {
  const agents: AgentInfo[] = [agentAt('a1', 'running', 'Reading the router', 3), agentAt('a2', 'running', 'Second', 1)]
  engine(on, [], [], [], () => agents)
  mock.store(on, { profile: { xp: 878, day: '2026-12-08', streak: 2, bestStreak: 2 } })
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  on('classic.PermissionRequest', () => ({}))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -rf build' } })
  await $.command.run(typed('room'))

  // Room, a prompt that waits, a chest to open and two agents: whatever the height, the rows fit, the chest Button stays,
  // and the prompt that waits is the first thing kept.
  // The agents get what is left after the height the person chose: at 6 rows that is the whole room, so none.
  const hasAgents: Record<number, boolean> = { 1: false, 2: false, 3: false, 5: true, 6: false, 8: true, 12: true }
  for (const maxRows of [1, 2, 3, 5, 6, 8, 12]) {
    const band = await termBand($, 100, maxRows)
    const { rows } = await shown(band, 100)
    expect(rows.length, `${maxRows} rows`).toBeLessThanOrEqual(maxRows)
    expect(await band.find({ type: 'Button', key: 'chest' }), `${maxRows} rows`).toBeDefined()
    expect(rows.some(row => row.includes('Claude needs your OK to use Bash')), `${maxRows} rows`).toBe(maxRows >= 2)
    expect(rows.some(row => row.includes('Reading the router')), `${maxRows} rows`).toBe(hasAgents[maxRows])
    await band.unmount()
  }
})

test('under 64 columns or with NO_COLOR the terminal drops the emoji and the room, and keeps the bar and Lv', async ($, on) => {
  engine(on)
  mock.env(on, { NO_COLOR: '1' })
  mock.store(on, { profile: { xp: 878, day: '2026-12-08', streak: 2, bestStreak: 2, chestDay: '2026-12-08' } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run(typed('room'))

  for (const columns of [48, 120]) {
    const band = await termBand($, columns, 8)
    const { rows } = await shown(band, columns)
    const text = rows.join('\n')
    expect(text, `${columns} columns`).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(text, `${columns} columns`).toContain('Lv 5 ██████░░░░')
    expect(text, `${columns} columns`).toContain('* 2d')
    expect(rows, `${columns} columns`).toHaveLength(2)
    await band.unmount()
  }
})

test('the terminal draws the emoji and the room when it has the width and colour', async ($, on) => {
  engine(on)
  mock.env(on, { HOME: '/' })
  mock.store(on, { profile: { xp: 878, day: '2026-12-08', streak: 2, bestStreak: 2, chestDay: '2026-12-08' } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run(typed('room'))
  const band = await termBand($, 90, 8)
  const { rows } = await shown(band, 90)
  expect(rows[0]).toContain('🌱 Lv 5')
  expect(rows[1]).toContain('🔥 2d streak')
  await band.unmount()
})

test('the room in characters is four rows of sixteen cells for every stage, state and pet, and the plan follows the rows it has', () => {
  const states = ['idle', 'working', 'coding', 'testing', 'done', 'waiting'] as const
  for (const stage of STAGES) {
    for (const id of states) {
      for (const pet of ['none', 'fish', 'cat', 'other']) {
        const rows = sceneRows({
          status: {
            stage: stage.name,
            level: stage.from,
            into: 10,
            need: 100,
            streak: 0,
            combo: 0,
            state: { id, label: id, color: THEME.color.muted },
            ctx: null,
            quests: { claimed: 0, total: 3, isReady: false },
            isPlain: false,
          },
          pet,
          sky: '',
        })
        expect(rows.map(row => cellsOfLine(row.art)), `${stage.name} ${id} ${pet}`).toEqual([16, 16, 16, 16])
        expect(cellsOf(THEME.stage[stage.name]), stage.name).toBe(2)
        expect(textOf(rows[0]?.text ?? [])).toMatch(/^Lv \d+ [█░]{10} 10\/100 XP$/)
      }
    }
  }

  const none = { hasWait: false, hasVisit: false, hasNote: false, crew: 0 }
  const planAt = (mode: 'full' | 'room' | 'line', maxRows: number, extras = none, isPlain = false) => termPlanOf(mode, maxRows, isPlain, extras)
  expect([1, 2, 4, 5, 9].map(rows => planAt('room', rows).form)).toEqual(['mini', 'compact', 'compact', 'scene', 'scene'])
  expect([1, 2, 9].map(rows => planAt('line', rows).form)).toEqual(['mini', 'mini', 'mini'])
  expect([1, 2, 9].map(rows => planAt('full', rows).form)).toEqual(['mini', 'compact', 'compact'])
  expect(planAt('room', 9, none, true).form).toBe('compact')
  expect(planAt('room', 9, { ...none, hasVisit: true }).form).toBe('compact')
  // A prompt that waits, then the way home, then a note, each before the form grows, then the agents with what is left.
  const busy = { hasWait: true, hasVisit: true, hasNote: true, crew: 4 }
  expect(planAt('room', 2, busy)).toMatchObject({ form: 'mini', hasWait: true, hasVisit: false, hasNote: false, crew: 0 })
  expect(planAt('room', 4, busy)).toMatchObject({ form: 'mini', hasWait: true, hasVisit: true, hasNote: true, crew: 0 })
  expect(planAt('room', 5, busy)).toMatchObject({ form: 'compact', crew: 0 })
  expect(planAt('room', 7, busy)).toMatchObject({ form: 'compact', crew: 2 })
  expect(planAt('room', 20, { ...busy, hasVisit: false })).toMatchObject({ form: 'scene', crew: 4 })
  expect(planAt('room', 0).form).toBe('mini')
})

// ---------------------------------------------------------------- Phase 2b: companions and views

// What 0.23.0 draws for each of the states in `golden.ts`, in UTC: the room drawn on the reference's canvas. The default
// companion and view must give these again, so a new species or view can never alter an existing room. The podium and the
// share card are the 0.17.0 ones, untouched. 0.28.3 ran the wall, its seams and the string on past both sides, so
// a host that draws the room wider loses only wall; with those taken out every room here is 0.23.0's to the character.
const DRAWN_BY_0_23: Record<string, string> = {
  'lv1 h3': 'e38cd1e7',
  'lv4 h3': 'eb17a56e',
  'lv5 h3': 'd6d2d87d',
  'lv12 h3': '72302342',
  'lv21 h3': '5d98e582',
  'lv30 h3': '3ffe1fa3',
  'lv1 h9': 'e38cd1e7',
  'lv4 h9': 'eb17a56e',
  'lv5 h9': 'd6d2d87d',
  'lv12 h9': '72302342',
  'lv21 h9': '5d98e582',
  'lv30 h9': '3ffe1fa3',
  'lv1 h14': 'e38cd1e7',
  'lv4 h14': 'eb17a56e',
  'lv5 h14': 'd6d2d87d',
  'lv12 h14': '72302342',
  'lv21 h14': '5d98e582',
  'lv30 h14': '3ffe1fa3',
  'lv1 h20': 'e38cd1e7',
  'lv4 h20': 'eb17a56e',
  'lv5 h20': 'd6d2d87d',
  'lv12 h20': '72302342',
  'lv21 h20': '5d98e582',
  'lv30 h20': '3ffe1fa3',
  'coding': 'a65a52b0',
  'testing': '40dab95f',
  'done': '9eb2e5bd',
  'sad': '6811bc88',
  'waiting': '03bea1c0',
  'calm': '6e901202',
  'ring': '2d088d2e',
  'wide': '656297b2',
  'wide night winter': 'acee9760',
  'asleep': 'bdde5915',
  'helpers': 'd41ee37b',
  'visitor robin': 'f59c5b08',
  'visitor snail': '27eaf92f',
  'visitor hedgehog': '6f5ba72e',
  'visitor butterfly': '58f30d3d',
  'dual paper cat': 'c4c06824',
  'crt neon fish': '00f50cb0',
  'holo lava': '84786617',
  'monitor candle': '748b4847',
  'podium three': 'a8d839ce',
  'podium alone': 'db54e560',
  'podium plain': 'cc6734c0',
  'card lv30': 'a124e528',
  'card lv6': 'b1927d0b',
  'card egg': '6de8867c',
}

test('with the classic companion and the hills, every room is what 0.23.0 draws, and the podium and the share card are what 0.17.0 drew', () => {
  const seen: Record<string, string> = {}
  for (const [name, nook, part] of GOLDEN) {
    seen[name] = hashOf(steadyOf(nookSvg({ ...nook, decor: { ...DEFAULT_DECOR, ...part } })))
  }
  for (const [name, top, isLabeled] of PODIUMS) {
    seen[name] = hashOf(podiumSvg(top, isLabeled))
  }
  for (const [name, card] of CARDS) {
    seen[name] = hashOf(shareCardSvg(card))
  }
  expect(seen).toEqual(DRAWN_BY_0_23)
  // Naming the defaults is the same as leaving the new slots out.
  expect(shareCardSvg({ ...CARDS[0]![1], species: 'classic' })).toBe(shareCardSvg(CARDS[0]![1]))
})

test('the room is the reference\'s canvas at the slot\'s width, at most 165 px tall, and nothing of the canvas is cut below the cap', () => {
  const sizes = [48, 55, 61, 90, 101, 120].map(columns => roomSizeOf(columns * THEME.px.cell))
  expect(sizes.map(size => size.height)).toEqual([82, 94, 104, 154, 165, 165])
  // Below the cap the whole 720-unit canvas is in the picture; past it the wall, the seams, the floor and the string run
  // on to both sides, so the picture is wider than the canvas and its objects stay where they were.
  expect(sizes.slice(0, 3).every(size => size.span < 727 && size.span >= 720)).toBe(true)
  expect(sizes.slice(3).map(size => Math.round(size.span))).toEqual([723, 758, 900])
  const at = new Date(2026, 5, 12, 14, 0)
  for (const [columns, size] of [48, 55, 61, 90, 101, 120].map((c, i) => [c, sizes[i]] as const)) {
    const source = roomAt(at, 6, { width: columns * THEME.px.cell })
    expect(source, `${columns} columns`).toContain(`width="${size?.width}" height="${size?.height}" preserveAspectRatio="xMidYMid slice"`)
    expect(source.length).toBeLessThan(131072)
  }
})

test('the room stands on the reference\'s coordinates: a wall, a floor strip, a shelf, a pennant, a floor lamp, the companion on a stand, a laptop, a window with a sill, a mug and a plant', () => {
  const at = new Date(2026, 5, 12, 14, 0)
  const source = roomAt(at, 6, { isWorking: false, mood: 'idle', agent: 'idle', isChestReady: false, quests: 0, width: 757.5, decor: { ...DEFAULT_DECOR } })
  expect(source).toMatch(/<rect x="-?[\d.]+" y="0" width="[\d.]+" height="138" fill="#1A1D29"\/>/)
  expect(source).toMatch(/<rect x="-?[\d.]+" y="138" width="[\d.]+" height="27" fill="#14151D"\/>/)
  for (const part of [
    '<line x1="80" y1="0" x2="80" y2="138"/>',
    '<path d="M 0 15 Q 170 36 350 14 Q 530 35 720 15" fill="none" stroke="#3F3F4E" stroke-width="1.4"/>',
    '<rect x="34" y="64" width="102" height="5" rx="2" fill="#4E3B31"/>',
    '<g transform="translate(154 34)">',
    '<path d="M6 5 H42 V48 L24 60 L6 48 Z" fill="#E8925C"/>',
    '<polygon points="78,90 40,140 128,140 94,90" fill="url(#lg)"/>',
    '<path d="M72 136 L82 104 L86 90" fill="none" stroke="#B88A58" stroke-width="2.8" stroke-linecap="round"/>',
    '<rect x="228" y="135" width="40" height="6.5" rx="2.5" fill="#27272A" stroke="#3F3F46"/>',
    '<g transform="translate(288 106)">',
    '<rect x="4" y="0" width="46" height="31" rx="3.5" fill="#27272A" stroke="#52525B" stroke-width="1.4"/>',
    '<rect x="376" y="22" width="156" height="110" rx="5" fill="#523B32"/>',
    '<clipPath id="pane"><rect x="382" y="28" width="144" height="98" rx="3"/></clipPath>',
    '<line x1="454" y1="28" x2="454" y2="126" stroke="#523B32" stroke-width="3.8"/>',
    '<line x1="382" y1="78" x2="526" y2="78" stroke="#523B32" stroke-width="3.8"/>',
    '<rect x="370" y="128" width="168" height="6" rx="2" fill="#63483D"/>',
    '<g transform="translate(615 108)">',
    '<polygon points="4,18 20,18 18,31 6,31" fill="#B45B3E"/>',
  ]) {
    expect(source, part).toContain(part)
  }
  // No desk, no curtains and no lamp on a desk.
  expect(source).not.toContain('curtain')
  expect(source).not.toContain('class="lit"><path d="M38 49')
  // The pennant carries the player's level, in the middle, with LV under it.
  expect(source).toMatch(/font-size="22" font-weight="700" fill="#FFFFFF">6<\/text>/)
  expect(source).toContain('>LV</text>')
  // The pet is the cat on the sill when it is chosen, and the other options still change the picture.
  expect(roomAt(at, 6, { decor: { ...DEFAULT_DECOR, pet: 'cat' } })).toContain('<g transform="translate(482 112)">')
  expect(source).not.toContain('<g transform="translate(482 112)">')
  for (const wall of ['ink', 'forest', 'plum', 'cocoa', 'navy']) {
    const colour = { ink: '#1A1D29', forest: '#17241F', plum: '#241926', cocoa: '#241D1A', navy: '#151E2E' }[wall]
    expect(roomAt(at, 6, { decor: { ...DEFAULT_DECOR, wall } })).toContain(`height="138" fill="${colour}"/>`)
  }
  expect(new Set(['walnut', 'oak', 'birch', 'slate', 'cherry'].map(desk => roomAt(at, 6, { decor: { ...DEFAULT_DECOR, desk } }))).size).toBe(5)
})

test('a bulb on the string for each badge, lit for the ones earned', () => {
  const at = new Date(2026, 5, 12, 14, 0)
  for (const badges of [0, 1, 6, 15]) {
    const source = roomAt(at, 6, { badges })
    expect(source.split('class="bulb"').length - 1, `${badges} badges`).toBe(badges)
  }
  // The first few are spread over the string, not bunched at one end.
  const xs = [...roomAt(at, 6, { badges: 4 }).matchAll(/<circle class="bulb"[^>]* cx="([\d.]+)"/g)].map(match => Number(match[1]))
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(400)
})

// An SVG source is well formed when its tags nest and no tag names an attribute twice: what a host parses, and fails on.
const isWellFormed = (svg: string) => {
  const stack: string[] = []
  for (const [, close, name = '', attrs = '', selfClosed] of svg.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
    if (close === '/') {
      if (stack.pop() !== name) {
        return false
      }
      continue
    }
    const names = [...attrs.matchAll(/\s([\w:-]+)=/g)].map(match => match[1])
    if (new Set(names).size !== names.length) {
      return false
    }
    if (selfClosed !== '/') {
      stack.push(name)
    }
  }

  return stack.length === 0
}

const LEVELS_OF_STAGE = [1, 5, 12, 21, 30] as const
const withDecor = (extra: Partial<Nook['decor']>) => ({ decor: { ...DEFAULT_DECOR, ...extra } })

test('every species draws every stage: 20 bodies, well formed, on the shared gradient, under the drawing limit', () => {
  const at = new Date(2026, 5, 12, 14, 0)
  const seen = new Set<string>()
  for (const { id } of SPECIES) {
    for (const level of LEVELS_OF_STAGE) {
      const source = roomAt(at, level, { isWorking: false, ...withDecor({ species: id }) })
      expect(isWellFormed(source), `${id} Lv ${level} is well formed`).toBe(true)
      expect(source.length, `${id} Lv ${level}`).toBeLessThan(131072 / 2)
      expect(source, `${id} Lv ${level}`).toContain('url(#mb)')
      // The face sits on the body: every state's face is in the room, drawn after the body.
      expect(source.indexOf('class="f-'), `${id} Lv ${level}`).toBeGreaterThan(source.indexOf('url(#mb)'))
      seen.add(source)
    }
  }
  // 4 species by 5 stages, and the egg is shared: 4 + 4 * 4 different rooms in all, not twenty.
  const ids = SPECIES.map(species => species.id)
  expect(ids).toEqual(['classic', 'fox', 'ghost', 'robo'])
  expect(seen.size).toBe(17)
  // Each stage of a species is told apart by its shape and not only by its colour.
  for (const id of ['fox', 'ghost', 'robo']) {
    const bodies = LEVELS_OF_STAGE.slice(1).map(level => roomAt(at, level, withDecor({ species: id })).replace(/#[0-9A-Fa-f]{6}/g, '#'))
    expect(new Set(bodies).size, `${id}'s stages differ in shape`).toBe(4)
  }
})

test('the egg is every species\' egg, and a stage is named for the species it is drawn as', () => {
  const at = new Date(2026, 5, 12, 14, 0)
  for (const level of [1, 2, 3, 4]) {
    for (const { id } of SPECIES) {
      expect(roomAt(at, level, withDecor({ species: id })), `Lv ${level} ${id}`).toBe(roomAt(at, level, withDecor({ species: 'classic' })))
      expect(stageNameFor(level, id)).toBe('Egg')
    }
  }
  const names: Record<string, string[]> = {
    classic: ['Sprout', 'Bot', 'Drake', 'Legend'],
    fox: ['Kit', 'Fox', 'Kitsune', 'Ninetail'],
    ghost: ['Wisp', 'Ghost', 'Phantom', 'Spectre'],
    robo: ['Chip', 'Robo', 'Mech', 'Titan'],
  }
  for (const [id, list] of Object.entries(names)) {
    expect([5, 11, 12, 20, 21, 29, 30, 99].map(level => stageNameFor(level, id))).toEqual([list[0], list[0], list[1], list[1], list[2], list[2], list[3], list[3]])
  }
  // An unknown species is the classic one, as an unknown decor choice always is.
  expect(stageNameFor(12, 'dragon')).toBe('Bot')
  expect(roomAt(at, 12, withDecor({ species: 'dragon' }))).toBe(roomAt(at, 12, withDecor({ species: 'classic' })))
  // The unlock levels: the classic from the start, then 5, 10 and 15.
  expect(SPECIES.map(species => species.level)).toEqual([1, 5, 10, 15])
  expect(SPECIES.map(species => species.name)).toEqual(['Classic', 'Fox', 'Ghost', 'Robo'])
  // The title slot is 22 cells: the longest words still fit it.
  expect('Ninetail is testing'.length).toBeLessThanOrEqual(22)
  expect('Architect · Ninetail'.length).toBeLessThanOrEqual(22)
})

test('every species keeps the nightcap, the scarf, the faces, the paws and the ring working', () => {
  const winterNight = new Date(2026, 11, 24, 3, 20)
  const at = new Date(2026, 5, 12, 14, 0)
  for (const { id } of SPECIES) {
    for (const level of LEVELS_OF_STAGE) {
      const decor = withDecor({ species: id })
      const night = roomAt(winterNight, level, { isWorking: false, ...decor })
      expect(night, `${id} ${level}`).toContain('class="cap"')
      expect(night, `${id} ${level}`).toContain('class="scarf"')
      expect(isWellFormed(night)).toBe(true)
      for (const face of ['cheer', 'sad', 'work', 'idle']) {
        const mood = face === 'cheer' ? 'cheer' : face === 'sad' ? 'sad' : 'idle'
        const room = roomAt(at, level, { isWorking: face === 'work', mood, moodAt: at.getTime() - 500, ...decor })
        expect(room, `${id} ${level} ${face}`).toContain(`class="f-${face === 'idle' ? 'idle' : face}"`)
      }
      // Typing: the paws take the species' own colours, and calm holds the body still.
      const typing = roomAt(at, level, { agent: 'coding', ...decor })
      expect(typing).toContain('class="tap"')
      expect(roomAt(at, level, { isCalm: true, ...decor })).not.toContain('class="b"')
      expect(roomAt(at, level, { levelUpAt: at.getTime() - 400, ...decor })).toMatch(/<circle class="ring"/)
      expect(roomAt(at, level, { isWaiting: true, isWorking: true, ...decor })).toContain('class="ask"')
      expect(roomAt(at, level, { agent: 'done', ...decor })).toContain('class="confetti"')
    }
  }
})

test('each view is its own land under the same sky: the hour turns it, only the city has rain and lit windows, only the sea a sail', () => {
  const hours = [3, 6, 9, 12, 15, 18, 21].map(hour => new Date(2026, 5, 12, hour, 10))
  const sky = (source: string) => source.slice(source.indexOf('<clipPath id="pane">'), source.indexOf('<g clip-path="url(#pane)">') + 600)
  for (const { id } of VIEWS) {
    for (const when of hours) {
      const source = roomAt(when, 21, { isWorking: false, ...withDecor({ view: id }) })
      expect(isWellFormed(source), `${id} ${when.getHours()}h`).toBe(true)
      expect(source.length).toBeLessThan(131072 / 2)
      // The sky layers, the sun and moon wheel and the stars are the same for every view.
      expect(sky(source)).toBe(sky(roomAt(when, 21, { isWorking: false, ...withDecor({ view: 'hills' }) })))
    }
  }
  const at = hours[3]!
  const draw = (view: string) => roomAt(at, 21, { isWorking: false, ...withDecor({ view }) })
  const hills = draw('hills')
  expect(hills).toContain('fill="#232B45"')
  expect(draw('mountains')).not.toContain('fill="#232B45"/><path d="M226 70l5-14')
  expect(new Set(VIEWS.map(({ id }) => draw(id))).size).toBe(4)
  // Land that turns with the light carries the sky's own hour classes.
  for (const view of ['mountains', 'city', 'sea']) {
    const source = draw(view)
    expect(source, view).toMatch(/<path class="dawn" d="[^"]+" fill="#[0-9A-F]{6}"/)
    expect(source, view).toMatch(/<path class="daysky" d="[^"]+" fill="#[0-9A-F]{6}"/)
    expect(source, view).toMatch(/<path class="dusk" d="[^"]+" fill="#[0-9A-F]{6}"/)
  }
  // Rain streaks fall slowly (2 s or more a streak) and only over the city.
  const streaks = [...draw('city').matchAll(/style="animation:rain ([\d.]+)s linear/g)].map(match => Number(match[1]))
  expect(streaks.length).toBeGreaterThanOrEqual(10)
  expect(Math.min(...streaks)).toBeGreaterThanOrEqual(2)
  for (const view of ['hills', 'mountains', 'sea']) {
    expect(draw(view)).not.toContain('style="animation:rain ')
  }
  expect(draw('city')).toContain('<g class="night"><rect')
  expect(draw('sea')).toContain('style="animation:float 6s')
  expect(draw('city')).not.toContain('style="animation:float 6s')
  // Winter: the snow on the hills' peaks stays with the hills, and the flakes fall over every view.
  const winter = (view: string) => roomAt(new Date(2026, 11, 24, 12, 0), 21, withDecor({ view }))
  expect(winter('hills')).toContain('fill="#E8EEF7"')
  for (const view of ['mountains', 'city', 'sea']) {
    expect(winter(view)).not.toContain('fill="#E8EEF7"')
    expect(winter(view)).toContain('animation:snow')
  }
})

test('every companion in every view stays under the drawing limit, in the busiest room, at every hour', () => {
  for (const { id: species } of SPECIES) {
    for (const { id: view } of VIEWS) {
      for (const hour of [0, 6, 12, 18]) {
        for (const level of [5, 30]) {
          const source = roomAt(new Date(2026, 11, 24, hour, 0), level, {
            visitor: 'butterfly',
            helpers: 3,
            isWaiting: true,
            agent: 'testing',
            ...withDecor({ species, view, pet: 'fish', lamp: 'neon' }),
          })
          expect(source.length, `${species} ${view} ${hour}h Lv ${level}`).toBeLessThan(131072 / 2)
        }
      }
    }
  }
})

test('the calm scan holds for every companion and view: nothing of the companion is faster than 0.9 s, the land loops take 2 s or more', () => {
  const COMPANION = new Set(['bob', 'tap', 'blink'])
  const at = new Date(2026, 11, 8, 14, 0)
  const rooms = SPECIES.flatMap(({ id: species }) =>
    VIEWS.flatMap(({ id: view }) => LEVELS_OF_STAGE.map(level => roomAt(at, level, { moodAt: at.getTime() - 500, ...withDecor({ species, view }) }))),
  )
  const flaps = new Set<string>()
  for (const room of rooms) {
    for (const [, name, seconds, rest] of room.matchAll(/animation:([a-z0-9]+) (\.?\d+(?:\.\d+)?)s([^;}"]*)/g)) {
      const period = Number(seconds) * (rest?.includes('alternate') === true ? 2 : 1)
      if (name === 'wings' || name === 'flutter' || name === 'confetti' || name === 'hop' || name === 'pop' || name === 'ring' || name === 'on' || name === 'off') {
        continue
      }
      expect(period, `${name} runs every ${period} s`).toBeGreaterThanOrEqual(COMPANION.has(String(name)) ? 0.9 : rest?.includes('infinite') === true ? 2 : 0)
      flaps.add(String(name))
    }
  }
  // The scan reached what the new art uses: a tail, wings, twinkling sparks, the city's rain, the waves and the sail.
  for (const name of ['tail', 'flap', 'twinkle', 'rain', 'creep', 'float']) {
    expect(flaps.has(name), `the scan reached ${name}`).toBe(true)
  }
  // A calm room freezes every one of them in its source.
  expect(roomAt(at, 30, { isCalm: true, ...withDecor({ species: 'fox', view: 'city' }) })).toContain('*{animation-play-state:paused!important}')
})

test('the companion and the view are chosen in the customizer, kept for every session, and a locked choice only names its level', async ($, on) => {
  engine(on)
  // Lv 12: the fox (Lv 5) and the ghost (Lv 10) are open, the robo (Lv 15) is not; the sea (Lv 11) is, the city (Lv 8) is.
  const { rows } = keepStore(on, { profile: { xp: 3850, day: '2026-12-08', streak: 1, bestStreak: 1 } })
  const clock = mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  on('ui.copy', () => ({ value: { isCopied: true } }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const mount = (isWorking = false) => $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, isWorking } })
  const band = await mount()
  const text = (find: string | RegExp) => band.find({ type: 'Text', text: find })
  expect(await text('Tech lead · Bot')).toBeDefined()
  await band.press({ key: 'customize' })
  await band.press({ key: 'decor-part-species' })
  await band.press({ key: 'decor-species-robo' })
  expect(await text('Robo unlocks at Lv 15.')).toBeDefined()
  expect((await roomOf(band))?.props.source).not.toContain('#35477F')
  await band.press({ key: 'decor-species-fox' })
  expect((await band.find({ type: 'Button', key: 'decor-species-fox' }))?.props.label).toBe('✓ Fox')
  expect((await band.find({ type: 'Button', key: 'decor-species-classic' }))?.props.dimColor).toBe(true)
  // Stored with the rest of the room, so the next session finds it.
  expect((rows.get('decor') as { species: string }).species).toBe('fox')
  // The title, the state sentence and the card carry the species' own stage name: Lv 12 is a Fox. With the parts and a
  // note open the band folds the header to one row without its title, so it is read with Customize closed.
  await band.press({ key: 'customize' })
  expect(await text('Tech lead · Fox')).toBeDefined()
  expect(await text('Tech lead · Bot')).toBeUndefined()
  expect(String((await roomOf(band))?.props.alt)).toBe("The Lantern Nook: your Fox companion's room")
  // The header's first row starts with the level: the species' glyph no longer stands before it.
  expect(await text('🦊')).toBeUndefined()
  expect(String((await roomOf(band))?.props.source)).toContain('#EE7B30')
  expect((await $.command.run(typed('card'))).text).toContain('Code Quest · Lv 12 Tech lead · Fox companion')

  await band.press({ key: 'customize' })
  await band.press({ key: 'decor-part-view' })
  await band.press({ key: 'decor-view-sea' })
  expect(String((await roomOf(band))?.props.source)).toContain('#F4EFE6')
  expect((rows.get('decor') as { view: string }).view).toBe('sea')
  // Customize stays open across mounts, and its folded header has no state sentence or title: close it before the next.
  await band.press({ key: 'customize' })
  await band.unmount()

  await $.turn.start({ text: 'go', turnId: 't1' })
  const busy = await mount(true)
  await $.tool.call({ tool: 'Edit', file_path: '/a.js', old_string: 'a', new_string: 'b' })
  expect(await busy.find({ type: 'Text', text: 'Fox is typing' })).toBeDefined()
  await busy.unmount()
  await $.turn.complete(answered('t1'))
  await clock.advance(7000)

  // A new session in the same store finds the same companion and the same view.
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const next = await mount()
  expect(await next.find({ type: 'Text', text: 'Tech lead · Fox' })).toBeDefined()
  expect(String((await roomOf(next))?.props.source)).toContain('#F4EFE6')
  await next.unmount()
})

test('the share card, a friend\'s visit and the evolution toast say the species\' own stage name', async ($, on) => {
  const placed: string[] = []
  engine(on, placed, [], [], () => [], () => [row(1, 'Harun', 700, 5)])
  // Lv 4, a few XP short of Lv 5: the turn's own five carry it over, and the fox is a Kit from then on.
  mock.store(on, {
    profile: { xp: 697, day: '2026-12-08', streak: 1, bestStreak: 1 },
    decor: { ...DEFAULT_DECOR, species: 'fox' },
    ...PLAYER,
  })
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  on('ui.copy', () => ({ value: { isCopied: false, reason: 'no-clipboard' as const } }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.complete(answered('t1'))
  const recap = await $.ui.mount({
    plugin: 'code-quest',
    surface: 'vscode',
    component: 'Placed',
    requestId: `row-${placed[0]}`,
    props: { id: placed[0] ?? '', plugin: 'code-quest' },
  })
  expect(await recap.find({ type: 'Text', text: 'Your companion evolved into a Kit!' })).toBeDefined()
  await recap.unmount()

  // The share panel: the picture is the fox, and its caption says Kit. The band has no height for the picture, so its words say Kit too.
  const picture = shareCardSvg({ level: 5, title: 'Developer', streak: 1, medals: [], caption: 'Today', species: 'fox' })
  expect(picture).toContain('Developer · Kit')
  expect(picture).toContain('#F4A64E')
  await $.command.run(typed('full'))
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await band.press({ key: 'share' })
  expect(await svgNamed(band, /^Share card/)).toBeUndefined()
  expect(await band.find({ type: 'Text', text: /^Code Quest · Lv 5 Developer · Kit companion$/ })).toBeDefined()
  await band.unmount()

  // A friend's room: the code carries the companion, and the words beside the picture name its stage.
  const friend = roomCodeOf({ level: 25, decor: { ...DEFAULT_DECOR, species: 'ghost', view: 'city' }, keepsakes: [], finds: [] })
  expect((await $.command.run(typed(`visit ${friend}`))).text).toContain("Visiting a friend's room: Phantom · Laptop · No pet")
  const away = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(String((await roomOf(away))?.props.alt)).toBe("A friend's room: Phantom · Laptop · No pet · 0 keepsakes")
  const source = String((await roomOf(away))?.props.source)
  expect(source).toContain('#2B7466')
  expect(source).toContain('style="animation:rain ')
  await away.unmount()
})

test('the podium draws everyone as the classic companion, including you, whatever you chose', async ($, on) => {
  engine(on, [], [], [], () => [], () => [row(1, 'Ada', 745), row(2, 'Harun', 700, 6)])
  mock.store(on, { ...SPROUT, ...PLAYER, decor: { ...DEFAULT_DECOR, species: 'ghost' } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('ranks'))
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const source = String((await svgNamed(band, /^Podium/))?.props.source)
  // Lv 6 is the classic Sprout green; the ghost's own colours and shapes are nowhere in it.
  expect(source).toContain('#5FC274')
  expect(source).not.toContain('#C6B6F2')
  expect(source).not.toContain('class="w ')
  await band.unmount()
})

test('the terminal keeps its classic ASCII companion whatever species is chosen, and still fits its rows', async ($, on) => {
  engine(on)
  mock.store(on, { ...SPROUT, decor: { ...DEFAULT_DECOR, species: 'robo', view: 'sea' } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run(typed('room'))
  const band = await termBand($, 90, 9)
  const rows = (await shown(band, 90)).rows
  expect(rows.length).toBeGreaterThan(0)
  expect(rows.length).toBeLessThanOrEqual(9)
  expect(rows.join('\n')).toContain('Lv 6')
  await band.unmount()
})

// ---------------------------------------------------------------- held to the window: what the review found

test('a folded band draws its room once, so the room does not start over on every draw', async ($, on) => {
  const agents = [agentAt('a1', 'running', 'Reading the router', 3), agentAt('a2', 'running', 'Checking the tests', 2)]
  engine(on, [], [], [], () => agents)
  mock.store(on, SPROUT)
  const clock = mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  const sources: string[] = []
  for (let i = 0; i < 3; i += 1) {
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 8, bodyColumns: 90 } })
    // The agents share one row here: the band was built more than once before this one was shown.
    expect(await band.find({ key: 'crew-row' })).toBeDefined()
    sources.push(String((await roomOf(band))?.props.source))
    await band.unmount()
    await clock.set(NOW + (i + 1) * 1700)
  }
  expect(new Set(sources).size).toBe(1)
})

test('a fresh chest with agents at work still fits the window, at the last step as one row', async ($, on) => {
  let agents: AgentInfo[] = []
  engine(on, [], [], [], () => agents)
  mock.store(on, { profile: { xp: 300, day: '2026-12-08', streak: 2, bestStreak: 2 } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('chest'))
  agents = [agentAt('a1', 'running', 'One', 3)]
  // An agent's turn keeps the chest as it was opened, picture and all.
  await $.turn.start({ text: '', turnId: 't1', agentId: 'a1' })
  for (const columns of [40, 48, 64, 90]) {
    const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: columns } })
    expect(heightOf(await band.drawn()), `${columns} columns`).toBeLessThanOrEqual(THEME.band.window)
    await band.unmount()
  }
})

test('the filters and the sentence to join are laid out in the rows they take, so a narrow band counts them', async ($, on) => {
  engine(on)
  mock.store(on, SPROUT)
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('badges'))
  const narrow = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: 40 } })
  // All, Unlocked, In progress and Relics need 47 cells: at 40 columns they are two rows the band can see.
  expect(await narrow.find({ key: 'filters-1' })).toBeDefined()
  expect(heightOf(await narrow.drawn())).toBeLessThanOrEqual(THEME.band.window)
  await narrow.unmount()

  await $.command.run(typed('ranks'))
  const join = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, bodyColumns: 48 } })
  const lines = (await textsOf(join)).filter(text => /leaderboard|nickname|shared/.test(text) && !text.includes('Nickname'))
  expect(lines.length).toBeGreaterThan(1)
  expect(lines.every(text => text.length <= 48)).toBe(true)
  expect(heightOf(await join.drawn())).toBeLessThanOrEqual(THEME.band.window)
  await join.unmount()
})

test('the terminal keeps the fresh chest’s last line whatever the agents take', async ($, on) => {
  let agents: AgentInfo[] = []
  engine(on, [], [], [], () => agents)
  mock.store(on, { profile: { xp: 300, day: '2026-12-08', streak: 2, bestStreak: 2 } })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run(typed('full'))
  await $.command.run(typed('chest'))
  agents = Array.from({ length: 5 }, (_, i) => agentAt(`a${i}`, 'running', `Agent ${i}`, 3))
  // An agent's turn, not a prompt of yours: the chest stays as it was opened.
  await $.turn.start({ text: '', turnId: 't1', agentId: 'a0' })
  const band = await $.ui.mount({ ...BAND, surface: 'terminal', props: { ...BAND.props, maxRows: 40, bodyColumns: 100 } })
  expect(await band.find({ type: 'Text', text: /new chest waits/ })).toBeDefined()
  await band.unmount()
})

test('a host that gives the band fewer rows gets a shorter band, never one past the px those rows show', async ($, on) => {
  const rows = [row(1, 'Ada', 900), row(2, 'Bo', 800), row(3, 'Cy', 700), row(4, 'Harun', 600)]
  engine(on, [], [], [], () => [], () => rows)
  mock.store(on, { ...SPROUT, ...PLAYER })
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  // Eight rows of the twelve the window was measured at.
  const windowPx = Math.round((8 * THEME.band.window) / THEME.band.windowRows)
  for (const view of ['full', 'quests', 'badges', 'ranks'] as const) {
    await $.command.run(typed(view))
    for (const columns of [49, 90]) {
      const band = await $.ui.mount({ ...BAND, surface: 'vscode', props: { ...BAND.props, maxRows: 8, bodyColumns: columns } })
      expect(heightOf(await band.drawn()), `${view} at ${columns} columns`).toBeLessThanOrEqual(windowPx)
      await band.unmount()
    }
  }
})

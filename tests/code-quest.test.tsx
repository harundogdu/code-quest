import { expect, mock, test } from 'claude-code/testing'
import type { AgentInfo, On } from 'claude-code'

import {
  DEFAULT_DECOR,
  FINDS,
  SIGHTINGS,
  chestSvg,
  keepsakesOf,
  moonPhase,
  nookSvg,
  podiumSvg,
  readRoomCode,
  roomCodeOf,
  sightingsAt,
  skyEventOf,
  skyShownAt,
  visitorOf,
} from '../hooks/art'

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
const engine = (on: On, placed: string[] = [], sent: Sent[] = [], toasts: string[] = [], agents: () => AgentInfo[] = () => []) => {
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
      return reply({
        period: 'week',
        rows: [
          { rank: 1, name: 'Ayşe', level: 9, xp: 900, streak: 4, badges: 7 },
          { rank: 2, name: 'Harun', level: 2, xp: 120, streak: 1, badges: 3 },
        ],
        me: { rank: 2, name: 'Harun', level: 2, xp: 120, streak: 1, badges: 3 },
      })
    }

    return reply({ ok: true })
  })
}

const answered = (turnId: string) =>
  ({ answer: 'done', durationMs: 1000, isAborted: false, turnId, reason: 'answer' }) as const

// The person typing the command in the editor's prompt box.
const typed = (args: string) =>
  ({ command: 'quest', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 90 } }) as const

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

  // 22 + 17 for the commit and the test, 4 for the edit, 5 for the turn, 3 badges of 25: 123 XP.
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect((await band.find({ type: 'Text', text: /^Lv 2$/ }))?.text).toBe('Lv 2')
  expect(await band.find({ type: 'Text', text: /^23\/150 to Lv 3$/ })).toBeDefined()
  expect(await band.find({ type: 'Svg' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /1-day streak/ })).toBeDefined()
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
  expect(summary.text).toContain('123 XP in total')
  expect(summary.isTextDisplayOnly).toBe(true)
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
  expect(await band.find({ type: 'Text', text: /combo 4/ })).toBeDefined()

  const errored = await $.tool.call({ tool: 'Bash', command: 'yarn test' })
  expect(errored).toMatchObject(failed)
  const denied = await $.tool.call({ tool: 'Read', file_path: '/x' })
  expect(denied.deny).toBe('no access')

  expect(await band.find({ type: 'Text', text: /combo/ })).toBeUndefined()
  // The companion looks sad after the error.
  expect((await band.find({ type: 'Svg' }))?.text ?? '').toBeDefined()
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

test('a v1 profile survives, and a fifth day in a row after midnight earns its badges', async ($, on) => {
  engine(on)
  // What v0.1 stored: no today, quests or chest fields.
  mock.store(on, {
    profile: { xp: 40, day: '2026-12-07', todayXp: 40, streak: 4, bestStreak: 4, bestCombo: 0, counts: { turns: 7 }, badges: ['first-step'] },
  })
  mock.clock(on, { now: new Date(2026, 11, 8, 2, 30).getTime() })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const before = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await before.find({ type: 'Text', text: /4-day streak/ })).toBeDefined()
  await before.unmount()

  await $.turn.start({ text: 'late shift', turnId: 't1' })
  await $.turn.complete(answered('t1'))

  const summary = await $.command.run(typed(''))
  expect(summary.text).toContain('Streak: 5 days')
  expect(summary.text).toContain('- 🏆 First step')
  expect(summary.text).toContain('- 🏆 Night owl')
  expect(summary.text).toContain('- 🏆 Five in a row')
  // 40 kept, 5 for the turn, two badges of 25.
  expect(summary.text).toContain('95 XP in total')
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
  for (const verb of ['', 'quests', 'badges', 'ranks', 'room', 'chest'] as const) {
    if (verb !== '') {
      await $.command.run(typed(verb))
    }
    for (const surface of SURFACES) {
      const band = await $.ui.mount({ ...BAND, surface })
      // drawn() rejects when the surface refuses the tree.
      expect(await band.drawn()).toMatchObject({ type: 'Box' })
      expect((await band.find({ type: 'Text', text: /^Lv 1$/ }))?.text).toBe('Lv 1')
      await band.unmount()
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
  expect(await open.findAll({ type: 'Text', text: 'ready' })).toHaveLength(3)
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
  const podium = await ranks.find({ type: 'Svg' })
  expect(String(podium?.props.source)).toContain('>Ayşe</text>')
  expect(String(podium?.props.alt)).toContain('Ayşe')
  expect(await ranks.find({ type: 'Text', text: /you: Harun/ })).toBeDefined()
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

  await $.command.run(typed('room'))
  const room = await $.ui.mount({ ...BAND, surface: 'vscode' })
  await room.press({ key: 'decor-part-mug' })
  await room.press({ key: 'decor-mug-tea' })
  // The retro CRT opens at Lv 7: pressing it names the level and leaves the laptop on the desk.
  await room.press({ key: 'decor-part-computer' })
  await room.press({ key: 'decor-computer-crt' })
  await room.unmount()

  const after = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const drawn = JSON.stringify(await after.drawn())
  expect(drawn).toContain('B5482A')
  expect(drawn).toContain('Retro CRT unlocks at Lv 7.')
  expect(drawn).toContain('✓ Laptop')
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
  await $.command.run(typed('room'))
  const room = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(JSON.stringify(await room.drawn())).not.toContain('Plum · Lv')
  await room.press({ key: 'decor-part-computer' })
  expect((await room.find({ type: 'Button', key: 'decor-computer-monitor' }))?.props.label).toBe('Monitor · Lv 4')
  await room.press({ key: 'decor-part-pet' })
  expect((await room.find({ type: 'Button', key: 'decor-pet-none' }))?.props.label).toBe('✓ No pet')
  expect((await room.find({ type: 'Button', key: 'decor-pet-fish' }))?.props.label).toBe('Goldfish · Lv 3')
  await room.unmount()
})

// The room as the art draws it, at a given moment: the busiest room unless told otherwise.
const roomAt = (when: Date, level = 31) =>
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

test('the badge wall shows what was earned, the three closest, and a count of the rest', async ($, on) => {
  engine(on)
  mock.store(on, {
    profile: { xp: 300, day: '2026-12-08', streak: 1, bestStreak: 1, badges: ['first-step', 'green-light', 'flow-25'], counts: { tests: 20 } },
  })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.command.run(typed('badges'))
  const wall = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const drawn = JSON.stringify(await wall.drawn())
  expect(drawn).toContain('First step')
  expect(drawn).toContain('+9')
  expect(drawn).not.toContain('Quest master')
  // How far along each of the closest is, on the wall itself.
  expect(drawn).toContain('20/50')
  expect(drawn).not.toContain('Next: ')
  // VS Code may show the first frame and stop there: a medal that fades in from nothing would stay invisible.
  expect(drawn).toContain('@keyframes in{from{transform:scale(.8)}}')
  expect(drawn).not.toMatch(/\.m\{[^}]*both/)
  await wall.unmount()
})

test('a missed day spends a banked rest day and the streak goes on, said once', async ($, on) => {
  const toasts: string[] = []
  engine(on, [], [], toasts)
  // Last worked on the 6th; the 7th was missed.
  mock.store(on, { profile: { xp: 300, day: '2026-12-06', streak: 4, bestStreak: 4, rests: 1, badges: ['first-step'] } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const before = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await before.find({ type: 'Text', text: /4-day streak/ })).toBeDefined()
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

test('a gap longer than the rest days starts the streak again and keeps them', async ($, on) => {
  const toasts: string[] = []
  engine(on, [], [], toasts)
  // The 5th, 6th and 7th were missed, and only two rest days are banked.
  mock.store(on, { profile: { xp: 300, day: '2026-12-04', streak: 9, bestStreak: 9, rests: 2 } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const before = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await before.find({ type: 'Text', text: /streak/ })).toBeUndefined()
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
  expect(room.split('scale(.67)').length - 1).toBe(3)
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

  agents = [
    agentAt('a1', 'running', '\nReading the router\nthen the tests', 3),
    { ...agentAt('a2', 'waiting', '', 2), type: 'general-purpose' },
    agentAt('a3', 'running', 'Third', 1),
    agentAt('a4', 'running', 'Fourth', 1),
    agentAt('a0', 'completed', 'Earlier', 9),
  ]
  await $.turn.start({ text: '', turnId: 's1', agentId: 'a1' })
  expect(await band.find({ type: 'Text', text: 'Reading the router' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: '3m' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: 'waiting · task a2' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: '+1 more at work · 1 done' })).toBeDefined()
  const busy = await band.find({ type: 'Svg' })
  expect(String(busy?.props.source).split('class="helper"').length - 1).toBe(3)

  // The minutes move while they work.
  await clock.advance(60_000)
  expect(await band.find({ type: 'Text', text: '4m' })).toBeDefined()

  agents = agents.map(agent => ({ ...agent, status: 'completed' as const, taskStatus: 'completed' as const }))
  await $.turn.complete({ ...answered('s1'), agentId: 'a1' })
  expect(await band.find({ type: 'Text', text: 'Reading the router' })).toBeUndefined()
  const calm = await band.find({ type: 'Svg' })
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
  expect(await band.find({ type: 'Text', text: /^Keepsakes [12]\/10/ })).toBeDefined()
  await band.unmount()
})

test('a room code holds the stage, the decor and the shelf, and refuses anything else', () => {
  const room = { level: 23, decor: { ...DEFAULT_DECOR, computer: 'dual', pet: 'cat', wall: 'plum' }, keepsakes: ['vial', 'moon'] as const, finds: ['duck', 'egg'] as const }
  const code = roomCodeOf({ ...room, keepsakes: [...room.keepsakes], finds: [...room.finds] })
  expect(code).toMatch(/^cq1[0-9a-z]{12}$/)
  // The stage, not the level: 23 reads back as the Drake's first level.
  expect(readRoomCode(`  ${code.toUpperCase()} `)).toEqual({ level: 21, decor: room.decor, keepsakes: ['vial', 'moon'], finds: ['duck', 'egg'] })
  expect(readRoomCode('cq2abcdefghijkl')).toBe('newer')
  expect(readRoomCode('hello')).toBeNull()
  expect(readRoomCode(`${code}0`)).toBeNull()
  expect(readRoomCode('cq1zzzzzzzzzzzz')).toBeNull()
  expect(readRoomCode('cq1<img src=x>')).toBeNull()
  expect(readRoomCode('cq1' + '0'.repeat(5000))).toBeNull()
})

test('visiting a friend shows their room for this session only, and the next prompt brings you home', async ($, on) => {
  engine(on)
  // A surface with no clipboard: the code is still printed.
  on('ui.copy', () => ({ value: { isCopied: false, reason: 'no-clipboard' as const } }))
  mock.store(on, { profile: { xp: 300, day: '2026-12-08', streak: 2, bestStreak: 2, badges: ['night-owl'] }, decor: { ...DEFAULT_DECOR, pet: 'fish' } })
  mock.clock(on, { now: NOW })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const mine = /Your room code: (cq1[0-9a-z]{12})/.exec((await $.command.run(typed('room code'))).text ?? '')?.[1]
  expect(mine).toBeDefined()
  await $.command.run(typed('room'))
  const band = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await band.find({ type: 'Button', key: 'decor-part-wall' })).toBeDefined()

  const friend = roomCodeOf({ level: 25, decor: { ...DEFAULT_DECOR, computer: 'holo', pet: 'cat' }, keepsakes: ['moon'], finds: ['egg'] })
  expect((await $.command.run(typed(`visit ${friend}`))).text).toContain("Visiting a friend's room: Drake · Holo panel · Cat · 2 keepsakes")
  expect(await band.find({ type: 'Text', text: /^Visiting a friend's room/ })).toBeDefined()
  expect(await band.find({ type: 'Button', key: 'decor-part-wall' })).toBeUndefined()
  const away = await band.find({ type: 'Svg' })
  expect(String(away?.props.alt)).toContain("A friend's room")

  await band.press({ key: 'back-home' })
  expect(await band.find({ type: 'Text', text: /^Visiting/ })).toBeUndefined()
  expect(String((await band.find({ type: 'Svg' }))?.props.alt)).toContain('The Lantern Nook')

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
  expect(String((await band.find({ type: 'Svg' }))?.props.source)).toMatch(/class="(visitor|creep|hover)"/)
  await band.unmount()
})

test('the band opens the way it was left: the summary or the picture, and the terminal has no picture', async ($, on) => {
  engine(on)
  mock.store(on, { profile: { xp: 300, day: '2026-12-08', streak: 1, bestStreak: 1 }, look: 'summary' })
  mock.clock(on, { now: new Date(2026, 11, 8, 10, 0).getTime() })

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  const summary = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await summary.find({ type: 'Svg' })).toBeUndefined()
  expect((await summary.find({ type: 'Button', key: 'view-toggle' }))?.props.label).toBe('Picture')
  await summary.press({ key: 'view-toggle' })
  await summary.unmount()

  // A new session reads the choice back from the store: had the press not saved it, this would be the summary again.
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })

  const picture = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const strip = await picture.find({ type: 'Svg' })
  expect(strip?.props.height).toBe(112)
  expect(String(strip?.props.source)).toContain('viewBox="-400 0 1200 96" width="1400" height="112" preserveAspectRatio="xMidYMid slice"')
  // The face on now is drawn at rest too, so a held frame never shows a faceless companion.
  expect(String(strip?.props.source)).toMatch(/\.f-idle\{opacity:1;/)
  // An open tab takes the strip's place, and closing it brings the room back.
  await picture.press({ key: 'tab-quests' })
  expect(await picture.find({ type: 'Svg' })).toBeUndefined()
  await picture.press({ key: 'tab-quests' })
  expect(await picture.find({ type: 'Svg' })).toBeDefined()
  expect((await picture.find({ type: 'Button', key: 'view-toggle' }))?.props.label).toBe('Summary')
  await picture.unmount()

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await terminal.find({ type: 'Text', text: /^Lv 3$/ })).toBeDefined()
  expect(await terminal.find({ type: 'Button', key: 'view-toggle' })).toBeUndefined()
  await terminal.unmount()
})

test('the podium draws each name as text, and an empty step when fewer than three play', () => {
  const svg = podiumSvg([{ name: '<b>Tom & Jerry</b>', level: 3, xp: 120, isMe: false }])
  expect(svg).toContain('&lt;b&gt;Tom &amp; Je…')
  expect(svg).not.toContain('<b>')
  expect(svg.match(/stroke-dasharray="3 3"/g)?.length).toBe(2)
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
  expect(String((await band.find({ type: 'Svg' }))?.props.source)).toContain('class="ask"')

  // A read that finishes meanwhile is not the call the person is answering.
  await $.tool.call({ tool: 'Read', file_path: '/a.js' })
  expect(await band.find({ type: 'Text', text: 'Claude needs your OK to use Bash' })).toBeDefined()

  await $.tool.call({ tool: 'Bash', command: 'rm -rf build' })
  expect(await band.find({ type: 'Text', text: /needs your OK/ })).toBeUndefined()
  expect(String((await band.find({ type: 'Svg' }))?.props.source)).not.toContain('class="ask"')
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

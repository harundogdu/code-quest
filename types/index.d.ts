export type Counts = {
  turns: number
  tools: number
  edits: number
  tests: number
  commits: number
  pushes: number
  prs: number
  builds: number
}

export type Profile = {
  xp: number
  day: string
  todayXp: number
  streak: number
  bestStreak: number
  bestCombo: number
  counts: Counts
  badges: string[]
  today: Counts
  todayCombo: number
  claimed: string[]
  chestDay: string
  chests: number
  // Rest days banked by claiming all three quests in a day, at most two; a missed day spends one.
  rests: number
  // The day the streak last spent rest days, and how many it spent.
  restedOn: string
  restsSpent: number
  // The last day with saved work: a finished turn or a call that ran. The streak counts these days; `day` is the day
  // the counters belong to, which the chest or a claim alone also starts.
  workDay: string
}

export type Gain = { xp: number; counts: Partial<Counts>; badges: string[]; bestCombo: number }

export type TurnTally = { xp: number; edits: number; badges: string[]; levelUp: number }

export type Mood = 'idle' | 'cheer' | 'sad'

export type Live = {
  combo: number
  hadRedTest: boolean
  pending: Gain
  turn: TurnTally
  mood: Mood
  moodAt: number
  activeAt: number
}

export type Game = { profile: Profile; live: Live }

export type Recap = { xp: number; levelUp: number; badges: string[]; chest: number }

/** `'none'` is the Room tab while the band is Full, and no tab in Room and 1-Line. */
export type Tab = 'none' | 'quests' | 'badges' | 'ranks' | 'chest' | 'room'

/** How tall the band is: header, tabs and room; header and room alone; or one row. */
export type Collapse = 'full' | 'room' | 'line'

/** @deprecated Only read to carry an older choice over: `summary` reads as `line`, `picture` as `full`. */
export type Look = 'picture' | 'summary'

/** What the agent is at, from its tool calls: an edit tool is coding, a test command is testing; a turn's end clears it. */
export type AgentWork = 'idle' | 'coding' | 'testing'

/** Which badges the Badges tab shows: every one, the earned, the ones with a count under way, or the keepsakes. */
export type BadgeFilter = 'all' | 'unlocked' | 'progress' | 'relics'

export type Period = 'week' | 'all'

export type BoardRow = { rank: number; name: string; level: number; xp: number; streak: number; badges: number }

export type Board = { period: Period; rows: BoardRow[]; me: BoardRow | null; at: number; error: string }

export type Seat = { id: string; name: string }

// One agent at work as the band shows it: what changes on screen, and nothing else.
export type CrewRow = { id: string; type: string; label: string; isRunning: boolean; minutes: number }

export type Crew = { rows: CrewRow[]; done: number; stopped: number }

export type Decor = { species: string; wall: string; desk: string; computer: string; lamp: string; mug: string; plant: string; pet: string; view: string }

declare module 'claude-code' {
  interface PluginState {
    'code-quest': {
      game: Shaped<Game>
      word: string
      isHidden: boolean
      tab: Tab
      collapse: Collapse
      isCtxShown: boolean
      /** `/quest calm`: the room's loops are paused and the companion keeps still. */
      isCalm: boolean
      /** The Room tab's part and choice rows are open, for this session only. */
      isCustomizing: boolean
      /** The Badges tab's filter, for this session only. */
      badgeFilter: BadgeFilter
      /** The share panel replaces the tab body, for this session only. */
      isSharing: boolean
      agentWork: AgentWork
      /** When the last answered turn ended, in `$.clock.now()`'s milliseconds; 0 before one has. */
      doneAt: number
      /** When the level last went up, for the ring of light in the room; 0 before one has. */
      levelUpAt: number
      chestWin: number
      chestFind: string
      isChestFresh: boolean
      finds: string[]
      sightings: string[]
      seat: Seat | null
      board: Board | null
      note: string
      decor: Decor
      /** Which part of the room the picker changes: a key of Decor. */
      decorSlot: string
      /** The room panel's field for a friend's code is open. */
      isVisitOpen: boolean
      visiting: string
      /** The tool whose question or permission prompt waits on the person; '' when nothing does. */
      waitingOn: string
      tick: number
      crew: Crew
      recaps: StateFamily<Recap>
    }
  }
}

// The rooms 0.17.0 drew: a fixed set of states, each hashed. With the default companion and view the art must
// still produce these exact strings, so a new species or view can never alter an existing room.
import { keepsakesOf } from '../hooks/art'
import type { Nook, Podium, ShareCard } from '../hooks/art'

// What a room looks like with the two things the time zone moves taken out: the loops' delays (the wall clock's phase
// at that moment) and the moon (its phase at that instant). Everything else, hour, date and winter included, is built
// from the local fields the rooms are made at, so it is the same in every zone.
export const steadyOf = (svg: string) =>
  svg.replace(/-?\d+\.\d\ds/g, '0s').replace(/<radialGradient id="mh">[\s\S]*?fill="#FFEFB8"\/>(?:<\/g>)?/, '[moon]')

// FNV-1a: small, and enough to tell two long strings apart.
export const hashOf = (text: string) => {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  }

  return (hash >>> 0).toString(16).padStart(8, '0')
}

const at = (month: number, date: number, hour: number) => new Date(2026, month, date, hour, 17, 30).getTime()

const base = (now: number, extra: Partial<Nook> = {}): Omit<Nook, 'decor'> => ({
  level: 12,
  now,
  isWorking: false,
  mood: 'idle',
  moodAt: 0,
  activeAt: now,
  tier: 3,
  keepsakes: keepsakesOf(['first-commit', 'night-owl']),
  isChestReady: false,
  badges: 4,
  quests: 1,
  finds: ['duck', 'globe'],
  helpers: 0,
  visitor: null,
  ...extra,
})

type Part = Record<string, string>

// Every state is `[name, nook without decor, decor choices that existed in 0.17.0]`.
export const GOLDEN: ReadonlyArray<readonly [string, Omit<Nook, 'decor'>, Part]> = [
  ...[3, 9, 14, 20].flatMap(hour =>
    [1, 4, 5, 12, 21, 30].map((level): readonly [string, Omit<Nook, 'decor'>, Part] => [`lv${level} h${hour}`, base(at(5, 12, hour), { level }), {}]),
  ),
  ['coding', base(at(5, 12, 14), { isWorking: true, agent: 'coding' }), {}],
  ['testing', base(at(5, 12, 14), { isWorking: true, agent: 'testing', level: 21 }), {}],
  ['done', base(at(5, 12, 14), { mood: 'cheer', moodAt: at(5, 12, 14) - 500, agent: 'done', level: 30 }), {}],
  ['sad', base(at(5, 12, 14), { mood: 'sad', moodAt: at(5, 12, 14) - 500 }), {}],
  ['waiting', base(at(5, 12, 14), { isWorking: true, isWaiting: true, level: 5 }), {}],
  ['calm', base(at(5, 12, 14), { isCalm: true, level: 21 }), {}],
  ['ring', base(at(5, 12, 14), { levelUpAt: at(5, 12, 14) - 400, level: 5 }), {}],
  ['wide', base(at(5, 12, 14), { isWide: true, level: 21 }), {}],
  ['wide night winter', base(at(11, 15, 23), { isWide: true, level: 30, helpers: 3, isChestReady: true }), {}],
  ['asleep', base(at(5, 12, 14), { activeAt: at(5, 12, 14) - 20 * 60 * 1000, level: 12 }), {}],
  ['helpers', base(at(5, 12, 14), { helpers: 2, tier: 14, level: 4 }), {}],
  ...(['robin', 'snail', 'hedgehog', 'butterfly'] as const).map((visitor): readonly [string, Omit<Nook, 'decor'>, Part] => [
    `visitor ${visitor}`,
    base(at(5, 12, 14), { visitor }),
    {},
  ]),
  ['dual paper cat', base(at(5, 12, 20), { level: 21 }), { computer: 'dual', lamp: 'paper', pet: 'cat', plant: 'monstera', wall: 'plum' }],
  ['crt neon fish', base(at(5, 12, 9), { level: 12 }), { computer: 'crt', lamp: 'neon', pet: 'fish', mug: 'boba', desk: 'cherry', plant: 'bonsai' }],
  ['holo lava', base(at(5, 12, 14), { level: 30, isWorking: true }), { computer: 'holo', lamp: 'lava', mug: 'tea', plant: 'cactus', wall: 'navy' }],
  ['monitor candle', base(at(5, 12, 14), { level: 5 }), { computer: 'monitor', lamp: 'candle', mug: 'cocoa', plant: 'succulent', wall: 'forest', desk: 'slate' }],
]

// The podium everyone is drawn on: other players' companions are not known, so it is the classic art whatever you chose.
export const PODIUMS: ReadonlyArray<readonly [string, readonly Podium[], boolean]> = [
  [
    'podium three',
    [
      { name: 'Ada', level: 9, xp: 900, isMe: false, tint: '#6FB7E8' },
      { name: 'Harun', level: 6, xp: 700, isMe: true },
      { name: 'Kerem', level: 21, xp: 620, isMe: false, tint: '#7BC47F' },
    ],
    true,
  ],
  ['podium alone', [{ name: 'Harun', level: 30, xp: 99999, isMe: true }], true],
  ['podium plain', [{ name: 'Ada', level: 2, xp: 120, isMe: false, tint: '#C58AE0' }], false],
]

export const CARDS: ReadonlyArray<readonly [string, ShareCard]> = [
  ['card lv30', { level: 30, title: 'Legend', streak: 12, medals: [{ id: 'first-step', name: 'First step' }, { id: 'night-owl', name: 'Night owl' }], caption: 'Today: +120 XP · 3/3 quests' }],
  ['card lv6', { level: 6, title: 'Developer', streak: 0, medals: [], caption: 'Today: +0 XP · 0/3 quests' }],
  ['card egg', { level: 3, title: 'Junior', streak: 3, medals: [{ id: 'quest-master', name: 'Quest master' }], caption: 'Today: +60 XP · 1/3 quests' }],
]

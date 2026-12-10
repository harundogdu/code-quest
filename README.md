# Code Quest

A cozy little room above your Claude Code prompt. You earn XP for the work you already do: turns, edits, green
tests, commits, pushes, PRs and builds. Your companion grows as you level up. There are daily quests, rest days that
carry your streak over a missed day, a badge wall, a daily chest with keepsakes to collect, and a sky outside the
window that everyone shares. While Claude runs agents, you can watch them at work under the room. A leaderboard is
there if you want to compare with friends.

![Four Code Quest rooms at different hours and levels](docs/preview.png)

Try it in your browser first: [harundogdu.github.io/code-quest](https://harundogdu.github.io/code-quest/).

## Install

At the prompt of a terminal session:

```
/plugin install code-quest --marketplace harundogdu/code-quest
```

Answer `y` to add the marketplace, then press Enter to pick the user scope so it runs in every session.

From a shell:

```
claude plugin install code-quest --marketplace harundogdu/code-quest
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with
`harundogdu/code-quest`, then Add plugin.

Built and tested on Claude Code 2.1.337. It draws in the terminal, in VS Code and in the desktop app.

## Update

```
claude plugin update code-quest
```

Then run `/reload-plugins` in every open session, or start new ones. A session left on the old version can undo
what the new one saved.

## What you get

- **The band.** Above the prompt, a header that wraps into rows to fit the panel and leaves nothing out: your level and
  title, your streak and combo, the context pill when it is on, the share button and the height switch (Full, Room,
  1-Line), then an XP bar stretched over the rest of the row with its figure (`232/350 to Lv 7`) and what the agent is
  doing (Idle, Working, Coding, Testing, Done, or Waiting while a prompt waits on you). The one thing waiting to be
  taken, Open chest or Claim when a quest is finished, sits at the end of the switch's row. In a panel about 100
  columns wide or more (more while a chest or a Claim button is waiting) the title shares a row with the pills and the
  switch; narrower, they take a row of their own, or two below about 70 columns, and under 40 columns the three
  labels shrink to ▣ ▭ ▬. In the desktop app and VS Code it comes in three heights, chosen
  with the switch or with a command, and it opens the way you left it:
  - **Full** is the header, the tabs (Room, Quests, Badges, Ranks) and the open tab, which is the Room unless you
    pick another. A tab you press stays open; pressing it again does not close it. Room and a friend's visit show the
    room strip, the other tabs take its place.
  - **Room** is the header and the room strip: no tabs, no pickers.
  - **1-Line** is one row with the level, the bar and the controls, and as many of the figure, the state, the streak,
    the quests count and the context as fit.

  `/quest quests`, `badges` and `ranks` open that tab in Full for the session, and the height you chose comes back
  next time.
  Until you join, the ranks panel is a nickname field. After `/quest join`, it stands this week's (or all time's)
  first three on a podium with their companions, and lists the
  next places beside it. This week and All time sit at the end of the tab row where it holds them, and in the panel's
  first row on a narrower band. Until friends join, the empty places are dashed open seats, and a Copy install
  command button beside the podium holds the command to pass on (an install row with a Copy button, where the band has
  the height for it). Every tab fits the height VS Code shows the band before it scrolls, about 265 px: where
  the header wraps onto more rows, or a prompt waits on you or agents are at work, their rows keep their place and the
  panel gives way. The podium turns into the list of places, the badge wall into fewer rows with a "+N more" chip,
  and the card to copy into its words.
- **On the terminal.** There is no picture, so the band is text rows that never take more than the height Claude Code
  gives it. Room is a five-row scene in characters (the companion at its desk, your level and bar, streak, state and
  quests) with a last row naming `/quest full`, `room` and `line`, since a terminal has no height buttons. When the rows
  do not fit, Room falls back to a status row and a quests row, then to one row. Full keeps the status row, the tabs and
  the open tab; 1-Line is the status row with the quests count. Under 64 columns, or with `NO_COLOR` set, the emoji and
  the room go: `*` stands for the streak, `Lv` and the bar stay.
- **Share card.** The ↗ button in the header opens a picture of your level, streak and best badges in place of the
  tab. Copy card text puts the same few lines on the clipboard, and Close (or ↗ again, or any tab) puts the tab back.
  It carries counts only: no name, path or repository. Where the band has no height left for the picture, as while
  agents are at work, the card's lines stand in for it.
- **Context pill.** Off by default. `/quest ctx` shows how full the context window is as `ctx 24%` in the header at
  any width, amber from 70% and red from 90%. Where it costs no extra header row, the token count follows
  (`ctx 24% · 48k tok`). It reads a figure Claude Code already has and
  costs no model tokens.
- **Waiting on you.** When Claude asks you a question, waits for you to approve its plan or needs your OK to use a
  tool, a red ! heads the band and pulses over your companion. It goes as soon as you answer.
- **The room.**
  - It reacts to what the agent is doing, with still signals and slow movement. While it edits, the screen lights up
    with code lines and a cyan light, two snippets float above the companion and its arms reach onto the keys (the title
    reads `Sprout is typing`, unless the band is naming the day's sight or visitor). While a test command runs, the screen shows test rows, two lights
    glow green and amber, and the companion leans in (`Sprout is testing`). When a turn ends in an answer, the
    companion cheers for six seconds with one jump and a burst of confetti that then rests where it fell. When your
    level goes up, one ring of light leaves the companion.
  - `/quest calm` pauses every loop in the room and keeps the companion still, for when movement distracts. It is
    kept for next time; `/quest calm on` and `/quest calm off` set it.
  - The window follows your local time: dawn, midday sun, dusk, then a night sky with stars.
  - A clock on the right-hand wall tells the real time.
  - The room is a flat one: a wall, a string of lights, a shelf, a pennant with your level, a floor lamp, your companion
    on a low stand, a laptop on the floor, a window with a sill, a mug and a plant, all standing on one floor line.
    It is drawn at the panel's width, at most 165 px tall, and the wall runs on past both sides of a wider panel.
  - A bulb on the string lights up for each badge you earn, a flower blooms on the sill for each quest you claim, and a chest
    waits on the floor.
  - In December the bulbs turn red and green, snow falls outside the window and your companion wears a scarf,
    until Twelfth Night.
- **The sky.** Everyone's window shows the same sky on the same date, so there is something to mention to friends.
  - The moon follows its real phase, to within a day, and the yearly meteor showers (Perseids, Geminids and the
    rest) fall on their nights.
  - About one day in three brings a rare sight: a comet, the northern lights, a rainbow or a hot-air balloon.
  - The band names the day's sight next to your level, in place of the title. A daytime sight (a rainbow, a balloon)
    is named until 19:00; a night one all day.
  - About two days a week a visitor sits on the window sill all day: a robin, a snail, a hedgehog or a butterfly. On a
    day with no sight to name, the band names the visitor (`Robin on the sill`).
  - The sky book in the badges panel stamps each meteor shower, full moon, rare sight and visitor you work through,
    fifteen in all, and tells you what tomorrow brings.

  ![Four rooms with a comet, the northern lights, a rainbow and the Geminids](docs/sky.png)
- **The companion.**
  - It starts as an Egg and grows into a Sprout at Lv 5, a Bot at Lv 12, a Drake at Lv 21 and a Legend at Lv 30.
  - Three more species unlock under Avatar on the Room tab: a fox at Lv 5 (Kit, Fox, Kitsune, Ninetail), a ghost at
    Lv 10 (Wisp, Ghost, Phantom, Spectre) and a robot at Lv 15 (Chip, Robo, Mech, Titan). They grow at the same
    levels as the classic one, and every species shares the Egg.
  - It types at a keyboard while Claude works, cheers when you level up, and dozes off after ten quiet minutes.
  - From midnight to six in the morning it wears a nightcap.
- **Decorating.**
  - On the Room tab of the Full band, Customize and Visit a friend sit at the end of the tab row. Customize opens the parts
    (avatar, wall, desk, computer, light, drink, plant, pet and view) under the room, with the Copy room code button at
    the end of the last row, and the room gives up height to fit them; Done puts them away. The desk has no desk any
    more: it tints the shelf, the companion's stand and the floor. Pressing a part opens its
    choices in a row under them (the worn one has a check, a locked one shows the level it opens at); pressing it again
    closes them. Nothing is open at the start of a session.
  - Higher levels unlock more: a monitor, a retro CRT, a lava lamp, a neon sign, a cat, a bonsai and more.
  - The View part changes the landscape in the window: hills, mountains at Lv 4, a rainy city at Lv 8 and a sea
    with a far sail at Lv 11. The sky, sun and moon stay the same, and each view reads by day, at dusk and at night.
- **Visiting friends.** "Copy room code" under the room (after Customize), or `/quest room code`, gives you a short code like
  `cq2203000000020ie`. A friend presses "Visit a friend" and pastes it, or runs
  `/quest visit <code>`, and sees your room in their band until they press Back home or send their next prompt.
  Nothing of theirs is changed or saved.
- **Daily quests.** Three a day, the same three for everyone on the same version. Once any are done, one button in
  the quests panel claims them all. The panel is one row to a quest: its name, a thin bar, the count and what it pays
  or `✓ claimed`. A day pays three quests at most.
- **Rest days.** Claim all three quests in a day to bank a rest day, up to two. When you miss a day, a banked rest
  day covers it and your streak goes on. A gap longer than your rest days starts the streak again, and you keep the
  rest days for the next one.
- **Today's card.** "Copy today's card" in the quests panel, or `/quest card`, gives you a few lines to paste into a
  chat: level, streak, badges, today's XP and counts, and the sky. It holds no nickname, file or repository name.
- **Badges.** Fifteen of them, from your first finished turn to a hundred turns, ten pull requests or a ten-day streak. The wall draws each as a hexagon
  medal: gold once earned, a ring and a count of how far along you are while it is in progress, a lock when it is
  not started. Four filters sit above it: All, Unlocked, In progress and Relics. Relics is the keepsake shelf and the
  sky book, with unfound keepsakes as silhouettes and their rarity named. A narrow band shows fewer medals per row
  and ends with a "+N more" chip for the ones that do not fit.

  ![The badge wall: earned medals, rings for the ones in progress and locked hexagons for the rest](docs/badges.png)
- **Daily chest.** Open it once a day for a handful of bonus XP. After your next prompt it folds into one line. Opening
  it does not count the day for your streak; work does.
- **Keepsakes.** The chest may also hold a keepsake, and your first one always does. There are ten to collect, from
  a rubber duck to a dragon egg, in three rarities: common, rare and legendary. The newest ones stand on the shelf in
  your room beside your badge keepsakes, and the badges panel shows the whole collection.
- **Agents at work.** While Claude runs subagents or teammates, a strip under the room lists each one: its type,
  its latest progress line and how many minutes it has been at work, with a count of the finished ones. A little
  helper bot stands on the floor by the laptop for each, up to three. The strip goes away when they are done. Agents started by a
  workflow are not listed, because Claude Code does not report them to plugins.

## How XP works

| What you do | XP |
| --- | --- |
| Finish a turn | 3 |
| Make a tool call (the first 100 of the day) | 1 for a shell command, 2 for an edit or a subagent; reading and searching earn nothing |
| Run the tests (`yarn test`, `npx vitest`, `pytest`, `dotnet test`, `go test`, `cargo test`, `mvn test`, `rspec` and the like) | +15 |
| Commit | +15 |
| Push | +10 |
| Build (`yarn build`, `dotnet build`, `tsc -p`, `go build`, `cargo build`, `gradle build` and the like) | +10 |
| Open a pull request (`gh pr create`, `glab mr create`, `az repos pr create`) | +25 |
| Earn a badge | +25 |
| Claim a quest | 25 to 60 |
| Open the daily chest | 10 to 50 |

- **Combo.** From the 25th tool call in a row without an error, each call that pays XP pays 1 more. A failed call
  earns nothing and starts the combo again.
- **A day's calls.** Only the first 100 tool calls of a day pay XP. After that, turns, milestones, quests, badges and
  the chest still do, so a long day climbs a level, not five.
- **Only what runs counts.** A command earns its bonus only when it really runs and succeeds. Mentioning it
  (`cat jest.config.js`, `echo "git commit"`) or asking for `--help` earns nothing. A failing test earns nothing
  either, but making it pass in the same session earns the Red to green badge; a run you refuse is not a failing one.
  A command run in the background earns no bonus, since its result is not known when the call returns. Text written
  through a heredoc (`cat > file <<EOF`) is not a command. A chained command (`git commit -m x && git push`) counts
  everything it ran for the quests and badges, and pays the biggest bonus among them.
- **Levels.** Each level takes 50 XP more than the one before: 100 XP from Lv 1 to 2, 150 from Lv 2 to 3, and so on.
  Titles run from Intern to Legend at Lv 30.
- **Streak.** A day counts when Claude finishes a turn or a tool call succeeds. Opening the chest or claiming a quest
  alone does not count.

## Commands

| Command | What it does |
| --- | --- |
| `/quest` | Show your level and today's progress |
| `/quest quests` / `badges` / `ranks` | Open that tab in the band (Full, for this session) |
| `/quest full` / `room` / `line` | Set the band's height: Full, Room (header and room strip) or 1-Line |
| `/quest ctx` / `ctx on` / `ctx off` | Toggle the context pill in the header (off by default) |
| `/quest calm` / `calm on` / `calm off` | Pause every loop in the room and keep the companion still (off by default) |
| `/quest claim` | Claim the XP of finished quests |
| `/quest chest` | Open today's chest |
| `/quest card` | Print today's card and copy it to the clipboard |
| `/quest room code` | Print your room code and copy it to the clipboard |
| `/quest visit <code>` | Visit a friend's room until your next prompt |
| `/quest join <nickname>` | Join the leaderboard (run it again to rename) |
| `/quest leave` | Leave the leaderboard and delete your row |
| `/quest hide` / `show` | Mute or bring back the band, spinner words, toasts and the level-up and badge cards (XP still counts) |

## Privacy

Code Quest only draws. It does not change what Claude reads, writes or runs. Today's card goes to your clipboard
only when you press "Copy today's card" or run `/quest card`, and is not sent anywhere. A room code holds only your
companion's stage, your decor and which keepsakes you have, and goes only where you paste it.

Nothing leaves your machine until you run `/quest join <nickname>`. After that, the plugin sends exactly these to
`code-quest.harundogdu06.workers.dev`, a small Cloudflare Worker run by the author:

- your nickname;
- your total XP;
- your current streak;
- how many badges you have.

Each call also carries the id and token the server gave you when you joined, so only you can change your row.

It never sends code, prompts, file names, repository names or anything about your machine. That is the only host
the code calls, written once in `hooks/register.tsx` (`BOARD_URL`). `/quest leave` deletes your row from the server.

## Developing

Code Quest is a Claude Code plugin: one hooks module the engine loads as it is. There is no build step and no
dependency to install.

| Path | What is in it |
| --- | --- |
| `hooks/register.tsx` | The hooks: XP rules, quests, rest days, the chest, the agent strip, visits, the sky book, the leaderboard client and the band |
| `hooks/art.ts` | Every drawing as plain SVG text: the room, the sky, the companion, badges, keepsakes and the chest |
| `hooks/companion.ts` | The species, their stage names and their colours |
| `hooks/views.ts` | The landscapes in the window |
| `hooks/terminal.ts` | The terminal's text rows: the status line, the quests line and the room in characters |
| `types/index.d.ts` | The values the plugin keeps in session state, and their shapes |
| `tests/code-quest.test.tsx` | Tests that run the hooks against a mock engine |
| `.claude-plugin/` | The manifest, the marketplace entry and the icon |
| `docs/` | The website (`index.html`, served by GitHub Pages) and the README's pictures |
| `site/` | `build.sh`, which bundles the room's drawing code into `docs/room.js` for the website's demo (needs bun) |

The leaderboard server is not in this repository.

### Run your copy

1. Fork the repository and clone your fork.
2. Turn off the installed copy, so only one band draws:

   ```
   claude plugin disable code-quest
   ```

3. Start Claude Code with your clone:

   ```
   claude --plugin-dir /path/to/code-quest
   ```

   `claude plugin enable code-quest` brings the installed copy back when you are done.

4. After an edit, run `/reload-plugins` to see it.

### Check your change

```
claude plugin validate .
claude plugin test .
npx -p typescript tsc -p .
```

`tsc` needs the API types that Claude Code writes to `.claude-plugin/types/` when it loads your clone, so run step 3
above once first.

To look at a drawing on its own, write it to a file with bun and open it in a browser. Save this as `draw.ts` in the
repository's folder, then run `bun draw.ts`:

```ts
import { chestSvg } from './hooks/art'
await Bun.write('chest.svg', chestSvg(30, 'egg'))
```

### Ground rules

- **Watch, don't steer.** The plugin draws, counts and shows toasts. It never changes what Claude reads, writes or
  runs, and every hook returns what the engine answered.
- **Privacy stays as promised.** Nothing leaves the machine except the four leaderboard fields, and only after
  `/quest join`. A change that sends anything else will not be merged.
- **New saved values get their own store key.** An older version still running in another session rewrites the
  profile and drops fields it does not know.
- **Interface text** is English, short and in sentence case.
- **Every behaviour change comes with a test.**

### Pull requests

For anything bigger than a fix, open an issue first, so we can agree on it before you build it. Keep one change to a
pull request. For anything visual, add a screenshot, from the terminal and from VS Code or the desktop app if you
can.

## License

MIT. See [LICENSE](LICENSE).

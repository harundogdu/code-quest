# Code Quest

A cozy little room above your Claude Code prompt. You earn XP for the work you already do: turns, edits, green
tests, commits, pushes, PRs and builds. Your companion grows as you level up. There are daily quests, rest days that
carry your streak over a missed day, a badge wall, a daily chest, and a sky outside the window that everyone shares.
A leaderboard is there if you want to compare with friends.

![Four Code Quest rooms at different hours and levels](docs/preview.png)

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

Built and tested on Claude Code 2.1.336. It draws in the terminal, in VS Code and in the desktop app.

## Update

```
claude plugin update code-quest
```

Then run `/reload-plugins` in every open session, or start new ones. A session left on the old version can undo
what the new one saved.

## What you get

- **The band.** Above the prompt: the room, your level, an XP bar, and one quiet line with your streak, combo and
  today's XP. Buttons open the quests, badges, room and ranks panels; press an open one again to close it.
- **The room.**
  - The window follows your local time: dawn, midday sun, dusk, then a night sky with stars.
  - A clock on the right-hand wall tells the real time.
  - Lanterns light up for the badges you earn, flowers bloom for finished quests, and a chest waits on the desk.
  - In December the lanterns turn red and green, snow falls outside the window and your companion wears a scarf,
    until Twelfth Night.
- **The sky.** Everyone's window shows the same sky on the same date, so there is something to mention to friends.
  - The moon follows its real phase, to within a day, and the yearly meteor showers (Perseids, Geminids and the
    rest) fall on their nights.
  - About one day in three brings a rare sight: a comet, the northern lights, a rainbow or a hot-air balloon.
  - The band names the day's sight next to your level.

  ![Four rooms with a comet, the northern lights, a rainbow and the Geminids](docs/sky.png)
- **The companion.**
  - It starts as an Egg and grows into a Sprout at Lv 5, a Bot at Lv 12, a Drake at Lv 21 and a Legend at Lv 30.
  - It types at a keyboard while Claude works, cheers when you level up, and dozes off after ten quiet minutes.
  - From midnight to six in the morning it wears a nightcap.
- **Decorating.**
  - `/quest room` gives you a picker for the wall, desk, computer, light, drink, plant and pet.
  - Higher levels unlock more: a monitor, a retro CRT, a lava lamp, a neon sign, a cat, a bonsai and more.
- **Daily quests.** Three a day, the same three for everyone. Claim their XP from the band once they are done.
- **Rest days.** Claim all three quests in a day to bank a rest day, up to two. When you miss a day, a banked rest
  day covers it and your streak goes on. A gap longer than your rest days starts the streak again, and you keep the
  rest days for the next one.
- **Today's card.** "Copy today's card" in the quests panel, or `/quest card`, gives you a few lines to paste into a
  chat: level, streak, badges, today's XP and counts, and the sky. It holds no nickname, file or repository name.
- **Badges.** Fifteen of them, from your first green test to a ten-day streak. The wall shows the ones you earned
  and the three you are closest to, with a ring for how far along you are.

  ![The badge wall: three earned medals, three in progress and nine more to go](docs/badges.png)
- **Daily chest.** Open it once a day for a handful of bonus XP.

## How XP works

| What you do | XP |
| --- | --- |
| Finish a turn | 5 |
| Make a tool call | 1, or 2 for a shell command, 4 for an edit, 5 for a subagent |
| Run the tests (`yarn test`, `npx vitest`, `pytest`, `dotnet test` and the like) | +15 |
| Commit | +20 |
| Push | +10 |
| Build (`yarn build`, `dotnet build`, `tsc -p`) | +10 |
| Open a pull request (`gh pr create`, `az repos pr create`) | +40 |
| Earn a badge | +25 |
| Claim a quest | 25 to 60 |
| Open the daily chest | 10 to 50 |

- **Combo.** Every ten tool calls in a row without an error add 10% to their XP, up to double. A failed call earns
  nothing and starts the combo again.
- **Only what runs counts.** A command earns its bonus only when it really runs and succeeds. Mentioning it
  (`cat jest.config.js`, `echo "git commit"`) or asking for `--help` earns nothing. A failing test earns nothing
  either, but making it pass in the same session earns the Red to green badge.
- **Levels.** Each level takes 50 XP more than the one before: 100 XP from Lv 1 to 2, 150 from Lv 2 to 3, and so on.
  Titles run from Intern to Legend at Lv 30.
- **Streak.** Any day you work with Claude counts.

## Commands

| Command | What it does |
| --- | --- |
| `/quest` | Show your level and today's progress |
| `/quest quests` / `badges` / `ranks` / `room` | Open that panel in the band |
| `/quest claim` | Claim the XP of finished quests |
| `/quest chest` | Open today's chest |
| `/quest card` | Print today's card and copy it to the clipboard |
| `/quest join <nickname>` | Join the leaderboard (run it again to rename) |
| `/quest leave` | Leave the leaderboard and delete your row |
| `/quest hide` / `show` | Mute or bring back the band, spinner words and toasts (XP still counts) |

## Privacy

Code Quest only draws. It does not change what Claude reads, writes or runs. Today's card goes to your clipboard
only when you press "Copy today's card" or run `/quest card`, and is not sent anywhere.

Nothing leaves your machine until you run `/quest join <nickname>`. After that, the plugin sends exactly these to
`code-quest.harundogdu06.workers.dev`, a small Cloudflare Worker run by the author:

- your nickname;
- your total XP;
- your current streak;
- how many badges you have.

It never sends code, prompts, file names, repository names or anything about your machine. That is the only host
the code calls, and the manifest declares it. `/quest leave` deletes your row from the server.

## Developing

```
claude plugin validate .
claude plugin test .
```

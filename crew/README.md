# The playtest crew

AI players who play a game through the real page, the way strangers do, and report what is broken, confusing, unfair or dull. The bots in `tests/` prove that the rules work. The crew finds out whether a person would be annoyed. Bots passed Unclaimed; its first players did not.

**When:** before z is asked to make a game public, and again after a big change to a public game. z always gives the final OK.

Use it from this template: it plays a checkout of any game, so nothing has to be added to the game. A repo made from the template starts with a copy of this folder; delete it there, so that only one version exists.

## Run it
```bash
# 1. One folder per tester, each with a brief and their own open games
node crew/setup.mjs ../deepwick /tmp/crew/deepwick                 # the standard six
#    --testers all | newcomer,breaker    --ref <commit>    --calls 45    --skip 5 (3D games)
```
2. Start one subagent per tester, all at once, with only this: *"You are testing a browser game as a player. Read `<run>/<tester>/BRIEF.md` and follow it exactly. It is everything you need. Do not start other agents."* Never tell them what you suspect, or what players said.
```bash
node crew/score.mjs /tmp/crew/deepwick                             # 3. scorecard.md and findings.md
python3 crew/replay.py /tmp/crew/deepwick/newcomer/fresh clip.mp4 60   # 4. a captioned clip, no model usage
node crew/setup.mjs --close /tmp/crew/deepwick                     # 5. close the browsers
```
6. **Check the serious findings yourself** in the code, or with the game's bots, before you pass them on. Testers steer clumsily and see many things only once. Count who really saw it, and say what you did not check.
7. Copy the reports and clips to `/mnt/project-files/playtests/<game>-<commit>/`. Send the checked findings, worst first, to the thread that owns the game. That thread chooses the fixes.
8. Tell z in a few lines: what is fun, what drags, what must be fixed first, with the scorecard and one or two clips.

A tester uses about 180,000 to 360,000 tokens, so the standard six cost around 1.5 million. Use two (`long-hauler,idle-fan`) for a retest.

## The testers
| Hunts for problems | |
|---|---|
| newcomer | first minutes, no patience for reading |
| skeptic | doubts every rule and claim |
| detective | writes down predictions, reports every inconsistency |
| tired-hands | clumsy, slow, bad eyesight |
| long-hauler | pace, middle and late game, the ending |
| breaker | odd order, reloads, resizing, random input |

| Also gives scores | |
|---|---|
| idle-fan | the incremental fan who might come back tomorrow |
| scroller | decides in a minute whether to stay |
| commenter | writes the comment under the game |

The standard six are newcomer, detective, breaker, long-hauler, idle-fan and commenter.

Later saves for the middle and late game come from `tests/stages.mjs` in the game, or from `crew/stages/<repo name>.mjs`. Without one, everybody starts fresh and nobody sees the end of a long game.

To ask about something specific, such as a new feature, write the questions in `<run>/AFTER.md` and tell each tester to read it only when their report is written. That way the questions do not steer how they play.

## What it can't do
- No sound, no smoothness (no graphics card, and Chromium instead of z's Firefox). z checks those.
- It likes writing that sounds like its own. On Unclaimed it praised the descriptions that players called confusing and AI-written.
- In action games it moves in short steps, so sizes, times and "too hard" say little. Check balance with the game's bots.
- **The scores are opinions.** On four games with a known reception they put the scrapped one last, but rated a version z rejected above z's favourite (`known.json`). itch.io shows no playing time or return visits, so "addictive" has never been checked against real players. When a tested game gets real reactions, add it to `known.json`.
- The testers are told not to look at the code. Nothing stops them.

Checked on the first public Unclaimed: without knowing the comments, nine testers found most of what players complained about, and two bugs that were still live.

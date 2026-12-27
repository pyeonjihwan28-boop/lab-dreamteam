# MATCH_CONTRACT.md: what the parts of the hand-played match promise each other

2026-12-23, `LIVE_VERSION` 13. Everybody who works on the match reads this first and follows it. For a number the code is right; for a meaning, a shape and who may change what, this file is. Whoever changes a shape changes this file in the same commit.

**Units everywhere:** metres, seconds, m/s, radians. `x` to the right, `y` down the screen, angle 0 = to the right, growing clockwise as seen. **Side** 0 = home = the host, plays to the right (its goal at `x = 0`); 1 = away. **Men** 0..6 home, 7..13 away, in the order of the formation's slots (slot 0 is a forward). -1 = nobody.

## 1. What works and what waits

| Part | Now | Waits for |
|---|---|---|
| 60 steps a second, wind-up of kicks, film on both screens | works | |
| The ball: height, spin, bounce, round posts and bar, net, boards; swept, so nothing is passed through (5) | works | |
| Shots by power, corner and bend, chip, volley, header; passes to feet, into space, high, crosses (5) | works | |
| The keeper: place, reading, dive, hands, coming for the ball, throw and punt (5) | works | |
| Hands: keyboard, touch, gamepad, one scheme (8) | works | UI: the touch controls, the words, the plate of `host.plate()` |
| Bodies: start, brake, turn, 전력 질주 `s` `r`, `sta`, shoulders, lunge | works (5) | movement: `hurries` and `botHurries` of `live-move.js` are not asked any more and can go |
| 선수 바꾸기 `w` | works | |
| The heads: seeing, jobs without the ball, the man on the ball, plans, moods, levels (15) | works | balance: the numbers |
| 슬라이딩 `slide fall`, by hand and by a led man who is beaten | works (5) | |
| Picture | footballers on one canvas, drawn anew for every picture (11) | |
| Scenery on a canvas (12) | thirteen places with ground, crowd, nets, effects; `match-view.js` paints on it | the league's own ground instead of `night`, `cup: true` for a cup match: UI |
| Stories (13) | none: the match is drawn as it is; 건너뛰기 works | show |
| Sound (14) | works: effects, crowd, four volumes | |
| HUD: mood, stamina, plan, next man, statistics | all of it in the frame or in `onEnd`; nothing shown | UI |

## 2. Files and owners

Work alone in your files. What you need elsewhere goes into your report as a request (file, place, exact change).

| Owner | Files |
|---|---|
| physics | `live-ball.js` `live-kick.js` `live-keeper.js` `live-pens.js` |
| movement | `live-move.js` `live-input.js` `live-pad.js` `live-loop.js` `live-net.js`; in `live.js` the loop only: the film and the session it makes, `frame() show() left() onBall()`, what the hands ask (`onItsWay stopped padIsMine unpause playsWith padSays`) and the `MatchInput` it makes |
| brain | `live-ai.js` `live-eyes.js` `live-shape.js` `live-carry.js` `live-tactics.js` `live-stats.js` |
| the engine's agents together, small careful edits | `live-sim.js` `live-snap.js` `live-base.js` `live-words.js` |
| figures | `view/match-view.js` `view/figure.js` `view/moves.js` `view/actors.js` `view/gaze.js` |
| stadium | `view/scenery.js` `view/venues.js` `view/ground.js` `view/goal.js` `view/stands.js` `view/places.js` `view/fx.js` `view/pen.js` |
| show | `view/show.js` `view/direct.js` `view/closeup.js` `view/tape.js` `view/reel.js` `view/camera.js` `highlight.js` `highlight.css` `walkout.js`; the numbers of `STOPS` in `live-sim.js` |
| sound | `snd/*` `sfx/*` `ui-sound.js`, the audio block of `app.js` |
| UI (main repo) | `live.css`, markup of HUD, pause and result in `live.js`, every other screen |
| nobody here | `palette.js`: an exact copy of `design/system/src/palette.js`. The UI track has the same file and its version wins at the merge: read names from it, add none |

- `camera.js` belongs to show, but `UP`, `LEAN`, `raised` are the agreement between figures, stadium and show: change them only together.
- `figure.js` keeps exporting `playerSVG kitColor trimOf GK_REACH_X GK_REACH_Y` until `highlight.js` no longer imports them.
- Imports go one way: `live-words` → `live-base` → `live-ball` → `live-kick` → `live-keeper`; `live-kick` → `live-eyes` → `live-shape` → `live-carry` → `live-ai`; both → `live-move` → `live-pens`, `live-snap` → `live-sim` → `live-loop` → `live-net` → `live.js`. Pages, view, sound and tests import from the door, `live-sim.js`; `live-tactics.js` has no imports, menus may read it alone. The one-file builder takes **no circles**.
- Two agents in one tree: commit your own files by path, keep the tree running at every commit. In a shared file change only the lines your rule needs.

## 3. Time

- `TICK_HZ` = 60. **Nothing counts in ticks.** A time is `T(seconds)`, a speed is per second (`* DT`), a chance or a share of a gap is `inTick(p, s)`: "p in every s seconds", the same whatever the step is. A lag is a time constant: `DT / (lag + DT)` of the gap per tick, or `Math.exp(-rate * DT)` left.
- Host and 연습: `live-net.js` makes the steps that are due every 8 ms (`Ticker`), and `live.js` calls `session.pump()` again before each picture it draws, so a press is in the match at the next picture. `Film` draws the newest step carried on to this very moment (`aheadOf`, never more than one tick).
- Guest: a picture at every step. `GuestFilm` draws the others `GUEST_BEHIND` 20 to 80 ms behind the newest picture (one step, and as much as one picture in twenty is late on this line) and carries them on for 0.1 s when one is missing. **The man he steers, and the ball at his foot, are drawn where his hand has them now:** `replay` runs him on from the newest picture with every press the picture does not have yet, by the engine's own functions (`led`, `drive`, `breathe`, `look` in `live-move.js`): change how a hand moves a man there, and both screens have it. His leg goes back at the press; the act of a kick waits short of its contact until the line says that the ball has left. What was guessed wrong is eased out, never jumped.
- After a hitch or in a hidden tab at most `CATCH_UP_S` = 0.25 s is made up for; for the rest the match stood still.
- Goals: from a key to the first visible movement under 45 ms, to the visible answer of a kick under 70 ms. Measured now (headless Chrome, 60 pictures a second, median of 30 presses): movement 35 ms (one in ten over 46), leg of a pass 14. The guest's own man answers two pictures after the press on any line; from a new direction to 0.1 m of it 67 ms on a line of 20 ms each way (200 before), the others 33 ms late (95 before).
- A step costs 15 µs with two computer sides (Node, this PC). Stay under 40.

**The order of a tick** (`step`): acts grow older → what is pressed is read, a new plan holds at once → `control` (who is steered, `next`) → `receive` → `presses` → `bend` (the stick still bends a shot) → `strikes` (kicks whose moment has come) → `guard` (what the keepers begin) → `movePlayers` → `moveBall` with `PLAYED` (a keeper's hands, a man's head) → danger, last seconds → statistics → clock.

## 4. The pitch, and heights in the picture

`FIELD` = { w 157.5, h 102, gy0 42, gy1 60 (the goal's posts), bar 2.44, net 2.8, boxX 24.75, boxY0 20.775, boxY1 81.225 }. Lengths and widths are 1.5 times a real pitch; **heights, balls, bodies and gravity are as in life**.

The ball has the radius `BALL_R` 0.11. The goal's frame is round and as thick as it is drawn: `FRAME_R` 0.34, right outside the mouth, so the posts' middles are at `gy0 - 0.34` and `gy1 + 0.34`, the bar's 0.34 over `bar`. The boards stand `BOARD_IN` 0.3 inside the lines and are `BOARD_H` 1 high; above them hangs a slack net, nothing leaves the pitch. The cords of the goals hang 2.05 behind the line and give way 0.7.

The picture is a plan: `(x, y)` is where the feet are. A height goes up the picture by one rule, for the ball, the goals and everything that flies:

`raised(x, y, z)` = `[x + UP·z·LEAN·(x − 78.75)/78.75, y − UP·z]`, `UP` 2.6, `LEAN` 0.22. A ball at 2.3 m is at a standing man's head, a ball at the bar is drawn at the bar, goals lean outwards and show their mouths. Shadows lie at `(x, y)`: one light for everything, from the upper right. What is `z` high throws its shadow to `(x + SUN.x·z, y + SUN.y·z)`, `SUN` = { x −1.15, y 0.5 } (`view/pen.js`); its ink is the ground's `venueOf(key).shade`, or black at a third.

Drawn sizes: a standing man 6.4 m of the pitch, the ball's radius 0.86 m.

## 5. The state (inside the engine)

Plain JSON, everything random from `st.rs`: the same inputs give the same match. `createMatch({ home, away, seed, ai: [false, true], kick: 0, seconds: 150, decide: false, extra, plans: [134, 121], level: 'normal' })`, then `step(st, [inputHome, inputAway])`.

For a stadium or tournament match played by hand (`league.js handMatch`, `live-net.js createPractice`): `edge: [mine, theirs]` = points of OVR a side plays above its cards (`st.teams` keeps the cards), `bench: [[slots], [slots]]` = men with `p.out`, who stand at the touchline and are in no list of the heads, the passes, the bodies or the kickers (5 대 5), `from: { clock, et, goals }` = a match that broke off goes on with its goals and its clock.

```js
st.players[i] = { side: 0, slot: 2, pos: 'MF', ovr: 70, bfx, bfy,      // his place in the formation, metres from his own goal line
  x: 130.93, y: 49.69, vx: 7.75, vy: -0.28,                            // where and how he moves
  dx: 0.999, dy: -0.036,                                               // where he LOOKS (unit): free of vx, vy; he may side-step and run backwards
  run: 0, sta: 1,                                                      // sprinting now; stamina 0..1 (every man has one)
  act: { kind: 'pass', t: 4, len: 20, hit: 4, dir: 0, v: 0, job: null, hold: 0 },   // or null; times in ticks here
  stun: 0, cd: 0, drb: 0, drbCd: 0, qs: 0, come: 0, ps: ['long'],      // off his feet, waits (ticks), 플레이스타일
  gear: 0, spent: 0, plant: 0, rest: 0, lunge: 0, clash: 0 }           // live-move.js: how far into a sprint 0..1, out of breath, braking for a turn, at his place, lunging, just bumped
st.ball = { x: 88.2, y: 40.1, z: 1.3, vx: 17, vy: -4, vz: 2.1, spin: { side: 0, back: 0.4 }, owner: -1, to: 3, last: 0, kick: 0, born: 460, eye: 0.1, shot: -1, ... }
```

- `z` = height of the ball's **underside**. `spin.side` -1..1: + bends to the kicker's right (to larger `y` when it flies to larger `x`); `spin.back` + carries and checks on the bounce, - dips. 1 = the most a kick can give.
- `owner` who controls it · `to` whom a kick is meant for · `last` who touched it last · `kick` who played it on purpose last (the scorer) · `born` the tick its way last changed (a foot, a hand, a body, the frame): eyes need a moment from there · `eye` -.5 .. .5, how much later a keeper reads this one · `shot`, `shotT` whose shot is on its way and how long it counts as one · `no`, `noT` a man who may not take it for a while · `safe` nobody may take it off its owner · `held` in a keeper's hands, for so many ticks more · `thru`, `thruT` the men it passes (bits: the owner's 2.6 m rule) · `spot` `{ x, y }` where a ball into space is meant to be met · `rcv` the way to the pass goes by itself · `dead`, `deadBy` a dead ball for 데드 볼. (Of a man: `come` a keeper is still on his way out to a ball.)
- Whoever gives the ball away or to somebody does it with `release` or `takeBall`; nothing else sets these.

**The ball** (`live-ball.js`; the only place where it moves)
- Gravity 9.81, air drag with the square of the speed (0.47 up to 10 m/s, 0.22 from 16), side and back spin bend and carry it, the grass takes 1 m/s² off a rolling ball and lets it bounce to about .7 m from 2 m. `wayOf(st)` is its way from now on, for anybody: `const j = way.at(k)`, `way.x[j] y z vx vy vz` in `k` ticks (at most 2.5 s; worked out once, cheap to ask again). `meeting(st, i)` where man `i` first gets to it, `comesIn(st, i)` in how many ticks it is at his foot, `crossing scores landing rollFor` try out a kick.
- It is drawn to a foot at 7.8 m/s, never put there, and runs 0.95 m in front of him; round other men, not through them. In a keeper's hands it is at `z` 1.05.
- A post holds back the ball he runs with. Once he is `LEFT_R` 2.3 m from it (more than he could take it up from) it is nobody's and lies where it is: `owner` -1, anybody may take it. So it is when his kick has waited `LATE_S` 0.5 s for it (`job.late`, live-kick.js).
- A body in its way stops it. Whom a ball is not meant for needs 0.2 s to see it; then his leg goes out to a shot (0.6 m at most), and to a pass he steps at 4.5 m/s, up to the yellow circle.

**Kicks** (`live-kick.js`)
- A pass arrives at 8 to 10.5 m/s, along the grass up to 34 m, through the air up to 60. With the stick forward at a man ahead of me who has space it goes 4 to 7 m in front of him (4 to 10 when he runs); `through` 3 to 14; `lob` is lifted over people; a ball in the air from the wing into the box comes at the height of a head.
- A shot has 0.66 of a man's strength at a tap, 1.04 at a full gauge (an 85: 22 and 35 m/s; 1.2 m/s for ten points of OVR), and is as high as it is hard. From inside `AIM_RANGE` 30 it is on target always: `poor` (an opponent within 2 m, turned away when he began it, at a run, first time, out of the air, all his might) costs part of the corner, precision and up to a quarter of the speed. The stick held right across the way to the goal bends it, for everybody, and still does for 0.33 s after the kick (`bend`); 감아차기 bends it round the keeper by itself. A tap (gauge under 25) at a keeper who has come out goes over him, 칩 슛 at any strength.

**The keeper** (`live-keeper.js`)
- On the line that halves the angle between ball and posts, 3 to 9.5 m off his line, further the nearer the ball. He sees a kick after 0.21 to 0.13 s (OVR 60 to 124), a chip 0.2 s later, and a third of its bend. He runs until a dive of at most 0.34 s gets him there, dives at 9.4 to 13.2 m/s and reaches 2.4 to 2.9 m; the longer he has watched a shot, the truer his hands (from 0.4 s on, down to 0.4 of the first error); how sure his hands are goes by how hard the ball comes and how far out he meets it: held, pushed wide, or only touched. No dice but where he throws his hands. After a ball that is past him and out of reach he does not dive, he runs back.
- He comes for a loose ball he gets to first, throws himself at one at an opponent's foot (`smother`, said as `steal`), and has it `held` for 4 s at most: `pass` = a throw to a man (up to 36 m), `lob` or a shot = a punt.

**The body** (`live-move.js drive`, `breathe`, `shoulders`; the only place where a man's speed changes by himself)
- From a stand nine tenths of his speed after 0.26 s, the push-off never over 66 m/s², braking and turning never over 42; at full speed a corner is 1.2 m wide, right round takes 0.42 s, a stick let go 0.25 s and 1 m. A man the game leads is softer (36, and 18 below 2.2 m/s): he needs longer than 0.2 s to go the other way.
- A sprint is `SPRINT_K` 1.3 times his speed, with and without the ball, there after 0.35 s; a full breath lasts `SPRINT_S` 8 s, is back after 14 s of running or 8 s of standing, `KO_BREATH` 0.4 more at a kick-off. Out of breath he runs on as always; under 0.3 he sets off up to 45 % more slowly. A dribble and a sprint do not add up.
- He looks where he wants to go (a stick turns him at once, his feet follow), a keeper without the ball always at the ball.
- Two men nearer than 1.2 m push: they are moved apart and share the speed with which they met, by weight (OVR, 브루저 double). Nobody can stop a dribbler; the man in his way steps aside and they pass shoulder to shoulder.
- A tackle pressed 2.3 to 6 m from the ball is a lunge of 0.25 s: it is decided when the foot is there. Further off it is nothing and costs nothing. The next one comes 0.7 s after one that was fought out, 0.4 s after a lunge into nothing; what a hand presses up to 0.35 s too early waits (`st.hand[side].keep`).
- The same press at a sprint (`s`, gear over a half) from 2.3 m on is a 슬라이딩: `slide`, `hold`, at 1.45 times his speed. For 0.42 s his feet, a metre ahead of him, may meet the ball, once: 74 % between equals, never against a dribble. Won, the ball rolls free at 7 m/s through the two of them and the other man falls (`fall`, `getup`); won or not he is up again after 1.1 s and tackles again after 1.4. `slide(st, i)` begins one, for whoever wants it. An act's `v` 1 = it has met the ball.
- A hand that sends him roughly at the opponent with the ball sends him at him: within half the space between two keys (22.5 degrees) he takes the way that meets him, from 40 degrees on he goes exactly where the stick says. Without the ball, up to 14 m, on every device; never for the computer.

`st.hand[side]` = what the choice of the steered man goes by (`newHand`); `st.swT[side]` > 0 = the game changes nobody.

Helpers of `live-base.js`: `event`, `startAct`, `busy(p)` (can do nothing now), `kicking(st, i)`, `stun(st, i, s)`, `dangerOf(st)`, `rnd(st)`, `gauss(st)`.

**Seams**
- `targetOf(st, i, help)` (brain) → `{ x, y, run: 0.8 }` (`run` = share of his top speed), if it likes with `sprint: true` and `face: 1.57` (where he looks on his way). `live-move.js` moves him; it alone knows acceleration, turning and stamina.
- `botInput(st, side)` (brain) → any fields of the input message (8). The computer plays through the same door as a hand. Everything a man decides is in seconds of his own, never in steps (15, `MINDS`).
- `heed(st)` (brain), once a tick before anything is pressed or moved: the heads see and give out the jobs. `helpers(st)` → `[presser, cover, who goes for a loose ball]` of each side, -1 where there is none, never the man who is steered; the presser tackles by himself (`tackle(st, i, true)`). `slider(st, side)` → who throws himself at the ball now, or -1.
- `whyOf(st, i)` → one line of text, for looking on: what man i sees, his job or his options with what they are worth, and what he does.
- `aimOf(st, i, mx, my)` (physics) → whom a pass finds with that stick, or -1 (into space). No dice in it: `st.next` marks this man before the press, and the pass goes to him.
- `keeperPlace`, `guard`, `PLAYED` = { reach, save, smother, heads, head } (physics): where the keeper wants to be, when he dives, what hands and heads do with a ball in reach.
- `startAct(st, i, 'dive', { dir, v, hold: true })`: the act has his body. Until it is over he goes on the way he went, slower and slower, whoever steers him. Set `p.vx`, `p.vy` when you begin it.

## 6. Contact and acts

A kick has a wind-up. **The act starts in the tick of the press, the ball leaves in the contact tick** (`act.t === act.hit`), 60 to 120 ms later (`WINDUP` now: pass 67 ms, shot 83 ms), and the kick's event is said in that same tick: boot, ball and sound agree. A kick that has begun is played: nobody takes the ball off him meanwhile. A first-time kick (pressed up to `FIRST_TIME_S` = 0.5 s early) winds up while the ball arrives and leaves the moment it is there. While the kick key is held at the ball the act is `charge`; letting go turns it into the kick, and a pass then needs only what is left of its wind-up.

An act = `{ kind, t (since it began), len, hit (contact, -1: none), dir (where it goes), v (0..35, meaning by kind) }`, in seconds in a frame. Heights in `v` are tenths of a metre at the contact. Ordinary lengths are in `live-words.js`; an act may bring its own.

| Kind | len / hit s | `v` | Begun by, for |
|---|---|---|---|
| `charge` | .9 / - | | the leg goes back and stays there while the key is held |
| `pass` | .33 / .067 | | a pass along the ground |
| `long` | .45 / .083 | | 로브 |
| `shot` `finesse` | .45 / .083 | | a shot, a curled one |
| `volley` `header` | .45 / .1, .5 / .12 | height | a shot or a pass out of the air: the event says which |
| `trap` | .25 / 0 | height | first touch: foot under .5 m, thigh to 1.1, chest above |
| `skill` | .6 / - | which trick | the dribble |
| `tackle` | .35 / 0 | | standing tackle, won or not |
| `slide` | .7 / .12 | 1 = has met the ball | sliding tackle, `hold` |
| `block` | .35 / 0 | height | the ball hits a body that stands in its way |
| `stumble` | .55 / - | | off balance (`stun`) |
| `fall` `getup` | .4, .45 / - | | on the ground, up again, both `hold` |
| `dive` | .8 / .25 | height | keeper, `dir` the way he goes, `hold`; his `hit` is when he expects the ball (.03 to .36), `len` .5 more, and becomes the tick in which his hands meet it |
| `catch` `parry` `punch` | .4 / 0, .4 / 0, .45 / .1 | height | keeper, standing or jumping |
| `throw` `punt` | .5 / .2, .55 / .2 | | keeper gives the ball on |
| `cheer` `sad` | 3.4 / - | 0 the scorer, 1.. the others | after a goal |

An act that ends early is simply replaced. What stands at its contact at once begins with `t: ACTS[kind].hit` (a header, a punch, a keeper who spreads himself).

## 7. Events

`event(st, 'steal', { actor: 9, other: 0, power: 0.6, extra: 1 })` puts one into the ring `st.ev = { n, list }` (the last 12):

```js
{ n: 21, tick: 464, name: 'steal', actor: 9, other: 0, x: 90.9, y: 50.1, z: 0, power: 0.6, extra: 1 }
```

`n` runs on without gaps, so nobody misses one when two fall into a tick or a picture is lost; every screen tells each once, when the drawn moment reaches its `tick` (`Film.news`). `x y z` = the ball unless said. `power` 0..1, 1 = 45 m/s. A name an older page does not know does nothing there.

| Name | actor, other | extra (else 0) |
|---|---|---|
| `pass through lob long throw punt` | kicker, whom it is for | `pass` 1 = kick-off |
| `shot finesse power chip volley header` | shooter | `shot` 1 = 승부차기, other = keeper |
| `touch` | who touches it, who kicked it | 0 taken, 1 it was meant for him, 2 it came off him |
| `bounce` | who kicked it | power = speed of the fall |
| `board` | | 0 left, 1 right, 2 top, 3 bottom |
| `post` `bar` | shooter | `post` 0 upper, 1 lower |
| `net` | shooter | side that scored; power = how hard |
| `catch` `parry` | keeper, shooter or kicker | 1 = it was a shot |
| `steal` | winner, who lost it | 0 off the foot, 1 by a tackle |
| `slide` | who slides, whom he meets | said when his feet meet the ball: 1 = he won it (counts as won), 0 not |
| `clash` | the heavier, the other | power = how fast they met / 18 m/s; about 35 a match |
| `dribble` | dribbler | |
| `style` | whose 플레이스타일 works | bits by place in `STYLE_IDS` |
| `miss` | shooter | how far past the frame, tenths of a metre |
| `whistle` | | 1 = the match begins, 0 = goes on |
| `danger` | | attacking side; said when `danger` rises over .6 |
| `goal` | scorer, assist or -1 | side that scored |
| `own` | who put it in | side that scored |
| `late` | | 15 = seconds left |
| `end` `extra` `pens` | | full time, 연장전, 승부차기 |
| `pkin` `pkno` | kicker, keeper | |

A shot off a post says `shot`, then `post`; a goal says `goal` (or `own`), then `net`, in one tick.

## 8. Input

One message per side, whole every time, read by `readInput()` (strict, bounded; every field but the stick may be missing):

```js
{ mx: 0.71, my: -0.71, a: 3, b: 1, c: 0, g: 0, l: 0, w: 0, x: 0, r: 2, p: 64, h: 0, s: 1, t: 134, k: 0, kn: -1 }
```

| Field | Means | Field | Means |
|---|---|---|---|
| `mx my` | the stick, -1..1 | `p` | power of the last shot 0..100 (70) |
| `a` | 패스, without the ball 태클 | `h` | 1 while a kick key is held at the ball |
| `b` | 슛, without the ball 태클 | `s` | 1 while 전력 질주 is held |
| `c` | 드리블 | `t` | my plan 0..242, -1 = as it is |
| `g` `l` | 스루 패스, 로브 | `k kn` | 승부차기: way 1..3, for kick number `kn` |
| `w` | 선수 바꾸기 (only without the ball) | `x` | 건너뛰기 |
| `r` | the key one runs with went down: with an opponent there (`beside`) a 드리블, else nothing but the sprint of `s` | | |

`a b c g l w x r` **count presses**: a message that comes twice is one press, a lost one loses none. A press is played once; early kicks wait in `st.buf`, counted in match time.

**One scheme on every device** (`live-input.js` `KEYS`, `BUTTONS`; no key means two things, a test sees to it). The first three rows are enough to play and are what the game teaches; nothing below them is needed to win.

| To do | Keyboard | Touch | Gamepad |
|---|---|---|---|
| move | arrows, W A S D | the stick `#lv-stick` | left stick |
| 패스, 슛, 태클 | **Space**: with the ball let go within `HOLD_MS` 220 = pass, held = shot, full at `CHARGE_MS` 750; without it a tackle at the press | `#lv-a` 패스, `#lv-b` 슛, both 태클 without the ball | A; B or X |
| 전력 질주, 드리블 | **Shift** held = `s`; the press beside an opponent = 드리블 (`r`) | the stick at its rim; `#lv-c` | RT; LT or the right stick |
| 선수 바꾸기 | Q U, or Shift tapped (under 200 ms) without the ball | `#lv-c` without the ball | LB RB, the right stick |
| 패스 / 슛 / 드리블 alone | J Z / K X / L C | | |
| 스루 패스, 로브 | E I, R O | `#lv-a` slid away, held 260 ms | Y, A held |
| plans of `PLANS` | 1..5, **T** = the plate | buttons `data-act="plan"` | the cross: up 압박, left 점유, right 역습, down 수비, the same again 균형; Back = the plate |
| 일시정지, 마이크 | P Escape, M | `#lv-pause`, `#lv-mic` | Start |

- With the ball, or while a pass is on its way to my man, a kick key draws the leg back at once (`h`) and decides when it is let go; kicks of their own keys (J, E, R) go at the press. The last press counts: it takes the place of the kick being gathered.
- Everything held is let go when the window loses the keyboard; 연습 then stops by itself. Nothing pressed while the match stands still is played later.
- In the 승부차기 up / Space / down. 확인 of the 조작법 card is also Space, Enter or A.
- `coach.js` has its own copy of `HOLD_MS`.

`MatchInput(root, win, host)`: what it asks of the screen stands at its constructor. `input.hand(now)` → `{ power: 0.4, shot: true }` or null; `input.setPlan(code)`. **Words that name a button** come from `input.names` (`{ way, kick, pass, shot, run, skill, other, through, lob, plate, pause }`), which follow the device in use; the screen also has it as `data-in="keys" | "touch" | "pad"` on its root. `#lv-pad` has `data-ball="1"` while my side has the ball. The stick has the class `is-run` while he sprints by it, a touched button `is-down`.

`live-pad.js`: `readPad(win)`, `rumble(win, ms, strong, weak)` for what `feltOf(ev, me, mine)` names (only while a pad is played with and 화면 흔들림 is on), and `padMenus(win, match)`: over every other screen the cross and the stick move the focus, A presses, B goes back. Whoever makes a screen has to do nothing for it but use real buttons.

**2026-12-23.** The kick key is a shot from 180 ms on (`HOLD_MS`) and its gauge is full after 480 ms (`CHARGE_MS`). Shift counts as held whenever any key message says so (`e.shiftKey`), and gives 88 % of the sprint even out of breath (`SPENT_K`). In the first 3.9 s of a goal no press is 건너뛰기, and the ways never are.

**패스 보정** (`live-kick.js` HELP): only for a side played by hand. The stick is read wider, a man whose way is shut counts less, the ball leaves half as inexact and goes to the free side of him, and a plain pass goes into space only where no opponent can be first.

**The end** (`live-sim.js` goesOn): when the time is up and the side on the ball is level or one goal behind, play goes on with the clock standing (90+) until the other side has the ball, a goal, or `ADDED_S` 20 s.

## 9. The frame: what every screen and sound works from

`frameOf(st)` on the host, `readSnap(picture)` at the guest, `mixFrames(a, b, u)` between two:

```js
{ tick: 789, clock: 11.55, phase: 'play',              // 'ready' 'play' 'goal' 'over' 'pens'; clock = seconds played
  score: [0, 0], et: 0, soon: 0, win: -1,              // et 1 = 연장전; soon 1 = the first whistle is less than 0.45 s away; win = side that won, -1 = by the score
  ball: { x: 132.09, y: 49.69, z: 0, vx: 16.8, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1 },
  players: [ /* 14 x */ { x: 130.93, y: 49.69, vx: 7.75, vy: -0.28, dir: -0.036, run: 0,
    act: { kind: 'pass', t: 0.067, len: 0.333, hit: 0.067, dir: 0, v: 0 } } ],     // dir = where he looks; act or null
  ctl: [2, 10], next: [-1, 9],                         // each side's steered man, and whom its next press chooses
  drb: [1, 0.4], sta: [1, 1],                          // of the steered men: dribble ready 0..1, stamina 0..1
  plan: [134, 121], mood: ['', ''], danger: 0.77,      // mood '' 'push' 'hold'; danger -1..1, + = home attacks
  goals: [{ side: 0, slot: 2, minute: 31 }],           // slot < 0: own goal of man -(slot + 1) of the other side
  events: [ /* the ring of 7, oldest first */ ],
  pk: null }                                           // or { n, side, sc, stage, t, picked, kd, gd, goal, log, toss }
```

- Read only. The guest's newest frame has speeds 0; the drawn one has them.
- A frame is drawn between ticks: `tick` and `act.t` are not whole. Interpolate nothing yourself.
- `live.js` adds `hand` (the kick being gathered). A story may add `cam: { x, y, zoom }` (the pitch's point in the middle of the picture; zoom 1 = the usual size, less = closer), `story: 1` (no ring, names, gauges, marks), `marks: [{ n, x, y, x2, y2, u }]` (the numbered passes of a replay, drawn as far as `u` 0..1) and `tense` 0..1 (the edges of the picture grow dark: the last seconds of a close match).
- Who makes frames himself (scenes of simulated matches) gives every field: `next [-1, -1]`, `drb [1, 1]`, `sta [1, 1]`, `plan [121, 121]`, `mood ['', '']`, `danger 0`, `et 0`, `soon 0`, `win -1`, `goals []`, `events []`, `pk null`, `run 0`, `act null` where he knows nothing.

## 10. The picture: a frame on the line

`snapOf(st)`, at most `PICTURE_MAX` = 650 letters. An ordinary one has 320, the longest seen 508, the longest possible 611: **about 40 letters are left for everybody together.** Numbers inside texts are base 36 with fixed widths.

```js
{ n: 789, c: 693, ph: [1,0,-1], sc: [0,0], p: 'abz4dz7jx2cr…', h: 'ztzxztzx…', b: [13208,4969,0,-1,-1,0,0],
  ct: [2,10,-1,9], g: [100,100,100,100], r: 0, a: '21040k05000', e: [26,'0002zams4ap0012000'], gl: '', t: [134,121,0,0,77] }
```

| Field | Holds | Letters |
|---|---|---|
| `n c ph sc` | tick + 600 (the steps are counted from before 0, below), clock in ticks, [phase, et + 2 x soon, win], score | up to 50 |
| `p h` | 14 x (x, y in cm, 3 letters each); 14 x direction (2 letters, 0.28°) | 126 |
| `b` | ball x y z in cm, owner, to, spin side and back in % | up to 38 |
| `ct g r` | steered and next; dribble and stamina in %; who sprints, bits | up to 50 |
| `a` | 11 a man in an act: man, kind, t, len, hit + 1, dir, v | 11 each |
| `e` | [last n, 18 an event of the last .25 s, newest 5, in a 승부차기 3]: age, name, actor, other, x, y, z, power, extra | 18 each |
| `gl` | 3 a goal, the last 12 | 3 each |
| `t` | plans, moods, danger in % | up to 20 |
| `pk` | 16 numbers, only in a 승부차기 | up to 52 |

`readSnap` is strict: a field that is missing, too long or out of its bounds makes the whole picture nothing. Only words are forgiving: an act or event this page does not know is left out.

**To add something:** first ask whether the guest can work it out from what is there. Then: a word goes to the **end** of its list in `live-words.js` (at most 36 acts). A field gets a fixed width or a bound, a line in the table above, a check in `readSnap` and its worst case in `tests/live-snap.test.js`, which must stay under 650. Raise `LIVE_VERSION` when an older page could not read the picture or would play the match differently; a new word at a list's end needs none.

## 11. View

`createMatchView(box, options)` in `view/match-view.js`, used by `live.js` and by the scenes. It puts its own elements first in `box` and leaves the others alone.

```js
const view = createMatchView(stage, { me: 0, kits: [{ id: 'DT', shirt: '#fbf8ee' }, { id: 'KL', shirt: '#ff7a3d' }],
  venue: 'night', cup: false, quality: 'auto', reduced: () => false, fx: () => true });
view.setTeams(teams);                       // [home, away] as liveTeam(): { name, formation, players: [7 x { id, name, pos, ovr, ps }] }
view.cue(ev); view.setFrame(f); view.draw(now); view.resize(); view.destroy();
```

- `me` 0 | 1, -1 = a scene (nobody is marked). `quality` 'auto', or one of `GRADES` in `view/scenery.js`: 'low' 'mid' 'high' 'top' (the setting 낮음 보통 높음 최고). `reduced()` and `fx()` are asked again whenever they matter.
- Per picture: `cue` for each new event, then one `setFrame`, one `draw(now)` (ms). `draw` in phase `over` is a still.
- Kits: `KITS` of `match-view.js` is the pair `live.js` passes and the scoreboard colours. `id` DT KH SY KL PP; `KIT` of `figure.js` holds what belongs to an id (shorts, socks, pattern, numbers) and the two keepers' own. Mine is DT (paper) on both screens; my keeper is green, theirs pink.
- Files: `match-view.js` = canvas, scale, order, what is written over the picture. `actors.js` = a frame → where 14 bodies and the ball are, with feet that stay on their spot of grass. `moves.js` = the key attitudes of every act (`u` -1 it begins, 0 the contact, 1 it is over). `figure.js` = a body on the paper: `drawMan(ctx, joints, inks, look, number)`, in metres.
- The picture reads `act` for what a man does and only his way over the pitch for how he steps: an engine that moves him 3 m makes him walk 3 m. During `goal` the men of the frame stand; the view lets the scorer run to the corner flag and his mates to him, and has everybody back for the next `ready`.
- A small stage shows fewer metres: a standing man is at least 58 px tall (46 on a phone).
- Numbers on backs: `shirtNo(team, slot)` (`live-sim.js`), the same on the pitch and in the HUD.
- `next[me]` marks the man a pass goes to (with the ball) or the man the switch gives (without it): only on my own screen, only mine.
- No canvas context (jsdom) = no picture, no error, and `__ldtView` still answers.

**What the view says of itself.** While a view lives, `window.__ldtView` gives what is on the screen, from the drawing's own numbers for the picture that stands there, never from the frame. For tests; the game does not read it.

| Call | Gives |
|---|---|
| `drawn()` | `{ players: [{ x: 130.9, y: 49.7, deg: 88 }], ball: { x: 132.9, y: 49.7 } }`: feet and the ball's middle as drawn, metres |
| `view()` | `{ stage: [left, top, width, height] px, x, y, w, h, k }`: the part of the pitch that shows, shake and zoom included, px per metre |
| `sizes()` | `{ ball: 0.86, body: 2.6 }`: drawn radius of the ball, a radius that holds a body seen from above, metres |
| `body(i)` | `[x, y, r]`: the disc that holds man i as he is drawn. He stands up from his feet (6.4 m of the pitch tall), so its middle is some 3 m above them |
| `marks()` | `{ mine, opp, next, offs: [], gauge: { shot, isShot, drb } }`: the names that are marked now ('' = nobody): my man, their man with the ball, whom my pass goes to, my men outside the picture; `gauge` null = away |
| `pose(i)` | text that changes with a drawn act ('shot -0.7'); '' for running and standing |
| `feet(i)` | `[[x, y], [x, y]]` the drawn feet on the pitch |
| `me()` | whom the ring is under, or -1 |
| `hideActors(on)` | the pitch without men and ball |
| `pitchLines` | the markings as drawn (`ground.js pitchLines`) |
| `hud()` | boxes `[left, top, width, height]` px of what is written into the canvas: names, tabs at the edge, the gauge, logos |

## 12. Scenery: what lies behind the men and in front of them

`match-view.js` (figures) owns canvas, transform, men, ball, ring, names. It asks `view/scenery.js` (stadium) for the rest and never looks behind it:

```js
const scenery = createScenery({ venue: 'night', inks: ['#fbf8ee', '#ff7a3d'], me: 0, cup: false, quality: 'auto', reduced: () => false,
  canvas: (w, h) => null });                // an empty canvas of that many pixels, or null
scenery.fit(k, dpr);                        // the picture shows k of its pixels a metre, dpr of them to a pixel of the screen
scenery.cue(ev, frame, now);
scenery.under(ctx, cam, frame, now);        // ground, marks on it, crowd, the light after a goal, dust, a shot's stroke, the goals' backs
scenery.over(ctx, cam, frame, now);         // the goals' fronts, turf in the air, paper from the roof
scenery.busy;                               // still being painted
scenery.destroy();
```

- `ctx` takes metres of the pitch: `setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k)`; `cam` = `{ x, y, w, h }`, from `Camera.follow(frame, now)`. Order: `under` → shadows → ring → men and ball by `y` → `over` → names. The ground is sharpest when `cam.x * k` and `cam.y * k` are whole numbers.
- `me` 0 | 1 = whose screen it is (after a goal the light goes to my scorer, or my lights go down), -1 a scene. `cup` = a match that is won ends in paper (without it only `final` does). `inks` = the two shirts: crowd, flags, benches, score board.
- `WORLD` (`ground.js`) = 191.5 x 126 m from (-17, -16) is all there is to see; the pitch lies at `(0, 0)`, the camera keeps inside it. The far stand begins at `y` -3.6, the rows behind the goals 6.7 m behind the line.
- **Painting:** `fit` begins it, `under` does a few ms of it in every picture (4 beside an older size, 14 the first time, when a plain ground stands there for a quarter of a second to one). The same size again costs nothing, a new one waits until nobody has asked for another for 0.14 s. All pictures together stay under 60 MB: at most 20 px a metre for what stands still, at most 16 for the people, less when the rest would not fit. That is 'auto' and 'high'; 'low' 9 px and 20 MB, half of what flies; 'mid' 14 px and 34 MB; 'top' 26 px and 118 MB, for 4K screens only.
- **Phase `over`:** the crowd and the paper go on for 9 s, then the picture stands: whoever wants to see them keeps calling `draw`.
- **The goals** stand where the ball feels them: posts and bar 0.68 thick, right outside the mouth (`FRAME` of `goal.js` = `FRAME_R` of `live-ball.js`). The upper post is painted by `under` (whoever stands in the mouth is before it), the bar and the lower post by `over`; where they lie over the ball it shows through them.
- **What an event does:** `shot power finesse chip volley header` a brush stroke in the shirt's ink from the boot to the ball until `touch parry catch post bar net pass` ... ends it, turf (bits of earth on the earth ground, nothing on hard floors) by `power`; `slide` and dives a mark that stays; `net` the side that is hit gives way and swings back (`netHit`); `post bar` the frame trembles and strokes fly off the place; `board` it bends; `goal own` light, flashes, joy and dismay; `miss post bar` a groan; `parry catch` (`extra`), `dribble`, `steal` (`extra`) hands; `late` hardly anybody sits; `end` joy, paper. `danger` makes the people at that end stand up; after 9 s with little of it one side claps, then the other, then in a great ground a wave runs round. **Feet** need no event: from `vx vy` in phase `play` come crumbs behind a sprint (dust on earth) and more of them where a man turns or stops hard; running leaves no mark. With `reduced()` nothing moves by itself, nothing flies, no flash: moods, stroke, marks and light stay.
- `VENUES` (`venues.js`, imports only the inks) is the one table of places, for menus too: `lawn dirt cage turf track roof stand bowl final court night derby hall`, each `{ a, b, shade, line, two, back, far, crowd, light, sky, ground, bench }`. All are painted alike (`groundJobs`): two clean stripes `a` `b`, on `court` `roof` `hall` the areas and the circle in `two`, clear lines, a darker edge; no blades, no earth, no planes of light, no clouds. The nine of grass wear the published game's green. `light` day | night: by day no light answers a goal. `ground` grass | dirt | paint | court | floor says only what flies and what mark a slide leaves. The ball reads on every ink at 3.5:1, the lines at 3:1; on inks darker than a tenth of white every kit does at 3:1, on the brighter ones the men's black outline does.

## 13. Show: the stories round the play

`createShow({ box, view, sound, me, reduced, again })` in `view/show.js`; `live.js` calls it for every picture:

- `setTeams(teams, names)`, `destroy()`
- `frame(f, now)` → the frame to draw: `f`, or one of its own (kept frames for a replay, a frame with `cam` and `story`). It sees every frame that is drawn. For a replay's events it calls `view.cue(ev)` and `sound.event(ev)` itself, with `again: 1` and the number `n` they had: nothing shakes, no whistle, no word.
- `skippable`: a story is on that any key or touch cuts short. The press goes out as `x`.
- `end(r, done)`: the match is over (`r` as `onEnd` has it: `score win pk stats`). It draws by itself: winners and losers 2.3 s, the best man (`bestPlayer`) with what he did 3.2 s; any key or touch cuts it short; then `done()`, once, at once where there is no picture. The result comes in `done`. The match screen asks for it in a match against the computer only (`live.js lastStory`), the scenes of a match one watches always.
- `again(goals)` false = this goal is not shown again (its celebration stays).
- While a story has words of its own the stage carries `data-story` (`intro goal against replay extra won lost draw best done`), and `.lv-banner` and `.lv-pop` stand back (`highlight.css`, classes `sh-`).
- The replay works from what this screen has drawn (`view/tape.js`: copies of the last 8 s, made once and written over), so the guest sees his own match and nothing travels for it.

**The director** (`view/direct.js`, 2026-12-25), inside the show:

- `new Director({ view, tape, reduced, strap(say, shot), again(ev) })`: `tell(shots, f, { lead, done })` from the frame f on, `frame(f, dt)` → the frame to draw or null (the match itself), `drop()` back at once, `stop()`, `on`. A shot = `{ kind 'face' | 'half' | 'two' | 'stand' | 'slow', who, with, s, mood, at, from, rate, say }`. `lead` = afterwards the last so many seconds of the match are seen again, wide, up to f.
- Its frames have `story: 1`, a tick far from the one before (every shot is a cut) and `cam = { on (a man: the picture stands by his head), shot, side, up, zoom }` or `{ x, y, zoom }`.
- **Faces:** `f.looks = [{ i, a (where on the plan he looks, π/2 = at us), up (rad, his chin; more is up), mood 'joy' | 'hope' | 'regret' | 'focus' | '' }]`; `actors.js pose()` turns the head and keeps `man.mood` for as long as he is seen. An expression is put on there and nowhere else.
- `createShow` has for it `hold(ms)` (only a 연습: `createPractice().hold`; null = nothing ever waits), `free()`, `left(f)`, `stands()`, `self` (scenes that play by themselves), `stir()` (any key, finger or button), `react(f)`, `after(f)`, `half(f)`, `telling`.
- **A man from near** (`view/closeup.js`, `game/closeups/`, `game/closeups-list.js`): 'face' and 'half' are no larger 2D man but a drawn sheet of him. Their frames carry `near: { i, shot, mood, kind, t }`, and while the sheet is here `MatchView.paint` draws only him, sharp at device pixels, before a soft dark picture of this ground (made once per shot). `canNear(i, mood)` = there is a sheet for him at all; `bring(i, mood)` fetches the file, `nearing(i, mood)` unpacks and dyes it in a worker, `near(i, mood)` = it is ready, `behind(i, shot, mood)` paints what is behind him. No sheet, or not ready in time: another shot or none, never a blurred face.
- **The cut** to a story and back is the replay's blade (`WIPE_S` 0.26 s in, as long out; none with motion reduced): the picture changes only while the blade stands over the whole stage. `show.coming` = the blade is on its way, `cancel()` = the story does not come, `expect(by, moment)` lets the scenes name the man beforehand so that his sheet is here.
- `Director.remains` = seconds until the last shot is over (it was called `rest` until 2026-12-27, like the method that puts the men to rest, and so was never a number). `SEAM` in `view/show.js` = where the picture stands before HYPERLAB begins. `TAPE_S` = how long the tape runs on after a goal (`on`) and how much before the goal must still be on it then (`before`): who lets it run on longer makes it longer.
- `MatchView.soon(i, zoom)` and `sharp(i)` are only for the 2D man of the goal scene: `soon` fetches the large face of man i, `sharp` says whether it is here (true too for a man who has none).
- `data-story` is `cut` while a shot of its own is on.
- **The word of a replay** (`view/title.js`): `titled(at, kind, { form: 'full' | 'short', small })` asks for a cut that carries it, `leadOf(form)` s before `at`; `title.sign(kind, small)` for the time after it. A shot with `title` (and `small`) brings both by itself, 'slow' brings 'replay'.

The match itself waits, on both screens alike, for `STOPS` = { start 8.5, goal 13.8, again 1.2, extra 2.2 } seconds (start was 1.6 until 2026-12-26, `LIVE_VERSION` 20: the two teams walk out and stand in a row, view/lineup.js. The steps of a match are counted from -414 on, so that the whistle after the whole way in is step 96 as before and every seed plays the match it played; `soon` tells the picture that somebody has cut the way in short; goal was 6.8 until 2026-12-25, then 10.4, and is 13.8 since 2026-12-26, `LIVE_VERSION` 16, so that the whole replay from above is seen before HYPERLAB; `LIVE_VERSION` 18, the same day: a keeper does not take a ball into his hands that a man of his own side kicked to him (live-keeper.js save; `LIVE_VERSION` 19, the same day: a keeper jumps for a ball that comes to his hands above 1.9 m, 0.26 s before it is there, and in the air his hands are 0.35 m higher, so the same seed plays another match); `LIVE_VERSION` 17, the same day: the replay begins 3.25 s after a goal and a press of `x` counts from 3.4 s on (3.9 before), the replay from above runs at the speed of life again and HYPERLAB at 0.75 of it; `LIVE_VERSION` 15: the owner asked for the replay and HYPERLAB at 0.75 of life up to the shot and 0.5 from the shot to the goal, and for HYPERLAB to go on until the scorer runs off): a story must fit into them, so show sets these numbers. A goal: 0.45 s the net and a breath, until 2.7 s the scorer and his mates, then the replay. When everybody who plays by hand has pressed `x`, `start` and `goal` end 0.4 s later; one of two waits for the other.

**The camera** (`view/camera.js`): `Camera({ reduced, fx, me }).follow(f, now, w, h)` → the part of the world, for a stage that shows w x h metres at zoom 1. The side with the ball has three fifths of the picture before it; my man and the man my pass goes to are kept in it; `ZOOM` 1.09 in the build-up, 0.85 at the goal. `fx()` = how much shaking is wanted: 0 off, 0.5 weak, 1 normal (true and false count as 1 and 0). The view's `eye()` = where it stands, `home(f)` = where it would stand for this frame, `size()` = the metres at zoom 1, `standsAt(i)` = where man i is drawn, `steps(i)` = how often a foot of his has come down so far (for `s.step` of the sound).

**A match that was not played by hand** (`view/reel.js`; since 2026-12-23 `stadium.js` only shows a waiting 승부차기 with it, ordinary matches are played by hand or give their result at once): the stored match says who scored, for whom and when; the engine plays attacks (`attack(side, seed)`, somebody presses the attackers' keys) until one ends that way (`search`, a generator, a few ms a picture), and `createReel` shows it in the same view with the same stories. An attack is a number, so the same match shows the same scenes. It reads results and changes none; who passed is not said, the stored match does not know it. `stand` and `kick` do the 승부차기 with the aims 0 up, 1 middle, 2 down. No canvas: `null`, and `highlight.js` draws its own scenes.

## 14. Sound

`createMatchSound({ sfx, me })` in `snd/match-sound.js`, called by `live.js`, the show and the scenes:

- `event(ev)`: every event at the moment it is drawn.
- `scene(sceneOf(f, { me: 0, left: 138.5, venue: 'night' }))` before every picture: `{ phase: 'play', danger: 0.77, possession: 0, score: [0, 0], time: 11.5, left: 138.5, pace: 7.7, run: false, venue: 'night', man: 2, has: true, men: [ /* players of the frame */ ], ball: [70.4, 40.1], win: -1 }`. `man` = my steered man (-1: nobody's), `pace`, `run`, `has` (the ball is his) = his, for his steps (two to a stride of `1.25 + 0.37 * pace` m, as the drawn men step) and his touches on the run. From `men` it hears what bodies do without an event: a lunge, a slide, a fall, a keeper's leap and landing. A picture that counts them may add `step` = how many steps he has made: then each is heard as his foot comes down. `venue` sets the ground under the feet, the echo and how many people there are (`crowd` of `view/venues.js`).
- `stop()`: after an `end` the ground sinks by itself over seconds; without one, or a second time, everything fades at once.
- An event whose `n` was told before is a replay: only the ball and the bodies sound, softer; nobody whistles and the crowd does not answer again.

A kick's sound falls on its event (the contact), never on the press. For tests `window.__ldtSound` = `{ names, play(name, { power, pan }), warm(), log: [{ name, at }], now }`: every name can be played alone (`crowdGoal`, `crowdNear` ... are the answers of the crowd); `at` = `performance.now()` when it is heard. How the pieces hang together: `snd/sound.js` (one object for the shell), `mixer.js` (buses, ceiling, voices), `sounds.js` (every sound by name, how loud), `bank.js` (where it lies in its file), `crowd.js`, `music.js` (the songs' fader), `volumes.js`, `synth.js` (made voices where a file is missing), `desk.js` (how a match finds all this). The four sliders (음악, 관중, 효과음, 화면 소리) are one piece of markup with its behaviour, exported by the sound track, placed by the UI.

## 15. Plans, moods, levels

A plan = `{ mentality, line, press, width, tempo }`, each 0, 1 or 2 (1 = 보통), sent and stored as one number: `planCode({ line: 2, press: 2, mentality: 2 })` = 134, `planOf(134)` gives it back, 121 = everything 보통. In the state: `st.plan[side]`; it may change at any tick.

| Axis | 0 / 1 / 2 | What a step moves, at least | What it costs |
|---|---|---|---|
| `mentality` 성향 | 수비적 보통 공격적 | who goes along: our block with the ball ± 8 m, 3, 2 or 1 stay behind the ball, more runs in behind, a shot sooner: shots ± 15 % | men behind the ball |
| `line` 수비 라인 | 낮게 보통 높게 | the back line without the ball ± 8 m asked for, 4 at least seen | the space behind, or the midfield |
| `press` 압박 | 약하게 보통 강하게 | from how far up the pitch they go at the ball (half, 72 %, all of it), the nearest man's distance ± 1 m; 2 = the cover comes along | stamina, holes |
| `width` 폭 | 좁게 보통 넓게 | half the width of the team with the ball 37 ± 6 m, the block without it too | the middle, or the wings |
| `tempo` 템포 | 느리게 보통 빠르게 | how long he looks first (0.62 s ± 35 %), how much a pass counts the longer he has it; kicks ± 15 % | errors, or slow attacks |

A step must be seen from the stands and felt in the hands. No plan is better than all others by more than about 5 points of result.

- `PLANS`: 균형 121 · 점유 67 · 역습 190 · 압박 134 · 수비 90. `presetOf(code)`, `planSay(134)` → `{ name: '압박', gives: '빠른 탈취 · 중원 장악', costs: '넓은 뒷공간 · 큰 체력 소모' }`. `AXES` has all words. No screen writes its own.
- Mood: `moodOf(lead, left)` in the last `MOOD_S` = 30 s: behind `'push'` 총공격, ahead `'hold'` 지키기, else `''`. In the frame as `mood[side]`; `MOOD_NAMES` has the words. `'push'` moves mentality a step up, tempo half a step, line and press 0.6 of one; `'hold'` as much down (`ordersOf`).
- `LEVELS` 쉬움 보통 어려움 for 연습, a 친선 경기 led by the computer and a 한 판 (chosen on the 조작법 card, settled at the 확인), `st.lv` 0 1 2 (default 1). A level changes reaction, misjudgement, pressing and patience of the computer, never speeds, ratings or dice of the ball. Between two people it counts for nothing.
- Since 2026-12-27 ("난이도별로 차이 많이 크게") 쉬움 and 어려움 stand far from 보통, which plays as before to the last digit (tests/levels.test.js). Equal teams, win/draw/loss in percent of three imitated hands (work/level/tools): a beginner 59-67 / 27-32 / 6-9 on 쉬움, 4 / 10 / 86 on 보통, 0 / 1 / 99 on 어려움; an average one 99 / 1 / 0, 61 / 21 / 18, 12 / 14 / 74; a good one 100, 99, 71-74 / 14-16 / 13. More than that thinking cannot do: a harder 어려움 would need better men, which the rule above forbids.
- The team-mates of somebody who plays by hand think as `MATES` says, on every level the same.
- A side of the computer whose plan nobody gave (`createMatch({ plans })`) changes it by itself: it looks at the score every 20 s (`COACH_S`), comes out when it is behind and sits back when it is ahead.

**How a head works** (`ordersOf` and `MINDS` in `live-tactics.js`, `SHAPE` in `live-shape.js`, `CARRY` in `live-carry.js`: one table each)
- Seeing (`live-eyes.js`): where everybody is, he sees as it is; that the ball was kicked, won or lost he notices `react` .. `react + spread` s later (보통 0.27 to 0.37, 어려움 from 0.15, 쉬움 from 0.5; a team-mate's kick in 0.6 of that). Until then he plays by what he saw last. `st.eyes` = the last six turns of the ball. No head reads an input. Its dice are its own (`whim`), never `st.rs`.
- Jobs (`live-shape.js`, `st.mind[side].jobs[slot]` = `{ k, x, y, q, ... }`): without the ball `press cover mark zone wait screen chase cut`, with it `show help hold rest run lap under box chase`. A side gives them out every 7 ticks and one man after the other finds his place in between; who has a job keeps it until another would do it better by 3.5 m.
- On the ball (`live-carry.js`): `shoot pass back layoff through lob cross carry dribble hold clear`, each worth (chance that it works) x (goals it brings) - (chance that it does not) x (goals that costs). `st.bot[side].now` = what he has chosen. The level misjudges those numbers (`err`), never the dice of the ball.

## 16. HUD and screen

**What a HUD may read**, all in the frame `f` handed to `words(f)` on every picture (`me` = 0 | 1):

| For | Read |
|---|---|
| the man I steer | `i = f.ctl[me]`: `teams[me].players[i % 7]` (name, pos, ovr, ps), `shirtNo(teams[me], i % 7)` |
| stamina, dribble, shot | `f.sta[me]`, `f.drb[me]` (1 = ready), `f.hand` |
| who has the ball, who comes next | `f.ball.owner`, `f.next[me]` |
| plan, mood | `f.plan[me]` with `planSay`, `f.mood[me]` with `MOOD_NAMES` |
| time, score, how it stands | `f.clock`, `left(f)`, `f.score`, `f.phase`, `f.et`, `f.pk` |

To choose a plan during play: a button `data-act="plan" data-code="134"` anywhere in the screen (works today), or `setPlan(code)`. Nothing else in the HUD may touch the match.

**After the match** `onEnd(r)` has `r.stats` = `{ men: [14 x { goals: 1, assists: 0, shots: 3, on: 2, passes: 14, done: 11, steals: 2, saves: 0, dist: 1043, top: 9.8 }], own: 54, score: [2, 1] }` (`own` = home's share of the ball in %, `dist` m, `top` m/s; null when the line broke on the guest's side) and `bestPlayer(r.stats)` → his place 0..13, `ratingsOf(r.stats)` → the 활약 of all fourteen (`ratingOf(man, { gf, ga, keeper })`: from 6.0, 3.0 to 10.0; the best player always has the highest). Never shown during a match.

**Save fields** (`logic.js`): `settingPlan(save)` 0..242, `settingLevel(save)` 'easy' 'normal' 'hard', `setSetting(save, 'plan' | 'level', value)`. Only stored while not the usual one; an old save without them opens as before.

**Hooks that stay** (tests, coach and sound look them up; `live.css` belongs to the UI):
- ids `lv-keys lv-voice lv-mic lv-mic-lv lv-spk lv-spk-lv lv-vsay lv-pause lv-howbtn lv-n0 lv-n1 lv-s0 lv-s1 lv-clock lv-stage lv-pop lv-pk lv-pk-sc lv-pk-marks lv-pk-say lv-pk-btns lv-paused lv-paused-t lv-resume lv-keysig lv-kcap-space lv-kcap-shift lv-banner lv-how lv-how-wait lv-how-ok lv-fx lv-end lv-end-text lv-pad lv-stick lv-knob lv-a lv-b lv-c lv-help lv-bet-say`
- the view's own, inside `#lv-stage`: `lv-world lv-tag lv-tag-opp lv-gauges lv-gauge-shot lv-g-shot lv-gauge-drb lv-g-drb lv-offs`. Figures may paint these instead; then `hud()` names their boxes and the lines of `tests/ui-jsdom.mjs` that look for them change in the same commit
- classes `lv lv-view view-head lv-board lv-team is-home is-away lv-kit lv-score lv-clockbox lv-stage lv-pop is-in lv-pk-b lv-kcap is-down lv-banner lv-how-* lv-ok lv-oks lv-end-btns lv-stick lv-knob lv-btns lv-btn is-a is-b is-c lv-vbtn lv-pausebtn lv-howbtn lv-fxbtn is-off lv-bet-chip lv-bet-chips lv-bet-h`
- `data-act`: `quit mic spk pause how how-close fx again back pk plan`

## 17. Between two browsers

JSON lines over two data channels (`live-net.js` explains each). What is whole every time and out of date a moment later, `s` and `in`, takes the quick one, without order and without a second try; everything else, and the last picture, the sure one. Where a browser has only the sure one all goes there. `hi` { v, name, team, b, t = my plan } · `go` · `ok` · `w` · `k` · `pz` · `s` { s: picture, o: [number of the newest input the host has, ...`bodyOf(st, 1)`: what moves the guest's man, vx, vy, plant, gear, spent, drb, cd] } (in the guest's frame as `own`) · `in` { n: its number, i: input } at every change, twice again after a press, and every 50 ms · `end` { g: every goal, st: packed statistics } · `mic` · `bye` · `ver` `nobet` `team`. Everything that arrives is checked, nothing is believed. The guest believes an `end` only when its own clock is there too.

## 18. House rules

- **Builder:** each `import { a, b as c } from './x.js'`, `import * as X from`, `export { a } from './x.js'` on one line; `export const | function | async function | class`. No `export let`, default export, top-level await, `import.meta`, circle. Folders in `game/` one level deep. New files are found by the builder and the stamp by themselves (at most 200).
- Comments in English, short, about why. Words for the player Korean, short, noun endings; moment words stay English ("Post!"). No emoji.
- An owner's rule is only changed where the owner changed it: 7 v 7, 150 s, boards instead of throw-ins, kick-off goes back, shots from inside 30 m on target, a shot passes a defender within 2.6 m, the dribble beats defenders, as fast with the ball as without, yellow circles for tackle and catch, both press 확인, three stops each.
- **Tests:** `node tests/<name>.test.js`. `live` `live-rules` (engine), `live-snap` (frame, picture, film), `live-line` (two browsers and a bad line), `live-input`, `view-scenery`, `view-stadium`, `view-camera`, `match-sound`, `demo-feed`, `build-single`, `match-contract` (this file against the code: a new word, field or number of an agreement stands here too). Your new rules go into your own file (`live-ball` `live-kick` `live-keeper` physics, `live-move` movement, `live-ai` brain, `view-figure` figures). A test that pins an old number changes together with the rule: say which. The last line of `update.test.js` (the stamp) fails in every track: only the merge stamps, nobody touches `version.js` and `version.json`.
- **Measuring the engine:** `scoring/sim/adapters/m13.mjs` (in the loop's folder, not in this tree) loads it. Copy your tree to a scratch folder (never measure a tree somebody works in), then in `scoring/sim`: `node check_adapter.mjs --build <copy> --adapter m13`, `node run.mjs --build <copy> --adapter m13 --only 06 --sample --workers 4 --out <file>`, `node compare.mjs <before> <after> --all`; `noise.json` says what chance alone moves. The table `CAN` at its head says what the engine can do: whoever builds an ability switches its line on, or it is not counted.
- `tests/ui-jsdom.mjs` plays whole matches through the page, also two browsers against each other; it reads men and ball from `__ldtView`.
- **`tests/tools/demo-feed.mjs`**: a scripted match of 83 s for whoever draws or sounds one. `const { hz, frames, teams, scenes } = demoFeed()`: every act and event, a ball up to 7 m, spin, dives to both sides and heights, goal, own goal, moods, two penalties, full time; the same letter by letter each time. `tests/tools/demo.html` (serve the tree) plays it through view and sound: `?scene=goal&speed=.25`, `__demo.seek(52.5)`. Nobody tunes the engine by it.

### HYPERLAB and celebrations
The presentation layer reads shot events and goals from the existing local tape. No new fields cross the network. The goal stop (6.8 s then, 10.4 s since 2026-12-25), replay boundary (3.75 s then, 3.25 s since 2026-12-26), controls and skip logic stay unchanged. The optional pov and povCues fields are local to a replay frame. Celebration choices derive from the score history and player IDs. Their internal names never appear as captions.

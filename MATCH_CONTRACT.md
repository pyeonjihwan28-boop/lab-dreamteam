# MATCH_CONTRACT.md: what the parts of the hand-played match promise each other

2026-12-23, `LIVE_VERSION` 13. Everybody who works on the match reads this first and follows it. For a number the code is right; for a meaning, a shape and who may change what, this file is. Whoever changes a shape changes this file in the same commit.

**Units everywhere:** metres, seconds, m/s, radians. `x` to the right, `y` down the screen, angle 0 = to the right, growing clockwise as seen. **Side** 0 = home = the host, plays to the right (its goal at `x = 0`); 1 = away. **Men** 0..6 home, 7..13 away, in the order of the formation's slots (slot 0 is a forward). -1 = nobody.

## 1. What works and what waits

| Part | Now | Waits for |
|---|---|---|
| 60 steps a second, wind-up of kicks, film on both screens | works | |
| `ball.z`, `vz`, `spin` | in every shape, travel; `z` only draws today's arc, no rule reads it, spin is 0 | physics |
| 스루 패스 `g`, 로브 `l` | understood, play the ordinary pass | physics; keys: movement |
| 전력 질주 `s`, `sta` | `run` is noted, nobody is faster, `sta` stays 1 | movement |
| 선수 바꾸기 `w` | works, has no key | movement |
| Plans, moods, levels | chosen, stored, sent, shown in the frame; change nothing in play | brain |
| Acts nobody begins yet | `long` (only by `l`), `volley header slide block fall getup punch punt` | physics, movement, brain |
| Events nobody says yet | `lob volley header punt bar slide clash` | physics, movement |
| Picture | footballers on one canvas, drawn anew for every picture (11) | |
| Scenery on a canvas (12) | thirteen places with ground, crowd, nets, effects; `match-view.js` paints on it | the league's own ground instead of `night`, `cup: true` for a cup match: UI |
| Stories (13) | none: the match is drawn as it is; 건너뛰기 works | show |
| Sound (14) | hands the old effects on | sound |
| HUD: mood, stamina, plan, next man, statistics | all of it in the frame or in `onEnd`; nothing shown | UI |

## 2. Files and owners

Work alone in your files. What you need elsewhere goes into your report as a request (file, place, exact change).

| Owner | Files |
|---|---|
| physics | `live-ball.js` `live-kick.js` `live-keeper.js` `live-pens.js` |
| movement | `live-move.js` `live-input.js` `live-loop.js` `live-net.js`; in `live.js` the loop only: `frame() show() left() onBall()` and the `MatchInput` it makes |
| brain | `live-ai.js` `live-tactics.js` `live-stats.js` |
| the engine's agents together, small careful edits | `live-sim.js` `live-snap.js` `live-base.js` `live-words.js` |
| figures | `view/match-view.js` `view/figure.js` `view/moves.js` `view/actors.js` |
| stadium | `view/scenery.js` `view/venues.js` `view/ground.js` `view/goal.js` `view/stands.js` `view/places.js` `view/fx.js` `view/pen.js` |
| show | `view/show.js` `view/tape.js` `view/reel.js` `view/camera.js` `highlight.js` `highlight.css` `walkout.js`; the numbers of `STOPS` in `live-sim.js` |
| sound | `snd/*` `sfx/*` `ui-sound.js`, the audio block of `app.js` |
| UI (main repo) | `live.css`, markup of HUD, pause and result in `live.js`, every other screen |
| nobody here | `palette.js`: an exact copy of `design/system/src/palette.js`. The UI track has the same file and its version wins at the merge: read names from it, add none |

- `camera.js` belongs to show, but `UP`, `LEAN`, `raised` are the agreement between figures, stadium and show: change them only together.
- `figure.js` keeps exporting `playerSVG kitColor trimOf GK_REACH_X GK_REACH_Y` until `highlight.js` no longer imports them.
- Imports go one way: `live-words` → `live-base` → `live-ball` → `live-kick` → `live-keeper`, `live-ai` → `live-move` → `live-pens`, `live-snap` → `live-sim` → `live-loop` → `live-net` → `live.js`. Pages, view, sound and tests import from the door, `live-sim.js`; `live-tactics.js` has no imports, menus may read it alone. In `view/`: `pen` `venues` → `ground` → `camera` → `goal` `stands` → `places` `fx` → `scenery` → `match-view`. The one-file builder takes **no circles**.
- Two agents in one tree: commit your own files by path, keep the tree running at every commit. In a shared file change only the lines your rule needs.

## 3. Time

- `TICK_HZ` = 60. **Nothing counts in ticks.** A time is `T(seconds)`, a speed is per second (`* DT`), a chance or a share of a gap is `inTick(p, s)`: "p in every s seconds", the same whatever the step is. A lag is a time constant: `DT / (lag + DT)` of the gap per tick, or `Math.exp(-rate * DT)` left.
- Host and 연습: `live-net.js` makes the steps that are due every 8 ms (`Ticker`), and `live.js` calls `session.pump()` again before each picture it draws, so a press is in the match at the next picture. `Film` draws the newest step carried on to this very moment (`aheadOf`, never more than one tick).
- Guest: a picture at every 2nd step, 30 a second. `Film` runs `GUEST_BEHIND` = 95 ms behind and mixes between two pictures.
- After a hitch or in a hidden tab at most `CATCH_UP_S` = 0.25 s is made up for; for the rest the match stood still.
- Goals: from a key to the first visible movement under 45 ms, to the visible answer of a kick under 70 ms. Measured now (headless Chrome, both screen sizes, median of 25 presses each): at 60 pictures a second movement 35 to 41 ms, leg of a pass 11 to 16, leg of a shot after letting go 12 to 18; at 164 a second 31 to 34, 13 to 14, 9 to 12.
- A step costs 5 µs with two computer sides (Node, this PC). Stay under 40.

**The order of a tick** (`step`): acts grow older → what is pressed is read, a new plan holds at once → `control` (who is steered, `next`) → `receive` → `presses` → `strikes` (kicks whose moment has come) → `movePlayers` → `moveBall` with `keeperHands` → danger, last seconds → statistics → clock.

## 4. The pitch, and heights in the picture

`FIELD` = { w 157.5, h 102, gy0 42, gy1 60 (the goal's posts), bar 2.44, net 2.8, boxX 24.75, boxY0 20.775, boxY1 81.225 }. Lengths and widths are 1.5 times a real pitch; **heights, balls, bodies and gravity are as in life**.

The picture is a plan: `(x, y)` is where the feet are. A height goes up the picture by one rule, for the ball, the goals and everything that flies:

`raised(x, y, z)` = `[x + UP·z·LEAN·(x − 78.75)/78.75, y − UP·z]`, `UP` 2.6, `LEAN` 0.22. A ball at 2.3 m is at a standing man's head, a ball at the bar is drawn at the bar, goals lean outwards and show their mouths. Shadows lie at `(x, y)`: one light for everything, from the upper right. What is `z` high throws its shadow to `(x + SUN.x·z, y + SUN.y·z)`, `SUN` = { x −1.15, y 0.5 } (`view/pen.js`); its ink is the ground's `venueOf(key).shade`, or black at a third.

Drawn sizes: a standing man 6.4 m of the pitch, the ball's radius 0.86 m.

## 5. The state (inside the engine)

Plain JSON, everything random from `st.rs`: the same inputs give the same match. `createMatch({ home, away, seed, ai: [false, true], kick: 0, seconds: 150, decide: false, extra, plans: [134, 121], level: 'normal' })`, then `step(st, [inputHome, inputAway])`.

```js
st.players[i] = { side: 0, slot: 2, pos: 'MF', ovr: 70, bfx, bfy,      // his place in the formation, metres from his own goal line
  x: 130.93, y: 49.69, vx: 7.75, vy: -0.28,                            // where and how he moves
  dx: 0.999, dy: -0.036,                                               // where he LOOKS (unit): free of vx, vy; he may side-step and run backwards
  run: 0, sta: 1,                                                      // sprinting now; stamina 0..1 (every man has one)
  act: { kind: 'pass', t: 4, len: 20, hit: 4, dir: 0, v: 0, job: null, hold: 0 },   // or null; times in ticks here
  stun: 0, cd: 0, drb: 0, drbCd: 0, qs: 0, ps: ['long'] }              // off his feet, waits (ticks), 플레이스타일
st.ball = { x: 88.2, y: 40.1, z: 1.3, vx: 17, vy: -4, vz: 2.1, spin: { side: 0, back: 0.4 }, owner: -1, to: 3, last: 0, kick: 0, shot: -1, ... }
```

- `z` = height of the ball's **underside**. `spin.side` -1..1: + bends to the kicker's right (to larger `y` when it flies to larger `x`); `spin.back` + carries and checks on the bounce, - dips. 1 = the most a kick can give.
- `owner` who controls it · `to` whom a kick is meant for · `last` who touched it last · `kick` who played it on purpose last (the scorer) · `shot`, `shotT` whose shot is on its way and how long it counts as one · `no`, `noT` a man who may not take it for a while · `safe` nobody may take it off its owner · `thru`, `thruT` the men it passes (bits: the owner's 2.6 m rule) · `rcv` the way to the pass goes by itself · `into` played into space · `dead`, `deadBy` a dead ball for 데드 볼. `air airN chip kr` are today's flight without height: physics may take them away.
- Whoever gives the ball away or to somebody sets all of these (`release`, `take` show how).

Helpers of `live-base.js`: `event`, `startAct`, `busy(p)` (can do nothing now), `kicking(st, i)`, `stun(st, i, s)`, `dangerOf(st)`, `rnd(st)`, `gauss(st)`.

**Seams**
- `targetOf(st, i, help)` (brain) → `{ x, y, run: 0.8 }` (`run` = share of his top speed), if it likes with `sprint: true` and `face: 1.57` (where he looks on his way). `live-move.js` moves him; it alone knows acceleration, turning and stamina.
- `botInput(st, side)` (brain) → any fields of the input message (8). The computer plays through the same door as a hand. It looks up 30 times a second (`LOOK_S`), at once when the ball changes hands, the two sides in turns: how fast it reacts is a number of its own, never the step's.
- `aimOf(st, i, mx, my)` (physics) → whom a pass finds with that stick, or -1 (into space). No dice in it: `st.next` marks this man before the press, and the pass goes to him.
- `keeperPlace`, `keeperHands` (physics): where the keeper wants to be, and what he does with a ball in his reach.
- `startAct(st, i, 'dive', { dir, v, hold: true })`: the act has his body. Until it is over he goes on the way he went, slower and slower, whoever steers him. Set `p.vx`, `p.vy` when you begin it.

## 6. Contact and acts

A kick has a wind-up. **The act starts in the tick of the press, the ball leaves in the contact tick** (`act.t === act.hit`), 60 to 120 ms later (`WINDUP` now: pass 67 ms, shot 83 ms), and the kick's event is said in that same tick: boot, ball and sound agree. A kick that has begun is played: nobody takes the ball off him meanwhile. A first-time kick (pressed up to `FIRST_TIME_S` = 0.5 s early) winds up while the ball arrives and leaves the moment it is there. While the kick key is held at the ball the act is `charge`; letting go turns it into the kick, and a pass then needs only what is left of its wind-up.

An act = `{ kind, t (since it began), len, hit (contact, -1: none), dir (where it goes), v (0..35, meaning by kind) }`, in seconds in a frame. Heights in `v` are tenths of a metre at the contact. Ordinary lengths are in `live-words.js`; an act may bring its own.

| Kind | len / hit s | `v` | Begun by, for |
|---|---|---|---|
| `charge` | .9 / - | | the leg goes back and stays there while the key is held |
| `pass` | .33 / .067 | | a pass along the ground |
| `long` | .45 / .083 | | a long or high pass (today only 로브) |
| `shot` `finesse` | .45 / .083 | | a shot, a curled one |
| `volley` `header` | .45 / .1, .5 / .12 | height | a shot or a pass out of the air: the event says which |
| `trap` | .25 / 0 | height | first touch: foot under .5 m, thigh to 1.1, chest above |
| `skill` | .6 / - | which trick | the dribble |
| `tackle` | .35 / 0 | | standing tackle, won or not |
| `slide` | .7 / .12 | | sliding tackle, `hold` |
| `block` | .35 / 0 | height | the ball hits a body that stands in its way |
| `stumble` | .55 / - | | off balance (`stun`) |
| `fall` `getup` | .4, .45 / - | | on the ground, up again, both `hold` |
| `dive` | .8 / .25 | height | keeper, `dir` to the side he goes, `hold` |
| `catch` `parry` `punch` | .4 / 0, .4 / 0, .45 / .1 | height | keeper, standing or jumping |
| `throw` `punt` | .5 / .2, .55 / .2 | | keeper gives the ball on |
| `cheer` `sad` | 2.4 / - | 0 the scorer, 1.. the others | after a goal |

An act that ends early is simply replaced. What stands at its contact at once (today's keeper) begins with `t: ACTS.dive.hit`.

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
| `slide` | who slides, whom he meets | 1 = he won the ball (counts as won) |
| `clash` | two bodies | |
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
{ mx: 0.71, my: -0.71, a: 3, b: 1, c: 0, g: 0, l: 0, w: 0, x: 0, p: 64, h: 0, s: 1, t: 134, k: 0, kn: -1 }
```

| Field | Means | Field | Means |
|---|---|---|---|
| `mx my` | the stick, -1..1 | `p` | power of the last shot 0..100 (70) |
| `a` | 패스, without the ball 태클 | `h` | 1 while a kick key is held at the ball |
| `b` | 슛, without the ball 태클 | `s` | 1 while 전력 질주 is held |
| `c` | 드리블 | `t` | my plan 0..242, -1 = as it is |
| `g` `l` | 스루 패스, 로브 | `k kn` | 승부차기: way 1..3, for kick number `kn` |
| `w` | 선수 바꾸기 (only without the ball) | `x` | 건너뛰기 |

`a b c g l w x` **count presses**: a message that comes twice is one press, a lost one loses none. A press is played once; early kicks wait in `st.buf`, counted in match time.

Keys taken: arrows and WASD, Space, J Z (패스), K X (슛), Shift L C (드리블), P (일시정지), M (마이크), in the 승부차기 up / Space / down. Kept free for the plans: **1..5** = the five of `PLANS`, **T** opens the plate that shows them. Movement binds them as two calls to the screen, `host.plan(0..4)` and `host.plate()`; `live.js` answers the first with `setPlan(PLANS[n].code)`, the plate is the UI's. Space keeps both meanings: let go within `HOLD_MS` 220 = pass, held = shot, full at `CHARGE_MS` 900. (`coach.js` has its own copy of `HOLD_MS`.) What movement adds must not be needed to win.

`MatchInput(root, win, host)`: what it asks of the screen stands at its constructor. `input.hand(now)` → `{ power: 0.4, shot: true }` or null; `input.setPlan(code)`.

## 9. The frame: what every screen and sound works from

`frameOf(st)` on the host, `readSnap(picture)` at the guest, `mixFrames(a, b, u)` between two:

```js
{ tick: 789, clock: 11.55, phase: 'play',              // 'ready' 'play' 'goal' 'over' 'pens'; clock = seconds played
  score: [0, 0], et: 0, win: -1,                       // et 1 = 연장전; win = side that won, -1 = by the score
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
- Who makes frames himself (scenes of simulated matches) gives every field: `next [-1, -1]`, `drb [1, 1]`, `sta [1, 1]`, `plan [121, 121]`, `mood ['', '']`, `danger 0`, `et 0`, `win -1`, `goals []`, `events []`, `pk null`, `run 0`, `act null` where he knows nothing.

## 10. The picture: a frame on the line

`snapOf(st)`, at most `PICTURE_MAX` = 650 letters. An ordinary one has 320, the longest seen 508, the longest possible 611: **about 40 letters are left for everybody together.** Numbers inside texts are base 36 with fixed widths.

```js
{ n: 789, c: 693, ph: [1,0,-1], sc: [0,0], p: 'abz4dz7jx2cr…', h: 'ztzxztzx…', b: [13208,4969,0,-1,-1,0,0],
  ct: [2,10,-1,9], g: [100,100,100,100], r: 0, a: '21040k05000', e: [26,'0002zams4ap0012000'], gl: '', t: [134,121,0,0,77] }
```

| Field | Holds | Letters |
|---|---|---|
| `n c ph sc` | tick, clock in ticks, [phase, et, win], score | up to 50 |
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
- **Painting:** `fit` begins it, `under` does a few ms of it in every picture (4 beside an older size, 14 the first time, when a plain ground stands there for a quarter of a second to one). The same size again costs nothing, a new one waits until nobody has asked for another for 0.14 s. All pictures together stay under 60 MB: at most 20 px a metre for what stands still, at most 16 for the people, less when the rest would not fit. That is 'auto' and 'high'; 'low' 9 px and 20 MB, half of what flies; 'mid' 14 px and 34 MB; neither has clouds; 'top' 26 px and 118 MB, for 4K screens only.
- **Phase `over`:** the crowd and the paper go on for 9 s, then the picture stands: whoever wants to see them keeps calling `draw`.
- **The goals** stand where the ball feels them: posts and bar 0.68 thick, right outside the mouth (`FRAME` of `goal.js` = `FRAME_R` of `live-ball.js`). The upper post is painted by `under` (whoever stands in the mouth is before it), the bar and the lower post by `over`; where they lie over the ball it shows through them.
- **What an event does:** `shot power finesse chip volley header` a brush stroke in the shirt's ink from the boot to the ball until `touch parry catch post bar net pass` ... ends it, turf (earth, crumbs; nothing on hard floors) by `power`; `slide` and dives a mark that stays; `net` the side that is hit gives way and swings back (`netHit`); `post bar` the frame trembles and strokes fly off the place; `board` it bends; `goal own` light, flashes, joy and dismay; `miss post bar` a groan; `parry catch` (`extra`), `dribble`, `steal` (`extra`) hands; `late` hardly anybody sits; `end` joy, paper. `danger` makes the people at that end stand up; after 9 s with little of it one side claps, then the other, then in a great ground a wave runs round. **Feet** need no event: from `vx vy` in phase `play` come crumbs behind a sprint (dust on earth) and, where a man turns or stops hard, a scratch that stays. With `reduced()` nothing moves by itself, nothing flies, no flash: moods, stroke, marks and light stay.
- `VENUES` (`venues.js`, imports only the inks) is the one table of places, for menus too: `lawn dirt cage turf track roof stand bowl final court night derby hall`, each `{ a, b, shade, line, two, back, far, crowd, light, sky, ground, mow, wear, bench, seed }`. No ink of a ground is brighter than a tenth of white: every kit reads on it at 3:1, the ball at 6:1.

## 13. Show: the stories round the play

`createShow({ box, view, sound, me, reduced, again })` in `view/show.js`; `live.js` calls it for every picture:

- `setTeams(teams, names)`, `destroy()`
- `frame(f, now)` → the frame to draw: `f`, or one of its own (kept frames for a replay, a frame with `cam` and `story`). It sees every frame that is drawn. For a replay's events it calls `view.cue(ev)` and `sound.event(ev)` itself, with `again: 1` and the number `n` they had: nothing shakes, no whistle, no word.
- `skippable`: a story is on that any key or touch cuts short. The press goes out as `x`.
- `end(r, done)`: the match is over (`r` as `onEnd` has it: `score win pk stats`). It draws by itself: winners and losers 2.3 s, the best man (`bestPlayer`) with what he did 3.2 s; any key or touch cuts it short; then `done()`, once, at once where there is no picture. The result comes in `done`.
- `again(goals)` false = this goal is not shown again (its celebration stays).
- While a story has words of its own the stage carries `data-story` (`intro goal against replay extra won lost draw best done`), and `.lv-banner` and `.lv-pop` stand back (`highlight.css`, classes `sh-`).
- The replay works from what this screen has drawn (`view/tape.js`: copies of the last 8 s, made once and written over), so the guest sees his own match and nothing travels for it.

The match itself waits, on both screens alike, for `STOPS` = { start 3.9, goal 6.4, again 1.2, extra 2.2 } seconds: a story must fit into them, so show sets these numbers. A goal: 0.45 s the net and a breath, until 2.7 s the scorer and his mates, then the replay. When everybody who plays by hand has pressed `x`, `start` and `goal` end 0.4 s later; one of two waits for the other.

**The camera** (`view/camera.js`): `Camera({ reduced, fx, me }).follow(f, now, w, h)` → the part of the world, for a stage that shows w x h metres at zoom 1. The side with the ball has three fifths of the picture before it; my man and the man my pass goes to are kept in it; `ZOOM` 1.09 in the build-up, 0.85 at the goal. `fx()` = how much shaking is wanted: 0 off, 0.5 weak, 1 normal (true and false count as 1 and 0). The view's `eye()` = where it stands, `home(f)` = where it would stand for this frame, `size()` = the metres at zoom 1, `standsAt(i)` = where man i is drawn, `steps(i)` = how often a foot of his has come down so far (for `s.step` of the sound).

**A match that was not played by hand** (`view/reel.js`, used by `stadium.js`): the stored match says who scored, for whom and when; the engine plays attacks (`attack(side, seed)`, somebody presses the attackers' keys) until one ends that way (`search`, a generator, a few ms a picture), and `createReel` shows it in the same view with the same stories. An attack is a number, so the same match shows the same scenes. It reads results and changes none; who passed is not said, the stored match does not know it. `stand` and `kick` do the 승부차기 with the aims 0 up, 1 middle, 2 down. No canvas: `null`, and `highlight.js` draws its own scenes.

## 14. Sound

`createMatchSound({ sfx, me })` in `snd/match-sound.js`, called by `live.js`, the show and the scenes:

- `event(ev)`: every event at the moment it is drawn.
- `scene(sceneOf(f, { me: 0, left: 138.5, venue: 'night' }))` before every picture: `{ phase: 'play', danger: 0.77, possession: 0, score: [0, 0], time: 11.5, left: 138.5, pace: 7.7, run: false, venue: 'night' }`. `pace`, `run` = my steered man, for his steps.
- `stop()`: nothing goes on sounding.

A kick's sound falls on its event (the contact), never on the press. For tests the sound track publishes `window.__ldtSound` = `{ names, play(name), warm(), log: [{ name, at }] }`. The four sliders (음악, 관중, 효과음, 화면 소리) are one piece of markup with its behaviour, exported by the sound track, placed by the UI.

## 15. Plans, moods, levels

A plan = `{ mentality, line, press, width, tempo }`, each 0, 1 or 2 (1 = 보통), sent and stored as one number: `planCode({ line: 2, press: 2, mentality: 2 })` = 134, `planOf(134)` gives it back, 121 = everything 보통. In the state: `st.plan[side]`; it may change at any tick.

| Axis | 0 / 1 / 2 | What a step moves, at least (brain) | What it costs |
|---|---|---|---|
| `mentality` 성향 | 수비적 보통 공격적 | who goes along: our outfield block with the ball ± 8 m, attacks ± 15 % | men behind the ball |
| `line` 수비 라인 | 낮게 보통 높게 | the back line without the ball ± 8 m | the space behind, or the midfield |
| `press` 압박 | 약하게 보통 강하게 | distance of the nearest man to the man on the ball ± 1.5 m; 2 = a second one goes along | stamina, holes |
| `width` 폭 | 좁게 보통 넓게 | spread across the pitch with the ball ± 15 % (about 8 m) | the middle, or the wings |
| `tempo` 템포 | 느리게 보통 빠르게 | time on the ball ± 20 %, passes and runs earlier and harder | errors, or slow attacks |

A step must be seen from the stands and felt in the hands. No plan is better than all others by more than about 5 points of result.

- `PLANS`: 균형 121 · 점유 67 · 역습 190 · 압박 134 · 수비 90. `presetOf(code)`, `planSay(134)` → `{ name: '압박', gives: '빠른 탈취 · 중원 장악', costs: '넓은 뒷공간 · 큰 체력 소모' }`. `AXES` has all words. No screen writes its own.
- Mood: `moodOf(lead, left)` in the last `MOOD_S` = 30 s: behind `'push'` 총공격, ahead `'hold'` 지키기, else `''`. In the frame as `mood[side]`; `MOOD_NAMES` has the words. What a team in that mood does is the brain's.
- `LEVELS` 쉬움 보통 어려움 for 연습, `st.lv` 0 1 2 (default 1). A level changes reaction, misjudgement, pressing and patience of the computer, never speeds, ratings or dice of the ball. Between two people it counts for nothing.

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

**After the match** `onEnd(r)` has `r.stats` = `{ men: [14 x { goals: 1, assists: 0, shots: 3, on: 2, passes: 14, done: 11, steals: 2, saves: 0, dist: 1043, top: 9.8 }], own: 54, score: [2, 1] }` (`own` = home's share of the ball in %, `dist` m, `top` m/s; null when the line broke on the guest's side) and `bestPlayer(r.stats)` → his place 0..13. Never shown during a match.

**Save fields** (`logic.js`): `settingPlan(save)` 0..242, `settingLevel(save)` 'easy' 'normal' 'hard', `setSetting(save, 'plan' | 'level', value)`. Only stored while not the usual one; an old save without them opens as before.

**Hooks that stay** (tests, coach and sound look them up; `live.css` belongs to the UI):
- ids `lv-keys lv-voice lv-mic lv-mic-lv lv-spk lv-spk-lv lv-vsay lv-pause lv-howbtn lv-n0 lv-n1 lv-s0 lv-s1 lv-clock lv-stage lv-pop lv-pk lv-pk-sc lv-pk-marks lv-pk-say lv-pk-btns lv-paused lv-paused-t lv-resume lv-keysig lv-kcap-space lv-kcap-shift lv-banner lv-how lv-how-wait lv-how-ok lv-fx lv-end lv-end-text lv-pad lv-stick lv-knob lv-a lv-b lv-c lv-help lv-bet-say`
- the view's own, inside `#lv-stage`: `lv-world lv-tag lv-tag-opp lv-gauges lv-gauge-shot lv-g-shot lv-gauge-drb lv-g-drb lv-offs`. Figures may paint these instead; then `hud()` names their boxes and the lines of `tests/ui-jsdom.mjs` that look for them change in the same commit
- classes `lv lv-view view-head lv-board lv-team is-home is-away lv-kit lv-score lv-clockbox lv-stage lv-pop is-in lv-pk-b lv-kcap is-down lv-banner lv-how-* lv-ok lv-oks lv-end-btns lv-stick lv-knob lv-btns lv-btn is-a is-b is-c lv-vbtn lv-pausebtn lv-howbtn lv-fxbtn is-off lv-bet-chip lv-bet-chips lv-bet-h`
- `data-act`: `quit mic spk pause how how-close fx again back pk plan`

## 17. Between two browsers

JSON lines over the data channel (`live-net.js` explains each): `hi` { v, name, team, b, t = my plan } · `go` · `ok` · `w` · `k` · `pz` · `s` { s: picture } · `in` { i: input } at every change and every 50 ms · `end` { g: every goal, st: packed statistics } · `mic` · `bye` · `ver` `nobet` `team`. Everything that arrives is checked, nothing is believed. The guest believes an `end` only when its own clock is there too.

## 18. House rules

- **Builder:** each `import { a, b as c } from './x.js'`, `import * as X from`, `export { a } from './x.js'` on one line; `export const | function | async function | class`. No `export let`, default export, top-level await, `import.meta`, circle. Folders in `game/` one level deep. New files are found by the builder and the stamp by themselves (at most 200).
- Comments in English, short, about why. Words for the player Korean, short, noun endings; moment words stay English ("Post!"). No emoji.
- An owner's rule is only changed where the owner changed it: 7 v 7, 150 s, boards instead of throw-ins, kick-off goes back, shots from inside 30 m on target, a shot passes a defender within 2.6 m, the dribble beats defenders, as fast with the ball as without, yellow circles for tackle and catch, both press 확인, three stops each.
- **Tests:** `node tests/<name>.test.js`. `live` `live-rules` (engine), `live-snap` (frame, picture, film), `live-input`, `view-scenery`, `view-stadium`, `view-camera`, `match-sound`, `demo-feed`, `build-single`, `match-contract` (this file against the code: a new word, field or number of an agreement stands here too). Your new rules go into your own file (`live-ball` `live-kick` `live-keeper` physics, `live-move` movement, `live-ai` brain, `view-figure` figures). A test that pins an old number changes together with the rule: say which. The last line of `update.test.js` (the stamp) fails in every track: only the merge stamps, nobody touches `version.js` and `version.json`.
- **Measuring the engine:** `scoring/sim/adapters/m13.mjs` (in the loop's folder, not in this tree) loads it. Copy your tree to a scratch folder (never measure a tree somebody works in), then in `scoring/sim`: `node check_adapter.mjs --build <copy> --adapter m13`, `node run.mjs --build <copy> --adapter m13 --only 06 --sample --workers 4 --out <file>`, `node compare.mjs <before> <after> --all`; `noise.json` says what chance alone moves. The table `CAN` at its head says what the engine can do: whoever builds an ability switches its line on, or it is not counted.
- `tests/ui-jsdom.mjs` plays whole matches through the page, also two browsers against each other; it reads men and ball from `__ldtView`.
- **`tests/tools/demo-feed.mjs`**: a scripted match of 83 s for whoever draws or sounds one. `const { hz, frames, teams, scenes } = demoFeed()`: every act and event, a ball up to 7 m, spin, dives to both sides and heights, goal, own goal, moods, two penalties, full time; the same letter by letter each time. `tests/tools/demo.html` (serve the tree) plays it through view and sound: `?scene=goal&speed=.25`, `__demo.seek(52.5)`. Nobody tunes the engine by it.

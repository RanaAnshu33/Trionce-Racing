# Trionce Racing

## Play
Open `index.html` in a current Chrome, Edge, Firefox or Safari. You need an internet
connection the first time: Three.js 0.160 is loaded from the jsDelivr CDN.

If your browser or phone will not open it from a folder, serve the folder instead:

    python3 -m http.server 8000

then open http://localhost:8000 (from a phone on the same Wi-Fi, use your computer's IP address).

## Modes
- **Start Race** (open road): five roads, with a junction at the end of each. Steer left or right
  near a junction, or tap a sign card, to pick Left, Straight or Right. "Steering assist" on the
  menu follows the chosen road when you are not steering; switch it off to drive every bend yourself.
- **Circuit Race**: laps against five rivals on four tracks.

New files: `js/openroad.js` (branching road rules), `js/openworld.js` (its 3D scenery).
Tests: `tests/openroad.test.js`, `tests/terrain.test.js`.

## Settings
No account is needed. Settings and progress are stored in this browser.

Settings (main menu or pause menu) take effect when you press Apply.
Tilt steering needs a phone, with the game served over https.

Files: `js/profile.js`, `js/settings.js`, `js/panels.js`. Tests: `tests/settings.test.js`.

## Controls
| Action | Keyboard | Touch / mouse |
|---|---|---|
| Accelerate | W / Up | RACE pedal |
| Brake, reverse | S / Down | BRAKE pedal |
| Steer | A D / Left Right | arrows or drag the wheel |
| Nitro | Space | NOS button |
| Pause | Esc | pause button |

Drift: hold brake while steering at speed. Drifting refills nitro faster.

## Files
- `js/config.js`  cars and tracks (edit these to tune the game)
- `js/track.js`, `js/physics.js`, `js/race.js`  driving, AI and race rules
- `js/carModel.js`, `js/world.js`, `js/effects.js`  3D graphics
- `js/game.js`, `js/ui.js`, `js/input.js`, `js/audio.js`  game loop and interface
- `tests/logic.test.js`  run with `node tests/logic.test.js`
- `build.py`  rebuilds `trionce-racing-full.html`, the whole game in one file

Extra keys: E and Q shift gear (manual transmission), C changes the camera.

## Driver profile

The game opens straight at the menu. Progress is saved in the browser under a driver name made for this device.
Clearing the browser's data erases it.

## Scoring, coins and leaderboard

| What | Points |
|---|---|
| Every full 100 m driven forwards | 10 |
| Overtake (side gap over 4 m / 2.8 to 4 m / under 2.8 m) | 50 / 100 / 150 |
| Combo: each further overtake within 6 s | +25, +50, ... up to +200 |
| Road cleared (open road) / cleared without a hit | 100 / +50 |
| Circuit finish: 1st / 2nd / 3rd / other | 1000 / 600 / 400 / 100 |

Total = distance + overtaking + bonus. Coins are counted separately (gold coin = 5) and are never turned into score.
An overtake needs the other car to be ahead of you, then behind you, with no contact in between. Each car counts once per run.

A run ends when you finish, when the car is wrecked (5 hits on Easy, 4 on Normal, 3 on Hard; each hit also costs bonus points),
or when you choose **End Run** in the pause menu. Restart and Main Menu keep your coins and distance but do not rank the run.

Levels by total points earned: Bronze 0, Silver 2,000, Gold 6,000, Platinum 15,000, Diamond 40,000.

## Shared leaderboard server (optional)

Opened as a file or a static page, the leaderboard holds only players on that device.
For a shared one, with Node 18 or newer and no packages:

    node server/server.js        # then open http://localhost:8080

Each device connects by itself under its driver name. The server computes each score itself,
accepts each run once, and rejects results that are impossible for the time played. These are plausibility checks,
not full anti-cheat: someone who edits the game can still send believable false figures.
Put it behind HTTPS before making it public. Data is kept in `server/data.json`; back it up.

Tests: `for t in tests/*.test.js; do node $t; done`

## Selectable roads

**Select Road** in the menu offers City, Tunnel, Desert and Foggy Mountain, each with three routes that meet at
Left / Straight / Right junctions. **Mixed Road Trip** is the original mode. Circuit Race is unchanged.
Road definitions are in `js/roads.js`, their scenery in `js/roadScenery.js`, the screen in `js/roadSelect.js`.

## Premium cars

Select Car shows four premium cars with their photos (`assets/cars/`), plus the original six.
Browsing only previews; **Select Car** (or Start Race) makes that car the one you drive, in every mode and road, and it is remembered.

| Car | Body | Character | Engine sound |
|---|---|---|---|
| Crimson Apex | red mid-engined sports car | fastest, hard brakes, high grip | high-revving hybrid |
| Obsidian Summit | black SUV | heavy, long braking, leans, shoves other cars | deep V8 |
| Tidal Wide-R | turquoise wide-body, big wing | sharp turn-in, drifts easily | raspy flat-six |
| Graphite Volt | grey electric fastback | instant pull, smooth | electric whine |

The 3D models (`js/premiumCars.js`) are original shapes inspired by the photos, without maker names or badges.
The photos come from their respective owners; make sure you have the right to use them before publishing the game.

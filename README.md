# Shadow Rift Duel

Lukedaca's browser fighting game. The December beta and the original March release run independently.

- `/` — beta with tournament, single match against the CPU, local two-player and practice modes
- `/classic.html` — original game and controls
- `/srovnani.html` — Czech development notes with actual screenshots and links to both games

## Local development

Run `npm start` and open http://127.0.0.1:8123. Run `npm test` for the deterministic combat tests. No build step or external runtime dependencies.

## Beta controls

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move (double tap to dash) | A, D | Left, Right |
| Jump, block | W, S | Up, Down |
| Punch, kick, special | J, K, L | 1, 2, 3 |

P pauses, M toggles audio and F toggles fullscreen on supported devices. Solo modes also accept arrows, Space, Q and B, and provide touch controls. Press kick on a successful punch, then special on a successful kick. A special costs 50 energy. Block within the five frames before impact for a parry.

## Implementation

`combat.js` runs the battle at 60 ticks per second. `rift.js` handles UI, input, Web Audio and canvas rendering. Browser automation can read `render_game_to_text()` and take over the clock with `advanceTime(ms)`. Reload to resume real time. See CREDITS.md for assets and licenses.

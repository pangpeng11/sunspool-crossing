# Sunspool Crossing

A small open-world delivery of three rays, for the make.fun game bounty. A courier on a sail trike frees the rays at Bell, Needle and Fans, then raises the flag at Hem Harbor. Finish within 240 s for the pennant.

A sail can be woven into a bridge. The bridge shortens the route, and the trike loses top speed (24, 18, then 12 m/s).

## Play

Needs Node 22 and a desktop browser with WebGL. No install, no build, no network.

    node serve.ts

Then open http://localhost:8080.

| Key | Action |
|---|---|
| W A S D | Walk, or drive and steer (S brakes and reverses) |
| Shift | Run |
| Space | Stop the trike |
| E | Mount, park, release, raise, take a sail |
| Q (hold) | Weave a sail into a bridge |
| M | Chart; click or Tab and Enter to pin a site |
| Drag | Look |
| Esc / R | Pause or resume / restart from the pause or end card |

## Build the dossier

    MAKEFUN_OUTPUT_DIR=$(mktemp -d) node main.ts

## Layout

`game/` is the whole game as static files. `screenshots/` holds captures of the running game. `vendor/makefun-game.ts` is make.fun’s library, unchanged. See `LICENSE`.

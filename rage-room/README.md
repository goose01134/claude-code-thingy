# Rage Room

A first-person physics sandbox that runs in the browser. You have booked an hour at Serenity Solutions, a corporate rage management hall. The staff are fully simulated ragdolls, the furniture is priced, and the red buttons do what they say.

It needs a recent browser with WebGL 2, and is best with a mouse and keyboard. Phones and tablets get thumb controls.

## Play

```
npm install
npm run dev      # development server
npm run build    # one self-contained HTML file in dist/
npm test         # physics and ragdoll tests
```

`dist/index.html` has everything inside it (code, physics engine, fonts, textures and sounds), so it can be hosted anywhere as a single file.

## Controls

| Input | Action |
| --- | --- |
| WASD, mouse | Move, look |
| Space, Shift, Ctrl | Jump, run, crouch |
| Left mouse | Punch, swing or throw. Hold for more |
| Right mouse | Grab a person or object |
| E | Pick up, put down, press |
| F | Kick |
| R | Put someone back on their feet |
| T | Reset the room |
| 1 to 5, wheel | Hands and gadgets |
| Q | Slow motion |
| Tab | Object menu |
| G, C, X | Creative: freeze, copy, delete. X also clears up a gadget |
| Esc | Pause |

Keys, mouse sensitivity, picture, effects, volumes and the ragdolls' physical properties can all be changed in Settings.

## Modes

- **Sandbox**: no goals, and a running bill for the damage.
- **Challenges**: eight short tasks with bronze, silver and gold.
- **Creative**: order anything, freeze it in place, pose people, and save up to four rooms.

## How it is put together

| Folder | What is in it |
| --- | --- |
| `src/core` | Start-up, game loop, input, settings, clock and events |
| `src/physics` | Wrapper around Jolt: bodies, layers, contacts, joints |
| `src/ragdoll` | Body plan, muscles, balance, stepping and the brain that decides when to fall or get up |
| `src/character` | Sculpted meshes, faces, voices and staff |
| `src/player` | First-person controller, hands, combat and gadgets |
| `src/world` | The hall, props, destruction, machines and lamps |
| `src/fx`, `src/audio` | Pooled particles, marks and flashes; generated sound |
| `src/render` | Renderer, materials and automatic quality |
| `src/modes`, `src/ui` | Challenges, Creative mode, menus and HUD |

For testing, `?q=low|medium|high|ultra` forces a quality level and `?dev` exposes `game` and `ui` in the console.

Built with three.js, Jolt Physics, postprocessing and n8ao. Fonts are Barlow, Barlow Condensed and Caveat, under the SIL Open Font License.

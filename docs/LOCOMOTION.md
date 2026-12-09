# StarField locomotion consolidation

Implemented and tested 2026-11-17. Extends the existing Player, R3F bridge, field triggers,
collision queries and live body-motion model. No particle/artwork, orbit, renderer, dependency
or WebXR infrastructure changes.

The 2026-12-08 [planetary escape update](GRAVITY_ESCAPE.md) supersedes the original
detach cooldown behavior and adjusts selected close orbital paths. Validation below records
the original consolidation; current shared desktop/XR behavior is described in that update.

## What caused the previous behavior

The previous launch was a 1.4 m/s sine-shaped target lasting 0.9 seconds, further smoothed by
velocity response, sharing a 3 m/s cap with horizontal movement. Vertical input cancelled it.
There was no planetary attraction: a world-up capsule had to physically hit a body before
landing could start. Landing then used an unbounded horizontal plane, not the body's sphere.
The desktop adapter also reset actual velocity every frame without pointer lock, repeatedly
interrupting simulation-driven movement. It now clears input intent while physics continues.

## Implemented behavior and configuration

`WALKING_GROUND → LAUNCHING → FLOATING → PLANET_CAPTURE → WALKING_PLANET → DETACHING → FLOATING`.

- Ground: existing invisible surface, capsule sliding and stable eye height; WASD and mouse-look.
- Launch: designated stream tubes, debounce/entry latch/cooldown; 6.5 m/s upward target reached
  quickly over a finite 0.85-second launch, without cancelling it through other movement input.
- Float: full view-relative WASD, world-up Space/world-down Shift, bounded inertia and damping.
- Capture: nearest eligible solid body's live animated centre; configurable attraction and
  terminal speed, sticky target with escape hysteresis, tangent steering reduced near contact.
  Capture supersedes launching. Oriented capsule sweeps include relative body translation.
- Surface: radial `SurfaceAnchor`, exact spherical tangent stepping, continuous parallel
  transport across poles/underside, stable radius, moving-body attachment and other-body contact.
- Detach: one Space press produces an outward impulse plus tangent/body translation velocity;
  held Space cannot also ascend. All planets are excluded until both the 1.35-second cooldown
  and capsule clearance requirement pass; collision remains enabled throughout.
- Orientation: body quaternion and local mouse-look are separate; minimal interpolated UP
  alignment preserves forward where possible. Eye height follows body UP. Free flight smoothly
  recovers world UP. Desktop code never writes headset poses during an XR session.
- Debug: development-only collapsible readout for state, velocity, planet, nearest surface,
  field contact, gravity/UP, landing target and both cooldowns; updates at 5 Hz outside React state.

Tune `PLAYER_SETTINGS` and per-body `PLANET_GRAVITY` in `app/data/player.ts`. Capture distance
means metres beyond the solid surface. Collision radius can be overridden per source.
Tube radii/selection are `PLAYER_SETTINGS.activeFieldRegions`. Tiny bodies have
an angular walking-speed limit. `GravitySource` and `SurfaceAnchor` support reusable inputs;
explicit future `kind: 'player'` contacts remain supported without automatic player collisions.

## Dramatic planetary scale (2026-12-08)

`app/data/contextualScale.ts` now sets a minimum walking radius of 50 player heights
(90 m with the current 1.8 m player), plus a 24× factor for larger canonical bodies.
This applies in first person and XR. The smallest 0.025 m body can reach 3,600× scale.
The canonical definitions, relative sizes, geometry, materials and orbits stay unchanged.

The outermost structural radius drives the entire body group, collision, capture and
surface anchor. Rings, core halos and particle clouds remain decorative. Geometric shells
retain conservative spherical collision bounds; recessed facets do not become convex mesh
terrain. Growth pivots near the arrival point rather than lifting the camera by 90 m.
Other planet centres gain radial padding from each growing body, preserving at least their
canonical pairwise surface gaps. Particle formations and tracked XR poses are never scaled.
Deformation is rebased separately from orbital velocity, so detach carries physical momentum.
Growth is limited to 12 radius-metres/second, recovery to 4, and viewer displacement from
deformation to 3 m/s; arrival-point growth is normally stationary. These limits are configurable.

Departure recovery increases monotonically with distance from the effective surface.
Recovery pauses if deformation would sweep a body through the visitor. The existing cooldown
and capsule-clearance immunity still apply, rebased to the changing departure geometry.
Overview also recovers smoothly; an attached inactive player stays ready for resumption.

There is one layout authority for the whole scene. Future network adapters can send
`getSnapshot()` frames to controllers created in `replica` mode through `applySnapshot()`.
Frames include effective positions, radii, arrival normals and accumulated deformation,
so replicas cannot choose independent scales or rely on matching local orbit clocks.
They must use the same canonical definitions, wait for an initial frame, process ordered
simulation ticks, and let the authority consider all players before shrinking occupied worlds.
No network transport is implemented. The current provider disables local enlargement when
multiple players are registered; multiplayer must wire authoritative frames before enabling it.

Quest 3S physical comfort, stereo appearance and sustained device performance remain
**NOT VERIFIED**. Test full growth, several minutes of walking, underside traversal, recovery,
and repeated landings on the deployed HTTPS build before accepting headset compatibility.

## Enforced planetary XR frame (2026-12-08)

The former default world-upright XR origin could disagree with the gravity-aligned body.
The origin now follows the live surface normal during capture and walking. The tracked camera
inherits this rotation once; headset look and room-scale motion stay local to the rig. Eye
position pivots about the player anchor, while IPD and tracked controller/hand poses stay unscaled.
Surface walking follows the body's transported heading. Detachment preserves physical momentum
and eases the rig back toward world UP. `app/data/xrLocomotion.ts` controls capture/release
durations and easing. Right-controller A ascends in floating and detaches on a planet; B descends.
Buttons are resolved through the installed input profile, with fresh-press protection on detach.

In development, `?xrOrientationDebug=1` enables world-space state, active planet, surface/player/rig
UP, target/origin/headset/actual-camera quaternions, eye clearance and A/B input diagnostics.
Blue, pink and green arrows compare world, surface and rig UP. Production omits the panel.
The collapsed instruction access also exposes Exit VR; the normal session exit remains available.

Physical Quest 3S validation is **NOT VERIFIED**. On the HTTPS build, capture from the side and
underside; verify smooth full-view rotation and outer-shell eye clearance; walk around a moving
planet while looking around; compare controller/hand placement and repulsion; detach with A;
release A, then test A ascent/B descent. Repeat on different shell types and scales, and after
session exit/re-entry. Check emergency exit, instruction readability and rotation comfort.

## Validation

- **PASS:** TypeScript, ESLint, production build (static route, 408 kB first load), and 51 tests.
  Tests cover designated triggers/debounce, strong finite lift, bounded flight, capture priority,
  small-body capture under held input, moving bodies, underside/pole traversal, detach momentum,
  cooldown collision protection, capture by another body, repeated cycles, pause/resume,
  30/60/120 Hz agreement, registries, original particle attributes and autonomous body motion.
- **PASS, Chrome production browser:** keyboard/mouse cycle from ground through the crossing
  stream, approximately 5.2 m rise during launch, capture/landing on `mass`, walking around its
  side and underside, detachment, onward flight, capture/landing underneath `low-body`.
  No player-position/state teleport was used; local mouse aim was reset once for deterministic
  keyboard navigation. Holding detach Space did not ascend. Moving support stayed stable.
- **PASS:** ten repeated mode-switch cycles preserved canvas, player anchor and listener counts;
  no browser console errors during the full cycle. The original Overview orbit/zoom/hold/drag/
  release and cancellation paths passed. GPU captures showed 733 nearby displaced particles,
  all 20,445 distant particles unchanged, and zero residual offset after recovery.
- **PASS:** automatic player GPU repulsion without clicking displaced 154 nearby particles;
  all 21,040 distant particles stayed unchanged and recovery restored exact baseline positions.
- **PASS:** production builds keep the detailed developer readout out of the rendered HUD.
- **PASS:** development browser readout contained every requested field plus field/recapture
  cooldowns. Final Balanced production samples (180 frames each, Chrome 157, 1280×900 DPR 1)
  averaged 120 FPS in Overview and moving First person, with p95 intervals 10.2 / 9.8 ms.
  These short display-paced samples do not establish mobile/XR performance or GPU headroom.
- **UNVERIFIED:** physical headset tracking/controllers/comfort, other browsers, mobile input
  and long-duration soak. Existing XR entry/store/XROrigin remain available; XR player input
  and locomotion still require a future adapter.

Run checks without installing test packages:

```sh
./node_modules/.bin/tsc --noEmit --incremental false
npm run lint
./node_modules/.bin/tsc --outDir /private/tmp/starfield-locomotion-tests --module commonjs --target es2020 --moduleResolution node --skipLibCheck --esModuleInterop tests/*.test.ts
NODE_PATH="$PWD/node_modules" node --test /private/tmp/starfield-locomotion-tests/tests/*.test.js
npm run build
npm run start -- --port 3047
```

Manual cycle: enter First person and click; W toward the crossing stream; after launch steer
toward `mass`, release steering when captured, walk around its sphere, press Space to detach,
move away during cooldown, then approach another body. Escape releases mouse; Overview restores
orbit controls. Repeat. Use `npm run dev` for the detailed debug readout. Browser experiments
used temporary CDP harnesses, not additional production code or installed dependencies.

## Files and remaining limits

New: `app/simulation/player/gravity.ts`, this document.
Updated: `Player.ts`, `locomotion.ts`, `contacts.ts`, `groundMovement.ts`,
`app/data/player.ts`, `PlayerManager.tsx`,
`DesktopPlayerControls.tsx`, `ModeSwitcher.tsx`,
the three player/locomotion test files, and README.

Collision/walking use conservative spheres rather than faceted mesh triangles. Anchors follow
translation/orbit, not decorative body spin. Overlap resolution can push a player outward if
a solid body moves into it; this is a bounded kinematic prototype, not a rigid-body physics engine.
Networking, automatic player-to-player collision and headset locomotion are not implemented.
The prior functional audit report documents the previous three-state implementation.

No commit, push or deployment was made. Standard Next/Vercel build remains applicable;
hosted HTTPS and physical-XR verification remain release steps.

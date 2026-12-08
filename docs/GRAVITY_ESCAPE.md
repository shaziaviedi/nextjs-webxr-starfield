# Planetary escape

Updated 2026-12-08. Desktop Space and XR A use the existing shared detach request and
locomotion state machine. No renderer, particle, controller mapping or dependency changes.

## Capture and escape

Detachment retains tangent and moving-planet velocity and adds the existing 5.5 m/s impulse
along the surface normal. The player passes through DETACHING into FLOATING with global
capture immunity. Collision sweeps and physical room-scale collision protection remain active.

Capture re-arms only after both conditions pass:

- The configurable 1.35-second cooldown expires.
- The entire oriented player capsule clears every relevant capture region by 0.75 m.

The departed planet and other nearby regions encountered during escape are retained until
clearance succeeds. Region centers follow moving planets. Their radii retain the largest
encountered authored capture extent, so shrinking a contextual planet cannot prematurely
end immunity. Immunity can outlast the cooldown indefinitely inside a cluster; there is no
forced recapture. Returning intentionally after clearing the cluster allows normal capture.

One anchor owns attraction and surface walking. A neighboring collision cannot replace it;
a blocked surface attachment releases into collision-protected floating with immunity.
Proximity capture requires 0.12 seconds of stable entry. Established capture retains the
authored exit range plus its existing escape margin even if neighboring entry zones shrink.

## Distribution and live ranges

All solid bounds, authored capture ranges and deterministic motion nodes were inspected.
Decorative rings, translucent shells and clouds remain non-solid. Selected paths change:

- Lantern binary center moves 2 m forward; binary separation increases from 2.6 to 3.4 m.
- Outer moon orbital radius increases from 8.5 to 9.2 m.
- Violet system center moves from (5.5, 3.6, -6.5) to (8, 6, -3).
- Companion and mote orbital radii increase from 2.8 to 3.5 m and 2.4 to 3.6 m.

Parents, orbital periods, tilts, eccentricities, body geometry and colors are preserved.
A one-hour deterministic sweep at 0.5-second intervals verifies canonical solid gaps of at
least 2.4 m and separated effective capture zones. This sampled sweep is not a proof for
all future orbital phases or player-driven body offsets.

Independently of the sweep, live capture ranges are capped at half each pair's surface gap
minus a shared 0.8 m zone gap. This follows current positions and radii, including responsive
motion and contextual scaling. Unsafe entry ranges become zero; colliders stay unchanged.
Existing anchors remain attached as entry ranges change. The underlying authored ranges
remain available for exit hysteresis and escape clearance.

Settings live in `app/data/player.ts`: `captureZoneGap`, `captureDebounce`,
`recaptureCooldown`, `minimumEscapeDistance`, `detachmentImpulse`, `detachmentDuration`
and `captureEscapeMargin`. Per-body authored ranges remain in `PLANET_GRAVITY`.

## Development visualization

Run `npm run dev` and open `/?gravityDebug=1`. Wire spheres show effective capture zones:
green for the active anchor, yellow for nearby zones, blue for others. Orange shells show
escape regions including the clearance margin; the player capsule turns orange during
immunity. The readout shows state, anchor, cooldown, escape gap and nearby zones.
In XR the readout is world-space. Visualization is development-only and opt-in.

## Verification and manual checks

`npm test` covers 111 cases, including cluster escape at 30/60/120 Hz, immunity after cooldown,
cooldown before clearance, moving zones, contextual shrinkage, collision during immunity,
single-anchor hysteresis, intentional re-entry and the one-hour orbital sweep. Existing tests
also cover spherical traversal, carried detach momentum and the XR A adapter.

TypeScript, ESLint and the production build pass. A Chrome development smoke check confirms
the scene renders with capture-radius wireframes and the debug readout, and Start Experience
and First Person switching work. Production chunks exclude the gravity visualization.

The full manual desktop escape cycle and physical Quest 3S checks are **NOT VERIFIED**:

1. Land in First Person; walk around the side and underside of a planet.
2. Press Space (XR A): confirm an outward jump followed by free floating.
3. Remain near the cluster past the cooldown; confirm no recapture while immunity is active.
4. Move clear of the orange regions; confirm capture becomes ready.
5. Intentionally approach another planet; confirm capture and surface walking resume.
6. Repeat near the binary pair, moving moons and contextually enlarged desktop planets.
7. During immunity, move into a nearby solid and confirm collision remains active.
8. In the headset, repeat using joystick movement and physical room-scale steps, then exit XR.

Spherical collision remains an approximation of faceted solids. Arbitrary overlapping solids
are not a general rigid-body simulation; live entry exclusion and escape immunity prevent
gravity handoffs but do not solve every possible multi-solid intersection.

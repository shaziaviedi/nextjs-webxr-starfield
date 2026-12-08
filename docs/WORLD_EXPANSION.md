# Additional destinations

Six bodies extend the existing thirteen in `app/data/fieldBodies.ts`. The scene's existing
`FieldSystem` discovers them automatically; rendering, gravity and collision share the same
body definitions and live motion model. Existing bodies and controls retain their current settings.

- **Prism Rise:** violet faceted solid and faint wire shell, radius 1.8 m, drifting around
  (0, 14, -5), above the initial field.
- **Blue Lantern:** dusty lavender glowing orb with a restrained halo, solid radius 1.6 m, drifting around
  (-14, 3, 1), to the left.
- **Quiet Tide:** dark sphere and thin warm ring, solid radius 2.1 m, drifting around
  (14, -10, -10), below and ahead to the right.
- **Low Prism:** muted violet angular solid inside a faint lavender shell, solid radius 1.6 m, drifting
  around (-10, -10, -5), below and to the left.
- **Echo:** pale violet faceted body and wire shell, solid radius 1.5 m.
- **Umbra:** violet sphere with 32 warm orbiting specks, solid radius 1.35 m.

Echo and Umbra orbit a drifting center at (1, 5, 18.5), behind the starting area. Their 10 m
binary separation uses the existing mass-weighted solver, a 210-second period and tilted plane.
The other bodies drift with small bounded amplitudes and periods of 110–150 seconds.

Direct flight to the initial surfaces takes roughly 4–7 seconds at the existing 3 m/s floating
speed, excluding acceleration, launch time and obstacles. New-body speed stays below 0.25 m/s
in the sampled motion checks. Explore below the starting plane while floating using Shift on
desktop or B in XR; turn around for the binary pair. No new input mapping is introduced.

## Spacing and walking

A one-hour sweep at 0.25-second intervals checks every new body's authored capture envelope
against all nineteen bodies. After subtracting a conservative 0.6 m for two maximum responsive
offsets, minimum sampled capture-zone clearance is 1.14 m (Blue Lantern/Ember), above the
configured 0.8 m gap. Every new body retains its full 2.2 m canonical capture range.
This is a sampled orbital check, not a proof of every future phase.

Live capture-range clipping still applies at any time, including contextual enlargement.
Contextual growth leaves capsule clearance to neighboring solids. Established anchors remain
locked; detachment retains the existing global immunity until cooldown and region clearance
both pass. No gravity, escape, player-scale or XR-origin code changed for these additions.

Walking uses the outermost structural shell, including transparent and wireframe shells,
or the core when no shell is present. Rings, halos and particle clouds stay decorative.
Automated tests exercise moving capture, more than one full great-circle traversal,
both poles/sides/underside, radial clearance, local UP, moving attachment, outward detachment
and ordinary-flight escape. They run both with canonical XR radii and desktop contextual
enlargement at different orbital phases. Existing regressions continue to pass.

## Cost and verification

The additions reuse CelestialBody, BodyShell, GlowingCore, FaintRing and ParticleCluster.
They add no lights, textures, dependencies, postprocessing or field particles; the 32 local
Umbra specks use the existing cached dot texture. Their visible components add twelve render
objects (thirteen draws per eye when all are visible, accounting for the two-sided ring).
No new per-particle CPU animation is introduced. This budget does not establish Quest frame time.

TypeScript, lint, the production build and all 122 tests pass. The local production page and
all fourteen linked JS/CSS assets return HTTP 200, with all six new definitions in the bundle.
The browser preview could not complete because browser focus changed during navigation.
Actual rendered appearance, physical Quest 3S comfort and headset frame rates are **NOT VERIFIED**.

Manual route: visit Blue Lantern, Prism Rise, Quiet Tide, Low Prism, then Echo and Umbra.
On each, land, walk to the side and underside, detach, fly clear and intentionally approach
the next. Repeat in desktop First Person and Quest, watching for surface mismatch, neighboring
capture, excessive halo/ring overdraw and sustained frame drops. Also revisit an original moon.
Development `?gravityDebug=1` shows capture zones and immunity; `?xrDebug=1` enables the existing
XR frame/quality/source readout.

# StarField

An interactive React Three Fiber / Three.js / TypeScript artwork with desktop exploration and preserved WebXR infrastructure. The scene uses seeded particle fields, autonomous celestial motion, and reusable player state.

## Run locally

```bash
npm ci
npm run dev
```

Open the Local URL printed by Next.js (normally http://localhost:3000). Build with `npm run build`; run the production build with `npm start`. The Next.js app remains deployable on Vercel.

## Code layout

- `app/page.tsx`, `layout.tsx`: Next.js entry points and the existing XR setup.
- `app/components/`: scene bodies/particles, field quality controls, player components and desktop controls.
- `app/simulation/player/`: player state, registry, locomotion, gravity, contacts and field triggers.
- `app/simulation/bodies/`: autonomous motion, response offsets and shared collision bounds.
- `app/simulation/`: shared interaction registry and quality governor.
- `app/data/`, `app/types/`, `app/utils/`: configuration, shared types and seeded particle helpers.
- `tests/`: simulation and particle regression checks.

## StarField overview controls

- Left mouse hold/drag: repel field particles and move the influence point.
- Right drag: orbit. Mouse wheel: zoom. Middle drag or Shift + right drag: pan.
- Release the pointer to recover the normal particle flow. Blur, tab hiding, capture loss, and XR entry also release the force.

`app/components/controls/OverviewControls.tsx` places the source along the camera's world-space ray, six metres from the camera by default. This does not depend on a horizontal plane or inaccurate raycasts against shader-animated points. It affects particles near that depth, rather than every particle under the cursor at every depth.

Configure `interactionDistance`, `radius`, and `strength` on `<OverviewControls />`. Disabling it retires only the overview source. Overview and active players use the shared interaction registry. Desktop controls are disabled during XR sessions.

The optional `?repulsionTest=1` panel still provides a separate fixed test source.

## Player architecture and experience modes

Use the mode buttons outside the canvas to select Overview or First person. First person uses WASD after clicking the scene to acquire mouse-look; Escape releases the mouse. Returning to Overview restores its saved camera pose. The canvas, scene, player objects, and animation clock stay mounted across mode changes.

- `app/simulation/player/Player.ts`: camera-independent world-space position/velocity (`Vector3`), body orientation and separate local look (`Quaternion`), local UP, ownership, active state, interaction settings, and six locomotion states plus grounded/airborne state. Position is the player's feet/root; eye height belongs to the camera adapter.
- `app/simulation/player/PlayerRegistry.ts`: register/unregister unique IDs, retrieve models, and `getWorldPosition(id, target?)`. Membership subscriptions notify React only when players are added/removed.
- `app/components/player/Player.tsx`: renderless R3F bridge that steps a model and publishes its particle interaction source. `PlayerManager` connects all registered models. No avatars or network clients are created.
- `PlayerProvider` shares one registry, one local model, and `overview | firstPerson` mode between the canvas and DOM controls. `usePlayers()` exposes that API for future input adapters.
- `DesktopPlayerControls` translates desktop input into world-space `desiredVelocity` and orientation; the locomotion simulation updates actual velocity/position. The camera composes body orientation with local mouse-look and offsets eye height along local UP. The XR controller adapter drives the same model through shared world-space locomotion input; desktop input is suspended during XR.

The local model is active in desktop First person and inactive in Overview. Other explicitly registered players have independent activity. Add a model with `registry.register(player)` and remove it with `registry.unregister(player.id)` or the cleanup returned by `register`. Update its pose/velocity directly or with `setPose`/`setVelocity`; high-frequency changes do not use React state. All active models publish namespaced `player:<id>` sources, separate from the temporary overview pointer source.

Particle source storage grows as a float data texture instead of imposing an eight-source uniform limit. Each field still uses its original analytic animation and one draw call. The practical source count depends on device memory and GPU time; no real networking is implemented.

First-person walking uses `app/data/player.ts` for spawn, invisible ground height, eye height, capsule dimensions, speed, acceleration/deceleration, and the brief entry-camera blend. Spawn is checked against current body positions before first-person starts. Mouse pitch does not affect WASD direction or walking height. Click to capture the mouse; Escape releases it. If pointer lock is unavailable/denied, focus the scene by clicking, use WASD, and hold left-drag to look.

`app/simulation/player/groundMovement.ts` integrates acceleration analytically, sweeps a vertical capsule against conservative body spheres, and slides along contacts. Opaque shells and cores block walking; transparent shells, halos, wireframes, and rings remain decorative. The shared `FieldMotionProvider` steps the original body model before player movement, so collisions follow current orbits without creating another simulation. Ground is logical only: no floor or avatar is rendered.

### Cohesive locomotion

`locomotion.ts` extends the existing ground movement into:
`WALKING_GROUND → LAUNCHING → FLOATING → PLANET_CAPTURE → WALKING_PLANET → DETACHING → FLOATING`.
The crossing and standing-loop tubes in `app/data/player.ts` trigger a debounced, finite strong launch once per ground entry. Dust and individual particles do not trigger it. Floating WASD follows the full view direction, Space ascends and Shift descends, with bounded damped velocity. Particle repulsion stays active in every state.

`app/data/player.ts` centralizes speeds, launch strength/duration, trigger thresholds/cooldowns, capture acceleration/range/speed, alignment, landing tolerance, surface walking and detachment. `activeFieldRegions` contains trigger selection/radii. `PLANET_GRAVITY` overrides individual bodies; `gravity.ts` builds reusable `GravitySource` objects from the existing opaque-shell/core collision bounds. Capture distances are metres beyond the solid surface, not centre distances. Decorative rings/halos remain non-solid.

Capture attracts toward each body's current animated centre. Body UP aligns with the radial normal through minimal quaternion swings; local mouse yaw/pitch remain separate. An oriented capsule sweep prevents tunnelling through translating spheres. A `SurfaceAnchor` stores the target ID, radius and radial direction. Walking integrates tangent movement along the sphere and parallel-transports orientation continuously across sides, poles and underside. Tiny bodies have an angular speed cap. Anchors follow the shared body's translation; decorative mesh spin does not drag the player.

Space on a planet applies an outward impulse while preserving tangent and planet translation velocity. That press is consumed until key-up, so it cannot also ascend. All planetary capture stays disabled until the 1.35-second cooldown ends and the player's capsule clears the departed and encountered capture regions by 0.75 m. Collision protection stays active. Live entry ranges keep a gap between neighboring capture zones; established anchors use separate exit hysteresis. See [planetary escape](docs/GRAVITY_ESCAPE.md) for settings, orbital checks and development visualization. Releasing pointer lock clears input intent while the simulation continues damping/attraction. Switching modes retains the state, anchor and timers without remounting the scene. Desktop input/camera writes are suspended during XR; headset poses are never overwritten.

`beginLanding(player, contact)` still accepts explicit `kind: 'player'` contacts via a future adapter. Automatic player collisions and networking are not implemented. Spherical collision bounds approximate faceted meshes. Development builds have a collapsible locomotion readout (state, velocity, planet, surface distance, field, gravity/UP, target and recapture timer) without per-frame React updates. Production retains the compact state/controls HUD.

See [locomotion implementation and validation](docs/LOCOMOTION.md). The earlier [milestone audit](docs/FUNCTIONAL_TEST_REPORT.md) describes the previous three-state implementation.

Run the model/registry tests without adding a test dependency:

```bash
./node_modules/.bin/tsc --outDir /tmp/starfield-tests --module commonjs --target es2020 --moduleResolution node --skipLibCheck --esModuleInterop tests/*.test.ts
NODE_PATH="$PWD/node_modules" node --test /tmp/starfield-tests/tests/*.test.js
```

## Density, performance, and body response

The background uses a faint world-oriented plum/indigo gradient inspired by the supplied
reference. `app/data/skybox.ts` centralizes its palette, intensity, spatial variation, optional
dither and matching fog tint. The infinite background adds one small inward-facing mesh per
eye and ignores camera translation. See [skybox settings and verification](docs/SKYBOX.md).

The Density selector provides Auto, Low (12,100 field particles, the original budget), Quest (19,593), Balanced (25,450), and High (37,185). Auto starts Balanced, downgrades after sustained slow foreground frame windows, and restores Balanced after sustained recovery/cooldown. XR starts Quest and can fall back to Low against the reported native frame deadline, then recover. Desktop selection returns on exit. Base presets are in `app/data/fieldQuality.ts`; desktop stream multipliers are in `app/data/bioluminescence.ts`, and Quest density/visibility settings are in `app/data/questParticles.ts`.

Streams gain more density than ambient dust, retaining intentional empty pockets. `fieldParticles.ts` holds the high-preset capacity and each original `referenceCount`. Original particles retain their exact seeded attributes; additional particles use the same stream/dust distributions with a separate extension seed. Buffers are generated once and presets only change draw ranges, preserving time, stream geometry, materials, and colour/glow settings. Field draw calls remain nine.

Append `?performance=1` in development for frame timing (mean FPS and p95 frame interval), updated every two seconds after warmup. These are presentation/frame-interval diagnostics, not GPU execution timings. `?xrDebug=1` exposes the existing world-space XR monitor. Actual headset performance still needs device testing. See [Quest particle tuning](docs/QUEST_PARTICLE_TUNING.md) for budgets and the reach/visibility checklist.

`responsiveMotionModel.ts` overlays a bounded response on `kinematicModel.ts` without modifying the original solver, phases, or configuration. It reads active sources from the shared interaction registry, applies smooth radial falloff from the solid collision boundary, reduces response with body mass, and exponentially recovers. All simultaneous sources contribute; total displacement is capped at 0.3 m, with lower own-response caps for heavier bodies. Moons inherit parent displacement to preserve their orbital relationships. Mouse and fixed test sources can also exercise the response. Configure gain, mass scaling, cap, and recovery in `app/data/bodyInteraction.ts`.

Rendered bodies, collision queries, and landing supports all read the same final responsive world positions. No n-body physics or new renderer is introduced. The unused potted-plant model, generated component, tutorial cube, GLTF-only type, and gltfjsx dependency have been removed.

Earlier density-only milestone verification, before trails and bioluminescence: Chrome at 1280×900, DPR 1, with 180-frame foreground samples after warmup. The original 12,100-particle build and Low/Balanced/High/Auto presets all stayed near the display's 120 FPS cap in Overview and active First-Person walking. Baseline p95 frame intervals were 9.2–9.3 ms; then-current Balanced/High p95 samples were 9.8–10.3 ms (about 0.5–1.1 ms higher, with mean intervals still around 8.33 ms). These short vsync-limited samples do not measure GPU headroom or guarantee headset/mobile performance. Balanced remains the conservative Auto starting point. Low/High screenshots and GPU readback checks confirmed denser existing streams, unchanged original particle paths, nine field draws, and no buffer/shader rebuild on quality changes.

Movement feedback follows the local player's state events, including transitions within physics substeps. Launch briefly brightens nearby stream/dust particles; capture increases a local glow and low tone as the surface approaches; landing adds a faint ripple aligned to the current surface normal. Walking uses a very quiet movement texture, and floating softens the ambient tone. Feedback never moves the camera or changes physics. The state label is confined to development debug controls.

The supplied `public/audio/space-music.mp3` is the primary stereo soundtrack. Start Experience or Enter VR unlocks the existing Web Audio context; the track loads once and loops through a short equal-power boundary crossfade. Music continues through Overview, First Person and XR entry/exit. Floating gently lowers its level/treble, capture adds a small gain increase, and surface walking restores the baseline. **Mute sound** on desktop and the world-space VR menu controls music and cues together without resetting playback. The quieter procedural bed and one reusable transition voice remain; Overview silences those cues, and hidden tabs fade all audio. See [audio integration](docs/AUDIO.md) for inspection, settings and loop/device limitations.

For perceptual QA, enter first person, walk into an active stream, wait for floating, approach a planet, land on its side/underside, then detach. Check the launch pulse/rise, quieter floating ambience, increasing capture cue, and single soft landing confirmation. Repeat muted and across Overview/first-person switches. Physical headset comfort and audio balance require device testing; the XR adapter now drives the same player state machine; device testing remains required.

### Contextual planetary scale

The world now includes six additional destinations: Prism Rise above the starting area,
Blue Lantern to the left, Quiet Tide and Low Prism below, and the Echo/Umbra binary behind.
Their canonical walking radii range from 1.35 to 2.1 m. They use the existing body components,
gravity, contextual scale limits and cluster escape rules. See [world expansion](docs/WORLD_EXPANSION.md)
for positions, spacing checks and the headset test route.

The experience uses contextual **planet scaling**, rather than reducing the player. Player dimensions, movement speeds, the 1.6 m desktop eye height, and headset tracking units remain in metres. Shrinking the player would also require changing capsule dimensions, eye offsets, locomotion rates, and the XR origin/tracked-controller transforms together.

`app/data/contextualScale.ts` holds the maximum scale multiplier, desired surface radius, approach distance, interpolation rate, recovery distance, maximum surface expansion speed, and minimum safe separation. Small bodies can enlarge substantially; nearby solid bodies limit expansion to leave room for the full player height. The approached body's existing child geometry inherits its group transform. Definitions, colours, particle shaders, canonical body centres, and orbital distances are unchanged.

The local radius is shared by rendering, collision queries, gravity, and spherical walking. Capture distances remain metre offsets measured from the **current** surface, rather than growing into enormous attraction zones. Scaling starts only for the actual captured/attached body; `startDistance` eases expansion within that capture. A radius adjustment carries the player along the surface normal, accounting for capsule height and UP alignment, without adding radial expansion to velocity. Obstructed adjustments pause instead of pushing the player through another collider. Detachment inherits ordinary tangent/orbital velocity; distance from the departure surface controls recovery. Overview eases all contextual radii back to their original values.

This is a single-visitor contextual collision/render layer, not a shared physical resize. Canonical radii and motion remain separate. Future multiplayer must replicate canonical positions or body ID plus a surface normal/anchor, then map those into each visitor's contextual view. Raw contextual player positions cannot be treated as authoritative shared world positions, and independently expanded planets cannot participate in one shared collision simulation without an agreed mapping or shared scale policy. The existing conservative spherical colliders still bound faceted meshes; contextual scaling does not introduce detailed terrain collision. XR entry recovers canonical scale and leaves headset transforms alone; XR locomotion uses the same player and canonical XR collision radii.

Manual visual/device checks: start in Overview and check original proportions; approach a body in First Person; watch gradual expansion during capture; land and walk over its poles and underside; detach and move beyond the recovery distance; check gradual restoration; repeat with another body and return to Overview. Confirm camera comfort and surface clearance in each case. Automated scale regressions cover smooth/rate-limited changes, dynamic gravity radii, a full sphere traversal, translating-body attachment, velocity preservation, neighbor limits, a second landing, and Overview recovery.

### Repulsion trails

Stream and dust particles now have temporary, colour-matched luminous trails during repulsion. A fixed circular texture retains ten snapshots of the eight strongest smoothed interaction sources. Instanced ribbons reconstruct sampled past positions using the same analytic motion as the original points, then interpolate those samples into smooth curves. This is a bounded source-history reconstruction, not a full per-particle trajectory buffer or full-scene motion blur. With more than eight simultaneous sources, only the trail reconstruction uses the strongest eight; ordinary repulsion still uses every source. The default length multiplier follows reconstructed history; changing it deliberately stretches or shortens that history around the head.

Configure `app/data/particleTrails.ts`: `length` is a visual length multiplier, `brightness` controls glow, `fadeDuration` is the history/fade window in seconds, `minimumRepulsion` is a displacement threshold in metres, and `maximumStreakLength` limits visible distance from the trail head in metres. Quality presets control particle sampling stride and ribbon tessellation. Low/XR renders fewer ribbons and segments. Repulsion speed increases brightness, while temporal history naturally makes faster movement cover a longer distance. Stationary influences leave much fainter traces than moving sources, and unaffected autonomous flow gets no trails.

The source-history texture is fixed at 2,720 bytes with the default settings. Trail geometry is allocated per volume and reused; quality replacement disposes old geometry. Idle history hides the extra meshes, while active trails add at most one draw per stream/dust volume. There are no per-particle CPU updates, accumulating trail objects, render targets, or camera changes. History expires after release and resets after long tab pauses. The existing repulsion recovery can continue generating fading traces briefly before the final history window expires.

Validation includes repeated interaction/release cycles, bounded storage, strongest-source selection, preservation of original particle attributes, quality budgets, and geometry disposal. A temporary Chrome GPU harness using the project's particle data and shaders verified shader compilation, repulsion and moving-source traces, idle/release behavior, stable geometry/texture counts, and nine idle versus eighteen active particle draws. Chrome's Energy Saver held both idle and active tests around 33 ms per frame; this is a frame-interval observation, not a GPU benchmark or headset performance guarantee. Full application and physical WebXR interaction checks remain necessary.


### Reactive bioluminescence

`app/data/bioluminescence.ts` centralizes ambient brightness, interaction gain, spatial glow falloff, recovery duration, propagation reach, density multipliers, trail glow, halo size, and bloom strength/threshold. The existing Density selector controls particle/trail quality; the new Halos selector offers Off, Soft, and Rich. XR retains the 12,100-particle Low budget and reduces halo strength. Off disables the extended halo effect while keeping movement feedback and reactive particle brightness.

There is no postprocessing composer. Bloom here is a thresholded shader halo approximation inside each particle sprite, rather than a screen-space blur pass. Core dimensions stay sharp as the sprite expands to accommodate the halo, and only emission above the threshold gains the outer skirt. Each particle keeps its existing colour. Emission is bounded; dark background pixels and celestial-body materials are untouched. Slow spatially coherent breathing replaces the stronger independent twinkle.

The existing interaction texture's spare channels carry a separate smoothed glow envelope and activation age. Glow spreads gently beyond the force radius during activation, illuminating only particles on the existing field structures. Repulsion amplitudes, positions, controls, and planetary physics keep their existing calculations. Recovery duration is the approximate time to lose 95% of source glow; negligible residual glow is retired automatically. The trail history records the same envelope, so particle and trail illumination respond together without persistent exposure accumulation.

Crossing, mass-wake, and standing-loop receive additional concentrated packets along their existing analytic loops. All previously allocated particle attributes, including the former High preset's particles, remain byte-identical. New particles use a separate seed and narrower offsets, while the other streams and dust distributions retain their original placement. Balanced includes part of these concentrations; High adds more without filling the negative space between structures.

The same-camera Chrome shader harness was compared at idle, sustained interaction, and recovery. All particle/trail shaders compiled without errors, source glow rose to 1.8 and returned to zero, field draws returned from eighteen to nine, and geometry/texture counts remained fixed after allocation. Frame intervals stayed around 8–9 ms in this desktop harness. This is not a GPU headroom measurement, full-app interaction audit, or headset guarantee. Automated checks cover 100 repeated activations, non-accumulating glow, frame-rate-independent recovery, unchanged force envelopes, original particle attributes, density bounds, and halo presets. Full application and physical WebXR QA remain outstanding.


### Experience entry

The initial StarField landing screen sits over the live scene. Start Experience reveals the existing Overview/First-Person controls without replacing the Canvas, XR store, field, or player registry. Instructions can be reopened from the lower-left help button, dismissed with Continue or Escape, and keep keyboard focus inside the dialog while open. The layout adapts to narrow and short browser viewports.

Immersive VR support is queried with `isSessionSupported('immersive-vr')`; unavailable/insecure browsers show an explanation instead of an entry button. The existing store handles `enterVR()` directly from the click handler, with concurrent requests coalesced and a desktop fallback on failure. Automatic session offers, granted-session entry, and emulation are disabled. Nothing requests a session on page load. Audio unlock is registered by the existing feedback component and called from the entry gesture; pre-entry pointer/key events cannot initialize it.

During VR, a world-space menu provides instructions, sound mute, and Exit VR, selectable with the existing hand/controller ray interactions. The panel is placed in front of the viewer on entry and stays anchored there. System-menu exit remains available. Session end restores the desktop Overview and help controls; player pose and field runtime are retained. This entry flow does not add XR locomotion or change the existing XR origin.

Validation: `npm run build` succeeds; all 73 regression tests pass. Chrome production checks covered the animated landing screen, unsupported-VR explanation, desktop entry, Overview/First-Person switching, walking input, repeated instruction opening, Escape dismissal/focus restoration, and a 390×844 responsive viewport. Tests verify support detection, synchronous user-gesture request ordering, duplicate-request prevention, rejection recovery, and audio startup rules. Physical headset entry, world-menu selection, and session exit still require device QA.

### Instructions and movement hints

`app/experience/instructions.ts` is the shared content source for desktop control lists, VR instructions, and labels keyed by the existing `MovementState` type. Desktop help now lists the implemented launch, floating, planetary capture, spherical walking, detach, and mouse-lock fallback mappings. VR currently describes head movement, trigger-based controller selection, and hand-ray pinch selection when available. It now includes left-stick movement, right-stick snap turning, A/B vertical movement, A detachment, and the upright planetary-view limitation.

The desktop dialog has a persistent Close control, Escape dismissal, and focus restoration. Opening it releases pointer lock, clears held movement/detach intent, and disables Overview repulsion/orbit input. The player and camera adapters remain mounted; closing help leaves the view intact and allows a fresh click to resume mouse-look. The world-space VR panel uses larger text and separated selection targets at a two-metre viewing distance. It is upright and world-anchored, stays still as the head moves, and repositions only when reopened. Its menu intercepts pointer events, while transient world-space hints do not intercept rays.

`movementHints.ts` subscribes directly to the player model's transition events. It replaces one message at a time, expires it after 4.5 seconds, and cancels prior timers. Unchanged frames do not restart a hint. Help, Overview, hidden tabs, and inactive players suppress the text. The existing audiovisual feedback remains independent and continues to use the same state machine. XR hints use the active shared player driven by the controller adapter. Lost headset tracking suppresses hints; VR labels describe the implemented A/B actions.

Regression checks cover real player transitions, unchanged-frame suppression, expiry, queued stale timers, menu suppression, cleanup, desktop/VR detach bindings, and world-panel placement under head tilt. Physical Quest 3S text readability and controller/hand selection still require device testing.

### Tracked XR particle interaction

`XRInteractionRuntime` samples the current session's `XRFrame` after the XR store has updated its origin/reference space and before the shared interaction texture/history update. It uses the installed Three 0.180.0, Fiber 9.3.0, and XR 6.6.26 APIs. Pose coordinates are transformed through the existing `XROrigin` world matrix exactly once. The adapter never writes to a tracked camera, controller, joint, or origin.

The body source estimates a torso 0.55 m below the headset, clamped above the reference-space floor. Controllers use their grip poses, including world orientation. Hands use a weighted wrist/middle-metacarpal center without requiring a pinch. These are separate `xr:local:body`, `xr:local:left`, and `xr:local:right` sources in the existing `InteractionSource` registry. A tracked palm takes precedence over a controller on the same side; an unavailable palm can fall back to a tracked controller. Untracked, emulated-position, invalid, disconnected, hidden-session, and ended-session poses exert no force. Immediate XR removal clears the relevant force texels; ordinary desktop release/recovery and the bounded particle trail history retain their existing behavior.

`app/data/xrInteraction.ts` configures torso estimation, each source's radius/strength/smoothing/response speed, speed influence and caps, and tracking discontinuity thresholds. Velocity is estimated in reference space, so changing the virtual origin does not produce a motion-strength spike. New tracking, input switching, large pose jumps, reference-space resets, and long frame gaps reseed the filter without a velocity boost. Only a few input poses are processed on the CPU. The existing shaders, gradients, geometry, glow limits, trail history, and quality presets are reused.

Controllers now use a 0.30 m radius; palms use 0.25 m. A gentler 0.85 m torso source remains independent. Squared smooth falloff concentrates force near the center, and XR glow stays inside each source radius. Left/right tuning multipliers are independent. Filtered hand/controller positions remain within 2.5 cm of tracking, and the registry does not filter those positions again. Motion boosts force and glow within explicit caps; historical trails retain the same localized falloff.

Hand tracking is requested as an optional session feature through the existing XR store. Body tracking is explicitly disabled: the torso is an estimate, not a restricted body-tracking request. Room-scale movement changes proximity sources and passes collision-aware physical displacement into the shared locomotion system described below. The existing `Player` is active in XR, while its desktop particle source is suppressed to avoid duplicating the XR torso source. Desktop controls resume through the existing exit flow. Celestial geometry and orbit calculations are unchanged; the existing bounded body-response system continues to consume the registry as before.

For the optional input monitor, run the development server and add `?xrDebug=1`. It shows session visibility, estimated-body tracking, connected tracked-pointer inputs, side/type, tracked/selected status, and total active registry sources, refreshed at most four times per second. It appears as a desktop readout before entry and an anchored, non-interactive world-space panel in VR. It is excluded from production rendering.

Automated coverage uses synthetic XR frames and real interaction textures/history: torso/origin composition, input orientation, simultaneous body/left/right forces, palms without pinch, missing joints, per-side loss, repeated hand/controller switching, bounded storage, session suspension/end/reset, invalid/emulated poses, pose discontinuities, velocity/strength caps, origin versus physical motion, shared reactive glow/trail recovery, and unchanged desktop response. All 88 regression tests, TypeScript, lint, and production build are checked separately from device validation.

Physical Meta Quest 3S testing remains required. In Meta Quest Browser over HTTPS, enter VR, dismiss instructions, and move through a dense stream; check body response, each Touch Plus controller, both together, then both bare hands without pinching. Confirm nearby particles displace/glow and trails fade. Occlude one hand/controller, switch repeatedly between hands and controllers, recenter, open/close the system menu, exit, re-enter, and return to desktop. Check that the development monitor reports tracking/selection correctly, no source remains at a lost pose, and desktop interactions still work. Controller/hand model alignment, browser feature availability, stereo appearance, panel readability, force tuning, and sustained headset frame rate cannot be established by synthetic frames or a successful build.

API references: [XR origin](https://pmndrs.github.io/xr/docs/tutorials/origin), [XR input state](https://pmndrs.github.io/xr/docs/tutorials/gamepad), [WebXR poses](https://developer.mozilla.org/en-US/docs/Web/API/XRFrame/getPose), and [joint poses](https://developer.mozilla.org/en-US/docs/Web/API/XRFrame/getJointPose). Installed package declarations and implementations were inspected alongside these references.


### XR joystick locomotion and planetary comfort

`XRLocomotionControls` now owns the single existing `XROrigin` and adapts Touch Plus input to the same `Player` and `createPlayerLocomotion` used on desktop. There is one simulation update per player per frame. `locomotionInput.ts` contains shared world-space movement, one-shot detach, tracking suspension, and separate physical displacement. Keyboard and XR adapters use the same intent-writing function; the physics remains independent of device buttons and events. Existing launch, attraction, swept collision, local UP alignment, moving-planet anchors, tangent movement, detachment impulse and recapture timers remain in that simulation.

The adapter reads `xr-standard-thumbstick`, `a-button`, and `b-button` from the installed XR 6.6.26 controller state, after that package resolves the input source's profile layout. It checks the native and resolved `xr-standard` mappings and uses no hard-coded button/axis indices. Absent layouts or components produce neutral input. Left-stick input moves relative to headset yaw, projected into the current ground/surface tangent frame; floating uses a horizontal world-UP frame. A/B ascend/descend only in FLOATING; A detaches only on a planetary surface. There is no initial-ground jump in the existing simulation. Trigger/pinch continue to select interfaces through the existing XR pointer system and are unrelated to proximity repulsion.

`app/data/xrLocomotion.ts` centralizes joystick dead zone, movement speeds, smoothing, 30-degree snap angle, turn thresholds/cooldown, vertical speed, physical-step limits, and comfort mode. Movement speeds remain bounded by the shared simulation's limits in `app/data/player.ts`. Snap turning pivots around the current eye position, requires centering before another turn, and never writes the headset's local pose. Controller reconnection, loss of headset tracking, and session re-entry require neutral controls before movement/actions resume. Opening instructions suppresses joystick/buttons while tracked physical movement and the shared simulation continue. Session hiding or invalid viewer tracking suspends physics; resuming synchronizes moving-body history before stepping again. Session exit restores the origin transform and retains the shared player's simulation position/state for desktop or re-entry.

Tracked horizontal head displacement is sampled in reference space, independently of the virtual origin. The shared ground sweeps, flight capsule sweeps, and spherical movement apply it without turning it into simulated velocity. Large tracking jumps and reference-space resets reseed the measurement. After physics, the origin places the tracked eyes at the player's collision feet plus the current local UP times measured head height. This preserves natural height/crouching and keeps the eye pivot above the surface without camera bobbing. The existing capsule dimensions remain fixed; extreme user heights and crouching still need device collision QA. Hand/controller particle sources sample the updated origin afterward, and cannot themselves trigger a body launch.

The default `comfortMode: 'upright'` keeps the origin's rotational UP aligned to world UP. The collision body still aligns to planetary gravity, but its continuous roll is not applied to the user's view. The eye position follows the outward surface frame while tracked head orientation remains separate. This is a deliberate VR limitation: steep/underside surfaces can look vertical or inverted, and steering may require looking or snap-turning along an available tangent. It is not a claim that arbitrary spherical gravity feels natural in VR. `comfortMode: 'surface'` explicitly opts into full body-frame view alignment and full spherical traversal, including continuous artificial roll during capture/walking. That mode can be uncomfortable and should be enabled only for supervised headset testing. Desktop alignment is unchanged. No comfort overlay is needed for the default upright strategy; no full-screen effect or extra scene pass was added.

Automated tests now total 98 and cover the named-component guard, dead-zone/head-relative walking, shared acceleration/damping, eye-pivot snap turning/rearming/cooldown, body field launch, A/B vertical controls, capture, tangent traversal, upright visual orientation, moving attachment, outward detach with carried velocity/cooldown, held-A suppression, full traversal in opt-in surface mode, physical collision, tracking discontinuities, disconnect/reconnect and adapter reset/re-entry. These tests use synthetic poses/controller states and the real shared simulation; they do not verify a physical Touch Plus mapping or headset comfort. TypeScript, lint and production build are validated separately.

Physical Quest 3S acceptance: use Meta Quest Browser over HTTPS and the development `?xrDebug=1` monitor. Confirm each reported input profile, native mapping, resolved thumbstick axis indices, A/B indices and live named values by moving/pressing the actual Touch Plus controls; do not infer success from the build or generic profile name. Center sticks/release buttons, dismiss help, walk and snap turn both ways, enter an active field with the body, ascend/descend, approach a moving planet, land, walk around its tangent surface, and press/release A to detach. Confirm that controller/hand proximity alone never launches the body. Test physical walking near collision bounds, tracking loss, controller reconnection with held controls, system-menu suspension, recentering, exit/re-entry and desktop continuation. Validate upright-mode eye clearance and comfort on sides/underside; assess surface mode separately if enabled. Stereo alignment, actual mapping delivery/profile fetches, visual motion comfort and sustained headset frame rate remain unverified without that hardware session.

### Quest compatibility audit

See [the Quest 3S audit and physical acceptance checklist](docs/QUEST3S_AUDIT.md) for verified results, fixes, measured geometry budgets, deployment evidence and all **NOT VERIFIED** device behaviors. Run `npm test` for regression checks and `npm run audit:particles` for reproducible buffer/vertex budgets. `node scripts/check-deployment.mjs https://nextjs-webxr-3g6a.vercel.app/` checks public HTTPS and linked production assets.

Desktop High/Balanced remain unchanged. XR uses Quest (the original 12,100-particle XR budget) with lighter history interpolation; sustained misses against the reported active refresh rate can fall back to Low, which preserves all streams and reduces ribbons/halos. Native refresh is left at the browser/device's current setting. Diagnostics and optional `?xrEmulate=1` IWER testing are development-only; emulation does not certify Quest hardware.

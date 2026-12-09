# StarField Quest 3S audit

Date: December 6, 2026. Target: Meta Quest 3S, Meta Quest Browser, immersive WebXR over HTTPS.

The later [Quest particle tuning](QUEST_PARTICLE_TUNING.md) supersedes the particle budgets,
stereo point sizing and hand/controller reach described in this dated audit.

## Result

The browser/R3F/Three/WebXR architecture is preserved. Local automated checks and production rendering pass. Development emulation exercises entry, body/controller/palm source registration, hand/controller switching, tracking loss, exit and re-entry. **Actual Meta Quest 3S compatibility and native headset performance: NOT VERIFIED.** No physical headset was available.

The deployed commit `f5e6fa8` has a successful public Vercel status. The public HTTPS application and all 14 linked JS/CSS assets load. Latest local diagnostic/error-reporting and timing-reset changes, this report, and the additional regression test were not deployed by this audit. Private Vercel build logs/project settings: **NOT VERIFIED**.

## Compatibility findings and fixes

- Installed versions: Three 0.180.0, React Three Fiber 9.3.0, `@react-three/xr` / `@pmndrs/xr` 6.6.26, React 19.1.0, Next 15.5.27. The installed declarations and implementations were inspected alongside the XR documentation. No renderer migration or root Three upgrade was made.
- The existing single Canvas, XR store, and `XROrigin` remain. The origin is controlled by the XR adapter; tracked head/joint/controller poses are read rather than overwritten. Desktop and XR share the existing player simulation.
- Immersive entry checks secure context, `navigator.xr`, and `isSessionSupported('immersive-vr')`. Session requests stay in a user gesture and failures leave desktop available. Hand poses, controller grip poses, current session sources, profile component availability, and tracking status are checked at runtime. No Quest user-agent inference is used.
- XR defaults previously requested unused anchors, planes, meshes, hit tests, DOM overlay and layers. `xrSession.ts` now requests the existing required local-floor reference space and optional hand tracking; unused features, including body tracking, are disabled. Torso tracking is an estimate from viewer pose. No camera, passthrough, or restricted body-tracking feature was added.
- The XR package defaults to requesting the highest supported refresh rate. `frameRate: false` now leaves the active browser/device rate unchanged. The quality governor uses the reported active rate; if unavailable, the target is unknown and native-deadline adaptation is not guessed.
- Particle sizing previously used the desktop drawing-buffer height during XR. It now reads the render camera's per-eye viewport in `onBeforeRender`, with a desktop drawing-buffer fallback.
- The opt-in IWER development UI initially failed with `material.onBuild is not a function`: nested Three 0.165 renderers were mixed with the app's Three 0.180 objects. Targeted npm overrides deduplicate `@iwer/devui` and `@iwer/sem` to the existing root Three dependency. Emulated rendering passed afterward. No dependency was added; the lockfile removes two nested Three copies.
- The support check now re-runs when an asynchronously installed development emulator becomes available and removes its listener from the original XR system. Synthetic positions are accepted only through an explicit development-emulator path; default/native tracking-loss guards remain enabled and have regression coverage.
- Diagnostics now clear timing samples when session, refresh rate or quality changes, avoiding a stale XR refresh target after exit. Entry failure details are visible only in development diagnostics.

Three 0.180 uses WebGL 2. The field uses vertex texture sampling of small nearest-filtered floating-point data textures, not floating-point render targets, WebGPU, or GPU compute. GLSL source is processed by the existing Three ShaderMaterial pipeline. Desktop and emulated XR rendering showed no captured shader errors. Quest Browser's actual driver compilation, per-eye sizing, stereo appearance and WebGL-disabled fallback behavior: **NOT VERIFIED**.

## Cost audit and performance changes

The audit measured generated buffer sizes and submitted geometry before changing quality budgets. These are reproducible cost measurements, not GPU timings. See [quest-particle-budgets.json](quest-particle-budgets.json); run `npm run audit:particles` to regenerate them.

- Desktop High is unchanged: 37,185 field particles and up to 1,026,306 submitted trail vertices per eye. Balanced remains 25,450 particles / 248,274 trail vertices per eye.
- Quest preserves the previous XR field budget and every original stream: **12,100 particles**, 18,198 trail vertices per eye. No stream was removed or arbitrarily thinned. All original particle attribute hashes still pass.
- Low also retains **12,100 particles**. It lowers trail sampling to 3,048 submitted vertices per eye, **83.25% fewer than Quest**, and uses 71,104 trail attribute bytes rather than 143,376. Its halo gain and maximum point-size cap are lower. This targets ribbon/transparent work before removing the field's defining structure.
- Quest/Low trails use a linear history curve instead of evaluating cubic neighbors. For an affected vertex the shader evaluates three history points including its head instead of five: **40% fewer history-point evaluations** on that path. This is not a claim of 40% faster frames. Desktop cubic trails are preserved.
- Field particle arrays allocate 1,672,880 bytes at all presets; draw ranges select density without regenerating the artwork. The global source-history texture is fixed at **2,720 bytes**, ten rows and at most eight historical influence sources. Ordinary repulsion retains all current sources. Trail buffers are reused and disposed on quality replacement.
- The field submits nine point draws per eye at idle and up to nine additional instanced ribbon draws while history is active. These are field-only counts; celestial bodies, inputs and UI add draws. ShaderMaterial already defaults to a single pass for these double-sided ribbons in Three 0.180. There are no thousands of React particle components or per-particle CPU updates.
- There is **no EffectComposer or full-screen bloom/motion-blur chain** in this project. The bloom controls shape local particle halos in the existing shaders. No postprocessing pass needed removal. Transparent halos, shells, particles and ribbons remain the main fill-rate risks; the original celestial geometry/material design was preserved.
- Auto desktop thresholds remain unchanged. In XR, sustained mean/p95 misses against `1000 / session.frameRate` downgrade Quest to Low; sustained recovery and cooldown can restore Quest. Unknown refresh rate does not imply 72/90/120 Hz. Foreground sample windows are bounded to 512 frames, skip warmup/hidden sessions, and publish about every two seconds.
- XR input work is limited to viewer/controllers/palm joints. Its scratch transforms are reused; collision/locomotion remains shared. Some existing collision routines allocate temporary vectors, but no measured desktop CPU bottleneck justified rewriting physics in this audit.

Chrome development observations: about **8.3 ms mean / 9.0–9.5 ms p95** in settled desktop and emulator snapshots. The emulator reported a 90 Hz target while the desktop host supplied roughly 120 frame callbacks/s. This is host presentation timing, not headset GPU headroom, thermal behavior, reprojection data, or a controlled before/after benchmark. Idle desktop snapshots showed roughly 37–40 scene draws; active trails and XR input models increased them. Model caches retain additional geometries/textures after first loading controllers and hands; long-run device memory behavior is **NOT VERIFIED**.

## Verification completed

- `npm test`: **103 tests pass**. Includes existing desktop/player, field hashes, repulsion/glow/history, spherical locomotion and XR input tests, plus native-refresh budgeting, Quest/Low geometry budgets, feature requests and explicit synthetic-position guards.
- `tsc --noEmit --incremental false`: pass. ESLint: pass. `git diff --check`: pass.
- `npm run build`: pass; static Next output, root route about 309 kB / 422 kB first-load JS. No custom Node service is required for Vercel hosting.
- Local `next start`: production landing, field, bodies, Start Experience, desktop controls and unsupported-VR fallback render. `xrDebug`, `performance`, and `xrEmulate` query parameters do not activate diagnostics/emulation in production; development UI strings are absent from the production chunks.
- Development Chrome/IWER: supported entry appears only after detection; the application enters through its existing store; field, controllers, hands and world-space help render. Body plus two controllers registers three sources; switching to hands retains three; disconnecting the left hand leaves body plus right hand. No captured shader errors in these checks.
- Emulated help can be hidden/reopened using development session tools. Session end clears XR sources, restores desktop Overview and desktop quality; re-entry succeeds. Desktop First Person activates afterward, help opens/dismisses with Escape, and Quest/Low quality selections keep the displayed 12,100 particle budget.
- The earlier emulator entry failure was followed by successful fresh-page entry, exit and re-entry. Failed entry also left a usable desktop flow. Exhaustive browser/device failure modes: **NOT VERIFIED**.

The development helper buttons are not proof of controller-ray or hand-pinch selection of the world-space menu. Actual pointer-lock walking, sustained Overview mouse repulsion, ray/pinch menu activation, and the full joystick-to-planet journey were not all driven end-to-end in this browser audit. Their core logic is covered by automated tests; end-to-end device behavior remains **NOT VERIFIED**.

## Deployment checks

[Public experience](https://nextjs-webxr-3g6a.vercel.app/) responds HTTP 200 over HTTPS, advertises Vercel and HSTS, and renders its field after Start Experience in Chrome. All **14** linked production JS/CSS assets return HTTP 200; none contains the development monitor/session-tools strings. Evidence: [quest-deployment-check.json](quest-deployment-check.json). Repeat with `node scripts/check-deployment.mjs https://nextjs-webxr-3g6a.vercel.app/`.

The [public commit status](https://api.github.com/repos/shaziaviedi/nextjs-webxr-starfield/commits/f5e6fa8/status) reports `success` / “Deployment has completed” for Vercel project `nextjs-webxr-3g6a`, with this [deployment](https://vercel.com/xr-project/nextjs-webxr-3g6a/GG77guLhUxs19Fg8x77fcoqdXePw). This confirms that deployed commit's status, not private build logs or publication of subsequent local edits. No deployment or push was performed by the audit. Quest immersive production entry/exit and model loading on the headset: **NOT VERIFIED**.

Controller/hand profiles and models continue to load from the XR package's existing jsDelivr asset endpoint. They loaded during desktop emulation. Restricted-network/offline loading and production headset delivery: **NOT VERIFIED**.

## Development diagnostics

Run `npm run dev`; use `?xrDebug=1` for session, body/controller/hand tracking, locomotion, anchor, active source count, mean/p95 timing, reported refresh target, quality, draw count, geometry/texture counts and captured shader errors. Resolved controller profiles, axis/button indices and live named values support physical mapping checks. Display updates are throttled and remain development-only.

Add `xrEmulate=1` on localhost for opt-in IWER Meta Quest 3 emulation, not Quest 3S certification. Its extra development buttons hide/reopen help and end the emulated session through the real experience context. They are omitted in production and are not the immersive headset UI. `performance=1` exposes the desktop timing line only in development. Production excludes all diagnostic displays.

## Known limits and NOT VERIFIED items

- **NOT VERIFIED:** physical Quest 3S OS/Browser support, Touch Plus profile delivery/mapping, controller/hand alignment, natural tracking loss, hand/controller switching on hardware, native session features, stereo shaders, audio routing, long-session memory and sustained native-rate rendering.
- **NOT VERIFIED:** controller-ray/hand-pinch activation of every VR button, Quest text readability, actual joystick walking/snap turn/launch/ascent/descent/capture/surface walk/detach, and native browser/system-menu session recovery.
- The XR origin now follows planetary local UP during capture and surface walking, including sides and underside. Headset tracking remains local to that frame. Capture/release rotation is eased; artificial rotation comfort is **NOT VERIFIED**. Exit VR remains accessible beside the upper-right instruction access.
- The anchored world-space menu can be left behind when traveling far away. Reopening it currently requires reaching its existing controls; the headset system menu remains an exit path. A reachable controller-bound help action is a follow-up if hardware testing confirms this is disruptive.
- Low reduces trails/halos, not particle density. If the headset remains over budget there, measure fill-rate, body-material draws, resolution and source-history cost on-device before making further composition changes. Native refresh reporting may be unavailable; the governor then retains its conservative profile rather than inventing a target.
- Newer local diagnostic/timing-reset changes require their normal deployment path before acceptance testing of that exact revision. Private Vercel settings/logs and a hardware acceptance run are **NOT VERIFIED**.

## Physical Quest 3S acceptance procedure

Every item below is **NOT VERIFIED** until a tester records it on the deployed HTTPS revision. Record commit/deployment, Quest OS, Quest Browser version, active refresh rate, available controllers/hands, lighting, selected quality and test duration. Use a separate development test build for diagnostics; leave them disabled in the visitor-facing production build.

1. Open the HTTPS URL in Meta Quest Browser's 2D page. Confirm the landing scene, readable responsive UI, and Start Experience. Check Overview drag/zoom/repulsion, First Person and help. Confirm optional audio starts only after interaction and mute works.
2. Confirm immersive support at runtime; Enter VR should appear only when supported. Press it directly. Accept the ordinary browser prompt. Verify one immersive session, correct natural height, no duplicated scene/input models, and world-space instructions at a comfortable distance. If entry fails, verify desktop is still usable and retry is possible.
3. With controllers, compare visible grips to both real Touch Plus devices. Move each independently and together through a dense stream. Confirm body plus left/right effects, displacement/glow/trail recovery, no view-wide flashes, and no launch caused solely by a controller reaching a field.
4. Hide/occlude or disconnect one input. Verify its source deactivates while the other remains. Reconnect with stick/button held; movement should wait for neutral/release. Check for stale forces after repeated losses.
5. Switch to hands when the browser offers hand tracking. Check both palms without pinching for proximity effects, then pinch rays to select UI. Occlude one hand; verify only that force disappears. Switch hands/controllers repeatedly and check at most one influence per physical side.
6. Inspect the loaded profile and actual live named components: left stick, right stick, A and B. Confirm physical directions/button labels against the monitor; never accept generic array indices as proof. Center sticks/release buttons after entry/reconnection.
7. Dismiss help with a controller ray, reopen it, mute/unmute and select Exit VR. Repeat selection with hand rays/pinch. Check text readability and that the panel stays anchored rather than locked to the face. Assess reaching instructions again after traveling away.
8. Walk with the left stick relative to head direction; strafe and change direction. Physically lean/walk within the tracked space. Confirm natural eye height, no bob, bounded acceleration, collision near bodies, and no double application of room-scale plus joystick movement.
9. Snap left/right with the right stick. Verify 30-degree eye-pivot turns, cooldown, centering before repeating, and no automatic turn while holding the stick or opening help.
10. Enter an active field with the body. Observe one launch and transition to floating. Steer, stop, reverse, hold A to ascend and B to descend. Check bounded velocity and smooth damping. A on initial ground should not invent a jump.
11. Approach an eligible moving planet. Verify capture toward its current center, no clipping, surface contact, stable local UP and attachment as the planet moves. Walk tangent paths, sides and underside; verify the actual headset viewpoint follows planetary UP throughout capture, sides and underside. Do not treat simulation correctness as proof of comfort.
12. Press A on the surface. Verify one outward detach with tangent/planet motion retained, held A does not also ascend until released, and the same planet cannot immediately recapture. Land on another body and repeat.
13. Open/close the headset system menu, remove/resume the headset as appropriate, recenter, disconnect inputs, exit and re-enter repeatedly. Confirm tracking resynchronization, no velocity spike, no ghost sources/listeners, preserved player state and usable desktop controls on exit.
14. Measure idle, both-controller interaction, both-hand interaction and recovery in the same scene for at least several minutes, including a longer thermal run. Compare mean/p95 intervals and dropped frames to the **reported active** refresh deadline (for example, 90 Hz means 11.11 ms; use the actual rate). Verify Quest-to-Low downgrade/recovery under sustained pressure, stable geometry/texture counts after model warmup, and no growing afterimages. Use on-device/browser profiling to distinguish GPU fill-rate from CPU work before further density changes.

## Files changed for this audit

- Session/renderer and compatibility: `app/page.tsx`, `app/data/xrSession.ts`, `app/components/experience/ExperienceProvider.tsx`, `app/components/experience/EmulatorSessionTools.tsx`, `package.json`, `package-lock.json`.
- Quality and deadlines: `app/data/fieldQuality.ts`, `app/data/particleTrails.ts`, `app/data/bioluminescence.ts`, `app/simulation/qualityGovernor.ts`, `app/simulation/xr/frameBudget.ts`, all three `app/components/field/quality/FieldQuality*.tsx` files.
- Particle/shader integration: `app/components/field/particles/useFieldParticleUniforms.ts`, `FieldStream.tsx`, `AmbientDust.tsx`, `ParticleTrails.tsx`, `trailShaders.ts`.
- Diagnostics/emulation guards: `app/simulation/renderDiagnostics.ts`, `app/simulation/xr/xrInteractions.ts`, `xrLocomotion.ts`, `app/components/xr/XRInteractionRuntime.tsx`, `XRLocomotionControls.tsx`, `XRInputMonitor.tsx`.
- Reproducible checks/report: `scripts/run-checks.mjs`, `scripts/particle-budgets.ts`, `scripts/check-deployment.mjs`, `tests/xrAudit.test.ts`, this report, the two JSON evidence files, and README's audit instructions.

References: [XR store options](https://pmndrs.github.io/xr/docs/tutorials/store), [named controller components](https://pmndrs.github.io/xr/docs/tutorials/gamepad), [XR origin](https://pmndrs.github.io/xr/docs/tutorials/origin), and the installed package declarations/source. Browser feature detection and physical acceptance remain authoritative for the target device.

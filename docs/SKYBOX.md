# Dark purple background

The supplied reference's dark field is predominantly muted plum and indigo. Sampling its
central field while excluding bright particles/UI found a common background around RGB
14/10/18 and dark-pixel average around 17/13/22. The implementation uses that range as art
direction without copying the reference's stars, UI or visible texture patterns.

`app/data/skybox.ts` centralizes the near-black base, deep purple, indigo and plum colors,
gradient intensity (0.24), coverage (0.25), spatial variation (0.15), optional dither
(0.75/255), and fog tint. The near-black base and muted gradient colors were darkened further
after review; coverage narrows the colored regions independently of their brightness.
Broad overlapping directional gradients use the normalized world direction, with a low-order
spatial variation. No UV coordinates, time animation or camera-centered radial glow is used.
The revised CPU palette preview averages approximately RGB 3/3/5, with peak channels of
6/5/10. About 72% of sampled directions stay at RGB 5 or below before dithering.
These values describe the gradient only, not rendered particle/compositor output.

`SpaceBackground` draws one inward-facing 16×8 sphere (224 triangles) before the scene,
without depth writes/tests, blending, lighting, tone mapping or raycasting. Its vertex shader
ignores camera translation and projects at the far depth. Each eye uses its actual view
rotation and projection, so the field stays world-oriented and infinitely distant with no
IPD parallax. There is no sphere boundary to reach while floating. Normalized direction also
avoids longitude seams, pole UV stretching and a visible horizon. Very faint, static direction-
based dither reduces quantized dark bands; set `noiseStrength` to zero to disable it.

The scene's fallback clear color matches the base. Fog now uses a muted average plum tint;
its 12–45 m range is retained. Uniform fog cannot exactly match every direction of a varying
background, so its tint stays within the subdued palette. Existing particle shaders retain
their separate alpha distance fade. Particle colors, shader behavior, body geometry, lights,
renderer configuration, movement and gravitational interaction remain unchanged by this update.

Cost is one additional draw per eye and a small static geometry/uniform allocation, with no
texture downloads, CPU work per frame, simulation coupling or postprocessing render target.
Native Quest frame time still requires physical measurement.

TypeScript, lint, all 127 existing tests and the production build pass. The CPU panorama
preview was visually inspected against the reference's dark palette. Live WebGL compilation,
Overview/First Person rotation, particle contrast and physical Quest 3S stereo appearance
are **NOT VERIFIED** here; a successful production build does not establish those results.

Manual checks: inspect Overview, enter First Person and float away from the origin; turn
through 360°, look above/below and walk around a planetary underside. Check for poles/seams,
visible bands, noise shimmer, fog silhouettes and lost rainbow/trail contrast. Repeat in both
eyes on Quest, including room-scale translation and snap turns. Verify the background remains
dark, stationary in the world and comfortable, with acceptable frame timing under interaction.

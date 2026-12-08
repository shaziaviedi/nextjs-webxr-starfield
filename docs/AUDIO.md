# Ambient soundtrack

The user-supplied `space-music.mp3` is stored unchanged at `public/audio/space-music.mp3`.
SHA-256: `8284fa5995031ffa1f0b11a739bf137ff200084bc7e5ebf596b99a5fec8781c0`.
The byte-identity regression protects the original asset; no replacement music or re-encoding
is used. A temporary decoded copy was used only for inspection.

Inspection found stereo MPEG Layer III, 44.1 kHz, 128 kbps, approximately 61 seconds
(60.97 s metadata estimate, 60.93 s native decoded PCM). Measured peak is about -7.1 dBFS
and whole-track RMS about -23.8 dBFS. Both ends fade toward silence. This gives useful mix
headroom, but repeating the file verbatim would retain an audible dip between iterations.

## Playback

Start Experience or Enter VR resumes the existing AudioContext directly from the entry gesture.
The MP3 is fetched and decoded only after that unlock. A single looping AudioBufferSourceNode
plays through a gentle low-pass filter and gain node into the existing master output. It is
ordinary stereo ambience; no positional, HRTF or head-tracked audio source is introduced.

A 2.5-second equal-power crossfade overlaps the ending and introduction in a derived playback
buffer. The loop starts at the end of the intro region and blends that intro at the wrap; the
remaining samples retain their original values. The resulting loop is roughly 58.4 seconds.
Native buffer looping avoids JavaScript scheduling gaps and repeated decoder startup.
The stored MP3 retains its original quality. Crossfading cannot guarantee an artistically
seamless phrase transition: subjective musical continuity still needs listening verification.

One decoded stereo loop occupies roughly 20–23 MB depending on the AudioContext sample rate.
Preparation temporarily also holds the original decoded buffer; references to it are released
after preparation. No per-loop buffer creation, timers, new voices or repeated network fetches
are needed. Closing the experience aborts pending loading and stops/disconnects audio nodes.

Music continues across desktop modes, instructions, movement states and XR entry/exit. Hidden
pages fade the output; on return the existing source is reused. Mute also fades the shared
master without resetting the loop. Browser/OS suspension may pause the audio clock; the next
pointer/key/XR-select gesture retries resume. Loading/decoding failure is caught and leaves
procedural feedback available; a subsequent trusted interaction can retry loading.

`app/data/ambientAudio.ts` centralizes the asset URL, boundary crossfade, volume, filtering and
mix balance. Default music gain is 0.8 before the existing 0.35 master gain. Floating uses
0.68 and a 9 kHz cutoff instead of the 12 kHz baseline. Capture eases toward 0.86 using the
existing capture-proximity sample. Grounded walking restores baseline. Gain/filter changes
ease over time without changing playback rate or source position. The procedural ambient bed
is reduced to 25% of its previous level and discrete movement cues to 75%.

Desktop and world-space XR mute controls already share PlayerProvider's mute state. This
integration reuses them, the existing gesture listeners and the single audio context.

## Verification

Automated tests cover asset identity, stereo sample preservation and loop continuity,
once-only fetch/decode/source creation, state and visibility changes, shared mute, rejected
resume/retry, failed loading/retry, and disposal during a pending decode. Existing transition
cue and locomotion tests remain active. TypeScript, lint and production-build checks pass.

Live desktop playback, browser console/autoplay behavior, subjective loop quality, mute/menu
selection in VR and Meta Quest 3S loudness/comfort are **NOT VERIFIED on hardware** here.

On the deployed HTTPS experience:

1. Reload: expect silence and no MP3 request before entry. Start Experience: expect one load
   and a gentle fade-in, including in Overview.
2. Listen for several loops. Check the boundary for gaps, objectionable phrase changes or dips.
3. Enter First Person; walk, launch, float, capture, land and detach. Confirm music continues
   from its current position while cues remain restrained.
4. Mute/unmute repeatedly. Confirm smooth silence/recovery and no playback restart.
5. Enter VR from a user gesture, repeat the movement cycle and use the world-space mute button
   with controller rays and hand selection where available.
6. Exit XR and return to desktop. Hide/restore the tab and retry an interaction if the browser
   suspended audio. Confirm a single continuing source, no duplicated audio and no uncaught
   autoplay/network/decoder errors. Tune volume with real Quest speakers/headphones.

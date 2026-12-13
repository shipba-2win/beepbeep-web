# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js (App Router) with React and Tailwind, inherited from the existing `beepbeep/` app on `develop`. 3D scene via React Three Fiber, kept behind a replaceable component boundary so the renderer can change.

## Users

- **Host**: a person at a laptop who runs a ranging session and manages every device in it. Wants to see, at a glance, where every phone sits relative to the others and whether each one is healthy.
- **Peer**: a person holding a phone that has joined the session by code or link. Wants to know their own state (connecting, ready, reconnecting) and their distance to the others.
- Context is a live demo at a hackathon (Ship BA 2026): a room of people, phones laid on a table or held, judges watching a projected laptop screen.

## Product Purpose

BeepBeep Web is the interface for the BeepBeep SDK, which measures centimetre-level distances between browsers on phones and laptops using acoustic chirps. The UI turns pairwise distances and device rotation into a live, interactive map of the devices, so the physical arrangement of the room is visible on screen as it changes.

Success: a viewer who has never heard of acoustic ranging understands within seconds that the phones on the table are the phones on the screen, and watches them move together.

## Positioning

The map is drawn from measured sound, not GPS, Bluetooth or a camera. Each device appears at true physical size, tilts with its real accelerometer, and is placed by triangulating pairwise distances. Missing measurements are shown honestly rather than guessed.

## Operating Context

- The SDK is not built yet. The UI consumes a `RangingSource` interface and ships with a simulator that emits the shape of data the SDK will emit: per-device id, state, dimensions in mm, orientation quaternion, and distances to every other device (or `null` when a device is not found).
- Device states stream continuously: connecting, ready, reconnecting, lost.
- The laptop host shows the full scene. Phones show a reduced view of their own state, their own tilt, and their distances to the others.
- Distances are centimetres. Browser cannot report physical screen size, so device dimensions come from a small model table, manual entry at join, or a default of 147 x 71 mm.
- Session entry is by short code or link to a group.
- Team split: Berni and Bauti own the UI (Bauti on rotation and accelerometer processing); Tomi and Uri own the SDK. Terms follow the SDK glossary: Session, Peer, Observer, Ready Peer, Round, Chirp, Distance Matrix, Pair Distance, Confidence.

## Capabilities and Constraints

- Pan, zoom and click-to-select on the scene. No dragging of devices; positions come from the solver.
- Triangulation is in scope for the first build: classical MDS plus stress refinement tolerant of missing distances; device 1 fixed at the origin, device 2 on the X axis to remove rotation and mirror freedom. Fallback: a horizontal row when data is insufficient (2 devices or fewer usable pairs).
- A device with too few measurements is shown unplaced with the distances it does have.
- Microphone and orientation permissions require HTTPS; iOS requires an explicit permission tap for orientation.
- Undecided: final protocol message shapes (owned by `packages/protocol` in the SDK repo), exact device-model table contents.

## Brand Commitments

- Name: BeepBeep.
- The design standard lives in `DESIGN.md` and applies to the whole product.
- No AI attribution anywhere: no generated-by marks, no co-author trailers, no AI mentions in code, copy, commits or docs.

## Evidence on Hand

- SDK glossary and ADRs in the `beepbeep-sdk` repo.
- No real measurement data yet. Do not fabricate customers, benchmarks or accuracy claims; the simulator is labelled as a simulator in the developer panel only.

## Product Principles

1. The physical room is the interface: what is on the table is what is on the screen.
2. Show uncertainty honestly: missing or low-confidence data is visible, never smoothed over.
3. Live state always visible: every device's connection state is readable without interaction.
4. Modular rendering: the scene is replaceable without touching the data or solver.
5. Spectacle serves legibility: motion and glow exist to make change readable.

## Accessibility & Inclusion

- Text contrast AA on dark ground; state is never colour-only (label or icon too).
- Respect reduced motion: scene springs and glow pulses settle.
- Keyboard focus visible; selecting a device is possible without a pointer.

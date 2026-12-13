# BeepBeep Web: design standard

This file is the standard for every screen. Tokens live in `beepbeep/app/globals.css`; if this file and the CSS disagree, fix the one that is wrong in the same change. Product facts live in `PRODUCT.md`.

## Intent

A black, instrument-like interface in the family of agent consoles and radar displays. The room is the content: phones appear as small lit objects on a dark measured floor, joined by hairline distance rulers. Interface chrome recedes; the scene and the numbers carry the screen.

Mode: Operate (the host runs a live session) with one Experience surface, the map.

## Colour

Strategy: Restrained. Near-black ground tinted cool, white-ish text, one accent that means "live / selected". State colours are semantic and used for state only.

| Token | Value | Use |
|---|---|---|
| `--ink-0` | `#080a0d` | page and scene ground |
| `--ink-1` | `#0d1015` | panels |
| `--ink-2` | `#141921` | raised rows, inputs |
| `--line` | `#1f2631` | borders, hairlines |
| `--line-strong` | `#2c3544` | hover borders |
| `--text` | `#e8edf3` | primary text |
| `--text-dim` | `#97a3b3` | secondary text, labels (4.5:1 on `--ink-1`) |
| `--text-faint` | `#677386` | disabled, grid captions |
| `--signal` | `#c6f135` | accent: selected, live, primary action |
| `--ready` | `#c6f135` | device state: ready (same hue as accent, with a filled dot) |
| `--connecting` | `#f2b84b` | device state: connecting |
| `--reconnecting` | `#f2b84b` | device state: reconnecting (pulsing ring) |
| `--lost` | `#ff6b5e` | device state: lost, missing distance |

Rules:
- No violet or lavender anywhere.
- State is never colour alone: every state has a label and a dot shape (filled, hollow, ringed, crossed).
- No gradient text. No decorative glass or blur. Panels are solid with a 1px border.
- Glow is allowed only on the scene: the selected device edge and the chirp ring, with a real offset or falloff, never a flat halo on UI chrome.

## Type

- UI: Geist Sans. Measurements and ids: Geist Mono with `font-variant-numeric: tabular-nums`. Mono is for data only, never for headings or buttons.
- Fixed rem scale, ratio about 1.2: 11, 12, 13, 14, 16, 20, 28 px. No fluid type.
- Labels are sentence case, 12px, `--text-dim`. No eyebrows or kickers above headings. No uppercase tracking.
- Numbers always carry their unit: `42.3 cm`, `147 × 71 mm`, `12°`.

## Space and shape

- 4px base. Panel padding 16. Row height 40. Gaps 8 / 12 / 16 / 24.
- Radius 6 on controls, 10 on panels. One border width: 1px.
- No nested cards. Lists are rows with dividers, not boxes in boxes.
- The scene fills the viewport. Panels float over it with 16px margins and never cover the centre.

## The scene

- Floor: dark plane with a measured grid. Minor lines every 10 cm at 8% white, major every 50 cm at 16%, fading to nothing at the horizon. A scale bar is always visible.
- Devices are drawn at true size from their millimetre dimensions. Body in `--ink-2` with a 1px lit edge; screen face a slightly lighter plane. The selected device edge uses `--signal`.
- Orientation is the device's real quaternion, damped (spring, about 200 ms) so jitter reads as motion, not noise.
- Distance rulers: 1px lines between placed devices, `--text-faint` by default, `--signal` when either end is selected. Label at the midpoint in mono, billboarded, with a `--ink-0` backing so it reads over the grid.
- Missing distances: dashed `--lost` line at 40% opacity with the label `sin señal`. Never interpolate or guess.
- A device with too little data to be placed is parked at the scene edge with a hollow marker and its known distances listed in the panel.
- Camera: perspective, pan and zoom, orbit locked to a limited polar angle; a top-down preset on one key (`T`). No dragging of devices.
- One authored moment: the chirp ring. When a device emits, a thin ring expands on the floor from that device and fades by 1.5 m. Nothing else decorates the scene.

## Components

- Buttons: one shape (radius 6, height 32/36). Primary is `--signal` on `--ink-0` text; secondary is `--ink-2` with a `--line` border; ghost is text only. All have hover, focus (2px `--signal` ring, 2px offset), active, disabled.
- State badge: dot + label, 12px. Connecting = hollow dot, reconnecting = dot with pulsing ring, ready = filled, lost = crossed.
- Device row: id, name, state badge, battery-free. Selected row has a `--ink-2` fill and a full 1px `--signal` border. No side stripes.
- Inputs: height 36, `--ink-2`, 1px `--line`, focus ring as buttons. Session code input is mono, 6 characters.
- Empty states say what to do: "Nadie se unió todavía. Compartí el código para empezar."

## Motion

- UI transitions 150 to 250 ms, ease-out exponential. Motion conveys state change only.
- Scene positions and rotations spring. Reconnecting pulses at 1.2 s. The chirp ring is the single decorative motion.
- `prefers-reduced-motion`: no pulses, no chirp ring; springs become near-instant.

## Copy

- Spanish, short, direct. Controls name their action ("Unirse a la sesión", "Copiar link"). Errors name the problem and the way out.
- Strings live in `beepbeep/lib/copy.ts` so a language switch is one file.
- Never mention how the code was produced. No generated-by marks or tool attributions in UI, code, comments, docs or commits.

## Accessibility

- Text 4.5:1 minimum, large text 3:1. Visible focus on every control. Selecting a device works from the keyboard (arrow keys in the device list; Enter selects).
- The scene is supplemented by the device list, which carries the same information as text.
- Touch targets 44px on phone layouts.

## Do not

- Violet, gradient text, glass panels, side-stripe borders, hard offset shadows, emoji or unicode as icons, nested cards, kicker labels, section numbers, decorative sparklines, mono as a costume.
- Invented data in the product UI. Simulator output is labelled only in the developer panel.

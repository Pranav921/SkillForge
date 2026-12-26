# Forge: the SkillForge design system

**Status:** adopted 2026-12-19 (ADR [0008](adr/0008-forge-design-system.md)). It replaces the Arcane Constellation theme. This document is the source of truth for tokens, components and interaction rules; `src/app/globals.css` implements it.

## Principles

1. **One accent, one meaning.** Ember marks the thing to do next: the Recommended next Skill, an Available Skill and the one primary button on a view. Nothing else uses it.
2. **Finished work recedes.** Completed Skills are quiet: a green check and muted text. Progress shows in counts and meters, not in bright nodes.
3. **State is shape, icon and words.** Every Skill state has a border style, an icon and a text label, so colour is never the only signal.
4. **Flat by default.** Surfaces in the page flow have no shadow. Only things that float (canvas controls, menus, the phone sheet, dialogs) get elevation. Nothing glows. No gradients, no nested cards, no decorative badges.
5. **Explain once.** A term is explained where it first matters (the inspector, a first-visit empty state), not with a "?" beside every use.
6. **Celebrate the moments that matter.** The game feel lives in Completion, Level up, the Boss Quest and Conquered, not in ambient decoration.

## Themes

- Two themes, light and dark. By default the app follows the operating system (`prefers-color-scheme`).
- A **System / Light / Dark** switch overrides it. The choice is kept in `localStorage` under `skillforge-theme` (`"light"` or `"dark"`; absent means System) and applied as `data-theme` on `<html>`.
- A small inline script in `<head>` applies the stored choice before the first paint, so the page never flashes the wrong theme. `<html>` carries `suppressHydrationWarning` for that attribute only. Without JavaScript the system theme applies.
- Tokens use CSS `light-dark()`. `:root` sets `color-scheme: light dark`; `[data-theme="light"]` and `[data-theme="dark"]` pin it.

## Colour tokens

| Token | Dark | Light | Use |
|---|---|---|---|
| `--canvas` | `#0E0F12` | `#F7F7F5` | Page and map background |
| `--surface` | `#15171B` | `#FFFFFF` | Sidebar, inspector, nodes, panels |
| `--raised` | `#1C1F25` | `#EFEFEC` | Hover, selected row, pressed segment |
| `--line` | `#2A2E36` | `#E4E4E0` | Dividers and canvas dots (decorative only) |
| `--line-strong` | `#626874` | `#8A8F98` | Locked node border, lines, control borders, field borders |
| `--text` | `#ECEDEF` | `#17181B` | Primary text |
| `--muted` | `#9BA1AC` | `#5D626B` | Secondary text, labels |
| `--faint` | `#858B94` | `#666B74` | Metadata, Locked text, dimmed nodes |
| `--accent` (ember) | `#FF8A3D` | `#C2410C` | Available / Recommended next: border, icon, label |
| `--accent-fill` | `#FF8A3D` | `#C2410C` | Primary button background |
| `--accent-fill-hover` | `#FF9E5C` | `#A83A0B` | Primary button hover |
| `--on-accent` | `#1A0D04` | `#FFFFFF` | Text on the primary button |
| `--available-bg` | `#331F10` | `#FFF3EA` | Fill of the Recommended next node (dark: lightened in ticket 15 from `#1D1712`, which was 1.01:1 against `--surface`; now 1.15:1 against it and 1.23:1 against `--canvas`, with ember text at about 6.7:1) |
| `--done` | `#4CC38A` | `#17804F` | Completed check icon, Conquered |
| `--done-text` | `#C9CDD4` | `#3C4048` | Completed node title |
| `--edge-done` | `#3D7A5C` | `#3E8B65` | A line whose two ends are both Completed Skills; every other line is `--line-strong` |
| `--danger` | `#FF8F8F` | `#B42318` | Errors, destructive actions |
| `--focus` | `#7AA7FF` | `#2557D6` | Keyboard focus ring only |
| `--overlay` | `rgb(14 15 18 / .88)` | `rgb(255 255 255 / .92)` | Backdrop behind phone sheets and dialogs |

Required contrast (WCAG 2.2: 4.5:1 for text, 3:1 for UI and meaningful graphics), checked by a unit test that reads the token declarations from `globals.css`:

| Foreground | Backgrounds | Minimum | Dark (lowest) | Light (lowest) |
|---|---|---|---|---|
| `--text` | surface, canvas, raised | 4.5 | 14.09 | 15.41 |
| `--muted` | surface, canvas, raised | 4.5 | 6.36 | 5.32 |
| `--faint` | surface, canvas, raised | 4.5 | 4.81 | 4.65 |
| `--accent` | canvas, surface, available-bg | 4.5 | 6.66 (on `#331F10`) | 4.75 |
| `--on-accent` | accent-fill, accent-fill-hover | 4.5 | 8.12 | 5.18 |
| `--done` | surface, canvas | 3.0 | 8.10 | 4.62 |
| `--done-text` | surface | 4.5 | 11.25 | 10.40 |
| `--danger` | surface, canvas | 4.5 | 8.18 | 6.13 |
| `--line-strong` | canvas, surface | 3.0 | 3.21 | 3.03 |
| `--edge-done` | canvas, surface | 3.0 | 3.53 | 3.85 |
| `--focus` | canvas, surface | 3.0 | 7.52 | 5.74 |

`--line` is below 3:1 on purpose: it is decoration only and never carries meaning.

## Typography

- **Interface:** IBM Plex Sans, variable (400, 500, 600 used).
- **Numbers and metadata:** IBM Plex Mono 400/500, for Tier, XP, counts, percentages and keyboard hints.
- Self-hosted from `src/app/fonts/` with `next/font/local` (Latin subset, `display: swap`). Never `next/font/google`: it fetches at build time, which breaks the no-network rule.

| Role | Size / line height | Weight |
|---|---|---|
| Metadata (mono) | 12 / 16 | 400 |
| Label, caption | 13 / 18 | 500 |
| Body (interface) | 14 / 20 | 400 |
| Body (Lesson) | 17 / 28, max 68ch | 400 |
| Node title | 14 / 16, 2-line clamp | 600 |
| Section heading | 16 / 22 | 600 |
| Page title | 20 / 28 | 600 |
| Lesson title | 28 / 34 | 600 |
| Moment headline (Level up, Conquered) | 32 / 38 | 600 |
| Landing headline | 40 / 46 desktop, 30 / 36 phone | 600 |

Sentence case everywhere. Glossary terms keep their capitals (Skill, Quest, Boss Quest, Adventure, Completion).

## Space, radius, elevation

- **Spacing:** 4 px base: 4, 8, 12, 16, 24, 32, 48, 64.
- **Radius:** 6 px for controls and nodes; 10 px for panels, sheets and dialogs; full rounding only for progress meters and the Level ring.
- **Elevation:** none in the page flow. Floating elements use `0 1px 2px rgb(0 0 0 / .20), 0 8px 24px rgb(0 0 0 / .24)` in dark and half that opacity in light. No coloured shadows.

## Layout

| Region | Size |
|---|---|
| Sidebar (signed in) | 232 px open, 52 px rail |
| Top bar | 52 px |
| Inspector | 360 px |
| Canvas controls | 32 px targets, bottom-left of the canvas |
| Reading column (Lesson, Quest, legal pages) | 68ch, centred in the content area |

| Width | Behaviour |
|---|---|
| Phone, ≤ 760 px | The sidebar becomes a full-height drawer (at most 18 rem wide, over a backdrop) opened from the top bar, which is the page's `<header>` banner landmark. The Skill Tree opens on the List (ordered, next Skill first) with Map one tap away. The inspector is a bottom sheet over a backdrop; tapping the backdrop closes it |
| Compact, 761–1100 px | The sidebar starts as a rail. The inspector overlays the canvas edge |
| Wide, > 1100 px | The sidebar is open; the inspector sits beside the canvas |

- **Signed in:** a sidebar with the SkillForge mark, Home, the Learner's Adventures (name and done/total), New Adventure, the Level block (Level ring, XP to next Level), the theme switch and the account menu. `[` collapses it to a rail; the choice is remembered.
- **Signed out:** a slim public header (mark, Demo, Privacy, theme switch, Sign in) and a footer whose link starts at the header's brand edge. The link for the open page carries `aria-current="page"`, heavier text (600) and a 2 px `--accent` bar under it, so the current page does not rely on colour alone. Under 26 rem the header drops Privacy notice, which the footer still carries.
- **Workspace pages** (the Skill Tree) fill the viewport and never scroll the page; other pages scroll inside the content area.

## Skill states on the map and in the List

| State | Node border | Node fill | Icon | State line | Incoming lines |
|---|---|---|---|---|---|
| Locked | 1 px dashed `--line-strong` | `--surface` | lock | "Locked"; title in `--faint` | solid `--line-strong` |
| Available | 1 px solid `--accent` | `--surface` | play circle, `--accent` | "Available" in `--accent` | solid `--line-strong` |
| Recommended next | 2 px solid `--accent` | `--available-bg` | play circle, `--accent` | "Recommended next" in `--accent` | solid `--line-strong` |
| Completed (Verified) | 1 px solid `--line` | `--surface` | check circle, `--done` | "Completed"; title in `--done-text` | solid `--edge-done` to another Completed Skill, else solid `--line-strong` |
| Completed (Self-reported) | as Completed | as Completed | check circle, `--done` | "Completed · self-reported" | as Completed |
| Boss Quest, Locked | 1 px dashed `--line-strong`, 10 px radius | `--surface` | trophy outline | "Boss Quest · Locked" | solid `--line-strong` |
| Boss Quest, Available | 2 px solid `--accent` | `--available-bg` | trophy, `--accent` | "Boss Quest · Available" | solid `--line-strong` |
| Conquered | 2 px solid `--done` | `--surface` | trophy, `--done` | "Conquered" | solid `--line-strong` |

"Recommended next" is the Skill `nextStep` (in `src/domain/next-step.ts`) returns; it is UI copy, not a new Skill state.

## Skill node anatomy

- **Size:** 280 × 60 px (`LAYOUT_NODE_WIDTH` × `LAYOUT_NODE_HEIGHT` in `src/domain/graph-layout.ts`), fixed, so the layout runs once without measuring. Ticket 15 took 14 px from the old 74 px node: the content is packed and centred (title at 14/16, a fixed 6 px gap, the state line at 12/14), so a one-line title leaves no empty band inside, and a two-line title still fits. The 14 px went to the gap between levels (smallest gap 24 → 38 px), where lines turn; a level plus its gap is still 98 px.
- **Row 1:** state icon (16 px), then the title (2-line clamp; the full name is in the inspector and in the accessible name). The Boss Quest's title is its name alone; its state line says "Boss Quest · Locked".
- **Row 2:** the state line on the left; `T2 · 150 XP` in mono on the right. The Boss Quest node shows `+500 XP`.
- **No pills or chips** on a node.
- **Nodes are buttons that select;** they do not navigate. Their accessible name is their visible text (title, state line, Tier and XP), so the spoken name matches what is on screen. Extra context uses `aria-describedby`.

## Lines, selection and dimming

- Lines use the routed paths from `src/domain/graph-layout.ts`, drawn 2 px wide on the screen at any zoom (`vector-effect: non-scaling-stroke`), without arrowheads, so they keep 3:1 at the opening zoom. Tracks are 8 layout px apart (`LINE_TRACK_SPACING`).
- **The Boss Quest has no lines.** It needs every Skill Completed, so it sits centred one level below the deepest Skill as the tree's end, and its inspector and List entry say what it needs. No Skill draws a line to it, so no line runs around the tree's outside.
- **Selecting** a node (click, Enter or Space):
  - opens its details in the inspector;
  - gives it a 2 px `--text` outline with a 2 px offset, distinct from the accent (next step) and the focus ring;
  - keeps its whole Prerequisite chain and what it unlocks at full strength;
  - moves the camera only as far as needed to keep the node and its chain in view.
- **Dimming:** other nodes switch their borders and lines to `--line` and their text to `--faint`. Never use opacity on text: dimmed nodes stay clickable, so their text keeps 4.5:1.
- **Hover and focus:** the node under the pointer or holding focus takes the emphasis: its border moves one step stronger and its lines turn to `--text`. Its Prerequisites and Unlocks keep their state borders (Locked and Completed ones may step up to `--muted`); an ember border is never replaced on a neighbour. No rings, no glow.
- **Chain nodes:** a node in the selected node's chain or unlocks (not dimmed, not selected) shows its name in `--text`, a `--line-strong` border (Locked stays dashed; accent borders stay) and its normal fill, Locked nodes included. A dimmed node keeps `--faint` text and a `--line` border, and its fill steps down to `--canvas`. A chain node and a dimmed node of the same state therefore differ in fill, border and text. No opacity on nodes or text.
- The selection lives in the URL as `?skill=<id>` (`history.replaceState`), so a reload or a shared link reopens it.

## Map controls and keyboard

- **The map's frame**, top to bottom: the 52 px top bar, the canvas, and the 44 px toolbar (`--surface`, 1 px `--line` border on top, no shadow; 45 px on phones, where its buttons are 44 px tall). The canvas ends at the toolbar's top edge, so nothing floats over it and no node is ever under a control. The workspace takes the height its frame leaves (the window less the public header signed out, or the whole window beside the sidebar), through a height-bounded shell column, so `/adventures/[id]` and `/demo` never scroll the page; a footer follows below the fold.
- **Toolbar, left** (32 px targets; 44 px on phones, where Fit and Next keep their text labels and the zoom % hides at 420 px and below): the "Map controls" group: zoom out, zoom % (resets to 100%), zoom in, Fit (the whole tree), Next (the Recommended next Skill) and `?`. **Toolbar, right:** the key (Available, Locked, Completed), which collapses behind a "Key" button where it does not fit. The `?` shortcuts list and the open key are the only things that rise over the canvas, and they open upward (`?` closes with Esc, the key with its button). There is no full-screen mode: the map already is the page.
- **Full width (04f):** the 72 rem page cap stays for reading pages; the map workspace (`main.tree-page`) opts out and spans from the sidebar's right edge (the window's left edge on `/demo`) to the window's right edge. The List is one divided column of at most 46 rem (ticket 16), left-aligned at the top bar's padding.
- **Ticket 15 (fit):** the node is 280 × 60 with a 38 px smallest gap (the same 98 px per level), tracks are back to 8 layout px, and the Boss Quest has no lines, so the gaps the Skill-to-Boss lines used to fill hold fewer tracks. A fitted zoom of 0.95 or more snaps to 1 when the tree still fits with its margins.
- **Fit levers (04f, before ticket 15):** node size (280 × 74), the 52 px bar and the 44 px toolbar were unchanged. The 15-Skill tree (938 px tall) did not fit at the 12/14 floor in a 804 px canvas. Lever used: tracks 6 layout px apart (`LINE_TRACK_SPACING`, was 8), which takes 12 px from each of the three gaps where 7 lines turn (about 902 px tall). The whole-tree margin stays 18 px. Straight courses through levels for long lines were not changed.
- **Clamp rule (04b):** a view that shows only part of the tree (the next step, or after panning) is clamped to the tree, so the canvas never shows an empty band wider than 48 px beyond the tree's edges (`clampToTree`).
- **Fit** frames the whole tree inside the space left by the sidebar, top bar and inspector, never under them (WCAG 2.4.11).
- **Opening an Adventure** fits the whole tree when it fits at a readable zoom (node title ≥ 12 px on screen); otherwise it frames the Recommended next Skill with its Prerequisites.
- **Shortcuts:** `f` fit, `n` next, `[` sidebar, `Esc` closes the inspector or sheet, `?` lists the shortcuts. They never fire while typing in a field.
- **Tab order:** the nodes follow Prerequisite order; arrow keys are optional.
- Pan and zoom work with mouse, trackpad and touch; scrolling the page never moves the map unintentionally.

## The List

- The Skill Tree in Prerequisite order, grouped by Skill state: **Up next** (the Recommended next Skill first, then other Available Skills), **Locked**, **Completed**, then the Boss Quest.
- One divided column, at most 46 rem wide, with no boxes around rows or groups.
- Each row: state icon, title, state line and `T2 · 150 XP`. Selecting a row opens the same inspector (a bottom sheet on phones).
- The Recommended next row is set apart: a 3 px `--accent` bar on its left edge, the `--available-bg` fill and a bold title. Other Available rows have neither.
- It is the default view on phones and fully keyboard-operable.

## The inspector (Skill details)

Contents, in order: title; state line and `Tier · XP`; the Skill's description; the primary action (one): "Start Lesson" when Available and not yet opened, "Continue Lesson and Quest" when opened, "Review Lesson and Quest" when Completed, none when Locked; **Needs** (the Prerequisites, each with its state, each selectable); **Unlocks** (Skills that list it as a Prerequisite); for a Completed Skill, Verified or Self-reported. The Boss Quest inspector shows its two parts and "+500 XP". Esc or the close button closes it and returns focus to the node.

## Components

| Component | Notes |
|---|---|
| `Button` | primary (accent fill, at most one per view), secondary (surface + `--line-strong` border), ghost (text only), danger (secondary style in `--danger`) |
| `Field` | label above, 1 px `--line-strong` border, 6 px radius, help text in `--muted`, error text in `--danger` with an icon |
| `SegmentedControl` | Map / List; System / Light / Dark |
| `ProgressBar` | flat 4 px track in `--line-strong` (visible in both themes), fill in `--text` (or `--done` when full); value in mono beside it |
| `LevelRing` | a ring meter for XP into the current Level, with the Level number inside |
| `SkillStateLine` | icon + text, from the state table |
| `Meta` | mono Tier · XP, counts |
| `Panel` | a bordered region for grouped content (10 px radius). Never a panel inside a panel |
| `Sheet` | phone bottom sheet with a grab handle, 10 px top radius, elevation |
| `Dialog` | native `<dialog>`, 10 px radius, elevation, focus returned on close |
| `EmptyState` | one sentence of explanation and one action |

## Motion

| What | Duration | Easing | Reduced motion |
|---|---|---|---|
| Hover and press | 120 ms | ease-out | Same (colour only) |
| Inspector and sidebar open/close | 180 ms | ease-out | Instant |
| Camera (fit, reveal, next) | 320 ms | ease-in-out | Instant |
| Moments (XP counter, Level ring fill, newly Available highlight) | 600 ms, once | ease-out | Final state shown, no animation |

No looping animation anywhere.

## Copy

- Use glossary terms as written in `GLOSSARY.md`. "Recommended next" and "Up next" are UI copy.
- Buttons name the action and the object: "Start Lesson", "Review Lesson and Quest", "Play the Boss Quest", "Continue: Lists and Tuples".
- Numbers in mono, with units: "4/10 Skills", "150 XP", "T2".
- Headings state facts, not slogans. No marketing superlatives, no invented numbers, users, testimonials or capabilities.
- Exclamation marks only for Level up and Conquered.
- The Boss Quest's two parts are the **Knowledge part** and the **Practical part** everywhere in the UI (code and database keep `capstone`).
- Moment headlines ("Level 2!", "Conquered!") use `.moment-headline`: 2 rem, weight 600, the same size wherever they appear, including inside a Quest section (07a).

## Stable layout on Home (08a)

- Text that renders twice (on the server, then on the client), such as `LocalTime`, must not change its line count: put it on a line of its own with `white-space: nowrap`, so nothing moves at hydration and a tap is never lost.
- The Home miniature appears only wider than 640 px (the map's `PHONE_WIDTH`) and only for trees of up to 40 Skills.

## Accessibility

- WCAG 2.2 AA: contrast as above; focus visible and never obscured (2.4.7, 2.4.11); targets at least 24 × 24 px (2.5.8), 32 px for map controls.
- `outline: 2px solid var(--focus); outline-offset: 2px` on every interactive element. Focus is the only use of `--focus`.
- Reflow at 320 CSS px and 400% zoom without two-way scrolling, except inside the map canvas.
- Every action works from the keyboard; `prefers-reduced-motion` is handled as in the motion table.
- A result heading focused from script (`tabindex="-1"`) shows no focus ring: it is not keyboard-focusable, and a ring would read as a stray selection box. Focus still moves there; interactive elements keep their rings.
- axe-core reports 0 violations on every captured state in both themes.

## Top bar: Adventure and Skill (06a)

The Adventure's bar (`.tree-bar`) and the Skill page's bar (`.skill-bar`) are one top-bar style: 52 px high, `--surface`, a 1 px `--line` bottom border and 1 rem inline padding. Both run the full width of the content area beside the sidebar (under the public header on `/demo`); on a Skill page the bar is page chrome, and only the content below it sits in the 68ch reading column. On a phone (≤ 760 px) the Skill bar stays one line: the back arrow, the breadcrumb (the Adventure name truncates first, then the Skill name) and the state word with its icon (for example "Available"). `T{n} · {xp} XP` is dropped there because the facts line below the title already says it. The title block ends with one row holding "Go to the Quest" and "Edit Skill", left-aligned, each at least 44 px tall on phones.

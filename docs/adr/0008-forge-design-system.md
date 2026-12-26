# The Forge design system replaces Arcane Constellation

SkillForge's interface is rebuilt on one documented design system, Forge ([docs/design-system.md](../design-system.md)). It replaces the dark-only Arcane Constellation theme: the starfield, glowing nodes, gold accents, pill badges, cards around most content and the "?" term buttons.

**Why.** Feedback said the app "looks vibe-coded". An audit traced that to causes, not to a missing coat of paint:

- several accent colours with overlapping meanings (gold meant Completed, Level and focus);
- glows and gradients on many elements;
- a card or a pill around almost everything;
- six border radii on one page;
- a Skill Tree squeezed into a page section, with a separate full-screen mode to make it usable.

Three directions were prototyped against the same realistic data: Workbench, Atlas and Path. Workbench (a full-viewport map with a collapsible sidebar and a contextual inspector), combined with Path's list-first phone layout, read best at every size and kept React Flow and the existing layout code.

## Decisions

- **One accent with one meaning.** Ember marks the next thing to do.
  - Finished work recedes.
  - State is shown by border, icon and words, never by colour alone.
  - Flat surfaces; elevation only for floating elements.
- **Light and dark themes,** following the operating system by default, with a System / Light / Dark override.
  - The choice is kept in `localStorage` and applied by an inline pre-paint script. A cookie would add a request-time read to every page, which `cacheComponents` would then have to suspend.
  - The current content security policy has no `script-src`, so the inline script needs no nonce.
- **IBM Plex Sans and Plex Mono,** self-hosted with `next/font/local` (about 75 KB, OFL).
  - Plex has the technical, legible character of the tools the product is compared with, and its mono gives numbers (XP, Tier, counts) a distinct voice.
  - `next/font/google` is excluded because it fetches at build time.
- **The Skill Tree is the page.**
  - A full-viewport map with canvas controls, `?skill=` selection and an inspector.
  - Full screen is removed, along with its focus trap and scroll restoration.
  - The views are named Map and List. On phones the List opens first.
- **No new dependencies.** Tailwind 4, React Flow 13 and lucide-react stay. The tokens are CSS custom properties using `light-dark()`.
- **The gamification stays and moves to where it matters.**
  - XP, Levels and the Boss Quest are kept.
  - The Level ring sits in the sidebar.
  - The game feel is concentrated in the XP counter, Level up and Conquered moments, not spread across ambient decoration.

## Consequences

- Every screen and many browser tests change. Tests that pinned the old look (class names, card layout, full screen) are rewritten to assert the same behaviour in the new interface. Behavioural assertions are not dropped.
- `docs/REQUIREMENTS.md` ("Visual direction") and the MVP spec stories about the constellation (16, 66) are superseded by this ADR.
- `light-dark()` needs a browser from 2024 or later (Chrome 123, Firefox 120, Safari 17.5). Older browsers are not supported.

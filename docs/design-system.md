# ALTIS shared visual system

`design-system.css` is the final visual authority for the nine active pages:
home, leadership, history, join, sponsors, avionics, motor, structure, and ejection.
`tech/program.html` redirects to avionics. `old.html` and `ex.html` are archived experiments.

Load order: page styles → `common-layout.css` → `mobile-overrides.css` → optional
page composition sheet → `design-system.css`. Keep the design system last.

- Canvas / surface / raised surface: `#0b0d0d` / `#131617` / `#1b1f1f`.
- Text / body / metadata: `#f0efea` / `#c1c3bd` / `#969b96`.
- Accent: muted launch-flame orange `#e98a63`, reserved for small labels and active states.
  Avionics diagrams retain colors that distinguish signal types.
- Sora + Noto Sans KR for headings and text; IBM Plex Mono for technical labels.
- Container: 1180px including 28px gutters; gutters become 20px at 900px and 16px at 560px.
- Display: 40–78px, line height 1.16. Section title: 29–42px, line height 1.3.
- Body: 14–16px, line height 1.75–1.85. Metadata: 11px, line height 1.6.
- Section padding: 64–88px. Heading/content separation: 48px desktop, 32px mobile.
- Content radius: 6px. Buttons: 3px. Main actions: at least 48px tall;
  navigation controls: at least 44px tall.
- Primary action: light fill / dark text. Secondary action: dark fill / light text.
- Shared navigation: 76px desktop / 68px mobile; mobile breakpoint 900px.
- Focus: visible orange outline. Reduced motion is respected at every viewport size.

Keep actual launch, workshop, and team photography prominent. Use the dark canvas
as a quiet frame; avoid large decorative gradients, glowing borders, and repeated
rounded cards. Use orange sparingly, and keep paragraph widths comfortable to read.

`common-layout.js` owns mobile menus, Escape/outside-click dismissal, and active
page indication. Do not add page-local menu listeners. Header markup must retain
the same links, controls and icons on each page; only relative paths and the
homepage's existing translation control differ.

Page styles own media, data visualizations and grid composition. Use the shared
`--ds-*` tokens for new visual choices instead of adding another palette or scale.
Keep archived pages and recruiting availability independent of visual changes.

## Tech landing pages

Avionics, Propulsion, Airframe, and Mission share the `.tech-hero` component in
`tech/tech-landing-overrides.css`, loaded before `design-system.css`. Use the
same markup and spacing for all four pages. Match the History page reference:
a full-width photograph, a darker left side for legibility, and vertically
centered copy aligned to the common 1180px container. Team names stay on one
line, with an understated gray label and a 590px description measure. Desktop
titles use the same 88px maximum as the history page. Buttons are 164 × 48px
and keep a common baseline. Mobile retains the photograph behind the copy
and uses smaller titles. Keep decorative rules, shadows, and cards out of the hero.

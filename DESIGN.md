---
name: Finance Tracker — Ink & mist
description: A private preparation workspace with ink navigation, cool stone surfaces and soft slate-blue emphasis.
colors:
  bg: "#f1f3f6"
  surface: "#fbfcfd"
  ink: "#26323f"
  muted: "#606d7c"
  line: "#d4dce5"
  accent: "#365c83"
  accent-soft: "#e3ebf4"
  warn: "#875300"
  warn-soft: "#f6ebd2"
  bad: "#ac3836"
  bad-soft: "#f9e4de"
  in: "#3a683e"
  out: "#26323f"
  rail: "#1e2937"
  rail-ink: "#edf1f7"
  rail-muted: "#aab7c7"
  rail-highlight: "#dce5f1"
  rail-line: "#435267"
  rail-control: "#5e718b"
  rail-count-active: "#c4d4e8"
  highlight: "#dce5f1"
  highlight-muted: "#465e7b"
  highlight-line: "#b5c5d9"
  dark-highlight: "#2e435d"
  dark-highlight-ink: "#e6edf7"
  dark-highlight-muted: "#c0cee0"
  dark-highlight-line: "#657c98"
  highlight-ink: "#263e5b"
  c-in: "#4e795d"
  c-biz: "#597eaa"
  c-tax: "#b1843b"
  c-pers: "#b57964"
  c-grid: "#d4dce5"
  dark-bg: "#171e28"
  dark-surface: "#202b39"
  dark-ink: "#e9eff7"
  dark-muted: "#b0bece"
  dark-line: "#3b4a5d"
  dark-accent: "#a9c9ee"
  dark-accent-soft: "#2e425b"
  dark-warn: "#e7be76"
  dark-warn-soft: "#3b3121"
  dark-bad: "#f5aaa2"
  dark-bad-soft: "#452c2a"
  dark-in: "#a2cbb0"
  dark-out: "#e9eff7"
  dark-c-in: "#90b69d"
  dark-c-biz: "#93b7e2"
  dark-c-tax: "#d5ae70"
  dark-c-pers: "#d49d8b"
  dark-c-grid: "#3b4a5d"
typography:
  display:
    fontFamily: "Commissioner, sans-serif"
    fontSize: "44px"
    fontWeight: 500
    lineHeight: 1.08
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Commissioner, sans-serif"
    fontSize: "32px"
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Commissioner, sans-serif"
    fontSize: "18px"
    fontWeight: 550
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Commissioner, ui-sans-serif, -apple-system, sans-serif"
    fontSize: "14px"
    lineHeight: 1.55
  label:
    fontFamily: "Commissioner, sans-serif"
    fontSize: "11px"
  micro:
    fontFamily: "Commissioner, sans-serif"
    fontSize: "10px"
  caption:
    fontFamily: "Commissioner, sans-serif"
    fontSize: "12px"
  small:
    fontFamily: "Commissioner, sans-serif"
    fontSize: "13px"
  section:
    fontFamily: "Commissioner, sans-serif"
    fontSize: "16px"
    fontWeight: 550
  figure-large:
    fontFamily: "Commissioner, sans-serif"
    fontSize: "28px"
    fontWeight: 500
  headline-mobile:
    fontFamily: "Commissioner, sans-serif"
    fontSize: "30px"
    fontWeight: 500
  figure:
    fontFamily: "Commissioner, sans-serif"
    fontSize: "24px"
    fontWeight: 500
    letterSpacing: "-0.025em"
rounded:
  status: "4px"
  control: "5px"
  surface: "6px"
  pill: "99px"
  circle: "50%"
spacing:
  compact: "8px"
  control: "12px"
  small: "16px"
  medium: "20px"
  section: "24px"
  large: "28px"
  grid: "32px"
  workspace: "40px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bg}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.surface}"
    padding: "14px 16px"
  navigation-active:
    backgroundColor: "{colors.highlight}"
    textColor: "{colors.highlight-ink}"
    rounded: "{rounded.control}"
    padding: "10px 12px"
  warning-pill:
    backgroundColor: "{colors.warn-soft}"
    textColor: "{colors.warn}"
    rounded: "{rounded.pill}"
    padding: "1px 8px"
  accountant:
    backgroundColor: "{colors.highlight}"
    textColor: "{colors.highlight-ink}"
    rounded: "{rounded.surface}"
    padding: "28px"
---

# Design System: Finance Tracker

## Overview

**Creative North Star: "Ink & mist"**

A matte ink rail frames a cool stone-tinted workspace. Commissioner gives Greek bookkeeping terms and English interface copy one clear voice; pale slate blue marks the current destination. A dark quarterly VAT worksheet and live accountant questions give the overview its working identity. Density comes from aligned figures, restrained corners and ruled records.

The system supports a private finance workspace with tax and accountant preparation as its priority. Evidence, qualifications and next actions belong beside the relevant figures. The implemented overview begins with count-led preparation beside a quarterly VAT worksheet, then previews pending accountant questions before the year's records. Chart, budget and category sections sit directly on the workspace ground.

**Key Characteristics:**
- Ink navigation, cool stone workspace and a persistent soft slate-blue emphasis.
- Commissioner hierarchy with aligned financial figures.
- Count-led preparation rows, a dark VAT worksheet and real accountant correspondence.
- Explicit labels, visible focus and inline mobile navigation.

## Colors

The frontmatter records the final CSS values, including separate `dark-*` values for overridden roles; the later Ink & mist CSS block supersedes earlier declarations.

### Primary
- **Highlight** (`highlight`): active navigation and selection. The retained `highlight-*` roles also support existing utility surfaces. `highlight-ink` supplies a deep-blue foreground in light appearance and a pale foreground in dark appearance. The rail selection stays pale blue in both.
- **Blue action** (`accent`, `accent-soft`): links, focus, field carets and subtle hover or selection surfaces; the dark theme uses pale blue on deep slate.

### Neutral
- **Cool stone** (`bg`): workspace ground and table headers.
- **Chalk** (`surface`): fields, panels, cards and tables.
- **Ink** (`ink`, `rail`): primary text, the dark navigation rail and the quarterly VAT worksheet. `rail-ink` and `rail-muted` remain fixed in both themes.
- **Quiet blue-grey** (`muted`, `line`): supporting text, rules and borders.

Warnings use `warn` / `warn-soft`, errors use `bad` / `bad-soft`, and positive figures use `in`. Chart series use `c-in` for incoming, `c-biz` for business costs, `c-tax` for tax and `c-pers` for personal spending; `c-grid` follows divider contrast. These colors supplement labels and legends.

**The Highlight Continuity Rule.** Rail selection stays pale blue in both appearances. The VAT worksheet keeps the fixed ink rail palette in both appearances; workspace and record surfaces switch their semantic roles. Retained highlight utility surfaces use deep slate blue with pale text in dark mode.

## Typography

**Display and body font:** Commissioner, loaded through `next/font/google` with Latin and Greek subsets and `display: swap`. Body fallbacks are `ui-sans-serif, -apple-system, sans-serif`.

**Retained secondary font:** Literata, normal and italic, is still loaded for existing long-form verdicts and older utility selectors. It is not the primary type for the replaced workspace system.

### Hierarchy

Every font size in the stylesheet is one of 10, 11, 12, 13, 14, 16, 18, 24, 28, 30, 32 or 44px, and every corner is 4, 5, 6px, a 99px pill or a circle. No fluid (clamp) type sizes: product screens are read at a fixed density.

- **Display:** retained 500, 44px/1.08, -0.035em token for older selectors; the current overview uses the compact headline scale.
- **Headline:** 500, 32px/1.15, -0.03em; page titles, 30px on mobile. The overview title is also 32px, reduced to 30px at 760px.
- **Title:** 550, 18px, -0.02em; overview section headings. Overview panel headings use 16px, -0.01em.
- **Body:** 14px/1.55; compact record and control copy commonly uses 12–13px.
- **Label:** 11px; supplementary notes and status copy use 10–12px. Labels stay in ordinary case.
- **Figure:** retained 500, 24px, -0.025em base token; the current four-column yearly strip uses 28px, reduced to 23px at 960px. Preparation row titles use 14px with 12px evidence and status text; counts use 28px at 450 weight; the VAT recorded difference uses 28px at 500 weight. Financial amounts and numeric table columns explicitly enable tabular figures; body text does not globally enable them.

## Layout

The desktop shell has a sticky full-height 232px rail and `minmax(0, 1fr)` content track. At 1180px the rail becomes 208px. Main content has a 1440px maximum width, automatic inline margins and padding of 42px 40px 80px; horizontal padding becomes 28px at 1180px. The workspace bar is at least 80px tall and uses the same inline gutter.

The overview preparation grid uses `minmax(0, 1.6fr) minmax(270px, 1fr)`, a 32px gap and a 32px lower margin. At 1180px this becomes 1.4fr / minmax(250px, 1fr) with a 24px gap; row status moves beneath the title. At 960px the grid stacks and the VAT worksheet becomes an internal two-column layout; at 760px the worksheet returns to a vertical flow. Section anchors separate the compact heading from the work areas.

At 760px the rail becomes a static header with a labeled Menu button. Destinations open inline in two columns, collapsing to one at 390px. Main padding is 30px 20px 56px; the search bar remains available, breadcrumbs disappear and preparation surfaces stack. The yearly strip has four columns through tablet widths and two at 760px. Secondary split panels stack at 980px.

The monthly chart gets a focusable horizontal scroll region and a visible swipe hint on mobile; its SVG keeps a 640px minimum width. Table wrappers scroll horizontally with tables at a 760px minimum width. Keep dense evidence readable instead of shrinking it to fit.

## Elevation & Depth

The system is flat: tonal surfaces and 1px borders establish depth. No box shadows are defined in the shared stylesheet. The ink rail and dark VAT worksheet provide the strongest separation. The accountant inbox uses surface fill and a border; the overview cash-flow chart, budget, category and month sections use transparent backgrounds and rules instead of enclosing cards.

## Shapes

Small radii organize the workspace: 6px surfaces, 5px controls and navigation selection, 4px compact status treatments. Existing pills and progress tracks retain their 99px shape. Borders and uninterrupted rules carry record structure; the preparation list has no enclosing card.

Icons are inline SVG on a 24×24 viewBox, unfilled, with 1.65 stroke, round caps and joins. Default size is 20px; rail icons are 17px, directional arrows 14–17px within working rows. Keep accessible names on the containing controls; decorative SVGs are hidden from assistive technology.

## Components

### Buttons

Primary buttons use ink fill, background-colored text and border, 5px corners and 8px 12px padding at 13px. Ghost buttons keep a transparent fill. Fine-pointer hover lowers button opacity to .85. Disabled opacity is .6 with a wait cursor when busy, otherwise a not-allowed cursor. The common focus ring is 2px accent with a 3px offset.

Press feedback uses 160ms `cubic-bezier(0.23, 1, 0.32, 1)` and scale(.97) when enabled and not focus-visible. Workspace tab presses explicitly omit scaling. Reduced motion uses 100ms opacity feedback and removes the press transform.

### Chips

Semantic pills use 1px 8px padding, 12px type and a 99px radius. The preparation attention status is a distinct 4px-corner treatment with 4px 7px padding and 10px type. Complete statuses use positive text without a fill.

### Cards / Containers

Panels use surface fill, a 1px line border, 6px corners and 24px padding, reduced to 18px on mobile. General cards retain 14px 16px padding. The quarterly VAT worksheet uses the fixed rail palette, 24px padding (22px on mobile) and 6px corners. The accountant inbox uses surface fill, a line border, 6px corners and 22px 24px 0 padding (20px 18px 0 on mobile). Overview chart, budget, category and month sections override the enclosing panel treatment with workspace ground and rules.

### Inputs / Fields

Fields use surface fill, ink text, a 1px line border, 5px corners and 8px 10px padding. Placeholder text is muted at full opacity; carets use accent. Focus keeps the common 2px outline with a 1px offset. Mobile controls generally have 48px minimum height, with explicit 44px search, theme and category-picker overrides. Checkbox labels remain compact rows with 16px checkboxes and a 10px gap.

### Navigation

The rail lists six everyday destinations (Overview, Transactions, Invoices, Tax & receipts, Accountant, Cash plan), then Settings, separated by 18px. Settings is a page of ruled rows grouping Spending limits, Alerts, Receipt inbox, Import statements, Bank connections, Backup & recovery and the Android app; its sub-pages keep Settings selected and show it in the breadcrumb. Links have 13px type, 42px minimum height and 10px 12px padding; selected links use highlight, highlight-ink and 600 weight. Fine-pointer hover uses #314155 for inactive links; rail focus is rail-highlight with a 2px offset. Counts remain textual. Mobile links have a 44px minimum height. The mobile disclosure is labelled Menu and uses `aria-expanded` / `aria-controls` and closes after navigation.

The global search has a visible submit action, an accessible label and a slash-key shortcut that ignores editable fields and modifier keys. Appearance follows system preference until the user selects a theme; `finance-appearance` in local storage preserves the explicit choice. The root script applies the preference before hydration and system preference changes are observed when there is no explicit saved preference.

### Preparation list

Each ruled row pairs a 44px count column, flexible title and evidence text, status and arrow, with 19px vertical padding. At 1180px the count track becomes 36px and status moves below the title; mobile rows retain 17px vertical padding. Bank transaction review, vendor classification and payment evidence are separate rows. The evidence row explicitly identifies invoices over €500 net without a linked bank payment. Fine-pointer hover underlines the title and moves the arrow 3px over 160ms with the shared easing. Reduced motion removes arrow transitions and transforms.

### VAT worksheet and accountant correspondence

The quarter worksheet shows VAT charged, input VAT recorded and the recorded difference in ruled equation rows, then qualifies the figures as before payments and credits with input VAT subject to review. Equation rows use 13px text; the quarter label and caveat use 12px, and the reconciliation action uses 13px. Its action opens VAT reconciliation. Fine-pointer hover underlines the action; keyboard focus uses the pale rail highlight.

The accountant inbox previews up to three actual pending questions with 14px two-line question text and 12px topic, explanatory copy and sent status; each row links to its question. A count and 13px message-preparation action sit above the rows, with an explicit empty state and a view-all action when needed. Desktop question rows use topic / text / status / arrow tracks; mobile moves question text beneath topic and status.

On the accountant page, open records use a transparent ruled two-column layout: a 160px metadata track and a flexible question, supporting context and answer-form track, separated by 28px. At 760px these become single-column rows, with metadata wrapping horizontally. Answer fields are three-row, vertically resizable textareas with 14px/1.6 copy and a minimum height of 88px (112px on mobile). The message preview and add-question forms retain their panel surfaces.

### Tables and charts

Tables use 13px body type, 11px headers, 12px vertical cell padding, surface backgrounds and line borders. Numeric cells align right, use tabular figures and do not wrap. Scroll wrappers preserve the evidence columns on narrow screens. Charts retain labeled legends and distinct series colors; selected months have a soft-accent hit area. Existing chart and category hover fills use 160ms easing; reduced motion disables legacy reveal and bar animations.

Notices and disclosure content fade over 200ms; reduced motion shortens this to 100ms. Pointer-originated VAT credit movement uses 160ms and is removed under reduced motion; its amount feedback fades at 200ms, reduced to 100ms. These local transitions do not animate the overall page into view.

## Do's and Don'ts

### Do:
- **Do** use semantic color roles so record surfaces adapt to appearance preference.
- **Do** preserve Greek text support, tabular amounts and qualifications beside financial figures.
- **Do** keep ruled record structure, explicit destination labels and visible keyboard focus.
- **Do** preserve horizontal chart and table access on narrow screens.
- **Do** respect reduced motion for press, arrow and chart feedback.

### Don't:
- **Don't** replace textual status, navigation or chart labels with color alone.
- **Don't** introduce decorative shadows into the flat shared workspace system.
- **Don't** shrink dense evidence to avoid the established scroll regions.

Implementation note: older CSS declarations, the unused `.accountant-focus` promotion and its retained component tokens, and some Literata utility styles remain in the stylesheet; they are not the new primary hierarchy. No shipping raster assets were added. The selected HTML sketch is private at `.impeccable/mocks/decision/graphite.html`; QA screenshots are private under the ignored `.impeccable/review/` directory. No approved image comp is claimed.

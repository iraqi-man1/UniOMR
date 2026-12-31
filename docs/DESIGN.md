# UniOMR visual system

**The marked answer sheet.** The app looks like what it works with: white sheets
on a pale sage desk (the light green answer sheets are often printed in, because
scanners don't see it), bottle green ink and the gold of the logo's header.

The values live in `app/src/index.css`. Use the tokens, not hex values.

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#eef2ee` | `#0d1411` | the desk behind everything |
| `surface` | `#ffffff` | `#141d19` | sheets: cards, dialogs, fields |
| `fg` / `muted` | `#12241c` / `#50625a` | `#e5ece8` / `#98a99f` | text / secondary text |
| `accent` | `#17694a` | `#5fc08f` | the main action, the chosen option |
| `sidebar` | `#0f3d2a` | `#0a1f16` | navigation |
| `gold` | `#f0c869` | same | "you are here", and the count waiting for you |
| `warning` | `#8a5a0c` | `#efc05f` | needs attention |

- Gold is only for the navigation (and a few glyphs in the dock). It is not a decoration for cards or buttons.
- The user can pick another ink (blue, orange, graphite). Each has its own
  navigation colour and the neutral greys.
- Text has at least 4.5:1 contrast, outlines of fields and bubbles 3:1.

## The bubble

A choice is made as on paper: the bubble of the chosen option is shaded
(`Segmented`, `.u-bubble`). An exam's progress is a row of four bubbles
(`ExamSteps`). Use a bubble only for "one of these" or "this step is done".

## Pages

- A page about one exam has the exam's name as its title; the page is the line
  under it (`ExamHeader`). Opened without an exam, it goes to the last one used.
- One main (filled) button at a time: the next step. The rest are outlined.
- A finished set-up step folds to one line (`StepStrip`), so the work itself is
  on the first screen. When all of them are finished they share one bar
  (`InBar`), with the next step at its end.
- A sheet is "read" until it has a score, then "graded" (`statusKey`). A counter
  says what it counts: "25 questions in 14 papers".
- A button that would do nothing is not shown; one that acts on many says on
  how many ("Approve 3 papers").
- A counter over a list is also its filter: press it to see only what it counts.
- Settings of a view go in a small panel behind one button (`Popover`), not in
  a row of switches above the data.
- Every delete has a visible button; the right-click menu is only a shortcut.
  Papers and the answer key can be undone.
- A card with nothing to show is not drawn.

## Words

Arabic in the app is simple formal Arabic (no dialect), one term per thing:
الهاتف، الحاسوب، الدوام، التظليل، المفتاح. "مسح" means scanning, so removing
something is always "حذف".

## The dock

At the bottom, the navigation is a macOS-style dock (`shell/Dock.tsx`): neutral
glass that follows the light or dark theme, with one app tile per page. This is
the only place where pages have their own colours. Tiles are evenly spaced and
carry no text; the name floats above the tile under the pointer. Tiles grow from
their foot, and the spot under the pointer never moves. Lite mode has no blur
and no growing.

## Type

- **Alexandria 600** for page and dialog titles and the name UniOMR. Its bowls
  are round like the bubbles.
- **IBM Plex Sans Arabic** for everything else. The printed sheets use it too.

Seven sizes: `2xs` 11, `xs` 12.5, `sm` 13.5, `base` 15, `lg` 17, `xl` 20, `2xl` 23.
Running text and controls are `sm`. Don't write sizes such as `text-[13px]`.

## Shape

Fields and buttons 6 px, cards 8 px, dialogs 10 px. Cards have a border and no
shadow. Shadows are for things that float: `shadow-lg` for menus and bars,
`shadow-2xl` for dialogs.

## Speed

- The splash never holds back a screen that is ready.
- Pages are separate chunks, fetched ahead when the machine is idle.
- Long lists draw only the rows in view (`VirtualRows`), and only redraw when
  new rows come in.
- "Lite" mode (Settings → Performance) turns off blur and endless animations.

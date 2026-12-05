# RatLab Caddie | Batch 01 | Bone & Ink

## Direction approved by owner
Cream theme, unique Caddie mascot, object navigation icons, groovy brand typography with clean system numerals. Existing approved Lab Rat remains the umbrella brand mascot. The new Caddie is a separate character. These are raster assets, not editable vector or animation layers.

## Install
Copy art/ into the repo. Do not deploy design-src/ or the 1024 PNG master unless needed. Use the 180 PNG for apple-touch-icon, 32 PNG for favicon, and 192/512 for a future manifest. Keep existing dark mode toggle and data untouched. Start with Home and Yardages only.

## Home layout
Use logo-hero.webp at 160–180 CSS px and wordmark.webp up to 300 CSS px (preserve its 4:1 canvas). Four full width menu cards, 84 px high, object art at 72 px (48 minimum), clear live text labels and chevrons. Use each matching menu file. All artwork is transparent except app icons and background. Use decorative alt="" if adjacent label repeats meaning. Keep 44 px minimum targets. No artwork embedded in buttons as text.

## Suggested light theme tokens
bg #F8F0DF; card #FFF9ED; card2 #F1E4CC; line #AA9275; text #191512; muted #665748; accent #C92520; accent2 #875300; danger #B91C1C. Use white/cream on red primary buttons, black on light surfaces. Use dark amber for altitude state rather than low contrast yellow on cream. Preserve distinct wedge cards and normal yardage sublabels. Keep 56 px club numerals, 96 px target, 84 px final score, system font 800 with tabular numbers. Keep original green dark theme for now; no new dark theme approved. Use subtle background only on Home initially; leave dense functional screens plain cream. Background tile is mirrored for matching edges. Review visual repetition on desktop.

## Implementation checks
Test 375, 390, 430 and desktop widths. Verify pinning, altitude toggle, editing, games, history, camera and cloud data unchanged. Do not insert new banners that displace functional numbers. Preserve safe areas and reduce motion. Use CSS press scale only initially. Test sunlight readability on phone. Existing offline cache is not yet implemented per handoff; handle service worker separately. Do not claim app works offline until tested.

## Batch status
Hero, wordmark, four object menu icons, light background and app icon sizes included. Wordmark fit into 2048 x 512 without stretching; lettering is raster. App icon uses existing cream lockup with typography; inspect small sizes and simplify later if necessary. Static assets only; layered rig, UI SVG icons, banners, celebration, loader and additional screen illustrations are later batches. The original source artwork is AI generated and not legally cleared. This pack is for first implementation and visual review, not a full redesign of all 12 screens.

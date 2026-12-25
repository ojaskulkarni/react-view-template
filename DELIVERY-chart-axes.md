# DELIVERY — Chart axes and legend (Dec 25, 2026)

The fix for the defect Ojas reported from live screenshots on
Dec 25, 2026 (~9:15 AM ET): the chart panels (Ledger Chart
shown) rendered their data but **no X/Y axes** — no axis lines,
no y-axis scale — and in **point** mode there was no legend and
no labels at all, just floating dots. His words: "the x-y axis
with legend not showing".

## The change (staging: ~/workspace/react-view-template)

| File | Change |
|---|---|
| `ReactTemplate/ClientApp/src/schema/charts.ts` | Two new pure helpers: `niceAxisTicks(min, max, targetCount)` — the domain snapped outward to round steps (1 / 2 / 2.5 / 5 × 10ⁿ, ~4 intervals; degenerate ranges widen, non-finite input falls back to the unit axis) — and `formatAxisValue(value, step)` — deterministic tick labels (thousands grouped, exactly the decimals the step needs, no locale APIs). |
| `ReactTemplate/ClientApp/src/schema/chart-view.tsx` | The shared renderer reworked around a plot box with margins (left 44 for y tick labels, top 14 for bar value labels, bottom 18 for x labels). Bar / line / point now draw: a **Y axis** (axis line + light gridlines + the nice tick scale), an **X axis** (line + category labels, thinned when crowded; numeric tick labels for a points-only scatter, whose Y axis is likewise scaled). Bars measure from a zero baseline — the axis line sits on the zero line when negatives pull it into the plot. Segment-based points take their segment's palette color so the dots match the legend swatches; line vertices get small per-segment markers on the single-color polyline. The **legend** (swatch + label + value) now renders for every chart type that carries segments — bar, line, point, pie. Pie keeps its legend and grows no axes, by nature. |
| `ReactTemplate/ClientApp/src/schema/chart-panels.tsx` | Passes `segments` to ChartView for line/point too (previously bar/pie only) — the points there are segment-derived (index as x, value as y), so the segments are the x labels and the legend. |
| `ReactTemplate/ClientApp/src/schema/direct-entity.tsx` | Same pass-through for **line** mode. Its point mode is a true scatter (pointSeries over two numeric fields), so segments stay unpassed there — the scatter gets numeric scales on both axes and no category legend (there are no categories). |
| `ReactTemplate/ClientApp/tests/schema-charts.test.ts` | Unit tests for `niceAxisTicks` (round-step snapping incl. the live 0–4,472 → 0/2,000/4,000/6,000 case, fractional and negative ranges, degenerate ranges) and `formatAxisValue` (grouping, step-matched decimals). |
| `ReactTemplate/ClientApp/tests/chart-view.test.tsx` | NEW — renderer tests over server-rendered markup of the real ChartView: bar carries the y tick scale + x category labels + legend; line carries the tick scale + category labels + legend; segment points carry axes, per-segment colors, and the legend; a points-only scatter carries numeric ticks on BOTH axes and no legend; pie keeps its legend and renders no axis groups. |

Everything else is untouched: chart-type picker, row filter,
queued Refresh, export menu, related chips, per-panel status,
the refresh queue, and the aggregation (`chart-panels-core.ts`)
are exactly as they were. No new dependencies — the renderer
stays dependency-free SVG. Nothing under `src/agent/`, no
`LIBRARY.md`, no `PanelHostAuth.cs` (a parallel round is
working there).

## Verification (staging, Dec 25, 2026)

| Check | Result |
|---|---|
| Chart tests (schema-charts + chart-panels + chart-view) | **32 pass / 0 fail** (17 pre-existing + 15 new) |
| Full client suite (`bun test`) | **506 pass / 0 fail**, 47 files — no regressions |
| `npm run build` (`tsc -b && vite build`) | Clean (only the pre-existing >500 kB chunk-size advisory) |
| oxlint on the six touched files | **0 warnings / 0 errors** |

## PC delivery (Dec 25, 2026)

Diff-first, byte-verified — see the run record appended below
this section in the delivered copy. Files (staging sha256):

| File | sha256 (prefix) |
|---|---|
| `ReactTemplate\ClientApp\src\schema\charts.ts` | `34c843b44889…` |
| `ReactTemplate\ClientApp\src\schema\chart-view.tsx` | `f80f848009ec…` |
| `ReactTemplate\ClientApp\src\schema\chart-panels.tsx` | `18c63837d371…` |
| `ReactTemplate\ClientApp\src\schema\direct-entity.tsx` | `083cca91b52c…` |
| `ReactTemplate\ClientApp\tests\schema-charts.test.ts` | `9384ef2982a8…` |
| `ReactTemplate\ClientApp\tests\chart-view.test.tsx` | `b66664538f79…` (new file) |

## Ojas's smoke additions (after the next push deploys)

1. Open **Ledger Chart**: bars now sit on a scaled Y axis
   (0 / 2,000 / 4,000 / 6,000 for the current data) with month
   labels on the X axis and the legend under the chart.
2. Switch the type picker to **point**: the dots sit on the
   same scales, each dot colored to match its legend entry.
3. Switch to **line**: polyline with markers, same axes and
   legend.
4. **Monthly Expenses** behaves the same (smaller scale).

## PC delivery run record (Dec 25, 2026)

Diff-first discipline held: each existing PC copy was uploaded
and compared against staging's pre-change version before any
write (charts.ts, chart-panels.tsx, and direct-entity.tsx
matched the reversed-edit reconstruction byte-for-byte;
schema-charts.test.ts matched modulo one trailing newline in
the reconstruction; chart-view.tsx carried the old renderer's
markers and none of the new axis code). All six files were
then written and read back:

| File | Result |
|---|---|
| `ReactTemplate\ClientApp\src\schema\charts.ts` | **byte-identical** (sha256 `34c843b44889…`) |
| `ReactTemplate\ClientApp\src\schema\chart-view.tsx` | **byte-identical** (sha256 `f80f848009ec…`) |
| `ReactTemplate\ClientApp\src\schema\chart-panels.tsx` | **byte-identical** (sha256 `18c63837d371…`) |
| `ReactTemplate\ClientApp\src\schema\direct-entity.tsx` | **byte-identical** (sha256 `083cca91b52c…`) |
| `ReactTemplate\ClientApp\tests\schema-charts.test.ts` | **byte-identical** (sha256 `9384ef2982a8…`) |
| `ReactTemplate\ClientApp\tests\chart-view.test.tsx` | **byte-identical** (sha256 `b66664538f79…`) — new file |

**ALL 6 MATCH.** Nothing else on the PC was touched; no
commit, no push. This note is also copied to the PC clone root.

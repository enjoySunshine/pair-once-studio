// Measurement readout for the kerning-once cases. Prints the same cell
// advances and pen starts that preview/draw.mjs renders, all read from
// font.layout(...). Run with: node preview/measure.mjs
import { collectReadings, loadFontkit } from './draw.mjs';

const fontkit = await loadFontkit();
const readings = collectReadings(fontkit);

for (const r of readings) {
  console.log(
    `${r.spec.font} ${JSON.stringify(r.text)} ` +
      `cells=[${r.cellAdvances.join(', ')}] starts=[${r.starts.join(', ')}] ` +
      `secondStart=${r.starts[1] ?? '-'} total=${r.advanceWidth} removed=${r.removed}`,
  );
}

console.log(
  'KERNING_ONCE ' +
    JSON.stringify(
      readings.map((r) => ({
        id: r.spec.id,
        cellAdvances: r.cellAdvances,
        starts: r.starts,
        advanceWidth: r.advanceWidth,
      })),
    ),
);

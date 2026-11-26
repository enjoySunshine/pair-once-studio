import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const previewDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(previewDir, '..');

// Resolve fontkit both through the package self-reference (works after
// `npm run build`) and directly against the built Node entry, so the script
// also runs as `node preview/draw.mjs` from inside the preview directory.
export async function loadFontkit() {
  try {
    return await import('fontkit');
  } catch {
    return await import(
      pathToFileURL(path.join(rootDir, 'dist/node/index.js')).href
    );
  }
}

export const fontPaths = {
  opensans: new URL(
    '../test/data/OpenSans/OpenSans-Regular.ttf',
    import.meta.url,
  ),
  fira: new URL('../test/data/FiraSans/FiraSans-Regular.ttf', import.meta.url),
};

/**
 * The收口 cases from the task statement. Every number here is measured from
 * `font.layout(...)`; nothing about pen origins is hard-coded in the SVG.
 * If a kerning rule changes, the cell advance, pen start and preview
 * translation move together because all three come from the same run.
 */
export const CASES = [
  {
    id: 'opensans-to',
    family: 'OpenSans Regular',
    font: 'opensans',
    text: 'To',
    output: 'to-opensans.svg',
    expected: {
      cellAdvances: [990, 1237],
      starts: [0, 990],
      advanceWidth: 2227,
    },
  },
  {
    id: 'fira-to',
    family: 'Fira Sans Regular',
    font: 'fira',
    text: 'To',
    output: 'to-fira.svg',
    expected: {
      cellAdvances: [462, 584],
      starts: [0, 462],
      advanceWidth: 1046,
    },
  },
  {
    id: 'fira-av',
    family: 'Fira Sans Regular',
    font: 'fira',
    text: 'AV',
    output: 'av-fira.svg',
    expected: {
      cellAdvances: [559, 556],
      starts: [0, 559],
      advanceWidth: 1115,
    },
  },
  {
    id: 'opensans-a',
    family: 'OpenSans Regular',
    font: 'opensans',
    text: 'A',
    output: 'a-opensans.svg',
    // Control glyph: kerning lives inside words, so this single letter must
    // keep gid 36, advance 1296 and its original outline.
    expected: {
      glyphId: 36,
      advanceWidth: 1296,
      pathPrefix: 'M1120 0L938 465',
    },
  },
];

const number = (n) => {
  const v = Math.round(n * 1000) / 1000;
  return Number.isInteger(v) ? String(v) : String(v);
};

/**
 * Read the metrics and pen positions the preview draws. The second glyph's
 * start is the sum of the earlier cells' xAdvances, so it is exactly the
 * first cell advance for a two-glyph word (990 / 462 / 559).
 */
export function collectReading(fontkit, spec) {
  const font = fontkit.openSync(fontPaths[spec.font]);
  const run = font.layout(spec.text);

  let penX = 0;
  const glyphs = run.glyphs.map((glyph, i) => {
    const position = run.positions[i];
    const start = penX;
    const item = {
      id: glyph.id,
      name: glyph.name,
      start,
      x: start + position.xOffset,
      y: position.yOffset,
      xAdvance: position.xAdvance,
      d: glyph.path.toSVG(),
    };
    penX += position.xAdvance;
    return item;
  });

  const first = glyphs[0];
  const singleAdvance = font.glyphForCodePoint(
    spec.text.codePointAt(0),
  ).advanceWidth;

  return {
    spec,
    family: spec.family,
    text: spec.text,
    glyphs,
    cellAdvances: run.positions.map((p) => p.xAdvance),
    starts: glyphs.map((g) => g.start),
    advanceWidth: run.advanceWidth,
    firstCellAdvance: first.xAdvance,
    standaloneFirstAdvance: singleAdvance,
    removed: singleAdvance - first.xAdvance,
    bbox: run.bbox,
  };
}

export function collectReadings(fontkit) {
  return CASES.map((spec) => collectReading(fontkit, spec));
}

function glyphGroups(reading) {
  return reading.glyphs
    .map(
      (g) =>
        `      <g data-gid="${g.id}" transform="translate(${number(g.x)} ${number(g.y)})"><path d="${g.d}"/></g>`,
    )
    .join('\n');
}

function panelDataAttrs(reading) {
  const e = reading.spec.expected || {};
  const attrs = [
    `data-panel="${reading.spec.id}"`,
    `data-family="${reading.family}"`,
    `data-text="${reading.text}"`,
    `data-cell-advances="${reading.cellAdvances.join(',')}"`,
    `data-starts="${reading.starts.join(',')}"`,
    `data-advance="${number(reading.advanceWidth)}"`,
    `data-removed="${number(reading.removed)}"`,
  ];
  if (e.secondStart != null || reading.starts[1] != null) {
    attrs.push(`data-second-start="${number(reading.starts[1])}"`);
  }
  return attrs.join(' ');
}

/**
 * Standalone SVG for one word. Its frame uses the bounding box that
 * `GlyphRun#bbox` derives from layout (pen positions included); only the
 * starts and total advance are constrained by the task.
 */
export function renderWordSVG(reading) {
  const b = reading.bbox;
  const pad = 80;
  const minX = b.minX - pad;
  const minY = b.minY - pad;
  const w = b.maxX - b.minX + pad * 2;
  const h = b.maxY - b.minY + pad * 2;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${number(minX)} ${number(-b.maxY - pad)} ${number(w)} ${number(h)}" width="720" height="${Math.round((720 * h) / w)}" ${panelDataAttrs(reading)}>
  <title>${reading.family} ${reading.text}</title>
  <desc>cell advances ${reading.cellAdvances.join(',')}; starts ${reading.starts.join(',')}; advance ${reading.advanceWidth}; removed ${reading.removed}.</desc>
  <rect x="${number(minX)}" y="${number(-b.maxY - pad)}" width="${number(w)}" height="${number(h)}" fill="#111827"/>
  <g transform="scale(1,-1)" fill="#f4f1ea">
${glyphGroups(reading)}
  </g>
</svg>
`;
}

/**
 * The single `preview/out.svg` artifact: a stacked sheet containing every
 *收口 case. The second glyph of each To/AV panel carries an exact
 * `translate(<start> 0)` of 990 / 462 / 559, derived from layout.
 */
export function buildCombinedSheet(readings) {
  const margin = 70;
  const gap = 90;
  const labelSpace = 56;
  const maxWidth = Math.max(...readings.map((r) => r.bbox.maxX - r.bbox.minX));
  const sheetWidth = margin * 2 + maxWidth;

  let cursor = margin;
  const panels = [];

  for (const reading of readings) {
    const b = reading.bbox;
    const h = b.maxY - b.minY;
    const top = cursor + labelSpace;
    const baselineY = top + b.maxY;
    const xShift = margin - b.minX;
    const label = `${reading.family}  "${reading.text}"  cells=[${reading.cellAdvances.join(', ')}]  secondStart=${reading.starts[1] ?? '-'}  advance=${reading.advanceWidth}`;

    panels.push(`  <g ${panelDataAttrs(reading)}>
    <text x="${margin}" y="${cursor + 34}" font-family="monospace" font-size="40" fill="#cbd5e1">${label}</text>
    <g transform="translate(${number(xShift)} ${number(baselineY)}) scale(1,-1)" fill="#f4f1ea">
${glyphGroups(reading)}
    </g>
  </g>`);

    cursor = top + h + gap;
  }

  const sheetHeight = cursor;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${number(sheetWidth)} ${number(sheetHeight)}" width="900" height="${Math.round((900 * sheetHeight) / sheetWidth)}" data-cases="${readings.length}">
  <rect x="0" y="0" width="${number(sheetWidth)}" height="${number(sheetHeight)}" fill="#0b1220"/>
${panels.join('\n')}
</svg>
`;

  return {
    svg,
    width: Math.round(sheetWidth),
    height: Math.round(sheetHeight),
  };
}

export function renderCombinedSVG(readings) {
  return buildCombinedSheet(readings).svg;
}

function check(reading) {
  const e = reading.spec.expected || {};
  const assert = (cond, message) => {
    if (!cond) {
      throw new Error(
        `preview check failed for ${reading.spec.id}: ${message}`,
      );
    }
  };

  if (e.cellAdvances) {
    assert(
      JSON.stringify(reading.cellAdvances) === JSON.stringify(e.cellAdvances),
      `cell advances ${reading.cellAdvances} !== ${e.cellAdvances}`,
    );
  }
  if (e.starts) {
    assert(
      JSON.stringify(reading.starts) === JSON.stringify(e.starts),
      `starts ${reading.starts} !== ${e.starts}`,
    );
  }
  if (e.advanceWidth != null) {
    assert(
      reading.advanceWidth === e.advanceWidth,
      `advance ${reading.advanceWidth} !== ${e.advanceWidth}`,
    );
  }
  if (e.glyphId != null) {
    assert(
      reading.glyphs[0].id === e.glyphId,
      `gid ${reading.glyphs[0].id} !== ${e.glyphId}`,
    );
  }
  if (e.pathPrefix) {
    assert(
      reading.glyphs[0].d.startsWith(e.pathPrefix),
      `path ${reading.glyphs[0].d.slice(0, 24)}... does not start with ${e.pathPrefix}`,
    );
  }
}

export function main() {
  return loadFontkit().then((fontkit) => {
    const readings = collectReadings(fontkit);

    for (const reading of readings) {
      check(reading);
      const file = path.join(previewDir, reading.spec.output);
      fs.writeFileSync(file, renderWordSVG(reading));
      console.log(
        `${reading.family} ${JSON.stringify(reading.text)}: cells=[${reading.cellAdvances.join(',')}] ` +
          `starts=[${reading.starts.join(',')}] advance=${reading.advanceWidth} ` +
          `removed=${reading.removed} -> preview/${reading.spec.output}`,
      );
    }

    const sheet = buildCombinedSheet(readings);
    const outFile = path.join(previewDir, 'out.svg');
    fs.writeFileSync(outFile, sheet.svg);

    const metrics = readings.map((r) => ({
      id: r.spec.id,
      family: r.family,
      text: r.text,
      glyphIds: r.glyphs.map((g) => g.id),
      cellAdvances: r.cellAdvances,
      starts: r.starts,
      secondStart: r.starts[1] ?? null,
      advanceWidth: r.advanceWidth,
      removed: r.removed,
    }));
    console.log('PREVIEW_METRICS ' + JSON.stringify({ cases: metrics }));
    console.log(`wrote preview/out.svg ${sheet.width} ${sheet.height}`);
  });
}

// Run only when executed directly, so test files may import the helpers
// without triggering filesystem writes as a side effect.
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

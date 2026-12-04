// The faint "StickyPie.in" pattern drawn over zoom pictures (products.zoom_url).
// Same drawing as scripts/lib/watermark.mjs — change both together.
export function watermarkSvg(width: number, height: number): string {
  const font = Math.max(18, Math.round(width / 13));
  const cellW = Math.round(font * 8.6);
  const cellH = Math.round(font * 2.6);
  const stroke = Math.max(1, Math.round(font / 26));
  const text = (x: number, y: number) =>
    `<text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${font}" fill="#ffffff" fill-opacity="0.34" stroke="#000000" stroke-opacity="0.2" stroke-width="${stroke}">StickyPie.in</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <defs><pattern id="w" width="${cellW}" height="${cellH}" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
    ${text(Math.round(font * 0.3), Math.round(font * 1.4))}
  </pattern></defs>
  <rect width="100%" height="100%" fill="url(#w)"/>
</svg>`;
}


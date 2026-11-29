import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Resvg } from '@resvg/resvg-js';

export async function buildIcons() {
  await mkdir('assets', { recursive: true });
  // Keep the supplied artwork's transparency; only recolour the mark itself.
  const artwork = (await readFile('assets/logo-source.png')).toString('base64');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="256" height="256" viewBox="0 0 256 256"><defs><filter id="ink" color-interpolation-filters="sRGB"><feFlood flood-color="#E2E5E9"/><feComposite in2="SourceAlpha" operator="in"/></filter></defs><image x="28" y="8" width="200" height="240" preserveAspectRatio="xMidYMid meet" filter="url(#ink)" xlink:href="data:image/png;base64,${artwork}"/></svg>`;
  await writeFile('assets/icon.svg', svg);
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const pngs = sizes.map(size => new Resvg(svg, { fitTo: { mode: 'width', value: size }, font: { loadSystemFonts: false } }).render().asPng());
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((size, i) => {
    const entry = 6 + i * 16;
    header[entry] = size === 256 ? 0 : size; header[entry + 1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1, entry + 4); header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(pngs[i].length, entry + 8); header.writeUInt32LE(offset, entry + 12); offset += pngs[i].length;
  });
  await writeFile('icon.ico', Buffer.concat([header, ...pngs]));
  await writeFile('assets/icon.png', pngs.at(-1));
  await writeFile('assets/tray.png', pngs[sizes.indexOf(32)]);
}

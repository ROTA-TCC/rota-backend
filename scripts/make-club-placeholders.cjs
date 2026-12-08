/* Gera PNGs placeholder de clube sem dependências externas (Node + zlib). */
const { deflateSync } = require('node:zlib');
const { mkdirSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

// CRC32 (PNG)
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function png(width, height, fillRGBA, inner) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1);
    raw[row] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const px = row + 1 + x * 4;
      let [r, g, b, a] = fillRGBA;
      if (inner && inner(x, y, width, height)) [r, g, b, a] = inner.color;
      raw[px] = r; raw[px + 1] = g; raw[px + 2] = b; raw[px + 3] = a;
    }
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

const outDir = resolve(__dirname, '..', 'assets', 'clubs');
mkdirSync(outDir, { recursive: true });

const CARD = [0x18, 0x18, 0x1b, 0xff]; // #18181b
const SCREEN = [0x09, 0x09, 0x0b, 0xff]; // #09090b
const ACCENT = [0xc5, 0xeb, 0x35, 0xff]; // #c5eb35

// Capa: fundo escuro + barra de acento no topo e base.
const cover = png(800, 400, SCREEN, Object.assign((x, y, w, h) => y < h * 0.04 || y > h * 0.96, { color: ACCENT }));
writeFileSync(resolve(outDir, 'default-club-cover.png'), cover);

// Logo: fundo escuro + "passo" em verde-limão (quadrado interno) centralizado.
const logo = png(256, 256, CARD, Object.assign((x, y, w, h) => {
  const m = w * 0.22;
  return x > m && x < w - m && y > h * 0.3 && y < h * 0.7;
}, { color: ACCENT }));
writeFileSync(resolve(outDir, 'default-club-logo.png'), logo);

console.log('Created placeholders in', outDir);

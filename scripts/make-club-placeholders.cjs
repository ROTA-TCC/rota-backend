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

function pngSampled(width, height, sample, supersampling = 4) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  const transparent = [0, 0, 0, 0];

  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1);
    raw[row] = 0; // filter none
    for (let x = 0; x < width; x++) {
      let red = 0;
      let green = 0;
      let blue = 0;
      let alpha = 0;
      const coveredSamples = [];
      const sampleCount = supersampling * supersampling;

      for (let sy = 0; sy < supersampling; sy++) {
        for (let sx = 0; sx < supersampling; sx++) {
          const nx = ((x + (sx + 0.5) / supersampling) / width) * 2 - 1;
          const ny = ((y + (sy + 0.5) / supersampling) / height) * 2 - 1;
          const color = sample(nx, ny);
          const safeColor = color ?? transparent;
          alpha += safeColor[3] ?? 0;
          if ((safeColor[3] ?? 0) > 0) coveredSamples.push(safeColor);
        }
      }

      const px = row + 1 + x * 4;
      if (coveredSamples.length > 0) {
        red = coveredSamples.reduce((sum, color) => sum + color[0], 0) / coveredSamples.length;
        green = coveredSamples.reduce((sum, color) => sum + color[1], 0) / coveredSamples.length;
        blue = coveredSamples.reduce((sum, color) => sum + color[2], 0) / coveredSamples.length;
      }

      raw[px] = Math.round(red);
      raw[px + 1] = Math.round(green);
      raw[px + 2] = Math.round(blue);
      raw[px + 3] = Math.round(alpha / sampleCount);
    }
  }

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function insidePolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersects = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function starPolygon(cx, cy, outerRadius, innerRadius, points = 5, rotation = -Math.PI / 2) {
  const polygon = [];
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = rotation + (i * Math.PI) / points;
    polygon.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  return polygon;
}

// Escudo heráldico profissional com estrela, em coordenadas normalizadas.
const clubShield = [
  [-0.252, -0.330],
  [-0.185, -0.390],
  [-0.075, -0.420],
  [ 0.075, -0.420],
  [ 0.185, -0.390],
  [ 0.252, -0.330],
  [ 0.275,  0.030],
  [ 0.215,  0.190],
  [ 0.000,  0.470],
  [-0.215,  0.190],
  [-0.275,  0.030],
].map(([x, y]) => [x, y + 0.015]);

const clubStar = starPolygon(0, 0.030, 0.105, 0.047);

function insideRoundedSquare(x, y) {
  const inset = 0.055;
  const radius = 0.18;
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const half = 1 - inset;
  if (ax > half || ay > half) return false;
  const innerHalf = half - radius;
  if (ax <= innerHalf || ay <= innerHalf) return true;
  const dx = ax - innerHalf;
  const dy = ay - innerHalf;
  return dx * dx + dy * dy <= radius * radius;
}

function clubLogoSample(x, y) {
  if (!insideRoundedSquare(x, y)) return [0, 0, 0, 0];
  if (insidePolygon(x, y, clubShield)) {
    if (insidePolygon(x, y, clubStar)) return CARD;
    return ACCENT;
  }
  return CARD;
}

const outDir = resolve(__dirname, '..', 'assets', 'clubs');
mkdirSync(outDir, { recursive: true });

const CARD = [0x18, 0x18, 0x1b, 0xff]; // #18181b
const SCREEN = [0x09, 0x09, 0x0b, 0xff]; // #09090b
const ACCENT = [0xc5, 0xeb, 0x35, 0xff]; // #c5eb35

// Capa: fundo escuro + barra de acento no topo e base.
const cover = png(800, 400, SCREEN, Object.assign((x, y, w, h) => y < h * 0.04 || y > h * 0.96, { color: ACCENT }));
writeFileSync(resolve(outDir, 'default-club-cover.png'), cover);

// Logo: brasão profissional — escudo verde com estrela recortada.
// Mantém o mesmo asset padrão; clubes com logo próprio não são afetados.
const logo = pngSampled(256, 256, clubLogoSample);
writeFileSync(resolve(outDir, 'default-club-logo.png'), logo);

console.log('Created placeholders in', outDir);

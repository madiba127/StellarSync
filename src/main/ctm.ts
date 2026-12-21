import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';

/** A decoded triangle mesh. */
export interface Mesh {
  vertices: Float32Array;
  indices: Uint32Array;
}

let ctx: { CTM: { File: new (s: unknown) => { body: Mesh }; Stream: new (d: Uint8Array) => unknown } } | null = null;

/** Decode an OpenCTM file (the format RSI's holo-viewer uses) with the vendored js-openctm decoder. */
export function decodeCtm(data: Uint8Array, vendorDir: string): Mesh {
  if (!ctx) {
    const sandbox: Record<string, unknown> = {};
    vm.createContext(sandbox);
    const src = ['lzma.js', 'ctm.js'].map((f) => fs.readFileSync(path.join(vendorDir, f), 'utf8')).join('\n');
    vm.runInContext(`${src}\nthis.CTM = CTM;`, sandbox);
    ctx = sandbox as never;
  }
  const file = new ctx!.CTM.File(new ctx!.CTM.Stream(data));
  return { vertices: file.body.vertices, indices: file.body.indices };
}

/**
 * Render the mesh as seen from above, nose up, as a white picture whose alpha is the shading.
 * RSI's models are Y-up with the nose towards -Z, so the view looks down -Y with +X to the right.
 * Steep faces (edges, panel lines) are brighter than flat tops, which reads as a hologram once tinted.
 */
export function renderTopDown(mesh: Mesh, size = 512, margin = 16): { width: number; height: number; rgba: Uint8Array } {
  const V = mesh.vertices, I = mesh.indices;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < V.length; i += 3) {
    const x = V[i], z = V[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const scale = (size - 2 * margin) / Math.max(maxX - minX, maxZ - minZ || 1);
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const depth = new Float32Array(size * size).fill(-Infinity);
  const shade = new Float32Array(size * size);
  const px = (x: number) => (x - cx) * scale + size / 2;
  const pz = (z: number) => (z - cz) * scale + size / 2;

  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ax = px(V[a]), ay = pz(V[a + 2]), ah = V[a + 1];
    const bx = px(V[b]), by = pz(V[b + 2]), bh = V[b + 1];
    const cxp = px(V[c]), cy = pz(V[c + 2]), ch = V[c + 1];
    // face normal, for shading
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
    const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const s = 0.45 + 0.55 * (1 - Math.abs(ny / nl));
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cxp - ax);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cxp))), x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cxp)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const qx = x + 0.5, qy = y + 0.5;
        const w0 = ((bx - qx) * (cy - qy) - (by - qy) * (cxp - qx)) / area;
        const w1 = ((cxp - qx) * (ay - qy) - (cy - qy) * (ax - qx)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const h = w0 * ah + w1 * bh + w2 * ch;
        const k = y * size + x;
        if (h > depth[k]) { depth[k] = h; shade[k] = s; }
      }
    }
  }

  // Height of each pixel, 0 (lowest) to 1 (highest), so raised parts read a little brighter.
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < depth.length; k++) if (depth[k] > -Infinity) { if (depth[k] < lo) lo = depth[k]; if (depth[k] > hi) hi = depth[k]; }
  const span = hi - lo || 1;
  const rgba = new Uint8Array(size * size * 4);
  for (let k = 0; k < depth.length; k++) {
    if (depth[k] === -Infinity) continue;
    // outline: a covered pixel next to an empty one
    const x = k % size, y = (k / size) | 0;
    const edge = x === 0 || y === 0 || x === size - 1 || y === size - 1 ||
      depth[k - 1] === -Infinity || depth[k + 1] === -Infinity || depth[k - size] === -Infinity || depth[k + size] === -Infinity;
    const lum = edge ? 1 : Math.min(1, shade[k] * (0.75 + 0.25 * ((depth[k] - lo) / span)));
    rgba.set([255, 255, 255, Math.round(lum * 255)], k * 4);
  }
  return { width: size, height: size, rgba };
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Minimal RGBA PNG encoder. */
export function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Build-time LQIP (blur-up) helper: returns a tiny inline placeholder for a
// local image under public/. Never throws: remote / missing / unreadable -> null.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const publicDir = path.join(root, 'public');
const cacheDir = path.join(root, 'node_modules', '.cache', 'awc-lqip');
const cacheFile = path.join(cacheDir, 'lqip-v1.json');

let disk: Record<string, string> | null = null;
let dirty = false;
const mem = new Map<string, string | null>();

function loadDisk() {
  if (disk) return disk;
  try { disk = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch { disk = {}; }
  return disk!;
}

function flush() {
  if (!dirty) return;
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify(disk));
    dirty = false;
  } catch { /* cache is optional */ }
}
process.on('exit', flush);

/** CSS value for background-image, or null. */
export async function lqip(src?: string | null): Promise<string | null> {
  if (!src || typeof src !== 'string' || !src.startsWith('/') || src.startsWith('//')) return null;
  if (mem.has(src)) return mem.get(src)!;
  let out: string | null = null;
  try {
    const clean = decodeURIComponent(src.split('?')[0].split('#')[0]);
    const file = path.normalize(path.join(publicDir, clean));
    if (file.startsWith(publicDir + path.sep) && /\.(jpe?g|png|webp|avif|gif)$/i.test(file) && fs.existsSync(file)) {
      const st = fs.statSync(file);
      const key = `${clean}|${st.size}|${Math.floor(st.mtimeMs)}`;
      const d = loadDisk();
      if (d[key]) out = d[key];
      else {
        const buf = await sharp(file, { failOn: 'none' })
          .rotate()
          .resize({ width: 20, height: 20, fit: 'inside' })
          .flatten({ background: '#1a0a12' })
          .jpeg({ quality: 40, mozjpeg: true })
          .toBuffer();
        out = `url(data:image/jpeg;base64,${buf.toString('base64')})`;
        d[key] = out; dirty = true;
      }
    }
  } catch { out = null; }
  mem.set(src, out);
  return out;
}

export const lqipStyle = (bg: string) =>
  `background-image:${bg};background-size:cover;background-position:center`;

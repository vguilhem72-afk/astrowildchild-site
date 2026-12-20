// Rehype plugin: adds the blur-up placeholder to local <img> inside Markdown/MDX bodies.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const publicDir = path.join(process.cwd(), 'public');
const cache = new Map();

async function bgFor(src) {
  if (cache.has(src)) return cache.get(src);
  let out = null;
  try {
    const clean = decodeURIComponent(src.split('?')[0].split('#')[0]);
    const file = path.normalize(path.join(publicDir, clean));
    if (file.startsWith(publicDir + path.sep) && /\.(jpe?g|png|webp|avif|gif)$/i.test(file) && fs.existsSync(file)) {
      const buf = await sharp(file, { failOn: 'none' }).rotate()
        .resize({ width: 20, height: 20, fit: 'inside' }).flatten({ background: '#1a0a12' })
        .jpeg({ quality: 40, mozjpeg: true }).toBuffer();
      out = `url(data:image/jpeg;base64,${buf.toString('base64')})`;
    }
  } catch { out = null; }
  cache.set(src, out);
  return out;
}

export default function rehypeLqip() {
  return async (tree) => {
    const nodes = [];
    const raws = [];
    const walk = (n) => {
      if (n.type === 'element' && n.tagName === 'img') nodes.push(n);
      if (n.type === 'raw' && typeof n.value === 'string' && /<img\b/i.test(n.value)) raws.push(n);
      (n.children || []).forEach(walk);
    };
    walk(tree);
    // Raw HTML <img> (WordPress-imported posts): patch the tag text.
    for (const n of raws) {
      const re = /<img\b[^>]*>/gi;
      const tags = n.value.match(re) || [];
      for (const tag of tags) {
        const m = tag.match(/\bsrc="(\/[^"/][^"]*)"/i);
        if (!m || /\bdata-lqip\b/.test(tag)) continue;
        const bg = await bgFor(m[1].replace(/&amp;/g, '&'));
        if (!bg) continue;
        const css = `background-image:${bg};background-size:cover;background-position:center`;
        let t;
        if (/\bstyle="/i.test(tag)) t = tag.replace(/\bstyle="([^"]*)"/i, (_, v) => `style="${v.replace(/;?\s*$/, ';')}${css}"`);
        else t = tag.replace(/<img\b/i, `<img style="${css}"`);
        t = t.replace(/<img\b/i, '<img data-lqip');
        n.value = n.value.replace(tag, t);
      }
    }
    for (const n of nodes) {
      const src = n.properties?.src;
      if (typeof src !== 'string' || !src.startsWith('/') || src.startsWith('//')) continue;
      const bg = await bgFor(src);
      if (!bg) continue;
      const old = n.properties.style ? String(n.properties.style).replace(/;?\s*$/, ';') : '';
      n.properties.style = `${old}background-image:${bg};background-size:cover;background-position:center`;
      n.properties['data-lqip'] = '';
    }
  };
}

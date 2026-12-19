// 构建 GitHub Pages 静态前端：client/ + shared/ -> docs/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const d = new Date(Date.now() + 8 * 3600 * 1000); // 以 UTC+8 显示
const now = new Date();
const pad = n => String(n).padStart(2, '0');
const label = `v1.16.2 · ${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;

function copyDir(src, dst, transform) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), t = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, t, transform);
    else {
      let buf = fs.readFileSync(s);
      if (transform && /\.(js|html|css)$/.test(e.name)) buf = Buffer.from(transform(buf.toString('utf8'), e.name));
      fs.writeFileSync(t, buf);
    }
  }
}
// client 位于站点根目录：把 '../shared/' 改写为 './shared/'
copyDir(path.join(ROOT, 'client'), OUT, (txt, name) => {
  let out = txt.replace(/(['"])\.\.\/shared\//g, '$1./shared/');
  if (name === 'index.html') out = out.replace('__BUILD__', label).replace(/(\.\/(?:main\.js|style\.css))/g, `$1?v=${Date.now().toString(36)}`);
  return out;
});
copyDir(path.join(ROOT, 'shared'), path.join(OUT, 'shared'));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
fs.writeFileSync(path.join(OUT, 'version.json'), JSON.stringify({ build: label, time: now.toISOString() }) + '\n');
console.log('built docs/ ->', label);

// Uploads every photo in media-library/ to R2 as orig/<id> (the studio resize pipeline makes
// the variants on first view). Run in the repo folder after `npx wrangler login`:
//   node scripts/upload-library.mjs            (to the live bucket)
//   node scripts/upload-library.mjs --local    (to the local dev bucket)
//   node scripts/upload-library.mjs --only dk  (only files whose name starts with "dk": the v2 photos)
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const local = process.argv.includes('--local');
const manifest = JSON.parse(readFileSync('media-library/manifest.json', 'utf8'));
const libId = (name) => 'lib-' + name.toLowerCase().replace(/\.jpe?g$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const oi = process.argv.indexOf('--only');
const only = oi > 0 ? process.argv[oi + 1] : '';
let n = 0;
for (const f of manifest.files) {
  if (only && !f.name.startsWith(only)) continue;
  const key = `ditl-media/orig/${libId(f.name)}`;
  execFileSync(npx, ['wrangler', 'r2', 'object', 'put', key, '--file', `"media-library/${f.name}"`, '--content-type', 'image/jpeg', local ? '--local' : '--remote'], { stdio: 'inherit', shell: process.platform === 'win32' });
  n++;
}
console.log(`uploaded ${n} photos`);

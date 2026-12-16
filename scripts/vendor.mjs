// Copies/minifies the runtime dependencies into public/vendor (served as static assets).
// Run in the repo folder after npm install: node scripts/vendor.mjs
import { copyFileSync, mkdirSync } from 'node:fs';
import { buildSync } from 'esbuild';
mkdirSync('public/vendor', { recursive: true });
buildSync({ entryPoints: ['node_modules/qrcode-generator/dist/qrcode.mjs'], outfile: 'public/vendor/qrcode.mjs', minify: true, format: 'esm' });
buildSync({ entryPoints: ['node_modules/jsqr/dist/jsQR.js'], outfile: 'public/vendor/jsqr.js', minify: true, format: 'iife', globalName: 'jsQRModule', footer: { js: 'window.jsQR=jsQRModule.default||jsQRModule;' } });
buildSync({ entryPoints: ['scripts/phone-entry.mjs'], outfile: 'public/vendor/phone.mjs', bundle: true, minify: true, format: 'esm', legalComments: 'none' });
copyFileSync('node_modules/gsap/dist/gsap.min.js', 'public/vendor/gsap.min.js');
copyFileSync('node_modules/gsap/dist/ScrollTrigger.min.js', 'public/vendor/ScrollTrigger.min.js');
copyFileSync('node_modules/lenis/dist/lenis.min.js', 'public/vendor/lenis.min.js');
// TGBTG piece pages: GSAP plugins (free since GSAP 3.13)
for (const p of ['SplitText', 'Flip', 'Draggable', 'MotionPathPlugin', 'CustomEase']) copyFileSync(`node_modules/gsap/dist/${p}.min.js`, `public/vendor/${p}.min.js`);
console.log('vendored');

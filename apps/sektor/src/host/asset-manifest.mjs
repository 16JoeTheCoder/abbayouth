// Lists the site's shipped images for the Media tab. Run after adding or removing files in host/public/assets:
//   node apps/sektor/src/host/asset-manifest.mjs
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("./public", import.meta.url));
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const files = walk(join(root, "assets"))
  .filter((path) => /\.(webp|jpe?g|png|svg)$/i.test(path))
  .map((path) => ({ path: relative(root, path).split("\\").join("/"), bytes: statSync(path).size }))
  .sort((a, b) => a.path.localeCompare(b.path));
writeFileSync(new URL("./abbayouth-assets.json", import.meta.url), JSON.stringify(files, null, 1) + "\n");
console.log(`${files.length} files`);

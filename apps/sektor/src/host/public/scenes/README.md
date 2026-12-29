# Custom drop scenes (contract only, none built yet)

A scene is an optional custom animation for one drop. It lives at `public/scenes/<scene-name>/index.js` and is added through the repo (never the studio).

```js
// public/scenes/<scene-name>/index.js
export async function mount(el, drop) {
  // el: the left "product view" element of the drop page. Empty it and draw your scene.
  // drop: the public drop data (name, copy, products, images: { slot: { id, alt } }).
  // Use /img/<id>/<width>.webp for images (480, 960, 1600, 2400).
}
export function destroy() {
  // stop timers, kill GSAP tweens, remove listeners
}
```

Rules
- If `mount` throws (or the file is missing), the page silently falls back to the drop's template.
- Use only GSAP from `/vendor/gsap.min.js` (already loaded on drop pages) and plain DOM. No other libraries.
- Animate transform, opacity and filter only. Respect `prefers-reduced-motion`.
- To switch a drop to its scene, set the drop's `scene` column in D1 to `<scene-name>` (it is kept when the studio saves the drop).

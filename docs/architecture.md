# Architecture

`dsh-lumina` is a client-only Cordis plugin. `index.js` is the host entry, `cordis.patch.yml` registers the bundle, and the generated `client.js` uses DSH’s module loader and host-provided React.

- `src/buffer.js`: asynchronous presentation queue, reversible per-text-node source access and incremental-write compatibility; progressive structural visibility for rules and tables.
- `src/core.js`: validated settings, Unicode-aware streaming timelines and backlog limits.
- `src/engine.js`: temporary Range highlights and inert text overlays for streaming prose, thinking and body code. Independent code owners retain progress through syntax-highlighter remounts. Markdown and original text nodes stay intact.
- `src/rich.js`: native visual effects for tools, formulas, visual assets and fallback code; body code is delegated to the glyph engine even after the model finishes. Native syntax colors and layout remain intact.
- `src/scroll.js`: coarse mouse-wheel easing, with native handling for fine touchpad input and nested scrollers.
- `src/follow.js`: smooth streaming tail requests scoped to each conversation scroll element. Reader intent pauses following until manual arrival at the bottom. Disposal restores original element descriptors.
- `src/settings.js`: browser-local settings, presets and validated JSON import.
- `src/ui.js` / `src/ui-css.js`: settings-sidebar page, live preview and responsive controls.

Effects stop on selection, reduced-motion preference, hidden documents, disable and disposal. Animation work is bounded. The plugin does not send network requests or store message contents.

## Verification

`npm test` covers scheduling, DOM preservation, native-rich effects, cleanup, wheel easing and reader ownership. `node scripts/browser-check.mjs` additionally checks real Chromium rendering, import/export, responsiveness and simulated streaming auto-follow. The browser harness supplies the DSH registration boundary; it is not a live-model end-to-end test.

- `images.js`：独立骨架屏图层跟随原生图片，保留图片节点及事件；监听加载／失败／换源／滚动／尺寸变化，遵守正文隐藏标记，CSS 动画不持续占用 JavaScript 帧。

Only response Markdown participates in the output queue. Non-response output is identified through `output-scope.js` semantic selectors and stays live. Punctuation uses normal character spacing; legacy punctuation-pause settings are discarded during normalization.

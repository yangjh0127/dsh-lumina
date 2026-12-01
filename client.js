/* dsh-lumina 0.1.7 | MIT | generated from src/ */
(() => {
  // src/core.js
  var DEFAULTS = Object.freeze({
    enabled: true,
    mode: "glow",
    speed: 90,
    intensity: 65,
    smoothScroll: true,
    scrollDuration: 180,
    smoothFollow: true,
    followDuration: 240,
    rhythmEnabled: true,
    bufferedOutput: true,
    catchUp: 300,
    revealEnabled: true,
    duration: 340,
    offsetY: 3,
    blur: 2,
    easing: "ease-out",
    colorEnabled: true,
    colorMode: "gradient",
    colorA: "#7c8cff",
    colorB: "#c084fc",
    colorC: "#f0a6db",
    colorDuration: 550,
    colorSpread: 12,
    glowEnabled: true,
    glowRadius: 10,
    glowDuration: 600,
    glowStrength: 60
  });
  var STORAGE_KEY = "dsh-lumina.settings.v1";
  var segmenter = new Intl.Segmenter(void 0, { granularity: "grapheme" });
  var joinedScript = (text) => /[\p{L}\p{M}]/u.test(text) && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text);
  function visualParts(text) {
    const parts = [];
    for (const value of segmenter.segment(text)) {
      const part = { index: value.index, segment: value.segment, count: 1, joined: joinedScript(value.segment) };
      const previous = parts.at(-1);
      if (part.joined && previous?.joined) {
        previous.segment += part.segment;
        previous.count++;
      } else parts.push(part);
    }
    return parts;
  }
  var clamp = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  function normalizeSettings(input) {
    const value = input && typeof input === "object" ? input : {};
    const result = {
      enabled: typeof value.enabled === "boolean" ? value.enabled : DEFAULTS.enabled,
      mode: ["soft", "glow", "aurora", "custom"].includes(value.mode) ? value.mode : DEFAULTS.mode,
      speed: clamp(value.speed, 30, 180, DEFAULTS.speed),
      intensity: clamp(value.intensity, 0, 100, DEFAULTS.intensity)
    };
    for (const key of ["rhythmEnabled", "revealEnabled", "colorEnabled", "glowEnabled", "smoothScroll", "smoothFollow", "bufferedOutput"]) result[key] = typeof value[key] === "boolean" ? value[key] : DEFAULTS[key];
    for (const [key, min, max] of [
      ["followDuration", 80, 600],
      ["scrollDuration", 80, 400],
      ["catchUp", 100, 1200],
      ["duration", 80, 1200],
      ["offsetY", 0, 16],
      ["blur", 0, 8],
      ["colorDuration", 100, 1600],
      ["colorSpread", 2, 40],
      ["glowRadius", 0, 24],
      ["glowDuration", 100, 1600],
      ["glowStrength", 0, 100]
    ]) result[key] = clamp(value[key], min, max, DEFAULTS[key]);
    result.easing = ["linear", "ease-out", "ease-in-out"].includes(value.easing) ? value.easing : DEFAULTS.easing;
    result.colorMode = ["solid", "gradient", "rainbow"].includes(value.colorMode) ? value.colorMode : DEFAULTS.colorMode;
    for (const key of ["colorA", "colorB", "colorC"]) result[key] = typeof value[key] === "string" && /^#[0-9a-f]{6}$/i.test(value[key]) ? value[key] : DEFAULTS[key];
    return result;
  }
  function createTimeline() {
    return { text: null, lastBoundary: 0, nextAt: 0, glyphs: [] };
  }
  function settle(state) {
    state.glyphs = [];
    state.nextAt = 0;
  }
  function activeGlyphs(state, now) {
    state.glyphs = state.glyphs.filter((glyph) => now < glyph.at + glyph.duration);
    return state.glyphs;
  }
  function appendText(state, text, now, settings) {
    if (state.text === text) return;
    if (state.text === null || !text.startsWith(state.text)) {
      state.text = text;
      state.lastBoundary = 0;
      for (const part of visualParts(text)) state.lastBoundary = part.index;
      settle(state);
      return;
    }
    const previousLength = state.text.length;
    const offset = state.lastBoundary;
    const parts = visualParts(text.slice(offset));
    const added = parts.filter((part) => offset + part.index + part.segment.length > previousLength);
    activeGlyphs(state, now);
    const runStart = added[0] ? offset + added[0].index : previousLength;
    const previousRun = state.glyphs.find((glyph) => glyph.start === runStart) ?? state.glyphs.find((glyph) => glyph.start > runStart && glyph.end === previousLength);
    const start = previousRun?.start ?? Math.max(runStart, previousLength);
    state.glyphs = state.glyphs.filter((glyph) => glyph.end <= start);
    const spacing = settings.rhythmEnabled ? 1e3 / settings.speed : 0;
    let cursor = settings.rhythmEnabled ? Math.max(now, state.nextAt) : now;
    const duration = Math.max(settings.revealEnabled ? settings.duration : 0, settings.colorEnabled ? settings.colorDuration : 0, settings.glowEnabled ? settings.glowDuration : 0);
    for (const part of added) {
      const extending = part.joined && offset + part.index < previousLength;
      const end = offset + part.index + part.segment.length;
      if (extending && previousRun) {
        previousRun.text = part.segment.slice(previousRun.start - offset - part.index);
        previousRun.end = end;
        state.glyphs.push(previousRun);
      } else {
        const start2 = extending && part.count > 1 ? previousLength : offset + part.index;
        state.glyphs.push({ text: part.segment.slice(start2 - offset - part.index), start: start2, end, at: cursor, duration });
      }
      const count = extending ? [...segmenter.segment(part.segment.slice(previousLength - offset - part.index))].length : part.count;
      cursor += spacing * count;
    }
    const future = state.glyphs.filter((glyph) => glyph.at > now);
    const last = future.at(-1)?.at ?? now;
    if (last > now + settings.catchUp) for (const glyph of future) glyph.at = now + (glyph.at - now) * settings.catchUp / (last - now);
    state.nextAt = Math.min(cursor, now + settings.catchUp + spacing);
    state.text = text;
    state.lastBoundary = parts.length ? offset + parts.at(-1).index : 0;
  }

  // src/images.js
  var SCOPE = '[data-chat-flow],[data-streaming="true"],[data-lumina-buffering]';
  var HIDDEN = "[hidden],[data-lumina-queued],[data-lumina-cell-queued]";
  function attachImageSkeletons(doc, options = {}) {
    const win = doc.defaultView, images = /* @__PURE__ */ new Map();
    let config = normalizeSettings(options.settings), frame = 0, disposed = false;
    const style = doc.createElement("style");
    style.textContent = `[data-lumina-image-loading]{color:transparent!important}[data-lumina-image-unsized]{width:240px;max-width:100%;height:144px;object-fit:contain}.lumina-image-layer{position:fixed;inset:0;pointer-events:none;z-index:8;overflow:hidden;contain:strict}.lumina-image-skeleton{position:absolute;overflow:hidden;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#7c8294) 14%,var(--dsw-alias-bg-base,#f5f6fa));contain:strict}.lumina-image-skeleton::after{content:'';position:absolute;inset:0;transform:translateX(-100%);background:linear-gradient(100deg,transparent 15%,color-mix(in srgb,var(--dsw-alias-bg-base,#fff) 70%,transparent) 50%,transparent 85%);animation:lumina-image-shimmer 1.5s ease-in-out infinite}.lumina-image-skeleton[data-state=error]{display:grid;place-items:center;font:12px/1.5 sans-serif;color:var(--dsw-alias-label-secondary,#777)}.lumina-image-skeleton[data-state=error]::after{display:none}@keyframes lumina-image-shimmer{to{transform:translateX(100%)}}@media(prefers-reduced-motion:reduce){.lumina-image-skeleton::after{animation:none;transform:none}}`;
    doc.head.append(style);
    const layer = doc.createElement("div");
    layer.className = "lumina-image-layer";
    layer.dataset.luminaLayer = "images";
    layer.setAttribute("aria-hidden", "true");
    doc.body.append(layer);
    const resize = win.ResizeObserver ? new win.ResizeObserver(() => schedule()) : null;
    function remove(img) {
      const state = images.get(img);
      if (!state) return;
      state.overlay.remove();
      images.delete(img);
      resize?.unobserve(img);
      img.removeAttribute("data-lumina-image-loading");
      img.removeAttribute("data-lumina-image-unsized");
      if (!images.size && frame) {
        win.cancelAnimationFrame(frame);
        frame = 0;
      }
    }
    function track(img, reset = false) {
      if (disposed || !config.enabled || !img.isConnected || !img.closest(SCOPE) || !img.getAttribute("src") && !img.getAttribute("srcset") && !img.currentSrc && !img.closest("picture")?.querySelector("source[srcset]")) {
        remove(img);
        return;
      }
      if (img.complete && img.naturalWidth > 0) {
        remove(img);
        return;
      }
      let state = images.get(img);
      if (!state) {
        const overlay = doc.createElement("div");
        overlay.className = "lumina-image-skeleton";
        overlay.dataset.luminaImageSkeleton = "";
        overlay.style.display = "none";
        layer.append(overlay);
        state = { overlay, error: img.complete && img.naturalWidth === 0 };
        images.set(img, state);
        resize?.observe(img);
      }
      if (reset) state.error = false;
      img.setAttribute("data-lumina-image-loading", "");
      schedule();
    }
    function scan(node) {
      if (node.nodeType !== 1 || node.closest("[data-lumina-layer]")) return;
      if (node.matches("img")) track(node);
      for (const img of node.querySelectorAll("img")) track(img);
    }
    function schedule() {
      if (disposed || frame || doc.hidden || !images.size) return;
      frame = win.requestAnimationFrame(paint);
    }
    function paint() {
      frame = 0;
      for (const [img, state] of images) {
        if (!img.isConnected || !img.closest(SCOPE) || img.complete && img.naturalWidth > 0) {
          remove(img);
          continue;
        }
        const overlay = state.overlay;
        if (img.closest(HIDDEN)) {
          overlay.style.display = "none";
          continue;
        }
        let rect = img.getBoundingClientRect(), css = win.getComputedStyle(img);
        if (css.display === "none" || css.visibility === "hidden" || Number(css.opacity || 1) === 0) {
          overlay.style.display = "none";
          continue;
        }
        if (!img.hasAttribute("width") && !img.hasAttribute("height") && !img.style.width && !img.style.height && (rect.width < 32 || rect.height < 32) && !img.hasAttribute("data-lumina-image-unsized")) {
          img.setAttribute("data-lumina-image-unsized", "");
          rect = img.getBoundingClientRect();
        }
        let left = Math.max(0, rect.left), top = Math.max(0, rect.top), right = Math.min(win.innerWidth, rect.right), bottom = Math.min(win.innerHeight, rect.bottom);
        for (let parent = img.parentElement; parent && parent !== doc.body; parent = parent.parentElement) {
          const computed = win.getComputedStyle(parent);
          if (computed.display === "none" || computed.visibility === "hidden" || Number(computed.opacity || 1) === 0) {
            right = left;
            break;
          }
          if (/auto|scroll|hidden|clip/.test(computed.overflow + computed.overflowX + computed.overflowY)) {
            const bounds = parent.getBoundingClientRect();
            left = Math.max(left, bounds.left);
            top = Math.max(top, bounds.top);
            right = Math.min(right, bounds.right);
            bottom = Math.min(bottom, bounds.bottom);
          }
        }
        overlay.dataset.state = state.error ? "error" : "loading";
        overlay.textContent = state.error ? "\u56FE\u7247\u52A0\u8F7D\u5931\u8D25" : "";
        Object.assign(overlay.style, { display: right > left && bottom > top ? state.error ? "grid" : "block" : "none", left: `${left}px`, top: `${top}px`, width: `${Math.max(0, right - left)}px`, height: `${Math.max(0, bottom - top)}px` });
      }
    }
    const observer = new win.MutationObserver((records) => {
      for (const record of records) {
        const element = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (element?.closest("[data-lumina-layer]")) continue;
        if (record.type === "attributes") {
          if (element.matches("img") && ["src", "srcset", "sizes"].includes(record.attributeName)) track(element, true);
          else if (element.matches("source") && element.closest("picture")) for (const img of element.closest("picture").querySelectorAll("img")) track(img, true);
          else schedule();
        } else {
          for (const node of record.addedNodes) scan(node);
          if (element?.matches("picture")) for (const img of element.querySelectorAll("img")) track(img, true);
        }
      }
      for (const img of images.keys()) if (!img.isConnected) remove(img);
    });
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcset", "sizes", "class", "hidden", "data-lumina-queued", "data-lumina-cell-queued"] });
    const loaded = (event) => {
      if (event.target?.matches?.("img")) {
        if (event.target.naturalWidth > 0) remove(event.target);
        else track(event.target);
      }
    }, failed = (event) => {
      const img = event.target;
      if (!img?.matches?.("img")) return;
      track(img);
      const state = images.get(img);
      if (state) {
        state.error = true;
        schedule();
      }
    }, visibility = () => {
      if (doc.hidden) {
        if (frame) win.cancelAnimationFrame(frame);
        frame = 0;
        layer.style.display = "none";
      } else {
        layer.style.display = "";
        schedule();
      }
    };
    doc.addEventListener("load", loaded, true);
    doc.addEventListener("error", failed, true);
    doc.addEventListener("scroll", schedule, { capture: true, passive: true });
    doc.addEventListener("visibilitychange", visibility);
    win.addEventListener("resize", refresh, { passive: true });
    function refresh() {
      if (config.enabled) scan(doc.body);
      schedule();
    }
    scan(doc.body);
    return { configure(value) {
      config = normalizeSettings(value);
      if (!config.enabled) for (const img of [...images.keys()]) remove(img);
      else scan(doc.body);
    }, dispose() {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      resize?.disconnect();
      if (frame) win.cancelAnimationFrame(frame);
      frame = 0;
      for (const img of [...images.keys()]) remove(img);
      layer.remove();
      style.remove();
      doc.removeEventListener("load", loaded, true);
      doc.removeEventListener("error", failed, true);
      doc.removeEventListener("scroll", schedule, true);
      doc.removeEventListener("visibilitychange", visibility);
      win.removeEventListener("resize", refresh);
    } };
  }

  // src/output-scope.js
  var TOOL = "[data-chat-call-id],[data-tool],.ztWv_q_callRow";
  var AUXILIARY = '[data-chat-flow-kind="command"],[data-chat-flow-kind="manual-compaction"],[data-chat-flow-kind="context"],[data-chat-flow-kind="compaction"],[data-chat-flow-kind="turn-error"],[data-chat-flow-kind="turn-max-tokens"],[data-chat-flow-kind="unknown"],[data-process-activity],[data-context-summary],[data-generation-continuation]';
  var REALTIME_OBJECT = TOOL + "," + AUXILIARY;
  var NON_BODY = REALTIME_OBJECT + ',[data-variant="think"],[data-chat-group-part="reasoning"],[data-turn-process-inline],.lcKema_summary,[data-markdown-variant="compact"]';
  var isResponseBody = (element) => Boolean(element?.closest('[class*="markdown"],[data-markdown-variant="default"]')) && !element.closest(NON_BODY);

  // src/buffer.js
  var ROOT = '[data-streaming="true"],[data-lumina-buffering]';
  var SKIP = NON_BODY + ',script,style,template,textarea,input,select,[contenteditable="true"],[data-lumina-layer],[data-lumina-buffer-ui]';
  var ATOMIC = "hr,img,svg,canvas,video,audio,iframe,object,embed,math,mjx-container,.katex";
  var META = "[data-code-block-banner],[data-text-interaction-exclude]";
  var MARKDOWN = '[class*="markdown"],[data-markdown-variant="default"]';
  var body = (element) => isResponseBody(element) && !element.closest(SKIP);
  var segmenter2 = new Intl.Segmenter(void 0, { granularity: "grapheme" });
  function attachOutputBuffer(doc, options = {}) {
    const win = doc.defaultView, now = options.now ?? (() => win.performance.now()), roots = /* @__PURE__ */ new Map();
    let config = normalizeSettings(options.settings), frame = 0, disposed = false;
    const dataDescriptor = Object.getOwnPropertyDescriptor(win.CharacterData.prototype, "data"), read = (node) => dataDescriptor.get.call(node), write = (node, value) => dataDescriptor.set.call(node, value);
    const patches = /* @__PURE__ */ new Map();
    function unpatch(node) {
      const values = patches.get(node);
      if (!values) return;
      for (const [key, descriptor] of values) {
        if (descriptor) Object.defineProperty(node, key, descriptor);
        else delete node[key];
      }
      patches.delete(node);
    }
    function patch(state, node) {
      if (patches.has(node)) return;
      const values = /* @__PURE__ */ new Map(), get = () => state.nodes.get(node)?.source ?? read(node), set = (value) => {
        const entry = state.nodes.get(node);
        if (entry) entry.source = String(value);
        write(node, String(value));
      };
      for (const key of ["data", "nodeValue", "textContent"]) {
        const descriptor = Object.getOwnPropertyDescriptor(node, key);
        if (descriptor) continue;
        try {
          Object.defineProperty(node, key, { configurable: true, get, set });
          values.set(key, descriptor);
        } catch {
        }
      }
      if (!Object.hasOwn(node, "length")) try {
        Object.defineProperty(node, "length", { configurable: true, get: () => get().length });
        values.set("length", void 0);
      } catch {
      }
      for (const name of ["appendData", "insertData", "deleteData", "replaceData", "substringData"]) {
        const descriptor = Object.getOwnPropertyDescriptor(node, name);
        if (descriptor) continue;
        const native = node[name];
        try {
          Object.defineProperty(node, name, { configurable: true, writable: true, value: function(...args) {
            const copy = doc.createTextNode(get()), result = native.apply(copy, args);
            if (name !== "substringData") set(read(copy));
            return result;
          } });
          values.set(name, descriptor);
        } catch {
        }
      }
      patches.set(node, values);
    }
    const style = doc.createElement("style");
    style.textContent = "[data-lumina-queued]{display:none!important}[data-lumina-cell-queued]{visibility:hidden!important}";
    doc.head.append(style);
    const enabled = () => config.enabled && config.rhythmEnabled && config.bufferedOutput;
    function pending(state) {
      return state.index < state.boundaries.length;
    }
    function render(state, full = false) {
      if (!full) {
        while (state.renderCursor < state.entries.length) {
          const entry = state.entries[state.renderCursor];
          if (entry.start >= state.visible) break;
          const value = entry.source.slice(0, Math.max(0, state.visible - entry.start));
          if (read(entry.node) !== value) write(entry.node, value);
          entry.rendered = value;
          if (entry.end <= state.visible) state.renderCursor++;
          else break;
        }
        while (state.blockCursor < state.waitingBlocks.length && (state.visible >= state.source.length || state.waitingBlocks[state.blockCursor].start < state.visible)) revealBlock(state.waitingBlocks[state.blockCursor++].element);
        return;
      }
      state.renderCursor = 0;
      state.waitingBlocks = [];
      state.blockCursor = 0;
      for (const entry of state.entries) {
        const value = entry.source.slice(0, Math.max(0, state.visible - entry.start));
        if (read(entry.node) !== value) write(entry.node, value);
        entry.rendered = value;
      }
      while (state.renderCursor < state.entries.length && state.entries[state.renderCursor].end <= state.visible) state.renderCursor++;
      for (const [element, bounds] of state.blocks) {
        const waiting = state.visible < state.source.length && bounds.start >= state.visible;
        const key = element.matches("td,th") ? "data-lumina-cell-queued" : "data-lumina-queued";
        if (waiting !== element.hasAttribute(key)) element.toggleAttribute(key, waiting);
        if (waiting) state.waitingBlocks.push({ element, start: bounds.start });
      }
      state.waitingBlocks.sort((a, b) => a.start - b.start);
    }
    function revealBlock(element) {
      element.removeAttribute("data-lumina-queued");
      element.removeAttribute("data-lumina-cell-queued");
    }
    function restore(state) {
      for (const entry of state.entries) if (read(entry.node) === entry.rendered) {
        write(entry.node, entry.source);
        entry.rendered = entry.source;
      }
      for (const element of state.blocks.keys()) revealBlock(element);
      for (const entry of state.entries) unpatch(entry.node);
      state.root.removeAttribute("data-lumina-buffering");
      win.clearTimeout(state.timer);
      state.timer = 0;
      state.visible = state.source.length;
      state.index = state.boundaries.length;
      state.credit = 0;
    }
    function cleanup(state) {
      restore(state);
      roots.delete(state.root);
    }
    function snapshot(state, baseline = false) {
      const entries = [], nodes = /* @__PURE__ */ new Map(), blocks = /* @__PURE__ */ new Map(), walker = doc.createTreeWalker(state.root, 5, { acceptNode(node2) {
        if (node2.nodeType === 1 && node2.matches(ROOT) && node2 !== state.root) return 2;
        const element = node2.nodeType === 1 ? node2 : node2.parentElement;
        if (element?.closest(SKIP + "," + META) || element?.parentElement?.closest(ATOMIC)) return 2;
        return 1;
      } });
      const mixed = /* @__PURE__ */ new Set();
      for (const live of state.root.querySelectorAll(NON_BODY)) for (let parent = live.parentElement; parent && parent !== state.root; parent = parent.parentElement) mixed.add(parent);
      let node, source = "";
      while (node = walker.nextNode()) {
        if (node.nodeType === 1) {
          if (!body(node)) continue;
          if (!node.matches(MARKDOWN) && !mixed.has(node)) blocks.set(node, { start: source.length, end: source.length });
          if (node.matches(ATOMIC)) {
            blocks.set(node, { start: source.length, end: source.length + 1 });
            source += "\uFFFC";
          }
          continue;
        }
        if (!read(node) && !state.nodes.has(node) || !body(node.parentElement) || node.parentElement?.closest("button")) continue;
        const previous = state.nodes.get(node);
        const value = previous && read(node) === previous.rendered ? previous.source : read(node);
        const entry = { node, source: value, rendered: read(node), start: source.length, end: source.length + value.length };
        entries.push(entry);
        nodes.set(node, entry);
        source += value;
      }
      for (const element of state.blocks.keys()) if (!blocks.has(element)) revealBlock(element);
      for (const [node2, entry] of state.nodes) if (!nodes.has(node2)) {
        if (read(node2) === entry.rendered) write(node2, entry.source);
        unpatch(node2);
      }
      const old = state.source, wasPending = pending(state), appending = source.startsWith(old);
      if (source !== old) {
        let start = 0;
        if (appending && old.length) {
          start = state.lastBoundary;
          state.boundaries.pop();
        } else state.boundaries = [];
        for (const part of segmenter2.segment(source.slice(start))) {
          state.lastBoundary = start + part.index;
          state.boundaries.push(start + part.index + part.segment.length);
        }
        if (!appending) {
          let common = 0;
          while (common < Math.min(old.length, source.length) && old[common] === source[common]) common++;
          state.visible = Math.min(state.visible, common);
        }
      }
      state.source = source;
      state.entries = entries;
      state.nodes = nodes;
      state.blocks = blocks;
      if (enabled() && !state.bypass) for (const entry of entries) patch(state, entry.node);
      if (baseline || state.bypass || !enabled()) {
        state.visible = source.length;
        state.index = state.boundaries.length;
        render(state, true);
        return;
      }
      let lo = 0, hi = state.boundaries.length;
      while (lo < hi) {
        const mid = lo + hi >>> 1;
        if (state.boundaries[mid] <= state.visible) lo = mid + 1;
        else hi = mid;
      }
      state.index = lo;
      state.visible = lo ? state.boundaries[lo - 1] : 0;
      if (pending(state)) {
        win.clearTimeout(state.timer);
        state.timer = 0;
        state.root.setAttribute("data-lumina-buffering", "");
        if (!wasPending) {
          state.last = now();
          state.credit = 0;
        }
      }
      render(state, true);
    }
    function discover(root, baseline = false) {
      if (!root.isConnected || root.closest(SKIP)) return;
      if (roots.has(root)) {
        snapshot(roots.get(root));
        return;
      }
      const state = { root, source: "", entries: [], nodes: /* @__PURE__ */ new Map(), blocks: /* @__PURE__ */ new Map(), boundaries: [], lastBoundary: 0, visible: 0, index: 0, credit: 0, last: now(), lastEmit: 0, timer: 0, bypass: false };
      roots.set(root, state);
      snapshot(state, baseline);
    }
    function finish(state) {
      if (state.root.matches('[data-streaming="true"]')) {
        win.clearTimeout(state.timer);
        state.timer = 0;
        state.root.removeAttribute("data-lumina-buffering");
        return;
      }
      const tail = Math.max(config.duration, config.colorDuration, config.glowDuration) + 40;
      if (enabled() && !state.bypass && state.lastEmit && now() - state.lastEmit < tail) state.root.setAttribute("data-lumina-buffering", "");
      if (!state.timer) state.timer = win.setTimeout(() => cleanup(state), tail);
    }
    function schedule() {
      if (disposed || frame || doc.hidden || !doc.getSelection()?.isCollapsed) return;
      for (const state of roots.values()) if (pending(state) && !state.bypass) {
        frame = win.requestAnimationFrame(tick);
        break;
      }
    }
    function tick() {
      frame = 0;
      if (disposed || doc.hidden) return;
      const time = now();
      for (const state of [...roots.values()]) {
        if (!state.root.isConnected) {
          cleanup(state);
          continue;
        }
        if (!pending(state) || state.bypass) {
          finish(state);
          continue;
        }
        const elapsed = Math.max(0, Math.min(100, time - state.last));
        state.last = time;
        state.credit += elapsed * config.speed / 1e3;
        let changed = false;
        while (state.credit >= 1 && pending(state)) {
          state.visible = state.boundaries[state.index++];
          state.credit -= 1;
          changed = true;
        }
        if (changed) {
          state.lastEmit = time;
          render(state);
        }
        if (!pending(state)) {
          state.credit = 0;
          finish(state);
        }
      }
      schedule();
    }
    function flush() {
      for (const state of roots.values()) {
        state.bypass = true;
        restore(state);
      }
      if (frame) win.cancelAnimationFrame(frame);
      frame = 0;
    }
    const observer = new win.MutationObserver((records) => {
      if (disposed) return;
      const affected = /* @__PURE__ */ new Set(), added = /* @__PURE__ */ new Set();
      for (const record of records) {
        const parent = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (parent?.closest(SKIP)) continue;
        if (record.type === "characterData") {
          const root2 = parent?.closest(ROOT), state = roots.get(root2), entry = state?.nodes.get(record.target);
          if (entry && read(record.target) === entry.rendered) continue;
        }
        const root = parent?.closest(ROOT);
        if (root) affected.add(root);
        if (record.type === "attributes" && roots.has(record.target)) affected.add(record.target);
        for (const node of record.addedNodes ?? []) {
          if (node.nodeType !== 1 || node.closest(SKIP)) continue;
          if (node.matches('[data-streaming="true"]')) added.add(node);
          for (const child of node.querySelectorAll('[data-streaming="true"]')) added.add(child);
        }
      }
      for (const root of added) discover(root);
      for (const root of affected) {
        if (roots.has(root)) snapshot(roots.get(root));
        else if (root.matches('[data-streaming="true"]')) discover(root);
      }
      for (const state of [...roots.values()]) if (!state.root.isConnected) cleanup(state);
      else if (!pending(state)) finish(state);
      schedule();
    });
    for (const root of doc.querySelectorAll('[data-streaming="true"]')) discover(root, true);
    observer.observe(doc.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["data-streaming"] });
    const onVisibility = () => {
      if (doc.hidden) {
        if (frame) win.cancelAnimationFrame(frame);
        frame = 0;
      } else {
        for (const state of roots.values()) state.last = now();
        schedule();
      }
    };
    const onSelection = () => {
      if (!doc.getSelection()?.isCollapsed) {
        if (frame) win.cancelAnimationFrame(frame);
        frame = 0;
      } else {
        for (const state of roots.values()) state.last = now();
        schedule();
      }
    };
    doc.addEventListener("selectionchange", onSelection);
    doc.addEventListener("visibilitychange", onVisibility);
    return { flush, configure(value) {
      config = normalizeSettings(value);
      if (!enabled()) flush();
      else schedule();
    }, dispose() {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      flush();
      for (const state of roots.values()) restore(state);
      roots.clear();
      style.remove();
      doc.removeEventListener("selectionchange", onSelection);
      doc.removeEventListener("visibilitychange", onVisibility);
    } };
  }

  // src/follow.js
  function attachSmoothFollow(doc, options = {}) {
    const win = doc.defaultView, now = options.now ?? (() => win.performance.now()), media = win.matchMedia?.("(prefers-reduced-motion: reduce)");
    let config = normalizeSettings(options.settings), disposed = false;
    const states = /* @__PURE__ */ new Map();
    const maximum = (element) => Math.max(0, element.scrollHeight - element.clientHeight);
    function cancel(state) {
      if (state.frame) win.cancelAnimationFrame(state.frame);
      state.frame = 0;
      state.auto = null;
    }
    function enabled() {
      return config.smoothFollow && !doc.hidden && !media?.matches;
    }
    function blocked(state, top) {
      return config.smoothFollow && state.paused && !state.readerWriting && top > state.read() + 1 && top >= maximum(state.element) - 1;
    }
    function tick(state) {
      state.frame = 0;
      if (!state.auto || disposed) return;
      if (!enabled() || state.paused || !state.flow.isConnected) {
        cancel(state);
        return;
      }
      const time = now(), elapsed = Math.min(40, Math.max(1, time - state.auto.time));
      state.auto.time = time;
      state.auto.target = Math.min(maximum(state.element), state.auto.target);
      const gap = state.auto.target - state.read();
      if (gap <= 1) {
        state.write(state.auto.target);
        cancel(state);
        return;
      }
      const step = Math.min(gap, Math.max(1, gap * (1 - Math.exp(-elapsed / (config.followDuration / 4)))));
      state.write(state.read() + step);
      state.frame = win.requestAnimationFrame(() => tick(state));
    }
    function request(state, value) {
      const top = Math.max(0, Math.min(maximum(state.element), Number(value)));
      if (!Number.isFinite(top)) return;
      if (state.readerWriting) {
        cancel(state);
        state.write(top);
        return;
      }
      if (blocked(state, top)) return;
      const difference = top - state.read();
      const following = enabled() && !state.paused && !state.dragging && now() >= state.hold && state.flow.closest("[data-chat-following-tail]") && state.flow.querySelector('[data-streaming="true"],[data-lumina-buffering]');
      if (following && top >= maximum(state.element) - 1 && difference > 0 && difference <= Math.min(400, state.element.clientHeight * 0.9)) {
        if (state.auto) state.auto.target = top;
        else state.auto = { target: top, time: now() };
        if (!state.frame) state.frame = win.requestAnimationFrame(() => tick(state));
      } else {
        if (state.auto && following && Math.abs(top - state.auto.target) <= 1) return;
        cancel(state);
        state.write(top);
      }
    }
    function disconnect(state) {
      cancel(state);
      if (state.patchedTop) {
        if (state.ownTop) Object.defineProperty(state.element, "scrollTop", state.ownTop);
        else delete state.element.scrollTop;
      }
      if (state.patchedTo) {
        if (state.ownTo) Object.defineProperty(state.element, "scrollTo", state.ownTo);
        else delete state.element.scrollTo;
      }
      states.delete(state.element);
    }
    function connect(flow) {
      let element = flow.parentElement;
      while (element && element !== doc.body) {
        if (/auto|scroll/.test(win.getComputedStyle(element).overflowY)) break;
        element = element.parentElement;
      }
      if (!element || element === doc.body || states.get(element)?.flow === flow) return;
      if (states.has(element)) disconnect(states.get(element));
      let proto = element, descriptor;
      while (proto && !descriptor) {
        descriptor = Object.getOwnPropertyDescriptor(proto, "scrollTop");
        proto = Object.getPrototypeOf(proto);
      }
      if (!descriptor?.get || !descriptor?.set) return;
      const state = { element, flow, read: () => descriptor.get.call(element), write: (value) => descriptor.set.call(element, value), auto: null, frame: 0, paused: false, readerWriting: false, mayResume: false, dragging: false, hold: 0, readerUntil: 0, ownTop: Object.getOwnPropertyDescriptor(element, "scrollTop"), ownTo: Object.getOwnPropertyDescriptor(element, "scrollTo") };
      state.top = state.read();
      try {
        Object.defineProperty(element, "scrollTop", { configurable: true, get() {
          return state.auto?.target ?? state.read();
        }, set(value) {
          request(state, value);
        } });
        state.patchedTop = true;
        const originalTo = element.scrollTo;
        if (typeof originalTo === "function") {
          Object.defineProperty(element, "scrollTo", { configurable: true, writable: true, value: function(...args) {
            const value = typeof args[0] === "object" ? args[0]?.top : args[1];
            if (value === void 0) return originalTo.apply(this, args);
            const left = typeof args[0] === "object" ? args[0]?.left : args[0];
            if (left !== void 0) this.scrollLeft = left;
            request(state, value);
          } });
          state.patchedTo = true;
        }
      } catch {
        if (state.patchedTop) {
          if (state.ownTop) Object.defineProperty(element, "scrollTop", state.ownTop);
          else delete element.scrollTop;
        }
        return;
      }
      states.set(element, state);
    }
    function discover(node) {
      if (node.nodeType !== 1 || node.closest("[data-lumina-layer]")) return;
      if (node.matches("[data-chat-flow]")) connect(node);
      for (const flow of node.querySelectorAll("[data-chat-flow]")) connect(flow);
    }
    for (const flow of doc.querySelectorAll("[data-chat-flow]")) connect(flow);
    function scroll(event) {
      const state = states.get(event.target);
      if (!state) return;
      const top = state.read(), delta = top - state.top;
      state.top = top;
      if (!state.auto && delta < 0 && (state.dragging || now() < state.readerUntil)) {
        state.paused = true;
        cancel(state);
      }
      if (state.paused && state.mayResume && maximum(state.element) - top <= 1) {
        state.paused = false;
        state.mayResume = false;
      }
    }
    function nearestScroller(target) {
      for (let e = target?.nodeType === 1 ? target : target?.parentElement; e && e !== doc.body; e = e.parentElement) if (/auto|scroll/.test(win.getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight) return e;
      return null;
    }
    function intent(event) {
      const nav = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " ", "Escape"];
      if (event.type === "keydown" && !nav.includes(event.key)) return;
      for (const state of states.values()) {
        const button = event.target?.closest?.("button");
        const returnToBottom = event.type === "pointerdown" && button && state.element.parentElement?.contains(button) && /底部|最新|bottom/i.test((button.getAttribute("aria-label") ?? "") + " " + button.textContent);
        if (returnToBottom) {
          cancel(state);
          state.paused = false;
          state.mayResume = true;
          state.hold = now() + 220;
          continue;
        }
        if (!state.element.contains(event.target) && event.target !== doc && !(event.type === "keydown" && event.target === doc.body)) continue;
        if (event.type === "wheel" && nearestScroller(event.target) !== state.element) continue;
        cancel(state);
        state.hold = now() + 220;
        state.readerUntil = now() + 1600;
        if (event.type === "wheel") {
          if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) continue;
          if (event.deltaY < 0) {
            state.paused = true;
            state.mayResume = false;
          } else if (event.deltaY > 0) state.mayResume = true;
        } else if (event.type === "keydown") {
          if (["ArrowUp", "PageUp", "Home"].includes(event.key)) {
            state.paused = true;
            state.mayResume = false;
          } else if (["ArrowDown", "PageDown", "End", " "].includes(event.key)) state.mayResume = true;
        } else {
          state.dragging = true;
          state.mayResume = true;
        }
      }
    }
    const release = () => {
      for (const state of states.values()) if (state.dragging) {
        state.dragging = false;
        state.readerUntil = now() + 1600;
      }
    };
    const stop = () => {
      for (const state of states.values()) cancel(state);
    };
    const observer = new win.MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) discover(node);
      for (const state of [...states.values()]) if (!state.flow.isConnected || !state.element.isConnected) disconnect(state);
    });
    observer.observe(doc.body, { childList: true, subtree: true });
    doc.addEventListener("scroll", scroll, true);
    for (const name of ["wheel", "pointerdown", "touchstart", "keydown"]) doc.addEventListener(name, intent, { capture: true, passive: true });
    for (const name of ["pointerup", "pointercancel", "touchend", "touchcancel"]) doc.addEventListener(name, release, { capture: true, passive: true });
    doc.addEventListener("visibilitychange", stop);
    win.addEventListener("blur", stop);
    media?.addEventListener?.("change", stop);
    return {
      readerWrite(element, operation) {
        const state = states.get(element);
        if (!state) return operation();
        cancel(state);
        state.readerWriting = true;
        try {
          return operation();
        } finally {
          state.readerWriting = false;
        }
      },
      configure(value) {
        config = normalizeSettings(value);
        if (!config.smoothFollow) {
          stop();
          for (const state of states.values()) {
            state.paused = false;
            state.mayResume = false;
          }
        }
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        observer.disconnect();
        for (const state of [...states.values()]) disconnect(state);
        doc.removeEventListener("scroll", scroll, true);
        for (const name of ["wheel", "pointerdown", "touchstart", "keydown"]) doc.removeEventListener(name, intent, true);
        for (const name of ["pointerup", "pointercancel", "touchend", "touchcancel"]) doc.removeEventListener(name, release, true);
        doc.removeEventListener("visibilitychange", stop);
        win.removeEventListener("blur", stop);
        media?.removeEventListener?.("change", stop);
      }
    };
  }

  // src/rich.js
  var SCOPE2 = '[data-chat-flow],[data-streaming="true"],[data-lumina-buffering]';
  var INERT = 'script,style,template,textarea,input,select,[contenteditable="true"],[data-lumina-layer]';
  var GROUP = AUXILIARY + ',code,pre,math,mjx-container,.katex,svg,img,canvas,video,kbd,samp,button,[data-markdown-variant="compact"]';
  function attachRichGlow(doc, options = {}) {
    const win = doc.defaultView, nativeData = Object.getOwnPropertyDescriptor(win.CharacterData.prototype, "data"), media = win.matchMedia?.("(prefers-reduced-motion: reduce)");
    let config = normalizeSettings(options.settings), disposed = false;
    const active = /* @__PURE__ */ new Map(), seen = /* @__PURE__ */ new WeakSet(), snapshots = /* @__PURE__ */ new WeakMap(), callSnapshots = /* @__PURE__ */ new Map(), glyphCodeOwners = /* @__PURE__ */ new WeakSet();
    for (const scope of doc.querySelectorAll(SCOPE2)) for (const element of scope.querySelectorAll("*")) seen.add(element);
    function clear() {
      for (const state of active.values()) {
        win.clearTimeout(state.timer);
        state.animation.cancel();
        state.reveal?.cancel();
      }
      active.clear();
    }
    function permitted() {
      return config.enabled && !doc.hidden && !media?.matches && (doc.getSelection()?.isCollapsed ?? true);
    }
    function target(element) {
      if (!element?.closest(SCOPE2) || element.closest(INERT) || element.closest("[data-lumina-queued],[data-lumina-cell-queued]")) return null;
      if (element.closest('.lcKema_summary[data-streaming="true"]')) return null;
      const tool = element.closest(TOOL);
      if (tool?.animate) return tool;
      const code = element.closest("code,pre");
      if (code && !element.closest(AUXILIARY) && element.closest('[class*="markdown"],[data-markdown-variant="compact"]') && win.CSS?.highlights && win.Highlight && win.Intl?.Segmenter) {
        const owner2 = code.closest(".md-code-block") ?? code.closest("pre") ?? code.closest("p,li,td,th") ?? code;
        if (element.closest('[data-streaming="true"],[data-lumina-buffering],[data-chat-flow-kind="assistant-step"]') || glyphCodeOwners.has(owner2)) {
          glyphCodeOwners.add(owner2);
          return null;
        }
      }
      const special = element.closest(GROUP);
      if (special?.matches('[data-markdown-variant="compact"]') && element.closest('[data-streaming="true"],[data-lumina-buffering]')) return null;
      const formula = element.closest(".katex,math,mjx-container,svg");
      if (!special && !formula && element.closest('[class*="markdown"]')) return null;
      let value = formula ?? special ?? element;
      if (value.matches("pre") && value.querySelector("code")) value = value.querySelector("code");
      if (value.matches("[data-streaming],[data-lumina-buffering]") && !special && !formula) return null;
      if (value.matches(INERT) || !value.animate) return null;
      return value;
    }
    function owner(element) {
      return element.matches("code") ? element.closest(".md-code-block") ?? element : element;
    }
    function callKey(element) {
      const row = element.closest("[data-chat-call-id]");
      return row ? row.getAttribute("data-chat-call-id") + ":" + (element === row ? "row" : element.getAttribute("data-tool") ?? element.tagName) : null;
    }
    function remember(element, content) {
      snapshots.set(owner(element), content);
      const key = callKey(element);
      if (key) {
        callSnapshots.set(key, content);
        if (callSnapshots.size > 512) callSnapshots.delete(callSnapshots.keys().next().value);
      }
    }
    function signature(element) {
      const states = [element, ...element.querySelectorAll("[data-state],[aria-busy],[data-error],[data-process-activity]")].map((node) => ["data-state", "aria-busy", "data-error", "data-process-activity"].map((key) => node.getAttribute(key)));
      return JSON.stringify([element.textContent, element.getAttribute("src"), element.currentSrc ?? "", element.naturalWidth ?? 0, states]);
    }
    function pulse(element) {
      if (!permitted() || !element.isConnected) return;
      const content = signature(element);
      const previous = snapshots.get(owner(element)) ?? callSnapshots.get(callKey(element));
      if (previous === content) {
        seen.add(element);
        return;
      }
      remember(element, content);
      const fresh = !seen.has(element);
      seen.add(element);
      const running = active.get(element);
      if (running) {
        running.animation.pause?.();
        win.clearTimeout(running.timer);
        running.timer = win.setTimeout(() => {
          running.timer = 0;
          if (active.get(element) === running) running.animation.play?.();
        }, 120);
        return;
      }
      const strength = config.intensity / 100;
      if (!config.glowEnabled && !config.colorEnabled && (!config.revealEnabled || !fresh)) return;
      const css = win.getComputedStyle(element);
      if (css.display === "none" || css.visibility === "hidden") return;
      const original = css.filter === "none" ? "" : css.filter;
      const radius = config.glowEnabled ? config.glowRadius : Math.max(2, config.glowRadius / 2);
      const alpha = strength * (config.glowEnabled ? config.glowStrength / 100 : 0.35);
      const tint = config.colorMode === "solid" ? config.colorA : config.colorB;
      const filter = `${original} drop-shadow(0 0 ${radius}px color-mix(in srgb, ${tint} ${alpha * 100}%, transparent))`.trim();
      const duration = Math.max(config.glowEnabled ? config.glowDuration : 0, config.colorEnabled ? config.colorDuration : 0, fresh && config.revealEnabled ? config.duration : 0, 80);
      const opacity = Number(css.opacity) || 1, easing = config.easing === "linear" ? "linear" : config.easing === "ease-in-out" ? "ease-in-out" : "ease-out";
      const reveal = fresh && config.revealEnabled ? element.animate([{ opacity: opacity * (1 - 0.65 * strength) }, { opacity }], { duration: config.duration, easing }) : null;
      const animation = element.animate([{ filter }, { filter: original || "none" }], { duration, easing });
      const state = { animation, reveal, timer: 0 };
      active.set(element, state);
      animation.onfinish = () => {
        if (active.get(element) === state) {
          win.clearTimeout(state.timer);
          active.delete(element);
        }
      };
    }
    const primed = /* @__PURE__ */ new Set();
    for (const scope of doc.querySelectorAll(SCOPE2)) for (const element of scope.querySelectorAll("*")) {
      const value = target(element);
      if (value && !primed.has(value)) {
        primed.add(value);
        remember(value, signature(value));
      }
    }
    const observer = new win.MutationObserver((records) => {
      if (disposed || !permitted()) return;
      const targets = /* @__PURE__ */ new Set();
      function add(element) {
        const found = target(element);
        if (found) targets.add(found);
      }
      for (const record of records) {
        const parent = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (parent?.closest("[data-lumina-layer]")) continue;
        if (record.type === "attributes" && record.attributeName.startsWith("data-lumina-")) {
          if (parent.hasAttribute(record.attributeName)) continue;
          add(parent);
          for (const asset of parent.querySelectorAll("code,math,mjx-container,.katex,img,svg,canvas,video")) add(asset);
        } else if (record.type === "characterData" || record.type === "attributes") add(parent);
        for (const node of record.addedNodes ?? []) {
          if (node.nodeType === 3) {
            add(node.parentElement);
            continue;
          }
          if (node.nodeType !== 1 || node.closest(INERT)) continue;
          if (node.matches(TOOL + "," + AUXILIARY + ",img,canvas,video,svg,math,mjx-container")) add(node);
          const walker = doc.createTreeWalker(node, 4);
          let text;
          while (text = walker.nextNode()) if (nativeData.get.call(text).trim()) add(text.parentElement);
          for (const asset of node.querySelectorAll("img,canvas,video,svg,math,mjx-container")) add(asset);
        }
      }
      for (const [element, state] of active) if (!element.isConnected) {
        win.clearTimeout(state.timer);
        state.animation.cancel();
        state.reveal?.cancel();
        active.delete(element);
      }
      for (const element of [...targets].slice(-80)) pulse(element);
    });
    observer.observe(doc.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["data-state", "aria-busy", "data-process-activity", "data-error", "data-lumina-queued", "data-lumina-cell-queued"] });
    const stop = () => {
      if (!permitted()) clear();
    }, load = (event) => {
      if (event.target?.matches?.("img,video")) {
        const element = target(event.target);
        if (element) pulse(element);
      }
    };
    doc.addEventListener("visibilitychange", stop);
    doc.addEventListener("selectionchange", stop);
    doc.addEventListener("load", load, true);
    media?.addEventListener?.("change", stop);
    return { pulse, configure(value) {
      config = normalizeSettings(value);
      if (!permitted()) clear();
    }, dispose() {
      disposed = true;
      observer.disconnect();
      clear();
      doc.removeEventListener("visibilitychange", stop);
      doc.removeEventListener("selectionchange", stop);
      doc.removeEventListener("load", load, true);
      media?.removeEventListener?.("change", stop);
    } };
  }

  // src/scroll.js
  function attachSmoothScroll(doc, options = {}) {
    const win = doc.defaultView, now = options.now ?? (() => win.performance.now()), media = win.matchMedia?.("(prefers-reduced-motion: reduce)");
    let config = normalizeSettings(options.settings), motion = null, frame = 0, disposed = false;
    function cancel() {
      if (frame) win.cancelAnimationFrame(frame);
      frame = 0;
      motion = null;
    }
    function scroller(target) {
      for (let element = target?.nodeType === 1 ? target : target?.parentElement; element && element !== doc.body; element = element.parentElement) {
        const overflow = win.getComputedStyle(element).overflowY;
        if (!/auto|scroll/.test(overflow) || element.scrollHeight <= element.clientHeight) continue;
        return element.matches("[data-conversation-scroll]") || element.querySelector("[data-chat-flow]") ? element : null;
      }
      return null;
    }
    function write(element, top) {
      const operation = () => {
        element.scrollTop = top;
      };
      if (options.readerWrite) options.readerWrite(element, operation);
      else operation();
    }
    function tick() {
      frame = 0;
      if (!motion || disposed) return;
      const { element } = motion;
      if (!element.isConnected || doc.hidden || media?.matches || Math.abs(element.scrollTop - motion.written) > 2) {
        cancel();
        return;
      }
      const time = now(), elapsed = Math.min(40, Math.max(1, time - motion.time));
      motion.time = time;
      motion.target = Math.min(Math.max(0, element.scrollHeight - element.clientHeight), motion.target);
      const gap = motion.target - element.scrollTop;
      const step = Math.sign(gap) * Math.min(Math.abs(gap), Math.max(1, Math.abs(gap) * (1 - Math.exp(-elapsed / (config.scrollDuration / 4)))));
      const next = Math.abs(gap) <= 1 ? motion.target : element.scrollTop + step;
      write(element, next);
      motion.written = element.scrollTop;
      if (Math.abs(motion.target - element.scrollTop) < 0.75) {
        write(element, motion.target);
        cancel();
        return;
      }
      frame = win.requestAnimationFrame(tick);
    }
    function wheel(event) {
      if (disposed || !config.smoothScroll || media?.matches || doc.hidden || event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (event.deltaMode === 0 && (Math.abs(event.deltaY) < 50 || !Number.isInteger(event.deltaY))) {
        cancel();
        return;
      }
      const element = scroller(event.target);
      if (!element) {
        cancel();
        return;
      }
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
      if (!delta) return;
      const max = Math.max(0, element.scrollHeight - element.clientHeight);
      if (delta < 0 && element.scrollTop <= 0 || delta > 0 && element.scrollTop >= max) {
        cancel();
        return;
      }
      if (!motion || motion.element !== element || Math.sign(delta) !== motion.direction || Math.abs(element.scrollTop - motion.written) > 2) {
        cancel();
        motion = { element, target: element.scrollTop, written: element.scrollTop, time: now(), direction: Math.sign(delta) };
      }
      motion.target = Math.min(max, Math.max(0, motion.target + delta));
      event.preventDefault();
      if (!frame) frame = win.requestAnimationFrame(tick);
    }
    const key = (event) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " ", "Escape"].includes(event.key)) cancel();
    };
    const visibility = () => {
      if (doc.hidden) cancel();
    }, preference = () => {
      if (media.matches) cancel();
    };
    doc.addEventListener("wheel", wheel, { passive: false, capture: true });
    doc.addEventListener("pointerdown", cancel, true);
    doc.addEventListener("touchstart", cancel, { passive: true, capture: true });
    doc.addEventListener("keydown", key, true);
    doc.addEventListener("visibilitychange", visibility);
    win.addEventListener("blur", cancel);
    media?.addEventListener?.("change", preference);
    return { configure(value) {
      config = normalizeSettings(value);
      if (!config.smoothScroll) cancel();
    }, dispose() {
      disposed = true;
      cancel();
      doc.removeEventListener("wheel", wheel, true);
      doc.removeEventListener("pointerdown", cancel, true);
      doc.removeEventListener("touchstart", cancel, true);
      doc.removeEventListener("keydown", key, true);
      doc.removeEventListener("visibilitychange", visibility);
      win.removeEventListener("blur", cancel);
      media?.removeEventListener?.("change", preference);
    } };
  }

  // src/engine.js
  var serial = 0;
  var STREAM = '[data-streaming="true"],[data-lumina-buffering]';
  var THOUGHT = '[data-markdown-variant="compact"],.lcKema_summary';
  var ROOT2 = STREAM + "," + THOUGHT + ",code";
  var streaming = (root) => root.matches(STREAM) || Boolean((root.matches(THOUGHT) || root.matches("code") && root.closest('[class*="markdown"],' + THOUGHT)) && root.closest(STREAM));
  var SKIP2 = REALTIME_OBJECT + ',svg,img,canvas,video,kbd,samp,math,mjx-container,.katex,[class*="katex"],[data-turn-process-inline],button,textarea,script,style,[aria-hidden="true"],[data-lumina-layer],[data-lumina-queued],[data-lumina-cell-queued],[hidden],[data-code-block-banner],[data-text-interaction-exclude]';
  var MAX_GLYPHS = 240;
  var segmenter3 = new Intl.Segmenter(void 0, { granularity: "grapheme" });
  var bounded = (value) => Math.min(1, Math.max(0, value));
  var ease = (value, name) => name === "linear" ? value : name === "ease-in-out" ? value * value * (3 - 2 * value) : 1 - (1 - value) ** 3;
  var rgb = (hex) => [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  var blend = (a, b, t) => `rgb(${a.map((value, index) => Math.round(value + (b[index] - value) * t)).join(",")})`;
  function accent(config, index) {
    if (config.colorMode === "rainbow") return `hsl(${index / config.colorSpread * 360 % 360} 82% 74%)`;
    if (config.colorMode === "solid") return config.colorA;
    const wave = (Math.sin(index / config.colorSpread * Math.PI * 2) + 1) / 2;
    return wave < 0.5 ? blend(rgb(config.colorA), rgb(config.colorB), wave * 2) : blend(rgb(config.colorB), rgb(config.colorC), (wave - 0.5) * 2);
  }
  function collect(doc, root) {
    const entries = [], walker = doc.createTreeWalker(root, 4);
    const nativeData = Object.getOwnPropertyDescriptor(doc.defaultView.CharacterData.prototype, "data");
    let text = "", node, previousBlock = null;
    while (node = walker.nextNode()) {
      const parent = node.parentElement;
      const visible = nativeData.get.call(node);
      if (parent?.closest(ROOT2) !== root) continue;
      if (!visible || !parent || parent.closest(root.matches(".lcKema_summary") ? SKIP2.replace("button,", "") : SKIP2) || !parent.closest('[class*="markdown"],' + THOUGHT)) continue;
      const block = parent.closest("p,h1,h2,h3,h4,h5,h6,li,blockquote,td,th");
      if (entries.length && block !== previousBlock) text += "\n";
      entries.push({ node, start: text.length, end: text.length + visible.length });
      text += visible;
      previousBlock = block;
    }
    return { text, entries };
  }
  function glyphRange(doc, entries, glyph) {
    const first = entries.find((entry) => entry.end > glyph.start);
    const last = entries.find((entry) => entry.end >= glyph.end);
    if (!first || !last || glyph.start < first.start) return null;
    const range = doc.createRange();
    range.setStart(first.node, glyph.start - first.start);
    range.setEnd(last.node, glyph.end - last.start);
    return { range, parent: first.node.parentElement };
  }
  function attachLumina(doc, options = {}) {
    const win = doc.defaultView;
    let config = normalizeSettings(options.settings), disposed = false, frame = 0, sequence = 0, geometryEpoch = 0;
    const now = options.now ?? (() => win.performance.now());
    const registry = win.CSS?.highlights;
    const supported = Boolean(registry && win.Highlight && doc.createRange && win.Intl?.Segmenter);
    const id = `dsh-lumina-${++serial}`, roots = /* @__PURE__ */ new Map(), codeOwners = /* @__PURE__ */ new WeakMap();
    if (!supported) return { supported, configure(value) {
      config = normalizeSettings(value);
    }, dispose() {
    } };
    const media = win.matchMedia?.("(prefers-reduced-motion: reduce)");
    const style = doc.createElement("style");
    style.dataset.luminaStyle = id;
    style.textContent = `::highlight(${id}){color:transparent!important;text-shadow:none!important;-webkit-text-fill-color:transparent!important;text-decoration-color:transparent!important}.lumina-glyph{position:fixed;display:block;white-space:pre;pointer-events:none!important;user-select:none!important;margin:0;padding:0;border:0;transform-origin:center;will-change:transform,opacity;contain:layout style}.lumina-layer{position:fixed;inset:0;pointer-events:none!important;user-select:none;z-index:8;overflow:hidden;contain:strict}`;
    style.textContent += "[data-lumina-preview]{position:relative}.lumina-layer[data-lumina-local]{position:absolute;z-index:1}.lumina-layer[data-lumina-local] .lumina-glyph{position:absolute}";
    doc.head.append(style);
    const layer = doc.createElement("div");
    layer.className = "lumina-layer";
    layer.dataset.luminaLayer = id;
    layer.setAttribute("aria-hidden", "true");
    doc.body.append(layer);
    const visuals = /* @__PURE__ */ new Map(), rangeCache = /* @__PURE__ */ new WeakMap(), runParts = /* @__PURE__ */ new WeakMap(), styledCache = /* @__PURE__ */ new WeakMap(), colorIndices = /* @__PURE__ */ new WeakMap();
    let configRevision = 0;
    const highlight = new win.Highlight();
    let previousRanges = [];
    function requestPaint() {
      if (!frame && !disposed) frame = win.requestAnimationFrame(() => {
        frame = 0;
        paint();
      });
    }
    function writeStyle(visual, values) {
      for (const [key, value] of Object.entries(values)) if (visual.lastStyle[key] !== value) {
        visual.span.style[key] = value;
        visual.lastStyle[key] = value;
      }
    }
    const resizeObserver = win.ResizeObserver ? new win.ResizeObserver(() => {
      geometryEpoch++;
      if (hasWork()) requestPaint();
    }) : null;
    function dropRoot(root) {
      resizeObserver?.unobserve(root);
      roots.get(root)?.layer?.remove();
      roots.delete(root);
    }
    const visualKeys = /* @__PURE__ */ new Set(["offset", "computedOffset", "easing", "composite", "opacity", "filter", "color", "backgroundColor", "textShadow", "boxShadow", "visibility"]);
    function movingLayout() {
      return (doc.getAnimations?.() ?? []).some((animation) => animation.playState === "running" && (animation.effect?.getKeyframes?.() ?? []).some((key) => Object.keys(key).some((name) => !visualKeys.has(name))));
    }
    function permitted() {
      return config.enabled && !media?.matches && !doc.hidden && (doc.getSelection()?.isCollapsed ?? true);
    }
    function clearPaint() {
      registry.delete(id);
      highlight.clear();
      previousRanges = [];
      for (const item of visuals.values()) item.span.remove();
      visuals.clear();
      if (frame) win.cancelAnimationFrame(frame);
      frame = 0;
    }
    function flush() {
      clearPaint();
      for (const state of roots.values()) settle(state.timeline);
    }
    function hasWork() {
      for (const state of roots.values()) if (state.timeline.glyphs.length) return true;
      return false;
    }
    function clipping(root) {
      let left = 0, top = 0, right = win.innerWidth, bottom = win.innerHeight;
      for (let element = root; element && element !== doc.body; element = element.parentElement) {
        const s = win.getComputedStyle(element);
        if (/auto|scroll|hidden|clip/.test(s.overflow + s.overflowX + s.overflowY)) {
          const r = element.getBoundingClientRect();
          left = Math.max(left, r.left);
          right = Math.min(right, r.right);
          top = Math.max(top, r.top);
          bottom = Math.min(bottom, r.bottom);
        }
      }
      return { left, top, right, bottom };
    }
    function styledRuns(state, glyph) {
      const cached = styledCache.get(glyph);
      if (cached?.revision === state.revision && cached.end === glyph.end) return cached.parts;
      const groups = [], entries = state.entries;
      let lo = 0, hi = entries.length;
      while (lo < hi) {
        const mid = lo + hi >>> 1;
        if (entries[mid].end <= glyph.start) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < entries.length && entries[i].start < glyph.end; i++) {
        const entry = entries[i];
        const start = Math.max(entry.start, glyph.start), end = Math.min(entry.end, glyph.end);
        if (start >= end) continue;
        const previous = groups.at(-1), parent = entry.node.parentElement;
        if (previous && previous.parent === parent && previous.end === start) previous.end = end;
        else groups.push({ start, end, parent });
      }
      if (groups.length <= 1) {
        const result2 = [glyph];
        styledCache.set(glyph, { revision: state.revision, end: glyph.end, parts: result2 });
        return result2;
      }
      let parts = runParts.get(glyph);
      if (!parts) {
        parts = /* @__PURE__ */ new Map();
        runParts.set(glyph, parts);
      }
      const result = groups.map(({ start, end }) => {
        const key = start + ":" + end;
        let part = parts.get(key);
        if (!part) {
          part = {};
          parts.set(key, part);
        }
        Object.assign(part, { text: state.timeline.text.slice(start, end), start, end, at: glyph.at, duration: glyph.duration, origin: glyph });
        return part;
      });
      styledCache.set(glyph, { revision: state.revision, end: glyph.end, parts: result });
      return result;
    }
    function paint() {
      if (disposed) return;
      if (!permitted()) {
        flush();
        return;
      }
      const time = now(), all = [], dynamicGeometry = movingLayout();
      for (const [root, state] of roots) {
        if (!root.isConnected || !streaming(root)) {
          dropRoot(root);
          continue;
        }
        for (const glyph of activeGlyphs(state.timeline, time)) for (const part of styledRuns(state, glyph)) all.push({ glyph: part, state, root });
      }
      const work = all.slice(-MAX_GLYPHS), keep = /* @__PURE__ */ new Set(), ranges = [];
      let expansionBudget = MAX_GLYPHS;
      const geometry = /* @__PURE__ */ new Map(), computed = /* @__PURE__ */ new Map(), origins = /* @__PURE__ */ new Map(), prepared = [];
      for (const { glyph, state, root } of work) {
        let cached = rangeCache.get(glyph);
        if (!cached || cached.revision !== state.revision) {
          cached = { revision: state.revision, found: glyphRange(doc, state.entries, glyph) };
          rangeCache.set(glyph, cached);
        }
        const found = cached.found;
        if (!found) continue;
        if (cached.geometryEpoch !== geometryEpoch || dynamicGeometry) {
          const lineRects = found.range.getClientRects?.();
          cached.multiline = lineRects?.length > 1 && Array.from(lineRects).some((rect) => Math.abs(rect.top - lineRects[0].top) > 2);
          if (lineRects?.length === 1) cached.rect = lineRects[0];
          else cached.rect = found.range.getBoundingClientRect?.();
          cached.geometryEpoch = geometryEpoch;
        }
        if (cached.multiline) {
          if (!glyph.unit && expansionBudget) {
            let parts = runParts.get(glyph);
            if (!parts) {
              parts = /* @__PURE__ */ new Map();
              runParts.set(glyph, parts);
            }
            const units = [...segmenter3.segment(glyph.text)].slice(-expansionBudget);
            expansionBudget -= units.length;
            for (const unit of units) {
              const start = glyph.start + unit.index, end = start + unit.segment.length, key = "unit:" + start + ":" + end;
              let part = parts.get(key);
              if (!part) {
                part = {};
                parts.set(key, part);
              }
              Object.assign(part, { text: unit.segment, start, end, at: glyph.at, duration: glyph.duration, origin: glyph.origin ?? glyph, unit: true });
              work.push({ glyph: part, state, root });
            }
          }
          continue;
        }
        let clip = geometry.get(root);
        if (!clip) {
          clip = clipping(root);
          geometry.set(root, clip);
        }
        let cs = computed.get(found.parent);
        if (!cs) {
          const live = win.getComputedStyle(found.parent);
          cs = Object.fromEntries(["fontFamily", "fontSize", "fontWeight", "fontStyle", "fontVariant", "fontFeatureSettings", "fontVariationSettings", "fontKerning", "fontStretch", "textTransform", "letterSpacing", "direction", "textDecoration", "color", "fontSynthesis", "fontOpticalSizing", "fontVariantLigatures", "fontVariantNumeric", "textRendering", "WebkitFontSmoothing", "WebkitTextStrokeWidth", "WebkitTextStrokeColor", "textShadow"].map((key) => [key, live[key]]));
          computed.set(found.parent, cs);
        }
        let origin = { left: 0, top: 0 };
        if (state.layer) {
          origin = origins.get(root);
          if (!origin) {
            origin = state.layer.getBoundingClientRect();
            origins.set(root, origin);
          }
        }
        prepared.push({ glyph, range: found.range, rect: cached.rect, cs, clip, origin, destination: state.layer ?? layer });
      }
      for (const { glyph, range, rect, cs, clip, origin, destination } of prepared.slice(-MAX_GLYPHS)) {
        ranges.push(range);
        keep.add(glyph);
        let visual = visuals.get(glyph);
        if (!visual) {
          const span2 = doc.createElement("span");
          span2.className = "lumina-glyph";
          span2.textContent = glyph.text;
          span2.dataset.luminaGlyph = "";
          destination.append(span2);
          const identity = glyph.origin ?? glyph;
          if (!colorIndices.has(identity)) colorIndices.set(identity, sequence++);
          visual = { span: span2, index: colorIndices.get(identity), lastStyle: {}, tintRevision: -1 };
          visuals.set(glyph, visual);
        }
        const { span, index } = visual;
        if (span.textContent !== glyph.text) span.textContent = glyph.text;
        const elapsed = time - glyph.at;
        if (elapsed < 0) {
          writeStyle(visual, { visibility: "hidden" });
          continue;
        }
        if (!rect || rect.width === 0 || rect.height === 0) {
          writeStyle(visual, { visibility: "hidden" });
          continue;
        }
        if (rect.bottom <= clip.top || rect.top >= clip.bottom || rect.right <= clip.left || rect.left >= clip.right) {
          writeStyle(visual, { visibility: "hidden" });
          continue;
        }
        const strength = config.intensity / 100;
        const progress = config.revealEnabled ? ease(bounded(elapsed / config.duration), config.easing) : 1;
        if (visual.tintRevision !== configRevision) {
          visual.tint = accent(config, index);
          visual.tintRevision = configRevision;
        }
        const tint = visual.tint, colorProgress = config.colorEnabled ? bounded(elapsed / config.colorDuration) : 1;
        const glow = config.glowEnabled ? (1 - bounded(elapsed / config.glowDuration)) * strength * config.glowStrength / 100 : 0;
        writeStyle(visual, {
          visibility: "visible",
          left: `${rect.left - origin.left}px`,
          top: `${rect.top - origin.top}px`,
          height: `${rect.height}px`,
          fontFamily: cs.fontFamily,
          fontSize: cs.fontSize,
          fontWeight: cs.fontWeight,
          fontStyle: cs.fontStyle,
          fontVariant: cs.fontVariant,
          letterSpacing: cs.letterSpacing,
          lineHeight: `${rect.height}px`,
          fontFeatureSettings: cs.fontFeatureSettings,
          fontVariationSettings: cs.fontVariationSettings,
          fontKerning: cs.fontKerning,
          fontStretch: cs.fontStretch,
          textTransform: cs.textTransform,
          direction: cs.direction,
          textDecoration: cs.textDecoration,
          fontSynthesis: cs.fontSynthesis,
          fontOpticalSizing: cs.fontOpticalSizing,
          fontVariantLigatures: cs.fontVariantLigatures,
          fontVariantNumeric: cs.fontVariantNumeric,
          textRendering: cs.textRendering,
          WebkitFontSmoothing: cs.WebkitFontSmoothing,
          WebkitTextStrokeWidth: cs.WebkitTextStrokeWidth,
          WebkitTextStrokeColor: cs.WebkitTextStrokeColor,
          color: config.colorEnabled ? `color-mix(in srgb, ${tint} ${(1 - colorProgress) * strength * 100}%, ${cs.color})` : cs.color,
          opacity: String(progress),
          transform: progress < 1 ? `translateY(${(1 - progress) * config.offsetY * strength}px)` : "none",
          willChange: progress < 1 ? "transform,opacity" : "auto",
          filter: progress < 1 && config.revealEnabled && config.blur ? `blur(${(1 - progress) * config.blur * strength}px)` : "none",
          textShadow: glow > 0 ? `${cs.textShadow && cs.textShadow !== "none" ? cs.textShadow + ", " : ""}0 0 ${config.glowRadius}px color-mix(in srgb, ${tint} ${glow * 100}%, transparent)` : cs.textShadow || "none",
          clipPath: `inset(${Math.max(0, clip.top - rect.top)}px ${Math.max(0, rect.right - clip.right)}px ${Math.max(0, rect.bottom - clip.bottom)}px ${Math.max(0, clip.left - rect.left)}px)`
        });
      }
      for (const [glyph, visual] of visuals) if (!keep.has(glyph)) {
        visual.span.remove();
        visuals.delete(glyph);
      }
      if (ranges.length) {
        if (ranges.length !== previousRanges.length || ranges.some((range, i) => range !== previousRanges[i])) {
          highlight.clear();
          for (const range of ranges) highlight.add(range);
          previousRanges = ranges;
        }
        if (registry.get(id) !== highlight) registry.set(id, highlight);
      } else {
        registry.delete(id);
        previousRanges = [];
        highlight.clear();
      }
      if (all.length && !frame) frame = win.requestAnimationFrame(() => {
        frame = 0;
        paint();
      });
      if (!all.length && frame) {
        win.cancelAnimationFrame(frame);
        frame = 0;
      }
    }
    function codeSeat(root) {
      if (!root.matches("code")) return null;
      const block = root.closest(".md-code-block") ?? root.closest("pre");
      const owner = block ?? root.closest('p,li,td,th,h1,h2,h3,h4,h5,h6,[class*="markdown"]') ?? root.parentElement;
      if (!owner) return null;
      const slot = [...owner.querySelectorAll("code")].indexOf(root);
      let seats = codeOwners.get(owner);
      if (!seats) {
        seats = /* @__PURE__ */ new Map();
        codeOwners.set(owner, seats);
      }
      return { seats, slot };
    }
    function scan(root, baseline = false) {
      if (!root.isConnected || !streaming(root)) {
        dropRoot(root);
        return;
      }
      let state = roots.get(root);
      if (!state) {
        const seat = codeSeat(root), saved = seat?.seats.get(seat.slot);
        const previous = saved && (!saved.root.isConnected || saved.root === root) ? saved : null;
        if (previous && previous.root !== root) dropRoot(previous.root);
        state = previous?.state ?? { timeline: createTimeline(), entries: [], revision: 0 };
        roots.set(root, state);
        resizeObserver?.observe(root);
        if (seat) seat.seats.set(seat.slot, { root, state });
        if (root.hasAttribute("data-lumina-preview")) {
          state.layer = layer.cloneNode(false);
          state.layer.dataset.luminaLocal = "";
          root.append(state.layer);
        }
        if (!baseline && state.timeline.text === null) appendText(state.timeline, "", now(), config);
      }
      const content = collect(doc, root);
      state.entries = content.entries;
      state.revision++;
      geometryEpoch++;
      if (root.matches(".lcKema_summary") && !baseline && state.timeline.text !== null && !content.text.startsWith(state.timeline.text)) {
        settle(state.timeline);
        state.timeline.text = "";
        state.timeline.lastBoundary = 0;
      }
      appendText(state.timeline, content.text, now(), config);
      if (!permitted()) settle(state.timeline);
    }
    for (const root of doc.querySelectorAll(ROOT2)) scan(root, true);
    const observer = new win.MutationObserver((records) => {
      if (disposed) return;
      const affected = /* @__PURE__ */ new Set();
      for (const record of records) {
        const element = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (element?.closest("[data-lumina-layer],[data-lumina-buffer-ui]")) continue;
        geometryEpoch++;
        const root = element?.closest(ROOT2);
        if (root) affected.add(root);
        if (record.type === "attributes" && roots.has(element)) affected.add(element);
        for (const node of record.addedNodes ?? []) {
          if (node.nodeType !== 1 || node.matches("[data-lumina-layer],[data-lumina-queued],[data-lumina-cell-queued],[hidden],[data-code-block-banner],[data-text-interaction-exclude]")) continue;
          if (node.matches(ROOT2)) affected.add(node);
          for (const child of node.querySelectorAll(ROOT2)) affected.add(child);
        }
      }
      let removed = false;
      for (const [root] of roots) if (!root.isConnected) {
        dropRoot(root);
        removed = true;
      }
      if (!affected.size && !removed) return;
      for (const root of affected) scan(root);
      if (hasWork()) requestPaint();
      else clearPaint();
    });
    observer.observe(doc.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["data-streaming", "data-lumina-buffering", "data-lumina-queued", "class", "style", "hidden"] });
    const onVisibility = () => {
      if (doc.hidden) flush();
    }, onSelection = () => {
      if (!doc.getSelection()?.isCollapsed) flush();
    };
    const onMedia = () => {
      if (media.matches) flush();
    };
    const onGeometry = () => {
      geometryEpoch++;
      if (hasWork()) requestPaint();
    };
    doc.addEventListener("visibilitychange", onVisibility);
    doc.addEventListener("selectionchange", onSelection);
    doc.addEventListener("scroll", onGeometry, true);
    win.addEventListener("resize", onGeometry);
    doc.addEventListener("load", onGeometry, true);
    doc.fonts?.addEventListener?.("loadingdone", onGeometry);
    media?.addEventListener?.("change", onMedia);
    return {
      supported,
      configure(value) {
        const wasEnabled = config.enabled;
        config = normalizeSettings(value);
        configRevision++;
        if (!config.enabled) flush();
        else if (!wasEnabled) {
          for (const root of doc.querySelectorAll(ROOT2)) {
            dropRoot(root);
            scan(root, true);
          }
        } else if (hasWork()) requestPaint();
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        observer.disconnect();
        resizeObserver?.disconnect();
        flush();
        for (const root of roots.keys()) dropRoot(root);
        style.remove();
        layer.remove();
        doc.removeEventListener("visibilitychange", onVisibility);
        doc.removeEventListener("selectionchange", onSelection);
        doc.removeEventListener("scroll", onGeometry, true);
        win.removeEventListener("resize", onGeometry);
        doc.removeEventListener("load", onGeometry, true);
        doc.fonts?.removeEventListener?.("loadingdone", onGeometry);
        media?.removeEventListener?.("change", onMedia);
      }
    };
  }

  // src/settings.js
  function parseConfiguration(text) {
    if (typeof text !== "string" || text.length > 32768) throw new Error("\u914D\u7F6E\u6587\u4EF6\u8FC7\u5927\uFF0C\u8BF7\u9009\u62E9 Lumina \u5BFC\u51FA\u7684 JSON \u6587\u4EF6\u3002");
    const value = JSON.parse(text);
    if (value?.plugin !== "dsh-lumina" || value.version !== 1 || !value.settings || typeof value.settings !== "object" || Array.isArray(value.settings)) throw new Error("\u8BF7\u9009\u62E9 Lumina v1 \u914D\u7F6E\u6587\u4EF6\u3002");
    return normalizeSettings(value.settings);
  }
  function createSettingsStore(win) {
    let value = normalizeSettings(DEFAULTS);
    try {
      value = normalizeSettings(JSON.parse(win.localStorage.getItem(STORAGE_KEY)));
    } catch {
    }
    const listeners = /* @__PURE__ */ new Set();
    return {
      get: () => value,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      set(patch) {
        value = normalizeSettings({ ...value, ...patch });
        let persisted = true;
        try {
          win.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
        } catch {
          persisted = false;
        }
        for (const listener of listeners) listener();
        return persisted;
      },
      reset() {
        return this.set(DEFAULTS);
      }
    };
  }
  var PRESETS = {
    soft: { ...DEFAULTS, mode: "soft", speed: 85, intensity: 35, offsetY: 1, blur: 0.5, duration: 240, colorEnabled: false, glowEnabled: false },
    glow: { ...DEFAULTS },
    aurora: { ...DEFAULTS, mode: "aurora", intensity: 85, duration: 450, offsetY: 5, blur: 3, colorMode: "gradient", colorA: "#60c7fa", colorB: "#b18aff", colorC: "#f5a1d6", colorSpread: 8, colorDuration: 900, glowRadius: 16, glowStrength: 80, glowDuration: 900 }
  };

  // src/ui-css.js
  var uiCss = `
.lm-page{--lm-text:var(--dsw-alias-label-primary,#272733);--lm-muted:var(--dsw-alias-label-secondary,#7a7a8c);--lm-line:var(--dsw-alias-border-l2,#e9e8f0);--lm-bg:var(--dsw-alias-bg-layer-1,#fff);--lm-accent:#8b79df;--lm-soft:color-mix(in srgb,var(--lm-accent) 6%,var(--lm-bg));--lm-track:color-mix(in srgb,var(--lm-muted) 15%,var(--lm-bg));container:lumina / inline-size;box-sizing:border-box;max-width:1020px;margin:0 auto;padding:calc(var(--dsh-frame-top-clearance,0px) + 26px) 28px 24px;color:var(--lm-text);font:13px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;-webkit-font-smoothing:antialiased}
.lm-page *{box-sizing:border-box}.lm-page h1,.lm-page h2,.lm-page p{margin:0}.lm-page h1{font-size:25px;line-height:1.3;letter-spacing:-.8px;font-weight:650}.lm-page h2{font-size:14px;font-weight:600;line-height:1.5}.lm-header,.lm-brand,.lm-preview-top,.lm-preview-bottom,.lm-card-head,.lm-control-head,.lm-select-row,.lm-footer,.lm-footer-actions{display:flex;align-items:center;justify-content:space-between;gap:12px}.lm-header{margin-bottom:22px}.lm-brand{justify-content:flex-start;gap:13px}.lm-brand-mark{display:grid;place-items:center;flex-shrink:0;width:48px;height:48px;border:1px solid color-mix(in srgb,var(--lm-accent) 18%,var(--lm-line));border-radius:15px;background:linear-gradient(135deg,color-mix(in srgb,var(--lm-accent) 12%,var(--lm-bg)),var(--lm-bg));color:var(--lm-accent);box-shadow:0 3px 12px #8775da08}.lm-eyebrow{font-size:9px;letter-spacing:2px;font-weight:650;color:var(--lm-muted);margin-bottom:4px!important}.lm-subtitle{font-size:11px;color:var(--lm-muted);margin-top:5px!important}.lm-page button,.lm-page select{font:inherit;color:var(--lm-text);border:1px solid var(--lm-line);background:var(--lm-bg);border-radius:8px;min-height:32px;padding:5px 11px;cursor:pointer;transition:border-color .16s,background .16s,box-shadow .16s}.lm-page button:hover,.lm-page select:hover{border-color:color-mix(in srgb,var(--lm-accent) 60%,var(--lm-line));background:var(--lm-soft)}.lm-page button:focus-visible,.lm-page select:focus-visible,.lm-page input:focus-visible{outline:2px solid var(--lm-accent);outline-offset:4px}.lm-page button:active{transform:translateY(1px)}
.lm-toggle{position:relative;display:flex;align-items:center;gap:10px;cursor:pointer;flex-shrink:0;font-size:11px;color:var(--lm-muted);font-weight:500}.lm-header>.lm-toggle{padding:8px 10px 8px 13px;background:var(--lm-soft);border:1px solid var(--lm-line);border-radius:24px}.lm-toggle input{position:absolute;right:0;width:34px;height:20px;opacity:0;cursor:pointer;margin:0;z-index:1}.lm-header>.lm-toggle input{right:10px}.lm-toggle i{position:relative;display:block;width:34px;height:20px;background:color-mix(in srgb,var(--lm-muted) 24%,var(--lm-bg));border-radius:20px;transition:background .2s}.lm-toggle i:after{content:'';position:absolute;width:14px;height:14px;left:3px;top:3px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0002;transition:transform .2s}.lm-toggle input:checked+i{background:var(--lm-accent)}.lm-toggle input:checked+i:after{transform:translateX(14px)}.lm-toggle input:focus-visible+i{outline:2px solid var(--lm-accent);outline-offset:4px}
.lm-preview-card{position:relative;padding:19px 22px 13px;border:1px solid color-mix(in srgb,var(--lm-accent) 25%,var(--lm-line));border-radius:16px;background:radial-gradient(ellipse at 90% 0%,color-mix(in srgb,#ae8deb 9%,transparent),transparent 70%),linear-gradient(145deg,var(--lm-bg),var(--lm-soft));overflow:hidden;box-shadow:0 4px 22px #8274bc05}.lm-preview-top{position:relative;z-index:1}.lm-preview-label{display:flex;align-items:center;gap:7px;font-size:11px;font-weight:600}.lm-preview-label>svg{color:var(--lm-accent)}.lm-preview-badge{font-size:9px;font-weight:400;color:var(--lm-accent);background:color-mix(in srgb,var(--lm-accent) 10%,var(--lm-bg));padding:2px 7px;border-radius:5px;margin-left:3px}.lm-preview-status{display:flex;align-items:center;gap:6px;color:var(--lm-muted);font-size:10px}.lm-preview-status i{width:5px;height:5px;border-radius:50%;background:var(--lm-muted);opacity:.4}.lm-preview-status i.is-playing{background:var(--lm-accent);opacity:1;box-shadow:0 0 7px #9b88de66}.lm-preview{height:190px;padding-top:24px;overflow:hidden}.lm-preview-markdown{font:400 18px/1.9 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;letter-spacing:.15px;color:var(--lm-text)}.lm-preview-bottom{padding-top:11px;border-top:1px solid color-mix(in srgb,var(--lm-accent) 12%,var(--lm-line))}.lm-preview-summary{display:flex;align-items:center;gap:0;color:var(--lm-muted);font-size:10px}.lm-preview-summary>span+span:before{content:'\xB7';margin:0 9px;color:var(--lm-muted);opacity:.4}.lm-page .lm-replay{font-size:10px;font-weight:500;color:var(--lm-accent);background:color-mix(in srgb,var(--lm-bg) 75%,transparent);border-color:color-mix(in srgb,var(--lm-accent) 22%,var(--lm-line));min-height:28px;padding:4px 9px}.lm-notice{font-size:11px;color:var(--lm-muted);padding:10px 13px;background:var(--lm-soft);border:1px solid var(--lm-line);border-radius:8px;margin-top:12px!important}
.lm-presets{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:19px 0 27px;padding:0 2px}.lm-presets p,.lm-card-title p,.lm-master p,.lm-footnote p{font-size:10px;color:var(--lm-muted);margin-top:3px;line-height:1.65}.lm-preset-options{display:flex;gap:7px;flex-shrink:0}.lm-page .lm-preset{display:flex;align-items:center;gap:10px;text-align:left;padding:10px 14px;min-width:128px;border-radius:10px;position:relative}.lm-preset strong,.lm-preset small{display:block}.lm-preset strong{font-size:11px;font-weight:600}.lm-preset small{font-size:9px;color:var(--lm-muted);margin-top:2px}.lm-page .lm-preset.is-active{border-color:color-mix(in srgb,var(--lm-accent) 70%,var(--lm-line));background:var(--lm-soft);box-shadow:0 0 0 2px color-mix(in srgb,var(--lm-accent) 5%,transparent)}.lm-preset.is-active:after{content:'\u2713';position:absolute;top:5px;right:7px;font-size:9px;color:var(--lm-accent)}.lm-preset-orb{width:22px;height:22px;flex-shrink:0;border-radius:50%;background:radial-gradient(circle at 30% 25%,#efedf5,#a6a4b5);box-shadow:inset 0 0 0 1px #ffffff30,0 2px 6px #9a96ad22}.lm-orb-glow{background:radial-gradient(circle at 30% 20%,#eee5ff,#a491e7 60%,#7772c4);box-shadow:inset 0 0 0 1px #ffffff40,0 0 10px #a694e633}.lm-orb-aurora{background:conic-gradient(from 45deg,#a0a8ed,#edb4da,#b79ae7,#9bcde9,#a0a8ed);box-shadow:inset 0 0 0 1px #ffffff40,0 0 10px #ac92e433}
.lm-section-label{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:11px;font-size:11px}.lm-section-label>div{display:flex;align-items:center;gap:9px}.lm-section-label strong{font-weight:600}.lm-section-label>span{font-size:10px;color:var(--lm-muted)}.lm-section-label .lm-section-index{font:9px/1.5 ui-monospace,monospace;color:var(--lm-accent);border:1px solid var(--lm-line);border-radius:4px;padding:1px 5px;background:var(--lm-soft)}.lm-grid,.lm-scroll-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}.lm-card{border:1px solid var(--lm-line);border-radius:12px;background:var(--lm-bg);overflow:hidden;transition:border-color .2s}.lm-card:hover{border-color:color-mix(in srgb,var(--lm-accent) 24%,var(--lm-line))}.lm-card-head{padding:16px 18px 13px;gap:10px;border-bottom:1px solid color-mix(in srgb,var(--lm-line) 65%,transparent)}.lm-step{display:grid;place-items:center;font:9px/1.2 ui-monospace,monospace;width:25px;height:25px;border:1px solid color-mix(in srgb,var(--lm-accent) 15%,var(--lm-line));border-radius:7px;color:var(--lm-accent);background:var(--lm-soft);flex-shrink:0}.lm-card-title{flex:1;min-width:0}.lm-card-title p{font-size:10px}.lm-card-head .lm-toggle>span{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap}.lm-card:has(fieldset:disabled) .lm-step{color:var(--lm-muted);background:var(--lm-bg)}.lm-fields{border:0;margin:0;padding:15px 18px 18px;min-width:0;display:flex;flex-direction:column;gap:17px}.lm-fields>.lm-toggle{justify-content:space-between}.lm-control:has(input:disabled){opacity:.45}.lm-fields:disabled{opacity:.4}.lm-fields:disabled input,.lm-fields:disabled select{cursor:not-allowed}.lm-control{min-width:0}.lm-control-head{font-size:12px;margin-bottom:8px}.lm-control output{font:11px/1.5 ui-monospace,SFMono-Regular,monospace;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--lm-muted);background:var(--lm-soft);border:1px solid color-mix(in srgb,var(--lm-line) 80%,transparent);padding:2px 7px;border-radius:5px;min-width:48px;text-align:right}.lm-control input[type=range]{-webkit-appearance:none;appearance:none;display:block;width:100%;height:4px;margin:4px 0 5px;background:linear-gradient(to right,var(--lm-accent) 0%,var(--lm-accent) var(--lm-range,0%),var(--lm-track) var(--lm-range,0%),var(--lm-track) 100%);border-radius:8px;cursor:pointer;outline-offset:6px}.lm-control input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:12px;height:12px;background:var(--lm-accent);border:2px solid var(--lm-bg);border-radius:50%;box-shadow:0 0 0 1px color-mix(in srgb,var(--lm-accent) 25%,transparent),0 1px 3px #0002;transition:box-shadow .15s}.lm-control input[type=range]::-webkit-slider-thumb:hover{box-shadow:0 0 0 4px color-mix(in srgb,var(--lm-accent) 14%,transparent)}.lm-control input[type=range]::-moz-range-thumb{width:9px;height:9px;border:2px solid var(--lm-bg);border-radius:50%;background:var(--lm-accent);box-shadow:0 0 0 1px color-mix(in srgb,var(--lm-accent) 25%,transparent)}.lm-hint{font-size:10.5px;line-height:1.7;color:var(--lm-muted);margin-top:8px!important}.lm-select-row{font-size:11px;min-height:30px}.lm-select-row select{font-size:10px;min-height:30px;max-width:60%;padding:4px 8px}.lm-colors{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.lm-colors>label{font-size:9px;color:var(--lm-muted);min-width:0}.lm-color{display:flex;align-items:center;gap:6px;padding:6px;border:1px solid var(--lm-line);border-radius:7px;margin-top:5px;min-height:32px}.lm-color input{appearance:none;border:0;padding:0;width:19px;height:19px;background:none;cursor:pointer;flex-shrink:0}.lm-color input::-webkit-color-swatch-wrapper{padding:0}.lm-color input::-webkit-color-swatch{border:1px solid #00000012;border-radius:5px}.lm-color code{font:9px/1.4 ui-monospace,monospace;color:var(--lm-muted)}.lm-master{display:flex;align-items:center;justify-content:space-between;gap:24px;border:1px solid var(--lm-line);border-radius:11px;background:var(--lm-soft);padding:16px 18px;margin-top:12px}.lm-master>.lm-control{width:38%;max-width:320px;flex-shrink:0}.lm-scroll-heading{margin-top:26px}.lm-scroll-grid .lm-card{height:100%}.lm-scroll-grid .lm-fields{gap:12px}
.lm-footer{margin-top:23px;padding-top:18px;border-top:1px solid var(--lm-line);gap:16px}.lm-footnote strong{display:block;font-size:10px;font-weight:500}.lm-footnote strong:before{content:'\u2713';display:inline-block;color:var(--lm-accent);margin-right:6px}.lm-footer-actions{gap:6px;flex-wrap:wrap;flex-shrink:0}.lm-footer-actions button{font-size:10px;min-height:30px;padding:5px 9px}.lm-footer-actions button:last-of-type{color:var(--lm-muted);background:transparent;border-color:transparent}.lm-message{min-height:16px;font-size:10px;color:var(--lm-muted);margin-top:8px!important}.lm-version{text-align:right;font:9px/1.5 ui-monospace,monospace;color:var(--lm-muted);opacity:.55;margin-top:5px!important}
@container lumina (max-width:720px){.lm-presets{align-items:flex-start;flex-direction:column;gap:10px}.lm-presets>div:first-child{display:flex;align-items:center;gap:12px}.lm-presets>div:first-child p{margin-top:0}.lm-preset-options{width:100%}.lm-page .lm-preset{flex:1;min-width:0}.lm-colors{gap:5px}.lm-color{gap:4px;padding:5px}.lm-color code{font-size:8px}.lm-summary-note{display:none}}
@container lumina (max-width:560px){.lm-grid,.lm-scroll-grid{grid-template-columns:1fr}.lm-header>.lm-toggle>span{display:none}.lm-header>.lm-toggle{padding:8px;border-color:transparent;background:transparent}.lm-header>.lm-toggle input{right:8px}.lm-preview-card{padding:16px}.lm-preview{height:215px;padding-top:21px}.lm-preview-markdown{font-size:16px}.lm-page .lm-preset{padding:10px;gap:8px}.lm-preset small{font-size:9px}.lm-section-label>span{font-size:9px}.lm-colors{gap:9px}.lm-color code{font-size:10px}.lm-master{align-items:stretch;flex-direction:column;gap:12px}.lm-master>.lm-control{width:100%;max-width:none}.lm-footer{align-items:flex-start;flex-direction:column;gap:12px}}
@media(max-width:480px){.lm-page{padding-left:16px;padding-right:16px}.lm-page h1{font-size:23px}.lm-subtitle{font-size:10px}.lm-brand-mark{width:42px;height:42px}.lm-section-label>span{max-width:55%;text-align:right}.lm-preset-orb{width:18px;height:18px}.lm-page .lm-preset{gap:6px;padding:10px 8px}.lm-preset small{font-size:8px}}
@media(prefers-reduced-motion:reduce){.lm-page *{transition:none!important}}
`;

  // src/ui.js
  function createUI(React, store, win) {
    const { createElement: h, useEffect, useRef, useState, useSyncExternalStore } = React;
    const sample = "\u8BA9\u7075\u611F\u7F13\u7F13\u6D6E\u73B0\uFF0C\u8BA9\u6587\u5B57\u81EA\u5E26\u5149\u8292\u3002\n\n\u4ECE\u4E00\u675F\u5FAE\u5149\uFF0C\u5230\u4E00\u6574\u7247\u661F\u6CB3\u3002\u4F60\u597D\uFF0C\u4E16\u754C \u2728\n\u6BCF\u4E00\u4E2A\u5B57\uFF0C\u90FD\u6709\u5C5E\u4E8E\u81EA\u5DF1\u7684\u8282\u594F\u3002";
    function Mark({ size = 20 }) {
      return h(
        "svg",
        { width: size, height: size, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true },
        h("path", { d: "M12 2.5 14.7 9.3 21.5 12 14.7 14.7 12 21.5 9.3 14.7 2.5 12 9.3 9.3Z", stroke: "currentColor", strokeWidth: 1.5, strokeLinejoin: "round" }),
        h("path", { d: "m20 3 .7 1.8L22.5 5.5l-1.8.7L20 8l-.7-1.8-1.8-.7 1.8-.7Z", fill: "currentColor" })
      );
    }
    function Toggle({ label, checked, onChange }) {
      return h("label", { className: "lm-toggle" }, h("span", null, label), h("input", { type: "checkbox", role: "switch", checked, onChange: (e) => onChange(e.target.checked), "aria-label": label }), h("i", { "aria-hidden": true }));
    }
    function Page() {
      const config = useSyncExternalStore(store.subscribe, store.get, store.get);
      const [replay, setReplay] = useState(0), [playing, setPlaying] = useState(false), [message, setMessage] = useState("");
      const preview = useRef(null), file = useRef(null), replayTimer = useRef(0);
      const reduced = win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const supported = Boolean(win.CSS?.highlights && win.Highlight);
      function update(patch) {
        const saved = store.set({ ...patch, mode: "custom" });
        if (!saved) setMessage("\u5F53\u524D\u6D4F\u89C8\u5668\u672A\u5141\u8BB8\u672C\u5730\u5B58\u50A8\uFF1B\u672C\u6B21\u4FEE\u6539\u5DF2\u751F\u6548\uFF0C\u5237\u65B0\u540E\u53EF\u80FD\u4E22\u5931\u3002");
      }
      useEffect(() => {
        const root = preview.current;
        let timer = 0, disposed = false, position = 0;
        setPlaying(true);
        root.removeAttribute("data-streaming");
        root.querySelector("p").textContent = "";
        timer = win.setTimeout(() => {
          if (disposed) return;
          root.setAttribute("data-streaming", "true");
          const chunks = Array.from(new Intl.Segmenter(void 0, { granularity: "grapheme" }).segment(sample), (x) => x.segment);
          function next() {
            if (disposed) return;
            const count = 4 + position % 4;
            root.querySelector("p").append(win.document.createTextNode(chunks.slice(position, position + count).join("")));
            position += count;
            if (position < chunks.length) timer = win.setTimeout(next, 85);
            else timer = win.setTimeout(() => {
              root.removeAttribute("data-streaming");
              setPlaying(false);
            }, Math.max(config.catchUp, config.duration, config.glowDuration, config.colorDuration) + 80);
          }
          next();
        }, 40);
        return () => {
          disposed = true;
          win.clearTimeout(timer);
          root.removeAttribute("data-streaming");
        };
      }, [replay]);
      useEffect(() => {
        win.clearTimeout(replayTimer.current);
        replayTimer.current = win.setTimeout(() => setReplay((value) => value + 1), 180);
        return () => win.clearTimeout(replayTimer.current);
      }, [config]);
      function range(key, label, min, max, step, unit, hint) {
        const id = `lm-${key}`;
        return h(
          "div",
          { className: "lm-control", key },
          h("div", { className: "lm-control-head" }, h("label", { htmlFor: id }, label), h("output", { htmlFor: id }, `${config[key]}${unit}`)),
          h("input", { id, type: "range", min, max, step, value: config[key], disabled: config.bufferedOutput && key === "catchUp", style: { "--lm-range": `${(config[key] - min) / (max - min) * 100}%` }, onChange: (e) => update({ [key]: Number(e.target.value) }), "aria-label": label }),
          hint && h("p", { className: "lm-hint" }, hint)
        );
      }
      function select(key, label, items) {
        return h("label", { className: "lm-select-row" }, h("span", null, label), h("select", { value: config[key], "aria-label": label, onChange: (e) => update({ [key]: e.target.value }) }, items.map(([value, text]) => h("option", { key: value, value }, text))));
      }
      function section(number, title, subtitle, enable, children) {
        return h(
          "section",
          { className: "lm-card", "data-part": enable },
          h("header", { className: "lm-card-head" }, h("div", { className: "lm-step" }, number), h("div", { className: "lm-card-title" }, h("h2", null, title), h("p", null, subtitle)), h(Toggle, { label: `\u542F\u7528${title}`, checked: config[enable], onChange: (value) => update({ [enable]: value }) })),
          h("fieldset", { className: "lm-fields", disabled: !config[enable] }, children)
        );
      }
      function exportConfig() {
        const blob = new win.Blob([JSON.stringify({ plugin: "dsh-lumina", version: 1, settings: config }, null, 2)], { type: "application/json" });
        const url = win.URL.createObjectURL(blob), a = win.document.createElement("a");
        a.href = url;
        a.download = "dsh-lumina.json";
        a.click();
        win.setTimeout(() => win.URL.revokeObjectURL(url), 1e3);
        setMessage("\u5DF2\u5BFC\u51FA\u5F53\u524D\u6548\u679C\u914D\u7F6E\u3002");
      }
      async function importConfig(event) {
        try {
          const chosen = event.target.files?.[0];
          if (!chosen) return;
          if (chosen.size > 32768) throw new Error("\u914D\u7F6E\u6587\u4EF6\u4E0D\u80FD\u8D85\u8FC7 32 KB\u3002");
          const imported = parseConfiguration(await chosen.text());
          const saved = store.set(imported);
          setMessage(saved ? "\u914D\u7F6E\u5DF2\u5BFC\u5165\u5E76\u5E94\u7528\u3002" : "\u914D\u7F6E\u5DF2\u5E94\u7528\uFF0C\u4F46\u6D4F\u89C8\u5668\u672A\u5141\u8BB8\u4FDD\u5B58\u3002");
        } catch (error) {
          setMessage(`\u5BFC\u5165\u5931\u8D25\uFF1A${error.message}`);
        } finally {
          event.target.value = "";
        }
      }
      return h(
        "div",
        { className: "lm-page", "data-lumina-ui": true },
        h("style", null, uiCss),
        h(
          "header",
          { className: "lm-header" },
          h("div", { className: "lm-brand" }, h("div", { className: "lm-brand-mark" }, h(Mark, { size: 28 })), h("div", null, h("p", { className: "lm-eyebrow" }, "DSH LUMINA"), h("h1", null, "\u6D41\u5149\u5410\u5B57"), h("p", { className: "lm-subtitle" }, "\u8BA9\u6BCF\u4E00\u4E2A\u5B57\uFF0C\u4EE5\u4F60\u7684\u65B9\u5F0F\u51FA\u73B0\u3002"))),
          h(Toggle, { label: "\u542F\u7528\u5410\u5B57\u6548\u679C", checked: config.enabled, onChange: (value) => update({ enabled: value }) })
        ),
        h(
          "section",
          { className: "lm-preview-card", "aria-label": "\u5F53\u524D\u6548\u679C\u9884\u89C8" },
          h("div", { className: "lm-preview-top" }, h("div", { className: "lm-preview-label" }, h(Mark, { size: 15 }), h("span", null, "\u6548\u679C\u9884\u89C8"), h("span", { className: "lm-preview-badge" }, config.mode === "custom" ? "\u81EA\u5B9A\u4E49\u7EC4\u5408" : { soft: "\u67D4\u548C", glow: "\u6D41\u5149", aurora: "\u534E\u5F69" }[config.mode] ?? "\u81EA\u5B9A\u4E49\u7EC4\u5408")), h("span", { className: "lm-preview-status" }, h("i", { className: playing ? "is-playing" : "" }), playing ? "\u6B63\u5728\u6F14\u7ECE" : "\u6F14\u7ECE\u5B8C\u6210")),
          h("div", { className: "lm-preview", ref: preview, "data-lumina-preview": "" }, h("div", { className: "lm-preview-markdown markdown" }, h("p", { style: { whiteSpace: "pre-wrap" } }))),
          h("div", { className: "lm-preview-bottom" }, h("div", { className: "lm-preview-summary" }, h("span", null, `${config.speed} \u5B57/\u79D2`), h("span", null, `\u5F3A\u5EA6 ${config.intensity}%`), h("span", { className: "lm-summary-note" }, config.bufferedOutput ? "\u5F02\u6B65\u5300\u901F \xB7 \u8C03\u6574\u81EA\u52A8\u91CD\u64AD" : "\u8C03\u6574\u53C2\u6570\u81EA\u52A8\u91CD\u64AD")), h("button", { type: "button", className: "lm-replay", onClick: () => setReplay((value) => value + 1) }, "\u21BB \u91CD\u64AD\u6548\u679C"))
        ),
        (!supported || reduced || !config.enabled) && h("p", { className: "lm-notice", role: "status" }, !supported ? "\u5F53\u524D\u6D4F\u89C8\u5668\u4E0D\u652F\u6301\u6587\u672C\u9AD8\u4EAE API\uFF0C\u4FDD\u7559\u539F\u751F\u6587\u5B57\u663E\u793A\u3002" : reduced ? "\u7CFB\u7EDF\u5DF2\u5F00\u542F\u201C\u51CF\u5C11\u52A8\u6001\u6548\u679C\u201D\uFF0C\u5F53\u524D\u4F7F\u7528\u539F\u751F\u6587\u5B57\u663E\u793A\u3002" : "\u6548\u679C\u5DF2\u6682\u505C\uFF0C\u6B63\u6587\u4F7F\u7528\u539F\u751F\u6587\u5B57\u663E\u793A\uFF1B\u914D\u7F6E\u4ECD\u53EF\u8C03\u6574\u3002"),
        h(
          "section",
          { className: "lm-presets", "aria-label": "\u6548\u679C\u9884\u8BBE" },
          h("div", null, h("h2", null, "\u9009\u62E9\u9884\u8BBE"), h("p", null, "\u4E00\u952E\u5F00\u59CB\uFF0C\u4E5F\u53EF\u4EE5\u81EA\u7531\u7EC4\u5408\u3002")),
          h("div", { className: "lm-preset-options" }, ...[
            ["soft", "\u67D4\u548C", "\u8F7B\u76C8\u3001\u514B\u5236"],
            ["glow", "\u6D41\u5149", "\u84DD\u7D2B\u8272\u7684\u547C\u5438"],
            ["aurora", "\u534E\u5F69", "\u50CF\u6781\u5149\u4E00\u6837\u5C55\u5F00"]
          ].map(([key, label, caption]) => h("button", { key, type: "button", className: `lm-preset ${config.mode === key ? "is-active" : ""}`, "aria-pressed": config.mode === key, onClick: () => store.set({ ...PRESETS[key], enabled: config.enabled, smoothScroll: config.smoothScroll, scrollDuration: config.scrollDuration, smoothFollow: config.smoothFollow, followDuration: config.followDuration }) }, h("span", { className: `lm-preset-orb lm-orb-${key}` }), h("span", null, h("strong", null, label), h("small", null, caption)))))
        ),
        h("div", { className: "lm-section-label" }, h("div", null, h("span", { className: "lm-section-index" }, "01"), h("strong", null, "\u6587\u5B57\u6548\u679C")), h("span", null, "\u56DB\u4E2A\u6A21\u5757\uFF0C\u72EC\u7ACB\u5F00\u5173\uFF0C\u81EA\u7531\u53E0\u52A0")),
        h(
          "div",
          { className: "lm-grid" },
          section("01", "\u5410\u5B57\u8282\u594F", "\u51B3\u5B9A\u6587\u5B57\u4F55\u65F6\u51FA\u73B0\u3002", "rhythmEnabled", [
            h(Toggle, { label: "\u5F02\u6B65\u5300\u901F\u5410\u5B57", checked: config.bufferedOutput, onChange: (value) => update({ bufferedOutput: value }) }),
            range("speed", "\u5410\u5B57\u901F\u5EA6", 30, 180, 5, " \u5B57/\u79D2"),
            range("catchUp", "\u6700\u5927\u8FFD\u8D76\u5EF6\u8FDF", 100, 1200, 20, " ms", config.bufferedOutput ? "\u5300\u901F\u6A21\u5F0F\u6309\u5B57\u901F\u91CA\u653E\uFF0C\u4E0D\u538B\u7F29\u6392\u961F\u65F6\u95F4\u3002" : "\u7A81\u53D1\u957F\u6587\u672C\u4F1A\u81EA\u52A8\u52A0\u901F\uFF0C\u907F\u514D\u79EF\u538B\u3002")
          ]),
          section("02", "\u6587\u5B57\u5165\u573A", "\u51B3\u5B9A\u6BCF\u4E2A\u5B57\u600E\u6837\u843D\u5B9A\u3002", "revealEnabled", [
            range("duration", "\u5165\u573A\u65F6\u957F", 80, 1200, 20, " ms"),
            range("blur", "\u521D\u59CB\u6A21\u7CCA", 0, 8, 0.25, " px"),
            select("easing", "\u7F13\u52A8\u66F2\u7EBF", [["ease-out", "\u8F7B\u67D4\u51CF\u901F"], ["ease-in-out", "\u5E73\u6ED1\u8D77\u843D"], ["linear", "\u5300\u901F"]])
          ]),
          section("03", "\u6D41\u5149\u914D\u8272", "\u7ED9\u65B0\u5B57\u4E00\u6BB5\u77ED\u6682\u7684\u8272\u5F69\u3002", "colorEnabled", [
            select("colorMode", "\u914D\u8272\u65B9\u5F0F", [["solid", "\u5355\u8272"], ["gradient", "\u4E09\u8272\u6D41\u8F6C"], ["rainbow", "\u5F69\u8679\u8272\u8C31"]]),
            h("div", { className: "lm-colors", key: "colors" }, ...["colorA", "colorB", "colorC"].map((key, index) => h("label", { key }, h("span", null, ["\u8D77\u59CB\u8272", "\u8FC7\u6E21\u8272", "\u7EC8\u70B9\u8272"][index]), h("div", { className: "lm-color" }, h("input", { type: "color", value: config[key], "aria-label": ["\u8D77\u59CB\u8272", "\u8FC7\u6E21\u8272", "\u7EC8\u70B9\u8272"][index], onChange: (e) => update({ [key]: e.target.value }) }), h("code", null, config[key]))))),
            range("colorDuration", "\u8272\u5F69\u505C\u7559", 100, 1600, 20, " ms"),
            range("colorSpread", "\u8272\u5F69\u8DE8\u5EA6", 2, 40, 1, " \u5B57", "\u8DE8\u5EA6\u8D8A\u5C0F\uFF0C\u76F8\u90BB\u6587\u5B57\u7684\u8272\u5F69\u53D8\u5316\u8D8A\u4E30\u5BCC\u3002")
          ]),
          section("04", "\u5149\u6655\u62D6\u5C3E", "\u8BA9\u5149\u7F13\u7F13\u6563\u5F00\u3001\u81EA\u7136\u9000\u573A\u3002", "glowEnabled", [
            range("glowRadius", "\u5149\u6655\u534A\u5F84", 0, 24, 1, " px"),
            range("glowStrength", "\u5149\u6655\u4EAE\u5EA6", 0, 100, 1, "%"),
            range("glowDuration", "\u62D6\u5C3E\u65F6\u957F", 100, 1600, 20, " ms")
          ])
        ),
        h("section", { className: "lm-master" }, h("div", null, h("h2", null, "\u6574\u4F53\u5F3A\u5EA6"), h("p", null, "\u7EDF\u4E00\u7F29\u653E\u4F4D\u79FB\u3001\u6A21\u7CCA\u3001\u7740\u8272\u4E0E\u5149\u6655\uFF1B\u4E0D\u6539\u53D8\u5410\u5B57\u8282\u594F\u3002")), range("intensity", "\u6548\u679C\u5F3A\u5EA6", 0, 100, 1, "%")),
        h("div", { className: "lm-section-label lm-scroll-heading" }, h("div", null, h("span", { className: "lm-section-index" }, "02"), h("strong", null, "\u6EDA\u52A8\u4F53\u9A8C")), h("span", null, "\u6EDA\u8F6E\u4E0E\u81EA\u52A8\u8DDF\u968F\uFF0C\u5206\u522B\u8C03\u6574")),
        h(
          "div",
          { className: "lm-scroll-grid" },
          h("section", { className: "lm-card" }, h("header", { className: "lm-card-head" }, h("div", { className: "lm-card-title" }, h("h2", null, "\u5BF9\u8BDD\u6EDA\u52A8"), h("p", null, "\u9F20\u6807\u6EDA\u8F6E\u5E73\u6ED1\u7F13\u52A8\uFF0C\u4FDD\u7559\u539F\u751F\u81EA\u52A8\u8DDF\u968F\u4E0E\u5386\u53F2\u5B9A\u4F4D\u3002")), h(Toggle, { label: "\u542F\u7528\u5E73\u6ED1\u6EDA\u52A8", checked: config.smoothScroll, onChange: (value) => update({ smoothScroll: value }) })), h("fieldset", { className: "lm-fields", disabled: !config.smoothScroll }, range("scrollDuration", "\u6EDA\u52A8\u7F13\u52A8\u65F6\u957F", 80, 400, 10, " ms", "\u6570\u503C\u8D8A\u5C0F\u54CD\u5E94\u8D8A\u5FEB\uFF0C\u8D8A\u5927\u8D8A\u67D4\u548C\u3002\u89E6\u63A7\u677F\u5C0F\u5E45\u6EDA\u52A8\u3001\u4EE3\u7801\u5757\u5185\u90E8\u6EDA\u52A8\u4FDD\u6301\u539F\u751F\u884C\u4E3A\u3002"))),
          h("section", { className: "lm-card" }, h("header", { className: "lm-card-head" }, h("div", { className: "lm-card-title" }, h("h2", null, "\u5410\u5B57\u81EA\u52A8\u8DDF\u968F"), h("p", null, "\u4E0A\u7FFB\u5373\u6682\u505C\uFF0C\u53EA\u6709\u624B\u52A8\u6EDA\u52A8\u5230\u771F\u6B63\u5E95\u90E8\u624D\u6062\u590D\u3002")), h(Toggle, { label: "\u542F\u7528\u5410\u5B57\u5E73\u6ED1\u8DDF\u968F", checked: config.smoothFollow, onChange: (value) => update({ smoothFollow: value }) })), h("fieldset", { className: "lm-fields", disabled: !config.smoothFollow }, range("followDuration", "\u81EA\u52A8\u8DDF\u968F\u7F13\u52A8\u65F6\u957F", 80, 600, 20, " ms", "\u9ED8\u8BA4 240 ms\u3002\u6587\u5B57\u589E\u957F\u65F6\u5E73\u6ED1\u4E0B\u79FB\uFF1B\u624B\u52A8\u6D4F\u89C8\u7ACB\u5373\u63A5\u7BA1\uFF0C\u4E0D\u4F1A\u88AB\u65B0\u6587\u5B57\u62C9\u56DE\u5E95\u90E8\u3002")))
        ),
        h(
          "footer",
          { className: "lm-footer" },
          h("div", { className: "lm-footnote" }, h("strong", null, "\u914D\u7F6E\u5DF2\u81EA\u52A8\u4FDD\u5B58\u5728\u6B64\u6D4F\u89C8\u5668"), h("p", null, "\u5BFC\u51FA\u914D\u7F6E\uFF0C\u968F\u65F6\u5E26\u5230\u53E6\u4E00\u53F0\u8BBE\u5907\u3002")),
          h("div", { className: "lm-footer-actions" }, h("button", { type: "button", onClick: exportConfig }, "\u5BFC\u51FA\u914D\u7F6E"), h("button", { type: "button", onClick: () => file.current.click() }, "\u5BFC\u5165\u914D\u7F6E"), h("button", { type: "button", onClick: () => {
            store.reset();
            setMessage("\u5DF2\u6062\u590D\u6D41\u5149\u9ED8\u8BA4\u6548\u679C\u3002");
          } }, "\u6062\u590D\u9ED8\u8BA4"), h("input", { ref: file, type: "file", accept: ".json,application/json", hidden: true, onChange: importConfig, "aria-label": "\u5BFC\u5165 Lumina \u914D\u7F6E" }))
        ),
        h("p", { className: "lm-message", role: "status", "aria-live": "polite" }, message),
        h("p", { className: "lm-version" }, "dsh-lumina \xB7 0.1.7")
      );
    }
    return { Page, Mark };
  }

  // src/client.js
  window.__ModuleLoader__.load({
    id: "dsh-lumina",
    factory(require2) {
      const React = require2("react"), store = createSettingsStore(window);
      const { Page, Mark } = createUI(React, store, window);
      return { inject: ["slots"], apply(ctx) {
        ctx.effect(() => {
          const buffering = attachOutputBuffer(document, { settings: store.get() });
          const images = attachImageSkeletons(document, { settings: store.get() });
          const rich = attachRichGlow(document, { settings: store.get() });
          const engine = attachLumina(document, { settings: store.get(), onNativeFallback: (element) => rich.pulse(element) });
          const following = attachSmoothFollow(document, { settings: store.get() });
          const scrolling = attachSmoothScroll(document, { settings: store.get(), readerWrite: (element, operation) => following.readerWrite(element, operation) });
          const unsubscribe = store.subscribe(() => {
            buffering.configure(store.get());
            images.configure(store.get());
            engine.configure(store.get());
            rich.configure(store.get());
            scrolling.configure(store.get());
            following.configure(store.get());
          });
          const section = ctx.slots.inject("settings.section", () => ctx.slots.register({ name: "settings.section", id: "dsh-lumina", order: 45, label: () => "\u6D41\u5149\u5410\u5B57" }, Page));
          const icon = ctx.slots.inject("settings.section.icon", () => ctx.slots.register({ name: "settings.section.icon", id: "dsh-lumina" }, Mark));
          return () => {
            unsubscribe();
            section?.();
            icon?.();
            buffering.dispose();
            images.dispose();
            engine.dispose();
            rich.dispose();
            scrolling.dispose();
            following.dispose();
          };
        }, "dsh-lumina: streaming effects and settings");
      } };
    }
  });
})();

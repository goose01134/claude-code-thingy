/* ==========================================================================
   LUMINOS UI toolkit: builders for every reusable component.
   Apps never hand-roll a switch, dialog or list row; they call these.
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h;
  const ui = (L.ui = {});

  /* ---- Press feedback (light bloom at the touch point) ------------------ */
  let pressed = null;
  document.addEventListener("pointerdown", (e) => {
    const t = e.target.closest && e.target.closest(".tap");
    if (!t || !t.closest("#screen, .lum-preview")) return;
    const r = t.getBoundingClientRect();
    t.style.setProperty("--px", ((e.clientX - r.left) / r.width) * 100 + "%");
    t.style.setProperty("--py", ((e.clientY - r.top) / r.height) * 100 + "%");
    t.classList.add("pressing");
    pressed = { el: t, x: e.clientX, y: e.clientY };
    if (L.settings.get("touchSounds")) L.sound.play("tap", "system");
  }, true);
  const release = () => { if (pressed) { pressed.el.classList.remove("pressing"); pressed = null; } };
  window.addEventListener("pointerup", release, true);
  window.addEventListener("pointercancel", release, true);
  window.addEventListener("pointermove", (e) => { if (pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 10) release(); }, true);

  /* ---- Back stack for transient UI (dialogs, sheets, menus) ------------- */
  const backStack = [];
  L.backStack = {
    push(close, host) { const entry = { close, host }; backStack.push(entry); return () => { const i = backStack.indexOf(entry); if (i >= 0) backStack.splice(i, 1); }; },
    /** Pop the top entry whose host is visible; returns true if handled. */
    pop(isVisible) {
      for (let i = backStack.length - 1; i >= 0; i--) {
        const e = backStack[i];
        if (!e.host || !e.host.isConnected) { backStack.splice(i, 1); continue; }
        if (isVisible(e.host)) { backStack.splice(i, 1); e.close(); return true; }
      }
      return false;
    },
    closeIn(host) { for (let i = backStack.length - 1; i >= 0; i--) if (host.contains(backStack[i].host)) { const e = backStack.splice(i, 1)[0]; e.close(); } },
  };
  const sysHost = () => document.getElementById("overlays");

  /* ---- Basic components ------------------------------------------------- */
  ui.iconBtn = (icon, onClick, opts = {}) =>
    h("button.icon-btn.tap", { "aria-label": opts.label || icon, class: opts.cls, onclick: onClick, title: opts.label || "" }, L.icon(icon, opts.size || 24));

  ui.button = (label, opts = {}) =>
    h("button.btn.tap", { class: "btn-" + (opts.variant || "filled") + (opts.block ? " block" : "") + (opts.cls ? " " + opts.cls : ""), onclick: opts.onClick, disabled: opts.disabled },
      opts.icon && L.icon(opts.icon, 20), label);

  ui.switchEl = (checked, onChange) => {
    const el = h("button.switch", { role: "switch", "aria-checked": String(!!checked), "aria-label": "Toggle" });
    el.set = (v) => el.setAttribute("aria-checked", String(!!v));
    el.get = () => el.getAttribute("aria-checked") === "true";
    el.addEventListener("click", (e) => { e.stopPropagation(); const v = !el.get(); el.set(v); onChange && onChange(v); });
    return el;
  };

  ui.avatar = (name, size = 40, hue) =>
    h("div.avatar", { style: { "--size": size + "px", "--hue": hue || L.avatarColor(name) } }, L.initials(name));

  ui.empty = (icon, title, text) => h("div.empty", L.icon(icon, 44, { stroke: 1.5 }), h("b", title), text && h("span.t-small", text));

  /** A list row. trail may be a string, node, or 'chevron'. */
  ui.row = (o) => {
    const iconEl = o.avatar ? ui.avatar(o.avatar, 40)
      : o.icon ? h("span.row-icon", { class: o.iconStyle || "", style: o.hue ? { "--hue": o.hue } : null }, L.icon(o.icon, o.iconStyle === "bare" ? 24 : 20))
      : o.lead || null;
    const trail = o.trail === "chevron" ? L.icon("chevron-right", 20) : o.trail;
    const el = h(o.onClick ? "button.row.tap" : "div.row", {
      class: (iconEl ? "has-icon " : "") + (o.cls || ""), onclick: o.onClick, "aria-label": o.label,
    }, iconEl, h("span.row-text", h("span.row-title", o.title), o.sub && h("span.row-sub", o.sub)), trail != null && h("span.row-trail", trail));
    if (o.onLong) L.gesture(el, { long: () => o.onLong(el) });
    return el;
  };

  ui.group = (rows, label) => [label && h("div.section-label", label), h("div.group", rows)];

  /** Switch row bound to a settings key (or get/set pair). */
  ui.switchRow = (o) => {
    const get = o.get || (() => L.settings.get(o.key));
    const set = o.set || ((v) => L.settings.set(o.key, v));
    const sw = ui.switchEl(get(), (v) => set(v));
    const row = ui.row(Object.assign({}, o, { trail: sw, onClick: () => sw.click() }));
    if (o.key) {
      const off = L.on("set:" + o.key, (v) => sw.set(v));
      row._cleanup = off;
    }
    row.sw = sw;
    return row;
  };

  /** The light slider. value 0..1 */
  ui.slider = (o = {}) => {
    const el = h("div.lslider", { class: o.vertical ? "vertical" : "", role: "slider", tabindex: 0, "aria-label": o.label || "Level", "aria-valuemin": 0, "aria-valuemax": 100 },
      h("div.fill"), o.icon && L.icon(o.icon, 20));
    let v = o.value ?? 0.5;
    const paint = () => { el.style.setProperty("--v", v); el.setAttribute("aria-valuenow", Math.round(v * 100)); };
    el.set = (nv) => { v = L.clamp(nv, 0, 1); paint(); };
    el.setIcon = (name) => { const old = el.querySelector(".ic"); if (old) old.replaceWith(L.icon(name, 20)); };
    const fromPoint = (i) => {
      const r = el.getBoundingClientRect();
      if (o.vertical) return 1 - (i.e.clientY - r.top) / r.height;
      return (i.e.clientX - r.left) / r.width;
    };
    const update = (nv, final) => { el.set(nv); o.onInput && o.onInput(v); if (final && o.onChange) o.onChange(v); };
    L.gesture(el, {
      axis: o.vertical ? "y" : "x",
      start: (i) => update(fromPoint(i)),
      move: (i) => update(fromPoint(i)),
      end: () => o.onChange && o.onChange(v),
    });
    el.addEventListener("click", (e) => {
      const r = el.getBoundingClientRect();
      update(o.vertical ? 1 - (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width, true);
    });
    el.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05 }[e.key];
      if (d) { e.preventDefault(); e.stopPropagation(); update(v + d, true); }
    });
    paint();
    return el;
  };

  /** Bottom tab bar. items: [{id,label,icon}] */
  ui.tabs = (items, onSelect, initial) => {
    const el = h("nav.tabbar", { role: "tablist" });
    const btns = {};
    for (const it of items) {
      btns[it.id] = h("button.tab.tap", { role: "tab", "aria-selected": "false", onclick: () => el.select(it.id) }, L.icon(it.icon, 22), it.label);
      el.appendChild(btns[it.id]);
    }
    el.select = (id, silent) => {
      for (const k in btns) btns[k].setAttribute("aria-selected", String(k === id));
      el.current = id;
      if (!silent) onSelect(id);
    };
    if (initial) el.select(initial, true);
    return el;
  };

  ui.seg = (options, value, onChange) => {
    const el = h("div.seg", { role: "radiogroup" });
    const paint = () => Array.from(el.children).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === String(value))));
    for (const o of options) el.appendChild(h("button.tap", { "data-v": o.value, onclick: () => { value = o.value; paint(); onChange(o.value); } }, o.label));
    el.set = (v) => { value = v; paint(); };
    paint();
    return el;
  };

  ui.chip = (label, pressed, onClick, icon) =>
    h("button.chip.tap", { "aria-pressed": String(!!pressed), onclick: onClick }, icon && L.icon(icon, 16), label);

  ui.field = (o) => {
    const input = o.multiline
      ? h("textarea.input", { placeholder: o.placeholder || "", rows: o.rows || 5, id: o.id })
      : h("input.input", { type: o.type || "text", placeholder: o.placeholder || "", inputmode: o.inputmode, id: o.id, autocomplete: "off", maxlength: o.maxlength });
    input.value = o.value ?? "";
    if (o.onInput) input.addEventListener("input", () => o.onInput(input.value));
    const el = h("label.field", o.label && h("span", o.label), input);
    return { el, input };
  };

  ui.appTile = (app, size = 54) => {
    const tile = h("div.app-tile", { class: app.tile === "paper" ? "paper" : "", style: { "--size": size + "px", "--c1": app.c1, "--c2": app.c2 } });
    if (app.renderTile) app.renderTile(tile, size);
    else tile.appendChild(L.icon(app.glyph, 24, { stroke: 2 }));
    return tile;
  };

  /** Arc progress ring (the LUMINOS sun-path motif). */
  ui.arcRing = (size, stroke, value = 0) => {
    const r = (size - stroke) / 2, c = 2 * Math.PI * r;
    const el = h("div.arc-ring", { style: { width: size + "px", height: size + "px", position: "relative" } });
    el.innerHTML = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="transform:rotate(-90deg)"><circle class="track" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"/><circle class="value" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - value)}"/></svg>`;
    const v = el.querySelector(".value");
    el.set = (x) => v.setAttribute("stroke-dashoffset", c * (1 - L.clamp(x, 0, 1)));
    return el;
  };

  /* ---- Page with collapsing large title --------------------------------- */
  ui.page = (o = {}) => {
    const titleEl = h("span.title", o.title || "");
    const actions = h("div", { style: "display:flex;align-items:center" }, o.actions || []);
    const bar = h("header.app-bar",
      o.back && ui.iconBtn("arrow-left", () => (typeof o.back === "function" ? o.back() : L.am.back()), { label: "Back" }),
      titleEl, actions);
    const body = h("div.page-body.scroll-y");
    const large = o.large !== false && o.title ? h("div.large-title", o.title, o.subtitle && h("small", o.subtitle)) : null;
    if (large) body.appendChild(large);
    if (o.body) L.append(body, [o.body]);
    const el = h("section.page", { class: (large ? "has-large " : "") + (o.cls || "") }, o.hideBar ? null : bar, body, o.after);
    if (large) body.addEventListener("scroll", () => el.classList.toggle("collapsed", body.scrollTop > 36), { passive: true });
    else el.classList.add("collapsed-never");
    return {
      el, body, bar, actions,
      setTitle(t) { titleEl.textContent = t; if (large) large.firstChild.textContent = t; },
      onShow: o.onShow, onDestroy: o.onDestroy,
    };
  };

  /* ---- In-app navigation stack ------------------------------------------ */
  ui.Stack = class {
    constructor() { this.el = h("div.stack", { style: "position:absolute;inset:0;overflow:hidden" }); this.pages = []; }
    get depth() { return this.pages.length; }
    get top() { return this.pages[this.pages.length - 1]; }
    push(page, animate = true) {
      const prev = this.top;
      page.el.style.zIndex = this.pages.length + 1;
      this.pages.push(page);
      this.el.appendChild(page.el);
      page.onShow && page.onShow();
      if (prev && animate) {
        L.animate(page.el, [{ transform: "translateX(100%)", boxShadow: "0 0 0 rgba(0,0,0,0)" }, { transform: "translateX(0)", boxShadow: "-12px 0 30px rgba(0,0,0,.12)" }], { duration: 340, easing: "out", commit: false });
        L.animate(prev.el, [{ transform: "translateX(0)", filter: "brightness(1)" }, { transform: "translateX(-28%)", filter: "brightness(.92)" }], { duration: 340, easing: "out", commit: false })
          .then(() => { if (this.top !== prev) prev.el.style.visibility = "hidden"; });
      } else if (prev) prev.el.style.visibility = "hidden";
      return page;
    }
    pop(animate = true) {
      if (this.pages.length < 2) return false;
      const top = this.pages.pop(), prev = this.top;
      prev.el.style.visibility = "";
      prev.onShow && prev.onShow();
      L.backStack.closeIn(top.el);
      const done = () => { top.el.remove(); top.onDestroy && top.onDestroy(); };
      if (animate) {
        L.animate(prev.el, [{ transform: "translateX(-28%)", filter: "brightness(.92)" }, { transform: "translateX(0)", filter: "brightness(1)" }], { duration: 300, easing: "out", commit: false });
        L.animate(top.el, [{ transform: "translateX(0)" }, { transform: "translateX(100%)" }], { duration: 300, easing: "standard", keep: true }).then(done);
      } else done();
      return true;
    }
    popToRoot() { while (this.pages.length > 1) this.pop(false); }
    back() { return this.pop(); }
  };

  /* ---- Dialog ----------------------------------------------------------- */
  ui.dialog = (o) => new Promise((resolve) => {
    const host = o.host || sysHost();
    let done = false;
    const close = (val) => {
      if (done) return; done = true; off();
      L.animate(layer.firstChild, [{ opacity: 1 }, { opacity: 0 }], { duration: 160 });
      L.animate(box, [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(.96)" }], { duration: 160, easing: "in" }).then(() => layer.remove());
      resolve(val);
    };
    const body = typeof o.body === "string" ? h("div.dialog-body", o.body) : h("div.dialog-body", o.body);
    const actions = (o.actions || [{ label: "OK", value: true }]).map((a) =>
      ui.button(a.label, { variant: a.variant || "text", cls: a.danger ? "danger-text" : "", onClick: () => { if (a.onClick && a.onClick() === false) return; close(a.value); } }));
    const box = h("div.dialog", { role: "dialog", "aria-modal": "true", "aria-label": o.title }, o.title && h("h3", o.title), body, h("div.dialog-actions", actions));
    const layer = h("div.dialog-layer", h("div.scrim", { onclick: () => o.dismissable !== false && close(o.cancelValue ?? null) }), box);
    host.appendChild(layer);
    const off = L.backStack.push(() => close(o.cancelValue ?? null), layer);
    L.animate(layer.firstChild, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    L.animate(box, [{ opacity: 0, transform: "scale(.92)" }, { opacity: 1, transform: "scale(1)" }], { duration: 280, easing: "out" });
    const first = box.querySelector("input, textarea");
    if (first) setTimeout(() => first.focus(), 60);
    if (o.onOpen) o.onOpen(box, close);
  });

  ui.confirm = (title, body, okLabel = "OK", danger, host) =>
    ui.dialog({ title, body, host, cancelValue: false, actions: [{ label: "Cancel", value: false }, { label: okLabel, value: true, variant: danger ? "text" : "text", danger }] });

  ui.prompt = (o) => {
    const f = ui.field({ value: o.value || "", placeholder: o.placeholder || "", label: o.label, type: o.type });
    f.input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); f.input.closest(".dialog").querySelector(".dialog-actions .btn:last-child").click(); } });
    return ui.dialog({
      title: o.title, host: o.host, cancelValue: null, body: [o.message && h("p", { style: "margin:0 0 12px" }, o.message), f.el],
      actions: [{ label: "Cancel", value: null }, { label: o.ok || "Save", onClick: () => { o._v = f.input.value; }, value: undefined }],
    }).then((v) => (v === null ? null : o._v ?? f.input.value));
  };

  /* ---- Bottom sheet ----------------------------------------------------- */
  ui.sheet = (o) => {
    const host = o.host || sysHost();
    const body = h("div.sheet-body.scroll-y", o.body);
    const sheet = h("div.sheet", { role: "dialog", "aria-label": o.title || "Sheet" }, h("div.sheet-handle"), o.title && h("h3", o.title), body);
    const scrim = h("div.scrim", { onclick: () => close() });
    const layer = h("div.sheet-layer", scrim, sheet);
    host.appendChild(layer);
    let closed = false;
    const close = () => {
      if (closed) return; closed = true; off();
      L.animate(scrim, [{ opacity: getComputedStyle(scrim).opacity }, { opacity: 0 }], { duration: 200 });
      L.animate(sheet, [{ transform: getComputedStyle(sheet).transform === "none" ? "translateY(0)" : getComputedStyle(sheet).transform }, { transform: "translateY(100%)" }], { duration: 240, easing: "in", keep: true })
        .then(() => { layer.remove(); o.onClose && o.onClose(); });
    };
    const off = L.backStack.push(close, layer);
    L.animate(scrim, [{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
    L.animate(sheet, [{ transform: "translateY(100%)" }, { transform: "translateY(0)" }], { duration: 340, easing: "out" });
    L.gesture(sheet, {
      axis: "y",
      accept: (i) => i.dy > 0 && body.scrollTop <= 0,
      move: (i) => { sheet.style.transform = `translateY(${Math.max(0, i.dy)}px)`; },
      end: (i) => {
        if (i.dy > 120 || i.vy > 0.6) close();
        else { L.animate(sheet, [{ transform: sheet.style.transform }, { transform: "translateY(0)" }], { duration: 220, easing: "out" }); sheet.style.transform = ""; }
      },
    });
    return { close, el: sheet, body };
  };

  /* ---- Popup menu ------------------------------------------------------- */
  ui.menu = (anchor, items, o = {}) => {
    const host = o.host || sysHost();
    const screen = document.getElementById("screen");
    const s = (L.device && L.device.scale) || 1;
    const sr = screen.getBoundingClientRect(), ar = anchor.getBoundingClientRect();
    const layer = h("div.menu-layer", { onclick: (e) => { if (e.target === layer) close(); } });
    const menu = h("div.menu", { role: "menu" }, items.filter(Boolean).map((it) =>
      h("button.menu-item.tap", { role: "menuitem", class: it.danger ? "danger" : "", onclick: () => { close(); it.onClick && it.onClick(); } }, it.icon && L.icon(it.icon, 20), it.label)));
    layer.appendChild(menu);
    host.appendChild(layer);
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    let x = (ar.right - sr.left) / s - mw, y = (ar.bottom - sr.top) / s - 6;
    if (o.at) { x = o.at.x; y = o.at.y; }
    x = L.clamp(x, 8, 360 - mw - 8);
    let origin = "top right";
    if (y + mh > 630) { y = Math.max(30, ((ar.top - sr.top) / s) - mh + 6); origin = "bottom right"; }
    menu.style.left = x + "px"; menu.style.top = y + "px"; menu.style.transformOrigin = origin;
    let closed = false;
    const close = () => {
      if (closed) return; closed = true; off();
      L.animate(menu, [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(.94)" }], { duration: 120 }).then(() => layer.remove());
    };
    const off = L.backStack.push(close, layer);
    L.animate(menu, [{ opacity: 0, transform: "scale(.86)" }, { opacity: 1, transform: "scale(1)" }], { duration: 200, easing: "out" });
    return { close };
  };

  /* ---- Toast ------------------------------------------------------------ */
  let toastEl = null, toastTimer = 0;
  ui.toast = (text, o = {}) => {
    const host = document.getElementById("overlays");
    if (toastEl) toastEl.remove();
    clearTimeout(toastTimer);
    toastEl = h("div.toast", { role: "status" }, h("span", { style: "flex:1" }, text),
      o.action && ui.button(o.action, { variant: "text", onClick: () => { o.onAction && o.onAction(); hide(); } }));
    if (!o.action) toastEl.style.paddingRight = "18px";
    host.appendChild(toastEl);
    const el = toastEl;
    L.animate(el, [{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: 260, easing: "out" });
    const hide = () => {
      if (!el.isConnected) return;
      L.animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).then(() => el.remove());
    };
    toastTimer = setTimeout(hide, o.duration || (o.action ? 4500 : 2600));
  };

  /* ---- Wheel picker ----------------------------------------------------- */
  ui.wheel = (values, index, onChange) => {
    const el = h("div.wheel.scroll-y", { tabindex: 0, role: "listbox" }, h("div.wheel-pad"), values.map((v) => h("div.wheel-item", String(v))), h("div.wheel-pad"));
    const items = () => el.querySelectorAll(".wheel-item");
    let cur = index, t = 0;
    const mark = () => items().forEach((it, i) => it.classList.toggle("on", i === cur));
    el.value = () => cur;
    el.set = (i, smooth) => { cur = L.clamp(i, 0, values.length - 1); el.scrollTo({ top: cur * 48, behavior: smooth ? "smooth" : "auto" }); mark(); };
    el.addEventListener("scroll", () => {
      const i = L.clamp(Math.round(el.scrollTop / 48), 0, values.length - 1);
      if (i !== cur) { cur = i; mark(); onChange && onChange(i); }
      clearTimeout(t);
      t = setTimeout(() => { if (Math.abs(el.scrollTop - cur * 48) > 1) el.scrollTo({ top: cur * 48, behavior: "smooth" }); }, 140);
    }, { passive: true });
    el.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); el.set(cur + 1, true); } if (e.key === "ArrowUp") { e.preventDefault(); el.set(cur - 1, true); } });
    requestAnimationFrame(() => el.set(index));
    // A wheel built while hidden (display:none) can't scroll; snap it once it gets a size.
    if (window.ResizeObserver) new ResizeObserver(() => { if (el.clientHeight && Math.abs(el.scrollTop - cur * 48) > 1) el.scrollTop = cur * 48; }).observe(el);
    mark();
    return el;
  };

  /** Time picker (wheels). Returns element with .value() -> {h, m} (24h). */
  ui.timePicker = (hh = 7, mm = 0) => {
    const use24 = L.settings.get("use24h");
    const hours = use24 ? Array.from({ length: 24 }, (_, i) => L.pad(i)) : Array.from({ length: 12 }, (_, i) => String(i + 1));
    const mins = Array.from({ length: 60 }, (_, i) => L.pad(i));
    let pm = hh >= 12;
    const hw = ui.wheel(hours, use24 ? hh : (hh + 11) % 12, null);
    const mw = ui.wheel(mins, mm, null);
    const ap = use24 ? null : ui.seg([{ value: "AM", label: "AM" }, { value: "PM", label: "PM" }], pm ? "PM" : "AM", (v) => { pm = v === "PM"; });
    if (ap) { ap.style.cssText = "flex-direction:column;margin:0 0 0 8px;width:64px;border-radius:16px"; Array.from(ap.children).forEach((b) => (b.style.borderRadius = "12px")); }
    const el = h("div.wheel-row", hw, h("span.wheel-sep", ":"), mw, ap);
    el.value = () => {
      let H = hw.value();
      if (!use24) H = (H + 1) % 12 + (pm ? 12 : 0);
      return { h: H, m: mw.value() };
    };
    return el;
  };
})(window.L = window.L || {});

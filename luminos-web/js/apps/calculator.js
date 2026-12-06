/* ==========================================================================
   Calculator: live result, history, scientific row.
   Expressions are parsed by a small recursive-descent parser (no eval).
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h;

  /* ---- Parser --------------------------------------------------------------- */
  const FUNCS = { "sin": 1, "cos": 1, "tan": 1, "ln": 1, "log": 1, "√": 1 };
  function tokenize(s) {
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === " ") { i++; continue; }
      if (/[0-9.]/.test(c)) {
        let j = i; while (j < s.length && /[0-9.]/.test(s[j])) j++;
        const ex = /^e[+\-−]?\d+/.exec(s.slice(j));
        if (ex) { out.push({ t: "num", v: parseFloat(s.slice(i, j) + ex[0].replace("−", "-")) }); i = j + ex[0].length; continue; }
        const txt = s.slice(i, j);
        if ((txt.match(/\./g) || []).length > 1) throw new Error("format");
        out.push({ t: "num", v: txt === "." ? 0 : parseFloat(txt) }); i = j; continue;
      }
      if ("+−×÷^%!()".includes(c)) { out.push({ t: c }); i++; continue; }
      if (c === "-") { out.push({ t: "−" }); i++; continue; }
      if (c === "*") { out.push({ t: "×" }); i++; continue; }
      if (c === "/") { out.push({ t: "÷" }); i++; continue; }
      if (c === "π") { out.push({ t: "num", v: Math.PI }); i++; continue; }
      if (c === "e") { out.push({ t: "num", v: Math.E }); i++; continue; }
      if (c === "√") { out.push({ t: "fn", v: "√" }); i++; continue; }
      const m = /^(sin|cos|tan|ln|log)/.exec(s.slice(i));
      if (m) { out.push({ t: "fn", v: m[1] }); i += m[1].length; continue; }
      throw new Error("format");
    }
    return out;
  }
  function fact(n) {
    if (n < 0 || !Number.isInteger(n)) throw new Error("domain");
    if (n > 170) return Infinity;
    let r = 1; for (let k = 2; k <= n; k++) r *= k; return r;
  }
  function evaluate(src, deg) {
    const tk = tokenize(src);
    let p = 0;
    const peek = () => tk[p], next = () => tk[p++];
    const startsPrimary = (t) => t && (t.t === "num" || t.t === "(" || t.t === "fn");
    const toRad = (x) => (deg ? (x * Math.PI) / 180 : x);
    function expr() {
      let v = term();
      while (peek() && (peek().t === "+" || peek().t === "−")) {
        const op = next().t, r = term();
        v = op === "+" ? v + r : v - r;
      }
      return v;
    }
    function term() {
      let v = unary();
      for (;;) {
        const t = peek();
        if (t && (t.t === "×" || t.t === "÷")) {
          next(); const r = unary();
          if (t.t === "÷" && r === 0) throw new Error("div0");
          v = t.t === "×" ? v * r : v / r;
        } else if (startsPrimary(t)) v = v * unary();
        else return v;
      }
    }
    function unary() {
      if (peek() && peek().t === "−") { next(); return -unary(); }
      if (peek() && peek().t === "+") { next(); return unary(); }
      return power();
    }
    function power() {
      const b = postfix();
      if (peek() && peek().t === "^") { next(); return Math.pow(b, unary()); }
      return b;
    }
    function postfix() {
      let v = primary();
      while (peek() && (peek().t === "%" || peek().t === "!")) v = next().t === "%" ? v / 100 : fact(v);
      return v;
    }
    function primary() {
      const t = next();
      if (!t) throw new Error("incomplete");
      if (t.t === "num") return t.v;
      if (t.t === "(") { const v = expr(); if (peek() && peek().t === ")") next(); return v; }
      if (t.t === "fn") {
        const a = postfix();
        switch (t.v) {
          case "sin": return clean(Math.sin(toRad(a)));
          case "cos": return clean(Math.cos(toRad(a)));
          case "tan": { const c = Math.cos(toRad(a)); if (Math.abs(c) < 1e-12) throw new Error("domain"); return clean(Math.tan(toRad(a))); }
          case "ln": if (a <= 0) throw new Error("domain"); return Math.log(a);
          case "log": if (a <= 0) throw new Error("domain"); return Math.log10(a);
          case "√": if (a < 0) throw new Error("domain"); return Math.sqrt(a);
        }
      }
      throw new Error("format");
    }
    const clean = (x) => (Math.abs(x) < 1e-12 ? 0 : x);
    if (!tk.length) throw new Error("incomplete");
    const v = expr();
    if (p < tk.length) throw new Error(tk[p].t === ")" ? "format" : "format");
    if (!isFinite(v)) throw new Error(isNaN(v) ? "domain" : "big");
    return v;
  }
  const MSG = { div0: "Can't divide by 0", domain: "Not defined", big: "Number too large", format: "Format error", incomplete: "" };

  function fmt(v) {
    if (Object.is(v, -0)) v = 0;
    const a = Math.abs(v);
    if (a !== 0 && (a >= 1e12 || a < 1e-7)) return v.toExponential(6).replace(/\.?0+e/, "e").replace("e+", "e");
    let s = String(parseFloat(v.toPrecision(12)));
    if (s.includes("e")) return s;
    const [i, d] = s.split(".");
    const neg = i.startsWith("-");
    const grouped = (neg ? i.slice(1) : i).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "−" : "") + grouped + (d ? "." + d : "");
  }
  const plain = (v) => { let s = String(parseFloat(v.toPrecision(12))); return s.includes("e") ? v.toPrecision(12).replace(/\.?0+$/, "") : s.replace("-", "−"); };
  /* Pretty-print the raw expression (thousands separators inside numbers). */
  const pretty = (s) => s.replace(/\d+(?:\.\d*)?/g, (m) => { const [i, d] = m.split("."); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (d !== undefined ? "." + d : ""); });

  L.calc = { evaluate, fmt }; // exposed for tests and the drawer search

  L.apps.define("calculator", {
    create(ctx) {
      const store = ctx.data;
      const st = store.get({ expr: "", history: [], deg: true, sci: false });
      let expr = st.expr, justEvaluated = false;
      const save = () => store.set({ expr, history: st.history, deg: st.deg, sci: st.sci });

      const exprEl = h("div.calc-expr", { "aria-live": "polite" });
      const resEl = h("div.calc-result");
      const display = h("div.calc-display.tap", exprEl, resEl);
      const histBtn = L.ui.iconBtn("history", () => toggleHistory(), { label: "History" });
      const degBtn = h("button.calc-deg.tap", { onclick: () => { st.deg = !st.deg; save(); paintMode(); paint(); } });
      const sciBtn = L.ui.iconBtn("chevron-down", () => { st.sci = !st.sci; save(); paintMode(); }, { label: "Scientific functions" });
      const top = h("div.calc-top", histBtn, degBtn, h("span", { style: "flex:1" }), sciBtn);

      const KEYS = [
        ["AC", "fn"], ["( )", "fn"], ["%", "op"], ["÷", "op"],
        ["7"], ["8"], ["9"], ["×", "op"],
        ["4"], ["5"], ["6"], ["−", "op"],
        ["1"], ["2"], ["3"], ["+", "op"],
        ["±", "fn"], ["0"], ["."], ["=", "eq"],
      ];
      const SCI = ["√", "π", "^", "!", "e", "sin", "cos", "tan", "ln", "log"];
      const sciRow = h("div.calc-sci", SCI.map((k) => h("button.ck.sci.tap", { onclick: () => press(k), "aria-label": k }, k === "^" ? h("span", { html: "x<sup>y</sup>" }) : k)));
      const acKey = h("button.ck.fn.tap", { onclick: () => press("AC") }, "AC");
      const pad = h("div.calc-pad", KEYS.map(([k, kind]) => {
        if (k === "AC") return acKey;
        return h("button.ck.tap", { class: kind || "num", onclick: () => press(k), "aria-label": k === "−" ? "minus" : k === "( )" ? "parentheses" : k }, k);
      }));
      L.gesture(acKey, { long: () => { expr = ""; justEvaluated = false; paint(); } });

      const histList = h("div.calc-hist-list.scroll-y");
      const histPanel = h("div.calc-hist", histList, h("div.calc-hist-foot",
        L.ui.button("Clear history", { variant: "text", onClick: () => { st.history = []; save(); renderHistory(); } }),
        L.ui.button("Close", { variant: "tonal", onClick: () => toggleHistory(false) })));
      let histOpen = false;
      const toggleHistory = (v = !histOpen) => {
        histOpen = v;
        renderHistory();
        histPanel.classList.toggle("open", v);
        histBtn.classList.toggle("accent", v);
      };
      const renderHistory = () => {
        L.clear(histList);
        if (!st.history.length) { histList.appendChild(L.ui.empty("history", "No history yet", "Calculations you finish with = appear here.")); return; }
        st.history.slice().reverse().forEach((e) => histList.appendChild(h("button.calc-hist-item.tap", { onclick: () => { insert(e.result, true); toggleHistory(false); } },
          h("span", pretty(e.expr)), h("b", "= " + fmt(e.value)))));
      };

      ctx.root.appendChild(h("div.calc", h("div.calc-head", top, display, histPanel), sciRow, pad));

      const paintMode = () => {
        degBtn.textContent = st.deg ? "DEG" : "RAD";
        sciRow.hidden = !st.sci;
        sciBtn.replaceChildren(L.icon(st.sci ? "chevron-up" : "chevron-down", 24));
        ctx.root.querySelector(".calc").classList.toggle("sci-on", st.sci);
      };

      const lastChar = () => expr.slice(-1);
      const isOp = (c) => "+−×÷^".includes(c);
      const openCount = () => (expr.match(/\(/g) || []).length - (expr.match(/\)/g) || []).length;
      const insert = (s, replace) => { if (replace || justEvaluated && /[0-9.π(e√sctl]/.test(s[0])) expr = ""; justEvaluated = false; expr += s; paint(); };
      const press = (k) => {
        switch (k) {
          case "AC": {
            if (justEvaluated || !expr) expr = "";
            else { const m = /(sin|cos|tan|ln|log|√)\($/.exec(expr); expr = m ? expr.slice(0, -m[0].length) : expr.slice(0, -1); }
            justEvaluated = false; break;
          }
          case "=": return equals();
          case "( )": {
            const c = lastChar();
            if (openCount() > 0 && (/[0-9)π%!e]/.test(c))) expr += ")";
            else { if (justEvaluated) justEvaluated = false; expr += "("; }
            break;
          }
          case "±": {
            const m = /(−?)(\d+\.?\d*|\(.*\))$/.exec(expr);
            if (!m) { expr += "−"; break; }
            const start = expr.length - m[0].length;
            const before = expr.slice(0, start);
            const neg = m[1] === "−" && (start === 0 || isOp(before.slice(-1)) || before.slice(-1) === "(");
            expr = neg ? before + m[2] : before + (m[1] === "−" ? m[0] : "(−" + m[2]);
            justEvaluated = false;
            break;
          }
          case "+": case "−": case "×": case "÷": case "^": {
            justEvaluated = false;
            const c = lastChar();
            if (!expr && k !== "−") { expr = "0" + k; break; }
            if (isOp(c)) { if (k === "−" && c !== "−" && c !== "+") expr += k; else expr = expr.slice(0, -1) + k; break; }
            if (c === "(" && k !== "−") break;
            expr += k;
            break;
          }
          case "%": case "!": { const c = lastChar(); if (c && !isOp(c) && c !== "(") { expr += k; justEvaluated = false; } break; }
          case ".": {
            const m = /(\d*\.?\d*)$/.exec(expr)[0];
            if (justEvaluated) { expr = "0."; justEvaluated = false; break; }
            if (m.includes(".")) break;
            expr += m ? "." : (/[)π%!e]$/.test(expr) ? "×0." : "0.");
            break;
          }
          case "sin": case "cos": case "tan": case "ln": case "log": case "√": insert(k + "("); return;
          case "π": case "e": insert(k); return;
          default: // digits
            if (justEvaluated) { expr = ""; justEvaluated = false; }
            if (/(^|[^0-9.])0$/.test(expr) && k !== "0") expr = expr.slice(0, -1);
            else if (/(^|[^0-9.])0$/.test(expr) && k === "0") break;
            expr += k;
        }
        paint();
      };
      const compute = (src) => {
        let s = src.replace(/[+−×÷^(]+$/, "");
        const open = (s.match(/\(/g) || []).length - (s.match(/\)/g) || []).length;
        if (open > 0) s += ")".repeat(open);
        return evaluate(s, st.deg);
      };
      const paint = () => {
        exprEl.textContent = pretty(expr) || "0";
        exprEl.classList.toggle("dim", !expr);
        const len = exprEl.textContent.length;
        exprEl.style.fontSize = len > 22 ? "24px" : len > 15 ? "32px" : len > 10 ? "40px" : "";
        resEl.classList.remove("err");
        acKey.textContent = expr && !justEvaluated ? "⌫" : "AC";
        acKey.setAttribute("aria-label", expr && !justEvaluated ? "Delete" : "All clear");
        if (!expr || justEvaluated || /^−?[\d.]+$/.test(expr)) { resEl.textContent = ""; save(); return; }
        try { resEl.textContent = "= " + fmt(compute(expr)); }
        catch (e) { resEl.textContent = MSG[e.message] || ""; if (MSG[e.message]) resEl.classList.add("err"); }
        save();
      };
      const equals = () => {
        if (!expr) return;
        try {
          const v = compute(expr);
          const closed = expr + ")".repeat(Math.max(0, openCount()));
          st.history.push({ expr: closed.replace(/[+−×÷^]+$/, ""), value: v, result: plain(v), t: Date.now() });
          if (st.history.length > 60) st.history.shift();
          L.animate(exprEl, [{ opacity: 0.4, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "out" });
          expr = plain(v);
          justEvaluated = true;
          paint();
          exprEl.textContent = fmt(v);
          resEl.textContent = "";
          if (histOpen) renderHistory();
        } catch (e) {
          resEl.textContent = MSG[e.message] || "Format error";
          resEl.classList.add("err");
          display.classList.remove("shake"); void display.offsetWidth; display.classList.add("shake");
        }
      };

      // copy result on long-press of the display
      L.gesture(display, { long: () => { const txt = justEvaluated ? expr : resEl.textContent.replace(/^= /, ""); if (!txt) return; try { navigator.clipboard.writeText(txt.replace(/,/g, "").replace(/−/g, "-")); } catch (e) {} ctx.toast("Copied " + txt); },
        axis: "y", accept: (i) => i.dy > 0, end: (i) => { if (i.dy > 60) toggleHistory(true); } });

      const onKey = (e) => {
        if (!ctx.isForeground() || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
        const map = { "*": "×", "/": "÷", "-": "−", "+": "+", "^": "^", "%": "%", "!": "!", ".": ".", ",": ".", "(": "( )", ")": "( )", Enter: "=", "=": "=", Backspace: "AC", Delete: "AC" };
        let k = /^[0-9]$/.test(e.key) ? e.key : map[e.key];
        if (e.key === "Escape" && histOpen) { toggleHistory(false); e.preventDefault(); e.stopImmediatePropagation(); return; }
        if (!k) return;
        if (k === "AC" && e.key === "Delete") { expr = ""; justEvaluated = false; paint(); }
        else press(k);
        e.preventDefault(); e.stopImmediatePropagation();
      };
      window.addEventListener("keydown", onKey, true);

      paintMode();
      paint();
      return {
        onBack() { if (histOpen) { toggleHistory(false); return true; } return false; },
        onDestroy() { window.removeEventListener("keydown", onKey, true); },
      };
    },
  });
})(window.L = window.L || {});

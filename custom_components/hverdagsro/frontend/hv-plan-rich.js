/* Hverdagsro – formatting inside a line of a plan (0.73.0, design round 10 "Bjælken følger linjen").

   A line's words stay plain text (`text`), so everything that reads them (search, Lister, the messages, the AI) is
   as before. What is fed, kursiv, understreget, gennemstreget, fremhævet or a link is kept beside them as ranges:
   `fmt: [[from, to, kind], …]` with kind b, i, u, s, m, or [from, to, "a", href] for a link. A line without
   formatting has no `fmt`. The ranges are read back from the line as it stands each time it is sent, so they never
   drift: what you see is what is saved. */
import { esc } from "./hv-core.js";

export const KINDS = ["b", "i", "u", "s", "m", "a"];
const TAG = { b: "b", i: "i", u: "u", s: "s", m: "mark", a: "a" };
const MAX = 60;
const LINK_RE = /^(https?:\/\/|mailto:|tel:)[^\s"'<>]{1,500}$/i;

/* Kept tidy: inside the text, from < to, known kinds, merged where the same kind touches, at most 60. */
export function tidy(fmt, len) {
  const out = [];
  for (const f of Array.isArray(fmt) ? fmt : []) {
    if (!Array.isArray(f) || !KINDS.includes(f[2])) continue;
    const a = Math.max(0, Math.min(len, Math.floor(+f[0]) || 0));
    const b = Math.max(0, Math.min(len, Math.floor(+f[1]) || 0));
    if (b <= a) continue;
    if (f[2] === "a" && !LINK_RE.test(String(f[3] || ""))) continue;
    out.push(f[2] === "a" ? [a, b, "a", String(f[3])] : [a, b, f[2]]);
  }
  out.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const merged = [];
  for (const f of out) {
    let last = null;
    for (let k = merged.length - 1; k >= 0 && !last; k--) if (merged[k][2] === f[2] && (f[2] !== "a" || merged[k][3] === f[3])) last = merged[k];
    if (last && f[0] <= last[1]) last[1] = Math.max(last[1], f[1]);
    else merged.push(f);
  }
  return merged.slice(0, MAX);
}

/* The line drawn: the text cut where a format starts or ends, each piece wrapped in its tags. */
export function richHtml(text, fmt) {
  text = String(text ?? "");
  const f = tidy(fmt, text.length);
  if (!f.length) return esc(text);
  const cuts = new Set([0, text.length]);
  for (const [a, b] of f) cuts.add(a).add(b);
  const at = [...cuts].sort((x, y) => x - y);
  let out = "";
  for (let k = 0; k < at.length - 1; k++) {
    const a = at[k], b = at[k + 1];
    let piece = esc(text.slice(a, b));
    for (const x of f.filter((x) => x[0] <= a && x[1] >= b).sort((x, y) => KINDS.indexOf(y[2]) - KINDS.indexOf(x[2]))) {
      piece = x[2] === "a" ? `<a href="${esc(x[3])}" target="_blank" rel="noopener noreferrer">${piece}</a>` : `<${TAG[x[2]]}>${piece}</${TAG[x[2]]}>`;
    }
    out += piece;
  }
  return out;
}

/* What a node adds by itself (its tag or its style). */
function kindsOf(n) {
  const out = [];
  const tag = n.nodeName.toLowerCase();
  const st = n.style || {};
  const w = st.fontWeight;
  if (tag === "b" || tag === "strong" || w === "bold" || +w >= 600) out.push(["b"]);
  if (tag === "i" || tag === "em" || st.fontStyle === "italic") out.push(["i"]);
  const deco = `${st.textDecoration || ""} ${st.textDecorationLine || ""}`;
  if (tag === "u" || /underline/.test(deco)) out.push(["u"]);
  if (tag === "s" || tag === "strike" || tag === "del" || /line-through/.test(deco)) out.push(["s"]);
  if (tag === "mark" || (st.backgroundColor && !/transparent|rgba\(0, 0, 0, 0\)/.test(st.backgroundColor))) out.push(["m"]);
  if (tag === "a" && LINK_RE.test(n.getAttribute("href") || "")) out.push(["a", n.getAttribute("href")]);
  return out;
}

/* The line read back: its text (as innerText reads it) and the ranges of each format. */
export function readRich(el) {
  let text = "";
  const open = [];
  const walk = (n, on) => {
    if (n.nodeType === 3) {
      const s = n.data.replace(/\u00a0/g, " ").replace(/\u200b/g, "");
      if (s) {
        for (const k of on) open.push([text.length, text.length + s.length, ...k]);
        text += s;
      }
      return;
    }
    if (n.nodeType !== 1) return;
    if (n.nodeName === "BR") {
      text += "\n";
      return;
    }
    const block = n !== el && /^(DIV|P)$/.test(n.nodeName) && text && !text.endsWith("\n");
    if (block) text += "\n";
    const more = n === el ? [] : kindsOf(n);
    for (const c of n.childNodes) walk(c, [...on, ...more]);
  };
  walk(el, []);
  if (text === "\n") text = "";
  const t = text.replace(/\n$/, "");
  return { text: t, fmt: tidy(open, t.length) };
}

/* A part of a line, from..to, with its formatting moved along. */
export function sliceRich(r, from, to = r.text.length) {
  const text = r.text.slice(from, to);
  return { text, fmt: tidy((r.fmt || []).map((f) => [f[0] - from, f[1] - from, ...f.slice(2)]), text.length) };
}
/* Two lines put together (Backspace at the start of a line). */
export function joinRich(a, b) {
  const n = a.text.length;
  return { text: a.text + b.text, fmt: tidy([...(a.fmt || []), ...(b.fmt || []).map((f) => [f[0] + n, f[1] + n, ...f.slice(2)])], n + b.text.length) };
}

/* 0.73.5: an empty line being written holds one invisible character, so iPhone's keyboard sees text before the
   caret and sends Backspace (it sends nothing in an empty line). It is not part of the words. */
export const ZW = "\u200b";
export const isGuard = (n) => n?.nodeType === 3 && n.data === ZW;

/* The text pieces of a line in order: text nodes, and a <br> as one "\n" (as readRich reads them). */
function pieces(el) {
  const out = [];
  const walk = (n) => {
    if (n.nodeType === 3) out.push([n, isGuard(n) ? 0 : n.data.length]);
    else if (n.nodeName === "BR") out.push([n, 1]);
    else for (const c of n.childNodes) walk(c);
  };
  walk(el);
  return out;
}
/* A place in the line (node, offset) as a character count. */
export function offsetIn(el, node, off) {
  let n = 0;
  if (node.nodeType === 3) {
    for (const [p, len] of pieces(el)) {
      if (p === node) return n + Math.min(off, len);
      n += len;
    }
    return n;
  }
  // a place between children: everything that starts before it
  const pt = document.createRange();
  pt.setStart(node, off);
  for (const [p, len] of pieces(el)) {
    if (pt.comparePoint(p, 0) < 0) n += len;
    else break;
  }
  return n;
}
/* The caret at a character in a line that may have tags in it. */
export function caretAt(el, pos) {
  const r = document.createRange();
  let left = pos;
  let last = null;
  for (const [p, len] of pieces(el)) {
    last = p;
    if (isGuard(p) && left === 0) {
      r.setStart(p, 1);
      return r;
    }
    if (p.nodeType === 3 && left <= len) {
      r.setStart(p, left);
      return r;
    }
    if (p.nodeType !== 3 && left === 0) {
      r.setStartBefore(p);
      return r;
    }
    left -= len;
  }
  if (last?.nodeType === 3) r.setStart(last, last.data.length);
  else if (last) r.setStartAfter(last);
  else r.setStart(el, 0);
  return r;
}

/* The selection inside a line (0.73.1): Chrome has the shadow root's own selection; Safari gives it through
   getComposedRanges (or, older, through the document's selection). */
export function rangeIn(el) {
  const root = el.getRootNode?.();
  const inEl = (r) => r && el.contains(r.startContainer) && el.contains(r.endContainer);
  const own = root?.getSelection?.();
  if (own?.rangeCount && inEl(own.getRangeAt(0))) return own.getRangeAt(0);
  const s = document.getSelection();
  if (s?.getComposedRanges && root) {
    for (const call of [() => s.getComposedRanges({ shadowRoots: [root] }), () => s.getComposedRanges(root)]) {
      try {
        const sr = call()?.[0];
        if (inEl(sr)) {
          const r = document.createRange();
          r.setStart(sr.startContainer, sr.startOffset);
          r.setEnd(sr.endContainer, sr.endOffset);
          return r;
        }
      } catch (err) {
        /* the other form */
      }
    }
  }
  if (s?.rangeCount && inEl(s.getRangeAt(0))) return s.getRangeAt(0);
  return null;
}
/* 0.73.3: put the caret (or chosen words, a..b as characters) in a line. Safari follows the standard: a range in a
   shadow tree given to addRange is ignored, so the caret was lost on iPhone after every redraw of a line (Enter,
   Fed, a link). setBaseAndExtent takes nodes in a shadow tree (Safari 17, Chrome); addRange is the fallback. */
export function putSel(el, a, b = a) {
  const r1 = caretAt(el, a);
  const r2 = b === a ? r1 : caretAt(el, b);
  const s = document.getSelection();
  try {
    s.setBaseAndExtent(r1.startContainer, r1.startOffset, r2.startContainer, r2.startOffset);
    const got = selOf(el);
    if (got && got[0] === Math.min(a, b) && got[1] === Math.max(a, b)) return true;
  } catch (err) {
    /* an older browser: below */
  }
  try {
    const own = el.getRootNode?.().getSelection?.() || s;
    const r = document.createRange();
    r.setStart(r1.startContainer, r1.startOffset);
    r.setEnd(r2.startContainer, r2.startOffset);
    own.removeAllRanges();
    own.addRange(r);
  } catch (err) {
    return false;
  }
  return true;
}
/* Where the selection is in a line, as characters: [from, to] (to = from when nothing is chosen). */
export function selOf(el) {
  const r = rangeIn(el);
  if (!r) return null;
  return [offsetIn(el, r.startContainer, r.startOffset), offsetIn(el, r.endContainer, r.endOffset)];
}
/* The word around a place in the text (for Fed with nothing chosen). */
function wordAt(text, pos) {
  let a = pos, b = pos;
  while (a > 0 && /[\p{L}\p{N}'’-]/u.test(text[a - 1])) a--;
  while (b < text.length && /[\p{L}\p{N}'’-]/u.test(text[b])) b++;
  return [a, b];
}
const has = (fmt, a, b, kind) => {
  // every character from a to b has the kind
  for (let x = a; x < b; x++) if (!fmt.some((f) => f[2] === kind && f[0] <= x && f[1] > x)) return false;
  return b > a;
};
function without(fmt, a, b, kind) {
  const out = [];
  for (const f of fmt) {
    if (f[2] !== kind || f[1] <= a || f[0] >= b) {
      out.push(f);
      continue;
    }
    if (f[0] < a) out.push([f[0], a, ...f.slice(2)]);
    if (f[1] > b) out.push([b, f[1], ...f.slice(2)]);
  }
  return out;
}
/* Fed, kursiv, understreget, gennemstreget, fremhæv or a link on what is chosen (with nothing chosen: the word the
   caret is in). Done on the line's ranges and drawn again, so it is the same in every browser. Returns whether
   anything changed. */
export function applyKind(el, kind, href, keep = null) {
  // keep: the words chosen just before (a tap on the bar can take the selection away on a phone)
  let sel = selOf(el);
  if (keep && (!sel || sel[0] === sel[1])) sel = keep;
  if (!sel) return false;
  const r = readRich(el);
  let [a, b] = sel;
  if (a === b) [a, b] = wordAt(r.text, a);
  if (b <= a) return false;
  let fmt = r.fmt;
  if (kind === "a") {
    fmt = without(fmt, a, b, "a");
    if (href) fmt.push([a, b, "a", href]);
  } else if (has(fmt, a, b, kind)) fmt = without(fmt, a, b, kind);
  else fmt.push([a, b, kind]);
  fmt = tidy(fmt, r.text.length);
  el.innerHTML = richHtml(r.text, fmt);
  putSel(el, sel[0], sel[1]);
  return true;
}
/* Which formats cover what is chosen (or the caret's place), for the bar. */
export function kindsHere(el, keep = null) {
  let sel = selOf(el);
  if (keep && (!sel || sel[0] === sel[1])) sel = keep;
  const on = new Set();
  if (!sel) return on;
  const r = readRich(el);
  let [a, b] = sel;
  if (a === b) {
    for (const f of r.fmt) if (f[0] < a && f[1] >= a) on.add(f[2]);
    return on;
  }
  for (const k of KINDS) if (has(r.fmt, a, b, k)) on.add(k);
  return on;
}
export const linkOk = (href) => LINK_RE.test(href || "");

/* Hverdagsro – Planlæggeren live (0.69.0): several people in the same plan at once.

   Every edit is a few small ops (a line's text, a new line, a moved block …). They are applied here at once, so the
   note answers under the finger, and sent to Home Assistant shortly after (typing is collected for a moment). Home
   Assistant checks and stores them and sends the plan as it is now to everybody who has it open – the others see
   the edit within a second. Who is in which plan and line comes the same way (presence).

   commit(ctx, mutate) is the easy way for sheets and buttons: change a copy of the plans, and the differences become
   the ops. */
import { PLR } from "./hv-plan-util.js";

export const CLIENT = `c${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
const SEND_AFTER = 350; // ms: typing is collected this long
const queue = new Map(); // plan id → ops waiting
const inflight = new Map(); // plan id → ops sent, not answered yet
let timer = null;
let CTX = null;
let unsub = null;
let presenceT = null;
let presenceWant = null;
export const PRESENCE = {}; // plan id → [{ member, line, client }]
export const SEEN = { at: 0 };

const clone = (v) => JSON.parse(JSON.stringify(v));
const byId = (list, id) => (list || []).findIndex((x) => x.id === id);

/* ---------------------------------------------------------------- the ops (the same as collab.apply_ops) */
/* A line or block with new fields; new words without their formatting drop the old formatting (as collab.py). */
function line(old, upd) {
  const out = { ...old, ...upd };
  if (("text" in upd && !("fmt" in upd)) || !out.fmt?.length) delete out.fmt;
  if (!out.lv) delete out.lv;
  return out;
}
function place(list, obj, after) {
  if (after === "") return list.unshift(obj);
  if (after) {
    const i = byId(list, after);
    if (i >= 0) return list.splice(i + 1, 0, obj);
  }
  list.push(obj);
}
export function applyOps(plan, ops) {
  const p = clone(plan);
  p.days = p.days || [];
  p.blocks = p.blocks || [];
  for (const op of ops) {
    const k = op.op;
    if (k === "plan") Object.assign(p, op.set || {});
    else if (k === "day") {
      const i = byId(p.days, op.day.id);
      if (i >= 0) p.days[i] = { ...p.days[i], ...op.day };
      else p.days.push({ ...op.day });
    } else if (k === "day_del") {
      p.days = p.days.filter((d) => d.id !== op.id);
      p.blocks = p.blocks.filter((b) => b.day !== op.id);
    } else if (k === "block") {
      const i = byId(p.blocks, op.block.id);
      if (i >= 0) {
        const { items, ...rest } = op.block;
        p.blocks[i] = line(p.blocks[i], rest);
      } else place(p.blocks, { items: [], ...clone(op.block) }, op.after);
    } else if (k === "block_del") p.blocks = p.blocks.filter((b) => b.id !== op.id);
    else if (k === "block_move") {
      const i = byId(p.blocks, op.id);
      if (i < 0) continue;
      const [b] = p.blocks.splice(i, 1);
      if ("day" in op) b.day = op.day || null;
      place(p.blocks, b, op.after);
    } else if (k === "item" || k === "item_del" || k === "item_move") {
      const b = p.blocks[byId(p.blocks, op.block)];
      if (!b) continue;
      b.items = b.items || [];
      if (k === "item") {
        const i = byId(b.items, op.item.id);
        if (i >= 0) b.items[i] = line(b.items[i], op.item);
        else place(b.items, { ...op.item }, op.after);
      } else if (k === "item_del") b.items = b.items.filter((x) => x.id !== op.id);
      else {
        const i = byId(b.items, op.id);
        if (i < 0) continue;
        const [it] = b.items.splice(i, 1);
        const to = p.blocks[byId(p.blocks, op.to || op.block)] || b;
        to.items = to.items || [];
        place(to.items, it, op.after);
      }
    }
  }
  return p;
}

/* ---------------------------------------------------------------- the differences between two versions → ops */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const without = (o, ...keys) => {
  const c = { ...o };
  for (const k of keys) delete c[k];
  return c;
};
function changed(a, b) {
  const out = {};
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) if (!same(a?.[k], b?.[k])) out[k] = b?.[k] ?? null;
  return out;
}
export function diffPlan(a, b) {
  const ops = [];
  const top = changed(without(a, "days", "blocks", "edited", "id"), without(b, "days", "blocks", "edited", "id"));
  if (Object.keys(top).length) ops.push({ op: "plan", set: top });
  const ad = new Map((a.days || []).map((d) => [d.id, d]));
  for (const d of b.days || []) if (!ad.has(d.id) || !same(ad.get(d.id), d)) ops.push({ op: "day", day: d });
  const bd = new Set((b.days || []).map((d) => d.id));
  for (const d of a.days || []) if (!bd.has(d.id)) ops.push({ op: "day_del", id: d.id });
  const ab = new Map((a.blocks || []).map((x) => [x.id, x]));
  const bb = new Set((b.blocks || []).map((x) => x.id));
  for (const x of a.blocks || []) if (!bb.has(x.id)) ops.push({ op: "block_del", id: x.id });
  let prev = "";
  for (const x of b.blocks || []) {
    const old = ab.get(x.id);
    if (!old) ops.push({ op: "block", block: clone(x), after: prev });
    else {
      const ch = changed(without(old, "items"), without(x, "items"));
      if (Object.keys(ch).length) ops.push({ op: "block", block: { id: x.id, ...ch } });
      const ai = new Map((old.items || []).map((i) => [i.id, i]));
      const bi = new Set((x.items || []).map((i) => i.id));
      for (const i of old.items || []) if (!bi.has(i.id)) ops.push({ op: "item_del", block: x.id, id: i.id });
      let ip = "";
      for (const i of x.items || []) {
        const oi = ai.get(i.id);
        if (!oi) ops.push({ op: "item", block: x.id, item: clone(i), after: ip });
        else {
          const ich = changed(oi, i);
          if (Object.keys(ich).length) ops.push({ op: "item", block: x.id, item: { id: i.id, ...ich } });
        }
        ip = i.id;
      }
      const keep = (old.items || []).filter((i) => bi.has(i.id)).map((i) => i.id);
      const now = (x.items || []).filter((i) => ai.has(i.id)).map((i) => i.id);
      if (!same(keep, now)) {
        let p2 = "";
        for (const id of (x.items || []).map((i) => i.id)) {
          ops.push({ op: "item_move", block: x.id, id, after: p2 });
          p2 = id;
        }
      }
    }
    prev = x.id;
  }
  const keepB = (a.blocks || []).filter((x) => bb.has(x.id)).map((x) => x.id);
  const nowB = (b.blocks || []).filter((x) => ab.has(x.id)).map((x) => x.id);
  if (!same(keepB, nowB)) {
    let p2 = "";
    for (const x of b.blocks || []) {
      ops.push({ op: "block_move", id: x.id, after: p2 });
      p2 = x.id;
    }
  }
  return ops;
}

/* ---------------------------------------------------------------- local state */
function plansOf(ctx) {
  if (!ctx.data) return [];
  ctx.data.planner = ctx.data.planner || { plans: [], products: {} };
  return ctx.data.planner.plans;
}
function setPlan(ctx, plan) {
  const plans = plansOf(ctx);
  const i = byId(plans, plan.id);
  if (i >= 0) plans[i] = plan;
  else plans.push(plan);
}
export const pending = (pid) => (queue.get(pid)?.length || 0) + (inflight.get(pid)?.length || 0);

/* Apply ops to a plan here and send them. quiet: no redraw (typing: the line on screen is already right). */
/* ---------------------------------------------------------------- Fortryd / Gendan (my own changes only)
   Each change I make is kept as the plan before and after it. Undo sends the difference back as ops, so what
   others changed meanwhile stays. Typing in one line, and changes close together, count as one step. */
export const HISTORY = { undo: [], redo: [] };
const MAX_HISTORY = 100;
let REPLAY = false;
let onHistory = null;
export const setHistoryHook = (fn) => (onHistory = fn);
function remember(pid, before, after, group) {
  if (REPLAY) return;
  const last = HISTORY.undo[HISTORY.undo.length - 1];
  const at = Date.now();
  // typing in one line is one step; other changes right after each other (one press) are one step
  if (last && last.pid === pid && ((group && last.group === group && at - last.at < 1500) || (!group && !last.group && at - last.at < 250))) {
    last.after = after;
    last.at = at;
    last.group = group || last.group;
  } else {
    HISTORY.undo.push({ pid, before, after, at, group });
    if (HISTORY.undo.length > MAX_HISTORY) HISTORY.undo.shift();
  }
  HISTORY.redo.length = 0;
  onHistory?.();
}
function step(ctx, from, to, back) {
  while (from.length) {
    const e = from.pop();
    if (!plansOf(ctx).some((x) => x.id === e.pid)) continue; // the plan is gone
    const ops = back ? diffPlan(e.after, e.before) : diffPlan(e.before, e.after);
    to.push(e);
    if (!ops.length) continue;
    REPLAY = true;
    try {
      op(ctx, e.pid, ops, { now: true });
    } finally {
      REPLAY = false;
    }
    onHistory?.();
    return e.pid;
  }
  onHistory?.();
  return null;
}
export const undo = (ctx) => step(ctx, HISTORY.undo, HISTORY.redo, true);
export const redo = (ctx) => step(ctx, HISTORY.redo, HISTORY.undo, false);

export function op(ctx, pid, ops, { quiet = false, now = false, group = "" } = {}) {
  if (!ops?.length) return;
  const plans = plansOf(ctx);
  const p = plans.find((x) => x.id === pid);
  if (!p) return;
  const next = applyOps(p, ops);
  remember(pid, clone(p), clone(next), group);
  setPlan(ctx, next);
  queue.set(pid, [...(queue.get(pid) || []), ...ops]);
  clearTimeout(timer);
  timer = setTimeout(() => flush(ctx), now ? 0 : SEND_AFTER);
  if (!quiet) ctx.render(true);
}
export async function flush(ctx = CTX) {
  clearTimeout(timer);
  timer = null;
  for (const [pid, ops] of [...queue]) {
    queue.delete(pid);
    if (!ops.length) continue;
    inflight.set(pid, [...(inflight.get(pid) || []), ...ops]);
    try {
      await ctx.ws("planner/ops", { plan: pid, ops, client: CLIENT });
    } catch (err) {
      console.error("Hverdagsro:", err);
      ctx.toast(ctx.t("Det blev ikke gemt: {e}", { e: err?.message || err }));
      resync(ctx);
    } finally {
      const left = (inflight.get(pid) || []).slice(ops.length);
      if (left.length) inflight.set(pid, left);
      else inflight.delete(pid);
    }
  }
}
async function resync(ctx) {
  try {
    const st = await ctx.ws("state", {});
    if (st?.planner) ctx.data.planner = st.planner;
    ctx.render(true);
  } catch (err) {
    console.error("Hverdagsro:", err);
  }
}

/* Change a copy of the planner; the differences are sent. For sheets and buttons (not for typing). */
export async function commit(ctx, mutate) {
  const before = PLR(ctx);
  const next = clone(before);
  next.plans = next.plans || [];
  next.products = next.products || {};
  mutate(next);
  const old = new Map((before.plans || []).map((p) => [p.id, p]));
  const now = new Map(next.plans.map((p) => [p.id, p]));
  for (const p of next.plans) {
    if (!old.has(p.id)) {
      await createPlan(ctx, p);
      continue;
    }
    const ops = diffPlan(old.get(p.id), p);
    if (ops.length) op(ctx, p.id, ops, { quiet: true, now: true });
  }
  for (const p of before.plans || []) if (!now.has(p.id)) await deletePlan(ctx, p.id);
  for (const k of new Set([...Object.keys(before.products || {}), ...Object.keys(next.products)])) {
    if (!same(before.products?.[k], next.products[k])) {
      ctx.data.planner.products = { ...(ctx.data.planner.products || {}), [k]: next.products[k] };
      if (!next.products[k]) delete ctx.data.planner.products[k];
      ctx.ws("planner/product", { word: k, product: next.products[k] || null }).catch((err) => console.error("Hverdagsro:", err));
    }
  }
  ctx.render(true);
}
export async function createPlan(ctx, plan) {
  setPlan(ctx, plan);
  try {
    const r = await ctx.ws("planner/create", { plan, client: CLIENT });
    if (r?.id && r.id !== plan.id) {
      const plans = plansOf(ctx);
      const i = byId(plans, plan.id);
      if (i >= 0) plans[i] = { ...plans[i], id: r.id };
      return r.id;
    }
  } catch (err) {
    ctx.toast(ctx.t("Det blev ikke gemt: {e}", { e: err?.message || err }));
    plansOf(ctx).splice(byId(plansOf(ctx), plan.id), 1);
    return null;
  }
  return plan.id;
}
export async function deletePlan(ctx, pid) {
  const plans = plansOf(ctx);
  const i = byId(plans, pid);
  if (i >= 0) plans.splice(i, 1);
  try {
    await ctx.ws("planner/delete", { plan: pid });
  } catch (err) {
    ctx.toast(ctx.t("Det blev ikke gemt: {e}", { e: err?.message || err }));
    resync(ctx);
  }
}
export async function check(ctx, pid, iid, done) {
  const p = plansOf(ctx).find((x) => x.id === pid);
  const b = (p?.blocks || []).find((x) => (x.items || []).some((i) => i.id === iid));
  if (!b) return;
  const next = applyOps(p, [{ op: "item", block: b.id, item: { id: iid, done } }]);
  remember(pid, clone(p), clone(next), "");
  setPlan(ctx, next);
  ctx.render(true);
  inflight.set(pid, [...(inflight.get(pid) || []), { op: "check" }]);
  try {
    await ctx.ws("planner/check", { plan: pid, item: iid, done, client: CLIENT });
  } catch (err) {
    ctx.toast(ctx.t("Det blev ikke gemt"));
    resync(ctx);
  } finally {
    const left = (inflight.get(pid) || []).slice(1);
    if (left.length) inflight.set(pid, left);
    else inflight.delete(pid);
  }
}

/* ---------------------------------------------------------------- where I am */
export function presence(ctx, pid, line) {
  const want = JSON.stringify([pid || null, line || null]);
  if (want === presenceWant) return;
  presenceWant = want;
  clearTimeout(presenceT);
  presenceT = setTimeout(() => {
    ctx.ws("planner/presence", { client: CLIENT, plan: pid || null, line: line || null }).catch(() => {});
  }, 250);
}

/* ---------------------------------------------------------------- the connection */
let onRemote = null; // the note's hook: (ctx, plan id, what) → it redraws carefully
export const setRemoteHook = (fn) => (onRemote = fn);
function redraw(ctx, pid, what) {
  if (onRemote) onRemote(ctx, pid, what);
  else ctx.render(true);
}
function onEvent(ctx, e) {
  if (!e || !ctx.data) return;
  if (e.t === "hello") {
    ctx.data.planner = e.planner;
    for (const k of Object.keys(PRESENCE)) delete PRESENCE[k];
    Object.assign(PRESENCE, e.presence || {});
    return redraw(ctx, null, "all");
  }
  if (e.t === "plan") {
    // my own edit coming back while I have more on the way: mine are newer
    if (e.client === CLIENT && pending(e.plan.id)) return;
    setPlan(ctx, e.plan);
    if (e.client !== CLIENT) SEEN.at = Date.now();
    return redraw(ctx, e.plan.id, e.client === CLIENT ? "mine" : "plan");
  }
  if (e.t === "gone") {
    const plans = plansOf(ctx);
    const i = byId(plans, e.plan);
    if (i >= 0) plans.splice(i, 1);
    return redraw(ctx, e.plan, "gone");
  }
  if (e.t === "products") {
    ctx.data.planner.products = e.products || {};
    return;
  }
  if (e.t === "presence") {
    PRESENCE[e.plan] = (e.people || []).filter((x) => x.client !== CLIENT);
    return redraw(ctx, e.plan, "presence");
  }
}
export async function startLive(ctx) {
  CTX = ctx;
  if (unsub) return;
  try {
    unsub = await ctx.hass.connection.subscribeMessage((e) => onEvent(ctx, e), { type: "hverdagsro/planner/subscribe", client: CLIENT });
  } catch (err) {
    unsub = null;
    console.error("Hverdagsro:", err);
  }
  // before the page goes: what was typed is sent
  addEventListener("pagehide", () => flush(ctx));
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush(ctx));
}

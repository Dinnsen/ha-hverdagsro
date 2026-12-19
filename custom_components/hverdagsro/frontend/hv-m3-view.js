/* Hverdagsro – a 3D room drawn on a canvas (WebGL 1, no libraries): the room seen at a slant from above, the walls
   nearest you cut away, the lamps shining in their own colour and strength. Drawn only when something changes.

     view3d(canvas, room, opts) → null (no WebGL) | { S, draw(), px([x, y, z]) → [cssX, cssY], affine(), dispose() }
       room: unpack()'s answer (hv-m3-bake.js); opts: { pad, dpr, el (degrees above the floor) }
       S: { yaw, lamps: [{ on, b (0–1), c: [r, g, b] }], amb, sky, win, glass, gray, tint, item: [alpha per item],
            off: { item: [dx, dz, turn] } } – change it, then draw(). */
import { MAXL } from "./hv-m3-bake.js";

const VS = `precision highp float;
attribute vec3 p;attribute vec4 n;attribute vec4 c;attribute vec4 e;attribute vec4 d0;attribute vec4 d1;attribute vec4 d2;attribute vec4 d3;
uniform mat4 m;uniform vec3 lo;uniform float sc;uniform vec3 L[16];uniform vec3 LP[16];uniform vec3 amb;uniform vec3 sky;uniform vec3 tint;uniform vec3 win;uniform float gray;uniform vec4 mv;uniform vec2 mc;
varying vec3 v;
vec3 li(int i){vec3 r=L[0];for(int k=1;k<16;k++){if(k==i)r=L[k];}return r;}
void main(){vec3 w=lo+p*sc;vec2 rq=w.xz-mc;w.xz=mc+vec2(rq.x*mv.z-rq.y*mv.w,rq.x*mv.w+rq.y*mv.z)+mv.xy;
vec3 N=normalize(n.xyz);N.xz=vec2(N.x*mv.z-N.z*mv.w,N.x*mv.w+N.z*mv.z);
vec3 al=pow(c.rgb,vec3(2.2));float ao=.18+.82*c.a;
vec3 l=amb*ao*(.62+.38*N.y)+sky*ao*max(0.,dot(N,normalize(vec3(-.45,.75,.3))));
if(e.z>.5){for(int i=0;i<16;i++){vec3 dd=LP[i]-w;float r=length(dd);l+=L[i]*max(0.,dot(N,dd/r)*.85+.15)/(.3+r*r)*.55;}}
else{vec4 q0=d0*d0,q1=d1*d1,q2=d2*d2,q3=d3*d3;
l+=L[0]*q0.x+L[1]*q0.y+L[2]*q0.z+L[3]*q0.w+L[4]*q1.x+L[5]*q1.y+L[6]*q1.z+L[7]*q1.w+L[8]*q2.x+L[9]*q2.y+L[10]*q2.z+L[11]*q2.w+L[12]*q3.x+L[13]*q3.y+L[14]*q3.z+L[15]*q3.w;}
vec3 o=al*l;float ei=e.x*255.;float s=e.y;
if(ei>98.5)o=win*(.5+1.1*s);else if(ei>.5)o+=li(int(ei-.5))*s*1.5*(.55+.45*abs(N.y));
o=mix(o,vec3(dot(o,vec3(.3,.55,.15))),gray);o*=tint;o=o*(1.+o*.12)/(1.+o*.55);v=pow(clamp(o,0.,1.),vec3(1./2.2));gl_Position=m*vec4(w,1.);}`;
const FS = "precision mediump float;varying vec3 v;uniform float al;void main(){gl_FragColor=vec4(v*al,al);}";
const GV = "attribute vec2 q;uniform mat4 m;uniform vec3 o;uniform float r;uniform float asp;varying vec2 u;void main(){u=q;vec4 c=m*vec4(o,1.);gl_Position=c+vec4(q.x*r/asp,q.y*r,-.02,0.);}";
const GF = "precision mediump float;uniform vec3 k;varying vec2 u;void main(){float d=length(u);float a=max(0.,1.-d);a=a*a*a;gl_FragColor=vec4(k*a,0.);}";
const GLOW = { pendant: 0.16, spot: 0.06, ceiling: 0.16, floor: 0.18, table: 0.14, wall: 0.14 };

function shader(g, t, s) {
  const o = g.createShader(t);
  g.shaderSource(o, s);
  g.compileShader(o);
  if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o) || "shader");
  return o;
}
function program(g, v, f) {
  const p = g.createProgram();
  g.attachShader(p, shader(g, g.VERTEX_SHADER, v));
  g.attachShader(p, shader(g, g.FRAGMENT_SHADER, f));
  g.linkProgram(p);
  if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error("link");
  return p;
}

export function view3d(cv, R, o = {}) {
  return make(cv, [R], o);
}
/* The whole house (0.51): every room's file in one view, each lit by its own lamps, the walls towards the viewer of
   each room cut away. viewHouse(canvas, [room…], opts) → the same as view3d, with rooms: [{ R, S: { lamps, item, off } }]
   (S.lamps etc. per room; yaw, near, light and colours in the shared S). */
export function viewHouse(cv, Rs, o = {}) {
  return Rs.length ? make(cv, Rs, o) : null;
}
function make(cv, Rs, o) {
  let g = null;
  try {
    g = cv.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: !!o.keep, powerPreference: "low-power" });
  } catch (err) {
    g = null;
  }
  if (!g || !g.getExtension("OES_element_index_uint")) return null;
  let P, Gp;
  try {
    P = program(g, VS, FS);
    Gp = program(g, GV, GF);
  } catch (err) {
    return null;
  }
  const buf = (data, t = g.ARRAY_BUFFER) => {
    const b = g.createBuffer();
    g.bindBuffer(t, b);
    g.bufferData(t, data, g.STATIC_DRAW);
    return b;
  };
  const single = Rs.length === 1;
  const S = { yaw: 0, lamps: Rs[0].lamps.map(() => ({ on: 1, b: 1, c: [1, 0.75, 0.5] })), amb: [0.17, 0.175, 0.215], sky: [0.09, 0.095, 0.12], win: [0.03, 0.05, 0.13], glass: 0.6, gray: 0, tint: [1, 1, 1], item: [], off: {}, near: 0, nearOp: null };
  const rooms = Rs.map((R) => {
    const dsplit = [0, 1, 2, 3].map((k) => {
      const a = new Uint8Array(R.nv * 4);
      for (let i = 0; i < R.nv; i++) for (let j = 0; j < 4; j++) a[i * 4 + j] = R.d[i * MAXL + k * 4 + j];
      return a;
    });
    const B = { p: buf(R.pos), n: buf(R.nrm), c: buf(R.col), e: buf(R.emi), d0: buf(dsplit[0]), d1: buf(dsplit[1]), d2: buf(dsplit[2]), d3: buf(dsplit[3]) };
    // a wall side's window and door frames get a group of their own (kind 3), so the wall towards the viewer and its
    // openings can be shown apart
    if (R.own && !R.split) {
      const ix = R.ix.slice(), gr = [];
      for (const q of R.gr) {
        if (q[4] !== 0 || !(q[2] || q[3])) {
          gr.push(q);
          continue;
        }
        const fr = [], rest = [];
        for (let t = q[0]; t < q[0] + q[1]; t += 3) (R.own[R.ix[t]] === -4 ? fr : rest).push(R.ix[t], R.ix[t + 1], R.ix[t + 2]);
        if (!fr.length) {
          gr.push(q);
          continue;
        }
        ix.set(fr, q[0]);
        ix.set(rest, q[0] + fr.length);
        gr.push([q[0], fr.length, q[2], q[3], 3, q[5]]);
        if (rest.length) gr.push([q[0] + fr.length, rest.length, q[2], q[3], 0, q[5]]);
      }
      R.ix = ix;
      R.gr = gr;
      R.split = true;
    }
    return { R, B, X: buf(R.ix, g.ELEMENT_ARRAY_BUFFER), S: single ? S : { lamps: R.lamps.map(() => ({ on: 1, b: 1, c: [1, 0.75, 0.5] })), item: [], off: {} } };
  });
  const Q = buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  const ATT = [["p", 3, g.UNSIGNED_SHORT, true, 8], ["n", 4, g.BYTE, true, 0], ["c", 4, g.UNSIGNED_BYTE, true, 0], ["e", 4, g.UNSIGNED_BYTE, true, 0], ["d0", 4, g.UNSIGNED_BYTE, true, 0], ["d1", 4, g.UNSIGNED_BYTE, true, 0], ["d2", 4, g.UNSIGNED_BYTE, true, 0], ["d3", 4, g.UNSIGNED_BYTE, true, 0]];
  const LOC = Object.fromEntries(ATT.map((a) => [a[0], g.getAttribLocation(P, a[0])]));
  const U = {}, un = (p, n) => U[n + (p === P ? "" : "@")] || (U[n + (p === P ? "" : "@")] = g.getUniformLocation(p, n));
  const allPts = Rs.flatMap((R) => R.pts), xs = allPts.map((a) => a[0]), zs = allPts.map((a) => a[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const el = ((o.el || 35) * Math.PI) / 180;
  let M = null;
  const mat = () => {
    const a = (o.base ?? Math.PI * 0.75) + S.yaw, ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(el), se = Math.sin(el);
    const Rt = [ca, 0, -sa], T = [sa * ce, se, ca * ce], Up = [-sa * se, ce, -ca * se];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const R of Rs)
      R.pts.forEach((p0, i) => {
        [R.floor - 0.1, R.floor + R.H + 0.05].forEach((y, j) => {
          const p = j && R.out ? R.out[i] : p0;
          const x = Rt[0] * p[0] + Rt[2] * p[1], yy = Up[0] * p[0] + Up[1] * y + Up[2] * p[1];
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, yy);
          y1 = Math.max(y1, yy);
        });
      });
    const asp = cv.width / cv.height || 1, pad = o.pad || 1.08, h0 = (Math.max(y1 - y0, (x1 - x0) / asp) / 2) * pad;
    const mx0 = (x0 + x1) / 2, my0 = (y0 + y1) / 2 + (o.dy || 0) * h0;
    // 0.57: zoomed in (S.zoom ≥ 1) and moved (S.panX/panY, in the whole view's half-heights)
    const z = Math.max(1, S.zoom || 1), h = h0 / z, mx = mx0 + (z > 1 ? S.panX || 0 : 0) * h0, my = my0 + (z > 1 ? S.panY || 0 : 0) * h0;
    const sx = 1 / (h * asp), sy = 1 / h, sz = -1 / (single ? 40 : 120), k = T[0] * cx + T[2] * cz;
    Object.assign(S, { h, asp, h0, mx0, my0, mx, my });
    M = [Rt[0] * sx, Up[0] * sy, T[0] * sz, 0, Rt[1] * sx, Up[1] * sy, T[1] * sz, 0, Rt[2] * sx, Up[2] * sy, T[2] * sz, 0, -mx * sx, -my * sy, -k * sz, 1];
    return M;
  };
  const size = () => {
    const d = Math.min(o.dpr || 2, window.devicePixelRatio || 1), w = Math.round(cv.clientWidth * d), h = Math.round(cv.clientHeight * d);
    if (w && h && (cv.width !== w || cv.height !== h)) {
      cv.width = w;
      cv.height = h;
    }
  };
  function draw() {
    if (g.isContextLost()) return;
    size();
    g.viewport(0, 0, cv.width, cv.height);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.enable(g.DEPTH_TEST);
    g.disable(g.BLEND);
    const m = mat();
    const ya = (o.base ?? Math.PI * 0.75) + S.yaw, vx = Math.sin(ya), vz = Math.cos(ya);
    g.useProgram(P);
    g.uniformMatrix4fv(un(P, "m"), false, m);
    for (const k of ["amb", "sky", "tint", "win"]) g.uniform3fv(un(P, k), S[k]);
    g.uniform1f(un(P, "gray"), S.gray);
    for (const r of rooms) drawRoom(r, vx, vz);
    // the glow round each lamp that is on
    g.useProgram(Gp);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE);
    g.depthMask(false);
    g.bindBuffer(g.ARRAY_BUFFER, Q);
    const ql = g.getAttribLocation(Gp, "q");
    g.enableVertexAttribArray(ql);
    g.vertexAttribPointer(ql, 2, g.FLOAT, false, 0, 0);
    g.uniformMatrix4fv(un(Gp, "m"), false, m);
    g.uniform1f(un(Gp, "asp"), S.asp);
    for (const r of rooms)
      r.S.lamps.forEach((l, i) => {
        const L = r.R.lamps[i];
        if (!l || !l.on || !L || hiddenIn(r, i)) return;
        const big = GLOW[L.kind] || 0.15;
        g.uniform3fv(un(Gp, "o"), L.p);
        g.uniform1f(un(Gp, "r"), ((big * 2.1) / S.h) * (0.7 + 0.3 * l.b));
        // a white lamp's glow a little warm; a coloured one in its own colour
        const wk = l.col ? [0.5, 0.5, 0.5] : [0.55, 0.5, 0.42];
        g.uniform3f(un(Gp, "k"), l.c[0] * wk[0] * l.b, l.c[1] * wk[1] * l.b, l.c[2] * wk[2] * l.b);
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      });
    g.depthMask(true);
    g.disableVertexAttribArray(ql);
    g.disable(g.BLEND);
  }
  function drawRoom(r, vx, vz) {
    const { R, B, X } = r, RS = r.S, late = [];
    for (const [n, sz, t, nm, st] of ATT) {
      const l = LOC[n];
      if (l < 0) continue;
      g.bindBuffer(g.ARRAY_BUFFER, B[n]);
      g.enableVertexAttribArray(l);
      g.vertexAttribPointer(l, sz, t, nm, st, 0);
    }
    g.uniform3fv(un(P, "lo"), R.lo);
    g.uniform1f(un(P, "sc"), R.sc);
    const LL = new Float32Array(48), LP = new Float32Array(48);
    RS.lamps.forEach((l, i) => {
      if (i >= 16) return;
      if (R.lamps[i]) LP.set(R.lamps[i].p, i * 3);
      if (!l || !l.on) return;
      const k = Math.min((R.dm[i] || 1) * l.b * (o.gain || 1), 2.6 * l.b);
      for (let c = 0; c < 3; c++) LL[i * 3 + c] = l.c[c] * k;
    });
    // a wall towards the viewer is seen from outside: no lamp light on it, only the room's ambient
    const L0 = new Float32Array(48), lit = (on) => g.uniform3fv(un(P, "L"), on ? LL : L0);
    lit(true);
    g.uniform3fv(un(P, "LP"), LP);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, X);
    const one = (q) => {
      const off = q[4] === 2 && RS.off[q[5]], it = q[4] === 2 ? R.items[q[5]] : null, c = off && it ? [(it.lo[0] + it.hi[0]) / 2, (it.lo[2] + it.hi[2]) / 2] : [0, 0];
      g.uniform4f(un(P, "mv"), off ? off[0] : 0, off ? off[1] : 0, off ? Math.cos(off[2] || 0) : 1, off ? Math.sin(off[2] || 0) : 0);
      g.uniform2f(un(P, "mc"), c[0], c[1]);
      g.drawElements(g.TRIANGLES, q[1], g.UNSIGNED_INT, q[0] * 4);
    };
    g.uniform1f(un(P, "al"), 1);
    // the walls towards the viewer: cut away (near 0), see-through (1) or there (2)
    // ... and its windows and doors (frames and glass) on their own: nearOp, or as the wall
    const A3 = [0, 0.24, 1], NEAR_A = A3[S.near || 0], OP_A = A3[S.nearOp ?? S.near ?? 0], front = [];
    for (const q of R.gr) {
      const wl = q[4] === 2 && R.items[q[5]] && R.items[q[5]].wall;
      // a wall's group faces the viewer; a corner's (two sides) goes when either of its walls does
      const isNear = wl ? wl[0] * vx + wl[1] * vz < 0.04 : ((q[2] || q[3]) && q[2] * vx + q[3] * vz < 0.04) || (q.length > 7 && q[6] * vx + q[7] * vz < 0.04), na = q[4] === 1 || q[4] === 3 ? OP_A : NEAR_A;
      if (isNear && !na) continue;
      let a = q[4] === 1 ? S.glass : q[4] === 2 && RS.item[q[5]] != null ? RS.item[q[5]] : 1;
      if (isNear) a = q[4] === 1 ? Math.min(a, na) : a * na;
      if (a <= 0) continue;
      if (a < 1) late.push([q, a, isNear && !wl]);
      else if (isNear && !wl) front.push(q);
      else one(q);
    }
    if (front.length) {
      lit(false);
      for (const q of front) one(q);
      lit(true);
    }
    if (late.length) {
      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      for (const [q, a, nr] of late) {
        lit(!nr);
        g.colorMask(false, false, false, false);
        one(q);
        g.colorMask(true, true, true, true);
        g.depthFunc(g.LEQUAL);
        g.uniform1f(un(P, "al"), a);
        one(q);
        g.depthFunc(g.LESS);
      }
      g.uniform1f(un(P, "al"), 1);
      lit(true);
      g.disable(g.BLEND);
    }
    for (const [n] of ATT) if (LOC[n] >= 0) g.disableVertexAttribArray(LOC[n]);
  }
  /* a lamp behind a wall that is cut away, or hidden with its item */
  function hiddenIn(r, i) {
    const { R } = r, ya = (o.base ?? Math.PI * 0.75) + S.yaw, vx = Math.sin(ya), vz = Math.cos(ya), it = R.items.findIndex((x) => x.lamp === i);
    if (it >= 0 && r.S.item[it] === 0) return true;
    const L = R.lamps[i];
    // a lamp that sits outside the room's floor (a niche) shows only when its wall is drawn
    return !S.near && !S.nearOp && !inside(R, L.p[0], L.p[2]) && R.gr.some((q) => (q[2] || q[3]) && q[2] * vx + q[3] * vz < 0.04 && near(R, L.p, q));
  }
  const hidden = (i) => hiddenIn(rooms[0], i);
  const inside = (R, x, z) => {
    let c = false;
    for (let i = 0, j = R.pts.length - 1; i < R.pts.length; j = i++) {
      const [xi, zi] = R.pts[i], [xj, zj] = R.pts[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  const near = (R, p, q) => {
    // the wall side whose inward normal is q's: is the point behind it?
    const nx = q[2], nz = q[3];
    return R.pts.some((a, i) => {
      const b = R.pts[(i + 1) % R.pts.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      if (Math.abs(-dz / l * nx + dx / l * nz) < 0.99 && Math.abs(dz / l * nx - dx / l * nz) < 0.99) return false;
      const u = ((p[0] - a[0]) * dx + (p[2] - a[1]) * dz) / l, w = (p[0] - a[0]) * nx + (p[2] - a[1]) * nz;
      return u > -0.1 && u < l + 0.1 && w < 0 && w > -1.2;
    });
  };
  /* a point of the room → where it is on the canvas (CSS px) */
  function px(p) {
    const m = M || mat(), x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
    return [((x + 1) / 2) * cv.clientWidth, ((1 - y) / 2) * cv.clientHeight];
  }
  /* the same as an affine map: [a, b, c, d, e, f, g, h] with x' = a·x + b·y + c·z + d, y' = e·x + f·y + g·z + h */
  function affine() {
    const m = M || mat(), W = cv.clientWidth / 2, H = cv.clientHeight / 2;
    return [m[0] * W, m[4] * W, m[8] * W, (m[12] + 1) * W, -m[1] * H, -m[5] * H, -m[9] * H, (1 - m[13]) * H];
  }
  function dispose() {
    try {
      g.getExtension("WEBGL_lose_context")?.loseContext();
    } catch (err) {
      /* gone already */
    }
  }
  /* zoom to z with the point at (nx, ny) on the screen (−1…1, up is +) staying where it is; pan by screen pixels */
  function zoomAt(nx, ny, z) {
    mat();
    const vx = nx * S.h * S.asp + S.mx, vy = ny * S.h + S.my;
    S.zoom = Math.min(ZMAX, Math.max(1, z));
    const h = S.h0 / S.zoom;
    S.panX = (vx - nx * h * S.asp - S.mx0) / S.h0;
    S.panY = (vy - ny * h - S.my0) / S.h0;
    keepIn();
  }
  function panBy(dx, dy) {
    if ((S.zoom || 1) <= 1) return;
    mat();
    S.panX -= ((dx / (cv.clientWidth / 2 || 1)) * S.h * S.asp) / S.h0;
    S.panY += ((dy / (cv.clientHeight / 2 || 1)) * S.h) / S.h0;
    keepIn();
  }
  // the house stays on the screen: the view moves at most to its edges
  function keepIn() {
    const r = 1 - 1 / (S.zoom || 1);
    S.panX = Math.max(-r * (S.asp || 1), Math.min(r * (S.asp || 1), S.panX || 0));
    S.panY = Math.max(-r, Math.min(r, S.panY || 0));
    if (S.zoom <= 1.001) Object.assign(S, { zoom: 1, panX: 0, panY: 0 });
  }
  return { S, draw, px, affine, hidden, dispose, zoomAt, panBy, R: Rs[0], rooms };
}
const ZMAX = 6;

/* Turn the room by dragging sideways on it (any angle); up and down still scroll the page. getView() gives the view
   to turn (it can change between drags); onStart/onEnd(yaw) tell the page (hide what is drawn over it, keep the way
   round). Once per canvas. */
export function dragTurn(cv, getView, { onStart = null, onEnd = null } = {}) {
  if (!cv || cv._m3turn) return;
  cv._m3turn = true;
  let st = null;
  cv.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const v = getView();
    if (!v) return;
    st = { x: e.clientX, y: e.clientY, yaw: v.S.yaw, id: e.pointerId, on: false };
  });
  cv.addEventListener("pointermove", (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (cv._m3pinch) {
      // two fingers took over: this finger does nothing more until it is lifted
      if (st.on) onEnd?.(getView()?.S.yaw ?? 0);
      st = null;
      return;
    }
    const zoomed = (getView()?.S.zoom || 1) > 1;
    if (!st.on) {
      // zoomed in, a finger moves the house about; otherwise a sideways drag turns it
      if (zoomed ? Math.hypot(dx, dy) < 6 : Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      st.on = true;
      st.pan = zoomed;
      st.lx = e.clientX;
      st.ly = e.clientY;
      try {
        cv.setPointerCapture(e.pointerId);
      } catch (err) {
        /* fine */
      }
      onStart?.();
    }
    e.preventDefault();
    const v = getView();
    if (!v) return;
    if (st.pan) {
      v.panBy(e.clientX - st.lx, e.clientY - st.ly);
      st.lx = e.clientX;
      st.ly = e.clientY;
    } else v.S.yaw = st.yaw - (dx / Math.max(200, cv.clientWidth)) * Math.PI * 1.4;
    v.draw();
  });
  const end = (e) => {
    if (!st || e.pointerId !== st.id) return;
    const was = st.on;
    st = null;
    if (was) onEnd?.(getView()?.S.yaw ?? 0);
  };
  cv.addEventListener("pointerup", end);
  cv.addEventListener("pointercancel", end);
}

/* Zoom (0.57, the whole house in Sikkerhed): two fingers pinch in and out round the point between them and move the
   house; a double tap zooms in on the spot and, when close in, shows the whole house again; on a computer a double
   click does the same and pinching on the touchpad (the wheel with ctrl) zooms. Zoomed in, the page does not scroll
   under the house (a finger moves it). Once per canvas; onStart/onEnd as dragTurn's. */
export function zoomPan(cv, getView, { onStart = null, onEnd = null } = {}) {
  if (!cv || cv._m3zoom) return;
  cv._m3zoom = true;
  const pts = new Map();
  let pinch = null, tap = null, anim = 0, quiet = 0;
  const ndc = (x, y) => {
    const b = cv.getBoundingClientRect();
    return [((x - b.left) / (b.width || 1)) * 2 - 1, 1 - ((y - b.top) / (b.height || 1)) * 2];
  };
  const touch = () => (cv.style.touchAction = (getView()?.S.zoom || 1) > 1 ? "none" : "");
  const settle = () => {
    clearTimeout(quiet);
    quiet = setTimeout(() => {
      touch();
      onEnd?.(getView()?.S.yaw ?? 0);
    }, 120);
  };
  const animTo = (nx, ny, z) => {
    const v = getView();
    if (!v) return;
    cancelAnimationFrame(anim);
    onStart?.();
    const z0 = v.S.zoom || 1, t0 = performance.now(), D = 260;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / D), e = 1 - (1 - k) ** 3;
      v.zoomAt(nx, ny, z0 + (z - z0) * e);
      v.draw();
      if (k < 1) anim = requestAnimationFrame(step);
      else settle();
    };
    anim = requestAnimationFrame(step);
  };
  const toggle = (x, y) => {
    const v = getView();
    if (!v) return;
    const [nx, ny] = ndc(x, y);
    animTo(nx, ny, (v.S.zoom || 1) > 1.2 ? 1 : 2.2);
  };
  cv.addEventListener("pointerdown", (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // two fingers go by their touch events below (on iPhone the page takes a finger's pointer events)
    if (pts.size === 2 && e.pointerType !== "touch") {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: getView()?.S.zoom || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      cv._m3pinch = true;
      tap = null;
      onStart?.();
      for (const id of pts.keys())
        try {
          cv.setPointerCapture(id);
        } catch (err) {
          /* fine */
        }
    }
  });
  cv.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!pinch || pts.size < 2) return;
    e.preventDefault();
    const v = getView();
    if (!v) return;
    const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    v.panBy(mx - pinch.mx, my - pinch.my);
    const [nx, ny] = ndc(mx, my);
    v.zoomAt(nx, ny, pinch.z * (d / pinch.d));
    pinch.mx = mx;
    pinch.my = my;
    v.draw();
  });
  const up = (e) => {
    const p = pts.get(e.pointerId);
    pts.delete(e.pointerId);
    if (pinch) {
      if (pts.size < 2) {
        pinch = null;
        setTimeout(() => (cv._m3pinch = false), 0);
        settle();
      }
      return;
    }
    // a double tap with a finger (a mouse has dblclick)
    if (e.type !== "pointerup" || e.pointerType === "mouse" || !p) return;
    const now = performance.now();
    if (tap && now - tap.t < 320 && Math.hypot(p.x - tap.x, p.y - tap.y) < 30) {
      tap = null;
      toggle(p.x, p.y);
    } else tap = { t: now, x: p.x, y: p.y };
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
  /* Two fingers (0.70.0): pinching zooms round the point between them, moving them moves the house and twisting them
     turns it – all at once. */
  let tw = null;
  const two = (e) => {
    const a = e.touches[0], b = e.touches[1];
    return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, ang: Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX), mx: (a.clientX + b.clientX) / 2, my: (a.clientY + b.clientY) / 2 };
  };
  cv.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length < 2) return;
      if (e.cancelable) e.preventDefault();
      const v = getView();
      if (!v) return;
      cancelAnimationFrame(anim);
      const g = two(e);
      tw = { ...g, d0: g.d, ang0: g.ang, z0: v.S.zoom || 1, yaw0: v.S.yaw || 0 };
      pinch = null;
      tap = null;
      cv._m3pinch = true;
      cv.style.touchAction = "none";
      onStart?.();
    },
    { passive: false },
  );
  cv.addEventListener(
    "touchmove",
    (e) => {
      if (!tw || e.touches.length < 2) return;
      if (e.cancelable) e.preventDefault();
      const v = getView();
      if (!v) return;
      const g = two(e);
      let da = g.ang - tw.ang0;
      da = ((((da + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
      v.S.yaw = tw.yaw0 - da;
      const [nx, ny] = ndc(g.mx, g.my);
      v.zoomAt(nx, ny, tw.z0 * (g.d / tw.d0));
      v.panBy(g.mx - tw.mx, g.my - tw.my);
      tw.mx = g.mx;
      tw.my = g.my;
      v.draw();
    },
    { passive: false },
  );
  const twEnd = (e) => {
    if (!tw || e.touches.length >= 2) return;
    tw = null;
    setTimeout(() => (cv._m3pinch = false), 0);
    settle();
  };
  cv.addEventListener("touchend", twEnd);
  cv.addEventListener("touchcancel", twEnd);
  cv.addEventListener("dblclick", (e) => {
    e.preventDefault();
    toggle(e.clientX, e.clientY);
  });
  cv.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey) return; // the page scrolls with the wheel; a touchpad pinch comes with ctrl
      e.preventDefault();
      const v = getView();
      if (!v) return;
      onStart?.();
      const [nx, ny] = ndc(e.clientX, e.clientY);
      v.zoomAt(nx, ny, (v.S.zoom || 1) * Math.exp(-e.deltaY * 0.01));
      v.draw();
      settle();
    },
    { passive: false },
  );
}

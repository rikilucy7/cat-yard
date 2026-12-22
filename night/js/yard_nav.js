// Навигация: сетка земли + узлы площадок (крыши, козырьки) со ссылками-прыжками, A*.
import * as THREE from 'three';
import { HALF } from './yard_kit.js';
const N = 114, S = HALF * 2 / N, NG = N * N;
export function createNav(G, kit, o) {
  const t0 = performance.now(), V = (x, y, z) => new THREE.Vector3(x, y, z), blocked = new Uint8Array(NG);
  kit.raster(N, .42, (c) => c.y1 > .4 && c.y0 < 1.1, (i) => { blocked[i] = 1; });
  for (let i = 0; i < N; i++) for (const k of [0, 1, 2, N - 1, N - 2, N - 3]) blocked[i * N + k] = blocked[k * N + i] = 1;
  const cx = (i) => (i % N + .5) * S - HALF, cz = (i) => ((i / N | 0) + .5) * S - HALF, cell = (x, z) => { const a = Math.min(N - 1, Math.max(0, Math.floor((x + HALF) / S))), b = Math.min(N - 1, Math.max(0, Math.floor((z + HALF) / S))); return b * N + a; };
  // проём двери котельной
  const door = []; for (let z = o.door.z - 3; z <= o.door.z + 4; z += S * .5) for (let x = o.door.x - 1.8; x <= o.door.x + 1.8; x += S * .5) { const c = cell(x, z); if (!door.includes(c)) door.push(c); }
  for (const c of door) blocked[c] = 0;
  // достижимое от старта; остальное закрыть
  const seen = new Uint8Array(NG), st = [cell(o.spawn.x, o.spawn.z)]; seen[st[0]] = 1; const D = [1, -1, N, -N, N + 1, N - 1, -N + 1, -N - 1];
  while (st.length) { const c = st.pop(); for (let k = 0; k < 4; k++) { const n = c + D[k]; if (n >= 0 && n < NG && !seen[n] && !blocked[n]) { seen[n] = 1; st.push(n); } } }
  for (let i = 0; i < NG; i++) if (!seen[i]) blocked[i] = 1;
  const free = []; for (let i = 0; i < NG; i++) if (!blocked[i] && !(Math.abs(cx(i) - 60) < 19.5 && Math.abs(cz(i) - 59) < 17.5)) free.push(i);
  const setDoor = (open) => { for (const c of door) if (Math.abs(cz(c) - o.door.z) < 2) blocked[c] = open ? 0 : 1; };
  // узлы площадок
  const X = [], Y = [], Z = [], PL = [], links = new Map(), link = (a, b, c, j) => { (links.get(a) || links.set(a, []).get(a)).push(b, c, j ? 1 : 0); };
  const inside = (x, y, z) => { for (const c of kit.cols) if (c.y0 < y + .55 && c.y1 > y + .12 && kit.hit(c, x, z, .2)) return true; return false; };
  kit.plats.forEach((p, pi) => {
    const nx = Math.max(1, Math.round((p.hw * 2 - .4) / 2.6)), nz = Math.max(1, Math.round((p.hd * 2 - .4) / 2.6)), id = []; p.nodes = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const lx = nx > 1 ? -p.hw + .45 + i * (p.hw * 2 - .9) / (nx - 1) : 0, lz = nz > 1 ? -p.hd + .45 + j * (p.hd * 2 - .9) / (nz - 1) : 0, x = p.x + lx * p.cos + lz * p.sin, z = p.z - lx * p.sin + lz * p.cos; if (inside(x, p.y, z)) { id.push(-1); continue; } const n = NG + X.length; X.push(x); Y.push(p.y); Z.push(z); PL.push(pi); id.push(n); p.nodes.push(n); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = id[j * nx + i]; if (a < 0) continue; for (const [dx, dz] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) { const u = i + dx, w = j + dz; if (u < 0 || u >= nx || w >= nz) continue; const b = id[w * nx + u]; if (b < 0) continue; const d = Math.hypot(X[a - NG] - X[b - NG], Z[a - NG] - Z[b - NG]); link(a, b, d); link(b, a, d); } }
  });
  const px = (n) => n < NG ? cx(n) : X[n - NG], py = (n) => n < NG ? 0 : Y[n - NG], pz = (n) => n < NG ? cz(n) : Z[n - NG];
  const A = V(), C = V(), Mid = V(), los = (a, b) => G.phys.los(a, b);
  const arc = (a, b) => { A.set(px(a), py(a) + .5, pz(a)); C.set(px(b), py(b) + .5, pz(b)); const hi = Math.max(A.y, C.y) + .75; Mid.set(A.x, hi, A.z); if (!los(A, Mid)) return false; const M2 = V(C.x, hi, C.z); return los(Mid, M2) && los(M2, C); };
  const UP = 3.7, FAR = 7.2;
  for (let a = 0; a < kit.plats.length; a++) for (let b = a + 1; b < kit.plats.length; b++) {
    const p = kit.plats[a], q = kit.plats[b], dy = q.y - p.y; if (Math.abs(dy) > 9) continue; const R = Math.hypot(p.hw, p.hd) + Math.hypot(q.hw, q.hd) + FAR; if ((p.x - q.x) ** 2 + (p.z - q.z) ** 2 > R * R) continue;
    const best = []; for (const n of p.nodes) for (const m of q.nodes) { const d = Math.hypot(px(n) - px(m), pz(n) - pz(m)); if (d < FAR) best.push([d, n, m]); } best.sort((u, w) => u[0] - w[0]);
    let k = 0; for (const [d, n, m] of best.slice(0, 5)) { if (k >= 2) break; if (!arc(n, m)) continue; k++; const j = !(Math.abs(dy) < .3 && d < 1.4), c = d + (j ? 2.5 : 0); if (dy <= UP) link(n, m, c + Math.max(0, dy), j); if (-dy <= UP) link(m, n, c + Math.max(0, -dy), j); }
  }
  kit.plats.forEach((p) => { if (p.y > 9.5) return; let k = 0; // площадка ↔ земля
    const cand = []; for (const n of p.nodes) for (let a = 0; a < 8; a++) for (const r of [1.8, 3.2]) { const g = cell(px(n) + Math.sin(a * .785) * r, pz(n) + Math.cos(a * .785) * r); if (!blocked[g]) cand.push([n, g]); }
    const step = Math.max(1, Math.floor(cand.length / 24)); for (let i = 0; i < cand.length && k < 8; i += step) { const [n, g] = cand[i]; if (!arc(n, g)) continue; k++; const d = Math.hypot(px(n) - px(g), pz(n) - pz(g)); link(n, g, d + 2, 1); if (p.y <= UP) link(g, n, d + 2 + p.y, 1); } });
  const NT = NG + X.length, gs = new Float32Array(NT), from = new Int32Array(NT), jmp = new Uint8Array(NT), stamp = new Uint32Array(NT), done = new Uint32Array(NT); let gen = 0;
  const heap = new Int32Array(NT * 4), hf = new Float32Array(NT * 4); let hn = 0;
  const hpush = (n, f) => { let i = hn++; while (i) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p; } heap[i] = n; hf[i] = f; };
  const hpop = () => { const r = heap[0], n = heap[--hn], f = hf[hn]; let i = 0; for (; ;) { let c = i * 2 + 1; if (c >= hn) break; if (c + 1 < hn && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; heap[i] = heap[c]; hf[i] = hf[c]; i = c; } heap[i] = n; hf[i] = f; return r; };
  function nearGround(x, z) { const c = cell(x, z); if (!blocked[c]) return c; const a = c % N, b = c / N | 0; for (let r = 1; r < 24; r++) { let best = -1, bd = 1e9; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const u = a + i, w = b + j; if (u < 0 || w < 0 || u >= N || w >= N) continue; const n = w * N + u; if (blocked[n]) continue; const d = (cx(n) - x) ** 2 + (cz(n) - z) ** 2; if (d < bd) { bd = d; best = n; } } if (best >= 0) return best; } return cell(o.spawn.x, o.spawn.z); }
  function near(p) { const g = nearGround(p.x, p.z); if (p.y < .9) return g; let best = g, bd = (cx(g) - p.x) ** 2 + (cz(g) - p.z) ** 2 + (p.y * 2) ** 2; for (let i = 0; i < X.length; i++) { const dy = (p.y - Y[i]) * (p.y < Y[i] - .3 ? 5 : 2), d = (X[i] - p.x) ** 2 + (Z[i] - p.z) ** 2 + dy * dy; if (d < bd) { bd = d; best = NG + i; } } return best; }
  const clear = (a, b) => { const x0 = px(a), z0 = pz(a), dx = px(b) - x0, dz = pz(b) - z0, n = Math.ceil(Math.hypot(dx, dz) / (S * .45)); for (let i = 1; i < n; i++) if (blocked[cell(x0 + dx * i / n, z0 + dz * i / n)]) return false; return true; };
  setDoor(false);
  const nav = {
    blocked, setDoor, count: NT,
    path(a, b) {
      const s = near(a), t = near(b); if (s === t) return [{ p: b.clone(), jump: false }];
      gen++; hn = 0; const tx = px(t), ty = py(t), tz = pz(t), H = (n) => 1.25 * Math.hypot(px(n) - tx, (py(n) - ty) * .8, pz(n) - tz);
      gs[s] = 0; from[s] = -1; stamp[s] = gen; hpush(s, H(s)); let ok = false;
      const relax = (c, n, w, j) => { const g = gs[c] + w; if (stamp[n] === gen && gs[n] <= g) return; stamp[n] = gen; gs[n] = g; from[n] = c; jmp[n] = j; if (hn < heap.length - 1) hpush(n, g + H(n)); };
      while (hn) { const c = hpop(); if (done[c] === gen) continue; done[c] = gen; if (c === t) { ok = true; break; }
        if (c < NG) for (let k = 0; k < 8; k++) { const n = c + D[k]; if (blocked[n] || done[n] === gen) continue; if (k > 3) { const e = k < 6 ? N : -N, f = k % 2 ? -1 : 1; if (blocked[c + e] || blocked[c + f]) continue; } relax(c, n, k > 3 ? S * 1.414 : S, 0); }
        const l = links.get(c); if (l) for (let i = 0; i < l.length; i += 3) if (done[l[i]] !== gen && !(l[i] < NG && blocked[l[i]])) relax(c, l[i], l[i + 1], l[i + 2]); }
      if (!ok) return null; const seq = []; for (let c = t; c !== -1; c = from[c]) seq.push(c); seq.reverse();
      const out = []; let i = 0; while (i < seq.length - 1) { let j = i + 1; if (seq[i] < NG && !jmp[seq[j]]) while (j + 1 < seq.length && seq[j + 1] < NG && !jmp[seq[j + 1]] && j - i < 40 && clear(seq[i], seq[j + 1])) j++; out.push({ p: V(px(seq[j]), py(seq[j]), pz(seq[j])), jump: !!jmp[seq[j]] }); i = j; }
      const last = out[out.length - 1]; if (!last.jump && Math.abs(py(t) - b.y) < .8 && Math.hypot(last.p.x - b.x, last.p.z - b.z) < S * 1.5) last.p.copy(b); return out;
    },
    random(c, r) { if (c.y > 2) { const l = []; for (let i = 0; i < X.length; i++) if (Math.abs(Y[i] - c.y) < 2.5 && (X[i] - c.x) ** 2 + (Z[i] - c.z) ** 2 < r * r) l.push(i); if (l.length) { const i = G.rng.pick(l); return V(X[i], Y[i], Z[i]); } }
      for (let k = 0; k < 40; k++) { const a = G.rng() * 6.283, d = Math.sqrt(G.rng()) * r, n = cell(c.x + Math.sin(a) * d, c.z + Math.cos(a) * d); if (!blocked[n]) return V(cx(n), 0, cz(n)); } const n = nearGround(c.x, c.z); return V(cx(n), 0, cz(n)); },
    nearest(p) { const n = near(p); return V(px(n), py(n), pz(n)); },
    free, cellPos: (i) => V(cx(i), 0, cz(i)), links, platNodes: X.length,
  };
  nav.buildMs = performance.now() - t0; return nav;
}

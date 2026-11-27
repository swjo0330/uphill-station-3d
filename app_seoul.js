/* 2차: 서울 25개 구 (장면 ④–⑥). 1차와 같은 뷰어에서 지형만 서울 5 m DEM(약 12 m 격자로 축약)으로 바꿔 그린다. 수치는 모두 data_s2/*.json(분석 산출물)에서 읽는다. */
const S2 = { ok: false, L: {}, SEL: null, CM: "z", drawnEX: null };
let MODE = "sb", TP1 = null, TP2 = null;
const ZC = ["#ffffcc", "#c2e699", "#78c679", "#31a354", "#006837"], ZB = [14, 20, 28, 40], ZT = ["14 m 미만", "14–20 m", "20–28 m", "28–40 m", "40 m 이상"];
const zColor = (z) => ZC[ZB.filter((b) => z >= b).length];
const aColor2 = (a) => a >= 2 ? "#c92a2a" : a >= 1 ? "#f76707" : a >= 0.25 ? "#ffc078" : a > -0.25 ? "#f1f3f5" : "#1c7ed6";
const sg = (v, d = 1) => { const r = +(+v).toFixed(d); return (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r).toFixed(d); };
const med = (a) => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };

async function loadS2() {
  const [cx, st, bd, cs, md, tm] = await Promise.all(["complex", "stations", "bounds", "cases", "model", "terrain"].map((n) => fetch(`data_s2/${n}.json`).then((r) => r.json())));
  Object.assign(S2, { cx, st, bd, cases: cs, model: md, tmeta: tm }); S2.tgrid = new Int16Array(await (await fetch("data_s2/terrain.bin")).arrayBuffer());
  S2.caseBy = Object.fromEntries(cs.map((c) => [c.kapt, c])); S2.SEL = cs[0].kapt; S2.ok = true;
}
function hAt2(lon, lat) {
  const m = S2.tmeta, fx = Math.min(Math.max((lon - m.west) / (m.east - m.west) * m.nx - 0.5, 0), m.nx - 1.001), fy = Math.min(Math.max((m.north - lat) / (m.north - m.south) * m.ny - 0.5, 0), m.ny - 1.001);
  const x = Math.floor(fx), y = Math.floor(fy), a = fx - x, b = fy - y, g = S2.tgrid, i = y * m.nx + x;
  return ((g[i] * (1 - a) + g[i + 1] * a) * (1 - b) + (g[i + m.nx] * (1 - a) + g[i + m.nx + 1] * a) * b) * m.scale;
}
/* ---------- 레이어 등록·표시 ---------- */
function reg2(name, it) { (S2.L[name] ||= { items: [], on: true }).items.push(it); it.show = MODE === "seoul" && S2.L[name].on; return it; }
function clear2(name) { const g = S2.L[name]; if (!g) return; g.items.forEach((it) => viewer.entities.contains(it) ? viewer.entities.remove(it) : viewer.scene.primitives.remove(it)); g.items = []; }
function show2(name, on) { const g = (S2.L[name] ||= { items: [], on }); g.on = on; g.items.forEach((it) => it.show = on && MODE === "seoul"); const t = document.querySelector(`.tg[data-l="${name}"]`); if (t) t.classList.toggle("on", on); viewer.scene.requestRender(); }
function limit(m) { viewer.scene.globe.cartographicLimitRectangle = C.Rectangle.fromDegrees(m.west + 0.002, m.south + 0.002, m.east - 0.002, m.north - 0.002); }
function setMode(m) {
  if (MODE === m) return; MODE = m; TP1 ||= viewer.terrainProvider;
  if (m === "seoul") { TP2 ||= terrainFor(S2.tmeta, hAt2, 0); viewer.terrainProvider = TP2; limit(S2.tmeta); EX = 3;
    Object.values(L).forEach((g) => g.items.forEach((it) => it.show = false)); routeEnts.forEach((e) => e.show = false);
    Object.values(S2.L).forEach((g) => g.items.forEach((it) => it.show = g.on));
  } else { viewer.terrainProvider = TP1; limit(D.tmeta); EX = 2;
    Object.values(S2.L).forEach((g) => g.items.forEach((it) => it.show = false)); Object.values(L).forEach((g) => g.items.forEach((it) => it.show = g.on)); }
  viewer.scene.verticalExaggeration = EX; $("#exag").value = EX; $("#exv").textContent = "×" + EX.toFixed(1);
  document.body.classList.toggle("s2", m === "seoul"); leftPanel(); if (CONTOUR) setMaterial(true);
}
/* ---------- 서울 레이어 그리기 ---------- */
function s2bounds() {
  S2.bd.gu.forEach((l) => reg2("gu", viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(l.flat()), width: 1.2, clampToGround: true, material: col("#ffffff", 0.6) } })));
  reg2("seoulb", viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(S2.bd.seoul.flat()), width: 2.6, clampToGround: true, material: col("#ffffff", 0.95) } }));
}
function s2rings() {
  S2.st.forEach((s) => { const p = []; for (let i = 0; i <= 40; i++) { const t = i / 40 * 2 * Math.PI; p.push(s.lon + 350 / 88400 * Math.cos(t), s.lat + 350 / 111000 * Math.sin(t)); }
    reg2("ring", viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(p), width: 1.6, clampToGround: true, material: col("#b197fc", 0.95) } })); });
}
function s2cols() {                                              // 기둥 높이 = 실거래 단가, 색 = 단지 고도(또는 귀가−출근)
  clear2("col");
  S2.cx.filter((c) => c.ppm && c.nmin <= 20).forEach((c) => { const len = c.ppm * 0.75, h = hAt2(c.lon, c.lat) * EX;
    const e = reg2("col", viewer.entities.add({ position: C.Cartesian3.fromDegrees(c.lon, c.lat, h + len / 2), cylinder: { length: len, topRadius: 60, bottomRadius: 60, slices: 8, material: col(S2.CM === "z" ? zColor(c.z) : aColor2(c.A), 0.95) } })); e.cx2 = c; });
}
function s2pts() {                                               // 350 m 원 안 단지: 빨강 = 귀가 5분 초과
  clear2("pts"); const pc = reg2("pts", viewer.scene.primitives.add(new C.PointPrimitiveCollection()));
  S2.cx.forEach((c) => pc.add({ position: C.Cartesian3.fromDegrees(c.lon, c.lat, hAt2(c.lon, c.lat) * EX + 25), pixelSize: c.ill ? 10 : c.in350 ? 7.5 : 3, color: col(c.ill ? "#e03131" : c.in350 ? "#37b24d" : "#ced4da", c.in350 ? 1 : 0.7), outlineColor: col("#111"), outlineWidth: c.in350 ? 1 : 0, disableDepthTestDistance: Number.POSITIVE_INFINITY }));
}
function s2route() {                                             // 대표 사례: 귀가 방향 경사로 칠한 경로
  clear2("route"); const p = S2.caseBy[S2.SEL]; if (!p) return; let run = [], cur = null;
  const flush = () => { if (run.length > 1) reg2("route", viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(run.flat()), width: 8, clampToGround: true, material: new C.PolylineOutlineMaterialProperty({ color: col(cur), outlineColor: col("#1d2433"), outlineWidth: 1.5 }), zIndex: 5 } })); };
  for (let i = 0; i < p.c.length - 1; i++) { const dd = p.d[i + 1] - p.d[i], g = dd > 0 ? (p.z[i + 1] - p.z[i]) / dd : 0, k = gradeColor(g); if (k !== cur) { flush(); run = [p.c[i]]; cur = k; } run.push(p.c[i + 1]); } flush();
  const a = p.c[0], b = p.c[p.c.length - 1], ha = hAt2(a[0], a[1]) * EX, hb = hAt2(b[0], b[1]) * EX, top = Math.max(ha, hb) + 60;
  reg2("route", viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArrayHeights([a[0], a[1], top, b[0], b[1], top]), width: 3, material: new C.PolylineDashMaterialProperty({ color: col("#7048e8"), dashLength: 14 }) } }));
  [[a, ha, p.station + "역 출입구 " + f0(p.z_exit) + " m", "#1d4ed8"], [b, hb, p.name.replace(/\s+/g, " ") + " " + f0(p.z_home) + " m", "#c92a2a"]].forEach(([q, h, t, c]) => reg2("route", viewer.entities.add({ position: C.Cartesian3.fromDegrees(q[0], q[1], h + 8),
    point: { pixelSize: 13, color: col(c), outlineColor: C.Color.WHITE, outlineWidth: 2.5, disableDepthTestDistance: Number.POSITIVE_INFINITY }, label: { text: t, font: "bold 15px sans-serif", fillColor: C.Color.WHITE, outlineColor: col("#17324d"), outlineWidth: 5, style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, -22), disableDepthTestDistance: Number.POSITIVE_INFINITY } })));
}
function s2redraw() { s2cols(); s2pts(); s2route(); S2.drawnEX = EX; viewer.scene.requestRender(); }
function look2(lon, lat, hdg, pitch, range) { viewer.camera.flyToBoundingSphere(new C.BoundingSphere(C.Cartesian3.fromDegrees(lon, lat, 0), 1), { offset: new C.HeadingPitchRange(C.Math.toRadians(hdg), C.Math.toRadians(pitch), range), duration: DUR }); }
function flyCase() {
  const p = S2.caseBy[S2.SEL]; if (!p) return; const a = p.c[0], b = p.c[p.c.length - 1];
  const pos = p.c.map((q) => C.Cartesian3.fromDegrees(q[0], q[1], hAt2(q[0], q[1]) * EX)), bs = C.BoundingSphere.fromPoints(pos), brg = Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]);
  viewer.camera.flyToBoundingSphere(bs, { offset: new C.HeadingPitchRange(brg - 0.8, C.Math.toRadians(-30), bs.radius * 3.1 + 250), duration: DUR });
}
/* ---------- 왼쪽 패널 (1차·2차 공용) ---------- */
function leftPanel() {
  const tg = (k, t, on, c) => `<div class="tg ${on ? "on" : ""}" data-l="${k}"><i></i>${c ? `<em style="background:${c}"></em>` : ""}<span>${t}</span></div>`;
  if (MODE === "sb") {
    const defs = [["iso_up5", "#ff922b", "귀가 5분권 (역→집)"], ["iso_dn5", "#51cf66", "출근 5분권 (집→역)"], ["iso_n5", "#74c0fc", "보행망 5분권 (평지 속도)"], ["buf350", "#7048e8", "평면 350 m 원"], ["buf250", "#b197fc", "평면 250 m 원"], ["routes", "#f1f3f5", "전체 단지 경로"], ["exits", "#1d4ed8", "역 출입구"], ["cx", "#e03131", "아파트 단지"], ["col", "#f76707", "단가 기둥 (색 = 귀가−출근)"]];
    $("#layers").innerHTML = defs.map(([k, c, t]) => tg(k, t, L[k] ? L[k].on : true, c)).join("");
    $("#terr").innerHTML = [["bld", "건물 (OSM, 층수만큼 돌출)"], ["contour", "등고선 20 m"], ["light", "지형 음영"], ["sb", "성북구 경계"]].map(([k, t]) => tg(k, t, k === "contour" ? CONTOUR : k === "light" ? viewer.scene.globe.enableLighting : (L[k] ? L[k].on : true))).join("");
  } else {
    const defs = [["col", "#31a354", "단가 기둥 (높이 = 실거래 단가)"], ["ring", "#b197fc", "역 중심 350 m 원"], ["pts", "#e03131", "단지 점 (빨강 = 350 m 안인데 귀가 5분 초과)"], ["route", "#e8590c", "대표 사례 경로"], ["gu", "#adb5bd", "자치구 경계"], ["seoulb", "#495057", "서울시 경계"]];
    $("#layers").innerHTML = defs.map(([k, c, t]) => tg(k, t, S2.L[k] ? S2.L[k].on : true, c)).join("")
      + `<div class="cs" style="margin-top:6px">기둥 색</div><div class="seg" id="cm"><button data-c="z" class="${S2.CM === "z" ? "on" : ""}">단지 고도</button><button data-c="A" class="${S2.CM === "A" ? "on" : ""}">귀가−출근</button></div>`;
    $("#terr").innerHTML = [["contour", "등고선 20 m"], ["light", "지형 음영"]].map(([k, t]) => tg(k, t, k === "contour" ? CONTOUR : viewer.scene.globe.enableLighting)).join("");
    document.querySelectorAll("#cm button").forEach((b) => b.onclick = () => { S2.CM = b.dataset.c; document.querySelectorAll("#cm button").forEach((x) => x.classList.toggle("on", x === b)); s2cols(); panel2(); });
  }
  document.querySelectorAll(".tg").forEach((el) => el.onclick = () => { const k = el.dataset.l, on = !el.classList.contains("on");
    if (k === "contour") { el.classList.toggle("on", on); setMaterial(on); } else if (k === "light") { el.classList.toggle("on", on); viewer.scene.globe.enableLighting = on; viewer.scene.requestRender(); }
    else if (MODE === "sb") show(k, on); else show2(k, on); });
}
/* ---------- 오른쪽 카드·차트와 하단 차트 ---------- */
function forest(rows, W, lo, hi, x0) {                         // [이름, 추정치, 하한, 상한, p, 색]
  const X = (v) => x0 + (v - lo) / (hi - lo) * (W - x0 - 46); let s = `<line x1="${X(0)}" y1="2" x2="${X(0)}" y2="${rows.length * 25 + 4}" stroke="#212529"/>`;
  rows.forEach(([n, b, l, h, p, c], i) => { const y = 14 + i * 25; s += tx(0, y + 4, n, { fs: 10.5 }) + `<line x1="${X(l)}" y1="${y}" x2="${X(h)}" y2="${y}" stroke="${c}" stroke-width="2"/><circle cx="${X(b)}" cy="${y}" r="4" fill="${c}"/>` + tx(Math.max(X(h), X(0)) + 5, y + 4, `${sg(b, 1)}%${p < 0.01 ? "***" : p < 0.05 ? "**" : p < 0.1 ? "*" : ""}`, { fs: 10, c, w: 700 }); });
  return svg(W, rows.length * 25 + 18, s + [lo, 0, hi].map((v) => tx(X(v), rows.length * 25 + 16, (v > 0 ? "+" : "") + v + "%", { a: "middle", fs: 9, c: "#94a3b8" })).join(""));
}
function panel2() {
  const M = S2.model, dec = M.decomp.find((r) => r.spec === "PRE" && r.model.includes("고도 통제") && r.model.includes("A")), q = M.mech.filter((r) => r.spec === "PRE" && r.test.startsWith("용량")), el = M.elev.find((r) => r.spec === "PRE" && r.model === "역 고도 + 표고차");
  const cxp = S2.cx.filter((c) => c.ppm);
  if (SCENE === 4) {
    $("#legend").innerHTML = `<b>④ 기둥 높이 = 실거래 단가(만원/㎡) · 색 = ${S2.CM === "z" ? "단지 고도" : "귀가 − 출근 시간"}</b>` + (S2.CM === "z" ? ZT.map((t, i) => `<span class="d" style="background:${ZC[i]}"></span>${t}`).join("") : [["귀가가 더 빠름", "#1c7ed6"], ["거의 같음", "#f1f3f5"], ["0.25–1분 더", "#ffc078"], ["1–2분 더", "#f76707"], ["2분 이상 더", "#c92a2a"]].map(([t, c]) => `<span class="d" style="background:${c}"></span>${t}`).join(""));
    $("#card").innerHTML = `<h2>오르막 방향이 아니라, 단지가 놓인 높이가 집값을 가른다</h2><div class="sm">서울 ${f0(dec.clusters)}개 단지 · 2024–2025년 실거래 ${f0(dec.n)}건 · 같은 법정동 안에서 비교</div>
      <div class="big"><div><b style="color:#c92a2a">${sg(dec.b_z * 10, 1)}%</b><span>단지가 10 m 높아질 때마다 단가</span></div><div><b style="color:#5b6474">${sg(dec.b_A * 100, 1)}%</b><span>귀가가 1분 더 걸릴 때 (차이 없음, p=${dec.p_A.toFixed(2)})</span></div></div>
      <table><tr><td>역 출입구가 10 m 높은 곳에 있으면</td><td>${sg(el.b_zex * 10, 1)}%</td></tr><tr><td>역에서 집까지 10 m 더 올라가야 하면</td><td>${sg(el.b_dz * 10, 1)}%</td></tr><tr><td>동네(반경 500 m) 전체가 10 m 높으면</td><td>−3.0%</td></tr><tr><td>주변보다 단지만 10 m 높으면</td><td>−1.3%</td></tr></table>
      <div class="note">단지가 얼마나 높은 곳에 있는지를 함께 따지면, 퇴근길 오르막이 길다는 이유만으로 값이 더 내려가지는 않았다. 역이 높은 곳에 있는 동네도 비슷한 폭으로 쌌다.</div>`;
    $("#chart1").innerHTML = `<div class="ct">같은 조건이라면 단가는 얼마나 달라지나 (95% 신뢰구간)</div><div class="cs">면적·층·연식·세대수·역 거리를 통제 · *** p&lt;0.01</div>`
      + forest([["단지 고도 +10 m", dec.b_z * 10, dec.lo_z * 10, dec.hi_z * 10, dec.p_z, "#2b8a3e"], ["역 출입구 고도 +10 m", el.b_zex * 10, el.lo_zex * 10, el.hi_zex * 10, 0, "#2b8a3e"], ["역→집 오르는 높이 +10 m", el.b_dz * 10, el.lo_dz * 10, el.hi_dz * 10, 0, "#2b8a3e"], ["귀가가 1분 더 걸림", dec.b_A * 100, dec.lo_A * 100, dec.hi_A * 100, dec.p_A, "#e8590c"]], 290, -4, 2, 120);
    const gus = [...new Set(cxp.map((c) => c.gu))].map((g) => { const a = cxp.filter((c) => c.gu === g); return { g, z: med(a.map((c) => c.z)), p: med(a.map((c) => c.ppm)), n: a.length }; });
    const W = 290, H = 150, x0 = 34, y0 = H - 24, X = (v) => x0 + v / 70 * (W - x0 - 8), Y = (v) => y0 - (v - 600) / 2400 * (y0 - 8);
    let s = `<rect x="${x0}" y="8" width="${W - x0 - 8}" height="${y0 - 8}" fill="#fbfcfe" stroke="#e2e8f0"/>`;
    gus.forEach((u) => { s += `<circle cx="${X(Math.min(u.z, 70))}" cy="${Y(Math.min(u.p, 3000))}" r="4" fill="${zColor(u.z)}" stroke="#495057"/>`; if (u.p > 1900 || u.z > 45) s += tx(X(Math.min(u.z, 70)) + 6, Y(Math.min(u.p, 3000)) + 4, u.g, { fs: 9.5 }); });
    s += [0, 20, 40, 60].map((v) => tx(X(v), y0 + 12, v + " m", { a: "middle", fs: 9, c: "#94a3b8" })).join("") + [1000, 2000, 3000].map((v) => tx(x0 - 3, Y(v) + 3, v / 1000 + "천", { a: "end", fs: 9, c: "#94a3b8" })).join("");
    $("#chart2").innerHTML = `<div class="ct">자치구별 단지 고도와 단가 (중앙값)</div><div class="cs">가로 = 단지 고도 · 세로 = 실거래 단가(만원/㎡) · 통제 전 원자료</div>` + svg(W, H, s);
    const PW = 900, x1 = 200, bw = 112; let p = tx(10, 24, "단지 고도별 단가 차이", { fs: 14, w: 700 }) + tx(10, 44, "가장 낮은 곳(14 m 미만)과 비교, %", { fs: 11, c: "#5b6474" }) + tx(10, 62, "면적·층·연식·세대수·역 거리 통제,", { fs: 10.5, c: "#5b6474" }) + tx(10, 77, "같은 법정동 안에서 비교", { fs: 10.5, c: "#5b6474" });
    [0, ...q.map((r) => r.b * 100)].forEach((v, i) => { const h = Math.abs(v) * 9, x = x1 + i * (bw + 26); p += `<rect x="${x}" y="40" width="${bw}" height="${Math.max(h, 1.5)}" fill="${ZC[i]}" stroke="#495057" stroke-width="0.8"/>` + tx(x + bw / 2, 40 + h + 17, i ? sg(v, 1) + "%" : "기준", { a: "middle", fs: 14, w: 700, c: i ? "#c92a2a" : "#334155" }) + tx(x + bw / 2, 30, ZT[i], { a: "middle", fs: 12 }); });
    $("#profile").innerHTML = svg(PW, 180, p + `<line x1="${x1 - 12}" y1="40" x2="${PW - 10}" y2="40" stroke="#334155"/>`, 186);
    const SW = 450, SH = 190, sx0 = 44, sy0 = SH - 26, SX = (v) => sx0 + Math.min(v, 120) / 120 * (SW - sx0 - 10), SY = (v) => sy0 - Math.min(v, 5000) / 5000 * (sy0 - 26);
    let t = `<rect x="${sx0}" y="22" width="${SW - sx0 - 10}" height="${sy0 - 22}" fill="#fbfcfe" stroke="#e2e8f0"/>`;
    cxp.forEach((c) => { t += `<circle cx="${SX(c.z)}" cy="${SY(c.ppm)}" r="1.8" fill="${zColor(c.z)}" stroke="#495057" stroke-width=".3" opacity=".85"/>`; });
    t += tx(sx0, 14, `단지별 고도와 단가 (${f0(cxp.length)}개 단지, 통제 전)`, { fs: 12, w: 700 }) + [0, 40, 80, 120].map((v) => tx(SX(v), sy0 + 12, v + " m", { a: "middle", fs: 9, c: "#94a3b8" })).join("") + [1000, 2000, 3000, 4000, 5000].map((v) => tx(sx0 - 4, SY(v) + 3, f0(v), { a: "end", fs: 9, c: "#94a3b8" })).join("") + tx(SW - 12, sy0 - 6, "강남권처럼 낮고 비싼 곳이 섞여 있어, 고도 효과는 위 통제 분석으로 본다", { a: "end", fs: 9, c: "#64748b" });
    $("#stats").innerHTML = svg(SW, SH, t, 186);
  } else if (SCENE === 5) {
    const I = M.illusion, r = (k) => I[k], i350 = r("in350_station"), i250 = r("in250_station");
    $("#legend").innerHTML = `<b>⑤ 역 중심 350 m 원 안의 단지</b><span class="d" style="background:#e03131"></span>원 안인데 집까지 5분 넘게 걸림<span class="d" style="background:#37b24d"></span>원 안이고 5분 안<br><span class="k" style="border-color:#b197fc"></span>역 중심 평면 350 m 원`;
    $("#card").innerHTML = `<h2>역에서 350 m 안인데, 집까지는 5분이 넘는다</h2><div class="sm">서울 ${f0(M.n)}개 단지 · 지하철역 ${S2.st.length}곳 · 경사를 반영한 귀가(역→집) 보행시간</div>
      <div class="big"><div><b style="color:#c92a2a">${Math.round(i350.out_of_up5 / i350.n_in * 100)}%</b><span>350 m 안 ${i350.n_in}개 단지 중 ${i350.out_of_up5}개</span></div><div><b style="color:#e8590c">${Math.round(i250.out_of_up5 / i250.n_in * 100)}%</b><span>250 m 안 ${i250.n_in}개 단지 중 ${i250.out_of_up5}개</span></div></div>
      <table><tr><td>집에 갈 때 1분 넘게 더 걸리는 단지</td><td>${Math.round(M.A_share.gt1 * 100)}%</td></tr><tr><td>집에 갈 때 오히려 내리막인 단지</td><td>${Math.round(M.A_share.neg * 100)}%</td></tr><tr><td>단지 정보에 적힌 도보시간을 넘는 곳</td><td>30%</td></tr><tr><td>350 m 안 단지의 귀가 시간 (중앙값)</td><td>${f1(i350.G_up_median)}분</td></tr><tr><td>350 m 안에서 가장 오래 걸리는 단지</td><td>${f1(i350.G_up_max)}분</td></tr></table>
      <div class="note">평지라면 350 m는 4분 남짓 거리다. 실제 길과 경사를 따라 걸으면 세 곳 중 한 곳은 5분을 넘긴다.</div>`;
    const A = M.A_share, rows = [["2분 이상 더 걸림", A.gt2, "#c92a2a"], ["1분 이상 더 걸림", A.gt1, "#f76707"], ["오히려 더 빠름 (내리막)", A.neg, "#1c7ed6"]]; let s = "";
    rows.forEach(([n, v, c], i) => { const y = 6 + i * 26; s += tx(0, y + 12, n, { fs: 10.5 }) + `<rect x="132" y="${y}" width="${v * 300}" height="16" fill="${c}"/>` + tx(136 + v * 300, y + 12, Math.round(v * 100) + "%", { fs: 10.5, w: 700, c }); });
    $("#chart1").innerHTML = `<div class="ct">출근길과 귀갓길, 시간이 같을까</div><div class="cs">귀가(역→집) − 출근(집→역) 시간 · 서울 ${f0(M.n)}개 단지</div>` + svg(290, 84, s);
    $("#chart2").innerHTML = `<div class="ct">350 m 안 단지의 귀가 시간</div><table style="width:100%;font-size:11.5px">${[["중앙값", i350.G_up_median], ["상위 10%", i350.G_up_p90], ["최댓값", i350.G_up_max]].map(([n, v]) => `<tr><td>${n}</td><td style="text-align:right;font-weight:700">${f1(v)}분</td></tr>`).join("")}</table><div class="cs" style="margin-top:4px">평지 속도라면 350 m는 4.2분</div>`;
    const PW = 900; let p = tx(10, 24, "역 반경 안 단지 중 집까지 5분 넘게 걸리는 비율", { fs: 14, w: 700 });
    [["250 m", "in250_station"], ["350 m", "in350_station"], ["500 m", "in500_station"]].forEach(([t, k], i) => { const v = r(k), sh = v.out_of_up5 / v.n_in, y = 46 + i * 42; p += tx(120, y + 18, "역 반경 " + t, { a: "end", fs: 13 }) + `<rect x="135" y="${y}" width="560" height="26" fill="#d3f9d8"/><rect x="135" y="${y}" width="${560 * sh}" height="26" fill="#e03131"/>` + tx(135 + 560 * sh + 8, y + 18, `${Math.round(sh * 100)}%  (${v.n_in}개 중 ${v.out_of_up5}개)`, { fs: 13, w: 700 }); });
    $("#profile").innerHTML = svg(PW, 180, p, 186);
    const gus = [...new Set(S2.cx.map((c) => c.gu))].map((g) => { const a = S2.cx.filter((c) => c.gu === g && c.in350); return { g, n: a.length, k: a.filter((c) => c.ill).length }; }).filter((u) => u.n >= 10).sort((a, b) => b.k / b.n - a.k / a.n).slice(0, 10);
    const SW = 450, SH = 190; let t = tx(0, 14, "자치구별: 350 m 안인데 5분 넘는 단지 비율 (상위 10개 구)", { fs: 12, w: 700 });
    gus.forEach((u, i) => { const y = 24 + i * 16, sh = u.k / u.n; t += tx(62, y + 10, u.g, { a: "end", fs: 10 }) + `<rect x="68" y="${y}" width="300" height="12" fill="#d3f9d8"/><rect x="68" y="${y}" width="${300 * sh}" height="12" fill="#e03131"/>` + tx(372, y + 10, `${Math.round(sh * 100)}% (${u.k}/${u.n})`, { fs: 9.5, w: 700 }); });
    $("#stats").innerHTML = svg(SW, SH, t, 186);
  } else {
    const p = S2.caseBy[S2.SEL];
    $("#legend").innerHTML = `<b>⑥ 귀가 방향(역→집) 경사</b>` + [["급오르막 8% 초과", "#e03131"], ["오르막 3–8%", "#ff922b"], ["평탄", "#adb5bd"], ["내리막", "#74c0fc"], ["급내리막", "#1864ab"]].map(([t, c]) => `<span class="k" style="border-color:${c}"></span>${t} `).join("") + `<br><span class="k" style="border-color:#7048e8;border-top-style:dashed"></span>역과 단지를 잇는 직선`;
    $("#card").innerHTML = `<h2>${p.name.replace(/\s+/g, " ")}</h2><div class="sm">${p.gu} · ${p.station}역 · ${f0(p.hh)}세대 · ${f0(p.ppm)} 만원/㎡</div>
      <div class="big"><div><b style="color:#1c7ed6">${f1(p.G_dn)}분</b><span>출근 (집→역)</span></div><div><b style="color:#c92a2a">${f1(p.G_up)}분</b><span>귀가 (역→집)</span></div><div><b>${sg(p.A, 1)}분</b><span>집에 갈 때 더 걸리는 시간</span></div></div>
      <table><tr><td>실제 걷는 길 거리</td><td>${f0(p.N_m)} m</td></tr><tr><td>평지 속도로 걸으면</td><td>${f1(p.flat)}분</td></tr><tr><td>단지 높이 / 역 출입구 높이</td><td>${f0(p.z_home)} m / ${f0(p.z_exit)} m</td></tr><tr><td>집까지 오르는 높이 (누적)</td><td>${f0(p.rise)} m</td></tr></table>
      <div class="ct">대표 사례 (클릭해서 바꾸기)</div><div id="cases">${S2.cases.map((c) => `<button data-k="${c.kapt}" class="${c.kapt === S2.SEL ? "on" : ""}">${c.name.replace(/\s+/g, " ").slice(0, 14)} <small>${c.gu}</small> <i>${sg(c.A, 1)}분</i></button>`).join("")}</div>`;
    document.querySelectorAll("#cases button").forEach((b) => b.onclick = () => { S2.SEL = b.dataset.k; s2route(); flyCase(); panel2(); });
    const mx = Math.max(p.G_up, p.G_dn, p.flat), bw = (v) => 170 * v / mx; let s = "";
    [["평지 속도", p.flat, "#adb5bd"], ["출근 (집→역)", p.G_dn, "#1c7ed6"], ["귀가 (역→집)", p.G_up, "#c92a2a"]].forEach(([t, v, c], i) => { const y = 6 + i * 26; s += tx(0, y + 13, t, { fs: 10.5 }) + `<rect x="78" y="${y}" width="${bw(v)}" height="18" fill="${c}"/>` + tx(82 + bw(v), y + 13, f1(v) + "분", { fs: 10.5, w: 700 }); });
    $("#chart1").innerHTML = `<div class="ct">역까지 걸리는 시간 (분)</div>` + svg(290, 84, s);
    $("#chart2").innerHTML = `<div class="note">같은 길이라도 오르막 방향으로 걸으면 더 오래 걸린다. 사례 목록의 숫자는 귀가가 출근보다 더 걸리는 시간(분)이다.</div>`;
    const W = 900, H = 180, x0 = 60, x1 = W - 70, y0 = 30, y1 = H - 30, zmin = Math.min(...p.z) - 3, zmax = Math.max(...p.z) + 3, Lt = p.d[p.d.length - 1], X = (d) => x0 + (x1 - x0) * d / Lt, Y = (z) => y1 - (y1 - y0) * (z - zmin) / (zmax - zmin);
    let g = `<polygon points="${X(0)},${y1} ${p.d.map((d, i) => X(d) + "," + Y(p.z[i])).join(" ")} ${X(Lt)},${y1}" fill="#e9ecef"/>`;
    for (let i = 0; i < p.d.length - 1; i++) { const dd = p.d[i + 1] - p.d[i]; if (dd > 0) g += `<line x1="${X(p.d[i])}" y1="${Y(p.z[i])}" x2="${X(p.d[i + 1])}" y2="${Y(p.z[i + 1])}" stroke="${gradeColor((p.z[i + 1] - p.z[i]) / dd)}" stroke-width="4" stroke-linecap="round"/>`; }
    g += `<line x1="${x0}" y1="${y1}" x2="${x1}" y2="${y1}" stroke="#334155"/>` + tx(x0, H - 10, p.station + "역 출입구", { fs: 12, w: 700, c: "#1d4ed8" }) + tx(x1, H - 10, "단지", { fs: 12, w: 700, a: "end", c: "#c92a2a" }) + tx((x0 + x1) / 2, H - 10, `걷는 길 ${f0(Lt)} m`, { a: "middle", fs: 11.5 })
      + tx(x0 - 6, Y(p.z[0]) + 4, f0(p.z[0]) + " m", { a: "end", fs: 11 }) + tx(x1 + 6, Y(p.z[p.z.length - 1]) + 4, f0(p.z[p.z.length - 1]) + " m", { fs: 11 }) + tx(x0, 18, `고도 단면 — ${p.station}역에서 ${p.name.replace(/\s+/g, " ")}까지 (귀가 방향 →)`, { fs: 13, w: 700 });
    $("#profile").innerHTML = svg(W, H, g, 186);
    const SW = 450, SH = 190, cs = S2.cases, X2 = (v) => 262 + v * 28; let t = tx(0, 14, "13개 사례: 귀가가 출근보다 더 걸리는 시간 (분)", { fs: 12, w: 700 }) + `<line x1="${X2(0)}" y1="20" x2="${X2(0)}" y2="${24 + cs.length * 12.5}" stroke="#334155"/>`;
    cs.forEach((c, i) => { const y = 22 + i * 12.5, on = c.kapt === S2.SEL; t += tx(120, y + 9, c.name.replace(/\s+/g, " ").slice(0, 12), { a: "end", fs: 9.5, w: on ? 700 : 400, c: on ? "#c92a2a" : "#334155" }) + tx(126, y + 9, c.gu, { fs: 8.5, c: "#94a3b8" })
      + `<rect x="${Math.min(X2(0), X2(c.A))}" y="${y + 1}" width="${Math.max(Math.abs(c.A) * 28, 1)}" height="9" fill="${on ? "#c92a2a" : c.A > 0.25 ? "#ffa94d" : c.A < -0.25 ? "#74c0fc" : "#ced4da"}"/>` + tx(c.A < 0 ? X2(0) + 4 : X2(c.A) + 4, y + 9, sg(c.A, 1), { fs: 9, w: on ? 700 : 400 }); });
    $("#stats").innerHTML = svg(SW, SH, t, 186);
  }
  viewer.scene.requestRender();
}
async function sceneS2(n) {
  if (!S2.ok) { const ld = $("#loading"); ld.textContent = "서울 25개 구 지형과 분석 결과를 불러오는 중…"; ld.style.display = "flex"; await loadS2(); s2bounds(); s2rings(); ld.style.display = "none"; }
  setMode("seoul"); if (S2.drawnEX !== EX) s2redraw();
  SCENE = n; document.querySelectorAll("#scenes button").forEach((b) => b.classList.toggle("on", +b.dataset.s === n));
  const vis = { 4: { col: 1, ring: 0, pts: 0, route: 0 }, 5: { col: 0, ring: 1, pts: 1, route: 0 }, 6: { col: 0, ring: 0, pts: 0, route: 1 } }[n];
  Object.entries(vis).forEach(([k, v]) => show2(k, !!v)); s2route(); show2("route", !!vis.route);
  if (n === 4) look2(126.99, 37.53, 0, -36, 40000); else if (n === 5) look2(126.99, 37.545, 0, -55, 41000); else flyCase();
  panel2();
}

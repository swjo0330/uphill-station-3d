/* 오르막 역세권 3D — CesiumJS. 지형은 분석에 쓴 5 m DEM을 웹 표시용 격자(약 18 m, terrain.bin)로 줄여 쓴다. 모든 수치는 분석 산출물(data/*.json)에서 읽는다. */
const D = {}; let viewer, EX = 2, K = 1, SCENE = 1, SEL = null, DUR = 1.6;
const $ = (q) => document.querySelector(q);
const C = Cesium, col = (h, a = 1) => C.Color.fromCssColorString(h).withAlpha(a);
const FLAT = 6 * Math.exp(-3.5 * 0.05) * 1000 / 60;          // Tobler 평지 속도 m/분
const tobler = (d, dz) => d / (6 * Math.exp(-3.5 * Math.abs(dz / d + 0.05)) * 1000 / 60);
const f1 = (v) => (v == null || isNaN(v)) ? "–" : (+v).toFixed(1), f0 = (v) => (v == null || isNaN(v)) ? "–" : Math.round(v).toLocaleString();
const gradeColor = (g) => g > 0.08 ? "#e03131" : g > 0.03 ? "#ff922b" : g < -0.08 ? "#1864ab" : g < -0.03 ? "#74c0fc" : "#adb5bd";
const aColor = (a) => a >= 2 ? "#c92a2a" : a >= 1 ? "#f76707" : a >= 0.5 ? "#ffa94d" : a >= 0 ? "#ffe8cc" : "#74c0fc";

async function load() {
  const names = ["complex", "paths", "path_seg", "exits", "stations", "iso_up5", "iso_dn5", "iso_n5", "buf250", "buf350", "seongbuk"];
  const js = await Promise.all(names.map((n) => fetch(`data/${n}.geojson`).then((r) => r.json())));
  names.forEach((n, i) => D[n] = js[i]);
  [D.tmeta, D.buildings, D.model, D.summary] = await Promise.all(["terrain.json", "buildings.json", "model.json", "summary.json"].map((n) => fetch(`data/${n}`).then((r) => r.json())));
  D.tgrid = new Int16Array(await (await fetch("data/terrain.bin")).arrayBuffer());
  D.cx = D.complex.features.map((f) => ({ ...f.properties, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
  D.cxBy = Object.fromEntries(D.cx.map((c) => [c.kapt, c]));
  D.pathBy = {}; D.paths.features.forEach((f) => { const p = f.properties; D.pathBy[p.kapt] = { ...p, c: f.geometry.coordinates, d: typeof p.prof_d === "string" ? JSON.parse(p.prof_d) : p.prof_d, z: typeof p.prof_z === "string" ? JSON.parse(p.prof_z) : p.prof_z }; });
  D.segBy = {}; D.path_seg.features.forEach((f) => (D.segBy[f.properties.kapt] ||= []).push({ c: f.geometry.coordinates, g: f.properties.grade_up }));
}
function hAt(lon, lat) {                                       // 분석 DEM에서 이중선형 보간(m)
  const m = D.tmeta, fx = Math.min(Math.max((lon - m.west) / (m.east - m.west) * m.nx - 0.5, 0), m.nx - 1.001), fy = Math.min(Math.max((m.north - lat) / (m.north - m.south) * m.ny - 0.5, 0), m.ny - 1.001);
  const x = Math.floor(fx), y = Math.floor(fy), tx = fx - x, ty = fy - y, g = D.tgrid, i = y * m.nx + x;
  return ((g[i] * (1 - tx) + g[i + 1] * tx) * (1 - ty) + (g[i + m.nx] * (1 - tx) + g[i + m.nx + 1] * tx) * ty) * m.scale;
}
function terrain() { return terrainFor(D.tmeta, hAt, 0.15); }
function terrainFor(m, hAt, pad) {
  const ts = new C.GeographicTilingScheme(), N = 33;
  return new C.CustomHeightmapTerrainProvider({ width: N, height: N, tilingScheme: ts, callback: (x, y, level) => {
    const r = ts.tileXYToRectangle(x, y, level), out = new Float32Array(N * N), w = C.Math.toDegrees(r.west), e = C.Math.toDegrees(r.east), s = C.Math.toDegrees(r.south), n = C.Math.toDegrees(r.north);
    if (e < m.west - pad || w > m.east + pad || n < m.south - pad || s > m.north + pad) return out;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) out[j * N + i] = hAt(w + (e - w) * i / (N - 1), n - (n - s) * j / (N - 1));
    return out;
  } });
}
const BASES = {
  sat: () => new C.UrlTemplateImageryProvider({ url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", maximumLevel: 18, credit: "Esri World Imagery" }),
  light: () => new C.UrlTemplateImageryProvider({ url: "https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png", maximumLevel: 18, credit: "© OpenStreetMap contributors © CARTO" }),
};
const L = {};                                                   // 레이어 이름 → {items:[entity|primitive], on}
function reg(name, item) { (L[name] ||= { items: [], on: true }).items.push(item); return item; }
function show(name, on) { if (!L[name]) return; L[name].on = on; L[name].items.forEach((it) => it.show = on); const t = document.querySelector(`.tg[data-l="${name}"]`); if (t) t.classList.toggle("on", on); viewer.scene.requestRender(); }
const ring = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);
function addPoly(name, gj, fill, line, lw = 2, dash = false) {
  gj.features.forEach((f) => ring(f.geometry).forEach((poly) => {
    const outer = poly[0].flat();
    if (fill) reg(name, viewer.entities.add({ polygon: { hierarchy: new C.PolygonHierarchy(C.Cartesian3.fromDegreesArray(outer), poly.slice(1).map((h) => new C.PolygonHierarchy(C.Cartesian3.fromDegreesArray(h.flat())))), material: fill, classificationType: C.ClassificationType.TERRAIN } }));
    if (line) poly.forEach((rg) => reg(name, viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(rg.flat()), width: lw, clampToGround: true, material: dash ? new C.PolylineDashMaterialProperty({ color: line, dashLength: 14 }) : line } })));
  }));
}
function buildings() { const BA = SCENE === 1 ? 0.97 : SCENE === 2 ? 0.5 : 0.3;
  (L.bld?.items || []).forEach((p) => viewer.scene.primitives.remove(p)); const on = L.bld ? L.bld.on : true; L.bld = { items: [], on };
  const inst = D.buildings.map((b) => new C.GeometryInstance({ geometry: new C.PolygonGeometry({ polygonHierarchy: new C.PolygonHierarchy(C.Cartesian3.fromDegreesArray(b.c.flat())), height: (b.z - 1) * EX, extrudedHeight: (b.z + b.h) * EX, vertexFormat: C.PerInstanceColorAppearance.VERTEX_FORMAT }),
    attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(col(b.a ? "#e4e9ef" : "#c3cad3", BA)) } }));
  const p = viewer.scene.primitives.add(new C.Primitive({ geometryInstances: inst, appearance: new C.PerInstanceColorAppearance({ translucent: BA < 0.95, closed: true }), asynchronous: true })); p.show = on; L.bld.items.push(p);
}
function columns() {                                           // 장면 3: 단가 기둥(높이 = 단가, 색 = A)
  (L.col?.items || []).forEach((e) => viewer.entities.remove(e)); const on = L.col ? L.col.on : false; L.col = { items: [], on };
  D.cx.filter((c) => c.ppm).forEach((c) => { const len = c.ppm * 0.42 * EX / 2, z = hAt(c.lon, c.lat) * EX;
    const e = viewer.entities.add({ position: C.Cartesian3.fromDegrees(c.lon, c.lat, z + len / 2), cylinder: { length: len, topRadius: 38, bottomRadius: 38, material: col(aColor(c.A), 0.93), outline: true, outlineColor: col("#343a40", 0.6) } }); e.kapt = c.kapt; e.show = on; L.col.items.push(e); });
}
function cxPoints() {
  D.cx.forEach((c) => { const e = reg("cx", viewer.entities.add({ position: C.Cartesian3.fromDegrees(c.lon, c.lat), point: { pixelSize: 10, color: col("#ced4da"), outlineColor: col("#212529"), outlineWidth: 1, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY } })); e.kapt = c.kapt; c.ent = e; });
}
function colorCx() {
  D.cx.forEach((c) => { let h, s = 9;
    if (SCENE === 1) { h = c.in350_station ? (c.iso5_up ? "#2f9e44" : "#e03131") : "#dee2e6"; s = c.in350_station ? 13 : 7; }
    else if (SCENE === 2) { const e = c.E_mid; h = e == null ? "#dee2e6" : e > 5 ? "#b2182b" : e > 1.5 ? "#f4a582" : e < -5 ? "#2166ac" : e < -1.5 ? "#92c5de" : "#f8f9fa"; s = 10; }
    else { h = aColor(c.A); s = 9; }
    c.ent.point.color = col(h); c.ent.point.pixelSize = c.kapt === SEL ? s + 7 : s; c.ent.point.outlineWidth = c.kapt === SEL ? 3 : 1; c.ent.point.outlineColor = col(c.kapt === SEL ? "#ffffff" : "#212529"); });
}
let routeEnts = [];
function drawRoute() {
  routeEnts.forEach((e) => viewer.entities.remove(e)); routeEnts = []; const c = D.cxBy[SEL], p = D.pathBy[SEL]; if (!c || !p) return;
  (D.segBy[SEL] || []).forEach((s) => routeEnts.push(viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(s.c.flat()), width: 7, clampToGround: true, material: col(gradeColor(s.g)) } })));
  const a = p.c[0], b = p.c[p.c.length - 1], n = 24, arc = [];
  for (let i = 0; i <= n; i++) { const t = i / n, lon = a[0] + (b[0] - a[0]) * t, lat = a[1] + (b[1] - a[1]) * t; arc.push(lon, lat, (Math.max(hAt(lon, lat), hAt(a[0], a[1]) * (1 - t) + hAt(b[0], b[1]) * t) + 14) * EX); }
  routeEnts.push(viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArrayHeights(arc), width: 3, material: new C.PolylineDashMaterialProperty({ color: col("#ffffff"), gapColor: col("#212529", 0.5), dashLength: 16 }) } }));
  const lab = (lon, lat, text, bg) => routeEnts.push(viewer.entities.add({ position: C.Cartesian3.fromDegrees(lon, lat), label: { text, font: "bold 14px sans-serif", fillColor: C.Color.WHITE, showBackground: true, backgroundColor: col(bg, 0.92), backgroundPadding: new C.Cartesian2(7, 5), pixelOffset: new C.Cartesian2(0, -26), heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY } }));
  const nlab = routeEnts.length; lab(b[0], b[1], `${p.station}역${p.exit_ref ? " " + p.exit_ref + "번 출구" : " 출입구"}`, "#1d4ed8"); lab(c.lon, c.lat, c.name, "#c92a2a");
  routeEnts.forEach((e, i) => { e.show = SCENE !== 3 && (SCENE === 2 || i < nlab); });
}
function flyRoute() {
  const p = D.pathBy[SEL]; if (!p) return; const pos = p.c.map((q) => C.Cartesian3.fromDegrees(q[0], q[1], hAt(q[0], q[1]) * EX)), bs = C.BoundingSphere.fromPoints(pos);
  const a = p.c[p.c.length - 1], b = p.c[0], brg = Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]);     // 역→집 방위
  viewer.camera.flyToBoundingSphere(bs, { offset: new C.HeadingPitchRange(brg - 0.75, C.Math.toRadians(-38), bs.radius * 3.0 + 300), duration: DUR });
}
function overview(pitch = -40, h = 6200, lat = 37.548, lon = 127.022) { viewer.camera.flyTo({ destination: C.Cartesian3.fromDegrees(lon, lat, h * (0.75 + EX / 8)), orientation: { heading: 0, pitch: C.Math.toRadians(pitch), roll: 0 }, duration: DUR }); }

/* ---------- 패널(SVG 차트) ---------- */
const svg = (w, h, inner, px) => `<svg viewBox="0 0 ${w} ${h}" width="100%" ${px ? `height="${px}"` : ""} preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
const tx = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.fs || 10}" fill="${o.c || "#334155"}" font-weight="${o.w || 400}" text-anchor="${o.a || "start"}">${s}</text>`;
function card() {
  const c = D.cxBy[SEL], p = D.pathBy[SEL], S = D.summary.access; if (!c) return;
  const claim = c.kapt_walk && c.kapt_walk !== "-" ? c.kapt_walk : "표기 없음", up = c.G_up / K, dn = c.G_dn / K;
  $("#card").innerHTML = `<h2>${c.name}</h2><div class="sm">${c.dong} · ${f0(c.hh)}세대 · ${(c.approved || "").slice(0, 4)}년 · ${c.exit_station}역 ${c.exit_ref ? c.exit_ref + "번 출구" : ""} 기준${c.nearest_is_lrt ? " (경전철)" : ""}</div>
  <div class="big"><div><b style="color:var(--grn)">${f1(dn)}분</b><span>출근 G↓ (집→역)</span></div><div><b style="color:var(--org)">${f1(up)}분</b><span>귀가 G↑ (역→집)</span></div><div><b style="color:var(--red)">${c.A >= 0 ? "+" : ""}${f1(c.A / K)}분</b><span>비대칭 A</span></div></div>
  <table><tr><td>D 직선 / N 보행망 (우회)</td><td>${f0(c.D_m)} / ${f0(c.N_m)} m (${(c.detour).toFixed(2)}배)</td></tr>
  <tr><td>누적 상승 · 최대 경사 · 급경사 구간</td><td>${f0(c.rise_up_m)} m · ${f0(c.max_grade * 100)}% · ${f0(c.steep_len_m)} m</td></tr>
  <tr><td>단지 표고 − 출입구 표고</td><td>${f0(c.z_home)} − ${f0(c.z_exit)} = ${f0(c.z_home - c.z_exit)} m</td></tr>
  <tr><td>K-apt 표기 도보시간${c.claim_stations ? " (" + c.claim_stations + "역)" : ""}</td><td>${claim}</td></tr>
  <tr><td>표기 오차 E (귀가 − 표기)</td><td style="color:${c.E_mid > 1.5 ? "var(--red)" : c.E_mid < -1.5 ? "var(--blue)" : "inherit"}">${c.E_mid == null ? "–" : (c.E_mid >= 0 ? "+" : "") + f1(c.E_mid) + "분"}</td></tr>
  <tr><td>평면 350 m 원 (역 중심 ${f0(c.D_station_m)} m)</td><td style="color:var(--pur)">${c.in350_station ? "안" : "밖"}</td></tr>
  <tr><td>귀가 5분권</td><td style="color:${c.iso5_up ? "var(--grn)" : "var(--red)"}">${up <= 5 && c.G_up_opt / K <= 5 ? "안" : "밖"}</td></tr>
  <tr><td>실거래 단가 (${c.n_tx ? f0(c.n_tx) + "건" : "거래 없음"})</td><td>${c.ppm ? f0(c.ppm) + " 만원/㎡" : "–"}</td></tr></table>`;
  // 시간 막대
  const mx = Math.max(16, up * 1.25, (c.walk_hi < 900 ? c.walk_hi : c.walk_lo + 5) * 1.1), W = 290, x0 = 78, sc = (W - x0 - 34) / mx; let s = "";
  const bars = [["평지 환산 N", c.N_m / FLAT / K, "#64748b"], ["출근 G↓", dn, "#2b8a3e"], ["귀가 G↑", up, "#e8590c"]];
  if (c.walk_lo != null) { const lo = c.walk_lo, hi = c.walk_hi < 900 ? c.walk_hi : mx; s += tx(x0 - 6, 14, "K-apt 표기", { a: "end", fs: 10.5 }) + `<rect x="${x0 + lo * sc}" y="4" width="${(hi - lo) * sc}" height="13" rx="2" fill="#dbe4ee" stroke="#94a3b8" stroke-dasharray="3 2"/>` + tx(Math.min(x0 + hi * sc + 4, W - 4), 14, claim.replace("이내", ""), { fs: 9.5, a: x0 + hi * sc + 44 > W ? "end" : "start", w: 700 }); }
  bars.forEach(([n, v, c2], i) => { const y = 24 + i * 20; s += tx(x0 - 6, y + 10, n, { a: "end", fs: 10.5 }) + `<rect x="${x0}" y="${y}" width="${v * sc}" height="13" rx="2" fill="${c2}"/>` + tx(x0 + v * sc + 4, y + 10, f1(v), { fs: 10.5, c: c2, w: 700 }); });
  s += `<line x1="${x0 + 5 * sc}" y1="0" x2="${x0 + 5 * sc}" y2="86" stroke="#7048e8" stroke-dasharray="3 3"/>` + tx(x0 + 5 * sc, 97, "5분", { a: "middle", fs: 9.5, c: "#7048e8" });
  $("#chart1").innerHTML = `<div class="ct">역까지 걸리는 시간 (분)${K < 1 ? " · 고령자 속도" : ""}</div>` + svg(W, 100, s);
}
function chart2() {
  const S = D.summary.access, W = 290; let h = "";
  if (SCENE === 1) { const I = S.illusion, rows = [["역 중심 250 m", I.in250_station], ["역 중심 350 m", I.in350_station], ["출입구 350 m", I.in350_exit]]; let s = "";
    rows.forEach(([n, v], i) => { const y = 6 + i * 34, sc = 3.6; s += tx(0, y + 11, n, { fs: 10.5, w: 700 }) + `<rect x="92" y="${y}" width="${v.n_in * sc}" height="11" fill="#ced4da"/>` + tx(96 + v.n_in * sc, y + 10, `원 안 ${v.n_in}개`, { fs: 9.5 })
      + `<rect x="92" y="${y + 13}" width="${v.out_of_up5 * sc}" height="11" fill="#e03131"/>` + tx(96 + v.out_of_up5 * sc, y + 23, `귀가 5분권 밖 ${v.out_of_up5}개 (${Math.round(v.out_of_up5 / v.n_in * 100)}%)`, { fs: 9.5, c: "#c92a2a", w: 700 }); });
    h = `<div class="ct">역세권 착시</div><div class="cs">평면 반경 안이지만 귀가 5분권 밖인 단지</div>` + svg(W, 108, s) + `<div class="note">귀가 5분권 면적 ${D.summary.area_km2.iso_up5} km² = 평지 보행망 5분권의 ${Math.round(D.summary.area_km2.up5_over_n5 * 100)}%. 350 m 원 면적 중 귀가 5분권에 드는 부분은 ${Math.round(D.summary.area_km2.buf350_in_up5_share * 100)}%.</div>`;
  } else if (SCENE === 2) { const n = D.cx.length, keys = ["rank_D", "rank_N", "rank_Gup"], X = [40, 150, 260], Y = (r) => 8 + (r - 1) / (n - 1) * 120; let s = "";
    D.cx.forEach((c) => { s += `<polyline points="${keys.map((k, i) => X[i] + "," + Y(c[k])).join(" ")}" fill="none" stroke="#dee2e6" stroke-width=".6"/>`; });
    const c = D.cxBy[SEL]; if (c) { s += `<polyline points="${keys.map((k, i) => X[i] + "," + Y(c[k])).join(" ")}" fill="none" stroke="#e03131" stroke-width="2.4"/>` + keys.map((k, i) => `<circle cx="${X[i]}" cy="${Y(c[k])}" r="3.5" fill="#e03131"/>` + tx(X[i] + (i === 2 ? -8 : 8), Y(c[k]) - 6, Math.round(c[k]) + "위", { fs: 10, c: "#c92a2a", w: 700, a: i === 2 ? "end" : "start" })).join(""); }
    s += ["D 직선", "N 보행망", "G↑ 귀가"].map((t, i) => tx(X[i], 144, t, { a: "middle", fs: 10.5, w: 700 })).join("");
    h = `<div class="ct">접근성 순위 이동 (${n}개 단지)</div><div class="cs">순위상관 D–N ${S.rank_corr.D_vs_N[0]} · N–G↑ ${S.rank_corr.N_vs_Gup[0]} · D–G↑ ${S.rank_corr.D_vs_Gup[0]} · 10계단 이상 이동 ${Math.round(S.rank_shift.share_shift_ge10 * 100)}%</div>` + svg(W, 150, s);
  } else { const d = D.model.decomp.find((r) => r.spec === "REF" && r.model === "D+DT+TX+A"), nz = D.model.speccurve.find((r) => r.spec === "REF" && r.fe === "dong" && r.elev === "noz" && r.path === "same");
    const it = [["D 직선 시간", d.b_D, d.lo_D, d.hi_D, d.p_D, "#1c7ed6"], ["우회로 더해진 시간", d.b_DT, d.lo_DT, d.hi_DT, d.p_DT, "#1c7ed6"], ["지형으로 더해진 시간", d.b_TX, d.lo_TX, d.hi_TX, d.p_TX, "#c92a2a"], ["A (고도 통제)", d.b_A, d.lo_A, d.hi_A, d.p_A, "#e8590c"], ["A (고도 통제 제외)", nz.b_A, nz.lo_A, nz.hi_A, nz.p_A, "#e8590c"]];
    const X = (v) => 190 + v * 100 * 7.5; let s = `<line x1="${X(0)}" y1="0" x2="${X(0)}" y2="118" stroke="#212529"/>`;
    it.forEach(([n, b, lo, hi, p, c], i) => { const y = 12 + i * 23; s += tx(0, y + 4, n, { fs: 10.5 }) + `<line x1="${X(lo)}" y1="${y}" x2="${X(hi)}" y2="${y}" stroke="${c}" stroke-width="2"/><circle cx="${X(b)}" cy="${y}" r="4" fill="${c}"/>` + tx(Math.max(X(hi), X(0)) + 5, y + 4, `${(b * 100).toFixed(1)}%${p < 0.01 ? "***" : p < 0.05 ? "**" : p < 0.1 ? "*" : ""}`, { fs: 10, c, w: 700 }); });
    h = `<div class="ct">1분 늘 때 단가 변화율 (95% 신뢰구간)</div><div class="cs">거래 ${f0(d.n)}건 · 단지 ${d.clusters}개 군집 · 중전철 기준 · *** p&lt;0.01, ** p&lt;0.05</div>` + svg(W, 122, s)
      + `<div class="note">A는 단지–역 표고차와 상관 ${D.model.extra.REF.collinearity.corr_A_dz.toFixed(2)}라 고도와 분리해 식별되지 않는다. 고도 통제를 빼면 귀가가 1분 더 걸릴 때 단가 ${(nz.b_A * 100).toFixed(1)}%.</div>`; }
  $("#chart2").innerHTML = h;
}
function profile() {
  const c = D.cxBy[SEL], p = D.pathBy[SEL]; if (!p) { $("#profile").innerHTML = ""; return; }
  const n = p.d.length, Ltot = p.d[n - 1], d = p.d.map((v) => Ltot - v).reverse(), z = p.z.slice().reverse();          // 역 → 집 방향
  const W = 1100, H = 190, x0 = 70, x1 = W - 80, y0 = H - 36, y1 = 58, zmin = Math.min(...z), zmax = Math.max(...z), X = (v) => x0 + v / Ltot * (x1 - x0), Y = (v) => y0 - (v - zmin + 2) / (zmax - zmin + 8) * (y0 - y1);
  let s = `<defs><linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9dcc3"/><stop offset="1" stop-color="#f4f6ee"/></linearGradient></defs>`;
  s += `<polygon points="${X(0)},${y0 + 10} ${d.map((v, i) => X(v) + "," + Y(z[i])).join(" ")} ${X(Ltot)},${y0 + 10}" fill="url(#gr)"/>`;
  let t = 0, nxt = 1, ticks = "";
  for (let i = 0; i < n - 1; i++) { const dd = d[i + 1] - d[i]; if (dd <= 0) continue; const g = (z[i + 1] - z[i]) / dd; s += `<line x1="${X(d[i])}" y1="${Y(z[i])}" x2="${X(d[i + 1])}" y2="${Y(z[i + 1])}" stroke="${gradeColor(g)}" stroke-width="${Math.abs(g) > 0.08 ? 4 : 3}" stroke-linecap="round"/>`;
    t += tobler(dd, z[i + 1] - z[i]) / K; while (t >= nxt) { ticks += `<line x1="${X(d[i + 1])}" y1="${y0 + 4}" x2="${X(d[i + 1])}" y2="${y0 + 11}" stroke="#e8590c" stroke-width="1.4"/>` + (nxt % 2 === 0 ? tx(X(d[i + 1]), y0 + 22, nxt + "분", { a: "middle", fs: 10, c: "#e8590c" }) : ""); nxt++; } }
  s += ticks + `<line x1="${X(0)}" y1="${Y(z[0]) - 3}" x2="${X(Ltot)}" y2="${Y(z[n - 1]) - 3}" stroke="#94a3b8" stroke-dasharray="6 4" stroke-width="1.4"/>`;
  s += `<rect x="${X(0) - 22}" y="${Y(z[0]) - 12}" width="24" height="12" fill="#1d4ed8"/>` + tx(X(0) - 10, Y(z[0]) - 18, `역 출입구 ${f0(z[0])} m`, { a: "middle", fs: 10.5, c: "#1d4ed8", w: 700 });
  s += `<rect x="${X(Ltot) + 4}" y="${Y(z[n - 1]) - 34}" width="16" height="34" fill="#6b7280"/><rect x="${X(Ltot) + 22}" y="${Y(z[n - 1]) - 44}" width="14" height="44" fill="#4b5563"/>` + tx(X(Ltot) + 20, Y(z[n - 1]) + 14, "단지 " + f0(z[n - 1]) + " m", { a: "middle", fs: 10.5, w: 700 });
  s += `<path d="M${x0},16 l110,0 l0,-6 l13,10 l-13,10 l0,-6 l-110,0 z" fill="#e8590c"/>` + tx(x0 + 132, 25, `귀가 G↑ 역→집 ${f1(c.G_up / K)}분`, { fs: 12.5, c: "#c2410c", w: 700 });
  s += `<path d="M${x0 + 520},16 l-110,0 l0,-6 l-13,10 l13,10 l0,-6 l110,0 z" fill="#2b8a3e"/>` + tx(x0 + 388, 25, `출근 G↓ 집→역 ${f1(c.G_dn / K)}분`, { fs: 12.5, c: "#2b8a3e", w: 700, a: "end" });
  [["#adb5bd", "평탄 ±3%"], ["#ff922b", "오르막 3–8%"], ["#e03131", "급오르막 8% 초과"], ["#74c0fc", "내리막"]].forEach(([c2, n2], i) => { s += `<line x1="${x0 + 560 + i * 104}" y1="20" x2="${x0 + 576 + i * 104}" y2="20" stroke="${c2}" stroke-width="4" stroke-linecap="round"/>` + tx(x0 + 581 + i * 104, 24, n2, { fs: 10.5 }); });
  for (let i = 0; i <= 5; i++) s += tx(X(Ltot * i / 5), H - 2, f0(Ltot * i / 5) + " m", { a: "middle", fs: 9.5, c: "#64748b" });
  s += tx(x0 - 30, y0 + 12, "귀가 누적", { a: "end", fs: 9.5, c: "#e8590c", w: 700 });
  $("#profile").innerHTML = `<div class="ct" style="margin:0">고도 단면 — ${p.station}역 출입구 → ${c.name} (보행망 ${f0(Ltot)} m · 누적 상승 ${f0(c.rise_up_m)} m)</div>` + svg(W, H, s, 186);
}
function stats() {
  const pts = D.cx.filter((c) => c.res0_pct != null && c.A != null), W = 450, H = 190, x0 = 40, y0 = H - 28, w = 190, h = 140, X = (v) => x0 + (v + 1) / 5.7 * w, Y = (v) => y0 - (v + 30) / 60 * h;
  const mx = pts.reduce((a, c) => a + c.A, 0) / pts.length, my = pts.reduce((a, c) => a + c.res0_pct, 0) / pts.length, b = pts.reduce((a, c) => a + (c.A - mx) * (c.res0_pct - my), 0) / pts.reduce((a, c) => a + (c.A - mx) ** 2, 0), a0 = my - b * mx;
  let s = `<rect x="${x0}" y="${y0 - h}" width="${w}" height="${h}" fill="#fbfcfe" stroke="#e2e8f0"/><line x1="${x0}" y1="${Y(0)}" x2="${x0 + w}" y2="${Y(0)}" stroke="#cbd5e1"/><line x1="${X(0)}" y1="${y0 - h}" x2="${X(0)}" y2="${y0}" stroke="#cbd5e1"/>`;
  pts.forEach((c) => { s += `<circle cx="${X(c.A)}" cy="${Y(Math.max(-30, Math.min(30, c.res0_pct)))}" r="${c.kapt === SEL ? 5.5 : 2.6}" fill="${c.kapt === SEL ? "#e03131" : "#64748b"}" opacity="${c.kapt === SEL ? 1 : .6}" ${c.kapt === SEL ? 'stroke="#fff" stroke-width="1.5"' : ""}/>`; });
  s += `<line x1="${X(-0.8)}" y1="${Y(a0 + b * -0.8)}" x2="${X(4.5)}" y2="${Y(a0 + b * 4.5)}" stroke="#17324d" stroke-width="1.8"/>` + tx(x0 + w - 4, y0 - h + 13, `기울기 ${b.toFixed(1)}%/분`, { a: "end", fs: 10, w: 700, c: "#17324d" });
  s += tx(x0 + w / 2, H - 4, "A = 귀가 − 출근 (분)", { a: "middle", fs: 9.5 }) + `<text transform="translate(10,${y0 - h / 2}) rotate(-90)" font-size="9.5" text-anchor="middle" fill="#334155">통제 후 단가 잔차 (%)</text>` + [-20, 0, 20].map((v) => tx(x0 - 4, Y(v) + 3, v, { a: "end", fs: 9, c: "#94a3b8" })).join("") + [0, 2, 4].map((v) => tx(X(v), y0 + 11, v, { a: "middle", fs: 9, c: "#94a3b8" })).join("");
  const cv = D.model.cv.filter((r) => r.spec === "REF" && r.learner === "ols"), bx = 262, ms = ["M0", "M1", "M2", "M3", "M4"], labs = ["통제", "+D", "+N", "+Gmean", "+A"];
  s += tx(bx, 12, "검증 RMSE (ln 단가)", { fs: 10.5, w: 700 });
  ms.forEach((m, i) => { const y = 22 + i * 27, rb = cv.find((r) => r.scheme === "block1500m" && r.model === m), rr = cv.find((r) => r.scheme === "random10" && r.model === m);
    s += tx(bx + 44, y + 15, `${m} ${labs[i]}`, { a: "end", fs: 9.5 }) + `<rect x="${bx + 48}" y="${y}" width="${rr.rmse * 560}" height="9" fill="#ced4da"/><rect x="${bx + 48}" y="${y + 10}" width="${rb.rmse * 560}" height="9" fill="${i >= 3 ? "#e8590c" : "#1c7ed6"}"/>` + tx(bx + 52 + rr.rmse * 560, y + 8, rr.rmse.toFixed(3), { fs: 8.5, c: "#64748b" }) + tx(bx + 52 + rb.rmse * 560, y + 18, rb.rmse.toFixed(3), { fs: 8.5, w: 700 }); });
  s += `<rect x="${bx}" y="${H - 22}" width="9" height="8" fill="#ced4da"/>` + tx(bx + 13, H - 15, "무작위 10겹", { fs: 9.5 }) + `<rect x="${bx + 78}" y="${H - 22}" width="9" height="8" fill="#1c7ed6"/>` + tx(bx + 91, H - 15, "공간 블록 1.5 km", { fs: 9.5 });
  $("#stats").innerHTML = `<div class="ct" style="margin:0">귀가 오르막과 단가 (단지 ${pts.length}개) · 단계별 검증</div>` + svg(W, H, s, 186);
}
function legend() {
  const k = (c, t, dash) => `<span class="k" style="border-color:${c};${dash ? "border-top-style:dashed" : ""}"></span>${t}<br>`, d = (c, t) => `<span class="d" style="background:${c}"></span>${t}<br>`;
  $("#legend").innerHTML = SCENE === 1 ? `<b>① 평면 350 m 원 대 귀가 5분권</b>${k("#7048e8", "역 중심 평면 350 m (제도 기준)", 1)}${k("#ff922b", "귀가 5분권 (역→집, 지형 반영)")}${d("#e03131", "350 m 안이지만 귀가 5분권 밖")}${d("#2f9e44", "350 m 안이고 귀가 5분권 안")}`
    : SCENE === 2 ? `<b>② 같은 길, 다른 시간</b>${k("#ffffff", "D 직선", 1)}${k("#adb5bd", "평탄")}${k("#ff922b", "오르막 3–8% (귀가 방향)")}${k("#e03131", "급오르막 8% 초과")}${k("#74c0fc", "내리막")}단지 점: 표기 오차 E (빨강 = 귀가가 표기보다 김)`
      : `<b>③ 오르막 부담과 실거래 단가</b>기둥 높이 = 실거래 단가(만원/㎡) · 색 = 귀가−출근 A<br>${d("#c92a2a", "A 2분 이상")}${d("#f76707", "A 1–2분")}${d("#ffa94d", "A 0.5–1분")}${d("#ffe8cc", "A 0–0.5분")}${d("#74c0fc", "A 0 미만 (귀가가 더 빠름)")}`;
}
function refresh() { colorCx(); card(); chart2(); profile(); stats(); legend(); viewer.scene.requestRender(); }
function select(k, fly) { if (MODE !== "sb" || !D.cxBy[k]) return; SEL = k; drawRoute(); refresh(); if (fly) flyRoute(); }
function scene(n) {
  if (n >= 4) return sceneS2(n);
  if (MODE !== "sb") { setMode("sb"); columns(); }
  SCENE = n; document.querySelectorAll("#scenes button").forEach((b) => b.classList.toggle("on", +b.dataset.s === n));
  const vis = { 1: { iso_up5: 1, buf350: 1, buf250: 0, iso_n5: 0, iso_dn5: 0, routes: 0, col: 0, cx: 1, exits: 1 }, 2: { iso_up5: 0, buf350: 1, buf250: 0, iso_n5: 0, iso_dn5: 0, routes: 0, col: 0, cx: 1, exits: 1 }, 3: { iso_up5: 0, buf350: 0, buf250: 0, iso_n5: 0, iso_dn5: 0, routes: 0, col: 1, cx: 0, exits: 0 } }[n];
  Object.entries(vis).forEach(([k, v]) => show(k, !!v)); buildings(); drawRoute(); refresh();
  if (n === 1) overview(-40, 6200, 37.548); else if (n === 2) flyRoute(); else overview(-30, 2300, 37.565);
}
function ui() {
  leftPanel();
  document.querySelectorAll("#scenes button").forEach((b) => b.onclick = () => scene(+b.dataset.s));
  $("#exag").oninput = (e) => { EX = +e.target.value; $("#exv").textContent = "×" + EX.toFixed(1); viewer.scene.verticalExaggeration = EX; if (MODE === "seoul") s2redraw(); else { buildings(); columns(); drawRoute(); } if (CONTOUR) setMaterial(true); viewer.scene.requestRender(); };
  document.querySelectorAll("#base button").forEach((b) => b.onclick = () => { document.querySelectorAll("#base button").forEach((x) => x.classList.toggle("on", x === b)); setBase(b.dataset.b); });
  document.querySelectorAll("#scen button").forEach((b) => b.onclick = () => { document.querySelectorAll("#scen button").forEach((x) => x.classList.toggle("on", x === b)); K = +b.dataset.k; refresh(); });
}
let CONTOUR = false, BASE = "sat";
function setMaterial(contour) { CONTOUR = contour; const g = viewer.scene.globe;
  if (contour) { g.material = C.Material.fromType("ElevationContour", { spacing: 20 * EX, width: 1.4, color: col(BASE === "none" ? "#7a6a4f" : "#fff3bf", 0.85) }); }
  else if (BASE === "none") { g.material = C.Material.fromType("ElevationRamp", { minimumHeight: 10 * EX, maximumHeight: 330 * EX }); }
  else g.material = undefined; viewer.scene.requestRender(); }
function setBase(b) { BASE = b; const il = viewer.imageryLayers; il.removeAll(); if (BASES[b]) il.addImageryProvider(BASES[b]()); setMaterial(CONTOUR); }

async function main() {
  await load();
  C.Ion.defaultAccessToken = undefined;
  viewer = new C.Viewer("map", { terrainProvider: terrain(), baseLayer: new C.ImageryLayer(BASES.sat()), baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false, navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false, infoBox: false, selectionIndicator: false, requestRenderMode: false });
  window.viewer = viewer; const sc = viewer.scene; sc.verticalExaggeration = EX; sc.globe.depthTestAgainstTerrain = true; sc.globe.enableLighting = true; sc.globe.baseColor = col("#e9ecef"); sc.skyAtmosphere.show = false; sc.fog.enabled = false; sc.skyBox.show = false; sc.sun.show = false; sc.moon.show = false; sc.backgroundColor = col("#dfe7ef");
  sc.globe.cartographicLimitRectangle = C.Rectangle.fromDegrees(D.tmeta.west + 0.002, D.tmeta.south + 0.002, D.tmeta.east - 0.002, D.tmeta.north - 0.002); sc.globe.showGroundAtmosphere = false;
  viewer.clock.currentTime = C.JulianDate.fromIso8601("2026-06-15T06:30:00Z"); sc.light = new C.DirectionalLight({ direction: new C.Cartesian3(0.35, -0.55, -0.75) });
  addPoly("iso_up5", D.iso_up5, col("#ff922b", 0.42), col("#e8590c"), 2); addPoly("iso_dn5", D.iso_dn5, col("#51cf66", 0.3), col("#2b8a3e"), 1.5); addPoly("iso_n5", D.iso_n5, col("#74c0fc", 0.28), col("#1c7ed6"), 1.5);
  addPoly("buf350", D.buf350, null, col("#7048e8"), 3, true); addPoly("buf250", D.buf250, null, col("#b197fc"), 2); addPoly("sb", D.seongbuk, null, col("#ffffff", 0.9), 2.5);
  D.paths.features.forEach((f) => reg("routes", viewer.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(f.geometry.coordinates.flat()), width: 1.6, clampToGround: true, material: col("#f8f9fa", 0.75) } })));
  D.exits.features.forEach((f) => reg("exits", viewer.entities.add({ position: C.Cartesian3.fromDegrees(...f.geometry.coordinates), point: { pixelSize: 6, color: col(f.properties.heavy ? "#1d4ed8" : "#7048e8"), outlineColor: C.Color.WHITE, outlineWidth: 1, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY } })));
  D.stations.features.forEach((f) => reg("exits", viewer.entities.add({ position: C.Cartesian3.fromDegrees(...f.geometry.coordinates), label: { text: f.properties.sname, font: "bold 13px sans-serif", fillColor: col("#ffffff"), outlineColor: col("#17324d"), outlineWidth: 4, style: C.LabelStyle.FILL_AND_OUTLINE, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY, pixelOffset: new C.Cartesian2(0, -12), distanceDisplayCondition: new C.DistanceDisplayCondition(0, 14000) } })));
  cxPoints(); buildings(); columns(); ui();
  const h = new C.ScreenSpaceEventHandler(sc.canvas), tip = $("#tip");
  h.setInputAction((m) => { const p = sc.pick(m.position); if (p && p.id && p.id.kapt) select(p.id.kapt, SCENE === 2); }, C.ScreenSpaceEventType.LEFT_CLICK);
  h.setInputAction((m) => { const p = sc.pick(m.endPosition), c2 = MODE === "seoul" && p && p.id && p.id.cx2, c = MODE === "sb" && p && p.id && p.id.kapt ? D.cxBy[p.id.kapt] : null;
    if (c2) { const r = sc.canvas.getBoundingClientRect(); tip.style.display = "block"; tip.style.left = r.left + m.endPosition.x + 12 + "px"; tip.style.top = r.top + m.endPosition.y + 8 + "px"; tip.innerHTML = `<b>${c2.name}</b> (${c2.gu})<br>${f0(c2.ppm)} 만원/㎡ · 단지 고도 ${f0(c2.z)} m<br>귀가 ${f1(c2.up)}분 · 출근 ${f1(c2.dn)}분`; return; }
    if (c) { const r = sc.canvas.getBoundingClientRect(); tip.style.display = "block"; tip.style.left = r.left + m.endPosition.x + 12 + "px"; tip.style.top = r.top + m.endPosition.y + 8 + "px"; tip.innerHTML = `<b>${c.name}</b><br>귀가 ${f1(c.G_up)}분 · 출근 ${f1(c.G_dn)}분 · A ${c.A >= 0 ? "+" : ""}${f1(c.A)}분${c.ppm ? "<br>" + f0(c.ppm) + " 만원/㎡" : ""}`; } else tip.style.display = "none"; }, C.ScreenSpaceEventType.MOUSE_MOVE);
  SEL = D.cx.slice().sort((a, b) => b.A - a.A)[0].kapt; drawRoute();
  const q = new URLSearchParams(location.search); if (q.get("k") && D.cxBy[q.get("k")]) { SEL = q.get("k"); drawRoute(); }
  DUR = 0; scene(+(q.get("s") || 1)); DUR = q.get("shot") ? 0 : 1.6; $("#loading").style.display = "none";
  window.__ready = false; let n = 0; sc.postRender.addEventListener(() => { if (++n > 30 && sc.globe.tilesLoaded) window.__ready = true; });
  if (q.get("debug")) { const errs = []; viewer.terrainProvider.errorEvent.addEventListener((e) => errs.push(String(e.message || e))); sc.renderError.addEventListener((s_, e) => errs.push("render " + e));
    setInterval(() => { const g = sc.globe, cam = viewer.camera.positionCartographic; document.body.dataset.dbg = JSON.stringify({ loaded: g.tilesLoaded, toRender: g._surface._tilesToRender.length, queue: g._surface._tileLoadQueueHigh.length + g._surface._tileLoadQueueMedium.length + g._surface._tileLoadQueueLow.length, camH: Math.round(cam.height), camLat: C.Math.toDegrees(cam.latitude).toFixed(3), layers: viewer.imageryLayers.length, errs, h: hAt(127.02, 37.6) }); }, 400); }
}
main().catch((e) => { $("#loading").textContent = "오류: " + e.message; console.error(e); });

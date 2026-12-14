const fs = require('fs');
const [dir, outDir] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(dir + '/data.json', 'utf8'));
const recs = JSON.parse(fs.readFileSync(dir + '/records.json', 'utf8'));
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const clubs = [], clubIdx = {};
const cid = c => { const k = norm(c); if (!(k in clubIdx)) { clubIdx[k] = clubs.length; clubs.push(c); } return clubIdx[k]; };
// swimmers: merge abbreviated given names
const sw = []; const byKey = {};
function sid(name, yob, g, club) {
  const [sur, giv = ''] = name.split(',').map(s => s.trim());
  const k = norm(sur) + '|' + yob + '|' + g + '|' + norm(club);
  byKey[k] = byKey[k] || [];
  const G = norm(giv).replace(/\./g, '');
  for (const s of byKey[k]) {
    const S = norm(s.giv).replace(/\./g, '');
    if (S === G || (G.length <= 2 && S.startsWith(G[0])) || (S.length <= 2 && G.startsWith(S[0]))) {
      if (G.length > S.length) { s.giv = giv; s.name = sur + ', ' + giv; }
      return s.id;
    }
  }
  const s = { id: sw.length, name, sur, giv, yob, g, club: cid(club) }; sw.push(s); byKey[k].push(s); return s.id;
}
// relay names may mention full names: use to expand abbreviations later
const evs = [], evIdx = {};
const eid = e => { const k = [e.gender, e.dist, e.stroke].join('|'); if (!(k in evIdx)) { evIdx[k] = evs.length; evs.push([e.gender, e.dist, e.stroke]); } return evIdx[k]; };
const meetIdx = Object.fromEntries(d.meets.map((m, i) => [m.id, i]));
const R = d.results.map(r => [meetIdx[r.meet], eid(r.ev), r.cat, r.place, sid(r.name, r.yob, r.ev.gender, r.club), r.sec ?? null, r.pts ?? null, r.status || '']);
// expand names using relay swimmer full names
for (const rl of d.relays) for (const s of rl.swimmers) {
  const [sur, giv = ''] = s.name.split(',').map(x => x.trim());
  const k = norm(sur) + '|' + s.yob + '|' + rl.ev.gender + '|' + norm(rl.club);
  for (const x of byKey[k] || []) if (norm(x.giv).replace(/\./g, '')[0] === norm(giv)[0] && giv.length > x.giv.length) { x.giv = giv; x.name = sur + ', ' + giv; }
}
const REL = d.relays.map(r => [meetIdx[r.meet], eid(r.ev), r.cat, r.place, cid(r.club), r.sec ?? null, r.pts ?? null, r.status || '', r.time || '', r.swimmers.map(s => s.name + ' (' + s.split + ')').join('; ')]);
// AQUA base times (25m) from IJA
const base = {};
for (const r of d.results) if (r.league === 'ija' && r.pts > 50 && r.sec) {
  const k = eid(r.ev); (base[k] = base[k] || []).push(r.sec * Math.cbrt(r.pts / 1000));
}
const B = {}; for (const k in base) { const a = base[k].sort((x, y) => x - y); B[k] = +a[a.length >> 1].toFixed(2); }
// tiempos base oficiales World Aquatics (si extra.js los ha descargado) sustituyen a los deducidos
const opt = f => { try { return JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8')); } catch { return null; } };
const AQ = opt('aqua.json'); let BSRC = 'deducidos de los resultados';
if (AQ) { evs.forEach((e, i) => { const v = AQ.base[e.join('|')]; if (v) B[i] = v; }); BSRC = AQ.fuente; }
// récords de España máster 25 m (RFEN)
const MR = opt('mrec.json');
const MREC = MR ? { upd: MR.actualizado, src: MR.fuente, r: MR.recs.map(r => [r.g, r.age, r.ev, r.sec, r.holder]) } : null;
// travesías: clasificación estimada de liga AA (mejores N travesías) y resultados de cada nadador
const AAJ = opt('aa.json'); let AA = null;
if (AAJ) {
  const races = AAJ.races.map(r => ({ id: r.id, n: r.nombre, d: r.fecha, l: r.lugar, km: r.distancia, b: !!r.bonus, web: r.web, total: r.rows.length }));
  const P = {};
  AAJ.races.forEach((r, ri) => r.rows.forEach(x => {
    if (!x.club) return;
    const k = norm(x.n) + '|' + norm(x.club);
    const p = P[k] = P[k] || { n: x.n, club: x.club, g: x.g, cat: x.cat, res: [] };
    if (x.cat) { p.cat = x.cat; p.g = x.g; }
    p.res.push([ri, x.t, x.pos, x.pc, x.rc, x.lp ?? null, x.pts ?? 0]);
  }));
  // misma persona con uno o dos apellidos ("Padilla, Rafael" / "Padilla Muelas, Rafael"): mismo club y nombre
  const L = Object.values(P), split = n => { const [s, g = ''] = norm(n).split(','); return [s.trim(), g.trim()]; };
  for (const a of L) for (const b of L) {
    if (a === b || a.dead || b.dead || norm(a.club) !== norm(b.club)) continue;
    const [sa, ga] = split(a.n), [sb, gb] = split(b.n);
    if (ga && ga === gb && sa.length < sb.length && (sb + ' ').startsWith(sa + ' ')) { b.res.push(...a.res); if (!b.cat) { b.cat = a.cat; b.g = a.g; } a.dead = true; }
  }
  const people = L.filter(p => !p.dead).map(p => { const s = p.res.map(r => r[6]).sort((a, b) => b - a); return { ...p, tot: s.slice(0, AAJ.cuentan).reduce((a, b) => a + b, 0) }; });
  AA = { cuentan: AAJ.cuentan, circuito: AAJ.circuito, races, people: people.map(p => [p.n, p.club, p.g, p.cat, p.tot, p.res]) };
}
// master placement table
const pt = {}; for (const r of d.results) if (r.league === 'master' && r.place) { pt[r.place] = pt[r.place] || {}; pt[r.place][r.pts] = (pt[r.place][r.pts] || 0) + 1; }
const PT = Object.keys(pt).sort((a, b) => a - b).map(p => +Object.entries(pt[p]).sort((a, b) => b[1] - a[1])[0][0]);
const rpt = {}; for (const r of d.relays) if (r.place) rpt[r.place] = r.pts;
const REC = recs.filter(r => r.ok && r.pool === 25).map(r => [r.gender, r.age, r.event, r.time, r.holder || '', ((r.club || '') + (r.date ? ' · ' + r.date : '')).trim()]);
// mejores marcas máster 25/26 (piscina 25 m) de los nadadores de esta temporada, para estimar pruebas no nadadas
const PV = opt('prev2526/data.json'); const PREV = {};
if (PV) {
  const idx = {}; sw.forEach((s, i) => { idx[norm(s.name) + '|' + s.yob] = i; });
  for (const r of PV.results) {
    if (!r.sec || r.ev.relay || r.status) continue;
    const i = idx[norm(r.name) + '|' + r.yob]; if (i == null || sw[i].g !== r.ev.gender) continue;
    const k = r.ev.dist + '|' + r.ev.stroke, p = PREV[i] = PREV[i] || {};
    if (!p[k] || r.sec < p[k]) p[k] = r.sec;
  }
}
const out = { meets: d.meets, clubs, PREV, ev: evs, sw: sw.map(s => [s.name, s.yob, s.g, s.club]), R, REL, B, BSRC, PT, RPT: rpt, REC, MREC, AA,
  AQB: AQ ? AQ.base : null, PLAN: JSON.parse(fs.readFileSync(require('path').join(__dirname, 'plan-config.json'), 'utf8')) };
fs.writeFileSync(outDir + '/data.json', JSON.stringify(out));
console.log('swimmers', sw.length, 'SJ', sw.filter(s => /SAN JAVIER/.test(norm(clubs[s.club]))).length, 'events', evs.length, 'bytes', JSON.stringify(out).length);
console.log('PT', PT.join(','), 'RPT', JSON.stringify(rpt));
console.log('B', evs.map((e, i) => e.join(' ') + '=' + B[i]).join(' | '));
console.log('clubs', clubs.join(' | '));

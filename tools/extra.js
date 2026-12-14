// Fuentes extra para la página: tabla AQUA oficial (World Aquatics), récords de España máster 25 m (RFEN)
// y travesías de aguas abiertas (lineadesalida.net). Uso: node extra.js <carpeta de trabajo>
// Escribe aqua.json, mrec.json y aa.json en la carpeta. Nunca guarda DNI ni otros datos personales de las travesías.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const W = process.argv[2];
const H = { headers: { 'user-agent': 'Mozilla/5.0' } };
const get = async u => { const r = await fetch(u, H); if (!r.ok) throw new Error(u + ' ' + r.status); return r; };
const pdfText = async (url, name, mode = '-raw') => {
  const f = path.join(W, name);
  fs.writeFileSync(f, Buffer.from(await (await get(url)).arrayBuffer()));
  return execFileSync('pdftotext', [mode, '-enc', 'UTF-8', f, '-'], { encoding: 'utf8' }).replace(/\r/g, '').replace(/\f/g, '\n'); // Windows: CRLF; \f: salto de página
};
const STROKE = { Freestyle: 'Libre', Backstroke: 'Espalda', Breaststroke: 'Braza', Butterfly: 'Mariposa', Medley: 'Estilos', Libres: 'Libre', Braza: 'Braza', Espalda: 'Espalda', Mariposa: 'Mariposa', Estilos: 'Estilos' };
const sec = t => t.split(/[:.]/).length === 3 && t.includes(':') ? (+t.split(':')[0]) * 60 + parseFloat(t.split(':')[1]) : t.split(/[:.]/).length === 3 ? (+t.split('.')[0]) * 60 + parseFloat(t.split('.').slice(1).join('.')) : parseFloat(t);

async function aqua() {
  const page = await (await get('https://www.worldaquatics.com/swimming/points')).text();
  const url = (page.match(/https:[^"]*Base-times-SCM[^"]*\.pdf/i) || [])[0];
  if (!url) throw new Error('No encuentro el PDF de tiempos base SCM en worldaquatics.com');
  const t = await pdfText(url, 'aqua-base.pdf');
  const out = {}; let n = 0;
  for (const l of t.split('\n')) {
    const m = l.match(/^(\d+)m (Freestyle|Backstroke|Breaststroke|Butterfly|Medley) [\d:.]+ ([\d.]+) [\d:.]+ ([\d.]+)$/);
    if (!m) continue;
    if (out['M|' + m[1] + '|' + STROKE[m[2]]]) break; // la 2ª tabla del PDF es piscina larga
    out['M|' + m[1] + '|' + STROKE[m[2]]] = +m[3]; out['F|' + m[1] + '|' + STROKE[m[2]]] = +m[4]; n++;
  }
  if (n < 18) throw new Error('Tabla AQUA incompleta: ' + n);
  return { fuente: url, base: out };
}

async function mrec() {
  const page = await (await get('https://rfen.es/especialidades/master/section/ficheros-records-masters/')).text();
  const urls = [...new Set([...page.matchAll(/https:\/\/cdn\.rfen\.es\/sectionFiles\/[\w-]+\.pdf/g)].map(m => m[0]))];
  for (const u of urls) {
    const t = await pdfText(u, 'rfen-rec.pdf');
    if (!/RÉCORDS DE ESPAÑA MASTERS/.test(t) || !/PISCINA 25 METROS/.test(t)) continue;
    const upd = (t.match(/Actualizado a ([^\n]+)/) || [])[1];
    const recs = []; let age = null, pendL = null, ev = null, gotM = false;
    const side = s => { const m = s.trim().match(/^(?:R\.[ME]\. )?(.+?) (\d{2}) (\d{2}\.\d{2}\.\d{2})/); return m && m[1] !== '—' ? { holder: m[1], yob: m[2], time: m[3] } : null; };
    const push = (g, e, x) => x && recs.push({ g, age, ev: e, sec: +sec(x.time).toFixed(2), holder: x.holder, yob: x.yob });
    for (const l of t.split('\n')) {
      let m;
      if (/AÑOS · CAT./.test(l)) { age = null; continue; } // relevos: fuera
      if ((m = l.match(/^FEMENINO (\d{2,3}-\d{2,3}|\d{2,3}\+?) MASCULINO/))) { age = m[1]; pendL = null; ev = null; continue; }
      if (!age) continue;
      const em = l.match(/ ?(?:R\.[ME]\. )?(\d{2,4}) (Libres|Braza|Espalda|Mariposa|Estilos)(?= |$)/);
      if (em && /\d{2}\.\d{2}\.\d{2}.*\d{2}\.\d{2}\.\d{2}/.test(l)) {
        const e = em[1] + '|' + STROKE[em[2]]; const i = l.indexOf(em[0]);
        push('F', e, side(l.slice(0, i))); push('M', e, side(l.slice(i + em[0].length))); ev = null; pendL = null; continue;
      }
      if (em && l.trim() === em[0].trim()) { ev = em[1] + '|' + STROKE[em[2]]; if (pendL) push('F', ev, pendL); pendL = null; gotM = false; continue; }
      const s = side(l);
      if (s && !ev) { pendL = s; continue; }
      if (s && ev && !gotM) { push('M', ev, s); gotM = true; continue; }
      if (/^— /.test(l)) continue;
    }
    if (recs.length < 200) throw new Error('Récords máster: solo ' + recs.length + ' leídos');
    return { fuente: u, actualizado: upd, recs };
  }
  throw new Error('No encuentro el PDF de récords máster de 25 m en rfen.es');
}

// Categorías de la Liga AA FNRM a partir de la categoría de cada travesía
const ligaCat = c => {
  const g = /F$/.test(c) ? 'F' : 'M'; const k = c.slice(0, -1); let m;
  if ((m = k.match(/^M(\d{2})$/))) return { g, cat: '+' + Math.min(70, Math.floor(+m[1] / 10) * 10) };
  if (/^JR/.test(k)) return { g, cat: 'Júnior' };
  if (/^IN/.test(k)) return { g, cat: 'Infantil' };
  if (/^AB$/.test(k)) return { g, cat: 'Absoluta' };
  return { g, cat: null };
};
async function aa() {
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'aa-config.json'), 'utf8'));
  const races = [];
  for (const tr of cfg.travesias) {
    const j = await (await get(`https://lineadesalida.net/api/eventos/${tr.evento}/live/snapshot?limit=5000`)).json();
    const rows = (j.rows || []).map(r => ({ // solo campos de clasificación: nada de DNI, dorsal ni atributos
      n: `${r.apellidos || ''}, ${r.nombre || ''}`.trim(), club: (r.club || '').trim(), rc: r.categoria || '',
      pos: r.posicion, pc: r.pos_categoria, t: r.tiempo_final || r.tiempo_real || null, ok: r.estado
    }));
    races.push({ ...tr, rows });
  }
  // Clasificación estimada de liga: puesto entre nadadores con club en cada categoría de liga
  const T1 = [25, 20, 17, 15, 13, 11, 9, 7, 5, 3], T2 = [40, 35, 32, 30, 28, 26, 24, 22, 21, 19, 17, 15, 13, 11, 9];
  for (const r of races) {
    const groups = {};
    r.rows.forEach(x => { const c = ligaCat(x.rc); x.g = c.g; x.cat = c.cat; if (c.cat && x.club && x.t && x.pos) (groups[c.g + c.cat] = groups[c.g + c.cat] || []).push(x); });
    for (const k in groups) groups[k].sort((a, b) => a.pos - b.pos).forEach((x, i) => { x.lp = i + 1; x.pts = r.bonus ? (T2[i] ?? 7) : (T1[i] ?? 1); });
  }
  return { cuentan: Math.round(cfg.travesias_circuito * 0.7), circuito: cfg.travesias_circuito, races };
}

(async () => {
  const out = {};
  for (const [k, f] of Object.entries({ aqua, mrec, aa })) {
    try { out[k] = await f(); fs.writeFileSync(path.join(W, k + '.json'), JSON.stringify(out[k])); }
    catch (e) { console.error('AVISO ' + k + ': ' + e.message); }
  }
  console.log('aqua', out.aqua ? Object.keys(out.aqua.base).length : 'ERROR', '| récords máster', out.mrec ? out.mrec.recs.length + ' (' + out.mrec.actualizado + ')' : 'ERROR', '| travesías', out.aa ? out.aa.races.map(r => r.id + ':' + r.rows.length).join(' ') : 'ERROR');
})();

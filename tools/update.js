// Actualiza los datos de la página de nadadores del C.N. San Javier Mar Menor.
// Uso: node update.js   (necesita pdftotext en el PATH: viene con Git for Windows)
// 1. Lee las tablas de competiciones de fnrm.es (Liga IJA y Liga Máster).
// 2. Descarga de Google Drive los PDF de resultados publicados y las mejores marcas 25 m.
// 3. Ejecuta parse.js, rec.js y build.js y deja ../site/data.json listo para publicar.
// Imprime "CAMBIOS: ..." si hay jornadas nuevas o datos distintos, o "SIN CAMBIOS".
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..'), W = path.join(ROOT, 'work'), SITE = path.join(ROOT, 'site');
fs.mkdirSync(W, { recursive: true });
const PAGES = { ija: 'https://fnrm.es/competiciones/', master: 'https://fnrm.es/master-competiciones/' };
const UA = { headers: { 'user-agent': 'Mozilla/5.0' } };
const title = s => s.toLowerCase().replace(/(^|[\s,-])(\p{L})/gu, (x, p, c) => p + c.toUpperCase());
const rows = html => html.split(/<tr/).slice(1).map(r => ({
  ids: [...r.matchAll(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/g)].map(m => m[1]),
  text: r.replace(/<a[^>]*>.*?<\/a>/gs, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').replace(/^[^>]*>/, '').trim()
}));
async function get(url) { const r = await fetch(url, UA); if (!r.ok) throw new Error(url + ' ' + r.status); return r; }
async function pdf(id, out) {
  if (fs.existsSync(out)) return false;
  const r = await get(`https://drive.usercontent.google.com/download?id=${id}&export=download`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.subarray(0, 5).toString() !== '%PDF-') throw new Error('No es un PDF: ' + id);
  fs.writeFileSync(out, b); return true;
}
(async () => {
  const meets = [], news = [];
  let recId = null;
  for (const [league, url] of Object.entries(PAGES)) {
    const html = await (await get(url)).text();
    for (const r of rows(html)) {
      if (league === 'ija' && /GRUPOS EDAD-ABSOLUTA-RELEVOS/.test(r.text) && / 25 /.test(r.text + ' ') && r.ids[0]) recId = recId || r.ids[0];
      const m = r.text.match(/^(\d+)ª (?:JORNADA )?LIGA (IJA|MASTER)\s+(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(.+?)\s+(?:M|T|M\/T|TARDE|MAÑANA|-)\s/i);
      if (!m || m[2].toLowerCase() !== league || r.ids.length < 4) continue; // la 4ª columna con enlace es "Resultados"
      const n = +m[1], id = (league === 'master' ? 'M' : 'I') + n, rid = r.ids[3];
      const date = `${m[5]}-${m[4].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      const file = `${id}-${rid}.pdf`;
      if (await pdf(rid, path.join(W, file))) news.push(`${id} (${date})`);
      execFileSync('pdftotext', ['-enc', 'UTF-8', '-raw', file, `${id}.raw`], { cwd: W });
      meets.push({ id, league, file: `${id}.raw`, name: `${n}ª Jornada Liga ${league === 'master' ? 'Máster' : 'IJA'}`, date, city: title(m[6].split(',')[0]), src: url });
    }
  }
  meets.sort((a, b) => a.date.localeCompare(b.date));
  fs.writeFileSync(path.join(W, 'meets.json'), JSON.stringify(meets, null, 1));
  if (recId) {
    if (await pdf(recId, path.join(W, `rec25-${recId}.pdf`))) news.push('mejores marcas 25 m');
    execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', `rec25-${recId}.pdf`, 'rec25.txt'], { cwd: W });
    if (!fs.existsSync(path.join(W, 'rec50.txt'))) fs.writeFileSync(path.join(W, 'rec50.txt'), '');
  }
  fs.mkdirSync(path.join(W, 'out'), { recursive: true });
  const node = s => execFileSync(process.execPath, [path.join(__dirname, s), W, path.join(W, 'out')], { encoding: 'utf8' });
  console.log(node('parse.js').split('\n')[0]);
  node('rec.js');
  console.log(node('extra.js').trim()); // AQUA oficial, récords máster RFEN, travesías
  if (!fs.existsSync(path.join(W, 'prev2526', 'data.json'))) console.log(execFileSync(process.execPath, [path.join(__dirname, 'prev.js'), W], { encoding: 'utf8' }).trim()); // marcas 25/26: se descargan una vez
  console.log(node('build.js').split('\n')[0]);
  const fresh = fs.readFileSync(path.join(W, 'out', 'data.json'), 'utf8');
  const old = fs.existsSync(path.join(SITE, 'data.json')) ? fs.readFileSync(path.join(SITE, 'data.json'), 'utf8') : '';
  console.log('Jornadas:', meets.map(m => m.id + ' ' + m.date + ' ' + m.city).join(' | '));
  const F = JSON.parse(fresh), O = old ? JSON.parse(old) : null;
  if (O) delete O.UPD;
  if (O && JSON.stringify(F) === JSON.stringify(O)) { console.log('SIN CAMBIOS'); return; }
  // Seguridad: si una web no respondió o un PDF se leyó mal, no se publica una página con menos datos.
  if (O) {
    const bad = [];
    if (F.R.length < O.R.length * 0.95) bad.push(`resultados ${O.R.length} → ${F.R.length}`);
    if (F.sw.length < O.sw.length * 0.95) bad.push(`nadadores ${O.sw.length} → ${F.sw.length}`);
    if (F.meets.length < O.meets.length) bad.push(`jornadas ${O.meets.length} → ${F.meets.length}`);
    const junk = F.clubs.filter(c => /Splash|Página|\f/.test(c));
    if (junk.length) bad.push(`clubes mal leídos: ${junk.length}`);
    for (const k of ['AA', 'MREC', 'AQB', 'PREV', 'REC']) if (O[k] && !F[k]) bad.push(`faltan datos de ${k}`);
    if (bad.length) { console.error('NO SE PUBLICA, datos sospechosos: ' + bad.join('; ')); process.exit(2); }
  }
  F.UPD = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
  fs.writeFileSync(path.join(SITE, 'data.json'), JSON.stringify(F));
  console.log('CAMBIOS: ' + (news.join(', ') || 'datos regenerados'));
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });

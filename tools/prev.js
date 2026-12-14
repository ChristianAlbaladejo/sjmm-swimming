// Resultados máster de la temporada pasada (25/26) en piscina de 25 m, para estimar mejor los tiempos
// en pruebas que aún no se han nadado esta temporada. No se muestran como clasificación: solo como "marca 25/26".
// Uso: node prev.js <carpeta de trabajo>   → escribe <carpeta>/prev2526/data.json
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const W = path.join(process.argv[2], 'prev2526'); fs.mkdirSync(W, { recursive: true });
const UA = { headers: { 'user-agent': 'Mozilla/5.0' } };
const get = async u => { const r = await fetch(u, UA); if (!r.ok) throw new Error(u + ' ' + r.status); return r; };
(async () => {
  const h = await (await get('https://fnrm.es/master-historico/')).text();
  // eventos máster del histórico; abajo se filtran por fecha (temporada 25/26)
  const links = [...new Set([...h.matchAll(/href="(https:\/\/fnrm\.es\/evento\/[^"]+)"/g)].map(m => m[1]))]
    .filter(u => /jornada-de-liga-open-master|regional-open-master-de-invierno|regional-de-fondo-master/.test(u)); // verano es en 50 m: fuera
  const meets = [];
  for (const u of links) {
    let p; try { p = await (await get(u)).text(); } catch (e) { console.error('AVISO prev: ' + e.message); continue; }
    // solo temporada 25/26: de septiembre de 2025 a agosto de 2026
    const d = (p.match(/"startDate":"(\d{4}-\d{2})/) || [])[1];
    if (!d || d < '2025-09' || d > '2026-08') continue;
    const m = p.match(/href="https:\/\/drive\.google\.com\/file\/d\/([\w-]+)[^"]*"[^>]*>\s*Resultados oficiales/i);
    if (!m) { console.error('AVISO prev: sin resultados en ' + u); continue; }
    const id = 'P' + (meets.length + 1), f = path.join(W, `${id}-${m[1]}.pdf`);
    if (!fs.existsSync(f)) {
      let buf; try { buf = Buffer.from(await (await get(`https://drive.usercontent.google.com/download?id=${m[1]}&export=download`)).arrayBuffer()); } catch (e) { console.error('AVISO prev: ' + e.message); continue; }
      if (buf.subarray(0, 5).toString() !== '%PDF-') { console.error('AVISO prev: no es PDF ' + u); continue; }
      fs.writeFileSync(f, buf);
    }
    execFileSync('pdftotext', ['-enc', 'UTF-8', '-raw', f, path.join(W, id + '.raw')]);
    meets.push({ id, league: 'master', file: id + '.raw', name: u.split('/evento/')[1].replace(/\/$/, ''), date: d, city: '', src: u });
  }
  fs.writeFileSync(path.join(W, 'meets.json'), JSON.stringify(meets));
  const out = execFileSync(process.execPath, [path.join(__dirname, 'parse.js'), W, W], { encoding: 'utf8' });
  console.log('temporada 25/26: ' + meets.length + ' competiciones · ' + out.split('\n')[0]);
})().catch(e => console.error('AVISO prev: ' + e.message));

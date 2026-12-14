const fs = require('fs');
const dir = process.argv[2];
const EVENTS = ['50 Libre', '100 Libre', '200 Libre', '400 Libre', '800 Libre', '1500 Libre', '50 Mariposa', '100 Mariposa', '200 Mariposa', '50 Espalda', '100 Espalda', '200 Espalda', '50 Braza', '100 Braza', '200 Braza', '100 Estilos', '200 Estilos', '400 Estilos'];
const COLS = ['12', '13', '14', '15', '16', '17', '18', 'ABS'];
const out = [];
const report = [];
for (const [file, pool] of [['rec25.txt', 25], ['rec50.txt', 50]]) {
  const lines = fs.readFileSync(dir + '/' + file, 'utf8').split(/\r?\n|\f/);
  let sections = []; let cur = null;
  lines.forEach((l, i) => {
    if (/MEJORES MARCAS (MASCULINAS|FEMENINAS)/.test(l)) { cur = { gender: /MASC/.test(l) ? 'M' : 'F', lines: [] }; sections.push(cur); return; }
    if (cur) cur.lines.push(l);
  });
  for (const s of sections) {
    const hdr = s.lines.find(l => /^ PRUEBA/.test(l));
    const centers = []; const re = /(\d+ AÑOS|ABSOLUTO)/g; let m;
    while ((m = re.exec(hdr))) centers.push(m.index + m[0].length / 2);
    const cols = COLS.map(() => []);
    for (const l of s.lines) {
      if (l === hdr) continue;
      const tre = /\S+(?: \S+)*/g; let t;
      while ((t = tre.exec(l))) {
        const txt = t[0].trim(); const start = t.index;
        if (start < 14 && /^(\d+|LIBRE|MARIPOSA|ESPALDA|BRAZA|ESTILOS)$/.test(txt)) continue;
        if (start < 14 && /^(\d+ ?)?(LIBRE|MARIPOSA|ESPALDA|BRAZA|ESTILOS)$/.test(txt)) continue;
        const center = start + txt.length / 2;
        let best = 0; centers.forEach((c, k) => { if (Math.abs(c - center) < Math.abs(centers[best] - center)) best = k; });
        let type = /^\d{1,2}(:\d{2})?[.:]\d{2}\s*[–-]\s*[ME]$/.test(txt) ? 'time' : /(\d{4}|\d{2}\/\d{2})\s*$|- \d{2,4}$/.test(txt) ? 'club' : 'name';
        cols[best].push({ type, txt });
      }
    }
    cols.forEach((toks, k) => {
      const recs = []; let r = null;
      for (const tk of toks) {
        if (tk.type === 'time') { r = { time: tk.txt }; recs.push(r); }
        else if (r) { if (tk.type === 'name' && !r.name) r.name = tk.txt; else if (tk.type === 'club' && !r.club) r.club = tk.txt; }
      }
      report.push(`${pool} ${s.gender} ${COLS[k]}: ${recs.length}`);
      recs.forEach((rc, i) => {
        const EV = pool === 50 ? EVENTS.filter(e => e !== '100 Estilos') : EVENTS; if (i >= EV.length) return;
        const [tm, kind] = rc.time.split(/\s*[–-]\s*/);
        const [club, date] = (rc.club || '').split(/\s*[–-]\s*/);
        out.push({ pool, gender: s.gender, age: COLS[k], event: EV[i], time: tm.replace(/(\d+)\.(\d{2})\.(\d{2})/, '$1:$2.$3'), kind, holder: rc.name, club: club, date: date, ok: recs.length === EV.length });
      });
    });
  }
}
fs.writeFileSync(dir + '/records.json', JSON.stringify(out));
console.log(report.join('\n'));
console.log(out.filter(r => /JAVIER/i.test(r.club)).length, 'SJ records');
console.log(out.filter(r => r.age === 'ABS' && r.pool === 25).map(r => `${r.gender} ${r.event} ${r.time} ${r.holder} ${r.club} ${r.date}`).join('\n'));

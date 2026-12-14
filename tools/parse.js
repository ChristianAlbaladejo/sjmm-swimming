// Parse Splash Meet Manager raw text results into JSON
const fs = require('fs');
const dir = process.argv[2];
// meets.json is written by update.js: [{id, league, file, name, date, city, src}]
const meets = JSON.parse(fs.readFileSync(dir + '/meets.json', 'utf8'));
const toSec = t => { if (!t) return null; const p = t.split(':'); return p.length === 2 ? (+p[0]) * 60 + parseFloat(p[1]) : parseFloat(p[0]); };
const results = [], relays = [], warnings = [];
const TIME = '(\\d{1,2}:\\d{2}\\.\\d{2}|\\d{2}\\.\\d{2})';
for (const m of meets) {
  const lines = fs.readFileSync(dir + '/' + m.file, 'utf8').split(/\r?\n|\f/); // \f: salto de página (en Linux va pegado al pie de página)
  // En las pruebas largas (con parciales) xpdf parte el resultado en dos líneas:
  // "TORRES FERNANDEZ, Sara 12 Club" + "10:04.26 482 4." → se juntan en una.
  for (let i = 0; i < lines.length - 1; i++) {
    const a = lines[i].trim(), b = lines[i + 1].trim();
    if (/^[^\d\s][^,]*, .+ \d{2} \S/.test(a) && !new RegExp(TIME).test(a) && new RegExp('^' + TIME + '(\\s+\\d+(?:,\\d{2})?)?\\s+\\d+\\.$').test(b)) {
      lines[i] = a + ' ' + b; lines[i + 1] = '';
    }
  }
  let ev = null, cat = null, lastRelay = null;
  for (let raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    let mm;
    // "Prueba 2, Fem., 50m Espalda" o, en pruebas mixtas, "Prueba 1, 400m Estilos" (el sexo viene luego en "55+, Masc.")
    if ((mm = l.match(/^Prueba (\d+),? (?:(Fem|Masc|Mixto)\., )?(?:(4 x \d+)m|(\d+)m) (Libre|Braza|Espalda|Mariposa|Estilos)(?:, (.*?))?(?:\s+(AG|\d+ - |MASTER).*)?$/))) {
      const num = +mm[1];
      ev = { num, gender: mm[2] === 'Fem' ? 'F' : mm[2] === 'Masc' ? 'M' : 'X', relay: !!mm[3], dist: mm[3] ? mm[3].replace(/ /g, '') : +mm[4], stroke: mm[5] };
      if (mm[6] && /\+/.test(mm[6])) cat = mm[6].replace(/ resultados.*/, '').trim();
      lastRelay = null; continue;
    }
    if (/^Splash|^\d+ª JORNADA|^[A-ZÁÉÍÓÚ ]+, \d+\/\d+\/\d{4}$|^Clasificaci|^Puntos:|^\d\d\/\d\d\/\d{4} - /.test(l)) continue;
    if ((mm = l.match(/^(\+?\d+\+?(?: RL)?)\s+resultados/))) { cat = mm[1]; lastRelay = null; continue; }
    if ((mm = l.match(/^(\+?\d+\+?), (Fem|Masc|Mixto)\.$/))) { cat = mm[1]; lastRelay = null; if (ev && !ev.relay && mm[2] !== 'Mixto') ev.gender = mm[2] === 'Fem' ? 'F' : 'M'; continue; }
    if ((mm = l.match(/^((?:INFANTIL|JUNIOR|ABSOLUTO) (?:MASCULINO|FEMENINO))\s*(?:\d+ años)?\s*resultados/))) { cat = mm[1].split(' ')[0]; continue; }
    if (!ev) continue;
    if (ev.relay) {
      // team line
      if ((mm = l.match(new RegExp('^(\\d+)\\. (.+?) (\\d{2,3}) \\2 ' + TIME + '\\s*(\\d+,\\d{2})'))) ) {
        lastRelay = { meet: m.id, ev: { ...ev }, cat, place: +mm[1], club: mm[2], time: mm[4], sec: toSec(mm[4]), pts: parseFloat(mm[5].replace(',', '.')), swimmers: [] };
        relays.push(lastRelay); continue;
      }
      if ((mm = l.match(/^(DSQ|WDR|DNS|DNF|BAJ)\s+(.+?) (\d{2,3}) /))) {
        lastRelay = null; relays.push({ meet: m.id, ev: { ...ev }, cat, place: null, status: mm[1], club: mm[2], swimmers: [] }); continue;
      }
      if (lastRelay) {
        const re = new RegExp('([A-ZÑÁÉÍÓÚÜ\'\\- ]+, [^\\d]+?) (\\d{2}) ' + TIME, 'g');
        let s; while ((s = re.exec(l))) lastRelay.swimmers.push({ name: s[1].trim(), yob: s[2], split: s[3] });
      }
      continue;
    }
    // individual result
    if ((mm = l.match(new RegExp('^(\\d+)\\.\\s*(.+?, .+?|[^,]+?) (\\d{2}) (.+?)\\s*' + TIME + '\\s*(\\d+(?:,\\d{2})?)?(?:\\s|$)')))) {
      const r = { meet: m.id, league: m.league, ev: { ...ev }, cat, place: +mm[1], name: mm[2].trim(), yob: mm[3], club: mm[4].trim(), time: mm[5], sec: toSec(mm[5]), pts: mm[6] ? parseFloat(mm[6].replace(',', '.')) : null };
      results.push(r); continue;
    }
    // place at end of line: NAME YY Club TIME PTS N.
    if ((mm = l.match(new RegExp('^(.+?, .+?) (\\d{2}) (.+?)\\s*' + TIME + '\\s*(\\d+(?:,\\d{2})?)?\\s+(\\d+)\\.\\s*$')))) {
      results.push({ meet: m.id, league: m.league, ev: { ...ev }, cat, place: +mm[6], name: mm[1].trim(), yob: mm[2], club: mm[3].trim(), time: mm[4], sec: toSec(mm[4]), pts: mm[5] ? parseFloat(mm[5].replace(',', '.')) : null });
      continue;
    }
    if ((mm = l.match(/^(DSQ|WDR|DNS|DNF|BAJ|NPS)\s+(.+?, .+?) (\d{2}) (.+?)\s*-?\s*$/))) {
      results.push({ meet: m.id, league: m.league, ev: { ...ev }, cat, place: null, status: mm[1], name: mm[2].trim(), yob: mm[3], club: mm[4].replace(/[\d:.\s]+$/, '').replace(/\s*-$/, '').trim() });
      continue;
    }
    if (/^(\d+m:|DVI|DNI|D[A-Z]{2} -|[A-Z]{2,3} - )/.test(l) || /^\d+m:/.test(l)) continue;
    if (/^\d+\./.test(l)) warnings.push(m.id + ' ' + l);
  }
}
fs.writeFileSync(dir + '/data.json', JSON.stringify({ meets: meets.map(({ file, ...x }) => x), results, relays }));
console.log('results', results.length, 'relays', relays.length, 'warnings', warnings.length);
console.log(warnings.slice(0, 30).join('\n'));
const sj = results.filter(r => /San Javier/i.test(r.club));
console.log('SJ results', sj.length, 'swimmers', new Set(sj.map(r => r.name + r.yob)).size);
const cats = {}; results.forEach(r => cats[r.meet + ' ' + r.cat] = (cats[r.meet + ' ' + r.cat] || 0) + 1); console.log(cats);

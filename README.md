# Nadadores C.N. San Javier Mar Menor

Web con los resultados de la Liga Máster, la Liga IJA y las travesías de aguas abiertas de los nadadores del club, en cinco idiomas.

- `site/`: la web (index.html, i18n.js con los textos, data.json con los datos).
- `tools/`: el actualizador. `node tools/update.js` descarga los resultados publicados por la FNRM, Línea de Salida, World Aquatics y la RFEN y regenera `site/data.json`. Necesita Node 18+ y `pdftotext`.
- `tools/plan-config.json`: calendario y normativa de las competiciones que quedan (revisarlo cuando salga una normativa nueva).
- `tools/bin/win/`: pdftotext de xpdf 4.00 que usa GitHub Actions para leer los PDF igual que en local.
- `tools/aa-config.json`: travesías de aguas abiertas (añadir aquí las nuevas).
- `work/prev2526/data.json`: marcas máster 25/26, usadas para estimar tiempos.

## Actualización automática

GitHub Actions ejecuta el actualizador a las 06:00 y a las 21:00 y publica la web en GitHub Pages si hay datos nuevos.
Si un resultado se lee mal o una web no responde y los datos salen con muchos menos resultados, no se publica nada y la ejecución sale en rojo en la pestaña Actions.
Para forzar una actualización: pestaña Actions → "Actualizar y publicar" → Run workflow.

Datos públicos de resultados. Página no oficial. No se guardan DNI ni otros datos personales de las clasificaciones de travesías.

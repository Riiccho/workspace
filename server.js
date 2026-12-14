// Starter-Backend fuer deine Lern-App.
//
// Starten:   cd ~/workspace && node server.js
// Im Hintergrund:  nohup node server.js > backend.log 2>&1 &
//
// WICHTIG: Port 8000 und Host 0.0.0.0 — sonst ist /api/ von aussen nicht erreichbar.
// Alle Routen behalten das Praefix /api/...

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8000;
const DATEI = path.join(__dirname, 'fortschritt.json');

function lesen() {
  try {
    return JSON.parse(fs.readFileSync(DATEI, 'utf8'));
  } catch (e) {
    return { richtig: 0, gesamt: 0 };
  }
}

function schreiben(daten) {
  fs.writeFileSync(DATEI, JSON.stringify(daten, null, 2));
}

function json(res, status, daten) {
  const body = JSON.stringify(daten);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  // Healthcheck — wird auch vom Kurs-Check genutzt
  if (req.method === 'GET' && req.url === '/api/health') {
    return json(res, 200, { ok: true });
  }

  // Fortschritt lesen
  if (req.method === 'GET' && req.url === '/api/fortschritt') {
    return json(res, 200, lesen());
  }

  // Fortschritt speichern
  if (req.method === 'POST' && req.url === '/api/fortschritt') {
    let body = '';
    req.on('data', c => {
      body += c;
      if (body.length > 10000) req.destroy();
    });
    req.on('end', () => {
      try {
        const daten = JSON.parse(body);
        schreiben({
          richtig: Number(daten.richtig) || 0,
          gesamt: Number(daten.gesamt) || 0,
          stand: new Date().toISOString()
        });
        json(res, 200, { gespeichert: true });
      } catch (e) {
        json(res, 400, { fehler: 'Ungueltiges JSON' });
      }
    });
    return;
  }

  json(res, 404, { fehler: 'Route nicht gefunden', hinweis: 'Routen brauchen das Praefix /api/' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Backend laeuft auf Port ${PORT}`);
  console.log('Test: curl http://localhost:8000/api/health');
});

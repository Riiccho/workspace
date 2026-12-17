// Konten fuer die Lern-App: registrieren, anmelden, abmelden, Fortschritt speichern.
//
// Sicherheit:
// - Passwoerter werden NIE im Klartext gespeichert, nur als scrypt-Hash mit eigenem Salz.
// - Angemeldet bleibt man ueber ein zufaelliges Sitzungs-Cookie (HttpOnly, 30 Tage).
// - Nach 5 falschen Passwoertern ist das Konto 1 Minute gesperrt.
// Daten liegen in ~/workspace/konten/ (nicht in web/, also nicht oeffentlich abrufbar).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ORDNER = path.join(__dirname, 'konten');
const KONTEN = path.join(ORDNER, 'konten.json');
const SITZUNGEN = path.join(ORDNER, 'sitzungen.json');
const DATEN = path.join(ORDNER, 'daten');
const COOKIE = 'lernapp_sitzung';
const SITZUNG_TAGE = 30;
const MAX_DATEN = 300000; // Zeichen Fortschritt pro Konto

fs.mkdirSync(DATEN, { recursive: true });

function lese(datei, leer) {
  try { return JSON.parse(fs.readFileSync(datei, 'utf8')); } catch (e) { return leer; }
}
function schreibe(datei, daten) {
  const tmp = `${datei}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(daten, null, 2));
  fs.renameSync(tmp, datei);
}

function json(res, status, daten, kopf = {}) {
  const body = JSON.stringify(daten);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store', ...kopf });
  res.end(body);
}

function leseJson(req, limit = 20000) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > limit) { reject(Object.assign(new Error('Zu viele Daten.'), { status: 413 })); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); } catch (e) { reject(Object.assign(new Error('Ungueltige Anfrage'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

// ------------------------------------------------------------ Passwoerter
function hashe(passwort, salz = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(passwort, salz, 64).toString('hex');
  return { salz, hash };
}
function passwortStimmt(passwort, konto) {
  const { hash } = hashe(passwort, konto.salz);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(konto.hash, 'hex'));
}

// ------------------------------------------------------------ Sitzungen
function cookieAus(req) {
  const roh = req.headers.cookie || '';
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`).exec(roh);
  return m ? m[1] : null;
}

function setzeCookie(req, wert, tage) {
  // Ueber https (Kurs-Website) mit "Secure", lokal ohne
  const https = (req.headers['x-forwarded-proto'] || '').includes('https');
  return `${COOKIE}=${wert}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.round(tage * 86400)}${https ? '; Secure' : ''}`;
}

const sitzungsKey = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Gibt das angemeldete Konto zurueck ({ id, name }) oder null
function nutzerAus(req) {
  const token = cookieAus(req);
  if (!token) return null;
  const sitzungen = lese(SITZUNGEN, {});
  const s = sitzungen[sitzungsKey(token)];
  if (!s || s.bis < Date.now()) return null;
  const konto = lese(KONTEN, { konten: [] }).konten.find((k) => k.id === s.konto);
  return konto ? { id: konto.id, name: konto.name } : null;
}

function neueSitzung(kontoId) {
  const token = crypto.randomBytes(32).toString('hex');
  const sitzungen = lese(SITZUNGEN, {});
  const jetzt = Date.now();
  for (const [k, s] of Object.entries(sitzungen)) if (s.bis < jetzt) delete sitzungen[k];
  sitzungen[sitzungsKey(token)] = { konto: kontoId, bis: jetzt + SITZUNG_TAGE * 86400000 };
  schreibe(SITZUNGEN, sitzungen);
  return token;
}

// ------------------------------------------------------------ Sperre bei vielen Fehlversuchen
const fehlversuche = new Map(); // name -> { anzahl, bis }
function gesperrt(name) {
  const f = fehlversuche.get(name);
  return f && f.bis > Date.now() ? Math.ceil((f.bis - Date.now()) / 1000) : 0;
}
function merkeFehlversuch(name) {
  const f = fehlversuche.get(name) || { anzahl: 0, bis: 0 };
  f.anzahl += 1;
  if (f.anzahl >= 5) { f.bis = Date.now() + 60000; f.anzahl = 0; }
  fehlversuche.set(name, f);
}

const NAME_REGEL = /^[A-Za-z0-9ÄÖÜäöüß_.-]{3,20}$/;
const schluessel = (name) => name.toLowerCase();

// ------------------------------------------------------------ Routen
async function kontoRoute(req, res) {
  const url = req.url.split('?')[0];
  try {
    if (req.method === 'GET' && url === '/api/konto/ich') {
      const nutzer = nutzerAus(req);
      return nutzer ? json(res, 200, nutzer) : json(res, 419, { fehler: 'Nicht angemeldet' });
    }

    if (req.method === 'POST' && (url === '/api/konto/registrieren' || url === '/api/konto/anmelden')) {
      const d = await leseJson(req);
      const name = String(d.name || '').trim();
      const passwort = String(d.passwort || '');
      const alle = lese(KONTEN, { konten: [] });
      const vorhanden = alle.konten.find((k) => schluessel(k.name) === schluessel(name));

      if (url === '/api/konto/registrieren') {
        if (!NAME_REGEL.test(name)) return json(res, 400, { fehler: 'Der Benutzername braucht 3 bis 20 Zeichen: Buchstaben, Zahlen, Punkt, Minus oder Unterstrich.' });
        if (passwort.length < 6) return json(res, 400, { fehler: 'Das Passwort braucht mindestens 6 Zeichen.' });
        if (passwort.length > 200) return json(res, 400, { fehler: 'Das Passwort ist zu lang.' });
        if (vorhanden) return json(res, 409, { fehler: 'Diesen Benutzernamen gibt es schon. Wähle einen anderen oder melde dich an.' });
        const konto = { id: crypto.randomBytes(8).toString('hex'), name, ...hashe(passwort), erstellt: new Date().toISOString() };
        alle.konten.push(konto);
        schreibe(KONTEN, alle);
        const token = neueSitzung(konto.id);
        return json(res, 200, { id: konto.id, name: konto.name, neu: true, erstesKonto: alle.konten.length === 1 },
          { 'Set-Cookie': setzeCookie(req, token, SITZUNG_TAGE) });
      }

      const warten = gesperrt(schluessel(name));
      if (warten) return json(res, 429, { fehler: `Zu viele falsche Versuche. Warte ${warten} Sekunden.` });
      if (!vorhanden || !passwortStimmt(passwort, vorhanden)) {
        merkeFehlversuch(schluessel(name));
        return json(res, 419, { fehler: 'Benutzername oder Passwort stimmt nicht.' });
      }
      fehlversuche.delete(schluessel(name));
      const token = neueSitzung(vorhanden.id);
      return json(res, 200, { id: vorhanden.id, name: vorhanden.name }, { 'Set-Cookie': setzeCookie(req, token, SITZUNG_TAGE) });
    }

    if (req.method === 'POST' && url === '/api/konto/abmelden') {
      const token = cookieAus(req);
      if (token) {
        const sitzungen = lese(SITZUNGEN, {});
        delete sitzungen[sitzungsKey(token)];
        schreibe(SITZUNGEN, sitzungen);
      }
      return json(res, 200, { ok: true }, { 'Set-Cookie': setzeCookie(req, '', 0) });
    }

    // Fortschritt (Coins, Designs, Rekorde, Fehlerliste, Notizen) des angemeldeten Kontos
    if (url === '/api/konto/daten') {
      const nutzer = nutzerAus(req);
      if (!nutzer) return json(res, 419, { fehler: 'Bitte melde dich an.' });
      const datei = path.join(DATEN, `${nutzer.id}.json`);
      if (req.method === 'GET') return json(res, 200, lese(datei, { speicher: {} }));
      if (req.method === 'POST') {
        const d = await leseJson(req, MAX_DATEN + 10000);
        const speicher = {};
        for (const [k, v] of Object.entries(d.speicher || {})) {
          if (/^mathe-[a-z0-9-]{1,40}$/.test(k) && typeof v === 'string') speicher[k] = v;
        }
        if (JSON.stringify(speicher).length > MAX_DATEN) return json(res, 413, { fehler: 'Zu viele Daten.' });
        const stand = new Date().toISOString();
        schreibe(datei, { speicher, stand });
        return json(res, 200, { ok: true, stand });
      }
    }

    return json(res, 404, { fehler: 'Route nicht gefunden' });
  } catch (e) {
    return json(res, e.status || 500, { fehler: e.message || 'Fehler' });
  }
}

module.exports = { kontoRoute, nutzerAus };

// Id des allerersten Kontos (bekommt das alte Heft von vor den Konten)
function erstesKontoId() {
  const k = lese(KONTEN, { konten: [] }).konten[0];
  return k ? k.id : null;
}
module.exports.erstesKontoId = erstesKontoId;

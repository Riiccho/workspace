// Heft-Funktion fuer das Backend: Ordner, Hefteintraege (Fotos oder Text),
// Scannen mit Pi, Aufgaben aus allen Blaettern eines Ordners, Notizen.
//
// Alles wird in ~/workspace/heft-daten/ gespeichert (NICHT in web/, damit die
// Fotos aus deinem Heft nicht als Datei oeffentlich im Web liegen).
// Eingebunden in server.js mit:  if (req.url.startsWith('/api/heft')) return heftRoute(req, res);

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');

const { AsyncLocalStorage } = require('async_hooks');
const { nutzerAus, erstesKontoId } = require('./konto-server');

// Jedes Konto hat sein eigenes Heft: heft-daten/nutzer/<konto-id>/heft.json + bilder/
const ORDNER = path.join(__dirname, 'heft-daten');
const NUTZER = path.join(ORDNER, 'nutzer');
const kontext = new AsyncLocalStorage(); // merkt sich pro Anfrage, wer angemeldet ist
function nutzerOrdner() {
  const id = kontext.getStore();
  if (!id || !/^[a-f0-9]{16}$/.test(id)) throw Object.assign(new Error('Bitte melde dich an.'), { status: 419 });
  return path.join(NUTZER, id);
}
const bilderOrdner = () => path.join(nutzerOrdner(), 'bilder');
const heftDatei = () => path.join(nutzerOrdner(), 'heft.json');

// Das alte Heft (von vor den Konten) bekommt das erste Konto, das es je gab
function altesHeftUebernehmen(id) {
  const alt = path.join(ORDNER, 'heft.json');
  if (!fs.existsSync(alt) || id !== erstesKontoId()) return;
  const ziel = path.join(NUTZER, id);
  fs.mkdirSync(path.join(ziel, 'bilder'), { recursive: true });
  if (!fs.existsSync(path.join(ziel, 'heft.json'))) fs.renameSync(alt, path.join(ziel, 'heft.json'));
  const altBilder = path.join(ORDNER, 'bilder');
  if (fs.existsSync(altBilder)) {
    for (const f of fs.readdirSync(altBilder)) fs.renameSync(path.join(altBilder, f), path.join(ziel, 'bilder', f));
    fs.rmdirSync(altBilder);
  }
}
const PI_BIN = process.env.PI_BIN || '/home/coder/.pi/agent/bin/pi';
const PI_MODEL = process.env.PI_MODEL || 'claude-haiku-4-5';

const MAX_BILDER = 4; // Fotos pro Hefteintrag
const MAX_TEXT = 12000; // Zeichen pro Blatt
const STUFEN = ['leicht', 'mittel', 'schwer', 'gemischt'];

fs.mkdirSync(NUTZER, { recursive: true });

// Fotos werden einzeln hochgeladen (sonst wird die Anfrage fuer den Kurs-Server zu gross).
// Fotos, die nie in einem Blatt gespeichert wurden, nach einem Tag wegraeumen.
function aufraeumen() {
  let ids = [];
  try { ids = fs.readdirSync(NUTZER).filter((id) => /^[a-f0-9]{16}$/.test(id)); } catch (e) { /* noch leer */ }
  ids.forEach((id) => kontext.run(id, aufraeumenNutzer));
}
function aufraeumenNutzer() {
  try {
    const benutzt = new Set();
    laden().ordner.forEach((o) => o.blaetter.forEach((b) => (b.bilder || []).forEach((id) => benutzt.add(id))));
    const grenze = Date.now() - 24 * 60 * 60 * 1000;
    fs.readdirSync(bilderOrdner()).forEach((datei) => {
      const p = path.join(bilderOrdner(), datei);
      if (!benutzt.has(datei) && fs.statSync(p).mtimeMs < grenze) fs.unlinkSync(p);
    });
  } catch (e) { /* nicht schlimm */ }
}
setTimeout(aufraeumen, 5000);
setInterval(aufraeumen, 6 * 60 * 60 * 1000).unref();

// Prueft eine Foto-Nummer vom Browser und gibt den Dateipfad zurueck
function fotoPfad(id) {
  const name = String(id || '');
  if (!/^[a-f0-9]{12}\.(jpg|png|webp)$/.test(name) || !fs.existsSync(path.join(bilderOrdner(), name))) {
    throw Object.assign(new Error('Ein Foto fehlt auf dem Server. Bitte lade es noch einmal hoch.'), { status: 400 });
  }
  return path.join(bilderOrdner(), name);
}

// ---------------------------------------------------------------------------
// Speichern und Laden
// ---------------------------------------------------------------------------
function laden() {
  try {
    const d = JSON.parse(fs.readFileSync(heftDatei(), 'utf8'));
    if (d && Array.isArray(d.ordner)) return d;
  } catch (e) { /* noch keine Datei */ }
  return { ordner: [] };
}

function speichern(daten) {
  // erst in eine Hilfsdatei schreiben, dann umbenennen: so geht bei einem Absturz nichts kaputt
  fs.mkdirSync(nutzerOrdner(), { recursive: true });
  const tmp = heftDatei() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(daten, null, 2));
  fs.renameSync(tmp, heftDatei());
}

const neueId = () => crypto.randomBytes(6).toString('hex');
const text = (wert, max) => String(wert ?? '').trim().slice(0, max);

function json(res, status, daten) {
  const body = JSON.stringify(daten);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const teile = [];
    let groesse = 0;
    req.on('data', (c) => {
      groesse += c.length;
      if (groesse > limit) {
        reject(new Error('Die Daten sind zu gross. Nimm weniger oder kleinere Fotos.'));
        req.destroy();
        return;
      }
      teile.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(teile).toString('utf8')));
    req.on('error', reject);
  });
}

async function leseJson(req, limit = 100000) {
  try {
    return JSON.parse(await readBody(req, limit));
  } catch (e) {
    const fehler = new Error(e.message && e.message.startsWith('Die Daten') ? e.message : 'Ungueltige Anfrage');
    fehler.status = 400;
    throw fehler;
  }
}

function findeOrdner(daten, id) {
  const o = daten.ordner.find((x) => x.id === id);
  if (!o) {
    const fehler = new Error('Diesen Ordner gibt es nicht (mehr).');
    fehler.status = 404;
    throw fehler;
  }
  return o;
}

// Foto aus dem Browser (data:image/jpeg;base64,...) als Datei ablegen
function bildSpeichern(dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw Object.assign(new Error('Ein Foto hat ein unbekanntes Format. Bitte JPG oder PNG nehmen.'), { status: 400 });
  const endung = m[1] === 'jpeg' ? 'jpg' : m[1];
  const id = `${neueId()}.${endung}`;
  fs.mkdirSync(bilderOrdner(), { recursive: true });
  fs.writeFileSync(path.join(bilderOrdner(), id), Buffer.from(m[2], 'base64'));
  return id;
}

function bildLoeschen(id) {
  if (/^[a-f0-9]{12}\.(jpg|png|webp)$/.test(id)) {
    try { fs.unlinkSync(path.join(bilderOrdner(), id)); } catch (e) { /* schon weg */ }
  }
}

// ---------------------------------------------------------------------------
// Pi aufrufen (mit Fotos als Anhang)
// ---------------------------------------------------------------------------
function piJson(prompt, bildPfade = [], timeout = 90000) {
  const promptDatei = path.join(os.tmpdir(), `heft-prompt-${process.pid}-${neueId()}.txt`);
  fs.writeFileSync(promptDatei, prompt, 'utf8');
  const args = ['-p', '--no-tools', '--no-skills', '--no-context-files', '--no-mcp', '--no-extensions', '--no-session',
    '--thinking', 'off', '--provider', 'anthropic', '--model', PI_MODEL, `@${promptDatei}`, ...bildPfade.map((b) => `@${b}`)];
  return new Promise((resolve, reject) => {
    const kind = execFile(PI_BIN, args, { timeout, maxBuffer: 2000000, cwd: __dirname }, (fehler, stdout) => {
      try { fs.unlinkSync(promptDatei); } catch (e) { /* egal */ }
      if (fehler) {
        reject(new Error(fehler.killed ? 'Pi hat zu lange gebraucht.' : 'Pi ist gerade nicht erreichbar.'));
        return;
      }
      const roh = String(stdout || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
      const start = roh.indexOf('{');
      const ende = roh.lastIndexOf('}');
      try {
        if (start === -1 || ende <= start) throw new Error();
        resolve(JSON.parse(roh.slice(start, ende + 1)));
      } catch (e) {
        reject(new Error('Pi hat keine lesbare Antwort geliefert.'));
      }
    });
    kind.stdin && kind.stdin.end();
  });
}

// ---------------------------------------------------------------------------
// Aufgaben aus den Blaettern erstellen
// ---------------------------------------------------------------------------
const STUFEN_TEXT = {
  leicht: 'LEICHT: Grundwissen direkt aus dem Heft abfragen oder Werte in eine Formel aus dem Heft einsetzen. Ein Schritt, glatte Zahlen.',
  mittel: 'MITTEL: zwei bis drei Schritte, z. B. Formel umstellen, Regel auf ein neues Beispiel anwenden, kurze Sachaufgabe.',
  schwer: 'SCHWER: drei bis fuenf Schritte, Sachaufgabe oder zwei Inhalte aus dem Heft kombinieren, Rueckwaertsdenken. Trotzdem eindeutig loesbar.'
};

// Drei Pakete mit verschiedenen Aufgabenarten, damit die Aufgaben abwechslungsreich sind
const PAKETE = [
  'Rechen- und Anwendungsaufgaben: Formeln und Regeln aus dem Heft mit NEUEN Zahlen anwenden.',
  'Verstaendnisfragen: Begriffe, Regeln, Fachwoerter, "Was passiert, wenn ...", typische Fehler erkennen.',
  'Sachaufgaben aus dem Alltag (Musik, Sport, Einkaufen, Schule), die genau den Stoff aus dem Heft brauchen.'
];

function aufgabenPrompt(blaetter, stufe, anzahl, paket, stufenFuerPaket, zahlenHinweis) {
  const stoff = blaetter.map((b, i) => `### Blatt ${i + 1}: ${b.titel}\n${b.text}`).join('\n\n').slice(0, 30000);
  const stufenHinweis = stufe === 'gemischt'
    ? `Mische die Schwierigkeit: genau ${Math.round(anzahl / 3)} leicht, ${anzahl - 2 * Math.round(anzahl / 3)} mittel und ${Math.round(anzahl / 3)} schwer. Gib bei jeder Aufgabe im Feld "stufe" an, welche es ist:\n- ${STUFEN_TEXT.leicht}\n- ${STUFEN_TEXT.mittel}\n- ${STUFEN_TEXT.schwer}`
    : `Alle Aufgaben haben die Schwierigkeit ${STUFEN_TEXT[stufenFuerPaket]} Setze "stufe" auf "${stufenFuerPaket}".`;
  return `Du bist ein Lern-Tutor fuer Schueler (Klasse 9-12). Hier sind Eintraege aus dem Schulheft eines Schuelers:

${stoff}

Erstelle genau ${anzahl} Uebungsaufgaben, die NUR den Stoff aus diesen Heftseiten abfragen.
Art der Aufgaben: ${paket}
${stufenHinweis}

Regeln:
- Jede Aufgabe ist fachlich richtig und hat genau EINE eindeutige richtige Antwort.
- Rechne jede Aufgabe im Feld "loesungsweg" selbst durch, BEVOR du die Antwort hinschreibst. Lege bei Rechenaufgaben zuerst ein glattes Ergebnis fest und baue die Zahlen daraus.
- "antwort" ist kurz: eine Zahl (mit Einheit, falls noetig) oder wenige Woerter.
- "alternativen": andere Schreibweisen derselben richtigen Antwort (z. B. "0,5" und "1/2"), sonst leere Liste.
- "falsch": genau 3 falsche, aber glaubwuerdige Antworten in derselben Form wie die richtige (typische Fehler, z. B. Formel falsch umgestellt). Keine davon darf auch richtig sein.
- "hinweis" hilft weiter, ohne die Loesung zu verraten. "erklaerung" erklaert in 1-3 Saetzen, wie man richtig rechnet oder denkt.
- Keine Aufgabe doppelt, und jede Aufgabe mit ANDEREN Zahlen als die anderen. Nimm nicht die Zahlen aus den Beispielen im Heft. ${zahlenHinweis}
- Kein Bezug auf "Blatt 1" o. ae. in der Frage.

Gib NUR ein JSON-Objekt zurueck (ohne Markdown):
{"aufgaben":[{"frage":"...","loesungsweg":"...","antwort":"...","alternativen":[],"falsch":["...","...","..."],"hinweis":"...","erklaerung":"...","stufe":"leicht|mittel|schwer"}]}`;
}

// Erkennt Aufgaben, die sich nur im Wortlaut unterscheiden: gleiche Zahlen und gleiche Antwort
function fingerabdruck(a) {
  const zahlen = (a.frage.match(/\d+(?:[.,]\d+)?/g) || []).map((z) => z.replace(',', '.')).sort().join('|');
  return zahlen ? `${zahlen}#${norm(a.antwort)}` : norm(a.frage);
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').replace(',', '.').trim();

function pruefeAufgabe(a, stufe) {
  const frage = text(a && a.frage, 600);
  const antwort = text(a && a.antwort, 200);
  if (!frage || !antwort) return null;
  const alternativen = (Array.isArray(a.alternativen) ? a.alternativen : []).map((x) => text(x, 200)).filter(Boolean).slice(0, 5);
  const richtige = new Set([antwort, ...alternativen].map(norm));
  const falsch = [];
  (Array.isArray(a.falsch) ? a.falsch : []).forEach((x) => {
    const f = text(x, 200);
    if (f && !richtige.has(norm(f)) && !falsch.some((y) => norm(y) === norm(f))) falsch.push(f);
  });
  if (falsch.length < 3) return null; // ohne drei echte Ablenker kein Multiple Choice
  const s = STUFEN.includes(a.stufe) && a.stufe !== 'gemischt' ? a.stufe : (stufe === 'gemischt' ? 'mittel' : stufe);
  return {
    id: neueId(), frage, antwort, alternativen, falsch: falsch.slice(0, 3),
    hinweis: text(a.hinweis, 500), erklaerung: text(a.erklaerung, 800), stufe: s
  };
}

async function erstelleAufgaben(blaetter, stufe, anzahl) {
  // Drei Pakete gleichzeitig: geht schneller und gibt verschiedene Aufgabenarten
  const proPaket = [0, 1, 2].map((i) => Math.floor(anzahl / 3) + (i < anzahl % 3 ? 1 : 0));
  const stufenFolge = stufe === 'gemischt' ? ['gemischt', 'gemischt', 'gemischt'] : [stufe, stufe, stufe];
  // Jedes Paket bekommt eigene Zahlenbereiche, damit sich die Pakete nicht gegenseitig wiederholen
  const ZAHLEN = ['Nutze eher kleine Zahlen (bis 20).', 'Nutze eher Zahlen zwischen 20 und 100 oder Kommazahlen.', 'Nutze Alltagsgroessen (Meter, Euro, Minuten) mit Zahlen ueber 20.'];
  const ergebnisse = await Promise.allSettled(PAKETE.map((paket, i) =>
    piJson(aufgabenPrompt(blaetter, stufe, proPaket[i] + 3, paket, stufenFolge[i], ZAHLEN[i]), [], 150000)));

  const aufgaben = [];
  const reserve = [];
  const gesehen = new Set();
  ergebnisse.forEach((erg, i) => {
    if (erg.status !== 'fulfilled') return;
    const liste = Array.isArray(erg.value.aufgaben) ? erg.value.aufgaben : [];
    let genommen = 0;
    liste.forEach((roh) => {
      const a = pruefeAufgabe(roh, stufe);
      if (!a || gesehen.has(fingerabdruck(a))) return;
      gesehen.add(fingerabdruck(a));
      if (genommen < proPaket[i]) {
        aufgaben.push(a);
        genommen += 1;
      } else {
        reserve.push(a);
      }
    });
  });
  // Fehlen Aufgaben (z. B. weil ein Paket Doppelte hatte), mit den Extra-Aufgaben auffuellen
  while (aufgaben.length < anzahl && reserve.length) aufgaben.push(reserve.shift());
  if (aufgaben.length === 0) {
    const grund = ergebnisse.find((e) => e.status === 'rejected');
    throw new Error(grund ? grund.reason.message : 'Pi hat keine brauchbaren Aufgaben geliefert.');
  }
  return aufgaben;
}

// ---------------------------------------------------------------------------
// Routen
// ---------------------------------------------------------------------------
// Lange Arbeiten (Scannen, Aufgaben erstellen) laufen als "Auftrag" im Hintergrund.
// Der Browser bekommt sofort eine Auftragsnummer und fragt dann nach, ob Pi fertig ist.
// So bricht der Kurs-Server die Verbindung nicht wegen langer Wartezeit ab.
const auftraege = new Map();

function starteAuftrag(arbeit) {
  const id = neueId();
  const nutzer = kontext.getStore(); // nur wer den Auftrag gestartet hat, bekommt das Ergebnis
  auftraege.set(id, { fertig: false, nutzer, start: Date.now() });
  arbeit().then(
    (ergebnis) => auftraege.set(id, { fertig: true, nutzer, ergebnis, start: Date.now() }),
    (e) => auftraege.set(id, { fertig: true, nutzer, fehler: e.message || 'Unbekannter Fehler', status: e.status || 502, start: Date.now() })
  );
  // alte Auftraege nach 10 Minuten vergessen
  for (const [alt, a] of auftraege) if (Date.now() - a.start > 10 * 60 * 1000) auftraege.delete(alt);
  return id;
}

// Das Heft gibt es nur mit Konto: jede Anfrage laeuft "im Namen" des angemeldeten Kontos
function heftRoute(req, res) {
  const nutzer = nutzerAus(req);
  if (!nutzer) return json(res, 419, { fehler: 'Bitte melde dich an, um dein Heft zu benutzen.' });
  try { altesHeftUebernehmen(nutzer.id); } catch (e) { /* dann eben nicht */ }
  return kontext.run(nutzer.id, () => heftRouteNutzer(req, res));
}

async function heftRouteNutzer(req, res) {
  const url = req.url.split('?')[0];
  try {
    // Alles lesen (ohne die Fotos selbst)
    if (req.method === 'GET' && url === '/api/heft') {
      return json(res, 200, laden());
    }

    // Ein Foto anzeigen
    const bild = /^\/api\/heft\/bild\/([a-f0-9]{12}\.(jpg|png|webp))$/.exec(url);
    if (req.method === 'GET' && bild) {
      const datei = path.join(bilderOrdner(), bild[1]);
      if (!fs.existsSync(datei)) return json(res, 404, { fehler: 'Foto nicht gefunden' });
      const typ = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[bild[2]];
      res.writeHead(200, { 'Content-Type': typ, 'Cache-Control': 'private, max-age=86400' });
      return fs.createReadStream(datei).pipe(res);
    }

    // Nachfragen, ob ein Auftrag fertig ist
    const auftrag = /^\/api\/heft\/auftrag\/([a-f0-9]{12})$/.exec(url);
    if (req.method === 'GET' && auftrag) {
      const a = auftraege.get(auftrag[1]);
      if (!a || a.nutzer !== kontext.getStore()) return json(res, 404, { fehler: 'Dieser Auftrag ist nicht mehr bekannt. Bitte noch einmal starten.' });
      if (!a.fertig) return json(res, 200, { fertig: false });
      auftraege.delete(auftrag[1]);
      if (a.fehler) return json(res, a.status, { fehler: a.fehler });
      return json(res, 200, { fertig: true, ergebnis: a.ergebnis });
    }

    if (req.method !== 'POST') return json(res, 404, { fehler: 'Route nicht gefunden' });

    if (url === '/api/heft/ordner') {
      const d = await leseJson(req);
      const name = text(d.name, 60);
      if (!name) return json(res, 400, { fehler: 'Bitte gib dem Ordner einen Namen.' });
      const daten = laden();
      const ordner = { id: neueId(), name, notizen: '', blaetter: [], aufgaben: [], aufgabenStufe: '', erstellt: new Date().toISOString() };
      daten.ordner.push(ordner);
      speichern(daten);
      return json(res, 200, ordner);
    }

    if (url === '/api/heft/ordner/umbenennen') {
      const d = await leseJson(req);
      const name = text(d.name, 60);
      if (!name) return json(res, 400, { fehler: 'Der Name darf nicht leer sein.' });
      const daten = laden();
      findeOrdner(daten, d.id).name = name;
      speichern(daten);
      return json(res, 200, { ok: true });
    }

    if (url === '/api/heft/ordner/loeschen') {
      const d = await leseJson(req);
      const daten = laden();
      const ordner = findeOrdner(daten, d.id);
      ordner.blaetter.forEach((b) => (b.bilder || []).forEach(bildLoeschen));
      daten.ordner = daten.ordner.filter((o) => o.id !== ordner.id);
      speichern(daten);
      return json(res, 200, { ok: true });
    }

    if (url === '/api/heft/notizen') {
      const d = await leseJson(req, 60000);
      const daten = laden();
      findeOrdner(daten, d.id).notizen = String(d.notizen ?? '').slice(0, 20000);
      speichern(daten);
      return json(res, 200, { ok: true });
    }

    // Ein einzelnes Foto hochladen. Gibt eine Nummer zurueck, mit der Scan und Blatt darauf zeigen.
    if (url === '/api/heft/foto') {
      const d = await leseJson(req, 3000000);
      return json(res, 200, { id: bildSpeichern(d.bild) });
    }

    // Hefteintrag mit Pi lesen: Fotos (als Nummern) und/oder Text rein, Titel und sauberer Text raus (noch nicht gespeichert)
    if (url === '/api/heft/scan') {
      const d = await leseJson(req, 100000);
      const fotos = (Array.isArray(d.fotos) ? d.fotos : []).slice(0, MAX_BILDER);
      const eigenerText = text(d.text, MAX_TEXT);
      if (fotos.length === 0 && !eigenerText) return json(res, 400, { fehler: 'Lade ein Foto hoch oder tippe den Hefteintrag ein.' });
      const pfade = fotos.map(fotoPfad);
      const prompt = `Du hilfst einem Schueler (Klasse 9-12), seinen Schulheft-Eintrag zu digitalisieren.
${fotos.length ? `Im Anhang ${fotos.length === 1 ? 'ist ein Foto' : `sind ${fotos.length} Fotos`} der Heftseite(n).` : ''}
${eigenerText ? `Der Schueler hat dazu diesen Text eingegeben:\n"""\n${eigenerText}\n"""` : ''}

Schreibe den Inhalt sauber und vollstaendig ab:
- Uebernimm alles Fachliche: Ueberschriften, Merksaetze, Formeln, Definitionen, Beispiele mit Rechenweg.
- Formeln als normaler Text, z. B. a² + b² = c², x = (-b ± √D) / 2a, 3/4.
- Erfinde NICHTS dazu. Was du nicht lesen kannst, markierst du mit [unleserlich].
- Ist auf dem Foto gar kein Schulstoff zu sehen, schreibe in "text" nur: KEIN HEFTEINTRAG ERKANNT.
Gib NUR ein JSON-Objekt zurueck (ohne Markdown): {"titel":"kurzer Titel (max. 6 Woerter)","fach":"z. B. Mathe","text":"der abgeschriebene Inhalt, Zeilen mit \\n getrennt"}`;
      return json(res, 200, { auftrag: starteAuftrag(async () => {
        const ki = await piJson(prompt, pfade, 120000);
        const ergebnis = { titel: text(ki.titel, 80) || 'Hefteintrag', fach: text(ki.fach, 40), text: text(ki.text, MAX_TEXT) };
        if (!ergebnis.text) throw new Error('Pi konnte nichts lesen.');
        return ergebnis;
      }) });
    }

    // Blatt speichern (nachdem der Schueler den gescannten Text geprueft hat)
    if (url === '/api/heft/blatt') {
      const d = await leseJson(req, 100000);
      const titel = text(d.titel, 80) || 'Hefteintrag';
      const inhalt = text(d.text, MAX_TEXT);
      if (!inhalt) return json(res, 400, { fehler: 'Das Blatt ist leer.' });
      const daten = laden();
      const ordner = findeOrdner(daten, d.ordnerId);
      const bilder = (Array.isArray(d.fotos) ? d.fotos : []).slice(0, MAX_BILDER).map((id) => path.basename(fotoPfad(id)));
      const blatt = { id: neueId(), titel, text: inhalt, bilder, erstellt: new Date().toISOString() };
      ordner.blaetter.push(blatt);
      speichern(daten);
      return json(res, 200, blatt);
    }

    if (url === '/api/heft/blatt/loeschen') {
      const d = await leseJson(req);
      const daten = laden();
      const ordner = findeOrdner(daten, d.ordnerId);
      const blatt = ordner.blaetter.find((b) => b.id === d.blattId);
      if (blatt) (blatt.bilder || []).forEach(bildLoeschen);
      ordner.blaetter = ordner.blaetter.filter((b) => b.id !== d.blattId);
      speichern(daten);
      return json(res, 200, { ok: true });
    }

    // 20-30 Aufgaben aus allen Blaettern eines Ordners
    if (url === '/api/heft/aufgaben') {
      const d = await leseJson(req);
      const stufe = STUFEN.includes(d.stufe) ? d.stufe : 'gemischt';
      const anzahl = Math.max(20, Math.min(30, Math.round(Number(d.anzahl) || 24)));
      const ordner = findeOrdner(laden(), d.ordnerId);
      if (ordner.blaetter.length === 0) return json(res, 400, { fehler: 'In diesem Ordner sind noch keine Blätter.' });

      return json(res, 200, { auftrag: starteAuftrag(async () => {
        const aufgaben = await erstelleAufgaben(ordner.blaetter, stufe, anzahl);
        const daten = laden(); // neu laden: in der Zwischenzeit koennten Notizen gespeichert worden sein
        const ziel = findeOrdner(daten, ordner.id);
        ziel.aufgaben = aufgaben;
        ziel.aufgabenStufe = stufe;
        speichern(daten);
        return { aufgaben, stufe, gewuenscht: anzahl };
      }) });
    }

    // Falsche Aufgabe aus dem Satz entfernen
    if (url === '/api/heft/aufgabe/entfernen') {
      const d = await leseJson(req);
      const daten = laden();
      const ordner = findeOrdner(daten, d.ordnerId);
      ordner.aufgaben = ordner.aufgaben.filter((a) => a.id !== d.aufgabeId);
      speichern(daten);
      return json(res, 200, { ok: true });
    }

    return json(res, 404, { fehler: 'Route nicht gefunden' });
  } catch (e) {
    return json(res, e.status || 502, { fehler: e.message || 'Unbekannter Fehler' });
  }
}

module.exports = { heftRoute };

# Dein Workspace

Dies ist dein persoenlicher Workspace im KI-Kurs. Er liegt unter
`~/workspace/` und ist permanent — alle Dateien hier bleiben erhalten,
auch wenn du den Editor schliesst.

**Verfuegbar:** Node.js 22 + npm, git, Claude Code (`claude`), opencode (`opencode`, mit freien Modellen).
Python steht nur fuer Systemzwecke bereit — baue deine App mit Node.js.

## WICHTIGSTE REGEL FUER DIE KI: erst Konzept, dann bauen

Zuerst kommt das Konzept (`KONZEPT.md`), dann der Code. **Schlag von dir aus nie vor,
mit dem Bauen anzufangen**, solange das Konzept nicht fertig ist. Mach stattdessen mit dem
naechsten offenen Konzept-Punkt weiter.

Wenn der Nutzer selbst frueher bauen will:
- Sind die Kernpunkte schon klar (Zielgruppe, Lernziel, Aufgabe, Feedback), dann schreib
  zuerst eine kurze `KONZEPT.md` mit diesen Punkten und bau danach nur eine **kleine
  Version 1** (eine Aufgabe, eine Antwort, ein Feedback).
- Fehlen Kernpunkte noch, erklaere in einem Satz, warum das Konzept zuerst kommt, und
  klaere die fehlenden Punkte. Erst danach bauen.

## Worum es geht: eine Lern-App

In diesem Kurs baut jeder eine **Lern-App**. Sie braucht drei Dinge:

1. **Ein Lernziel** — z.B. Einmaleins, Vokabeln, Hauptstaedte, Rechtschreibung.
2. **Eine Lernhandlung** — der Nutzer loest, waehlt aus, ordnet zu oder tippt etwas ein.
3. **Direktes Feedback** — richtig/falsch plus einen Tipp oder eine Erklaerung.

Eine reine Infoseite ist keine Lern-App. Der Kreislauf
**Aufgabe → Antwort → Feedback** muss laufen.

In `web/index.html` liegt nur eine leere Platzhalter-Seite. Baue dort deine eigene Lern-App.

## Dein Arbeitsablauf

1. **Konzept:** `KONZEPT.md` mit Lernziel, Zielgruppe, Uebung und Feedback.
   Guter erster Prompt: *"Interview mich zu meiner Lern-App und schreib danach eine KONZEPT.md"*
2. **Klein anfangen:** eine Aufgabe, eine Antwort, ein Feedback — erst dann mehr.
3. **Im Browser pruefen:** `https://web-<dein-name>.saw-ki.de/`
4. **Speichern:** `git add -A && git commit -m "was ich gemacht habe"`
   Das ist dein Speicherpunkt, zu dem du zurueck kannst.
5. **Als ZIP sichern:** Sag der KI einfach: *"Pack mein Projekt als ZIP."*
   Danach im Datei-Explorer links `projekt.zip` rechts anklicken → **Download**.

### Hinweise fuer die KI

- **Ideen finden:** Wenn der Nutzer nach Ideen fuer seine Lern-App sucht, schlag nicht
  sofort Ideen vor. Stell **immer nur eine Frage** und warte auf die Antwort.
  Frag so lange, bis du das Lernproblem wirklich verstanden hast (meist 5–8 Fragen):
  - In welcher Klasse bist du, was machst du gern (Hobbys, Lieblingsfaecher)?
  - Was faellt dir oder anderen schwer? Wo genau bleibst du beim Lernen haengen?
  - Wie lernst du das bisher, und warum klappt das nicht gut?
  - Fuer wen soll die App sein: fuer dich, fuer Mitschueler, fuer Juengere, fuer die Familie?
  Bei vagen Antworten nachhaken: "Warum?", "Hast du ein Beispiel?", "Was passiert dann genau?"
  Erst dann 3–5 Ideen, die genau zu diesen Antworten passen. Jede Idee mit:
  fuer wen, was man uebt (Lernziel), was man tut (Aufgabe) und welches Feedback die App gibt.
  Hilf beim Auswaehlen. Danach folgt das Konzeptinterview, **nicht** das Bauen.
- **Konzeptinterview:** Wenn es eine Idee gibt, interviewe den Nutzer, **eine Frage pro
  Nachricht**, bis alle Punkte geklaert sind (meist 8–12 Fragen):
  1. Zielgruppe: Wer genau, welches Alter oder welche Klasse?
  2. Lernproblem: Was faellt dieser Person schwer, und warum?
  3. Lernziel: Was kann man nach 10 Minuten mit der App besser?
  4. Aufgabe: Was tut man konkret (tippen, auswaehlen, zuordnen …)? Beispiel-Aufgabe?
  5. Feedback: Was passiert bei richtig, was bei falsch? Welcher Tipp hilft wirklich?
  6. Schwierigkeit: Wird es schwerer? Wie merkt die App, dass man besser wird?
  7. Motivation: Warum macht man weiter (Punkte, Level, Fortschritt)?
  8. Aussehen: Drei Bildschirme grob beschreiben (Start, Aufgabe, Ergebnis).
  9. Version 1: Was ist das Kleinste, das schon funktioniert? Was kommt spaeter?
  Fasse am Ende kurz zusammen, schreib die `KONZEPT.md` mit genau diesen Punkten und
  frag: "Passt das so? Willst du etwas aendern?" Gebaut wird erst, wenn der Nutzer das will.
- **Feedback einbauen:** Bringt der Nutzer Feedback von anderen mit (z.B. aus dem Pitch),
  geh die Punkte einzeln mit ihm durch: Was davon will er uebernehmen, was nicht, und warum?
  Aendere dann die `KONZEPT.md` und schreib unten einen kurzen Abschnitt
  "Feedback und was ich geaendert habe". Gebaut wird dadurch noch nicht.
- **Sichern:** Wenn der Nutzer sagt "Pack mein Projekt als ZIP" (oder sichern/exportieren),
  erstelle `~/workspace/projekt.zip` mit `zip` (einen alten ZIP vorher loeschen).
  Lass `node_modules`, `.git`, `.env` und `projekt.zip` selbst weg. Lege das ZIP
  **nicht** in `web/` (das waere oeffentlich im Web). Sag dem Nutzer: im Datei-Explorer
  links `projekt.zip` rechts anklicken → Download.
- **fetch und Zugangsdaten in der URL:** Wird die Seite als
  `https://name:passwort@web-<name>.saw-ki.de/` geoeffnet, wirft `fetch("/api/...")`
  den Fehler "url with embedded credentials". Deshalb immer
  `fetch(location.origin + "/api/...")` verwenden und Fehler sichtbar anzeigen.

- Frag nach dem Lernziel, wenn es unklar ist.
- Feedback soll **helfen**, nicht nur "falsch" sagen.
- Schlage kleine, sichtbare Schritte vor statt grosser Umbauten.
- Keine schweren Frameworks: einfaches HTML, CSS und JavaScript reichen.

## Statische Webseite (Frontend)

Alles, was du in den Ordner `~/workspace/web/` legst, ist sofort live unter:

    https://web-<dein-name>.saw-ki.de/

Beispiel: Wenn du `~/workspace/web/index.html` aenderst, siehst du das
nach einem Browser-Reload sofort. Bilder, CSS, JS — einfach in `web/`
ablegen und referenzieren.

Login: gleicher Benutzername + gleiches Passwort wie hier im Editor.

## Eigenes Backend (API)

Du kannst zusaetzlich ein Backend laufen lassen, das automatisch unter
`https://web-<dein-name>.saw-ki.de/api/` erreichbar ist. Das geht ohne
Konfiguration — nur **zwei Regeln**:

1. **Port 8000.** Nicht 8080 (das ist der Editor selbst), nicht 3000.
   Genau 8000.
2. **Host `0.0.0.0`.** Sonst ist das Backend von aussen nicht erreichbar.

Der Login von der Webseite gilt automatisch auch fuer `/api/`. Same-Origin
heisst: **kein CORS-Stress**, dein Frontend kann direkt `fetch('/api/...')`
aufrufen.

```
Browser ──HTTPS──> web-<name>.saw-ki.de/   ──> ~/workspace/web/
                                       /api/ ──> Backend auf Port 8000
```

### Beispiel: Node.js + Express

```bash
cd ~/workspace
npm init -y
npm install express
```

`~/workspace/server.js`:

```javascript
const express = require('express');
const app = express();

app.get('/api/hello', (req, res) => {
  res.json({ msg: 'Hallo Welt' });
});

app.listen(8000, '0.0.0.0', () => console.log('Backend auf :8000'));
```

Starten:

```bash
node server.js
```

Test: `https://web-<dein-name>.saw-ki.de/api/hello`

**Wichtig:** Das `/api`-Praefix bleibt erhalten. Deine Routen muessen
also mit `/api/...` definiert werden.

### Beispiel: Auto-Reload bei Code-Aenderungen

```bash
npm install --save-dev nodemon
npx nodemon server.js
```

`nodemon` startet den Server automatisch neu, sobald du eine Datei aenderst.

### Frontend nutzt das Backend

`~/workspace/web/index.html`:

```html
<!DOCTYPE html>
<html>
<body>
  <h1>Mein Backend</h1>
  <button onclick="ping()">Ping</button>
  <pre id="out"></pre>
  <script>
    async function ping() {
      const r = await fetch('/api/hello');
      document.getElementById('out').textContent =
        JSON.stringify(await r.json(), null, 2);
    }
  </script>
</body>
</html>
```

### Streaming / Server-Sent Events (z.B. fuer LLM-Antworten)

```javascript
app.get('/api/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });
  let i = 0;
  const iv = setInterval(() => {
    res.write(`data: tick ${i++}\n\n`);
    if (i >= 10) { clearInterval(iv); res.end(); }
  }, 1000);
});
```

Im Browser:

```javascript
const es = new EventSource('/api/stream');
es.onmessage = e => console.log(e.data);
```

### WebSockets

```bash
npm install ws
```

```javascript
const http = require('http');
const { WebSocketServer } = require('ws');

const server = http.createServer();
const wss = new WebSocketServer({ server });

wss.on('connection', ws => {
  ws.on('message', msg => ws.send(`echo: ${msg}`));
});

server.listen(8000, '0.0.0.0');
```

Im Browser:

```javascript
const ws = new WebSocket(`wss://${location.host}/api/socket`);
ws.onmessage = e => console.log(e.data);
ws.send('hallo');
```

## Haeufige Fehler

| Symptom | Ursache |
|---|---|
| `502 Bad Gateway` unter `/api/...` | Backend laeuft nicht (oder nicht auf Port 8000) |
| `404 Not Found` unter `/api/foo` | Route im Backend heisst nicht `/api/foo` (Praefix vergessen) |
| Lokal `curl localhost:8000` geht, ueber `web.*` nicht | Host ist nicht `0.0.0.0` (z.B. nur `localhost`) |
| `EADDRINUSE: address already in use :::8000` | Port 8000 schon belegt — alter Prozess laeuft noch: `pkill -f node` |
| Webseite zeigt alte Version | Browser-Cache — Hard Reload (Ctrl+Shift+R) |

## Troubleshooting

Backend lokal testen:

```bash
curl http://localhost:8000/api/hello
```

Backend im Hintergrund laufen lassen (ueberlebt geschlossenes Terminal):

```bash
nohup node server.js > backend.log 2>&1 &
```

Stoppen:

```bash
pkill -f "node server.js"
```

Logs ansehen:

```bash
tail -f backend.log
```

## Hinweise fuer die KI

Wenn du die KI (`claude` oder `opencode`) in diesem Editor nutzt:

- **Nur Node.js verfuegbar** — keine Python-/pip-Vorschlaege, kein FastAPI/uvicorn.
- **Frontend-Dateien gehoeren in `~/workspace/web/`** — alles andere ist
  nicht oeffentlich erreichbar.
- **Backend bitte auf Port 8000 und Host `0.0.0.0` starten** — sonst greift
  das `/api`-Routing nicht.
- **Routen muessen das `/api`-Praefix behalten** (kein Strip durch den Proxy).

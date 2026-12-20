# Mathe-Lern-App

Eine Lern-App für Mathe (Klasse 9–12), entstanden im KI-Kurs. Man wählt ein Thema
(z. B. Prozentrechnung, Textaufgaben, Kopfrechnen) und eine Schwierigkeit, löst Aufgaben
und bekommt sofort Feedback: bei Fehlern einen Tipp, auf Wunsch den Rechenweg.

## Was drin ist

- **Aufgaben mit Feedback:** eintippen, auswählen oder per Mikrofon antworten,
  Tipp → Rechenweg → Ergebnis, falsche Aufgaben kommen wieder dran
- **Schwierigkeitsstufen**, Punkte, Münzen und Fortschritt (im Browser gespeichert)
- **Formelkasten** und Taschenrechner
- **Mein Heft:** eigene Aufgaben und Notizen in Ordnern
- **Konto** mit Benutzername und Passwort, damit der Fortschritt auf mehreren Geräten da ist
- **Shop** mit Designs (z. B. 80er-Hip-Hop-Look) und Musik-Stilen
- **Mini-Spiele** als Belohnung, darunter **Pad-Werk S16**: ein Groove-Sampler mit
  16 Pads, Step-Sequenzer, Live-Aufnahme, vielen Sounds, Filtern und Effekten
- Großformat und Vollbild für Handy und PC

Alle Grafiken, Sounds und Musik werden selbst im Code erzeugt (SVG, CSS, Web Audio).
Es sind keine fremden Bilder oder Aufnahmen enthalten.

## Starten

Du brauchst [Node.js](https://nodejs.org) (Version 18 oder neuer). Es gibt keine
zusätzlichen Pakete, `npm install` ist nicht nötig.

```bash
npm start
```

Dann im Browser öffnen: <http://localhost:8000/>

Einen anderen Port nimmst du so: `PORT=3000 npm start`

## Ordner

| Pfad | Inhalt |
|---|---|
| `web/` | die App (HTML, CSS, JavaScript) |
| `server.js` | kleiner Server: liefert `web/` aus und stellt die `/api/`-Routen bereit |
| `konto-server.js` | Anmelden, Registrieren, Fortschritt pro Konto |
| `heft-server.js` | „Mein Heft“: Einträge, Ordner, Aufgaben |
| `KONZEPT.md` | das Konzept der App (Zielgruppe, Lernziel, Aufgaben, Feedback) |
| `pruefer/` | Prüfskript aus dem Kurs |

Konten (`konten/`) und Heft-Daten (`heft-daten/`) werden beim Benutzen lokal angelegt
und **nicht** mit hochgeladen (siehe `.gitignore`).

## Hinweis

Die KI-Prüfung von Antworten und das Einlesen von Heft-Fotos liefen über ein KI-Werkzeug
des Kurs-Servers. Ohne dieses Werkzeug prüft die App Antworten selbst (ohne KI);
Heft-Fotos einlesen geht dann nicht, alles andere funktioniert.

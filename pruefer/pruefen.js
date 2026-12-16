#!/usr/bin/env node
// Automatischer Pruefer fuer die Mathe-Lern-App.
// Start:  cd ~/workspace/pruefer && node pruefen.js
// Optional: node pruefen.js --server   (prueft zusaetzlich das laufende Backend auf Port 8000)
//
// Der Pruefer aendert nichts an der App. Er liest web/index.html und server.js,
// startet die Seite in einem unsichtbaren Browser (jsdom) und klickt sie durch.

const fs = require("fs");
const path = require("path");
const http = require("http");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.resolve(__dirname, "..");
const HTML_FILE = process.env.PRUEFE_HTML || path.join(ROOT, "web", "index.html");
const SERVER_FILE = path.join(ROOT, "server.js");
const MIN_AUFGABEN_PRO_THEMA = 20;

// ---------- kleine Ausgabe-Helfer ----------
const ergebnisse = { ok: 0, fehler: [], warnungen: [] };
let aktuellerBereich = "";

function bereich(name) {
  aktuellerBereich = name;
  console.log(`\n== ${name} ==`);
}
function ok(text) {
  ergebnisse.ok++;
  console.log(`  OK     ${text}`);
}
function fehler(text, detail) {
  ergebnisse.fehler.push({ bereich: aktuellerBereich, text, detail });
  console.log(`  FEHLER ${text}`);
  if (detail) console.log(`         ${String(detail).split("\n").join("\n         ")}`);
}
function warnung(text, detail) {
  ergebnisse.warnungen.push({ bereich: aktuellerBereich, text, detail });
  console.log(`  HINWEIS ${text}`);
  if (detail) console.log(`         ${String(detail).split("\n").join("\n         ")}`);
}
function pruefe(bedingung, okText, fehlerText, detail) {
  if (bedingung) ok(okText);
  else fehler(fehlerText, detail);
  return Boolean(bedingung);
}
function kurz(s, n = 70) {
  s = String(s);
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

// ---------- Rechnung unabhaengig nachrechnen ----------
// Wandelt "480 - (480 × 15 ÷ 100)" in einen Wert um. Erlaubt nur Zahlen und Rechenzeichen.
function rechne(ausdruck) {
  let s = String(ausdruck)
    .replace(/€|%/g, "")
    .replace(/\s/g, "")
    .replace(/×|·|\*/g, "*")
    .replace(/÷|:/g, "/")
    .replace(/−|–/g, "-");
  // deutsche Zahlen: 1.234,5 oder 12,5
  s = s.replace(/(\d)\.(\d{3})(?!\d)/g, "$1$2").replace(/,/g, ".");
  if (!s || !/^[0-9+\-*/().]+$/.test(s)) return NaN;
  try {
    const wert = Function(`"use strict"; return (${s});`)();
    return typeof wert === "number" && Number.isFinite(wert) ? wert : NaN;
  } catch (e) {
    return NaN;
  }
}
function zahlAusText(t) {
  const w = rechne(String(t).replace(/[^\d,.\-+]/g, ""));
  return w;
}
const gleich = (a, b) => Math.abs(a - b) < 0.011;

// ---------- 1. Dateien und Quelltext ----------
function pruefeDateien() {
  bereich("1. Dateien und Quelltext");
  if (!pruefe(fs.existsSync(HTML_FILE), "web/index.html gefunden", "web/index.html fehlt")) return null;
  const html = fs.readFileSync(HTML_FILE, "utf8");

  // Platzhalter
  const platzhalter = html.match(/TODO|FIXME|Lorem ipsum|Kommt bald|kommt bald|XXX/g);
  pruefe(!platzhalter, "Keine Platzhalter (TODO, Kommt bald …)", "Platzhalter im Code gefunden", platzhalter && [...new Set(platzhalter)].join(", "));

  // [hidden]-Regel
  if (/\bhidden\b/.test(html)) {
    pruefe(/\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important/.test(html),
      "CSS-Regel [hidden]{display:none!important} vorhanden",
      "Es fehlt [hidden]{display:none!important} im CSS (versteckte Elemente koennten sichtbar bleiben)");
  }

  // fetch ohne location.origin
  const fetches = [...html.matchAll(/fetch\(\s*([^)]*)\)/g)].map((m) => m[1]);
  const schlecht = fetches.filter((f) => /^["'`]\//.test(f.trim()));
  pruefe(schlecht.length === 0, "fetch nutzt keine reinen Pfade", "fetch('/api/...') ohne location.origin (Fehler bei Login in der URL)", schlecht.join("\n"));
  const apiPostCode = html.match(/async function apiPost[\s\S]{0,300}/);
  if (apiPostCode && !/location\.origin/.test(apiPostCode[0])) {
    warnung("apiPost nutzt location.origin nicht", "Bei Adressen mit name:passwort@ schlaegt fetch fehl.");
  }

  // Skript-Syntax
  const skripte = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  skripte.forEach((code, i) => {
    try {
      new Function(code);
      ok(`Skript ${i + 1}: keine Syntaxfehler`);
    } catch (e) {
      fehler(`Skript ${i + 1}: Syntaxfehler`, e.message);
    }
  });

  // doppelte IDs und getElementById auf fehlende IDs
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const doppelt = ids.filter((id, i) => ids.indexOf(id) !== i);
  pruefe(doppelt.length === 0, "Keine doppelten IDs", "Doppelte IDs", [...new Set(doppelt)].join(", "));
  const benutzt = [...html.matchAll(/getElementById\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]);
  const fehlend = [...new Set(benutzt)].filter((id) => !ids.includes(id));
  pruefe(fehlend.length === 0, "Alle per getElementById benutzten Elemente existieren", "JavaScript sucht Elemente, die es nicht gibt", fehlend.join(", "));

  // Server
  if (fs.existsSync(SERVER_FILE)) {
    const server = fs.readFileSync(SERVER_FILE, "utf8");
    pruefe(/\/api\/health/.test(server), "Route /api/health vorhanden", "Route /api/health fehlt im Backend (der Kurs-Check braucht sie)");
    pruefe(/8000/.test(server) && /0\.0\.0\.0/.test(server), "Backend nutzt Port 8000 und Host 0.0.0.0", "Backend muss auf Port 8000 und 0.0.0.0 laufen");
  } else {
    warnung("server.js nicht gefunden (nur ok, wenn die App kein Backend braucht)");
  }
  return html;
}

// ---------- 2. Seite im unsichtbaren Browser starten ----------
function starteSeite(html) {
  const laufzeitFehler = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => laufzeitFehler.push(e.detail ? String(e.detail.stack || e.detail) : e.message));
  vc.on("error", (...a) => laufzeitFehler.push("console.error: " + a.join(" ")));

  const dom = new JSDOM(html, {
    url: "http://localhost:8000/",
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      window.HTMLElement.prototype.scrollIntoView = function () {};
      window.fetch = () => Promise.reject(new Error("Netzwerk im Test abgeschaltet"));
      window.alert = () => {};
    },
  });
  return { dom, window: dom.window, laufzeitFehler };
}

// ---------- 3. Aufgaben fachlich pruefen ----------
function pruefeAufgaben(window) {
  bereich("2. Aufgaben: Inhalt und Ergebnisse");
  let tasks;
  try {
    tasks = window.eval("tasks");
  } catch (e) {
    fehler("Die Aufgabenliste `tasks` wurde nicht gefunden", e.message);
    return null;
  }
  if (!pruefe(Array.isArray(tasks) && tasks.length > 0, `${tasks.length} Aufgaben geladen`, "Keine Aufgaben vorhanden")) return null;

  // Anzahl pro Thema
  const proThema = {};
  tasks.forEach((t) => (proThema[t.topic] = (proThema[t.topic] || 0) + 1));
  for (const [thema, n] of Object.entries(proThema)) {
    pruefe(n >= MIN_AUFGABEN_PRO_THEMA, `${thema}: ${n} Aufgaben`, `${thema}: nur ${n} Aufgaben (mindestens ${MIN_AUFGABEN_PRO_THEMA} sollen es sein)`);
  }

  const fragen = new Set();
  let nichtPruefbar = 0;
  let falsch = 0;
  let kaputt = 0;
  const probleme = [];

  tasks.forEach((t, i) => {
    const name = `#${i + 1} [${t.topic}] "${kurz(t.frage)}"`;
    // Felder vorhanden und sauber
    for (const feld of ["frage", "tip", "rechenweg", "erklaerung"]) {
      const wert = t[feld];
      if (typeof wert !== "string" || wert.trim() === "") {
        kaputt++;
        probleme.push(`${name}: Feld "${feld}" ist leer`);
      } else if (/undefined|NaN|\[object|null/.test(wert)) {
        kaputt++;
        probleme.push(`${name}: Feld "${feld}" enthaelt Muell (${kurz(wert, 60)})`);
      }
    }
    // Erklaerung und Tipp muessen echte Saetze sein, nicht nur ein Wort wie "leicht"
    for (const feld of ["erklaerung", "tip"]) {
      const wert = typeof t[feld] === "string" ? t[feld].trim() : "";
      if (wert !== "" && (wert.length < 20 || !wert.includes(" "))) {
        kaputt++;
        probleme.push(`${name}: Feld "${feld}" ist zu kurz, um zu helfen ("${wert}")`);
      }
    }
    // Stufe muss gueltig sein, wenn es Stufen gibt
    if (t.level !== undefined && !["leicht", "mittel", "schwer"].includes(t.level)) {
      kaputt++;
      probleme.push(`${name}: unbekannte Stufe "${t.level}"`);
    }
    if (typeof t.antwort !== "number" || !Number.isFinite(t.antwort)) {
      kaputt++;
      probleme.push(`${name}: Antwort ist keine gueltige Zahl (${t.antwort})`);
      return;
    }
    if (fragen.has(t.frage)) probleme.push(`${name}: Frage doppelt`);
    fragen.add(t.frage);

    // Rechenweg nachrechnen: "links = rechts"
    const teile = String(t.rechenweg).split(" = ");
    const rechts = teile.length > 1 ? zahlAusText(teile[teile.length - 1]) : NaN;
    const links = rechne(teile[0]);
    let geprueft = false;
    if (!Number.isNaN(links)) {
      geprueft = true;
      if (!gleich(links, t.antwort)) {
        falsch++;
        probleme.push(`${name}: Rechenweg "${kurz(t.rechenweg, 80)}" ergibt ${links}, gespeichert ist aber ${t.antwort}`);
      }
    }
    if (!Number.isNaN(rechts)) {
      geprueft = true;
      if (!gleich(rechts, t.antwort)) {
        falsch++;
        probleme.push(`${name}: Rechenweg endet mit ${rechts}, gespeichert ist aber ${t.antwort}`);
      }
    }
    if (!geprueft) nichtPruefbar++;

    // Bei Grundrechenarten die Frage selbst nachrechnen ("120 + 83")
    if (t.topic === "Grundrechenarten") {
      const q = rechne(t.frage);
      if (!Number.isNaN(q) && !gleich(q, t.antwort)) {
        falsch++;
        probleme.push(`${name}: Frage ergibt ${q}, gespeichert ist aber ${t.antwort}`);
      }
    }
    // Prozentaufgaben: "p % von g" nachrechnen
    const m = t.frage.match(/^(\d+(?:,\d+)?) % von (\d+(?:,\d+)?)/);
    if (m) {
      const soll = (rechne(m[1]) * rechne(m[2])) / 100;
      if (!gleich(soll, t.antwort)) {
        falsch++;
        probleme.push(`${name}: ${m[1]} % von ${m[2]} = ${soll}, gespeichert ist aber ${t.antwort}`);
      }
    }
  });

  pruefe(kaputt === 0, "Alle Felder (Frage, Antwort, Tipp, Rechenweg, Erklaerung) sind gefuellt", `${kaputt} Aufgabe(n) mit leeren oder kaputten Feldern`);
  pruefe(falsch === 0, "Alle nachrechenbaren Ergebnisse stimmen", `${falsch} Ergebnis(se) stimmen nicht mit dem Rechenweg ueberein`);
  probleme.forEach((p) => console.log(`         - ${p}`));
  if (probleme.length && kaputt === 0 && falsch === 0) warnung("Weitere Auffaelligkeiten", "(siehe oben)");
  if (nichtPruefbar > 0) {
    warnung(`${nichtPruefbar} Aufgabe(n) konnten nicht automatisch nachgerechnet werden`, "Bitte diese beim Durchspielen selbst pruefen (z. B. Textaufgaben mit Worten im Rechenweg).");
  }
  return tasks;
}

// ---------- 4. Antwort-Funktionen ----------
function pruefeFunktionen(window, tasks) {
  bereich("3. Funktionen: Antworten lesen und Auswahl-Antworten");

  const parse = (s) => window.eval(`parseAnswer(${JSON.stringify(s)})`);
  const faelle = [
    ["12,5", 12.5], ["12.5", 12.5], [" 12,5 ", 12.5], ["12,5 €", 12.5], ["15 %", 15], ["+2", 2], ["0", 0], ["-3", -3], ["  42", 42],
  ];
  faelle.forEach(([eingabe, soll]) => {
    let ist;
    try { ist = parse(eingabe); } catch (e) { ist = `Fehler: ${e.message}`; }
    pruefe(ist === soll, `Eingabe "${eingabe}" wird als ${soll} gelesen`, `Eingabe "${eingabe}" wird falsch gelesen`, `erwartet ${soll}, bekommen ${ist}`);
  });
  ["", "abc", "   "].forEach((eingabe) => {
    let ist;
    try { ist = parse(eingabe); } catch (e) { ist = `Fehler: ${e.message}`; }
    pruefe(Number.isNaN(ist), `Ungueltige Eingabe "${eingabe}" wird abgelehnt`, `Ungueltige Eingabe "${eingabe}" wird nicht abgelehnt`, `bekommen ${ist}`);
  });

  // Vier Antworten: richtig genau einmal, 4 verschiedene, Position wechselt
  let probleme = 0;
  const positionen = [0, 0, 0, 0];
  let durchlaeufe = 0;
  tasks.forEach((t) => {
    for (let r = 0; r < 5; r++) {
      let c;
      try { c = window.eval(`makeChoices(${JSON.stringify(t)})`); } catch (e) { fehler(`makeChoices stuerzt ab bei "${kurz(t.frage)}"`, e.message); return; }
      durchlaeufe++;
      const richtig = c.filter((x) => gleich(x, t.antwort));
      const einzigartig = new Set(c.map((x) => Math.round(x * 100))).size;
      if (c.length !== 4 || richtig.length !== 1 || einzigartig !== 4 || c.some((x) => !(x > 0) || !Number.isFinite(x))) {
        if (probleme++ < 5) console.log(`         - "${kurz(t.frage)}": Auswahl ${JSON.stringify(c)}, richtig ${t.antwort}`);
      }
      const pos = c.findIndex((x) => gleich(x, t.antwort));
      if (pos >= 0) positionen[pos]++;
    }
  });
  pruefe(probleme === 0, `Vier Antworten sind immer 4 verschiedene Zahlen mit genau einer richtigen (${durchlaeufe} Tests)`, `${probleme} fehlerhafte Antwortauswahl(en)`);
  const anteile = positionen.map((n) => n / durchlaeufe);
  const zuSelten = anteile.some((a) => a < 0.1);
  pruefe(!zuSelten, `Richtige Antwort wandert durch alle Positionen (${anteile.map((a) => Math.round(a * 100) + " %").join(" / ")})`, "Die richtige Antwort steht fast immer an derselben Stelle", anteile.map((a) => Math.round(a * 100) + " %").join(" / "));

  // Mischen
  const reihenfolgen = new Set();
  for (let i = 0; i < 20; i++) reihenfolgen.add(window.eval(`shuffle([1,2,3,4,5,6,7,8]).join()`));
  pruefe(reihenfolgen.size > 5, "shuffle mischt wirklich", "shuffle liefert fast immer dieselbe Reihenfolge");

  // fmt
  const fmtFaelle = [[12.5, "12,5"], [480, "480"], [0.1 + 0.2, "0,3"], [1.005, "1"], [2.5, "2,5"]];
  fmtFaelle.forEach(([n, soll]) => {
    const ist = window.eval(`fmt(${n})`);
    pruefe(ist === soll || (n === 1.005 && (ist === "1" || ist === "1,01")), `fmt(${n}) = "${ist}"`, `fmt(${n}) liefert "${ist}", erwartet "${soll}"`);
  });
}

// ---------- 5. Die App wirklich durchklicken ----------
function klickeDurch(window, tasks) {
  bereich("4. App durchklicken (wie ein Schueler)");
  const doc = window.document;
  const $ = (id) => doc.getElementById(id);
  const el = ["start-btn", "start-screen", "quiz-screen", "answer", "answer-form", "check", "choices", "feedback", "feedback-text", "next", "tip-btn", "tip-text", "solution-btn", "solution", "explain-box", "question", "back-btn"];
  const fehlt = el.filter((id) => !$(id));
  if (!pruefe(fehlt.length === 0, "Alle wichtigen Bedienelemente sind da", "Bedienelemente fehlen", fehlt.join(", "))) return;

  const sichtbar = (id) => !$(id).hidden;
  const wahrheit = () => window.eval("currentTask");
  const eintippen = (text) => {
    $("answer").disabled = false;
    $("answer").value = text;
    $("answer-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  };
  const feedbackTyp = () => ($("feedback").className.includes("success") ? "richtig" : $("feedback").className.includes("error") ? "falsch" : "keins");

  // Start
  pruefe(sichtbar("start-screen") && !sichtbar("quiz-screen"), "Beim Start ist nur die Startseite sichtbar", "Beim Start sind Start- und Aufgabenseite gleichzeitig (un)sichtbar");
  $("start-btn").click();
  pruefe(!sichtbar("start-screen") && sichtbar("quiz-screen"), "Nach „Start“ erscheint die Aufgabe", "Nach „Start“ wechselt die Seite nicht");
  pruefe($("question").textContent.trim() !== "" && !/wird geladen/.test($("question").textContent), "Eine Aufgabe wird angezeigt", "Es wird keine Aufgabe angezeigt", $("question").textContent);
  pruefe(sichtbar("feedback") === false, "Am Anfang gibt es noch kein Feedback", "Feedback ist schon vor der Antwort sichtbar");

  // Falsche Antwort
  let t = wahrheit();
  eintippen(String(t.antwort + 7).replace(".", ","));
  pruefe(feedbackTyp() === "falsch", "Falsche Antwort wird als falsch erkannt", "Falsche Antwort wird NICHT als falsch erkannt", $("feedback-text").textContent);
  pruefe(sichtbar("explain-box") && $("explain-text").textContent.trim().length > 10, "Bei falsch erscheint eine Erklaerung", "Bei falsch fehlt die Erklaerung");
  pruefe(sichtbar("tip-btn") && !sichtbar("tip-box"), "Tipp ist erst nach Klick sichtbar", "Tipp-Button/Tipp-Box verhalten sich falsch");
  $("tip-btn").click();
  pruefe(sichtbar("tip-box") && $("tip-text").textContent.trim().length > 5, "Nach Klick auf „Tipp“ erscheint der Tipp", "Tipp erscheint nicht");
  pruefe(sichtbar("next"), "„Nächste Aufgabe“ ist nach einer Antwort da", "Nach einer Antwort gibt es keinen Weiter-Button");

  // Fehler-Wiederholung gespeichert?
  try {
    const roh = window.localStorage.getItem("mathe-fehler-wiederholung");
    const liste = roh ? JSON.parse(roh) : [];
    pruefe(liste.some((e) => e.frage === t.frage), "Falsch beantwortete Aufgabe wird fuer die Wiederholung gemerkt", "Falsche Aufgabe wird nicht gemerkt");
  } catch (e) {
    warnung("Fehler-Speicher konnte nicht geprueft werden", e.message);
  }

  // Richtig (mehrere Schreibweisen) fuer viele Aufgaben
  $("next").click();
  let richtigErkannt = 0, versucht = 0, fehlerListe = [];
  const schreibweisen = [(a) => String(a).replace(".", ","), (a) => String(a), (a) => ` ${String(a).replace(".", ",")} `];
  for (let i = 0; i < 60; i++) {
    t = wahrheit();
    versucht++;
    eintippen(schreibweisen[i % 3](t.antwort));
    if (feedbackTyp() === "richtig") richtigErkannt++;
    else fehlerListe.push(`"${kurz(t.frage)}" mit Antwort ${t.antwort}`);
    $("next").click();
  }
  pruefe(richtigErkannt === versucht, `Richtige Antworten werden erkannt (${richtigErkannt} von ${versucht}, mit , . und Leerzeichen)`, `${versucht - richtigErkannt} richtige Antwort(en) wurden als falsch gewertet`, fehlerListe.slice(0, 5).join("\n"));

  // Auswahl-Modus durchklicken
  const modusBtn = doc.querySelector('[data-mode="choices"]');
  if (modusBtn) {
    modusBtn.click();
    let ok1 = 0, tot = 0, bad = [];
    for (let i = 0; i < 40; i++) {
      t = wahrheit();
      const knoepfe = [...$("choices").querySelectorAll("button")];
      if (knoepfe.length !== 4) { bad.push(`"${kurz(t.frage)}": ${knoepfe.length} Knoepfe`); $("next").click(); continue; }
      // erst einen falschen Knopf (soll falsch sein), danach naechste Aufgabe, dann den richtigen
      const richtigKnopf = knoepfe.find((b) => b.textContent === window.eval(`fmt(${t.antwort})`));
      tot++;
      if (!richtigKnopf) { bad.push(`"${kurz(t.frage)}": richtige Zahl ${t.antwort} fehlt in den Knoepfen`); $("next").click(); continue; }
      richtigKnopf.click();
      if (feedbackTyp() === "richtig") ok1++; else bad.push(`"${kurz(t.frage)}": richtiger Knopf gilt als falsch`);
      $("next").click();
    }
    pruefe(bad.length === 0 && ok1 === tot, `Klick auf die richtige Auswahl zaehlt als richtig (${ok1} von ${tot})`, "Probleme im Auswahl-Modus", bad.slice(0, 5).join("\n"));

    // falscher Knopf
    t = wahrheit();
    const knoepfe = [...$("choices").querySelectorAll("button")];
    const falscher = knoepfe.find((b) => b.textContent !== window.eval(`fmt(${t.antwort})`));
    if (falscher) {
      falscher.click();
      pruefe(feedbackTyp() === "falsch", "Falscher Knopf zaehlt als falsch", "Falscher Knopf wird als richtig gewertet");
    }
    $("next").click();
    doc.querySelector('[data-mode="input"]')?.click();
  } else {
    warnung("Kein Auswahl-Modus gefunden (Knopf mit data-mode=\"choices\")");
  }

  // Formel anzeigen
  t = wahrheit();
  $("solution-btn").click();
  pruefe(sichtbar("solution") && $("solution-text").textContent.trim() !== "", "„Formel/Rechenweg anzeigen“ zeigt etwas an", "„Formel/Rechenweg anzeigen“ zeigt nichts");

  // Zurueck zur Startseite
  $("back-btn").click();
  pruefe(sichtbar("start-screen") && !sichtbar("quiz-screen"), "„Zur Startseite“ funktioniert", "„Zur Startseite“ funktioniert nicht");

  // Kein Thema gewaehlt
  const themen = [...doc.querySelectorAll("#topic-list button, #topic-list input")];
  if (themen.length) {
    const startTopics = window.eval("selectedTopics.size");
    window.eval("selectedTopics.clear()");
    $("start-btn").click();
    pruefe(!sichtbar("quiz-screen"), "Ohne Thema startet keine Aufgabe", "Ohne gewaehltes Thema startet trotzdem eine Aufgabe");
    window.eval(`topicOrder.forEach(t => selectedTopics.add(t))`);
    pruefe(startTopics > 0, `${startTopics} Themen sind beim Start ausgewaehlt`, "Beim Start ist kein Thema ausgewaehlt");
  }

  // Jedes Thema einzeln: kommt wirklich nur dieses Thema?
  const alleThemen = window.eval("topicOrder");
  alleThemen.forEach((thema) => {
    window.eval(`selectedTopics.clear(); selectedTopics.add(${JSON.stringify(thema)});`);
    $("start-btn").click();
    let fremd = 0;
    for (let i = 0; i < 25; i++) {
      if (wahrheit().topic !== thema) fremd++;
      eintippen(String(wahrheit().antwort));
      $("next").click();
    }
    pruefe(fremd === 0, `Thema „${thema}“: nur passende Aufgaben`, `Thema „${thema}“: ${fremd} Aufgaben aus anderen Themen`);
    $("back-btn").click();
  });
  window.eval(`topicOrder.forEach(t => selectedTopics.add(t))`);
}

// ---------- 5b. Automatische Schwierigkeit ----------
function pruefeStufen(window, tasks) {
  bereich("4b. Automatische Schwierigkeit (leicht / mittel / schwer)");
  const doc = window.document;
  const $ = (id) => doc.getElementById(id);
  let vorhanden = false;
  try { vorhanden = window.eval("typeof aktiveStufe === 'string' && typeof werteFuerStufe === 'function'"); } catch (e) { /* fehlt */ }
  if (!vorhanden || !$("level-badge")) {
    warnung("Keine automatische Schwierigkeit gefunden (aktiveStufe / level-badge)");
    return;
  }

  // Jedes Thema braucht Aufgaben in jeder Stufe
  const themen = window.eval("topicOrder");
  themen.forEach((thema) => {
    const n = { leicht: 0, mittel: 0, schwer: 0 };
    tasks.filter((t) => t.topic === thema).forEach((t) => (n[t.level] = (n[t.level] || 0) + 1));
    pruefe(n.leicht >= 3 && n.mittel >= 3 && n.schwer >= 3,
      `${thema}: ${n.leicht} leicht / ${n.mittel} mittel / ${n.schwer} schwer`,
      `${thema}: zu wenige Aufgaben in einer Stufe (${n.leicht} leicht / ${n.mittel} mittel / ${n.schwer} schwer)`);
  });

  const stufe = () => window.eval("aktiveStufe");
  const schild = () => $("level-badge").textContent;
  const aufgabe = () => window.eval("currentTask");
  const eintippen = (text) => {
    $("answer").disabled = false;
    $("answer").value = text;
    $("answer-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  };
  const richtig = () => { eintippen(String(aufgabe().antwort)); const txt = $("feedback-text").textContent; $("next").click(); return txt; };
  const falsch = () => { eintippen(String(aufgabe().antwort + 7)); const txt = $("feedback-text").textContent; $("next").click(); return txt; };
  const setze = (st, thema) => {
    $("back-btn").click();
    window.localStorage.clear();
    window.eval(`fehlerQueue = []; selectedTopics.clear(); ${JSON.stringify(thema ? [thema] : themen)}.forEach(t => selectedTopics.add(t)); aktiveStufe = ${JSON.stringify(st)}; letzteErgebnisse = [];`);
    $("start-btn").click();
  };
  // Stimmt die Stufe der Aufgabe (ausser bei Wiederholungen von Fehlern)?
  let falscheStufe = 0;
  const pruefeAufgabenStufe = () => { if (window.eval("currentRetryKey") === "" && aufgabe().level !== stufe()) falscheStufe++; };

  setze("mittel");
  pruefe(!$("level-badge").hidden && /Mittel/.test(schild()), `Stufe wird angezeigt („${schild()}“)`, "Die aktive Stufe wird nicht angezeigt", schild());
  pruefeAufgabenStufe();

  richtig(); richtig();
  pruefe(stufe() === "mittel", "Nach 2 richtigen Aufgaben bleibt die Stufe noch gleich", "Stufe steigt zu frueh", stufe());
  const meldungHoch = richtig();
  pruefe(stufe() === "schwer" && /Schwer/.test(schild()), "Nach 3 richtigen Aufgaben hintereinander steigt die Stufe auf Schwer", "Stufe steigt nicht nach 3 richtigen Aufgaben", `${stufe()} / ${schild()}`);
  pruefe(/Schwer/.test(meldungHoch), "Der Aufstieg wird im Feedback angesagt", "Der Aufstieg wird nicht angesagt", meldungHoch);
  for (let i = 0; i < 8; i++) { pruefeAufgabenStufe(); richtig(); }
  pruefe(stufe() === "schwer", "Schwer ist die hoechste Stufe", "Stufe laeuft ueber Schwer hinaus", stufe());

  setze("schwer");
  falsch();
  pruefe(stufe() === "schwer", "Ein einzelner Fehler senkt die Stufe noch nicht", "Stufe sinkt schon nach einem Fehler", stufe());
  const meldungRunter = falsch();
  pruefe(stufe() === "mittel" && /Mittel/.test(schild()), "Nach 2 Fehlern sinkt die Stufe auf Mittel", "Stufe sinkt nicht nach 2 Fehlern", `${stufe()} / ${schild()}`);
  pruefe(/Mittel/.test(meldungRunter), "Der Abstieg wird im Feedback angesagt", "Der Abstieg wird nicht angesagt", meldungRunter);
  pruefeAufgabenStufe();
  falsch(); richtig(); falsch();
  pruefe(stufe() === "leicht", "2 Fehler in 3 Aufgaben senken die Stufe auf Leicht", "Stufe sinkt nicht bei 2 Fehlern in 3 Aufgaben", stufe());
  for (let i = 0; i < 4; i++) falsch();
  pruefe(stufe() === "leicht", "Leicht ist die niedrigste Stufe", "Stufe laeuft unter Leicht hinaus", stufe());

  // Mehrere falsche Versuche bei derselben Aufgabe zaehlen nur einmal
  setze("mittel");
  const t = aufgabe();
  eintippen(String(t.antwort + 7)); eintippen(String(t.antwort + 8)); eintippen(String(t.antwort + 9));
  pruefe(stufe() === "mittel", "Mehrere falsche Versuche bei einer Aufgabe zaehlen nur als ein Fehler", "Mehrere Versuche bei einer Aufgabe senken die Stufe", stufe());
  // erst falsch, dann verbessert: zaehlt nicht als richtig
  eintippen(String(t.antwort)); $("next").click();
  richtig(); richtig();
  pruefe(stufe() === "mittel", "Eine verbesserte Antwort zaehlt nicht als „sofort richtig“", "Verbesserte Antworten lassen die Stufe steigen", stufe());

  // Aufgaben passen zur Stufe, auch mit nur einem Thema
  themen.forEach((thema) => {
    ["leicht", "mittel", "schwer"].forEach((st) => {
      setze(st, thema);
      for (let i = 0; i < 6; i++) {
        pruefeAufgabenStufe();
        if (aufgabe().topic !== thema) falscheStufe++;
        window.eval("letzteErgebnisse = []"); // Stufe fuer diesen Test festhalten
        richtig();
      }
    });
  });
  pruefe(falscheStufe === 0, "Die Aufgaben passen immer zur aktiven Stufe und zum Thema", `${falscheStufe} Aufgabe(n) passten nicht zur aktiven Stufe oder zum Thema`);

  // ----- Stufe selbst einstellen -----
  const wahl = (st) => doc.querySelector(`#stufen-wahl [data-stufe="${st}"]`);
  if (!wahl("auto") || !wahl("leicht") || !wahl("mittel") || !wahl("schwer")) {
    fehler("Auswahl der Schwierigkeit auf der Startseite fehlt (Automatisch/Leicht/Mittel/Schwer)");
  } else {
    let festFalsch = 0;
    ["leicht", "mittel", "schwer"].forEach((st) => {
      setze("mittel");
      $("back-btn").click();
      wahl(st).click();
      $("start-btn").click();
      if (stufe() !== st || !schild().toLowerCase().includes(st)) festFalsch++;
      for (let i = 0; i < 5; i++) { if (window.eval("currentRetryKey") === "" && aufgabe().level !== st) festFalsch++; richtig(); }
      if (stufe() !== st) festFalsch++;
      window.eval("fehlerQueue = []");
      for (let i = 0; i < 4; i++) { falsch(); window.eval("fehlerQueue = []; builtinSeitFehler = 0"); }
      if (stufe() !== st) festFalsch++;
    });
    pruefe(festFalsch === 0, "Feste Stufe: Aufgaben und Anzeige bleiben auf der gewaehlten Stufe (auch nach 5x richtig und 4x falsch)", `Feste Stufe wird nicht eingehalten (${festFalsch} Abweichungen)`);
    $("back-btn").click();
    wahl("auto").click();
    $("start-btn").click();
    const vorher = stufe();
    richtig(); richtig(); richtig();
    pruefe(stufe() !== vorher || vorher === "schwer", "Nach Rueckwechsel auf „Automatisch“ passt sich die Stufe wieder an", "„Automatisch“ funktioniert nach fester Stufe nicht mehr", `${vorher} -> ${stufe()}`);
  }

  setze("mittel");
  $("back-btn").click();
}

// ---------- 5c. KI-Aufgaben: Stufe nur selbst gewaehlt ----------
async function pruefeKiStufe(window) {
  bereich("4c. KI-Aufgaben: 5 pro Runde, Schwierigkeit selbst waehlen");
  const doc = window.document;
  const $ = (id) => doc.getElementById(id);
  const kiWahl = (st) => doc.querySelector(`#ki-stufen-wahl [data-stufe="${st}"]`);
  if (!$("ki-topic") || !$("ki-start-btn")) { warnung("Kein KI-Modus gefunden"); return; }
  if (!pruefe(kiWahl("leicht") && kiWahl("mittel") && kiWahl("schwer"), "KI-Bereich hat die Auswahl Leicht/Mittel/Schwer", "Im KI-Bereich fehlt die Auswahl der Schwierigkeit")) return;
  pruefe(!kiWahl("auto"), "KI-Bereich hat kein „Automatisch“", "KI-Bereich bietet „Automatisch“ an (soll nur selbst waehlbar sein)");

  // Netzwerk nachstellen: merken, was die Seite an den Server schickt
  const gesendet = [];
  const altesFetch = window.fetch;
  window.fetch = (url, opt) => {
    const body = JSON.parse(opt.body);
    gesendet.push({ url: String(url), body });
    const nr = gesendet.length;
    const daten = String(url).includes("/erstellen")
      ? { thema: body.thema, stufe: body.stufe, quelle: "Pi", aufgaben: Array.from({ length: body.anzahl || 1 }, (_, i) => ({ frage: `Testfrage ${nr}-${i + 1}`, musterAntwort: "5", hinweis: "Tipp", erklaerung: "Weg", thema: body.thema, stufe: body.stufe, quelle: "Pi" })) }
      : { richtig: body.nutzerAntwort === "5", feedback: "ok" };
    return Promise.resolve({ ok: true, json: () => Promise.resolve(daten) });
  };
  const warte = () => new Promise((r) => setTimeout(r, 20));

  try {
    window.eval(`fehlerQueue = []`);
    $("ki-topic").value = "Pythagoras";
    kiWahl("schwer").click();
    $("ki-start-btn").click();
    await warte();
    const erste = gesendet.find((g) => g.url.includes("/erstellen"));
    pruefe(erste && erste.body.stufe === "schwer", "Gewaehlte Stufe „schwer“ wird an den Server geschickt", "Die gewaehlte Stufe wird nicht an den Server geschickt", JSON.stringify(erste && erste.body));
    pruefe(!$("level-badge").hidden && /Schwer/.test($("level-badge").textContent), `Stufe wird bei der KI-Aufgabe angezeigt („${$("level-badge").textContent}“)`, "Stufe wird bei der KI-Aufgabe nicht angezeigt");


    const ersteBody = erste ? erste.body : {};
    pruefe(ersteBody.anzahl === 5, "Die Seite bestellt 5 Aufgaben auf einmal", "Die Seite bestellt nicht 5 Aufgaben", JSON.stringify(ersteBody));

    // Eine Runde: 3x richtig, 2x falsch
    const erstellt = () => gesendet.filter((g) => g.url.includes("/erstellen"));
    const gezeigt = [];
    const labels = [];
    for (let i = 0; i < 5; i++) {
      gezeigt.push($("question").textContent);
      labels.push($("task-label").textContent);
      $("answer").disabled = false;
      $("answer").value = i < 3 ? "5" : "99";
      $("answer-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
      await warte();
      $("next").click();
      await warte();
    }
    pruefe(new Set(gezeigt).size === 5 && gezeigt.every((f) => /Testfrage/.test(f)), "Es kommen 5 verschiedene KI-Aufgaben nacheinander", "Es kommen nicht 5 verschiedene KI-Aufgaben", gezeigt.join(" | "));
    pruefe(labels[0] === "Aufgabe 1 von 5" && labels[4] === "Aufgabe 5 von 5", "Anzeige „Aufgabe 1 von 5“ bis „Aufgabe 5 von 5“", "Die Zaehlung der Aufgaben stimmt nicht", labels.join(" | "));
    pruefe(erstellt().length === 1, "Fuer die 5 Aufgaben wird Pi nur einmal gefragt", `Pi wurde ${erstellt().length}x gefragt`);
    pruefe(/3 von 5/.test($("question").textContent), `Ehrliche Auswertung („${$("question").textContent}“)`, "Auswertung stimmt nicht (3 richtig, 2 falsch erwartet)", $("question").textContent);
    pruefe(/2 Aufgaben waren falsch/.test($("feedback-text").textContent), "Auswertung nennt die 2 falschen Aufgaben", "Auswertung verschweigt die Fehler", $("feedback-text").textContent);
    $("answer").value = "5";
    $("answer-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    await warte();
    pruefe(/3 von 5/.test($("question").textContent) && gesendet.filter((g) => g.url.includes("/pruefen")).length === 5, "In der Auswertung kann nichts mehr beantwortet werden", "In der Auswertung wird noch eine Antwort gewertet");

    $("next").click();
    await warte();
    const zweite = erstellt()[1];
    pruefe(zweite && Array.isArray(zweite.body.vermeiden) && gezeigt.every((f) => zweite.body.vermeiden.includes(f)), "Neue Runde: die alten Aufgaben werden Pi als „nicht nochmal“ mitgegeben", "Neue Runde schickt die alten Aufgaben nicht mit", JSON.stringify(zweite && zweite.body));
    pruefe(/Testfrage/.test($("question").textContent) && !gezeigt.includes($("question").textContent), "Die neue Runde beginnt mit einer neuen Aufgabe", "Die neue Runde wiederholt eine alte Aufgabe", $("question").textContent);

    // Falsche Aufgaben kommen in der naechsten Runde nochmal
    let wiederholt = false;
    for (let i = 0; i < 5; i++) {
      if (gezeigt.slice(3).includes($("question").textContent)) wiederholt = true;
      $("answer").disabled = false;
      $("answer").value = "5";
      $("answer-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
      await warte();
      $("next").click();
      await warte();
    }
    pruefe(wiederholt, "Eine falsch beantwortete KI-Aufgabe kommt spaeter nochmal", "Falsche KI-Aufgaben kommen nicht wieder");
    const stufenGesendet = [...new Set(erstellt().map((g) => g.body.stufe))];
    pruefe(stufenGesendet.length === 1 && stufenGesendet[0] === "schwer", "KI-Stufe bleibt fest, egal ob richtig oder falsch geantwortet wird", "KI-Stufe aendert sich von selbst", stufenGesendet.join(", "));

    $("back-btn").click();
    kiWahl("leicht").click();
    gesendet.length = 0;
    window.eval(`fehlerQueue = []`);
    $("ki-start-btn").click();
    await warte();
    pruefe(gesendet[0] && gesendet[0].body.stufe === "leicht" && /Leicht/.test($("level-badge").textContent), "Wechsel auf „leicht“ wirkt bei der naechsten KI-Aufgabe", "Wechsel der KI-Stufe wirkt nicht", JSON.stringify(gesendet[0] && gesendet[0].body));
    $("back-btn").click();
    kiWahl("mittel").click();
  } finally {
    window.fetch = altesFetch;
    window.localStorage.clear();
    window.eval(`fehlerQueue = []`);
  }
}

// ---------- 6. Optional: laufendes Backend ----------
function holeUrl(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 3000 }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });
    req.on("error", (e) => resolve({ fehler: e.message }));
    req.on("timeout", () => { req.destroy(); resolve({ fehler: "Zeitueberschreitung" }); });
  });
}
async function pruefeServer() {
  bereich("5. Backend (laeuft es auf Port 8000?)");
  const r = await holeUrl("http://127.0.0.1:8000/api/health");
  if (r.fehler) {
    fehler("Backend nicht erreichbar", `${r.fehler}. Starte es mit: cd ~/workspace && node server.js`);
    return;
  }
  pruefe(r.status === 200, "GET /api/health antwortet mit 200", `GET /api/health antwortet mit ${r.status}`, kurz(r.body, 200));
}

// ---------- Hauptprogramm ----------
(async () => {
  console.log("Mathe-Lern-App: automatische Pruefung");
  const html = pruefeDateien();
  if (html) {
    bereich("Seite starten");
    const { window, laufzeitFehler } = starteSeite(html);
    await new Promise((r) => setTimeout(r, 200));
    pruefe(laufzeitFehler.length === 0, "Seite startet ohne JavaScript-Fehler", "JavaScript-Fehler beim Start", laufzeitFehler.join("\n"));
    const tasks = pruefeAufgaben(window);
    if (tasks) {
      try { pruefeFunktionen(window, tasks); } catch (e) { fehler("Funktionstest abgebrochen", e.stack); }
      try { klickeDurch(window, tasks); } catch (e) { fehler("Durchklick-Test abgebrochen", e.stack); }
      try { pruefeStufen(window, tasks); } catch (e) { fehler("Stufen-Test abgebrochen", e.stack); }
      try { await pruefeKiStufe(window); } catch (e) { fehler("KI-Stufen-Test abgebrochen", e.stack); }
    }
    await new Promise((r) => setTimeout(r, 100));
    bereich("Fehler waehrend des Durchklickens");
    pruefe(laufzeitFehler.length === 0, "Kein JavaScript-Fehler beim Bedienen", `${laufzeitFehler.length} JavaScript-Fehler beim Bedienen`, [...new Set(laufzeitFehler)].slice(0, 5).join("\n"));
    window.close();
  }
  if (process.argv.includes("--server")) await pruefeServer();

  console.log("\n==============================");
  console.log(`Bestanden: ${ergebnisse.ok}   Fehler: ${ergebnisse.fehler.length}   Hinweise: ${ergebnisse.warnungen.length}`);
  if (ergebnisse.fehler.length) {
    console.log("\nDas muss repariert werden:");
    ergebnisse.fehler.forEach((f, i) => console.log(` ${i + 1}. [${f.bereich}] ${f.text}`));
    console.log("\nTipp: Gib diese Liste der KI mit dem Satz „Repariere diese Fehler der Reihe nach“.");
  } else {
    console.log("\nKeine Fehler gefunden. Spiel die App trotzdem einmal selbst komplett durch.");
  }
  process.exit(ergebnisse.fehler.length ? 1 : 0);
})();

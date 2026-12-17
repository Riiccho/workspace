// ===========================================================================
// Mein Heft: Hefteinträge (Foto oder Text) in eigenen Ordnern sammeln,
// von Pi lesen lassen, daraus 20–30 Aufgaben erstellen und üben.
// Dazu ein Notizblock pro Ordner.
// Die Daten liegen auf dem Server (heft-server.js), nicht im Browser.
// ===========================================================================
(function () {
  "use strict";

  const API = (pfad) => location.origin + "/api/heft" + pfad;
  const STUFEN_NAME = { leicht: "Leicht", mittel: "Mittel", schwer: "Schwer", gemischt: "Gemischt" };
  const COINS = { leicht: 1, mittel: 2, schwer: 5 };
  const MAX_FOTOS = 4;
  const MAX_SEITE = 1400; // Fotos werden vor dem Hochladen auf diese Größe verkleinert
  const MAX_FOTO_ZEICHEN = 650000; // so groß darf ein Foto beim Hochladen höchstens sein (der Kurs-Server nimmt nur ca. 1 MB pro Anfrage)

  // ---------------------------------------------------------------- Aussehen
  const stil = document.createElement("style");
  stil.textContent = `
    .heft-block { margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--line); }
    .heft-block h3 { margin: 0 0 10px; font-size: 1.1rem; }
    .heft-text { width: 100%; min-height: 120px; padding: 12px 14px; border: 2px solid var(--line); border-radius: 14px;
      font: inherit; font-size: 1rem; line-height: 1.5; color: var(--ink); background: var(--card); resize: vertical; }
    .heft-text:focus { outline: none; border-color: var(--accent); }
    .heft-notizen { min-height: 160px; background: var(--tip-bg); border-color: var(--tip-border); }
    .heft-zeile { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .heft-zeile input[type="text"] { flex: 1; min-width: 160px; }
    .heft-zeile .primary-btn { width: auto; padding: 0 18px; }
    .heft-blatt { padding: 12px 14px; margin-bottom: 10px; border: 2px solid var(--line); border-radius: 14px; }
    .heft-blatt-kopf { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
    .heft-blatt-titel { margin: 0; font-weight: 700; }
    .heft-blatt pre { margin: 10px 0 0; white-space: pre-wrap; font: inherit; line-height: 1.5; }
    .heft-fotos { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
    .heft-fotos img { width: 74px; height: 74px; object-fit: cover; border-radius: 8px; border: 1px solid var(--line); }
    .heft-fotos a { display: block; }
    .heft-klein { margin: 6px 0 0; color: var(--muted); font-size: 0.88rem; line-height: 1.45; }
    .heft-fehler { color: var(--error-ink); }
    .heft-aktionen { display: flex; gap: 16px; flex-wrap: wrap; }
    .heft-datei { font-size: 0.95rem; }
    #heft-frage { margin: 0 0 20px; font-size: clamp(1.25rem, 4vw, 1.7rem); line-height: 1.35; }
    .heft-liste-leer { color: var(--muted); }
  `;
  document.head.appendChild(stil);

  // ----------------------------------------------------------------- Aufbau
  const seite = document.createElement("section");
  seite.id = "heft-screen";
  seite.className = "card";
  seite.hidden = true;
  seite.innerHTML = `
    <div id="heft-uebersicht">
      <div class="quiz-top"><button type="button" class="text-btn back-btn" data-heft="schliessen">← Zurück</button></div>
      <p class="task-label">Mein Heft</p>
      <h2 class="start-title">Deine Ordner</h2>
      <p class="start-text">Fotografiere deine Hefteinträge oder tippe sie ab. Pi liest sie und macht daraus Übungsaufgaben. Sortiere die Blätter in Ordner, z. B. „Pythagoras“ oder „Klassenarbeit 2“.</p>
      <div id="heft-ordnerliste" class="topic-list"></div>
      <div class="heft-zeile">
        <label class="sr-only" for="heft-neuer-name">Name des neuen Ordners</label>
        <input id="heft-neuer-name" type="text" maxlength="60" placeholder="Name für neuen Ordner">
        <button id="heft-neuer-btn" type="button" class="primary-btn">Ordner erstellen</button>
      </div>
      <p id="heft-uebersicht-msg" class="heft-klein" role="status" aria-live="polite"></p>
    </div>

    <div id="heft-ordner" hidden>
      <div class="quiz-top"><button type="button" class="text-btn back-btn" data-heft="uebersicht">← Alle Ordner</button></div>
      <p class="task-label">Ordner</p>
      <h2 id="heft-ordner-name" class="start-title"></h2>
      <div class="heft-aktionen">
        <button id="heft-umbenennen" type="button" class="text-btn">Umbenennen</button>
        <button id="heft-ordner-loeschen" type="button" class="text-btn">Ordner löschen</button>
      </div>

      <div class="heft-block">
        <h3>Aufgaben aus diesem Ordner</h3>
        <p id="heft-aufgaben-info" class="heft-klein"></p>
        <p class="task-label">Schwierigkeit</p>
        <div id="heft-stufen" class="stufen-wahl" role="group" aria-label="Schwierigkeit"></div>
        <p class="task-label">Anzahl</p>
        <div id="heft-anzahl" class="stufen-wahl" role="group" aria-label="Anzahl der Aufgaben"></div>
        <button id="heft-erstellen" type="button" class="primary-btn">Neue Aufgaben erstellen</button>
        <p id="heft-erstellen-msg" class="heft-klein" role="status" aria-live="polite"></p>
        <div id="heft-ueben-bereich" hidden>
          <p class="task-label">Antwortart</p>
          <div id="heft-modus" class="stufen-wahl" role="group" aria-label="Antwortart">
            <button type="button" class="topic-btn stufe-btn" data-modus="schriftlich">Schriftlich</button>
            <button type="button" class="topic-btn stufe-btn" data-modus="auswahl">Multiple Choice</button>
          </div>
          <button id="heft-ueben" type="button" class="primary-btn">Üben starten</button>
        </div>
      </div>

      <div class="heft-block">
        <h3>Notizen</h3>
        <label class="sr-only" for="heft-notizen">Notizen zu diesem Ordner</label>
        <textarea id="heft-notizen" class="heft-text heft-notizen" placeholder="Platz für deine Notizen: Merksätze, Fragen an die Lehrkraft, was du noch üben willst …"></textarea>
        <p id="heft-notizen-msg" class="heft-klein" role="status" aria-live="polite"></p>
      </div>

      <div class="heft-block">
        <h3>Neuer Hefteintrag</h3>
        <p class="heft-klein">Bis zu ${MAX_FOTOS} Fotos von einer Heftseite und/oder Text. Pi liest alles und schreibt es sauber ab. Danach kannst du den Text prüfen und verbessern.</p>
        <label class="task-label" for="heft-datei">Fotos</label>
        <input id="heft-datei" class="heft-datei" type="file" accept="image/*" multiple>
        <div id="heft-vorschau" class="heft-fotos"></div>
        <label class="task-label" for="heft-eingabe" style="display:block;margin-top:14px">Oder Text eintippen / einfügen</label>
        <textarea id="heft-eingabe" class="heft-text" placeholder="z. B. Satz des Pythagoras: a² + b² = c² …"></textarea>
        <button id="heft-scannen" type="button" class="primary-btn" style="margin-top:10px">Mit Pi scannen</button>
        <p id="heft-scan-msg" class="heft-klein" role="status" aria-live="polite"></p>
        <div id="heft-scan-ergebnis" hidden>
          <p class="task-label">So hat Pi deinen Eintrag gelesen. Prüfe und verbessere den Text, bevor du speicherst.</p>
          <label class="sr-only" for="heft-scan-titel">Titel</label>
          <input id="heft-scan-titel" type="text" maxlength="80" placeholder="Titel">
          <label class="sr-only" for="heft-scan-text">Text</label>
          <textarea id="heft-scan-text" class="heft-text" style="margin-top:10px;min-height:200px"></textarea>
          <div class="heft-zeile" style="margin-top:10px">
            <button id="heft-speichern" type="button" class="primary-btn">Blatt in Ordner speichern</button>
            <button id="heft-verwerfen" type="button" class="text-btn">Verwerfen</button>
          </div>
        </div>
      </div>

      <div class="heft-block">
        <h3>Blätter in diesem Ordner</h3>
        <div id="heft-blaetter"></div>
      </div>
    </div>

    <div id="heft-quiz" hidden>
      <div class="quiz-top">
        <button type="button" class="text-btn back-btn" data-heft="ordner">← Zum Ordner</button>
        <p id="heft-stand" class="level-badge"></p>
        <p id="heft-stufe" class="topic-badge"></p>
      </div>
      <p class="task-label">Aufgabe aus deinem Heft</p>
      <h2 id="heft-frage"></h2>
      <form id="heft-antwort-form" class="answer-row" novalidate>
        <label class="sr-only" for="heft-antwort">Deine Antwort</label>
        <input id="heft-antwort" type="text" autocomplete="off" placeholder="Antwort eingeben">
        <button id="heft-pruefen" type="submit" class="primary-btn" style="width:auto;padding:0 22px">Prüfen</button>
      </form>
      <div id="heft-auswahl" class="choices" role="group" aria-label="Antwortmöglichkeiten" hidden></div>
      <div class="solution-area"><button id="heft-tipp-btn" type="button" class="text-btn">Tipp anzeigen</button></div>
      <div id="heft-tipp" class="tip" hidden><strong>Tipp</strong><p id="heft-tipp-text"></p></div>
      <div id="heft-feedback" class="feedback" role="status" aria-live="polite" hidden>
        <p id="heft-feedback-text"></p>
        <div id="heft-erklaerung" class="tip explain" hidden><strong>Erklärung</strong><p id="heft-erklaerung-text"></p></div>
        <button id="heft-weiter" type="button" class="next-btn" hidden>Weiter</button>
      </div>
      <div class="heft-aktionen" style="margin-top:14px">
        <button id="heft-notiz-btn" type="button" class="text-btn">Notizen öffnen</button>
        <button id="heft-melden" type="button" class="text-btn">Diese Aufgabe ist falsch – entfernen</button>
      </div>
      <div id="heft-quiz-notiz" hidden style="margin-top:10px">
        <label class="sr-only" for="heft-quiz-notizen">Notizen</label>
        <textarea id="heft-quiz-notizen" class="heft-text heft-notizen"></textarea>
        <p id="heft-quiz-notizen-msg" class="heft-klein" role="status" aria-live="polite"></p>
      </div>
    </div>

    <div id="heft-ergebnis" hidden>
      <p class="task-label">Ergebnis</p>
      <h2 id="heft-ergebnis-titel" class="start-title"></h2>
      <p id="heft-ergebnis-text" class="start-text"></p>
      <div id="heft-ergebnis-fehler"></div>
      <button id="heft-nur-fehler" type="button" class="primary-btn">Nur die Fehler nochmal üben</button>
      <button id="heft-nochmal" type="button" class="next-btn">Alle nochmal üben</button>
      <button type="button" class="text-btn" data-heft="ordner" style="margin-top:12px">← Zum Ordner</button>
    </div>
  `;
  const main = document.querySelector("main.app") || document.body;
  main.appendChild(seite);

  const $ = (id) => document.getElementById(id);

  // Knopf oben in der Kopfzeile
  const kopfKnopf = document.createElement("button");
  kopfKnopf.type = "button";
  kopfKnopf.id = "heft-btn";
  kopfKnopf.className = "shop-btn";
  kopfKnopf.textContent = "Mein Heft";
  const nachbar = $("spiele-btn") || $("shop-btn");
  if (nachbar) nachbar.after(kopfKnopf); else (document.querySelector("header") || main).appendChild(kopfKnopf);

  // ------------------------------------------------------------------ Zustand
  let daten = { ordner: [] };
  let ordnerId = "";
  let stufeWahl = "gemischt";
  let anzahlWahl = 24;
  let modus = "auswahl";
  let fotos = []; // verkleinerte Fotos als data:-URL
  let scanFotos = []; // Fotos, die zum gerade gescannten Text gehören
  let vorher = null; // Bildschirm, der vor „Mein Heft“ offen war
  let laedt = false;

  const quiz = { liste: [], index: 0, aufgabe: null, erster: new Map(), wiederholt: new Set(), beantwortet: false, auswahl: [] };

  const ordner = () => daten.ordner.find((o) => o.id === ordnerId) || null;

  async function anfrage(pfad, nutzdaten) {
    let res;
    try {
      res = await fetch(API(pfad), nutzdaten === undefined ? {} : {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nutzdaten)
      });
    } catch (e) {
      throw new Error("Keine Verbindung zum Server. Prüf dein Internet und lade die Seite neu. Wenn es bei einem Foto passiert, ist es vielleicht zu groß.");
    }
    const antwort = await res.json().catch(() => ({}));
    if (res.status === 413) throw new Error("Das ist zu groß für den Server. Nimm ein kleineres Foto oder weniger Text.");
    if (res.status === 502 || res.status === 504) throw new Error(antwort.fehler || "Der Server hat zu lange gebraucht oder läuft gerade nicht. Versuch es gleich noch einmal.");
    if (!res.ok) throw new Error(antwort.fehler || `Fehler vom Server (${res.status}).`);
    return antwort;
  }

  // Für lange Arbeiten: Der Server gibt eine Auftragsnummer zurück, wir fragen alle 2 Sekunden nach.
  async function anfrageMitWarten(pfad, nutzdaten) {
    const start = await anfrage(pfad, nutzdaten);
    if (!start.auftrag) return start;
    const ende = Date.now() + 4 * 60 * 1000;
    let fehlversuche = 0;
    while (Date.now() < ende) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const stand = await anfrage(`/auftrag/${start.auftrag}`);
        fehlversuche = 0;
        if (stand.fertig) return stand.ergebnis;
      } catch (e) {
        // kurze Netzaussetzer (z. B. am Handy) überstehen, echte Fehler vom Server weitergeben
        if (!/Keine Verbindung/.test(e.message) || ++fehlversuche >= 5) throw e;
      }
    }
    throw new Error("Pi hat zu lange gebraucht. Versuch es noch einmal.");
  }

  function meldung(id, text, fehler = false) {
    const el = $(id);
    el.textContent = text;
    el.classList.toggle("heft-fehler", fehler);
  }

  function zeigeTeil(name) {
    ["heft-uebersicht", "heft-ordner", "heft-quiz", "heft-ergebnis"].forEach((id) => { $(id).hidden = id !== name; });
    try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch (e) { /* egal */ }
  }

  // ------------------------------------------------- Öffnen und Schließen
  function andereSeiten() {
    return Array.from(main.children).filter((el) => el.tagName === "SECTION" && el !== seite);
  }

  async function oeffnen() {
    if (seite.hidden) {
      vorher = andereSeiten().find((el) => !el.hidden) || null;
      if (typeof spielStopp === "function") spielStopp();
      if (typeof rhythmusStopp === "function") rhythmusStopp();
      andereSeiten().forEach((el) => { el.hidden = true; });
      seite.hidden = false;
    }
    zeigeTeil("heft-uebersicht");
    await neuLaden();
  }

  function schliessen() {
    notizenJetztSpeichern();
    seite.hidden = true;
    const ziel = vorher || $("start-screen");
    if (ziel) ziel.hidden = false;
  }

  // Wird oben ein anderer Knopf (Shop, Spiele …) gedrückt, vorher „Mein Heft“ schließen.
  // So merken sich die anderen Seiten richtig, wohin „Zurück“ führt.
  const kopf = kopfKnopf.parentElement;
  kopf.addEventListener("click", (event) => {
    const knopf = event.target.closest("button");
    if (!knopf || knopf === kopfKnopf || seite.hidden) return;
    schliessen();
  }, true);

  // -------------------------------------------------------- Ordnerübersicht
  async function neuLaden() {
    try {
      daten = await anfrage("");
      meldung("heft-uebersicht-msg", "");
    } catch (e) {
      meldung("heft-uebersicht-msg", e.message, true);
    }
    zeichneUebersicht();
    if (!$("heft-ordner").hidden) zeichneOrdner();
  }

  function zeichneUebersicht() {
    const liste = $("heft-ordnerliste");
    liste.replaceChildren();
    if (daten.ordner.length === 0) {
      const leer = document.createElement("p");
      leer.className = "heft-liste-leer";
      leer.textContent = "Noch keine Ordner. Erstelle unten deinen ersten.";
      liste.appendChild(leer);
      return;
    }
    daten.ordner.forEach((o) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "topic-btn";
      btn.append(o.name);
      const info = document.createElement("span");
      info.className = "topic-count";
      info.textContent = `${o.blaetter.length} ${o.blaetter.length === 1 ? "Blatt" : "Blätter"} · ${o.aufgaben.length} Aufgaben`;
      btn.appendChild(info);
      btn.addEventListener("click", () => oeffneOrdner(o.id));
      liste.appendChild(btn);
    });
  }

  async function neuerOrdner() {
    const name = $("heft-neuer-name").value.trim();
    if (!name) {
      meldung("heft-uebersicht-msg", "Gib dem Ordner zuerst einen Namen.", true);
      return;
    }
    try {
      const o = await anfrage("/ordner", { name });
      $("heft-neuer-name").value = "";
      daten.ordner.push(o);
      oeffneOrdner(o.id);
    } catch (e) {
      meldung("heft-uebersicht-msg", e.message, true);
    }
  }

  // ------------------------------------------------------------- Ein Ordner
  function oeffneOrdner(id) {
    notizenJetztSpeichern();
    ordnerId = id;
    fotos = [];
    $("heft-datei").value = "";
    $("heft-eingabe").value = "";
    $("heft-scan-ergebnis").hidden = true;
    ["heft-scan-msg", "heft-erstellen-msg", "heft-notizen-msg"].forEach((m) => meldung(m, ""));
    zeichneOrdner();
    zeigeTeil("heft-ordner");
  }

  function knopfGruppe(ziel, werte, aktiv, beiKlick) {
    const box = $(ziel);
    box.replaceChildren();
    werte.forEach(([wert, text]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "topic-btn stufe-btn" + (wert === aktiv ? " selected" : "");
      b.setAttribute("aria-pressed", wert === aktiv ? "true" : "false");
      b.textContent = text;
      b.addEventListener("click", () => beiKlick(wert));
      box.appendChild(b);
    });
  }

  function zeichneOrdner() {
    const o = ordner();
    if (!o) {
      zeigeTeil("heft-uebersicht");
      return;
    }
    $("heft-ordner-name").textContent = o.name;
    if (document.activeElement !== $("heft-notizen")) $("heft-notizen").value = o.notizen || "";

    knopfGruppe("heft-stufen", Object.entries(STUFEN_NAME), stufeWahl, (w) => { stufeWahl = w; zeichneOrdner(); });
    knopfGruppe("heft-anzahl", [[20, "20"], [25, "25"], [30, "30"]].map(([z, t]) => [z, t]), anzahlWahl, (w) => { anzahlWahl = w; zeichneOrdner(); });
    $("heft-modus").querySelectorAll("button").forEach((b) => {
      b.classList.toggle("selected", b.dataset.modus === modus);
      b.setAttribute("aria-pressed", b.dataset.modus === modus ? "true" : "false");
    });

    const n = o.blaetter.length;
    $("heft-erstellen").disabled = laedt || n === 0;
    $("heft-erstellen").textContent = laedt ? "Pi erstellt Aufgaben …" : (o.aufgaben.length ? "Neue Aufgaben erstellen (ersetzt die alten)" : "Aufgaben erstellen");
    $("heft-aufgaben-info").textContent = n === 0
      ? "Speichere zuerst mindestens ein Blatt in diesem Ordner. Dann kann Pi daraus Aufgaben machen."
      : o.aufgaben.length
        ? `${o.aufgaben.length} Aufgaben (${STUFEN_NAME[o.aufgabenStufe] || "gemischt"}) aus ${n} ${n === 1 ? "Blatt" : "Blättern"} sind bereit.`
        : `Pi macht aus allen ${n} ${n === 1 ? "Blatt" : "Blättern"} dieses Ordners neue Aufgaben.`;
    $("heft-ueben-bereich").hidden = o.aufgaben.length === 0;

    const liste = $("heft-blaetter");
    liste.replaceChildren();
    if (n === 0) {
      const leer = document.createElement("p");
      leer.className = "heft-liste-leer";
      leer.textContent = "Noch keine Blätter. Füge oben deinen ersten Hefteintrag hinzu.";
      liste.appendChild(leer);
    }
    o.blaetter.forEach((b) => {
      const karte = document.createElement("div");
      karte.className = "heft-blatt";
      const kopfzeile = document.createElement("div");
      kopfzeile.className = "heft-blatt-kopf";
      const titel = document.createElement("p");
      titel.className = "heft-blatt-titel";
      titel.textContent = b.titel;
      const aktionen = document.createElement("div");
      aktionen.className = "heft-aktionen";
      const zeigen = document.createElement("button");
      zeigen.type = "button";
      zeigen.className = "text-btn";
      zeigen.textContent = "Text anzeigen";
      const loeschen = document.createElement("button");
      loeschen.type = "button";
      loeschen.className = "text-btn";
      loeschen.textContent = "Löschen";
      aktionen.append(zeigen, loeschen);
      kopfzeile.append(titel, aktionen);

      const inhalt = document.createElement("pre");
      inhalt.textContent = b.text;
      inhalt.hidden = true;
      zeigen.addEventListener("click", () => {
        inhalt.hidden = !inhalt.hidden;
        zeigen.textContent = inhalt.hidden ? "Text anzeigen" : "Text verbergen";
      });
      loeschen.addEventListener("click", () => blattLoeschen(b));

      karte.append(kopfzeile);
      if (b.bilder && b.bilder.length) {
        const leiste = document.createElement("div");
        leiste.className = "heft-fotos";
        b.bilder.forEach((bild) => {
          const a = document.createElement("a");
          a.href = API(`/bild/${bild}`);
          a.target = "_blank";
          a.rel = "noopener";
          const img = document.createElement("img");
          img.src = API(`/bild/${bild}`);
          img.alt = `Foto von „${b.titel}“`;
          img.loading = "lazy";
          a.appendChild(img);
          leiste.appendChild(a);
        });
        karte.appendChild(leiste);
      }
      karte.appendChild(inhalt);
      liste.appendChild(karte);
    });
  }

  async function umbenennen() {
    const o = ordner();
    const name = (prompt("Neuer Name für den Ordner:", o.name) || "").trim();
    if (!name || name === o.name) return;
    try {
      await anfrage("/ordner/umbenennen", { id: o.id, name });
      o.name = name;
      zeichneOrdner();
    } catch (e) {
      meldung("heft-erstellen-msg", e.message, true);
    }
  }

  async function ordnerLoeschen() {
    const o = ordner();
    if (!confirm(`Ordner „${o.name}“ mit allen ${o.blaetter.length} Blättern, Fotos, Aufgaben und Notizen wirklich löschen? Das kann man nicht rückgängig machen.`)) return;
    try {
      await anfrage("/ordner/loeschen", { id: o.id });
      notizenTimer && clearTimeout(notizenTimer);
      notizenTimer = 0;
      daten.ordner = daten.ordner.filter((x) => x.id !== o.id);
      ordnerId = "";
      zeichneUebersicht();
      zeigeTeil("heft-uebersicht");
    } catch (e) {
      meldung("heft-erstellen-msg", e.message, true);
    }
  }

  async function blattLoeschen(b) {
    if (!confirm(`Blatt „${b.titel}“ löschen?`)) return;
    try {
      await anfrage("/blatt/loeschen", { ordnerId, blattId: b.id });
      const o = ordner();
      o.blaetter = o.blaetter.filter((x) => x.id !== b.id);
      zeichneOrdner();
    } catch (e) {
      meldung("heft-scan-msg", e.message, true);
    }
  }

  // ---------------------------------------------------------------- Notizen
  let notizenTimer = 0;
  let notizenOrdner = "";

  function notizenGeaendert(quelle) {
    const o = ordner();
    if (!o) return;
    o.notizen = quelle.value;
    // beide Notizfelder (im Ordner und beim Üben) zeigen dasselbe
    if (quelle.id === "heft-notizen") $("heft-quiz-notizen").value = o.notizen; else $("heft-notizen").value = o.notizen;
    notizenOrdner = o.id;
    meldung("heft-notizen-msg", "Wird gespeichert …");
    meldung("heft-quiz-notizen-msg", "Wird gespeichert …");
    clearTimeout(notizenTimer);
    notizenTimer = setTimeout(notizenJetztSpeichern, 800);
  }

  async function notizenJetztSpeichern() {
    if (!notizenTimer) return;
    clearTimeout(notizenTimer);
    notizenTimer = 0;
    const o = daten.ordner.find((x) => x.id === notizenOrdner);
    if (!o) return;
    try {
      await anfrage("/notizen", { id: o.id, notizen: o.notizen });
      meldung("heft-notizen-msg", "Gespeichert.");
      meldung("heft-quiz-notizen-msg", "Gespeichert.");
    } catch (e) {
      meldung("heft-notizen-msg", `Nicht gespeichert: ${e.message}`, true);
      meldung("heft-quiz-notizen-msg", `Nicht gespeichert: ${e.message}`, true);
    }
  }

  // ----------------------------------------------------- Fotos und Scannen
  function verkleinere(datei) {
    return new Promise((resolve, reject) => {
      const leser = new FileReader();
      leser.onerror = () => reject(new Error(`„${datei.name}“ konnte nicht gelesen werden.`));
      leser.onload = () => {
        const bild = new Image();
        bild.onerror = () => reject(new Error(`„${datei.name}“ ist kein Foto, das der Browser anzeigen kann. Nimm JPG oder PNG.`));
        bild.onload = () => {
          const faktor = Math.min(1, MAX_SEITE / Math.max(bild.width, bild.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(bild.width * faktor);
          canvas.height = Math.round(bild.height * faktor);
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(bild, 0, 0, canvas.width, canvas.height);
          // Qualität so weit senken, bis das Foto klein genug zum Hochladen ist
          let qualitaet = 0.82;
          let url = canvas.toDataURL("image/jpeg", qualitaet);
          while (url.length > MAX_FOTO_ZEICHEN && qualitaet > 0.35) {
            qualitaet -= 0.1;
            url = canvas.toDataURL("image/jpeg", qualitaet);
          }
          if (url.length > MAX_FOTO_ZEICHEN) {
            const klein = document.createElement("canvas");
            klein.width = Math.round(canvas.width * 0.7);
            klein.height = Math.round(canvas.height * 0.7);
            klein.getContext("2d").drawImage(canvas, 0, 0, klein.width, klein.height);
            url = klein.toDataURL("image/jpeg", 0.6);
          }
          resolve(url);
        };
        bild.src = leser.result;
      };
      leser.readAsDataURL(datei);
    });
  }

  async function fotosGewaehlt() {
    const dateien = Array.from($("heft-datei").files || []);
    if (dateien.length > MAX_FOTOS) meldung("heft-scan-msg", `Es werden nur die ersten ${MAX_FOTOS} Fotos genommen.`, true);
    else meldung("heft-scan-msg", "");
    fotos = [];
    const vorschau = $("heft-vorschau");
    vorschau.replaceChildren();
    const liste = dateien.slice(0, MAX_FOTOS);
    $("heft-scannen").disabled = true;
    for (let i = 0; i < liste.length; i++) {
      try {
        meldung("heft-scan-msg", `Foto ${i + 1} von ${liste.length} wird hochgeladen …`);
        const url = await verkleinere(liste[i]);
        const erg = await anfrage("/foto", { bild: url });
        fotos.push(erg.id);
        const img = document.createElement("img");
        img.src = url;
        img.alt = "Vorschau";
        vorschau.appendChild(img);
      } catch (e) {
        meldung("heft-scan-msg", `Foto ${i + 1}: ${e.message}`, true);
        $("heft-scannen").disabled = false;
        return;
      }
    }
    $("heft-scannen").disabled = false;
    if (liste.length) meldung("heft-scan-msg", `${fotos.length} ${fotos.length === 1 ? "Foto ist" : "Fotos sind"} hochgeladen. Jetzt auf „Mit Pi scannen“ drücken.`);
  }

  async function scannen() {
    const text = $("heft-eingabe").value.trim();
    if (fotos.length === 0 && !text) {
      meldung("heft-scan-msg", "Wähle ein Foto aus oder tippe den Hefteintrag ein.", true);
      return;
    }
    const btn = $("heft-scannen");
    btn.disabled = true;
    btn.textContent = "Pi liest …";
    meldung("heft-scan-msg", "Pi liest deinen Hefteintrag. Das dauert meist 5–20 Sekunden.");
    try {
      const erg = await anfrageMitWarten("/scan", { fotos, text });
      scanFotos = fotos.slice();
      $("heft-scan-titel").value = erg.titel;
      $("heft-scan-text").value = erg.text;
      $("heft-scan-ergebnis").hidden = false;
      const nichts = /KEIN HEFTEINTRAG ERKANNT/.test(erg.text);
      meldung("heft-scan-msg", nichts
        ? "Pi hat auf dem Foto keinen Schulstoff erkannt. Versuch ein schärferes Foto oder tippe den Text ein."
        : "Fertig! Lies den Text unten durch: Pi kann sich verlesen, besonders bei Formeln und Handschrift.", nichts);
      $("heft-scan-text").focus();
    } catch (e) {
      meldung("heft-scan-msg", e.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = "Mit Pi scannen";
    }
  }

  async function blattSpeichern() {
    const text = $("heft-scan-text").value.trim();
    if (!text || /^KEIN HEFTEINTRAG ERKANNT$/.test(text)) {
      meldung("heft-scan-msg", "Das Blatt ist leer. Schreib den Inhalt in das Textfeld.", true);
      return;
    }
    const btn = $("heft-speichern");
    btn.disabled = true;
    try {
      const blatt = await anfrage("/blatt", { ordnerId, titel: $("heft-scan-titel").value.trim(), text, fotos: scanFotos });
      ordner().blaetter.push(blatt);
      scanVerwerfen();
      meldung("heft-scan-msg", `„${blatt.titel}“ ist gespeichert. Erstelle neue Aufgaben, damit es dabei ist.`);
      zeichneOrdner();
    } catch (e) {
      meldung("heft-scan-msg", e.message, true);
    } finally {
      btn.disabled = false;
    }
  }

  function scanVerwerfen() {
    fotos = [];
    scanFotos = [];
    $("heft-datei").value = "";
    $("heft-vorschau").replaceChildren();
    $("heft-eingabe").value = "";
    $("heft-scan-ergebnis").hidden = true;
    meldung("heft-scan-msg", "");
  }

  // ------------------------------------------------------ Aufgaben erstellen
  async function aufgabenErstellen() {
    const o = ordner();
    if (!o || laedt) return;
    if (o.aufgaben.length && !confirm(`Die ${o.aufgaben.length} bisherigen Aufgaben werden durch neue ersetzt. Weiter?`)) return;
    laedt = true;
    const merkId = o.id;
    zeichneOrdner();
    meldung("heft-erstellen-msg", `Pi liest alle Blätter und erstellt ${anzahlWahl} Aufgaben (${STUFEN_NAME[stufeWahl]}). Das dauert etwa 20–60 Sekunden.`);
    try {
      const erg = await anfrageMitWarten("/aufgaben", { ordnerId: merkId, stufe: stufeWahl, anzahl: anzahlWahl });
      const ziel = daten.ordner.find((x) => x.id === merkId);
      if (ziel) {
        ziel.aufgaben = erg.aufgaben;
        ziel.aufgabenStufe = erg.stufe;
      }
      const weniger = erg.aufgaben.length < erg.gewuenscht ? ` (Pi hat nur ${erg.aufgaben.length} brauchbare geliefert.)` : "";
      meldung("heft-erstellen-msg", `${erg.aufgaben.length} Aufgaben sind fertig${weniger}. Pi kann sich irren: Wenn eine Aufgabe falsch ist, entferne sie beim Üben.`);
    } catch (e) {
      meldung("heft-erstellen-msg", e.message, true);
    } finally {
      laedt = false;
      if (ordnerId === merkId) zeichneOrdner();
    }
  }

  // ------------------------------------------------------------------- Üben
  function mische(liste) {
    for (let i = liste.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [liste[i], liste[j]] = [liste[j], liste[i]];
    }
    return liste;
  }

  function uebenStarten(nurFehler = false) {
    const o = ordner();
    if (!o || o.aufgaben.length === 0) return;
    let auswahl = o.aufgaben.slice();
    if (nurFehler) {
      const falsch = new Set([...quiz.erster].filter(([, ok]) => !ok).map(([id]) => id));
      auswahl = auswahl.filter((a) => falsch.has(a.id));
      if (auswahl.length === 0) return;
    }
    quiz.liste = mische(auswahl);
    quiz.index = 0;
    quiz.erster = new Map();
    quiz.wiederholt = new Set();
    $("heft-quiz-notizen").value = o.notizen || "";
    $("heft-quiz-notiz").hidden = true;
    $("heft-notiz-btn").textContent = "Notizen öffnen";
    zeigeTeil("heft-quiz");
    zeigeAufgabe();
  }

  function zeigeAufgabe() {
    if (quiz.index >= quiz.liste.length) {
      zeigeErgebnis();
      return;
    }
    const a = quiz.liste[quiz.index];
    quiz.aufgabe = a;
    quiz.beantwortet = false;
    const neu = quiz.erster.size + (quiz.erster.has(a.id) ? 0 : 1);
    const gesamt = new Set(quiz.liste.map((x) => x.id)).size;
    $("heft-stand").textContent = quiz.erster.has(a.id) ? "Wiederholung" : `Aufgabe ${neu} von ${gesamt}`;
    $("heft-stufe").textContent = STUFEN_NAME[a.stufe] || "";
    $("heft-frage").textContent = a.frage;
    $("heft-feedback").hidden = true;
    $("heft-erklaerung").hidden = true;
    $("heft-weiter").hidden = true;
    $("heft-tipp").hidden = true;
    $("heft-tipp-text").textContent = a.hinweis || "Lies im Heft nach, welche Formel oder Regel hier passt.";
    $("heft-tipp-btn").textContent = "Tipp anzeigen";
    $("heft-melden").hidden = false;

    const schriftlich = modus === "schriftlich";
    $("heft-antwort-form").hidden = !schriftlich;
    $("heft-auswahl").hidden = schriftlich;
    $("heft-antwort").value = "";
    $("heft-antwort").disabled = false;
    $("heft-pruefen").disabled = false;
    // Zahlentastatur am Handy nur, wenn die Antwort eine reine Zahl ist
    $("heft-antwort").inputMode = /^[-+]?\d+([.,]\d+)?$/.test(a.antwort.trim()) ? "decimal" : "text";

    const box = $("heft-auswahl");
    box.replaceChildren();
    quiz.auswahl = mische([a.antwort, ...a.falsch]);
    quiz.auswahl.forEach((text) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "choice-btn";
      b.textContent = text;
      b.addEventListener("click", () => auswahlGeklickt(b, text));
      box.appendChild(b);
    });
    if (schriftlich) $("heft-antwort").focus();
  }

  // Zahl aus einer Antwort holen: "ca. 25,1 m" -> {wert: 25.1, stellen: 1}
  function zahl(text) {
    const m = String(text).replace(/\s/g, "").match(/[-+]?\d+(?:[.,]\d+)?/);
    if (!m) return null;
    const roh = m[0].replace(",", ".").replace(/^\+/, "");
    return { wert: Number(roh), stellen: (roh.split(".")[1] || "").length };
  }

  const gleich = (s) => String(s).toLowerCase().replace(/\s+/g, "").replace(/,/g, ".").replace(/^(ca\.|≈|etwa)/, "")
    .replace(/^(der|die|das|ein|eine)(?=[a-zäöü])/, "");

  // Schnelle Prüfung im Browser: gleich geschrieben oder dieselbe Zahl (sinnvoll gerundet)
  function lokalRichtig(eingabe, a) {
    const richtige = [a.antwort, ...(a.alternativen || [])];
    if (richtige.some((r) => gleich(r) === gleich(eingabe))) return true;
    const u = zahl(eingabe);
    if (!u) return false;
    return richtige.some((r) => {
      if (/π|√|\//.test(r) && !/π|√|\//.test(eingabe)) return false;
      const z = zahl(r);
      if (!z) return false;
      // Zahl muss die ganze Antwort sein (bis auf Einheit), sonst entscheidet Pi
      if (!/^[-+]?\d+([.,]\d+)?\s*[a-zA-Zäöüß²³°%€/]*\.?$/.test(r.replace(/^(ca\.|≈|etwa)\s*/i, "").trim())) return false;
      if (z.stellen > 0 && u.stellen === 0) return false;
      const runde = (w, s) => Math.round(w * 10 ** s) / 10 ** s;
      return runde(z.wert, u.stellen) === u.wert || runde(u.wert, z.stellen) === z.wert;
    });
  }

  async function schriftlichPruefen(event) {
    event.preventDefault();
    if (quiz.beantwortet) return;
    const eingabe = $("heft-antwort").value.trim();
    if (!eingabe) {
      zeigeFeedback("neutral", "Bitte gib eine Antwort ein.");
      return;
    }
    const a = quiz.aufgabe;
    if (lokalRichtig(eingabe, a)) {
      werte(true, "");
      return;
    }
    // Nicht wörtlich gleich: Pi entscheidet, ob die Antwort trotzdem stimmt (z. B. andere Schreibweise)
    $("heft-antwort").disabled = true;
    $("heft-pruefen").disabled = true;
    zeigeFeedback("neutral", "Pi prüft deine Antwort …");
    try {
      const res = await fetch(location.origin + "/api/antwort/pruefen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          frage: a.frage,
          musterAntwort: [a.antwort, ...(a.alternativen || [])].join(" oder "),
          nutzerAntwort: eingabe,
          thema: ordner() ? ordner().name : "",
          erklaerung: a.erklaerung || ""
        })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.fehler || "Prüfung fehlgeschlagen");
      werte(d.richtig === true, d.richtig === true ? "" : (d.feedback || ""));
    } catch (e) {
      werte(false, "Pi war nicht erreichbar, deshalb wurde nur genau verglichen.");
    }
  }

  function auswahlGeklickt(knopf, text) {
    if (quiz.beantwortet) return;
    const richtig = text === quiz.aufgabe.antwort;
    $("heft-auswahl").querySelectorAll("button").forEach((b) => {
      if (b.textContent === quiz.aufgabe.antwort) b.style.borderColor = "var(--success-ink)";
    });
    if (!richtig) knopf.style.borderColor = "var(--error-ink)";
    werte(richtig, "");
  }

  function werte(richtig, zusatz) {
    const a = quiz.aufgabe;
    quiz.beantwortet = true;
    $("heft-antwort").disabled = true;
    $("heft-pruefen").disabled = true;
    $("heft-auswahl").querySelectorAll("button").forEach((b) => { b.disabled = true; });

    const erstesMal = !quiz.erster.has(a.id);
    if (erstesMal) quiz.erster.set(a.id, richtig);

    let coinsText = "";
    if (richtig && erstesMal && typeof fortschritt === "object" && fortschritt) {
      const c = COINS[a.stufe] || 2;
      fortschritt.coins = (Number(fortschritt.coins) || 0) + c;
      if (typeof speichereFortschritt === "function") speichereFortschritt();
      if (typeof zeigeCoins === "function") zeigeCoins();
      coinsText = ` +${c} ${c === 1 ? "Coin" : "Coins"}.`;
    }

    if (richtig) {
      zeigeFeedback("success", `Richtig!${coinsText}`);
    } else {
      // falsche Aufgabe kommt später noch einmal (einmal pro Runde)
      let nochmal = "";
      if (!quiz.wiederholt.has(a.id)) {
        quiz.wiederholt.add(a.id);
        quiz.liste.splice(Math.min(quiz.liste.length, quiz.index + 4), 0, a);
        nochmal = " Diese Aufgabe kommt gleich noch einmal.";
      }
      zeigeFeedback("error", `Leider falsch. Richtig ist: ${a.antwort}.${nochmal}${zusatz ? " " + zusatz : ""}`);
    }
    if (a.erklaerung) {
      $("heft-erklaerung").hidden = false;
      $("heft-erklaerung-text").textContent = a.erklaerung;
    }
    $("heft-weiter").hidden = false;
    $("heft-weiter").textContent = quiz.index + 1 >= quiz.liste.length ? "Zum Ergebnis" : "Weiter";
    $("heft-weiter").focus();
  }

  function zeigeFeedback(art, text) {
    $("heft-feedback").hidden = false;
    $("heft-feedback").className = `feedback ${art}`;
    $("heft-feedback-text").textContent = text;
    if (art === "neutral") $("heft-weiter").hidden = true;
  }

  async function aufgabeMelden() {
    const a = quiz.aufgabe;
    if (!a || !confirm("Diese Aufgabe aus dem Ordner entfernen? Sie zählt dann auch nicht in deiner Auswertung.")) return;
    try {
      await anfrage("/aufgabe/entfernen", { ordnerId, aufgabeId: a.id });
      const o = ordner();
      o.aufgaben = o.aufgaben.filter((x) => x.id !== a.id);
      quiz.liste = quiz.liste.filter((x, i) => x.id !== a.id || i < quiz.index);
      quiz.liste.splice(quiz.index, 1);
      quiz.erster.delete(a.id);
      zeigeAufgabe();
    } catch (e) {
      zeigeFeedback("error", e.message);
    }
  }

  function zeigeErgebnis() {
    const ergebnisse = [...quiz.erster.values()];
    const gesamt = ergebnisse.length;
    const richtig = ergebnisse.filter(Boolean).length;
    const prozent = gesamt ? Math.round((richtig / gesamt) * 100) : 0;
    $("heft-ergebnis-titel").textContent = `${richtig} von ${gesamt} beim ersten Versuch richtig (${prozent} %)`;
    $("heft-ergebnis-text").textContent = gesamt === 0
      ? "Keine Aufgabe beantwortet."
      : prozent >= 90 ? "Sehr stark, den Stoff aus deinem Heft kannst du!"
        : prozent >= 60 ? "Gut! Schau dir die Fehler unten noch einmal an."
          : "Da ist noch Übung nötig. Lies die Blätter im Ordner noch einmal und übe dann die Fehler.";
    const box = $("heft-ergebnis-fehler");
    box.replaceChildren();
    const o = ordner();
    const falsch = (o ? o.aufgaben : []).filter((a) => quiz.erster.get(a.id) === false);
    falsch.forEach((a) => {
      const k = document.createElement("div");
      k.className = "heft-blatt";
      const f = document.createElement("p");
      f.className = "heft-blatt-titel";
      f.textContent = a.frage;
      const l = document.createElement("p");
      l.className = "heft-klein";
      l.textContent = `Richtig: ${a.antwort}. ${a.erklaerung || ""}`;
      k.append(f, l);
      box.appendChild(k);
    });
    $("heft-nur-fehler").hidden = falsch.length === 0;
    zeigeTeil("heft-ergebnis");
  }

  // ------------------------------------------------------------- Ereignisse
  kopfKnopf.addEventListener("click", oeffnen);
  seite.addEventListener("click", (event) => {
    const ziel = event.target.closest("[data-heft]");
    if (!ziel) return;
    const wohin = ziel.dataset.heft;
    if (wohin === "schliessen") schliessen();
    if (wohin === "uebersicht") { notizenJetztSpeichern(); zeichneUebersicht(); zeigeTeil("heft-uebersicht"); }
    if (wohin === "ordner") { zeichneOrdner(); zeigeTeil("heft-ordner"); }
  });
  $("heft-neuer-btn").addEventListener("click", neuerOrdner);
  $("heft-neuer-name").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); neuerOrdner(); } });
  $("heft-umbenennen").addEventListener("click", umbenennen);
  $("heft-ordner-loeschen").addEventListener("click", ordnerLoeschen);
  $("heft-notizen").addEventListener("input", (e) => notizenGeaendert(e.target));
  $("heft-quiz-notizen").addEventListener("input", (e) => notizenGeaendert(e.target));
  $("heft-notizen").addEventListener("blur", notizenJetztSpeichern);
  $("heft-quiz-notizen").addEventListener("blur", notizenJetztSpeichern);
  $("heft-datei").addEventListener("change", fotosGewaehlt);
  $("heft-scannen").addEventListener("click", scannen);
  $("heft-speichern").addEventListener("click", blattSpeichern);
  $("heft-verwerfen").addEventListener("click", scanVerwerfen);
  $("heft-erstellen").addEventListener("click", aufgabenErstellen);
  $("heft-modus").addEventListener("click", (e) => {
    const b = e.target.closest("[data-modus]");
    if (!b) return;
    modus = b.dataset.modus;
    zeichneOrdner();
  });
  $("heft-ueben").addEventListener("click", () => uebenStarten(false));
  $("heft-nochmal").addEventListener("click", () => uebenStarten(false));
  $("heft-nur-fehler").addEventListener("click", () => uebenStarten(true));
  $("heft-antwort-form").addEventListener("submit", schriftlichPruefen);
  $("heft-weiter").addEventListener("click", () => { quiz.index += 1; zeigeAufgabe(); });
  $("heft-tipp-btn").addEventListener("click", () => {
    const zeigen = $("heft-tipp").hidden;
    $("heft-tipp").hidden = !zeigen;
    $("heft-tipp-btn").textContent = zeigen ? "Tipp verbergen" : "Tipp anzeigen";
  });
  $("heft-melden").addEventListener("click", aufgabeMelden);
  $("heft-notiz-btn").addEventListener("click", () => {
    const zeigen = $("heft-quiz-notiz").hidden;
    $("heft-quiz-notiz").hidden = !zeigen;
    $("heft-notiz-btn").textContent = zeigen ? "Notizen schließen" : "Notizen öffnen";
    if (zeigen) $("heft-quiz-notizen").focus();
  });
  window.addEventListener("beforeunload", notizenJetztSpeichern);
})();

// Konto: mit Benutzername + Passwort anmelden.
// Angemeldet werden Coins, Designs, Rekorde, Fehlerliste und Notizen auf dem Server gespeichert
// (dann sind sie auch auf einem anderen Gerät da), und "Mein Heft" gehört nur dir.
// Ohne Konto ("Ohne Konto weiter") bleibt alles nur in diesem Browser.
(function () {
  "use strict";

  const API = (pfad) => location.origin + "/api/konto/" + pfad;
  const SYNC_KEY = "lernapp-sync"; // { konto, stand }: wessen Daten liegen gerade im Browser?
  const GAST_KEY = "lernapp-gast";
  const istSyncKey = (k) => typeof k === "string" && /^mathe-[a-z0-9-]{1,40}$/.test(k);

  const leseLokal = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const schreibeLokal = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* voll/gesperrt */ } };
  const loescheLokal = (k) => { try { localStorage.removeItem(k); } catch (e) { /* egal */ } };

  function lokaleDaten() {
    const speicher = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (istSyncKey(k)) speicher[k] = localStorage.getItem(k);
      }
    } catch (e) { /* kein Speicher */ }
    return speicher;
  }
  function ersetzeLokaleDaten(speicher) {
    Object.keys(lokaleDaten()).forEach(loescheLokal);
    Object.entries(speicher || {}).forEach(([k, v]) => { if (istSyncKey(k)) schreibeLokal(k, v); });
  }

  async function anfrage(pfad, nutzdaten) {
    const r = await fetch(API(pfad), {
      method: nutzdaten ? "POST" : "GET",
      credentials: "same-origin",
      headers: nutzdaten ? { "Content-Type": "application/json" } : {},
      body: nutzdaten ? JSON.stringify(nutzdaten) : undefined,
    });
    let d = {};
    try { d = await r.json(); } catch (e) { /* keine JSON-Antwort */ }
    if (!r.ok) throw Object.assign(new Error(d.fehler || `Fehler ${r.status}`), { status: r.status });
    return d;
  }

  // ------------------------------------------------------------------ Aussehen
  const stil = document.createElement("style");
  stil.textContent = `
    body.konto-zu main.app > :not(#konto-screen) { display: none !important; }
    #konto-screen { max-width: 460px; margin: 0 auto; }
    .konto-reiter { display: flex; gap: 8px; margin: 14px 0 18px; }
    .konto-reiter button { flex: 1; }
    .konto-reiter button[aria-pressed="true"] { background: var(--accent); color: var(--on-accent, #fff); border-color: var(--accent); }
    .konto-feld { display: block; margin-bottom: 14px; font-weight: 600; }
    .konto-feld input { display: block; width: 100%; margin-top: 6px; padding: 12px 14px; font: inherit;
      border: 2px solid var(--line); border-radius: 14px; background: var(--field, #fff); color: var(--ink); box-sizing: border-box; }
    .konto-feld input:focus { outline: none; border-color: var(--accent); }
    .konto-hinweis { color: var(--muted); font-size: 0.92rem; margin: 6px 0 0; }
    .konto-fehler { background: var(--error-bg); color: var(--error-ink); padding: 10px 14px; border-radius: 12px; margin: 0 0 14px; }
    .konto-gast { margin-top: 16px; width: 100%; }
    .konto-badge { display: inline-flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  `;
  document.head.appendChild(stil);

  const main = document.querySelector("main.app") || document.body;
  const seite = document.createElement("section");
  seite.id = "konto-screen";
  seite.className = "card";
  seite.hidden = true;
  seite.innerHTML = `
    <p class="task-label">Mathe-Training</p>
    <h2 id="konto-titel">Anmelden</h2>
    <p id="konto-grund" class="konto-hinweis" hidden></p>
    <div class="konto-reiter">
      <button id="konto-reiter-an" type="button" class="shop-btn" aria-pressed="true">Anmelden</button>
      <button id="konto-reiter-neu" type="button" class="shop-btn" aria-pressed="false">Neues Konto</button>
    </div>
    <form id="konto-form" autocomplete="on" novalidate>
      <p id="konto-fehler" class="konto-fehler" role="alert" hidden></p>
      <label class="konto-feld">Benutzername
        <input id="konto-name" name="username" type="text" maxlength="20" autocomplete="username" autocapitalize="none" spellcheck="false" required>
      </label>
      <label class="konto-feld">Passwort
        <input id="konto-passwort" name="password" type="password" maxlength="200" autocomplete="current-password" required>
      </label>
      <label id="konto-feld-wdh" class="konto-feld" hidden>Passwort wiederholen
        <input id="konto-passwort2" type="password" maxlength="200" autocomplete="new-password">
      </label>
      <p id="konto-regeln" class="konto-hinweis" hidden>Benutzername: 3–20 Zeichen (Buchstaben, Zahlen, . _ -). Passwort: mindestens 6 Zeichen.
        Nimm hier <strong>kein</strong> Passwort, das du schon woanders benutzt.</p>
      <button id="konto-los" type="submit" class="primary-btn" style="margin-top:14px">Anmelden</button>
    </form>
    <button id="konto-gast" type="button" class="text-btn konto-gast">Ohne Konto weiter (alles bleibt nur in diesem Browser)</button>
  `;
  main.prepend(seite);
  const $ = (id) => document.getElementById(id);

  // Kopfzeile: wer ist angemeldet?
  const badge = document.createElement("span");
  badge.className = "konto-badge";
  badge.hidden = true;
  const header = document.querySelector("header");
  if (header) header.appendChild(badge);

  // ------------------------------------------------------------------ Anmelde-Bildschirm
  let neuModus = false;
  let darfZurueck = false;

  function setzeModus(neu) {
    neuModus = neu;
    $("konto-reiter-an").setAttribute("aria-pressed", String(!neu));
    $("konto-reiter-neu").setAttribute("aria-pressed", String(neu));
    $("konto-titel").textContent = neu ? "Neues Konto erstellen" : "Anmelden";
    $("konto-los").textContent = neu ? "Konto erstellen" : "Anmelden";
    $("konto-feld-wdh").hidden = !neu;
    $("konto-regeln").hidden = !neu;
    $("konto-passwort").autocomplete = neu ? "new-password" : "current-password";
    zeigeFehler("");
  }
  function zeigeFehler(text) {
    $("konto-fehler").textContent = text;
    $("konto-fehler").hidden = !text;
  }

  function zeigeAnmeldung(grund) {
    $("konto-grund").textContent = grund || "";
    $("konto-grund").hidden = !grund;
    $("konto-gast").textContent = darfZurueck ? "← Zurück ohne Anmelden" : "Ohne Konto weiter (alles bleibt nur in diesem Browser)";
    seite.hidden = false;
    document.body.classList.add("konto-zu");
    window.scrollTo(0, 0);
    setTimeout(() => $("konto-name").focus(), 50);
  }
  function schliesseAnmeldung() {
    seite.hidden = true;
    document.body.classList.remove("konto-zu");
  }

  $("konto-reiter-an").addEventListener("click", () => setzeModus(false));
  $("konto-reiter-neu").addEventListener("click", () => setzeModus(true));
  $("konto-gast").addEventListener("click", () => {
    schreibeLokal(GAST_KEY, "1");
    schliesseAnmeldung();
    zeigeGast();
  });

  $("konto-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("konto-name").value.trim();
    const passwort = $("konto-passwort").value;
    if (!name || !passwort) return zeigeFehler("Bitte Benutzername und Passwort eingeben.");
    if (neuModus && passwort !== $("konto-passwort2").value) return zeigeFehler("Die beiden Passwörter sind nicht gleich.");
    const knopf = $("konto-los");
    knopf.disabled = true;
    zeigeFehler("");
    try {
      const nutzer = await anfrage(neuModus ? "registrieren" : "anmelden", { name, passwort });
      await nachAnmeldung(nutzer);
    } catch (fehler) {
      zeigeFehler(fehler.status ? fehler.message : "Keine Verbindung zum Server. Läuft das Backend?");
      knopf.disabled = false;
    }
  });

  // Nach dem Anmelden: Spielstand vom Server holen. Ist dort noch nichts, wird der
  // Spielstand aus diesem Browser ins Konto übernommen.
  async function nachAnmeldung(nutzer) {
    const server = await anfrage("daten");
    let stand;
    if (server.speicher && Object.keys(server.speicher).length) {
      ersetzeLokaleDaten(server.speicher);
      stand = server.stand;
    } else {
      stand = (await anfrage("daten", { speicher: lokaleDaten() })).stand;
    }
    schreibeLokal(SYNC_KEY, JSON.stringify({ konto: nutzer.id, stand }));
    loescheLokal(GAST_KEY);
    location.reload(); // App startet neu mit dem Spielstand des Kontos
  }

  async function abmelden() {
    try { await hochladen(); } catch (e) { /* trotzdem abmelden */ }
    try { await anfrage("abmelden", {}); } catch (e) { /* Cookie läuft sonst ab */ }
    ersetzeLokaleDaten({}); // Spielstand des Kontos nicht im Browser liegen lassen
    loescheLokal(SYNC_KEY);
    loescheLokal(GAST_KEY);
    location.reload();
  }

  // ------------------------------------------------------------------ Kopfzeile
  function zeigeAngemeldet(nutzer) {
    badge.innerHTML = "";
    const name = document.createElement("span");
    name.className = "coin-badge";
    name.textContent = "👤 " + nutzer.name;
    const knopf = document.createElement("button");
    knopf.type = "button";
    knopf.className = "shop-btn";
    knopf.textContent = "Abmelden";
    knopf.addEventListener("click", abmelden);
    badge.append(name, knopf);
    badge.hidden = false;
  }
  function zeigeGast() {
    badge.innerHTML = "";
    const knopf = document.createElement("button");
    knopf.type = "button";
    knopf.className = "shop-btn";
    knopf.textContent = "Anmelden";
    knopf.addEventListener("click", () => { darfZurueck = true; zeigeAnmeldung(""); });
    badge.append(knopf);
    badge.hidden = false;
  }

  // ------------------------------------------------------------------ Spielstand hochladen
  let angemeldet = null;
  let timer = null;
  let hochgeladen = "";

  async function hochladen() {
    if (!angemeldet) return;
    const speicher = lokaleDaten();
    const text = JSON.stringify(speicher);
    if (text === hochgeladen) return;
    const d = await anfrage("daten", { speicher });
    hochgeladen = text;
    schreibeLokal(SYNC_KEY, JSON.stringify({ konto: angemeldet.id, stand: d.stand }));
  }
  function spaeterHochladen() {
    if (!angemeldet) return;
    clearTimeout(timer);
    timer = setTimeout(() => hochladen().catch(() => { /* nächstes Mal */ }), 1500);
  }

  // Jede Änderung an Coins, Designs, Fehlerliste usw. merken
  const altSet = Storage.prototype.setItem;
  const altRemove = Storage.prototype.removeItem;
  Storage.prototype.setItem = function (k, v) {
    altSet.call(this, k, v);
    if (this === window.localStorage && istSyncKey(k)) spaeterHochladen();
  };
  Storage.prototype.removeItem = function (k) {
    altRemove.call(this, k);
    if (this === window.localStorage && istSyncKey(k)) spaeterHochladen();
  };
  // Beim Schließen der Seite das Letzte noch schnell schicken
  window.addEventListener("pagehide", () => {
    if (!angemeldet || !navigator.sendBeacon) return;
    const text = JSON.stringify(lokaleDaten());
    if (text === hochgeladen) return;
    navigator.sendBeacon(API("daten"), new Blob([JSON.stringify({ speicher: JSON.parse(text) })], { type: "application/json" }));
  });

  // „Mein Heft“ geht nur mit Konto (die Fotos sollen nur dir gehören)
  document.addEventListener("click", (e) => {
    const knopf = e.target.closest && e.target.closest("#heft-btn");
    if (!knopf || angemeldet) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    darfZurueck = true;
    zeigeAnmeldung("Für „Mein Heft“ brauchst du ein Konto, damit deine Hefteinträge nur dir gehören.");
  }, true);

  // ------------------------------------------------------------------ Start
  async function start() {
    if (document.documentElement.classList.contains("ohne-server")) return; // kein Kurs-Server: ohne Konto
    let nutzer = null;
    try {
      nutzer = await anfrage("ich");
    } catch (e) {
      // Nur 419 heißt „nicht angemeldet“. 401 kommt vom Kurs-Login davor (z. B. in der installierten App,
      // wenn das Handy nicht mehr beim Kurs angemeldet ist): dann wie offline ohne Konto weiter, nichts löschen.
      if (e.status !== 419) return; // Server nicht erreichbar: App einfach ohne Konto laufen lassen
    }

    if (!nutzer) {
      // Waren im Browser noch Daten eines Kontos (z.B. Anmeldung abgelaufen)? Dann wegräumen.
      let sync = null;
      try { sync = JSON.parse(leseLokal(SYNC_KEY) || "null"); } catch (e) { /* kaputt */ }
      if (sync) { ersetzeLokaleDaten({}); loescheLokal(SYNC_KEY); location.reload(); return; }
      if (leseLokal(GAST_KEY) === "1") zeigeGast();
      else zeigeAnmeldung("");
      return;
    }

    // Angemeldet: ist der Spielstand im Browser aktuell?
    let sync = null;
    try { sync = JSON.parse(leseLokal(SYNC_KEY) || "null"); } catch (e) { /* kaputt */ }
    try {
      const server = await anfrage("daten");
      const fremd = !sync || sync.konto !== nutzer.id;
      const neuerAufServer = server.stand && (!sync || !sync.stand || server.stand > sync.stand);
      if (fremd || neuerAufServer) {
        // anderes Konto oder auf einem anderen Gerät weitergespielt: Server-Stand übernehmen
        if (server.speicher && Object.keys(server.speicher).length) {
          ersetzeLokaleDaten(server.speicher);
          schreibeLokal(SYNC_KEY, JSON.stringify({ konto: nutzer.id, stand: server.stand }));
          location.reload();
          return;
        }
        schreibeLokal(SYNC_KEY, JSON.stringify({ konto: nutzer.id, stand: server.stand || "" }));
      }
    } catch (e) { /* dann eben mit dem Stand im Browser */ }

    angemeldet = nutzer;
    hochgeladen = "";
    zeigeAngemeldet(nutzer);
    spaeterHochladen();
  }

  window.kontoInfo = () => angemeldet; // für andere Teile der App
  start();
})();

// Fortschritt mitnehmen: Coins, Designs, Rekorde, Fehlerliste, Notizen und Pad-Werk-Patterns
// als Datei speichern und auf einem anderen Gerät (oder unter einer anderen Adresse) wieder laden.
// Gespeichert wird alles in localStorage, dessen Name mit "mathe-" anfängt (wie beim Konto).
(function () {
  "use strict";

  const istAppKey = (k) => typeof k === "string" && /^mathe-[a-z0-9-]{1,40}$/.test(k);

  function alleDaten() {
    const daten = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (istAppKey(k)) daten[k] = localStorage.getItem(k);
      }
    } catch (e) { /* kein Speicher */ }
    return daten;
  }

  function coinsAus(daten) {
    try { return Number(JSON.parse(daten["mathe-fortschritt"] || "{}").coins) || 0; } catch (e) { return 0; }
  }

  // ------------------------------------------------------------------ Oberfläche
  const startKnopf = document.getElementById("start-btn");
  const startSeite = startKnopf && startKnopf.closest("section");
  if (!startSeite) return;

  const box = document.createElement("div");
  box.className = "umzug";
  box.innerHTML = `
    <hr class="divider">
    <p class="task-label">Fortschritt mitnehmen</p>
    <p class="start-text">Speichere Coins, Designs, Rekorde, Fehlerliste, Notizen und Pad-Werk-Patterns als Datei.
      Auf einem anderen Gerät oder unter einer neuen Adresse lädst du die Datei hier wieder.</p>
    <div class="umzug-knoepfe">
      <button type="button" class="topic-btn" data-umzug="sichern">💾 Fortschritt sichern</button>
      <button type="button" class="topic-btn" data-umzug="laden">📂 Fortschritt laden</button>
      <input type="file" accept=".json,application/json" hidden>
    </div>
    <p class="umzug-meldung" role="status" aria-live="polite" hidden></p>`;
  startSeite.appendChild(box);

  const stil = document.createElement("style");
  stil.textContent = `
    .umzug-knoepfe { display: flex; flex-wrap: wrap; gap: 10px; }
    .umzug-knoepfe .topic-btn { flex: 1 1 200px; }
    .umzug-meldung { margin-top: 10px; font-weight: 600; }`;
  document.head.appendChild(stil);

  const meldung = box.querySelector(".umzug-meldung");
  const datei = box.querySelector('input[type="file"]');
  function melde(text) {
    meldung.textContent = text;
    meldung.hidden = !text;
  }

  // ------------------------------------------------------------------ Sichern
  box.querySelector('[data-umzug="sichern"]').addEventListener("click", () => {
    const daten = alleDaten();
    if (!Object.keys(daten).length) {
      melde("Auf diesem Gerät ist noch kein Fortschritt gespeichert.");
      return;
    }
    const inhalt = JSON.stringify({ app: "mathe-training", version: 1, gesichert: new Date().toISOString(), daten });
    const heute = new Date().toISOString().slice(0, 10);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([inhalt], { type: "application/json" }));
    link.download = `mathe-fortschritt-${heute}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    melde(`Gesichert (${coinsAus(daten)} Coins). Die Datei liegt jetzt bei deinen Downloads.`);
  });

  // ------------------------------------------------------------------ Laden
  box.querySelector('[data-umzug="laden"]').addEventListener("click", () => {
    datei.value = "";
    datei.click();
  });
  datei.addEventListener("change", async () => {
    const f = datei.files && datei.files[0];
    if (!f) return;
    let paket = null;
    try { paket = JSON.parse(await f.text()); } catch (e) { /* unten */ }
    if (!paket || paket.app !== "mathe-training" || !paket.daten || typeof paket.daten !== "object") {
      melde("Das ist keine Fortschritt-Datei von Mathe-Training.");
      return;
    }
    const neu = Object.entries(paket.daten).filter(([k, v]) => istAppKey(k) && typeof v === "string");
    if (!neu.length) {
      melde("In der Datei ist kein Fortschritt.");
      return;
    }
    const datum = String(paket.gesichert || "").slice(0, 10).split("-").reverse().join(".");
    const ok = confirm(`Fortschritt vom ${datum || "?"} laden (${coinsAus(paket.daten)} Coins)?\n\nDein jetziger Fortschritt auf diesem Gerät wird dabei ersetzt.`);
    if (!ok) return;
    try {
      Object.keys(alleDaten()).forEach((k) => localStorage.removeItem(k));
      neu.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (e) {
      melde("Laden ging nicht: Der Speicher im Browser ist voll oder gesperrt.");
      return;
    }
    melde("Geladen! Die App startet neu …");
    setTimeout(() => location.reload(), 700);
  });
})();

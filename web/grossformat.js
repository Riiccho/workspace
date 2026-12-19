// Großformat für alle Mini-Spiele, am PC und am Handy.
// Das Spiel füllt den ganzen Bildschirm (Erklärtexte werden ausgeblendet, das Spielfeld so groß
// wie möglich). Wo der Browser echtes Vollbild kann (PC, Android), wird es zusätzlich benutzt.
// Am iPhone gibt es kein echtes Vollbild für Webseiten, dort füllt das Spiel einfach die Seite.
(function () {
  "use strict";

  const SPIELE = [
    { id: "spiel-screen", quer: true },
    { id: "rhythmus-screen", quer: true },
    { id: "combo-screen", quer: false },
    { id: "sampler-screen", quer: false }
  ];

  const stil = document.createElement("style");
  stil.textContent = `
    html.gross-offen, html.gross-offen body { overflow: hidden !important; }
    section.gross-aktiv {
      position: fixed !important; inset: 0; z-index: 1000;
      width: 100vw !important; max-width: none !important; height: 100vh; height: 100dvh;
      margin: 0 !important; border-radius: 0 !important; border: 0 !important;
      padding: max(10px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(10px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)) !important;
      overflow-y: auto; overscroll-behavior: contain;
      display: flex; flex-direction: column; align-items: center; gap: 6px;
      text-align: center;
    }
    section.gross-aktiv > * { width: 100%; max-width: 1400px; margin-top: 0 !important; margin-bottom: 0 !important; }
    section.gross-aktiv .start-text,
    section.gross-aktiv p.stufen-info:not([id]),
    section.gross-aktiv > .task-label { display: none !important; }
    section.gross-aktiv .start-title { font-size: 1.15rem; margin: 0; }
    section.gross-aktiv .quiz-top, section.gross-aktiv .spiel-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    section.gross-aktiv .primary-btn, section.gross-aktiv .next-btn { max-width: 420px; }

    /* Spielfelder so groß wie möglich, ohne dass man scrollen muss */
    #spiel-screen.gross-aktiv .spiel-canvas {
      width: min(100%, calc((100vh - 210px) * 640 / 260)); width: min(100%, calc((100dvh - 210px) * 640 / 260));
      margin: 0 auto !important;
    }
    #rhythmus-screen.gross-aktiv #rhythmus-frei { display: flex; flex-direction: column; align-items: center; gap: 6px; }
    #rhythmus-screen.gross-aktiv #rhythmus-frei[hidden] { display: none !important; }
    #rhythmus-screen.gross-aktiv #rhythmus-frei > * { width: 100%; margin: 0; }
    #rhythmus-screen.gross-aktiv #rhythmus-genres { display: flex; flex-wrap: nowrap; overflow-x: auto; gap: 6px; }
    #rhythmus-screen.gross-aktiv #rhythmus-genres > * { flex: 0 0 auto; padding: 6px 12px; }
    #rhythmus-screen.gross-aktiv .spiel-canvas {
      width: min(100%, calc((100vh - 250px) * 640 / 360)); width: min(100%, calc((100dvh - 250px) * 640 / 360));
      margin: 0 auto !important;
    }
    #combo-screen.gross-aktiv .combo-buehne {
      max-width: min(100%, calc((100vh - 400px) * 1.25)); max-width: min(100%, calc((100dvh - 400px) * 1.25));
      min-width: 180px; margin: 0 auto !important;
    }
    #combo-screen.gross-aktiv .combo-takt { max-width: 900px; margin: 0 auto !important; }
    #combo-screen.gross-aktiv .combo-moves { max-width: 900px; }
    #combo-screen.gross-aktiv .combo-moves button { min-height: 64px; font-size: 1.05rem; }

    .gross-dreh { display: none; margin: 0; padding: 6px 10px; border-radius: 10px;
      background: var(--tip-bg, #fffaeb); color: var(--tip-ink, var(--ink)); font-size: 0.9rem; }
    @media (orientation: portrait) and (max-width: 700px) {
      section.gross-aktiv.gross-quer .gross-dreh { display: block; }
    }
    .gross-btn { white-space: nowrap; }

    /* ---------- Handy quer: der Bildschirm ist nur ca. 350 px hoch. Alles, was nicht
       zum Spielen nötig ist, weg, Knöpfe nebeneinander, Spielfeld bekommt fast die ganze Höhe. */
    @media (orientation: landscape) and (max-height: 560px) {
      section.gross-aktiv {
        flex-direction: row; flex-wrap: wrap; justify-content: center; align-content: flex-start;
        gap: 4px 8px; padding-top: max(4px, env(safe-area-inset-top)) !important; padding-bottom: max(4px, env(safe-area-inset-bottom)) !important;
      }
      section.gross-aktiv .start-title,
      section.gross-aktiv .gross-dreh,
      section.gross-aktiv .spiel-ziel,
      section.gross-aktiv #rhythmus-frei > .task-label { display: none !important; }
      section.gross-aktiv .quiz-top, section.gross-aktiv .spiel-top { min-height: 0; }
      section.gross-aktiv .quiz-top .text-btn, section.gross-aktiv .spiel-top .text-btn { padding: 2px 8px; min-height: 0; }
      /* Meldung einzeilig und neben den Knöpfen statt darüber */
      section.gross-aktiv .stufen-info[id] {
        width: auto !important; flex: 1 1 220px; align-self: center; text-align: left;
        font-size: 0.82rem; line-height: 1.25; max-height: 2.5em; overflow: hidden;
      }
      section.gross-aktiv .combo-status { font-size: 0.9rem; }
      section.gross-aktiv .primary-btn, section.gross-aktiv .next-btn, section.gross-aktiv > .text-btn,
      #rhythmus-screen.gross-aktiv #rhythmus-frei > button {
        width: auto !important; flex: 0 0 auto; height: 38px; min-height: 0; padding: 0 16px; font-size: 0.9rem;
      }
      /* Während eine Runde läuft: den grauen „Läuft …“-Knopf ausblenden (Abbrechen bleibt) */
      #spiel-screen.gross-aktiv:has(#spiel-abbruch:not([hidden])) #spiel-start,
      #rhythmus-screen.gross-aktiv:has(#rhythmus-abbruch:not([hidden])) #rhythmus-start,
      #combo-screen.gross-aktiv:has(#combo-buehne:not([data-phase="aus"])) #combo-start { display: none !important; }

      #spiel-screen.gross-aktiv .spiel-canvas {
        width: min(100%, calc((100vh - 92px) * 640 / 260)); width: min(100%, calc((100dvh - 92px) * 640 / 260));
      }

      #rhythmus-screen.gross-aktiv #rhythmus-frei { flex-direction: row; flex-wrap: wrap; justify-content: center; gap: 4px 8px; }
      #rhythmus-screen.gross-aktiv .spiel-canvas {
        width: min(100%, calc((100vh - 140px) * 640 / 360)); width: min(100%, calc((100dvh - 140px) * 640 / 360));
      }
      /* Während des Liedes keine Genre-Auswahl: dann wird das Spielfeld noch größer */
      #rhythmus-screen.gross-aktiv:has(#rhythmus-abbruch:not([hidden])) #rhythmus-genres { display: none !important; }
      #rhythmus-screen.gross-aktiv:has(#rhythmus-abbruch:not([hidden])) .spiel-canvas {
        width: min(100%, calc((100vh - 96px) * 640 / 360)); width: min(100%, calc((100dvh - 96px) * 640 / 360));
      }

      /* Combo-Kette quer: B-Boy links, Beat-Leiste und Moves rechts */
      #combo-screen.gross-aktiv { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); align-content: start; gap: 4px 12px; }
      #combo-screen.gross-aktiv > * { grid-column: 2; max-width: none; }
      #combo-screen.gross-aktiv > .quiz-top { grid-column: 1 / -1; }
      #combo-screen.gross-aktiv .combo-buehne {
        grid-column: 1; grid-row: 2 / span 12; align-self: center;
        width: min(100%, calc((100vh - 60px) * 1.25)); width: min(100%, calc((100dvh - 60px) * 1.25));
        max-width: none; min-width: 0;
      }
      #combo-screen.gross-aktiv .combo-moves button { min-height: 48px; }
      #combo-screen.gross-aktiv .combo-moves { margin: 0; gap: 6px; }
    }
  `;
  document.head.appendChild(stil);

  let offen = null; // Abschnitt, der gerade im Großformat ist

  const vollbildElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;

  async function vollbildAn() {
    const el = document.documentElement;
    try {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    } catch (e) { /* nicht erlaubt (z.B. iPhone): dann nur die Seite füllen */ }
  }
  async function vollbildAus() {
    if (!vollbildElement()) return;
    try {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) { /* egal */ }
  }

  function knoepfe(seite) {
    return seite.querySelectorAll(".gross-btn");
  }
  function beschrifte(seite, an) {
    knoepfe(seite).forEach((b) => {
      b.textContent = an ? "✕ Normalgröße" : "⛶ Großformat";
      b.setAttribute("aria-pressed", an ? "true" : "false");
    });
  }

  async function an(spiel) {
    const seite = document.getElementById(spiel.id);
    if (offen && offen !== seite) aus();
    offen = seite;
    seite.classList.add("gross-aktiv");
    seite.classList.toggle("gross-quer", spiel.quer);
    document.documentElement.classList.add("gross-offen");
    beschrifte(seite, true);
    seite.scrollTop = 0;
    await vollbildAn();
    // Android im Vollbild: Handy für breite Spiele quer stellen
    if (spiel.quer && vollbildElement() && screen.orientation && screen.orientation.lock) {
      screen.orientation.lock("landscape").catch(() => { /* geht nicht überall */ });
    }
    window.dispatchEvent(new Event("resize"));
  }

  function aus() {
    if (!offen) return;
    const seite = offen;
    offen = null;
    seite.classList.remove("gross-aktiv", "gross-quer");
    document.documentElement.classList.remove("gross-offen");
    beschrifte(seite, false);
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { /* egal */ }
    vollbildAus();
    window.dispatchEvent(new Event("resize"));
  }

  SPIELE.forEach((spiel) => {
    const seite = document.getElementById(spiel.id);
    if (!seite) return;

    // Knopf oben neben "Zu den Spielen". Den alten Knopf im Beat-Hüpfer ersetzen.
    const alt = seite.querySelector("#spiel-gross-btn");
    const knopf = document.createElement("button");
    knopf.type = "button";
    knopf.className = "text-btn gross-btn";
    if (alt) {
      knopf.id = "spiel-gross-btn"; // gleiche id, damit index.html den Knopf weiter findet
      alt.replaceWith(knopf);
    } else {
      const oben = seite.querySelector(".quiz-top, .spiel-top");
      if (oben) {
        oben.style.display = "flex";
        oben.style.justifyContent = "space-between";
        oben.style.alignItems = "center";
        oben.appendChild(knopf);
      } else {
        seite.prepend(knopf);
      }
    }
    knopf.addEventListener("click", () => {
      knopf.blur(); // sonst löst die Leertaste im Spiel den Knopf nochmal aus
      if (offen === seite) aus(); else an(spiel);
    });

    const dreh = document.createElement("p");
    dreh.className = "gross-dreh";
    dreh.textContent = "Tipp: Dreh dein Handy quer, dann wird das Spielfeld noch größer.";
    const titel = seite.querySelector(".start-title");
    if (titel) titel.after(dreh);

    beschrifte(seite, false);

    // Spiel verlassen (Zurück, Kopfzeile …): Großformat beenden
    new MutationObserver(() => { if (seite.hidden && offen === seite) aus(); })
      .observe(seite, { attributes: true, attributeFilter: ["hidden"] });
  });

  // Vollbild mit Esc oder Zurück-Geste verlassen: auch Großformat beenden
  ["fullscreenchange", "webkitfullscreenchange"].forEach((ereignis) =>
    document.addEventListener(ereignis, () => { if (!vollbildElement() && offen) aus(); }));

  // Esc ohne echtes Vollbild (z.B. iPhone mit Tastatur) beendet das Großformat
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && offen && !vollbildElement()) aus(); });
})();

// Web-App: meldet den Service Worker an (damit die App ohne Internet startet), zeigt den
// Knopf „App installieren“ und einen Hinweis, wenn keine Verbindung zum Server besteht.
(function () {
  "use strict";
  // Adresse ohne Benutzername/Passwort (sonst klappt es nicht, wenn die Seite mit name:passwort@ geöffnet wurde)
  const adresse = (pfad) => new URL(pfad, location.origin + location.pathname).href;

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register(adresse("sw.js"), { scope: adresse("./") }).catch(() => {
        /* ohne Service Worker läuft die App trotzdem, nur nicht offline */
      });
    });
  }

  // nach dem Neu-Anmelden die Adresse aufräumen
  if (new URLSearchParams(location.search).has("anmelden")) {
    history.replaceState(null, "", location.pathname + location.hash);
  }

  // ------------------------------------------------------------ Installieren
  const knopf = document.getElementById("installieren-btn");
  const hinweis = document.getElementById("installieren-hinweis");
  const modus = (m) => Boolean(window.matchMedia && window.matchMedia(`(display-mode: ${m})`).matches);
  const alsApp = () => modus("standalone") || modus("fullscreen") || navigator.standalone === true;
  const istIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let angebot = null;

  if (knopf && hinweis) {
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault(); // erst anbieten, wenn man auf den Knopf tippt
      angebot = event;
      if (!alsApp()) knopf.hidden = false;
    });
    window.addEventListener("appinstalled", () => {
      angebot = null;
      knopf.hidden = true;
      hinweis.hidden = false;
      hinweis.textContent = "Fertig! Mathe-Training ist jetzt auf deinem Startbildschirm.";
    });
    if (istIOS && !alsApp()) knopf.hidden = false;

    knopf.addEventListener("click", async () => {
      if (angebot) {
        const frage = angebot;
        angebot = null;
        frage.prompt();
        const wahl = await frage.userChoice.catch(() => null);
        if (wahl && wahl.outcome === "accepted") knopf.hidden = true;
        return;
      }
      hinweis.textContent = istIOS
        ? "So geht’s auf dem iPhone oder iPad: In Safari unten auf „Teilen“ tippen (Viereck mit Pfeil nach oben), dann „Zum Home-Bildschirm“."
        : "Öffne das Menü deines Browsers (⋮) und wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.";
      hinweis.hidden = !hinweis.hidden;
    });
  }

  // ------------------------------------------------------------ Farbe der Statusleiste passt zum Design
  const farbe = document.querySelector('meta[name="theme-color"]');
  function farbeAnpassen() {
    const bg = getComputedStyle(document.body).getPropertyValue("--bg").trim();
    if (farbe && bg && !bg.startsWith("rgba")) farbe.setAttribute("content", bg);
  }
  farbeAnpassen();
  if (window.MutationObserver) {
    new MutationObserver(farbeAnpassen).observe(document.body, { attributes: true, attributeFilter: ["data-design"] });
  }

  // ------------------------------------------------------------ Verbindung
  const netz = document.getElementById("netz-hinweis");
  function zeige(art) {
    if (!netz) return;
    netz.replaceChildren();
    netz.hidden = !art;
    if (art === "offline") {
      netz.textContent = "Du bist offline. Üben, Fehlertraining und Spiele gehen trotzdem. KI-Aufgaben, Heft und Konto brauchen Internet.";
    } else if (art === "anmelden") {
      netz.append("Für KI-Aufgaben, Heft und Konto musst du dich wieder beim Kurs anmelden. ");
      const link = document.createElement("a");
      link.href = "./?anmelden=1";
      link.textContent = "Jetzt anmelden";
      netz.append(link);
    }
  }
  const ohneServer = document.documentElement.classList.contains("ohne-server");
  async function pruefeVerbindung() {
    if (ohneServer) return; // nichts nachzufragen, alles läuft im Browser
    if (navigator.onLine === false) {
      zeige("offline");
      return;
    }
    try {
      const antwort = await fetch(location.origin + "/api/health", { cache: "no-store" });
      zeige(antwort.status === 401 ? "anmelden" : "");
    } catch (e) {
      zeige("offline");
    }
  }
  window.addEventListener("online", pruefeVerbindung);
  window.addEventListener("offline", () => zeige("offline"));
  pruefeVerbindung();
})();

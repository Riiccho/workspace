// ===========================================================================
// Werkzeuge beim Rechnen:
//  - Notizblock zum Mitschreiben (Text) und Rechenblatt zum Zeichnen mit Finger/Maus
//  - Taschenrechner, aber nur bei KI-Aufgaben und Aufgaben aus „Mein Heft“
//    (bei den festen Aufgaben soll man selbst rechnen, das ist ja die Übung)
// ===========================================================================
(function () {
  "use strict";

  const stil = document.createElement("style");
  stil.textContent = `
    .wz-leiste { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }
    .wz-knopf { padding: 8px 14px; border: 2px solid var(--line); border-radius: 999px; background: var(--card);
      color: var(--ink); font-weight: 600; font-size: 0.92rem; }
    .wz-knopf[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); }
    .wz-panel { margin-top: 12px; padding: 14px; border: 2px solid var(--line); border-radius: 16px; background: var(--card); }
    .wz-anzeige { width: 100%; height: 54px; padding: 0 14px; border: 2px solid var(--line); border-radius: 12px;
      font: inherit; font-size: 1.35rem; text-align: right; color: var(--ink); background: var(--card); }
    .wz-ergebnis { min-height: 1.4em; margin: 6px 2px 10px; text-align: right; color: var(--muted); font-size: 0.95rem; }
    .wz-tasten { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
    .wz-wiss { grid-template-columns: repeat(6, 1fr); margin-bottom: 10px; }
    .wz-wiss button { height: 38px; font-size: 0.9rem; }
    .wz-status { display: flex; justify-content: space-between; margin: 0 2px 6px; color: var(--muted); font-size: 0.8rem; font-weight: 700; }
    .wz-verlauf { margin: 8px 0 0; padding-left: 20px; }
    .wz-verlauf li { margin: 2px 0; }
    .wz-verlauf .text-btn { text-align: left; }
    @media (max-width: 420px) { .wz-tasten button { height: 42px; font-size: 0.95rem; } .wz-wiss button { height: 36px; font-size: 0.8rem; padding: 0; } }
    .wz-tasten button { height: 46px; border: 1px solid var(--line); border-radius: 10px; background: var(--card);
      color: var(--ink); font-size: 1.05rem; font-weight: 600; }
    .wz-tasten button.wz-op { color: var(--accent); }
    .wz-tasten button.wz-gleich { background: var(--accent); color: #fff; border-color: var(--accent); }
    .wz-unten { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 10px; }
    .wz-text { width: 100%; min-height: 110px; padding: 10px 12px; border: 2px solid var(--tip-border, var(--line));
      border-radius: 12px; font: inherit; line-height: 1.5; color: var(--ink); background: var(--tip-bg, var(--card)); resize: vertical; }
    .wz-tafel { display: block; width: 100%; height: 240px; margin-top: 10px; border: 2px dashed var(--line); border-radius: 12px;
      background: var(--card); touch-action: none; cursor: crosshair; }
    .wz-reiter { display: flex; gap: 8px; margin-bottom: 10px; }
  `;
  document.head.appendChild(stil);

  // ------------------------------------------------------------ Rechnen
  // Eigener wissenschaftlicher Rechner (kein eval).
  // Kann: + − × ÷ ^ Klammern, √ ∛ ʸ√, x² x³ x⁻¹, sin cos tan (+ Umkehrfunktionen) in DEG oder RAD,
  // ln log eˣ 10ˣ, x! nCr nPr, %, |x|, EE (mal 10 hoch), π e, Ans und Speicher.
  const FUNKTIONEN = ["asin", "acos", "atan", "sin", "cos", "tan", "abs", "ln", "log", "Ans", "nCr", "nPr"];
  let winkelGrad = true; // true = DEG, false = RAD

  function zerlege(text) {
    const s = String(text)
      .replace(/\s+/g, "")
      .replace(/,/g, ".")
      .replace(/[×*·]/g, "*")
      .replace(/[÷:/]/g, "/")
      .replace(/[−–]/g, "-")
      .replace(/sin⁻¹/g, "asin").replace(/cos⁻¹/g, "acos").replace(/tan⁻¹/g, "atan");
    const teile = [];
    let i = 0;
    while (i < s.length) {
      const rest = s.slice(i);
      const zahl = /^(\d+\.?\d*|\.\d+)/.exec(rest);
      if (zahl) { teile.push({ art: "zahl", wert: Number(zahl[0]) }); i += zahl[0].length; continue; }
      const name = FUNKTIONEN.find((f) => rest.startsWith(f));
      if (name) { teile.push({ art: name === "Ans" ? "ans" : (name === "nCr" || name === "nPr" ? "op" : "funktion"), wert: name }); i += name.length; continue; }
      if (rest.startsWith("⁻¹")) { teile.push({ art: "op", wert: "⁻¹" }); i += 2; continue; }
      if (rest.startsWith("ʸ√")) { teile.push({ art: "op", wert: "ʸ√" }); i += 2; continue; }
      const z = s[i];
      if (z === "π") teile.push({ art: "zahl", wert: Math.PI });
      else if (z === "e") teile.push({ art: "zahl", wert: Math.E });
      else if (z === "√" || z === "∛") teile.push({ art: "funktion", wert: z });
      else if ("+-*/^()!%²³E".includes(z)) teile.push({ art: "op", wert: z });
      else throw new Error(`Das Zeichen „${z}“ kenne ich nicht.`);
      i += 1;
    }
    return teile;
  }

  function fakultaet(n) {
    if (!Number.isInteger(n) || n < 0) throw new Error("x! gibt es nur für ganze Zahlen ab 0.");
    if (n > 170) throw new Error("Die Zahl ist zu groß für x!.");
    let w = 1;
    for (let k = 2; k <= n; k++) w *= k;
    return w;
  }

  function nueber(n, k, mitReihenfolge) {
    if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || k < 0 || k > n) {
      throw new Error("nCr und nPr brauchen ganze Zahlen mit n ≥ r ≥ 0.");
    }
    let w = 1;
    for (let j = 0; j < k; j++) w = (w * (n - j)) / (mitReihenfolge ? 1 : j + 1);
    return Math.round(w);
  }

  function rechneFunktion(name, x) {
    const rad = winkelGrad ? (x * Math.PI) / 180 : x;
    const zuWinkel = (w) => (winkelGrad ? (w * 180) / Math.PI : w);
    switch (name) {
      case "sin": return Math.sin(rad);
      case "cos": return Math.cos(rad);
      case "tan":
        if (winkelGrad && Math.abs(((x % 180) + 180) % 180 - 90) < 1e-9) throw new Error(`tan(${x}°) ist nicht definiert.`);
        return Math.tan(rad);
      case "asin":
      case "acos":
        if (x < -1 || x > 1) throw new Error(`${name === "asin" ? "sin⁻¹" : "cos⁻¹"} geht nur für Zahlen zwischen −1 und 1.`);
        return zuWinkel(name === "asin" ? Math.asin(x) : Math.acos(x));
      case "atan": return zuWinkel(Math.atan(x));
      case "ln":
      case "log":
        if (x <= 0) throw new Error("Logarithmen gibt es nur für Zahlen größer als 0.");
        return name === "ln" ? Math.log(x) : Math.log10(x);
      case "abs": return Math.abs(x);
      case "√":
        if (x < 0) throw new Error("Aus einer negativen Zahl kann man keine Quadratwurzel ziehen.");
        return Math.sqrt(x);
      case "∛": return Math.cbrt(x);
      default: throw new Error("Unbekannte Funktion.");
    }
  }

  function berechne(eingabe, ans = null) {
    const t = zerlege(eingabe);
    if (t.length === 0) return null;
    let i = 0;
    const fehler = () => { throw new Error("Das kann ich nicht ausrechnen. Prüf die Eingabe (Klammern, Rechenzeichen)."); };
    const ist = (art, wert) => t[i] && t[i].art === art && (wert === undefined || t[i].wert === wert);
    const startetWert = () => ist("zahl") || ist("ans") || ist("funktion") || ist("op", "(");

    function primaer() {
      if (ist("zahl")) return t[i++].wert;
      if (ist("ans")) {
        i++;
        if (ans === null) throw new Error("Es gibt noch kein letztes Ergebnis (Ans).");
        return ans;
      }
      if (ist("op", "(")) {
        i++;
        const w = summe();
        if (ist("op", ")")) i++; // fehlende schließende Klammern am Ende verzeihen
        else if (i < t.length) fehler();
        return w;
      }
      if (ist("funktion")) {
        const name = t[i++].wert;
        // sin(30)² = (sin 30)²: steht eine Klammer direkt dahinter, gilt nur die Klammer als Argument
        return rechneFunktion(name, ist("op", "(") ? primaer() : unaer());
      }
      return fehler();
    }

    function nachgestellt() {
      let w = primaer();
      for (;;) {
        if (ist("op", "!")) { i++; w = fakultaet(w); }
        else if (ist("op", "%")) { i++; w /= 100; }
        else if (ist("op", "²")) { i++; w = w * w; }
        else if (ist("op", "³")) { i++; w = w * w * w; }
        else if (ist("op", "⁻¹")) {
          i++;
          if (w === 0) throw new Error("0 hat keinen Kehrwert.");
          w = 1 / w;
        } else if (ist("op", "E")) {
          i++;
          let vorzeichen = 1;
          if (ist("op", "-")) { i++; vorzeichen = -1; } else if (ist("op", "+")) i++;
          if (!ist("zahl")) fehler();
          w *= Math.pow(10, vorzeichen * t[i++].wert);
        } else break;
      }
      return w;
    }

    function potenz() {
      const basis = nachgestellt();
      if (ist("op", "^")) {
        i++;
        const hoch = unaer();
        const w = Math.pow(basis, hoch);
        if (Number.isNaN(w)) throw new Error("Diese Potenz ist keine reelle Zahl (negative Basis mit Kommazahl als Hochzahl).");
        return w;
      }
      return basis;
    }

    function unaer() {
      if (ist("op", "-")) { i++; return -unaer(); }
      if (ist("op", "+")) { i++; return unaer(); }
      return potenz();
    }

    function produkt() {
      let w = unaer();
      for (;;) {
        if (ist("op", "*") || ist("op", "/") || ist("op", "nCr") || ist("op", "nPr") || ist("op", "ʸ√")) {
          const op = t[i++].wert;
          const r = unaer();
          if (op === "*") w *= r;
          else if (op === "/") {
            if (r === 0) throw new Error("Durch 0 kann man nicht teilen.");
            w /= r;
          } else if (op === "nCr" || op === "nPr") w = nueber(w, r, op === "nPr");
          else {
            // w ʸ√ r = w-te Wurzel aus r
            if (w === 0) throw new Error("Die 0. Wurzel gibt es nicht.");
            if (r < 0 && Number.isInteger(w) && w % 2 === 1) w = -Math.pow(-r, 1 / w);
            else if (r < 0) throw new Error("Gerade Wurzeln aus negativen Zahlen gibt es nicht.");
            else w = Math.pow(r, 1 / w);
          }
        } else if (startetWert()) {
          w *= unaer(); // 2π, 3(4+1), 2sin(30) als Malnehmen lesen
        } else break;
      }
      return w;
    }

    function summe() {
      let w = produkt();
      while (ist("op", "+") || ist("op", "-")) {
        const op = t[i++].wert;
        const r = produkt();
        w = op === "+" ? w + r : w - r;
      }
      return w;
    }

    const w = summe();
    if (i < t.length || !Number.isFinite(w)) fehler();
    return Math.abs(w) < 1e-13 ? 0 : w;
  }

  function schoen(w) {
    if (w === null) return "";
    const gerundet = Number(w.toPrecision(12));
    if (gerundet !== 0 && (Math.abs(gerundet) >= 1e12 || Math.abs(gerundet) < 1e-6)) {
      const [m, e] = gerundet.toExponential(8).split("e");
      return `${Number(m)}E${Number(e)}`.replace(".", ",");
    }
    return String(gerundet).replace(".", ",");
  }

  // Dezimalzahl als Bruch, z. B. 0,375 -> 3/8 (nur wenn es genau passt)
  function alsBruch(w) {
    if (!Number.isFinite(w) || Number.isInteger(w)) return null;
    let h1 = 1, h0 = 0, k1 = 0, k0 = 1, x = Math.abs(w);
    for (let n = 0; n < 30; n++) {
      const a = Math.floor(x);
      [h1, h0] = [a * h1 + h0, h1];
      [k1, k0] = [a * k1 + k0, k1];
      if (k1 > 10000) return null;
      if (Math.abs(Math.abs(w) - h1 / k1) < 1e-10) {
        const ganz = Math.floor(h1 / k1);
        const zaehler = h1 % k1;
        const vz = w < 0 ? "−" : "";
        return ganz > 0 ? `${vz}${h1}/${k1}  (= ${vz}${ganz} ${zaehler}/${k1})` : `${vz}${h1}/${k1}`;
      }
      x = 1 / (x - a);
      if (!Number.isFinite(x)) return null;
    }
    return null;
  }

  function baueRechner(antwortFeld) {
    const panel = document.createElement("div");
    panel.className = "wz-panel";
    panel.hidden = true;
    panel.innerHTML = `
      <div class="wz-status"><span class="wz-modus"></span><span class="wz-speicher"></span></div>
      <label class="sr-only">Rechnung</label>
      <input class="wz-anzeige" type="text" inputmode="none" autocomplete="off" spellcheck="false" placeholder="z. B. 3,5 × sin(30)">
      <p class="wz-ergebnis" aria-live="polite"></p>
      <div class="wz-tasten wz-wiss"></div>
      <div class="wz-tasten wz-basis"></div>
      <div class="wz-unten">
        <button type="button" class="text-btn" data-wz="uebernehmen">Ergebnis als Antwort eintragen</button>
        <button type="button" class="text-btn" data-wz="verlauf">Verlauf</button>
      </div>
      <ol class="wz-verlauf" hidden></ol>`;
    const anzeige = panel.querySelector(".wz-anzeige");
    const ergebnis = panel.querySelector(".wz-ergebnis");
    const verlauf = panel.querySelector(".wz-verlauf");
    let letztes = null;
    let speicher = 0;
    let neuBeginnen = false; // nach "=" beginnt eine Zahl eine neue Rechnung
    const liste = [];

    if (!matchMedia("(pointer: coarse)").matches) anzeige.removeAttribute("inputmode");

    // [Beschriftung, was eingefügt wird oder Befehl, Hilfetext]
    const wiss = [
      ["DEG", "#modus", "Winkel in Grad oder im Bogenmaß"], ["sin", "sin(", "Sinus"], ["cos", "cos(", "Kosinus"], ["tan", "tan(", "Tangens"], ["π", "π", "Kreiszahl Pi"], ["e", "e", "Eulersche Zahl"],
      ["sin⁻¹", "sin⁻¹(", "Arkussinus: Winkel zum Sinuswert"], ["cos⁻¹", "cos⁻¹(", "Arkuskosinus"], ["tan⁻¹", "tan⁻¹(", "Arkustangens"], ["ln", "ln(", "natürlicher Logarithmus"], ["log", "log(", "Zehnerlogarithmus"], ["eˣ", "e^(", "e hoch x"],
      ["x²", "²", "Quadrat"], ["x³", "³", "hoch 3"], ["xʸ", "^", "Potenz: x hoch y"], ["10ˣ", "10^(", "10 hoch x"], ["√", "√(", "Quadratwurzel"], ["∛", "∛(", "Kubikwurzel"],
      ["ʸ√x", "ʸ√", "y-te Wurzel: erst y, dann ʸ√, dann x (z. B. 4ʸ√81)"], ["x⁻¹", "⁻¹", "Kehrwert 1/x"], ["x!", "!", "Fakultät"], ["%", "%", "Prozent (durch 100)"], ["|x|", "abs(", "Betrag"], ["EE", "E", "mal 10 hoch, z. B. 3E5 = 300000"],
      ["nCr", "nCr", "Kombinationen: n über r"], ["nPr", "nPr", "Variationen"], ["(", "(", ""], [")", ")", ""], ["±", "#vorzeichen", "Vorzeichen wechseln"], ["a/b", "#bruch", "Ergebnis als Bruch zeigen"]
    ];
    const basis = [
      ["MC", "#mc", "Speicher löschen"], ["MR", "#mr", "Speicher abrufen"], ["M+", "#mplus", "Ergebnis zum Speicher addieren"], ["M−", "#mminus", "Ergebnis vom Speicher abziehen"], ["AC", "#ac", "alles löschen"],
      ["7", "7"], ["8", "8"], ["9", "9"], ["⌫", "#zurueck", "letztes Zeichen löschen"], ["÷", "÷"],
      ["4", "4"], ["5", "5"], ["6", "6"], ["×", "×"], ["−", "−"],
      ["1", "1"], ["2", "2"], ["3", "3"], ["+", "+"], ["Ans", "Ans", "letztes Ergebnis"],
      ["0", "0"], ["00", "00"], [",", ","], ["=", "#gleich", "ausrechnen"]
    ];
    function knoepfe(ziel, liste2, gleichBreit) {
      const feld = panel.querySelector(ziel);
      liste2.forEach(([text, was, hilfe]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = text;
        if (hilfe) b.title = hilfe;
        if (!/^[\d,]+$|^00$/.test(text)) b.className = "wz-op";
        if (was === "#gleich") { b.className = "wz-gleich"; if (gleichBreit) b.style.gridColumn = "span 2"; }
        if (was === "#modus") b.dataset.modus = "1";
        b.addEventListener("click", () => taste(was));
        feld.appendChild(b);
      });
    }
    knoepfe(".wz-wiss", wiss);
    knoepfe(".wz-basis", basis, true);

    function zeigeStatus() {
      panel.querySelector(".wz-modus").textContent = winkelGrad ? "DEG (Grad)" : "RAD (Bogenmaß)";
      panel.querySelector('[data-modus="1"]').textContent = winkelGrad ? "DEG" : "RAD";
      panel.querySelector(".wz-speicher").textContent = speicher !== 0 ? `M = ${schoen(speicher)}` : "";
    }

    function zeigeVorschau() {
      try {
        const w = berechne(anzeige.value, letztes);
        ergebnis.textContent = w === null ? "" : `= ${schoen(w)}`;
      } catch (e) {
        ergebnis.textContent = "";
      }
    }

    function aktuellerWert() {
      try {
        const w = berechne(anzeige.value, letztes);
        if (w !== null) return w;
      } catch (e) { /* letztes nehmen */ }
      return letztes;
    }

    function rechnen() {
      try {
        const rechnung = anzeige.value;
        const w = berechne(rechnung, letztes);
        if (w === null) return;
        letztes = w;
        ergebnis.textContent = `${rechnung} =`;
        anzeige.value = schoen(w);
        neuBeginnen = true;
        liste.unshift({ rechnung, ergebnis: schoen(w) });
        if (liste.length > 8) liste.pop();
        zeigeVerlauf();
      } catch (e) {
        ergebnis.textContent = e.message;
      }
    }

    function zeigeVerlauf() {
      verlauf.replaceChildren();
      liste.forEach((eintrag) => {
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.className = "text-btn";
        b.textContent = `${eintrag.rechnung} = ${eintrag.ergebnis}`;
        b.title = "Rechnung wieder in die Anzeige holen";
        b.addEventListener("click", () => { anzeige.value = eintrag.rechnung; neuBeginnen = false; zeigeVorschau(); });
        li.appendChild(b);
        verlauf.appendChild(li);
      });
    }

    function taste(was) {
      if (was === "#ac") { anzeige.value = ""; ergebnis.textContent = ""; neuBeginnen = false; return; }
      if (was === "#gleich") { rechnen(); return; }
      if (was === "#modus") { winkelGrad = !winkelGrad; zeigeStatus(); zeigeVorschau(); return; }
      if (was === "#mc") { speicher = 0; zeigeStatus(); return; }
      if (was === "#mr") { was = speicher < 0 ? `(${schoen(speicher)})` : schoen(speicher); }
      if (was === "#mplus" || was === "#mminus") {
        const w = aktuellerWert();
        if (w !== null) { speicher += was === "#mplus" ? w : -w; zeigeStatus(); }
        return;
      }
      if (was === "#bruch") {
        const w = aktuellerWert();
        const b = w === null ? null : alsBruch(w);
        ergebnis.textContent = w === null ? "" : (b ? `= ${b}` : `${schoen(w)} lässt sich nicht als einfacher Bruch schreiben.`);
        return;
      }
      if (was === "#vorzeichen") {
        const v = anzeige.value.trim();
        if (/^-?[\d,]+$/.test(v.replace("−", "-"))) anzeige.value = v.startsWith("−") || v.startsWith("-") ? v.slice(1) : `−${v}`;
        else anzeige.value += "(−";
        neuBeginnen = false;
        zeigeVorschau();
        return;
      }
      if (was === "#zurueck") {
        const v = anzeige.value;
        const langeTeile = ["sin⁻¹(", "cos⁻¹(", "tan⁻¹(", "sin(", "cos(", "tan(", "abs(", "log(", "ln(", "Ans", "nCr", "nPr", "⁻¹", "ʸ√", "√(", "∛(", "e^(", "10^("];
        const teil = langeTeile.find((x) => v.endsWith(x));
        anzeige.value = v.slice(0, v.length - (teil ? teil.length : 1));
        neuBeginnen = false;
        zeigeVorschau();
        return;
      }
      // Nach "=": eine neue Zahl oder Funktion startet neu, ein Rechenzeichen rechnet mit dem Ergebnis weiter
      if (neuBeginnen && !/^[+−×÷^²³!%⁻¹]|^ʸ√|^E$|^n[CP]r$/.test(was)) anzeige.value = "";
      neuBeginnen = false;
      anzeige.value += was;
      zeigeVorschau();
    }

    anzeige.addEventListener("input", () => { neuBeginnen = false; zeigeVorschau(); });
    anzeige.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === "=") { e.preventDefault(); rechnen(); }
      if (e.key === "Escape") taste("#ac");
    });
    panel.querySelector('[data-wz="verlauf"]').addEventListener("click", () => { verlauf.hidden = !verlauf.hidden; });
    panel.querySelector('[data-wz="uebernehmen"]').addEventListener("click", () => {
      const ziel = typeof antwortFeld === "function" ? antwortFeld() : antwortFeld;
      const wert = aktuellerWert();
      if (!ziel || wert === null) return;
      ziel.value = schoen(wert);
      ziel.focus();
    });
    zeigeStatus();
    return panel;
  }

  // ------------------------------------------------------------ Notizen
  function baueNotizen(mitText, speicherSchluessel) {
    const panel = document.createElement("div");
    panel.className = "wz-panel";
    panel.hidden = true;
    panel.innerHTML = `
      ${mitText ? `<div class="wz-reiter" role="group" aria-label="Art der Notiz">
        <button type="button" class="wz-knopf" data-wz="text" aria-pressed="true">Schreiben</button>
        <button type="button" class="wz-knopf" data-wz="malen" aria-pressed="false">Zeichnen</button>
      </div>
      <textarea class="wz-text" placeholder="Hier kannst du Zwischenschritte notieren …"></textarea>` : ""}
      <div class="wz-mal" ${mitText ? "hidden" : ""}>
        <canvas class="wz-tafel" aria-label="Rechenblatt zum Zeichnen"></canvas>
        <div class="wz-unten">
          <button type="button" class="text-btn" data-wz="stift">Stift</button>
          <button type="button" class="text-btn" data-wz="radierer">Radierer</button>
          <button type="button" class="text-btn" data-wz="leeren">Blatt leeren</button>
        </div>
      </div>
      ${mitText ? `<div class="wz-unten"><button type="button" class="text-btn" data-wz="text-leeren">Text löschen</button></div>` : ""}`;

    const text = panel.querySelector(".wz-text");
    if (text) {
      try { text.value = localStorage.getItem(speicherSchluessel) || ""; } catch (e) { /* ohne Speicher */ }
      text.addEventListener("input", () => {
        try { localStorage.setItem(speicherSchluessel, text.value); } catch (e) { /* ohne Speicher */ }
      });
      panel.querySelector('[data-wz="text-leeren"]').addEventListener("click", () => {
        text.value = "";
        try { localStorage.removeItem(speicherSchluessel); } catch (e) { /* egal */ }
      });
      panel.querySelectorAll('[data-wz="text"], [data-wz="malen"]').forEach((b) => b.addEventListener("click", () => {
        const malen = b.dataset.wz === "malen";
        panel.querySelector('[data-wz="text"]').setAttribute("aria-pressed", String(!malen));
        panel.querySelector('[data-wz="malen"]').setAttribute("aria-pressed", String(malen));
        text.hidden = malen;
        panel.querySelector('[data-wz="text-leeren"]').hidden = malen;
        panel.querySelector(".wz-mal").hidden = !malen;
        if (malen) tafelGroesse();
      }));
    }

    // Zeichnen mit Maus, Finger oder Stift
    const tafel = panel.querySelector(".wz-tafel");
    let radieren = false;
    let zeichnet = false;
    let letzter = null;
    let bild = null;

    function tafelGroesse() {
      const breite = tafel.clientWidth;
      if (!breite || !tafel.getContext) return;
      const ctx = tafel.getContext("2d");
      if (!ctx) return;
      const pr = window.devicePixelRatio || 1;
      if (tafel.width === Math.round(breite * pr)) return;
      // Bild beim Vergrößern behalten
      if (tafel.width && tafel.height && ctx.getImageData) {
        try { bild = ctx.getImageData(0, 0, tafel.width, tafel.height); } catch (e) { bild = null; }
      }
      tafel.width = Math.round(breite * pr);
      tafel.height = Math.round(240 * pr);
      if (bild && ctx.putImageData) ctx.putImageData(bild, 0, 0);
    }

    function punkt(e) {
      const r = tafel.getBoundingClientRect();
      const pr = window.devicePixelRatio || 1;
      return { x: (e.clientX - r.left) * pr, y: (e.clientY - r.top) * pr };
    }

    tafel.addEventListener("pointerdown", (e) => {
      tafelGroesse();
      zeichnet = true;
      letzter = punkt(e);
      if (tafel.setPointerCapture) { try { tafel.setPointerCapture(e.pointerId); } catch (x) { /* egal */ } }
      e.preventDefault();
    });
    tafel.addEventListener("pointermove", (e) => {
      if (!zeichnet || !tafel.getContext) return;
      const ctx = tafel.getContext("2d");
      if (!ctx) return;
      const p = punkt(e);
      const pr = window.devicePixelRatio || 1;
      ctx.globalCompositeOperation = radieren ? "destination-out" : "source-over";
      ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue("--ink").trim() || "#172033";
      ctx.lineWidth = (radieren ? 22 : 2.6) * pr;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(letzter.x, letzter.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      letzter = p;
      e.preventDefault();
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((t) => tafel.addEventListener(t, () => { zeichnet = false; }));
    panel.querySelector('[data-wz="stift"]').addEventListener("click", () => { radieren = false; });
    panel.querySelector('[data-wz="radierer"]').addEventListener("click", () => { radieren = true; });
    panel.querySelector('[data-wz="leeren"]').addEventListener("click", () => {
      const ctx = tafel.getContext && tafel.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, tafel.width, tafel.height);
    });
    window.addEventListener("resize", () => { if (!panel.hidden) tafelGroesse(); });

    panel.tafelGroesse = tafelGroesse;
    return panel;
  }

  // ------------------------------------------------------------ Leiste
  // ziel: Element, vor dem die Leiste eingefügt wird
  function baueLeiste(ziel, { antwortFeld, mitText, speicherSchluessel, notizText }) {
    const leiste = document.createElement("div");
    leiste.className = "wz-leiste";
    const rechnerKnopf = document.createElement("button");
    rechnerKnopf.type = "button";
    rechnerKnopf.className = "wz-knopf";
    rechnerKnopf.textContent = "Taschenrechner";
    rechnerKnopf.setAttribute("aria-pressed", "false");
    const notizKnopf = document.createElement("button");
    notizKnopf.type = "button";
    notizKnopf.className = "wz-knopf";
    notizKnopf.textContent = notizText;
    notizKnopf.setAttribute("aria-pressed", "false");
    leiste.append(rechnerKnopf, notizKnopf);

    const rechner = baueRechner(antwortFeld);
    const notizen = baueNotizen(mitText, speicherSchluessel);
    ziel.before(leiste, rechner, notizen);

    rechnerKnopf.addEventListener("click", () => {
      rechner.hidden = !rechner.hidden;
      rechnerKnopf.setAttribute("aria-pressed", String(!rechner.hidden));
      if (!rechner.hidden && !matchMedia("(pointer: coarse)").matches) rechner.querySelector(".wz-anzeige").focus();
    });
    notizKnopf.addEventListener("click", () => {
      notizen.hidden = !notizen.hidden;
      notizKnopf.setAttribute("aria-pressed", String(!notizen.hidden));
      if (!notizen.hidden) notizen.tafelGroesse();
    });

    return {
      rechnerErlaubt(erlaubt) {
        rechnerKnopf.hidden = !erlaubt;
        if (!erlaubt) {
          rechner.hidden = true;
          rechnerKnopf.setAttribute("aria-pressed", "false");
        }
      }
    };
  }

  // ------------------------------------------------- Normale Aufgaben + KI
  const feedback = document.getElementById("feedback");
  if (feedback) {
    const haupt = baueLeiste(feedback, {
      antwortFeld: () => document.getElementById("answer"),
      mitText: true,
      speicherSchluessel: "mathe-notizen-rechnen",
      notizText: "Notizen"
    });
    // Taschenrechner nur bei KI-Aufgaben (quizMode kommt aus index.html)
    const pruefen = () => haupt.rechnerErlaubt(typeof quizMode !== "undefined" && quizMode === "ki");
    pruefen();
    const frage = document.getElementById("question");
    if (frage) new MutationObserver(pruefen).observe(frage, { childList: true, characterData: true, subtree: true });
  }

  // ------------------------------------------------- Aufgaben aus „Mein Heft“
  // Dort gibt es schon den Notizblock des Ordners, hier kommt Rechner + Zeichenblatt dazu.
  const heftFeedback = document.getElementById("heft-feedback");
  if (heftFeedback) {
    baueLeiste(heftFeedback, {
      antwortFeld: () => document.getElementById("heft-antwort"),
      mitText: false,
      speicherSchluessel: "",
      notizText: "Rechenblatt (zeichnen)"
    }).rechnerErlaubt(true);
  }

  // zum Testen von außen erreichbar
  window.wzBerechne = berechne;
})();

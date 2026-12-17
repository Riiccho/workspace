// Musik-Genres für die Mini-Spiele (Beat-Hüpfer und Combo-Kette), freischaltbar im Shop.
// Alles ohne Gesang und selbst gemacht: Jeder Ton wird im Browser erzeugt (Web Audio),
// es wird keine Musikdatei geladen. Nutzt musik, musikHuelle, musikRauschen, musikTon …
// aus index.html und tauscht musikSchritt / musikSchrittDauer / musikMusterLaenge aus.
(function () {
  "use strict";
  if (typeof musik === "undefined" || typeof musikSchritt !== "function") return;

  // ---------------------------------------------------------------- Hilfen
  const NOTEN = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function midi(name) {
    const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
    if (!m) return 0;
    return 12 * (Number(m[3]) + 1) + NOTEN[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  }
  // "A2 - C3 -" -> [45, 0, 48, 0]  ("-" = Pause)
  const folge = (text) => text.trim().split(/\s+/).map((t) => (t === "-" ? 0 : midi(t)));
  // Zeichen an Schritt i (Muster wiederholt sich)
  const an = (muster, i) => muster[i % muster.length];
  const akkord = (text) => text.trim().split(/\s+/).map(midi);
  const takt = (i) => Math.floor(i / 16) % 4;

  const ctx = () => musik.ctx;

  // Echo (für Dub, Lo-Fi und Synthwave), wird beim ersten Mal gebaut
  let echoEingang = null;
  function echo() {
    if (echoEingang && echoEingang.context === ctx()) return echoEingang;
    const c = ctx();
    echoEingang = c.createGain();
    const verz = c.createDelay(1.5);
    verz.delayTime.value = 0.33;
    const rueck = c.createGain();
    rueck.gain.value = 0.38;
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 2200;
    const nass = c.createGain();
    nass.gain.value = 0.5;
    echoEingang.connect(verz);
    verz.connect(filter);
    filter.connect(rueck);
    rueck.connect(verz);
    filter.connect(nass);
    nass.connect(musik.ausgang);
    return echoEingang;
  }

  function huelle(zeit, laut, dauer, angriff = 0.005, mitEcho = false) {
    const g = ctx().createGain();
    g.gain.setValueAtTime(0.0001, zeit);
    g.gain.linearRampToValueAtTime(laut, zeit + angriff);
    g.gain.exponentialRampToValueAtTime(0.001, zeit + angriff + dauer);
    g.connect(musik.ausgang);
    if (mitEcho) g.connect(echo());
    return g;
  }

  function osz(zeit, typ, frequenz, ziel, dauer) {
    const o = ctx().createOscillator();
    o.type = typ;
    o.frequency.setValueAtTime(frequenz, zeit);
    o.connect(ziel);
    o.start(zeit);
    o.stop(zeit + dauer + 0.05);
    return o;
  }
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // ---------------------------------------------------------------- Instrumente
  function kick(zeit, art = "rund", laut = 1) {
    musik.kicks.push(zeit); // die Grafik wippt dazu
    if (musik.kicks.length > 24) musik.kicks.shift();
    const werte = {
      rund: [150, 45, 0.12, 0.3],
      boom: [120, 40, 0.3, 0.7], // 808: langer, tiefer Bumm
      hart: [170, 50, 0.08, 0.25],
      weich: [100, 50, 0.1, 0.22],
      chip: [300, 60, 0.06, 0.12]
    }[art];
    const o = ctx().createOscillator();
    o.type = art === "chip" ? "square" : "sine";
    o.frequency.setValueAtTime(werte[0], zeit);
    o.frequency.exponentialRampToValueAtTime(werte[1], zeit + werte[2]);
    o.connect(huelle(zeit, (art === "chip" ? 0.35 : 1) * laut, werte[3], 0.002));
    o.start(zeit);
    o.stop(zeit + werte[3] + 0.05);
    if (art === "hart") musikRauschen(zeit, 0.25 * laut, 0.015, "highpass", 3000); // Klick
  }

  function klatsch(zeit, laut = 0.7, mitEcho = false) {
    [0, 0.011, 0.022].forEach((v) => musikRauschen(zeit + v, laut * 0.6, 0.02, "bandpass", 1300));
    const q = ctx().createBufferSource();
    q.buffer = musik.rauschen;
    const f = ctx().createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1100;
    q.connect(f);
    f.connect(huelle(zeit + 0.03, laut, 0.16, 0.002, mitEcho));
    q.start(zeit + 0.03, Math.random() * 0.5, 0.2);
  }

  function hat(zeit, offen = false, laut = 0.14, hell = 7500) {
    musikRauschen(zeit, laut, offen ? 0.24 : 0.035, "highpass", hell);
  }

  function kuhglocke(zeit, laut = 0.16) {
    const f = ctx().createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 800;
    f.connect(huelle(zeit, laut, 0.18, 0.002));
    osz(zeit, "square", 540, f, 0.2);
    osz(zeit, "square", 800, f, 0.2);
  }

  function rand(zeit, laut = 0.3, mitEcho = false) {
    // Rimshot: kurzer, harter Klack
    const f = ctx().createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1700;
    f.Q.value = 3;
    f.connect(huelle(zeit, laut, 0.05, 0.001, mitEcho));
    osz(zeit, "triangle", 1700, f, 0.06);
    musikRauschen(zeit, laut * 0.5, 0.03, "bandpass", 3000);
  }

  function knistern(zeit, dichte = 0.5) {
    // Plattenknistern
    if (Math.random() < dichte) musikRauschen(zeit + Math.random() * 0.05, 0.04 + Math.random() * 0.05, 0.004, "highpass", 2500);
  }

  // weiche E-Piano-Akkorde (Sinus + leiser Oberton), leicht gezupft
  function keys(zeit, noten, dauer, laut = 0.07, mitEcho = false) {
    noten.forEach((m, k) => {
      const t = zeit + k * 0.012;
      const g = huelle(t, laut, dauer, 0.01, mitEcho);
      osz(t, "sine", hz(m), g, dauer);
      const g2 = huelle(t, laut * 0.25, dauer * 0.4, 0.005, false);
      osz(t, "triangle", hz(m + 12), g2, dauer * 0.4);
    });
  }

  // Flächen-Akkord mit langsamem Einblenden
  function flaeche(zeit, noten, dauer, laut = 0.035) {
    noten.forEach((m) => {
      const f = ctx().createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 1400;
      f.connect(huelle(zeit, laut, dauer, dauer * 0.35));
      osz(zeit, "sawtooth", hz(m) * 0.997, f, dauer * 1.35);
      osz(zeit, "sawtooth", hz(m) * 1.003, f, dauer * 1.35);
    });
  }

  // Acid-Bass: Sägezahn durch einen pfeifenden Filter
  function acid(zeit, m, dauer, offen) {
    const f = ctx().createBiquadFilter();
    f.type = "lowpass";
    f.Q.value = 14;
    f.frequency.setValueAtTime(offen, zeit);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, offen / 5), zeit + dauer);
    f.connect(huelle(zeit, 0.28, dauer, 0.003));
    osz(zeit, "sawtooth", hz(m), f, dauer);
  }

  // 808-Bass: tiefer Sinus, der zum Ton rutscht
  function bass808(zeit, m, dauer, vonM) {
    const o = ctx().createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(hz(vonM || m), zeit);
    if (vonM) o.frequency.exponentialRampToValueAtTime(hz(m), zeit + 0.12);
    const verzerr = ctx().createWaveShaper();
    const kurve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; kurve[i] = Math.tanh(2.2 * x); }
    verzerr.curve = kurve;
    o.connect(verzerr);
    verzerr.connect(huelle(zeit, 0.55, dauer, 0.004));
    o.start(zeit);
    o.stop(zeit + dauer + 0.05);
  }

  // Reese-Bass (Drum & Bass): zwei leicht verstimmte Sägezähne, dunkel gefiltert
  function reese(zeit, m, dauer) {
    const f = ctx().createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 420;
    f.connect(huelle(zeit, 0.3, dauer, 0.02));
    osz(zeit, "sawtooth", hz(m) * 0.992, f, dauer);
    osz(zeit, "sawtooth", hz(m) * 1.008, f, dauer);
    const tief = huelle(zeit, 0.3, dauer, 0.02);
    osz(zeit, "sine", hz(m), tief, dauer);
  }

  // Chip-Ton wie aus einer alten Spielkonsole
  function chip(zeit, m, dauer, typ = "square", laut = 0.08) {
    osz(zeit, typ, hz(m), huelle(zeit, laut, dauer, 0.002), dauer);
  }

  // ---------------------------------------------------------------- Die Genres
  // spiel(i, t, S): Schritt i (Sechzehntel, 0–63 = vier Takte), Startzeit t, Länge einer Sechzehntel S
  const GENRES = [
    {
      id: "breakbeat", name: "Breakbeat", preis: 0, bpm: 108, farben: ["#4f46e5", "#ff2e93"],
      text: "Der bekannte Beat aus dem Beat-Hüpfer: schneller Breakbeat mit tiefem Bass."
    },
    {
      id: "boombap", name: "Boom-Bap 90er", preis: 40, bpm: 90, swing: 0.18, farben: ["#7a4a1e", "#f5c518"],
      text: "Langsamer, staubiger Hip-Hop-Beat mit E-Piano-Akkorden und Plattenknistern.",
      spiel(i, t, S) {
        const kickM = ["x.....x...x.....", "x......xx.x....."][takt(i) % 2];
        if (an(kickM, i) === "x") kick(t, "rund", 0.95);
        const sn = an("....x..o....x..o", i);
        if (sn === "x") musikSnare(t, 1);
        if (sn === "o" && takt(i) === 3) musikSnare(t, 0.35);
        const h = an("x.x.x.x.x.x.x.xO", i);
        if (h === "x") hat(t, false, 0.1, 8000);
        if (h === "O") hat(t, true, 0.08, 7000);
        const akk = ["D3 F3 A3 C4 E4", "Bb2 D3 F3 A3", "G2 Bb2 D3 F3 A3", "A2 C#3 E3 G3"][takt(i)];
        if (i % 16 === 0) keys(t, akkord(akk), S * 12, 0.06);
        if (i % 16 === 10) keys(t, akkord(akk).slice(1), S * 4, 0.035);
        const bass = ["D2", "Bb1", "G1", "A1"][takt(i)];
        if (an("x.....x...x.....", i) === "x") musikTon(t, midi(bass), "triangle", 0.55, S * 3, 600);
        knistern(t, 0.4);
      }
    },
    {
      id: "lofi", name: "Lo-Fi Chill", preis: 50, bpm: 76, swing: 0.2, farben: ["#6d5a8a", "#ffb3c7"],
      text: "Ganz ruhige Lernmusik: weiche Akkorde mit Echo, leiser Beat, Knistern.",
      spiel(i, t, S) {
        if (an("x......x..x.....", i) === "x") kick(t, "weich", 0.7);
        if (an("....x.......x...", i) === "x") rand(t, 0.18);
        if (an("x.x.x.x.x.x.x.x.", i) === "x") hat(t, false, 0.05, 9000);
        const akk = ["F3 A3 C4 E4", "E3 G3 B3 D4", "D3 F3 A3 C4", "C3 E3 G3 B3"][takt(i)];
        if (i % 16 === 0) keys(t, akkord(akk), S * 14, 0.055, true);
        const melodie = folge("- - - - - - E5 - - - C5 - - - - -  - - - - D5 - - - B4 - - - - - - -  - - - - - - C5 - - - A4 - - - - -  - - G4 - - - - - E4 - - - - - - -");
        const m = an(melodie, i);
        if (m) keys(t, [m], S * 5, 0.04, true);
        const bass = ["F2", "E2", "D2", "C2"][takt(i)];
        if (an("x.........x.....", i) === "x") musikTon(t, midi(bass), "sine", 0.5, S * 5, 400);
        knistern(t, 0.75);
      }
    },
    {
      id: "chiptune", name: "8-Bit Chiptune", preis: 50, bpm: 150, swing: 0, farben: ["#0f380f", "#9bbc0f"],
      text: "Schnelle Videospiel-Melodie mit Piep-Tönen wie aus einer alten Konsole.",
      spiel(i, t, S) {
        if (an("x.......x.......", i) === "x") kick(t, "chip", 1);
        if (an("....x.......x...", i) === "x") musikRauschen(t, 0.2, 0.08, "highpass", 2000);
        if (an("..x...x...x...x.", i) === "x") musikRauschen(t, 0.06, 0.02, "highpass", 9000);
        const lead = folge(
          "A4 - C5 - E5 - A5 - G5 - E5 - C5 - D5 -  E5 - - - D5 - C5 - B4 - G4 - A4 - - -  " +
          "F4 - A4 - C5 - F5 - E5 - C5 - A4 - B4 -  C5 - B4 - G4 - E4 - G4 - B4 - E5 - - -");
        const m = an(lead, i);
        if (m) chip(t, m, S * 1.7, "square", 0.07);
        const bass = ["A2", "E2", "F2", "E2"][takt(i)];
        if (i % 2 === 0) chip(t, midi(bass) + (i % 4 === 2 ? 12 : 0), S * 0.9, "triangle", 0.22);
      }
    },
    {
      id: "electro", name: "Electro-Funk 80er", preis: 60, bpm: 116, swing: 0, farben: ["#111111", "#19e3ff"],
      text: "Roboter-Beat aus der Breakdance-Zeit: Bumm-Bass, Klatschen, Kuhglocke, Laser-Synthie.",
      spiel(i, t, S) {
        if (an("x.....x...x.....", i) === "x") kick(t, "boom", 0.9);
        if (an("....x.......x...", i) === "x") klatsch(t, 0.7);
        if (an("..x...x...x.x...", i) === "x" && takt(i) % 2 === 1) kuhglocke(t);
        hat(t, false, i % 2 ? 0.06 : 0.11, 8000);
        const bass = folge("E2 E2 - E3 - E2 G2 - A2 - E2 - D3 - B2 -");
        const b = an(bass, i);
        if (b) musikTon(t, b, "square", 0.22, S * 0.9, 900);
        if (takt(i) >= 2 && i % 2 === 0) {
          const arp = folge("E4 G4 B4 E5 D5 B4 G4 B4");
          const a = an(arp, i / 2);
          chip(t, a, S * 1.2, "sawtooth", 0.035);
        }
        if (i % 32 === 0) {
          // Laser-Effekt
          const g = huelle(t, 0.06, 0.4, 0.005);
          const o = osz(t, "square", 1800, g, 0.4);
          o.frequency.exponentialRampToValueAtTime(200, t + 0.4);
        }
      }
    },
    {
      id: "dub", name: "Reggae & Dub", preis: 60, bpm: 74, swing: 0.12, farben: ["#1f7a1f", "#f5c518"],
      text: "Entspannter Offbeat: kurze Gitarren-Akkorde, tiefer Bass und viel Echo.",
      spiel(i, t, S) {
        if (i % 16 === 8) { kick(t, "rund", 0.85); rand(t, 0.25, true); } // „One Drop“ auf Schlag 3
        const h = an("x.x.x.x.x.x.x.x.", i);
        if (h === "x") hat(t, false, 0.06, 8500);
        if (i % 16 === 4 || i % 16 === 12) {
          const akk = takt(i) % 2 === 0 ? "G3 Bb3 D4" : "C4 Eb4 G4";
          akkord(akk).forEach((m) => {
            const f = ctx().createBiquadFilter();
            f.type = "bandpass";
            f.frequency.value = 1500;
            f.connect(huelle(t, 0.1, 0.12, 0.002, true));
            osz(t, "square", hz(m), f, 0.14);
          });
        }
        const bass = folge("G1 - - - - - Bb1 - C2 - - D2 - - - -  G1 - - - - - F1 - G1 - - - - - - -");
        const b = an(bass, i);
        if (b) musikTon(t, b + 12, "sine", 0.7, S * 3, 300);
      }
    },
    {
      id: "techno", name: "Techno", preis: 70, bpm: 128, swing: 0, farben: ["#0b0b0b", "#39ff14"],
      text: "Gerader Club-Beat: Bassdrum auf jedem Schlag und ein pfeifender Acid-Bass.",
      spiel(i, t, S) {
        if (i % 4 === 0) kick(t, "hart", 1);
        if (i % 4 === 2) hat(t, true, 0.12, 7000);
        else hat(t, false, 0.05, 9500);
        if (i % 8 === 4 && takt(i) >= 1) klatsch(t, 0.45);
        const bass = folge("A1 A1 A2 A1 C2 A1 G1 A2 A1 A1 E2 A1 D2 A1 C2 G1");
        const offen = 400 + 1700 * (0.5 + 0.5 * Math.sin((i / 64) * Math.PI * 2));
        acid(t, an(bass, i) + 12, S * 0.9, offen);
      }
    },
    {
      id: "trap", name: "Trap", preis: 80, bpm: 140, swing: 0, farben: ["#2a0a3d", "#c86bff"],
      text: "Langsamer Beat mit sehr schnellen Hi-Hats, rutschendem 808-Bass und Glocken-Melodie.",
      spiel(i, t, S) {
        // halbes Tempo: Klatscher nur auf Schlag 3
        if (an("x.........x.....", i) === "x" || (takt(i) === 3 && i % 16 === 7)) kick(t, "boom", 0.8);
        if (i % 16 === 8) klatsch(t, 0.75);
        const h = an(["x.x.x.x.x.x.x.x.", "x.x.x.xrx.x.x.x.", "x.x.x.x.x.x.rrrr", "x.x.x.x.x.x.xrx."][takt(i)], i);
        if (h === "x") hat(t, false, 0.09, 8500);
        if (h === "r") { hat(t, false, 0.07, 9000); hat(t + S / 2, false, 0.06, 9000); }
        const bass = ["C2", "C2", "Ab1", "G1"][takt(i)];
        if (i % 16 === 0) bass808(t, midi(bass), S * 9, takt(i) === 2 ? midi("C2") : 0);
        if (i % 16 === 10) bass808(t, midi(bass), S * 5);
        const glocke = folge("C5 - - Eb5 - - G5 - - - Bb4 - G4 - - -  C5 - - Eb5 - - G5 - - - Ab5 - G5 - Eb5 -");
        const g = an(glocke, i);
        if (g) chip(t, g, S * 3, "sine", 0.07);
      }
    },
    {
      id: "synthwave", name: "Synthwave", preis: 90, bpm: 100, swing: 0, farben: ["#2b0f4c", "#ff2bd6"],
      text: "Retro-Synthie-Sound wie aus einem 80er-Autofahrt-Film: Flächen, Arpeggio, große Snare.",
      spiel(i, t, S) {
        if (i % 8 === 0) kick(t, "rund", 0.9);
        if (i % 8 === 4) { musikSnare(t, 1); klatsch(t, 0.3, true); }
        if (i % 2 === 0) hat(t, false, 0.06, 9000);
        const akk = ["A2 C3 E3 A3", "F2 A2 C3 F3", "C3 E3 G3 C4", "G2 B2 D3 G3"][takt(i)];
        const noten = akkord(akk);
        if (i % 16 === 0) flaeche(t, noten.map((m) => m + 12), S * 15);
        if (i % 2 === 0) musikTon(t, noten[0] - 12 + (i % 4 === 2 ? 12 : 0), "sawtooth", 0.22, S * 1.6, 700);
        const arp = [noten[0] + 24, noten[1] + 24, noten[2] + 24, noten[3] + 24];
        const ton = arp[i % 4];
        const g = huelle(t, 0.035, S * 0.9, 0.003, true);
        osz(t, "square", hz(ton), g, S * 0.9);
      }
    },
    {
      id: "dnb", name: "Drum & Bass", preis: 100, bpm: 172, swing: 0, farben: ["#062a3a", "#ff6a00"],
      text: "Sehr schnell: zerhackte Drums, ein brummender Reese-Bass und dunkle Akkorde.",
      spiel(i, t, S) {
        const k = an(["x.........x.....", "x.........xx...."][Math.floor(i / 16) % 2], i);
        if (k === "x") kick(t, "hart", 0.9);
        const sn = an("....x..o.o..x...", i);
        if (sn === "x") musikSnare(t, 1);
        if (sn === "o") musikSnare(t, 0.3);
        if (i % 2 === 0) hat(t, false, 0.07, 9500);
        if (i % 8 === 6) hat(t, true, 0.05, 8000);
        const bass = ["F1", "Ab1", "Db2", "C2"][takt(i)];
        if (i % 16 === 0) reese(t, midi(bass) + 12, S * 15);
        if (i % 32 === 0) flaeche(t, akkord(["F3 Ab3 C4", "F3 Ab3 C4", "Db3 F3 Ab3", "C3 E3 G3"][takt(i)]), S * 30, 0.025);
      }
    }
  ];
  const genre = (id) => GENRES.find((g) => g.id === id) || GENRES[0];

  // ---------------------------------------------------------------- Abspielen
  let vorhoerId = null;
  let vorhoerTimer = 0;

  function besitzt(id) {
    return id === "breakbeat" || (Array.isArray(fortschritt.musikGenres) && fortschritt.musikGenres.includes(id));
  }
  function aktiv() {
    if (vorhoerId) return genre(vorhoerId);
    return besitzt(fortschritt.musikGenre) ? genre(fortschritt.musikGenre) : GENRES[0];
  }

  const alterSchritt = musikSchritt;
  musikSchritt = function (i, zeit) {
    const g = aktiv();
    if (!g.spiel) return alterSchritt(i, zeit);
    const S = 60 / g.bpm / 4;
    try {
      g.spiel(i, zeit + (i % 2 === 1 ? S * (g.swing || 0) : 0), S);
    } catch (e) { /* ein falscher Ton soll nie das Spiel anhalten */ }
  };
  musikSchrittDauer = function () {
    const g = aktiv();
    return g.spiel ? 60 / g.bpm / 4 : MUSIK_SCHRITT;
  };
  musikMusterLaenge = function () {
    return aktiv().spiel ? 64 : MUSIK_KICK.length;
  };

  // Musik-Knöpfe in den Spielen zeigen das Genre
  const alterKnopf = musikKnopf;
  musikKnopf = function () {
    alterKnopf();
    ["musik-btn", "combo-musik-btn"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn && fortschritt.musik) btn.textContent = `Musik: an (${aktiv().name})`;
    });
  };

  function vorhoerenStopp() {
    if (!vorhoerId) return;
    clearTimeout(vorhoerTimer);
    vorhoerId = null;
    musikStopp();
    zeichneListe();
  }

  function vorhoeren(id) {
    if (vorhoerId === id) return vorhoerenStopp();
    if (!musikBereit()) {
      document.getElementById("shop-msg").textContent = "Dein Browser kann leider keine Töne abspielen.";
      return;
    }
    vorhoerenStopp();
    musikStopp();
    vorhoerId = id;
    if (musik.ctx.state === "suspended") musik.ctx.resume();
    musik.schritt = 0;
    musik.naechsteZeit = musik.ctx.currentTime + 0.08;
    musikPlanen();
    musik.timer = setInterval(musikPlanen, 25);
    vorhoerTimer = setTimeout(vorhoerenStopp, 15000);
    zeichneListe();
  }

  // ---------------------------------------------------------------- Shop
  const shopSeite = document.getElementById("shop-screen");
  const shopListe = document.getElementById("shop-list");
  if (!shopSeite || !shopListe) return;

  const stil = document.createElement("style");
  stil.textContent = `
    .musik-shop { margin-top: 28px; padding-top: 20px; border-top: 2px solid var(--line); }
    .musik-vorschau { display: flex; align-items: flex-end; justify-content: center; gap: 4px; padding: 8px; }
    .musik-vorschau i { display: block; width: 7px; border-radius: 2px; }
    .musik-vorschau.spielt i { animation: musik-eq 0.5s ease-in-out infinite alternate; }
    .musik-vorschau.spielt i:nth-child(2) { animation-delay: -0.2s; }
    .musik-vorschau.spielt i:nth-child(3) { animation-delay: -0.35s; }
    .musik-vorschau.spielt i:nth-child(4) { animation-delay: -0.1s; }
    @keyframes musik-eq { from { transform: scaleY(0.3); } to { transform: scaleY(1); } }
    @media (prefers-reduced-motion: reduce) { .musik-vorschau.spielt i { animation: none; } }
    .musik-knoepfe { display: flex; flex-direction: column; gap: 6px; flex: 0 0 auto; }
    .musik-knoepfe .text-btn { white-space: nowrap; }
    @media (max-width: 520px) { .musik-knoepfe { width: 100%; flex-direction: row; } .musik-knoepfe > * { flex: 1; } }
  `;
  document.head.appendChild(stil);

  const bereich = document.createElement("div");
  bereich.className = "musik-shop";
  bereich.innerHTML = `
    <h2 class="start-title">Musik für die Spiele</h2>
    <p class="start-text">Schalte neue Musikrichtungen frei. Alle Beats sind ohne Gesang und selbst gemacht, jeder Ton entsteht direkt im Browser.
      Die gewählte Musik läuft im Beat-Hüpfer und in der Combo-Kette. Mit „Anhören“ kannst du vorher reinhören.</p>
    <div id="musik-shop-list"></div>`;
  shopListe.after(bereich);
  const liste = bereich.querySelector("#musik-shop-list");

  function zeichneListe() {
    liste.replaceChildren();
    GENRES.forEach((g) => {
      const istAktiv = (besitzt(fortschritt.musikGenre) ? fortschritt.musikGenre : "breakbeat") === g.id;
      const item = document.createElement("div");
      item.className = "shop-item" + (istAktiv ? " aktiv" : "");

      const vorschau = document.createElement("div");
      vorschau.className = "shop-vorschau musik-vorschau" + (vorhoerId === g.id ? " spielt" : "");
      vorschau.style.background = g.farben[0];
      [22, 36, 16, 30].forEach((h) => {
        const balken = document.createElement("i");
        balken.style.height = h + "px";
        balken.style.background = g.farben[1];
        vorschau.appendChild(balken);
      });

      const info = document.createElement("div");
      info.className = "shop-info";
      const name = document.createElement("p");
      name.className = "shop-name";
      name.textContent = `${g.name} · ${g.preis > 0 ? g.preis + " Coins" : "kostenlos"}`;
      const text = document.createElement("p");
      text.className = "shop-text";
      text.textContent = `${g.text} (${g.bpm} Schläge pro Minute)`;
      info.append(name, text);

      const knoepfe = document.createElement("div");
      knoepfe.className = "musik-knoepfe";
      const hoeren = document.createElement("button");
      hoeren.type = "button";
      hoeren.className = "text-btn";
      hoeren.textContent = vorhoerId === g.id ? "■ Stopp" : "▶ Anhören";
      hoeren.addEventListener("click", () => vorhoeren(g.id));

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "primary-btn shop-kaufen";
      if (istAktiv) {
        btn.textContent = "Aktiv";
        btn.disabled = true;
      } else if (besitzt(g.id)) {
        btn.textContent = "Auswählen";
        btn.addEventListener("click", () => {
          fortschritt.musikGenre = g.id;
          speichereFortschritt();
          musikKnopf();
          renderShop(`Im Spiel läuft jetzt „${g.name}“.`);
        });
      } else if (fortschritt.coins < g.preis) {
        btn.textContent = `Noch ${g.preis - fortschritt.coins} Coins`;
        btn.disabled = true;
      } else {
        btn.textContent = `Kaufen (${g.preis})`;
        btn.addEventListener("click", () => {
          if (besitzt(g.id) || fortschritt.coins < g.preis) return;
          fortschritt.coins -= g.preis;
          if (!Array.isArray(fortschritt.musikGenres)) fortschritt.musikGenres = [];
          fortschritt.musikGenres.push(g.id);
          fortschritt.musikGenre = g.id;
          speichereFortschritt();
          zeigeCoins();
          musikKnopf();
          renderShop(`Gekauft! „${g.name}“ läuft ab jetzt in den Spielen. Du hast noch ${fortschritt.coins} Coins.`);
        });
      }
      knoepfe.append(hoeren, btn);
      item.append(vorschau, info, knoepfe);
      liste.appendChild(item);
    });
  }

  const alterShop = renderShop;
  renderShop = function (meldung = "") {
    alterShop(meldung);
    zeichneListe();
  };

  // Shop zu: Vorhören beenden
  new MutationObserver(() => { if (shopSeite.hidden) vorhoerenStopp(); })
    .observe(shopSeite, { attributes: true, attributeFilter: ["hidden"] });

  window.musikGenres = GENRES; // für Tests
  musikKnopf();
  zeichneListe();
})();

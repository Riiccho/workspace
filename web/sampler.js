// Pad-Werk S16: ein Groove-Sampler (Drum-Machine mit Samples) als Spiel unter „Spiele“.
// Eigenes Gerät mit eigenem Namen und Aussehen, kein Nachbau eines echten Produkts.
//
// Was er kann:
// - 16 Pads (Parts), jedes mit einem Sample. Alle eingebauten Sounds werden im Browser
//   erzeugt (Web Audio), es wird keine fremde Sounddatei benutzt.
// - Eigene Samples: mit dem Mikrofon aufnehmen oder eine eigene Audiodatei laden.
//   Sie bleiben nur in diesem Browser (IndexedDB), nichts wird hochgeladen.
// - Step-Sequenzer: 8 Patterns, je 1–4 Takte à 16 Steps, Akzente, Tonhöhe pro Step.
// - Live-Aufnahme: bei laufendem Pattern auf die Pads trommeln, wird auf Steps eingerastet.
// - Pro Part: Lautstärke, Panorama, Tonhöhe, Startpunkt, Länge, Rückwärts, Filter, Effekt-Anteil,
//   Stopp-Gruppe (z.B. offene Hi-Hat wird von der geschlossenen abgeschnitten).
// - Effekte: Echo, Hall, Verzerrer, Bitcrusher; DJ-Filter und Lautstärke für alles.
// - Tasten-Modus: die 16 Pads spielen den gewählten Sound in 16 Tonhöhen.
// - Tap-Tempo, Swing, Metronom, Pattern kopieren, Pattern als WAV-Datei speichern.
// - PC-Tasten: Pads 1 2 3 4 / Q W E R / A S D F / Y(Z) X C V, Leertaste = Start/Stopp.
//
// Patterns und Einstellungen liegen in localStorage "mathe-sampler" (mit Konto auch auf dem Server).
(function () {
  "use strict";

  const main = document.querySelector("main.app");
  const spieleListe = document.querySelector("#spiele-screen .topic-list");
  if (!main || !spieleListe || typeof oeffneExtra !== "function") return;

  const PREIS = 80;
  const KEY = "mathe-sampler";
  const ANZ_PATTERN = 8;
  const ANZ_PARTS = 16;
  const MAX_STEPS = 64;
  const MAX_EIGENE = 12;
  const MAX_SAMPLE_SEK = 8;
  const TASTEN = ["1", "2", "3", "4", "q", "w", "e", "r", "a", "s", "d", "f", "y", "x", "c", "v"];
  const NOTEN = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "H"];
  const FARBEN = { drum: "#ff8a3d", becken: "#ffd34d", perc: "#37d6c4", ton: "#b48cff", fx: "#ff5fa2", eigen: "#7cff6b" };

  // ===================================================================== eingebaute Sounds
  // Jeder Sound wird einmal in einen Puffer "gerendert" (wie ein echtes Sample).
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function huelle(c, ziel, t, spitze, dauer, angriff = 0.002) {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(spitze, t + angriff);
    g.gain.exponentialRampToValueAtTime(0.0001, t + angriff + dauer);
    g.connect(ziel);
    return g;
  }
  function osz(c, typ, f, ziel, t, dauer) {
    const o = c.createOscillator();
    o.type = typ;
    o.frequency.setValueAtTime(f, t);
    o.connect(ziel);
    o.start(t);
    o.stop(t + dauer);
    return o;
  }
  function rauschen(c, ziel, t, dauer) {
    const b = c.createBuffer(1, Math.max(1, Math.ceil(c.sampleRate * dauer)), c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(ziel);
    s.start(t);
    return s;
  }
  function filt(c, typ, f, q, ziel) {
    const x = c.createBiquadFilter();
    x.type = typ;
    x.frequency.value = f;
    x.Q.value = q;
    x.connect(ziel);
    return x;
  }
  function saett(c, menge, ziel) {
    const w = c.createWaveShaper();
    const k = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; k[i] = Math.tanh(menge * x) / Math.tanh(menge); }
    w.curve = k;
    w.connect(ziel);
    return w;
  }
  // metallisches Rauschen aus sechs Rechteck-Tönen (für Hi-Hats und Becken)
  function metall(c, ziel, t, dauer, laut) {
    const hp = filt(c, "highpass", 7000, 0.7, huelle(c, ziel, t, laut, dauer, 0.001));
    const bp = filt(c, "bandpass", 10000, 0.8, hp);
    const summe = c.createGain();
    summe.gain.value = 0.3;
    summe.connect(bp);
    [205.3, 304.4, 369.6, 522.7, 540, 800].forEach((f) => osz(c, "square", f * 1.5, summe, t, dauer + 0.05));
  }
  function akkord(c, d, noten, typ, laut, dauer, angriff, cutoffVon, cutoffBis) {
    const f = filt(c, "lowpass", cutoffVon, 1, huelle(c, d, 0, laut, dauer, angriff));
    if (cutoffBis) f.frequency.exponentialRampToValueAtTime(cutoffBis, angriff + dauer);
    noten.forEach((m) => {
      osz(c, typ, hz(m) * 0.996, f, 0, angriff + dauer + 0.05);
      osz(c, typ, hz(m) * 1.004, f, 0, angriff + dauer + 0.05);
    });
  }

  function lfo(c, rate, tiefe, ziel, dauer) {
    const o = c.createOscillator();
    o.frequency.value = rate;
    const g = c.createGain();
    g.gain.value = tiefe;
    o.connect(g);
    g.connect(ziel);
    o.start(0);
    o.stop(dauer);
  }

  const EINGEBAUT = [
    { id: "kick", name: "Bassdrum", art: "drum", dauer: 0.6, bau(c, d) {
      const o = osz(c, "sine", 160, huelle(c, d, 0, 1, 0.5), 0, 0.6);
      o.frequency.exponentialRampToValueAtTime(45, 0.12);
      rauschen(c, filt(c, "highpass", 2500, 0.7, huelle(c, d, 0, 0.35, 0.012)), 0, 0.03);
    } },
    { id: "kick808", name: "808-Bassdrum", art: "drum", dauer: 1.5, bau(c, d) {
      const o = osz(c, "sine", 115, saett(c, 1.6, huelle(c, d, 0, 0.95, 1.35, 0.003)), 0, 1.5);
      o.frequency.exponentialRampToValueAtTime(43, 0.25);
    } },
    { id: "snare", name: "Snare", art: "drum", dauer: 0.35, bau(c, d) {
      rauschen(c, filt(c, "highpass", 1300, 0.7, huelle(c, d, 0, 0.7, 0.22)), 0, 0.3);
      const o = osz(c, "triangle", 200, huelle(c, d, 0, 0.6, 0.12), 0, 0.2);
      o.frequency.exponentialRampToValueAtTime(150, 0.1);
    } },
    { id: "clap", name: "Klatschen", art: "drum", dauer: 0.4, bau(c, d) {
      [0, 0.012, 0.024].forEach((v) => rauschen(c, filt(c, "bandpass", 1200, 1.2, huelle(c, d, v, 0.8, 0.02, 0.001)), v, 0.03));
      rauschen(c, filt(c, "bandpass", 1100, 1, huelle(c, d, 0.035, 0.9, 0.22, 0.001)), 0.035, 0.3);
    } },
    { id: "hatC", name: "Hi-Hat zu", art: "becken", dauer: 0.12, bau(c, d) { metall(c, d, 0, 0.06, 0.8); } },
    { id: "hatO", name: "Hi-Hat offen", art: "becken", dauer: 0.6, bau(c, d) { metall(c, d, 0, 0.5, 0.65); } },
    { id: "rim", name: "Rimshot", art: "perc", dauer: 0.12, bau(c, d) {
      osz(c, "triangle", 1700, filt(c, "bandpass", 1700, 3, huelle(c, d, 0, 0.8, 0.05, 0.001)), 0, 0.1);
      rauschen(c, filt(c, "bandpass", 3000, 1, huelle(c, d, 0, 0.35, 0.03, 0.001)), 0, 0.06);
    } },
    { id: "shaker", name: "Shaker", art: "perc", dauer: 0.16, bau(c, d) {
      rauschen(c, filt(c, "bandpass", 6500, 1, huelle(c, d, 0, 0.6, 0.09, 0.02)), 0, 0.15);
    } },
    { id: "tomL", name: "Tom tief", art: "drum", dauer: 0.55, bau(c, d) {
      const o = osz(c, "sine", 150, huelle(c, d, 0, 0.95, 0.45), 0, 0.55);
      o.frequency.exponentialRampToValueAtTime(95, 0.35);
      rauschen(c, filt(c, "bandpass", 600, 1, huelle(c, d, 0, 0.2, 0.03)), 0, 0.05);
    } },
    { id: "tomH", name: "Tom hoch", art: "drum", dauer: 0.45, bau(c, d) {
      const o = osz(c, "sine", 240, huelle(c, d, 0, 0.95, 0.35), 0, 0.45);
      o.frequency.exponentialRampToValueAtTime(160, 0.3);
      rauschen(c, filt(c, "bandpass", 900, 1, huelle(c, d, 0, 0.2, 0.03)), 0, 0.05);
    } },
    { id: "cowbell", name: "Kuhglocke", art: "perc", dauer: 0.4, bau(c, d) {
      const f = filt(c, "bandpass", 900, 2, huelle(c, d, 0, 0.7, 0.35, 0.001));
      osz(c, "square", 540, f, 0, 0.4);
      osz(c, "square", 800, f, 0, 0.4);
    } },
    { id: "crash", name: "Becken", art: "becken", dauer: 2, bau(c, d) {
      metall(c, d, 0, 1.8, 0.5);
      rauschen(c, filt(c, "highpass", 5000, 0.7, huelle(c, d, 0, 0.4, 1.6, 0.001)), 0, 1.9);
    } },
    { id: "conga", name: "Conga", art: "perc", dauer: 0.35, bau(c, d) {
      const o = osz(c, "sine", 360, huelle(c, d, 0, 0.9, 0.28), 0, 0.35);
      o.frequency.exponentialRampToValueAtTime(320, 0.05);
    } },
    { id: "bass", name: "Bass (C)", art: "ton", dauer: 0.8, bau(c, d) {
      const f = filt(c, "lowpass", 1200, 4, huelle(c, d, 0, 0.7, 0.7));
      f.frequency.exponentialRampToValueAtTime(200, 0.5);
      osz(c, "sawtooth", hz(36), f, 0, 0.8);
      osz(c, "square", hz(36) * 0.5, f, 0, 0.8);
    } },
    { id: "sub", name: "808-Bass (C)", art: "ton", dauer: 1.8, bau(c, d) {
      osz(c, "sine", hz(36), saett(c, 2.2, huelle(c, d, 0, 0.9, 1.6, 0.004)), 0, 1.8);
    } },
    { id: "stab", name: "Akkord (Cm)", art: "ton", dauer: 0.6, akkord: [48, 51, 55, 60], bau(c, d, n = [48, 51, 55, 60]) { akkord(c, d, n, "sawtooth", 0.25, 0.5, 0.003, 2400, 600); } },
    { id: "pluck", name: "Zupfen (C)", art: "ton", dauer: 0.5, bau(c, d) {
      const f = filt(c, "lowpass", 3000, 2, huelle(c, d, 0, 0.6, 0.45));
      f.frequency.exponentialRampToValueAtTime(300, 0.3);
      osz(c, "triangle", hz(60), f, 0, 0.5);
      osz(c, "sawtooth", hz(60), f, 0, 0.5);
    } },
    { id: "pad", name: "Fläche (Cm)", art: "ton", dauer: 2.4, akkord: [48, 51, 55, 58], bau(c, d, n = [48, 51, 55, 58]) { akkord(c, d, n, "sawtooth", 0.14, 1.7, 0.6, 1500); } },
    { id: "lead", name: "Lead (C)", art: "ton", dauer: 0.9, bau(c, d) {
      const o = osz(c, "square", hz(60), filt(c, "lowpass", 2500, 1, huelle(c, d, 0, 0.35, 0.8, 0.01)), 0, 0.9);
      const lfo = osz(c, "sine", 5.5, c.createGain(), 0, 0.9);
      const tiefe = c.createGain();
      tiefe.gain.value = 6;
      lfo.disconnect();
      lfo.connect(tiefe);
      tiefe.connect(o.frequency);
    } },
    { id: "bell", name: "Glocke (C)", art: "ton", dauer: 1.6, bau(c, d) {
      osz(c, "sine", hz(72), huelle(c, d, 0, 0.5, 1.4), 0, 1.6);
      osz(c, "sine", hz(72) * 2.76, huelle(c, d, 0, 0.2, 0.7), 0, 1);
      osz(c, "sine", hz(72) * 5.4, huelle(c, d, 0, 0.1, 0.3), 0, 0.5);
    } },
    { id: "zap", name: "Laser", art: "fx", dauer: 0.4, bau(c, d) {
      const o = osz(c, "square", 2400, huelle(c, d, 0, 0.4, 0.32), 0, 0.4);
      o.frequency.exponentialRampToValueAtTime(80, 0.3);
    } },
    { id: "riser", name: "Rauschen hoch", art: "fx", dauer: 1.6, bau(c, d) {
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.linearRampToValueAtTime(0.8, 1.4);
      g.gain.linearRampToValueAtTime(0.0001, 1.55);
      g.connect(d);
      const f = filt(c, "bandpass", 300, 4, g);
      f.frequency.exponentialRampToValueAtTime(7000, 1.4);
      rauschen(c, f, 0, 1.6);
    } },
    { id: "scratch", name: "Scratch", art: "fx", dauer: 0.45, bau(c, d) {
      const o = osz(c, "sawtooth", 300, filt(c, "bandpass", 1200, 1.5, huelle(c, d, 0, 0.5, 0.38, 0.005)), 0, 0.45);
      o.frequency.linearRampToValueAtTime(900, 0.1);
      o.frequency.linearRampToValueAtTime(200, 0.22);
      o.frequency.linearRampToValueAtTime(700, 0.35);
    } },
    // ---------------- 40 weitere Sounds ----------------
    // Drums
    { id: "kickHart", name: "Bassdrum hart", art: "drum", dauer: 0.4, bau(c, d) {
      const o = osz(c, "sine", 170, huelle(c, d, 0, 1, 0.3), 0, 0.4);
      o.frequency.exponentialRampToValueAtTime(50, 0.08);
      rauschen(c, filt(c, "highpass", 3000, 0.7, huelle(c, d, 0, 0.5, 0.008, 0.001)), 0, 0.02);
    } },
    { id: "kickWeich", name: "Bassdrum weich", art: "drum", dauer: 0.4, bau(c, d) {
      const o = osz(c, "sine", 100, filt(c, "lowpass", 600, 0.7, huelle(c, d, 0, 0.8, 0.3, 0.004)), 0, 0.4);
      o.frequency.exponentialRampToValueAtTime(50, 0.1);
    } },
    { id: "kickDist", name: "Bassdrum verzerrt", art: "drum", dauer: 0.6, bau(c, d) {
      const o = osz(c, "sine", 140, saett(c, 6, filt(c, "lowpass", 3000, 0.7, huelle(c, d, 0, 0.8, 0.5))), 0, 0.6);
      o.frequency.exponentialRampToValueAtTime(45, 0.15);
    } },
    { id: "kickSub", name: "Sub-Boom", art: "drum", dauer: 2, bau(c, d) {
      const o = osz(c, "sine", 70, huelle(c, d, 0, 1, 1.8, 0.005), 0, 2);
      o.frequency.exponentialRampToValueAtTime(38, 0.4);
    } },
    { id: "snare808", name: "808-Snare", art: "drum", dauer: 0.3, bau(c, d) {
      osz(c, "triangle", 238, huelle(c, d, 0, 0.5, 0.15), 0, 0.2);
      osz(c, "sine", 476, huelle(c, d, 0, 0.3, 0.1), 0, 0.15);
      rauschen(c, filt(c, "highpass", 2000, 0.7, huelle(c, d, 0, 0.6, 0.18)), 0, 0.25);
    } },
    { id: "snareBesen", name: "Snare Besen", art: "drum", dauer: 0.45, bau(c, d) {
      rauschen(c, filt(c, "bandpass", 4000, 0.5, huelle(c, d, 0, 0.45, 0.35, 0.03)), 0, 0.45);
    } },
    { id: "snareGross", name: "Snare groß", art: "drum", dauer: 0.6, bau(c, d) {
      rauschen(c, filt(c, "highpass", 900, 0.7, huelle(c, d, 0, 0.9, 0.45)), 0, 0.55);
      const o = osz(c, "triangle", 180, huelle(c, d, 0, 0.7, 0.2), 0, 0.3);
      o.frequency.exponentialRampToValueAtTime(120, 0.15);
    } },
    { id: "snareKurz", name: "Snare kurz", art: "drum", dauer: 0.12, bau(c, d) {
      rauschen(c, filt(c, "highpass", 3000, 0.7, huelle(c, d, 0, 0.7, 0.07, 0.001)), 0, 0.1);
      const o = osz(c, "triangle", 330, huelle(c, d, 0, 0.5, 0.05, 0.001), 0, 0.08);
      o.frequency.exponentialRampToValueAtTime(250, 0.05);
    } },
    { id: "tomMitte", name: "Tom mittel", art: "drum", dauer: 0.5, bau(c, d) {
      const o = osz(c, "sine", 190, huelle(c, d, 0, 0.95, 0.4), 0, 0.5);
      o.frequency.exponentialRampToValueAtTime(125, 0.3);
      rauschen(c, filt(c, "bandpass", 750, 1, huelle(c, d, 0, 0.2, 0.03)), 0, 0.05);
    } },
    // Becken und Hi-Hats
    { id: "hatPedal", name: "Hi-Hat Pedal", art: "becken", dauer: 0.06, bau(c, d) { metall(c, d, 0, 0.025, 0.6); } },
    { id: "hatTicker", name: "Hi-Hat Ticker", art: "becken", dauer: 0.05, bau(c, d) {
      rauschen(c, filt(c, "highpass", 10000, 0.7, huelle(c, d, 0, 0.6, 0.02, 0.001)), 0, 0.04);
    } },
    { id: "hatHalb", name: "Hi-Hat halboffen", art: "becken", dauer: 0.3, bau(c, d) { metall(c, d, 0, 0.2, 0.65); } },
    { id: "ride", name: "Ride-Becken", art: "becken", dauer: 1.4, bau(c, d) {
      metall(c, d, 0, 0.9, 0.3);
      osz(c, "sine", 1900, huelle(c, d, 0, 0.15, 1.1), 0, 1.3);
      osz(c, "sine", 2850, huelle(c, d, 0, 0.1, 0.8), 0, 1);
    } },
    { id: "splash", name: "Splash", art: "becken", dauer: 0.8, bau(c, d) {
      metall(c, d, 0, 0.6, 0.5);
      rauschen(c, filt(c, "highpass", 6000, 0.7, huelle(c, d, 0, 0.3, 0.5, 0.001)), 0, 0.7);
    } },
    { id: "china", name: "China-Becken", art: "becken", dauer: 1.4, bau(c, d) {
      rauschen(c, filt(c, "bandpass", 3500, 0.7, saett(c, 4, huelle(c, d, 0, 0.45, 1.2, 0.001))), 0, 1.3);
      metall(c, d, 0, 1, 0.3);
    } },
    { id: "beckenRueck", name: "Becken rückwärts", art: "becken", dauer: 1.4, bau(c, d) {
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.exponentialRampToValueAtTime(0.8, 1.2);
      g.gain.linearRampToValueAtTime(0.0001, 1.3);
      g.connect(d);
      const bp = filt(c, "bandpass", 4000, 0.6, g);
      bp.frequency.exponentialRampToValueAtTime(9000, 1.2);
      rauschen(c, filt(c, "highpass", 4000, 0.7, bp), 0, 1.4);
    } },
    // Percussion
    { id: "bongoH", name: "Bongo hoch", art: "perc", dauer: 0.18, bau(c, d) {
      const o = osz(c, "sine", 480, huelle(c, d, 0, 0.8, 0.12, 0.001), 0, 0.18);
      o.frequency.exponentialRampToValueAtTime(420, 0.03);
    } },
    { id: "bongoT", name: "Bongo tief", art: "perc", dauer: 0.25, bau(c, d) {
      const o = osz(c, "sine", 320, huelle(c, d, 0, 0.8, 0.18, 0.001), 0, 0.25);
      o.frequency.exponentialRampToValueAtTime(280, 0.04);
    } },
    { id: "clave", name: "Clave", art: "perc", dauer: 0.08, bau(c, d) { osz(c, "sine", 2500, huelle(c, d, 0, 0.7, 0.05, 0.001), 0, 0.08); } },
    { id: "holzblock", name: "Holzblock", art: "perc", dauer: 0.12, bau(c, d) {
      osz(c, "sine", 1000, filt(c, "bandpass", 1000, 8, huelle(c, d, 0, 0.9, 0.08, 0.001)), 0, 0.12);
      osz(c, "triangle", 1500, huelle(c, d, 0, 0.15, 0.03, 0.001), 0, 0.05);
    } },
    { id: "triangel", name: "Triangel", art: "perc", dauer: 1.3, bau(c, d) {
      osz(c, "sine", 4200, huelle(c, d, 0, 0.3, 1.2, 0.001), 0, 1.3);
      osz(c, "sine", 4200 * 2.32, huelle(c, d, 0, 0.1, 0.6, 0.001), 0, 0.7);
    } },
    { id: "tamburin", name: "Tamburin", art: "perc", dauer: 0.3, bau(c, d) {
      [0, 0.018, 0.034].forEach((v, i) => rauschen(c, filt(c, "bandpass", 7000, 1.2, huelle(c, d, v, 0.5 - i * 0.1, 0.12, 0.001)), v, 0.15));
      metall(c, d, 0, 0.22, 0.25);
    } },
    { id: "snap", name: "Fingerschnipsen", art: "perc", dauer: 0.08, bau(c, d) {
      rauschen(c, filt(c, "bandpass", 2200, 3, huelle(c, d, 0, 0.9, 0.04, 0.001)), 0, 0.06);
      osz(c, "triangle", 1800, huelle(c, d, 0, 0.2, 0.02, 0.001), 0, 0.04);
    } },
    { id: "agogo", name: "Agogo", art: "perc", dauer: 0.4, bau(c, d) {
      osz(c, "sine", 940, huelle(c, d, 0, 0.5, 0.3, 0.001), 0, 0.4);
      osz(c, "sine", 940 * 2.4, huelle(c, d, 0, 0.2, 0.15, 0.001), 0, 0.2);
    } },
    { id: "timbale", name: "Timbale", art: "perc", dauer: 0.45, bau(c, d) {
      const o = osz(c, "sine", 420, huelle(c, d, 0, 0.7, 0.3, 0.001), 0, 0.4);
      o.frequency.exponentialRampToValueAtTime(400, 0.05);
      rauschen(c, filt(c, "bandpass", 3000, 1, huelle(c, d, 0, 0.4, 0.15, 0.001)), 0, 0.2);
      osz(c, "sine", 1100, huelle(c, d, 0, 0.1, 0.4, 0.001), 0, 0.45);
    } },
    // Töne und Bass (alle auf C gestimmt, damit der Tasten-Modus passt)
    { id: "acid", name: "Acid-Bass (C)", art: "ton", dauer: 0.5, bau(c, d) {
      const f = filt(c, "lowpass", 2500, 18, huelle(c, d, 0, 0.45, 0.4));
      f.frequency.exponentialRampToValueAtTime(300, 0.25);
      osz(c, "sawtooth", hz(36), f, 0, 0.5);
    } },
    { id: "reese", name: "Reese-Bass (C)", art: "ton", dauer: 1.3, bau(c, d) {
      const f = filt(c, "lowpass", 500, 1, huelle(c, d, 0, 0.5, 1.2, 0.02));
      osz(c, "sawtooth", hz(36) * 0.99, f, 0, 1.3);
      osz(c, "sawtooth", hz(36) * 1.01, f, 0, 1.3);
    } },
    { id: "wobble", name: "Wobble-Bass (C)", art: "ton", dauer: 1.5, bau(c, d) {
      const f = filt(c, "lowpass", 600, 8, huelle(c, d, 0, 0.5, 1.4, 0.01));
      lfo(c, 4, 450, f.frequency, 1.5);
      osz(c, "sawtooth", hz(36), f, 0, 1.5);
      osz(c, "square", hz(36) * 0.5, f, 0, 1.5);
    } },
    { id: "orgel", name: "Orgel (C)", art: "ton", dauer: 1.1, bau(c, d) {
      const g = huelle(c, d, 0, 0.18, 1, 0.01);
      [[48, 1], [60, 0.8], [67, 0.6], [72, 0.5]].forEach(([m, l]) => {
        const lg = c.createGain();
        lg.gain.value = l;
        lg.connect(g);
        osz(c, "sine", hz(m), lg, 0, 1.1);
      });
    } },
    { id: "epiano", name: "E-Piano (Cmaj7)", art: "ton", dauer: 1.6, akkord: [48, 52, 55, 59], bau(c, d, n = [48, 52, 55, 59]) {
      n.forEach((m, k) => {
        const t = k * 0.012;
        osz(c, "sine", hz(m), huelle(c, d, t, 0.2, 1.4, 0.005), t, 1.5);
        osz(c, "triangle", hz(m + 12), huelle(c, d, t, 0.05, 0.4, 0.003), t, 0.5);
      });
    } },
    { id: "streicher", name: "Streicher (Cm)", art: "ton", dauer: 2.4, akkord: [48, 51, 55, 60], bau(c, d, n = [48, 51, 55, 60]) { akkord(c, d, n, "sawtooth", 0.12, 1.8, 0.45, 2000); } },
    { id: "blaeser", name: "Bläser (C)", art: "ton", dauer: 0.65, akkord: [48, 52, 55, 60], bau(c, d, n = [48, 52, 55, 60]) { akkord(c, d, n, "sawtooth", 0.18, 0.55, 0.03, 800, 2200); } },
    { id: "marimba", name: "Marimba (C)", art: "ton", dauer: 0.6, bau(c, d) {
      osz(c, "sine", hz(60), huelle(c, d, 0, 0.7, 0.5, 0.002), 0, 0.6);
      osz(c, "sine", hz(60) * 4, huelle(c, d, 0, 0.2, 0.08, 0.001), 0, 0.1);
    } },
    { id: "supersaw", name: "Supersaw (C)", art: "ton", dauer: 1, bau(c, d) {
      const f = filt(c, "lowpass", 4000, 0.7, huelle(c, d, 0, 0.25, 0.9, 0.01));
      [0.985, 0.993, 1, 1.007, 1.015].forEach((v) => osz(c, "sawtooth", hz(60) * v, f, 0, 1));
    } },
    { id: "chip", name: "Chip-Ton (C)", art: "ton", dauer: 0.4, bau(c, d) { osz(c, "square", hz(72), huelle(c, d, 0, 0.3, 0.35, 0.002), 0, 0.4); } },
    // Effekte
    { id: "impact", name: "Einschlag", art: "fx", dauer: 1.6, bau(c, d) {
      const o = osz(c, "sine", 90, huelle(c, d, 0, 1, 1.5, 0.002), 0, 1.6);
      o.frequency.exponentialRampToValueAtTime(30, 1.2);
      rauschen(c, filt(c, "lowpass", 1200, 0.7, huelle(c, d, 0, 0.6, 0.8, 0.001)), 0, 1);
    } },
    { id: "downlifter", name: "Rauschen runter", art: "fx", dauer: 1.5, bau(c, d) {
      const f = filt(c, "bandpass", 6000, 3, huelle(c, d, 0, 0.7, 1.4, 0.01));
      f.frequency.exponentialRampToValueAtTime(200, 1.4);
      rauschen(c, f, 0, 1.5);
    } },
    { id: "blub", name: "Blubb", art: "fx", dauer: 0.16, bau(c, d) {
      const o = osz(c, "sine", 300, huelle(c, d, 0, 0.7, 0.12, 0.002), 0, 0.16);
      o.frequency.exponentialRampToValueAtTime(1200, 0.08);
    } },
    { id: "tapestopp", name: "Band-Stopp", art: "fx", dauer: 1, bau(c, d) {
      const f = filt(c, "lowpass", 1800, 0.7, huelle(c, d, 0, 0.3, 0.9, 0.005));
      [48, 55, 60].forEach((m) => {
        const o = osz(c, "sawtooth", hz(m), f, 0, 1);
        o.frequency.exponentialRampToValueAtTime(hz(m) * 0.15, 0.8);
      });
    } },
    { id: "sirene", name: "Sirene", art: "fx", dauer: 1.8, bau(c, d) {
      const o = osz(c, "square", 600, filt(c, "lowpass", 2500, 0.7, huelle(c, d, 0, 0.25, 1.6, 0.05)), 0, 1.8);
      lfo(c, 2.5, 250, o.frequency, 1.8);
    } }
  ];
  const KIT = ["kick", "kick808", "snare", "clap", "hatC", "hatO", "rim", "shaker", "tomL", "tomH", "cowbell", "crash", "bass", "stab", "pluck", "zap"];
  // Sound-Pakete (70 Hip-Hop, 70 Hard Techno) aus sampler-pakete.js – werden erst bei Bedarf gebaut
  if (typeof window.padWerkPakete === "function") {
    try { EINGEBAUT.push(...window.padWerkPakete({ osz, huelle, rauschen, filt, saett, lfo, hz, akkord, metall })); } catch (e) { /* ohne Pakete weiter */ }
  }

  // Akkord wählen: Jeder Ton-Sound lässt sich auf einen anderen Ton oder Akkord umstellen, z. B. A7.
  // - Akkord-Sounds (mit Feld "akkord") werden mit den neuen Noten neu gebaut.
  // - Ein-Ton-Sounds (Bass, Lead, Glocke …) werden aus verschobenen Kopien zum Akkord gemischt.
  // part.akkord = "" (wie im Original) oder "Grundton/Art", z. B. "9/7" = A7, "9/e" = nur der Ton A.
  const AKKORD_ARTEN = [
    ["e", "Einzelton", [0]], ["", "Dur", [0, 4, 7, 12]], ["m", "Moll", [0, 3, 7, 12]], ["7", "7", [0, 4, 7, 10]], ["maj7", "maj7", [0, 4, 7, 11]],
    ["m7", "m7", [0, 3, 7, 10]], ["6", "6", [0, 4, 7, 9]], ["m6", "m6", [0, 3, 7, 9]], ["sus2", "sus2", [0, 2, 7, 12]],
    ["sus4", "sus4", [0, 5, 7, 12]], ["dim7", "dim7 (vermindert)", [0, 3, 6, 9]], ["+", "+ (übermäßig)", [0, 4, 8, 12]],
    ["9", "9", [0, 4, 7, 10, 14]], ["maj9", "maj9", [0, 4, 7, 11, 14]], ["m9", "m9", [0, 3, 7, 10, 14]], ["add9", "add9", [0, 4, 7, 14]],
    ["5", "5 (Powerchord)", [0, 7, 12]]
  ];
  const AKKORD_MUSTER = /^(1[01]|[0-9])\/(e|m|7|maj7|m7|6|m6|sus2|sus4|dim7|\+|9|maj9|m9|add9|5)?$/;
  const istAkkordSound = (id) => { const s = EINGEBAUT.find((x) => x.id === id); return !!(s && (s.akkord || s.art === "ton")); };
  function akkordTeile(wahl) {
    const [ton, art] = wahl.split("/");
    return { ton: Number(ton), art: AKKORD_ARTEN.find((a) => a[0] === art) };
  }
  const akkordName = (wahl) => { const { ton, art } = akkordTeile(wahl); return NOTEN[ton] + (art[0] === "e" ? "" : art[0]); };
  const originalAkkord = (s) => { const m = s.name.match(/\(([^)]+)\)\s*$/); return m ? m[1] : s.name.split(" ").pop(); };
  // Grundton und Art des Originals, z. B. "Cmaj7" -> { ton: 0, art: "maj7" }; Ein-Ton-Sounds -> Art "e"
  function originalTeile(s) {
    const m = originalAkkord(s).match(/^([A-H]#?)(.*)$/);
    const ton = m ? Math.max(0, NOTEN.indexOf(m[1])) : 0;
    let art = m ? m[2] : "";
    if (!s.akkord) art = "e";
    else if (!AKKORD_ARTEN.some((a) => a[0] === art)) art = "";
    return { ton, art };
  }
  // Puffer-Name eines Parts: mit eigenem Akkord "stab@9/7", sonst einfach die Sample-Id
  const pufferId = (part) => (part.akkord && istAkkordSound(part.sample) ? part.sample + "@" + part.akkord : part.sample);
  const partName = (part) => sampleName(part.sample) + (pufferId(part) !== part.sample ? " → " + akkordName(part.akkord) : "");
  // Sound mit anderem Akkord bauen (gleiche Lage wie das Original)
  function akkordPufferBauen(id) {
    const [basis, wahl] = id.split("@");
    const s = EINGEBAUT.find((x) => x.id === basis);
    if (!s || !istAkkordSound(basis) || !AKKORD_MUSTER.test(wahl || "")) return Promise.reject(new Error("kein Akkord-Sound"));
    if (!s.akkord) {
      if (puffer.has(id)) return Promise.resolve();
      return soundBauen(s).then(() => { if (!puffer.has(id)) puffer.set(id, akkordAusEinzelton(s, wahl)); });
    }
    const { ton, art } = akkordTeile(wahl);
    const grund = Math.floor(Math.min(...s.akkord) / 12) * 12 + ton;
    const noten = art[2].map((x) => grund + x);
    return soundBauen({ id, dauer: s.dauer, bau: (c, d) => s.bau(c, d, noten) });
  }
  // Ein-Ton-Sound -> Akkord: jede Note ist eine tonhöhenverschobene Kopie. Höhere Noten werden vorher
  // gedehnt (Tonhöhe bleibt), damit nach dem Verschieben alle Noten gleich lang klingen.
  function akkordAusEinzelton(s, wahl) {
    const quelle = puffer.get(s.id);
    const { ton, art } = akkordTeile(wahl);
    const m = originalAkkord(s).match(/^([A-H]#?)/);
    const original = m ? Math.max(0, NOTEN.indexOf(m[1])) : 0;
    const basis = ((ton - original + 18) % 12) - 6; // höchstens 6 Halbtöne nach unten oder 5 nach oben
    const spuren = art[2].map((iv) => {
      const r = Math.pow(2, (basis + iv) / 12);
      const q = r > 1.001 ? dehnenVocoder(quelle, r).getChannelData(0) : quelle.getChannelData(0);
      const len = Math.floor(q.length / r);
      const d = new Float32Array(len);
      for (let i = 0; i < len; i++) { const pos = i * r, j = Math.floor(pos), f = pos - j; d[i] = (q[j] || 0) * (1 - f) + (q[j + 1] || 0) * f; }
      return d;
    });
    const buf = ctx.createBuffer(1, Math.max(...spuren.map((x) => x.length)), quelle.sampleRate);
    const d = buf.getChannelData(0);
    spuren.forEach((x) => { for (let i = 0; i < x.length; i++) d[i] += x[i]; });
    return normalisieren(buf);
  }

  // Bei diesen Effekten macht „nur Effekt“ Sinn (Effekt-Anteil über 50 % = Original leiser).
  // Bei Echo, Hall und „aus“ bleibt das Original immer voll da, sonst wäre der Sound weg.
  const ERSETZT_ORIGINAL = new Set(["chorus", "flanger", "phaser", "tremolo", "autowah", "ringmod", "verzerrer", "bitcrush"]);
  const FILTER_ARTEN = ["aus", "lpf", "hpf", "bpf", "lpf24", "hpf24", "notch", "peak", "bass", "hoehen", "telefon", "wah", "zu", "vokal"];
  const FX_ARTEN = ["aus", "delay", "hall", "verzerrer", "bitcrush", "pingpong", "bandecho", "chorus", "flanger", "phaser",
    "tremolo", "autowah", "ringmod", "raum", "kathedrale"];

  // ------------------------------------------------ Hip-Hop- und Hard-Techno-Effekte (je 15)
  // W = Werkzeugkasten (siehe weitereFx): ein/aus, m = Stärke 0..1, schlag = Takt-Abstand in s, bpm
  const sat = (k) => (x) => Math.tanh(k * x) / Math.tanh(k);
  const quant = (stufen, vor = 1) => (x) => Math.sign(x) * Math.min(1, Math.ceil(Math.abs(Math.tanh(vor * x)) * stufen / 2) / (stufen / 2));
  const PAKET_FX = [
    // --- Hip-Hop
    { id: "hh-vinyl", gruppe: "hiphop", name: "Vinyl-Lo-Fi", ersetzt: true, bau(W) {
      const d = W.delay(0.012); W.lfo(0.55, 0.0008 + W.m * 0.0015, d.delayTime);
      W.kette(W.filter("highpass", 250, 0.7), W.filter("lowpass", 3800 - W.m * 1800, 0.7), d, W.shaper(sat(1.5)), W.gain(1.3)); } },
    { id: "hh-kassette", gruppe: "hiphop", name: "Kassette (leiernd)", ersetzt: true, bau(W) {
      const d = W.delay(0.015); W.lfo(0.4, 0.001 + W.m * 0.002, d.delayTime); W.lfo(6, 0.0002 + W.m * 0.0003, d.delayTime);
      W.kette(d, W.filter("lowpass", 6500, 0.7), W.shaper(sat(1.4))); } },
    { id: "hh-retro12", gruppe: "hiphop", name: "Retro-Sampler (12 Bit)", ersetzt: true, bau(W) {
      W.kette(W.filter("lowpass", 11000 - W.m * 6000, 0.7), W.shaper(quant(Math.round(64 - W.m * 48), 1.5)), W.gain(0.9)); } },
    { id: "hh-band", gruppe: "hiphop", name: "Band-Sättigung (warm)", ersetzt: true, bau(W) {
      W.kette(W.shaper(sat(1 + W.m * 4)), W.filter("lowshelf", 100, 0.7, 3), W.filter("highshelf", 9000, 0.7, -4)); } },
    { id: "hh-dub", gruppe: "hiphop", name: "Dub-Echo", takt: true, bau(W) {
      const d = W.delay(Math.min(1.9, W.schlag * 2)), fb = W.gain(0.5 + W.m * 0.4);
      const bp = W.filter("bandpass", 1200, 0.8), hp = W.filter("highpass", 300, 0.7);
      W.ein.connect(d); d.connect(bp); bp.connect(hp); hp.connect(fb); fb.connect(d); hp.connect(W.aus); } },
    { id: "hh-slap", gruppe: "hiphop", name: "Slapback (kurzes Echo)", bau(W) {
      W.kette(W.delay(0.09 + W.m * 0.05), W.filter("lowpass", 5000, 0.7), W.gain(0.8)); } },
    { id: "hh-triole", gruppe: "hiphop", name: "Triolen-Echo", bau(W) {
      const d = W.delay(Math.min(1.9, 60 / W.bpm / 3)), fb = W.gain(0.3 + W.m * 0.5), lp = W.filter("lowpass", 4000, 0.7);
      W.ein.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(W.aus); } },
    { id: "hh-platte", gruppe: "hiphop", name: "Platten-Hall (hell)", bau(W) {
      W.kette(W.filter("highpass", 250, 0.7), W.conv(W.impuls(1.2 + W.m * 1.5, 3, 0))); } },
    { id: "hh-keller", gruppe: "hiphop", name: "Jazz-Keller (klein, dunkel)", bau(W) {
      W.kette(W.conv(W.impuls(0.5 + W.m * 0.5, 2, 6)), W.filter("lowpass", 2500, 0.7)); } },
    { id: "hh-radio", gruppe: "hiphop", name: "Radio (verzerrt)", ersetzt: true, bau(W) {
      W.kette(W.filter("bandpass", 1500, 1.5), W.gain(2), W.shaper(sat(3 + W.m * 8)), W.gain(0.8)); } },
    { id: "hh-chop", gruppe: "hiphop", name: "Chopper (im Takt)", takt: true, ersetzt: true, bau(W) {
      const g = W.gain(1 - W.m * 0.5); W.lfoTakt(1 / W.schlag, W.m * 0.5, g.gain, "sawtooth", 0.5); W.kette(g); } },
    { id: "hh-leier", gruppe: "hiphop", name: "Leier (Tonhöhe schwankt)", ersetzt: true, bau(W) {
      const d = W.delay(0.03); W.lfo(1 + W.m * 3, 0.004 * (0.3 + W.m), d.delayTime); W.kette(d); } },
    { id: "hh-presse", gruppe: "hiphop", name: "Boom-Bap-Presse (Kompressor)", ersetzt: true, bau(W) {
      const k = W.neu(W.c.createDynamicsCompressor());
      k.threshold.value = -24 - W.m * 16; k.ratio.value = 8 + W.m * 12;
      if (k.attack) k.attack.value = 0.003; if (k.release) k.release.value = 0.15;
      W.kette(k, W.gain(2 + W.m * 2), W.shaper(sat(1.2))); } },
    { id: "hh-breite", gruppe: "hiphop", name: "Stereo-Breite", ersetzt: true, bau(W) {
      const pl = W.pan(-0.9), pr = W.pan(0.9), d = W.delay(0.012 + W.m * 0.015);
      W.ein.connect(pl); pl.connect(W.aus); W.ein.connect(d); d.connect(pr); pr.connect(W.aus); } },
    { id: "hh-rueckhall", gruppe: "hiphop", name: "Rückwärts-Hall (schwillt an)", bau(W) {
      const imp = W.impuls(0.8 + W.m * 1.5, 2, 0);
      for (let k = 0; k < imp.numberOfChannels; k++) imp.getChannelData(k).reverse();
      W.kette(W.conv(imp), W.gain(0.8)); } },
    // --- Hard Techno
    { id: "ht-rumble", gruppe: "techno", name: "Rumble (Bass-Grollen)", bau(W) {
      W.kette(W.conv(W.impuls(1.5 + W.m * 2, 1.5, 0)), W.filter("lowpass", 180, 1), W.gain(2), W.shaper(sat(4)), W.filter("highpass", 30, 0.7), W.gain(1.4)); } },
    { id: "ht-zerre", gruppe: "techno", name: "Hart-Verzerrer", ersetzt: true, bau(W) {
      W.kette(W.filter("highpass", 40, 0.7), W.shaper(sat(8 + W.m * 40)), W.filter("lowpass", 7000, 0.7), W.gain(0.6)); } },
    { id: "ht-clipper", gruppe: "techno", name: "Hard-Clipper", ersetzt: true, bau(W) {
      W.kette(W.gain(1 + W.m * 6), W.shaper((x) => x), W.gain(0.75)); } },
    { id: "ht-industrie", gruppe: "techno", name: "Industrie-Hall (metallisch)", bau(W) {
      const imp = W.impuls(1 + W.m * 2, 2, 0), abst = Math.round(W.c.sampleRate * 0.0037);
      for (let k = 0; k < imp.numberOfChannels; k++) { const dd = imp.getChannelData(k); for (let i = 0; i < dd.length; i += abst) dd[i] += 0.8 * (1 - i / dd.length); }
      W.kette(W.conv(imp), W.filter("highpass", 200, 0.7), W.gain(0.7)); } },
    { id: "ht-echo", gruppe: "techno", name: "Techno-Echo (angezerrt)", takt: true, bau(W) {
      const d = W.delay(Math.min(1.9, W.schlag)), fb = W.gain(0.4 + W.m * 0.45), ws = W.shaper(sat(2)), hp = W.filter("highpass", 250, 0.7);
      W.ein.connect(d); d.connect(hp); hp.connect(ws); ws.connect(fb); fb.connect(d); hp.connect(W.aus); } },
    { id: "ht-gate", gruppe: "techno", name: "Trance-Gate (1/16)", ersetzt: true, bau(W) {
      const g = W.gain(1 - W.m * 0.5); W.lfoTakt(W.bpm / 15, W.m * 0.5, g.gain, "square"); W.kette(g); } },
    { id: "ht-pumpen", gruppe: "techno", name: "Pumpen (Sidechain)", ersetzt: true, bau(W) {
      // auf jedem Schlag (Viertel) wird es kurz leise und kommt dann wieder hoch – genau auf der Bassdrum
      const g = W.gain(1), tief = 0.15 + W.m * 0.8;
      W.huelleTakt(60 / W.bpm, (x) => -tief * Math.pow(1 - Math.min(1, x / 0.7), 2), g.gain);
      W.kette(g); } },
    { id: "ht-acid", gruppe: "techno", name: "Acid-Resonanz (wandert)", ersetzt: true, bau(W) {
      const lp = W.filter("lowpass", 900, 10 + W.m * 8); W.lfoTakt(W.bpm / 240, 700, lp.frequency, "sine");
      W.kette(lp, W.shaper(sat(2)), W.gain(0.8)); } },
    { id: "ht-schredder", gruppe: "techno", name: "Schredder", ersetzt: true, bau(W) {
      W.kette(W.shaper(quant(Math.round(16 - W.m * 12), 4)), W.filter("highpass", 200, 0.7), W.gain(0.6)); } },
    { id: "ht-kamm", gruppe: "techno", name: "Metall-Kamm", ersetzt: true, bau(W) {
      const d = W.delay(0.004 - W.m * 0.0025), fb = W.gain(Math.min(0.93, 0.8 + W.m * 0.12)), nach = W.gain(0.4);
      W.ein.connect(d); d.connect(fb); fb.connect(d); d.connect(nach); nach.connect(W.aus); } },
    { id: "ht-tunnel", gruppe: "techno", name: "Tunnel-Hall (lang, dunkel)", bau(W) {
      W.kette(W.delay(0.08), W.conv(W.impuls(3 + W.m * 3, 2, 0)), W.filter("lowpass", 1200, 0.7), W.gain(1.3)); } },
    { id: "ht-halle", gruppe: "techno", name: "Lagerhalle", bau(W) {
      W.kette(W.conv(W.impuls(2 + W.m * 2.5, 1.8, 14)), W.filter("highpass", 120, 0.7), W.filter("lowpass", 6000, 0.7)); } },
    { id: "ht-laser", gruppe: "techno", name: "Laser-Flanger", ersetzt: true, bau(W) {
      const d = W.delay(0.003), fb = W.gain(Math.min(0.94, 0.85 + W.m * 0.09)); W.lfo(2 + W.m * 4, 0.0025, d.delayTime);
      W.ein.connect(d); d.connect(fb); fb.connect(d); d.connect(W.aus); } },
    { id: "ht-stotter", gruppe: "techno", name: "Stotter-Echo (1/32)", bau(W) {
      const d = W.delay(60 / W.bpm / 8), fb = W.gain(0.6 + W.m * 0.3);
      W.ein.connect(d); d.connect(fb); fb.connect(d); d.connect(W.aus); } },
    { id: "ht-alarm", gruppe: "techno", name: "Sirenen-Ringmod", ersetzt: true, bau(W) {
      const g = W.gain(0), traeger = W.lfo(400, 1, g.gain); W.lfo(0.5 + W.m * 2, 300, traeger.frequency); W.kette(g); } }
  ];
  const PAKET_FX_MAP = new Map(PAKET_FX.map((x) => [x.id, x]));
  PAKET_FX.forEach((x) => { FX_ARTEN.push(x.id); if (x.ersetzt) ERSETZT_ORIGINAL.add(x.id); });
  const taktFx = (art) => ["delay", "pingpong", "bandecho", "tremolo", "autowah"].includes(art) || !!(PAKET_FX_MAP.get(art) || {}).takt;

  // ------------------------------------------------ Hip-Hop- und Hard-Techno-Filter (je 15)
  // F = Werkzeugkasten (siehe filterKette); jeder Filter gibt sein letztes Glied zurück
  const formanten = { u: [300, 870, 2240], o: [450, 800, 2830], a: [800, 1150, 2900], e: [530, 1840, 2480], i: [270, 2290, 3010] };
  const PAKET_FILTER = [
    // --- Hip-Hop
    { id: "hh-lofi", gruppe: "hiphop", name: "Lo-Fi (Band)", bau: (F) => F.kette([F.bq("highpass", 250, 0.7), F.bq("lowpass", 2000 + F.part.cutoff * 4000, 0.8 + F.part.reso * 3), F.aus(1.4)]) },
    { id: "hh-808", gruppe: "hiphop", name: "808-Wärme", bau: (F) => F.kette([F.bq("lowshelf", 90, 0.7, 4 + F.part.reso * 10), F.bq("lowpass", 5000, 0.7)]) },
    { id: "hh-punch", gruppe: "hiphop", name: "Boom-Bap-Punch", bau: (F) => F.kette([F.bq("peaking", 100, 1.2, 4 + F.part.reso * 6), F.bq("peaking", 2500, 1.5, 3 + F.part.reso * 6)]) },
    { id: "hh-nebenan", gruppe: "hiphop", name: "Party nebenan (durch die Wand)", bau: (F) => { const fr = 350 + F.part.cutoff * 300; return F.kette([F.bq("lowpass", fr, 0.7 + F.part.reso * 2), F.bq("lowpass", fr, 0.7), F.aus(1.8)]); } },
    { id: "hh-radio", gruppe: "hiphop", name: "Altes Radio", bau: (F) => F.kette([F.bq("highpass", 300, 0.7), F.bq("bandpass", Math.max(700, Math.min(2500, F.fq)), 1.2), F.aus(2.2)]) },
    { id: "hh-megafon", gruppe: "hiphop", name: "Megafon", bau: (F) => F.kette([F.bq("highpass", 600, 0.7), F.bq("lowpass", 2600, 0.7), F.bq("peaking", 1500, 1.2, 8 + F.part.reso * 8)]) },
    { id: "hh-glanz", gruppe: "hiphop", name: "Glanz (Luft oben)", bau: (F) => F.kette([F.bq("highshelf", 9000, 0.7, 4 + F.part.reso * 10)]) },
    { id: "hh-wasser", gruppe: "hiphop", name: "Unterwasser", bau: (F) => F.kette([F.bq("lowpass", 500, 4 + F.part.reso * 8), F.aus(1.2)]) },
    { id: "hh-nasal", gruppe: "hiphop", name: "Nasal", bau: (F) => F.kette([F.bq("peaking", 1100, 4, 10 + F.part.reso * 6)]) },
    { id: "hh-scoop", gruppe: "hiphop", name: "Mitten raus (Scoop)", bau: (F) => F.kette([F.bq("lowshelf", 200, 0.7, 5), F.bq("peaking", 900, 0.6, -10 - F.part.reso * 6), F.bq("highshelf", 5000, 0.7, 5)]) },
    { id: "hh-wahzu", gruppe: "hiphop", name: "Wah (geht zu)", bau: (F) => {
      const q = 2 + F.part.reso * 6, start = Math.min(12000, Math.max(800, F.fq)), b = F.bq("bandpass", start, q);
      b.frequency.setValueAtTime(start, F.zeit); b.frequency.exponentialRampToValueAtTime(Math.max(200, start * 0.12), F.ende);
      return F.kette([b, F.aus(1.2 * Math.sqrt(q) + 0.6)]); } },
    { id: "hh-talkbox", gruppe: "hiphop", name: "Talkbox „U → A“", bau: (F) => F.formant("u", "a") },
    { id: "hh-vokal-o", gruppe: "hiphop", name: "Vokal „O“", bau: (F) => F.formant("o") },
    { id: "hh-vokal-e", gruppe: "hiphop", name: "Vokal „E“", bau: (F) => F.formant("e") },
    { id: "hh-vokal-i", gruppe: "hiphop", name: "Vokal „I“", bau: (F) => F.formant("i") },
    // --- Hard Techno
    { id: "ht-acid", gruppe: "techno", name: "Acid (Hüllkurve)", bau: (F) => {
      const lp = F.bq("lowpass", 1000, 6 + F.part.reso * 14), basis = Math.max(150, F.fq * 0.5);
      lp.frequency.setValueAtTime(Math.min(16000, Math.max(600, F.fq) * 4), F.zeit);
      lp.frequency.exponentialRampToValueAtTime(basis, F.zeit + Math.max(0.04, Math.min(F.len, 0.25)));
      return F.kette([lp]); } },
    { id: "ht-acid-auf", gruppe: "techno", name: "Acid (geht auf)", bau: (F) => {
      const lp = F.bq("lowpass", 150, 6 + F.part.reso * 14);
      lp.frequency.setValueAtTime(150, F.zeit); lp.frequency.exponentialRampToValueAtTime(Math.min(16000, Math.max(800, F.fq * 2)), F.ende);
      return F.kette([lp]); } },
    { id: "ht-bassraus", gruppe: "techno", name: "Bass raus (Hochpass steil)", bau: (F) => { const fr = 150 + F.part.cutoff * 250; return F.kette([F.bq("highpass", fr, 0.7), F.bq("highpass", fr, 0.7), F.aus(1.3)]); } },
    { id: "ht-sub", gruppe: "techno", name: "Sub-Boost", bau: (F) => F.kette([F.bq("highpass", 25, 0.7), F.bq("lowshelf", 60, 0.7, 6 + F.part.reso * 10)]) },
    { id: "ht-klick", gruppe: "techno", name: "Kick-Klick", bau: (F) => F.kette([F.bq("peaking", 60, 1, 3 + F.part.reso * 4), F.bq("peaking", 3500, 1.5, 6 + F.part.reso * 8)]) },
    { id: "ht-metall", gruppe: "techno", name: "Metall-Resonanz", bau: (F) => {
      const g = Math.max(200, Math.min(3000, F.fq));
      return F.kette([1, 2.76, 5.4].map((x) => F.bq("peaking", g * x, 15, 10 + F.part.reso * 8)).concat([F.aus(0.6)])); } },
    { id: "ht-kreischen", gruppe: "techno", name: "Kreischen", bau: (F) => F.kette([F.bq("highpass", 400, 0.7), F.bq("peaking", 2500, 3, 12 + F.part.reso * 6), F.aus(0.7)]) },
    { id: "ht-dunkel", gruppe: "techno", name: "Dunkel (Keller-Club)", bau: (F) => { const fr = 300 + F.part.cutoff * 900; return F.kette([F.bq("lowpass", fr, 0.7), F.bq("lowpass", fr, 0.7), F.bq("lowshelf", 120, 0.7, 4), F.aus(1.3)]); } },
    { id: "ht-zischen", gruppe: "techno", name: "Zischen (nur Höhen)", bau: (F) => F.kette([F.bq("highpass", 5000, 0.7), F.bq("highpass", 5000, 0.7), F.bq("highshelf", 8000, 0.7, 6), F.aus(2)]) },
    { id: "ht-riser", gruppe: "techno", name: "Riser (Hochpass geht auf)", bau: (F) => {
      const hp = F.bq("highpass", 30, 0.7 + F.part.reso * 6);
      hp.frequency.setValueAtTime(30, F.zeit); hp.frequency.exponentialRampToValueAtTime(Math.min(6000, Math.max(800, F.fq)), F.ende);
      return F.kette([hp]); } },
    { id: "ht-stotter", gruppe: "techno", name: "Filter-Stotter (1/16)", bau: (F) => {
      const basis = Math.max(300, F.fq), lp = F.bq("lowpass", basis * 0.55, 1 + F.part.reso * 8);
      F.lfo(F.bpm / 15, basis * 0.45, lp.frequency, "square");
      return F.kette([lp]); } },
    { id: "ht-wobble", gruppe: "techno", name: "Wobble (1/8)", bau: (F) => {
      const mitte = Math.max(400, F.fq) * 0.5, lp = F.bq("lowpass", mitte, 2 + F.part.reso * 10);
      F.lfo(F.bpm / 30, mitte * 0.8, lp.frequency, "sine");
      return F.kette([lp]); } },
    { id: "ht-kamm", gruppe: "techno", name: "Kammfilter (Ton-Resonanz)", bau: (F) => {
      const c = F.c, d = c.createDelay(0.05), fb = c.createGain(), summe = c.createGain();
      d.delayTime.value = 1 / Math.max(80, Math.min(4000, F.fq)); fb.gain.value = 0.6 + F.part.reso * 0.35; summe.gain.value = 0.6;
      F.quelle.connect(summe); F.quelle.connect(d); d.connect(fb); fb.connect(d); d.connect(summe);
      return summe; } },
    { id: "ht-kerbe", gruppe: "techno", name: "Kerben-Sweep", bau: (F) => {
      const n = F.bq("notch", 200, 1 + F.part.reso * 6);
      n.frequency.setValueAtTime(200, F.zeit); n.frequency.exponentialRampToValueAtTime(8000, F.ende);
      return F.kette([n]); } },
    { id: "ht-doppel", gruppe: "techno", name: "Doppel-Band", bau: (F) => {
      const c = F.c, g = Math.max(150, Math.min(4000, F.fq)), q = 2 + F.part.reso * 6, summe = c.createGain();
      summe.gain.value = 1.2 * Math.sqrt(q);
      [g, g * 3].forEach((fr) => { const b = F.bq("bandpass", fr, q); F.quelle.connect(b); b.connect(summe); });
      return summe; } }
  ];
  const PAKET_FILTER_MAP = new Map(PAKET_FILTER.map((x) => [x.id, x]));
  PAKET_FILTER.forEach((x) => FILTER_ARTEN.push(x.id));

  // ===================================================================== Patterns
  const FX_ZEITEN = ["1/16", "1/8T", "1/8", "3/16", "1/4"];
  const PAD_FX_PLAETZE = 3;
  function neuerPadFx() { return { art: "aus", menge: 0.5, mix: 0.5, zeit: "1/8" }; }
  function normPadFx(x) {
    const d = neuerPadFx();
    if (!x || typeof x !== "object") return d;
    const zahl = (v, std) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(1, Number(v))) : std);
    return { art: FX_ARTEN.includes(x.art) ? x.art : "aus", menge: zahl(x.menge, 0.5), mix: zahl(x.mix, 0.5), zeit: FX_ZEITEN.includes(x.zeit) ? x.zeit : "1/8" };
  }
  function neuerPart(i) {
    return {
      sample: KIT[i], level: 0.8, pan: 0, pitch: 0, start: 0, decay: 1, reverse: false,
      filter: "aus", cutoff: 0.7, reso: 0.15, send: 0, mute: false,
      // Filter-Plätze 2 und 3 (laufen hintereinander nach Filter 1)
      filter2: "aus", cutoff2: 0.5, reso2: 0.15, filter3: "aus", cutoff3: 0.5, reso3: 0.15,
      // eigene Effekte nur für dieses Pad (3 Plätze, hintereinander)
      padFx: [neuerPadFx(), neuerPadFx(), neuerPadFx()],
      gruppe: i === 4 || i === 5 ? "A" : "", steps: ".".repeat(MAX_STEPS), toene: ""
    };
  }
  function neuesPattern(name = "Leer", bpm = 120) {
    return { name, bpm, swing: 0, laenge: 1, fx: { art: "delay", menge: 0.4, zeit: "3/16" }, parts: Array.from({ length: ANZ_PARTS }, (_, i) => neuerPart(i)) };
  }
  const tonVon = (part, i) => (part.toene ? part.toene.charCodeAt(i) - 100 : 0);
  function setzeTon(part, i, ton) {
    if (!part.toene) { if (!ton) return; part.toene = "d".repeat(MAX_STEPS); }
    part.toene = part.toene.slice(0, i) + String.fromCharCode(100 + Math.max(-24, Math.min(24, ton))) + part.toene.slice(i + 1);
  }
  function setzeStep(part, i, zeichen) { part.steps = part.steps.slice(0, i) + zeichen + part.steps.slice(i + 1); }

  // Demo-Patterns (selbst ausgedacht). "x" = Schlag, "X" = Akzent, "." = Pause.
  function demo(name, bpm, swing, laenge, spuren, extra = {}) {
    const p = neuesPattern(name, bpm);
    p.swing = swing;
    p.laenge = laenge;
    Object.assign(p, extra);
    Object.entries(spuren).forEach(([k, s]) => {
      const part = p.parts[Number(k)];
      let muster = s.m;
      while (muster.length < laenge * 16) muster += muster;
      part.steps = (muster.slice(0, laenge * 16) + ".".repeat(MAX_STEPS)).slice(0, MAX_STEPS);
      if (s.toene) {
        let n = 0;
        for (let i = 0; i < laenge * 16; i++) if (part.steps[i] !== ".") setzeTon(part, i, s.toene[n++ % s.toene.length]);
      }
      Object.assign(part, s.p || {});
    });
    return p;
  }
  function demos() {
    return [
      demo("BOOM BAP", 90, 0.22, 1, {
        0: { m: "X.....x...x....." }, 2: { m: "....X.......X..." }, 4: { m: "x.x.x.x.x.x.x.x.", p: { level: 0.55 } },
        5: { m: "..............x.", p: { level: 0.5 } }, 6: { m: ".......x........", p: { level: 0.4 } },
        12: { m: "x.....x...x.....", toene: [0, 0, 3] }, 13: { m: "x...............", p: { level: 0.45, send: 0.35 } }
      }, { fx: { art: "hall", menge: 0.35, zeit: "3/16" } }),
      demo("ELECTRO", 116, 0, 2, {
        1: { m: "X.....x...x.....X.....x..x.x...." }, 3: { m: "....x.......x..." }, 4: { m: "XxXxXxXxXxXxXxXx", p: { level: 0.5 } },
        10: { m: "..x...x...x.x...", p: { level: 0.45 } }, 15: { m: "x...............................", p: { send: 0.5 } },
        12: { m: "x..x..x...x..x..", toene: [0, 0, 12, 3, 5, 7] }
      }, { fx: { art: "delay", menge: 0.45, zeit: "3/16" } }),
      demo("HOUSE", 124, 0.08, 1, {
        0: { m: "X...X...X...X..." }, 3: { m: "....x.......x..." }, 5: { m: "..x...x...x...x.", p: { level: 0.5 } },
        7: { m: "xxxxxxxxxxxxxxxx", p: { level: 0.35 } }, 13: { m: "...x.....x....x.", toene: [0, 0, 5], p: { level: 0.5, send: 0.4 } },
        12: { m: "..x...x...x...x.", toene: [0, 0, 0, 7] }
      }, { fx: { art: "delay", menge: 0.35, zeit: "1/8" } }),
      demo("BREAKS", 132, 0.1, 2, {
        0: { m: "X.x.......x.....x.x...x...x....." }, 2: { m: "....X..x.x..X.......X..x....X..x" }, 4: { m: "x.x.x.x.x.x.x.x.", p: { level: 0.5 } },
        11: { m: "x...............................", p: { level: 0.45 } },
        14: { m: "................x..x..x.x...x...", toene: [12, 15, 19, 17, 15], p: { send: 0.45, level: 0.6 } },
        12: { m: "x.......x.x.....x.......x.....x.", toene: [0, 0, -2, 0, 0, 3] }
      }, { fx: { art: "delay", menge: 0.4, zeit: "3/16" } })
    ];
  }

  // ===================================================================== Speichern
  function normPart(p, i) {
    const d = neuerPart(i);
    if (!p || typeof p !== "object") return d;
    const zahl = (v, min, max, std) => (Number.isFinite(Number(v)) ? Math.max(min, Math.min(max, Number(v))) : std);
    return {
      sample: typeof p.sample === "string" ? p.sample : d.sample,
      level: zahl(p.level, 0, 2, d.level), pan: zahl(p.pan, -1, 1, 0), pitch: zahl(p.pitch, -24, 24, 0),
      start: zahl(p.start, 0, 0.95, 0), decay: zahl(p.decay, 0, 2, 1), reverse: p.reverse === true,
      filter: FILTER_ARTEN.includes(p.filter) ? p.filter : "aus",
      cutoff: zahl(p.cutoff, 0, 1, 0.7), reso: zahl(p.reso, 0, 1, 0.15), send: zahl(p.send, 0, 1, 0),
      filter2: FILTER_ARTEN.includes(p.filter2) ? p.filter2 : "aus", cutoff2: zahl(p.cutoff2, 0, 1, 0.5), reso2: zahl(p.reso2, 0, 1, 0.15),
      filter3: FILTER_ARTEN.includes(p.filter3) ? p.filter3 : "aus", cutoff3: zahl(p.cutoff3, 0, 1, 0.5), reso3: zahl(p.reso3, 0, 1, 0.15),
      padFx: Array.from({ length: PAD_FX_PLAETZE }, (_, k) => normPadFx(Array.isArray(p.padFx) ? p.padFx[k] : null)),
      mute: p.mute === true, gruppe: ["", "A", "B"].includes(p.gruppe) ? p.gruppe : d.gruppe,
      steps: typeof p.steps === "string" && /^[.xX]{64}$/.test(p.steps) ? p.steps : d.steps,
      toene: typeof p.toene === "string" && p.toene.length === MAX_STEPS ? p.toene : "",
      akkord: typeof p.akkord === "string" && AKKORD_MUSTER.test(p.akkord) ? p.akkord : ""
    };
  }
  function normPattern(p) {
    const d = neuesPattern();
    if (!p || typeof p !== "object") return d;
    const fx = p.fx && typeof p.fx === "object" ? p.fx : {};
    return {
      name: typeof p.name === "string" ? p.name.slice(0, 12) : d.name,
      bpm: Number.isFinite(Number(p.bpm)) ? Math.max(60, Math.min(200, Math.round(Number(p.bpm)))) : 120,
      swing: Number.isFinite(Number(p.swing)) ? Math.max(0, Math.min(0.6, Number(p.swing))) : 0,
      laenge: [1, 2, 3, 4].includes(p.laenge) ? p.laenge : 1,
      fx: {
        art: FX_ARTEN.includes(fx.art) ? fx.art : "delay",
        menge: Number.isFinite(Number(fx.menge)) ? Math.max(0, Math.min(1, Number(fx.menge))) : 0.4,
        zeit: ["1/16", "1/8T", "1/8", "3/16", "1/4"].includes(fx.zeit) ? fx.zeit : "3/16"
      },
      parts: Array.from({ length: ANZ_PARTS }, (_, i) => normPart(Array.isArray(p.parts) ? p.parts[i] : null, i))
    };
  }
  function laden() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { d = null; }
    const start = demos();
    const pattern = Array.from({ length: ANZ_PATTERN }, (_, i) =>
      d && Array.isArray(d.pattern) && d.pattern[i] ? normPattern(d.pattern[i]) : start[i] || neuesPattern());
    return {
      frei: !!(d && d.frei === true),
      aktiv: d && Number.isInteger(d.aktiv) && d.aktiv >= 0 && d.aktiv < ANZ_PATTERN ? d.aktiv : 0,
      laut: d && Number.isFinite(Number(d.laut)) ? Math.max(0, Math.min(2, Number(d.laut))) : 0.8,
      aufnahmeModus: d && d.aufnahmeModus === "ersetzen" ? "ersetzen" : "dazu",
      durchlaeufe: d && [0, 1, 2].includes(d.durchlaeufe) ? d.durchlaeufe : 1,
      pattern
    };
  }
  let daten = laden();
  let speicherTimer = 0;
  function speichern() {
    clearTimeout(speicherTimer);
    speicherTimer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(daten)); } catch (e) { meldung("Speichern ging nicht (Speicher voll?)."); }
    }, 400);
  }

  // ===================================================================== Audio
  let ctx = null;
  let bus = null;
  const puffer = new Map(); // Sample-Id -> AudioBuffer (Id + "|r" = rückwärts)
  let eigene = []; // [{ id, name }]
  let soundsFertig = false;
  let soloPart = null;

  const aktPattern = () => daten.pattern[daten.aktiv];
  const sampleInfo = (id) => EINGEBAUT.find((s) => s.id === id) || eigene.find((s) => s.id === id) || null;
  const sampleName = (id) => (id === "" ? "leer" : sampleInfo(id) ? sampleInfo(id).name : "(fehlt)");
  const sampleFarbe = (id) => { const s = EINGEBAUT.find((x) => x.id === id); return s ? FARBEN[s.art] : eigene.some((x) => x.id === id) ? FARBEN.eigen : "#666"; };

  function rendern(oc) {
    return new Promise((res, rej) => {
      oc.oncomplete = (e) => res(e.renderedBuffer);
      try {
        const p = oc.startRendering();
        if (p && p.then) p.then(res, rej);
      } catch (e) { rej(e); }
    });
  }
  function normalisieren(buf, ziel = 0.9) {
    let spitze = 0;
    for (let k = 0; k < buf.numberOfChannels; k++) { const d = buf.getChannelData(k); for (let i = 0; i < d.length; i++) spitze = Math.max(spitze, Math.abs(d[i])); }
    if (spitze < 0.0001) return buf;
    const f = ziel / spitze;
    for (let k = 0; k < buf.numberOfChannels; k++) { const d = buf.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] *= f; }
    return buf;
  }
  const inArbeit = new Map(); // Sample-Id -> Promise, während ein Sound gebaut wird
  function soundBauen(s) {
    if (puffer.has(s.id)) return Promise.resolve();
    if (!inArbeit.has(s.id)) {
      let p;
      try {
        const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const oc = new Off(1, Math.ceil(44100 * s.dauer), 44100);
        s.bau(oc, oc.destination);
        p = rendern(oc).then((b) => { puffer.set(s.id, normalisieren(b)); });
      } catch (e) { p = Promise.reject(e); }
      inArbeit.set(s.id, p.finally(() => inArbeit.delete(s.id)));
    }
    return inArbeit.get(s.id);
  }
  async function soundsBauen() {
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Off) throw new Error("Dein Browser kann keine Sounds erzeugen.");
    // Grund-Sounds und alles, was in einem Pattern benutzt wird, sofort …
    const genutzt = new Set();
    daten.pattern.forEach((p) => p.parts.forEach((pt) => genutzt.add(pt.sample)));
    await Promise.all(EINGEBAUT.filter((s) => !s.paket).map(soundBauen));
    await Promise.all(EINGEBAUT.filter((s) => s.paket && genutzt.has(s.id)).map((s) => soundBauen(s).catch(() => {})));
    // eigene Akkorde, die in einem Pattern eingestellt sind
    const akkordIds = new Set();
    daten.pattern.forEach((p) => p.parts.forEach((pt) => { const id = pufferId(pt); if (id !== pt.sample) akkordIds.add(id); }));
    await Promise.all([...akkordIds].map((id) => akkordPufferBauen(id).catch(() => {})));
    // … den Rest der Sound-Pakete nach und nach im Hintergrund
    const rest = EINGEBAUT.filter((s) => s.paket && !puffer.has(s.id));
    (async () => {
      for (let i = 0; i < rest.length; i += 6) {
        await Promise.all(rest.slice(i, i + 6).map((s) => soundBauen(s).catch(() => {})));
        await new Promise((r) => setTimeout(r, 30));
      }
    })();
  }
  // Wo hört man im Sample wirklich noch etwas? (danach nur Stille) – wird pro Puffer gemerkt
  const hoerbarCache = new WeakMap();
  function hoerbarEnde(buf) {
    if (hoerbarCache.has(buf)) return hoerbarCache.get(buf);
    let spitze = 0;
    const kan = Array.from({ length: buf.numberOfChannels }, (_, k) => buf.getChannelData(k));
    kan.forEach((d) => { for (let i = 0; i < d.length; i++) spitze = Math.max(spitze, Math.abs(d[i])); });
    const schwelle = spitze * 0.003; // ca. -50 dB unter der Spitze
    let ende = buf.length;
    while (ende > 1 && kan.every((d) => Math.abs(d[ende - 1]) <= schwelle)) ende--;
    ende = Math.min(buf.length, ende + Math.round(buf.sampleRate * 0.01));
    hoerbarCache.set(buf, ende);
    return ende;
  }
  function holePuffer(id, rueckwaerts) {
    const buf = puffer.get(id);
    if (!buf || !rueckwaerts) return buf || null;
    const key = id + "|r";
    if (!puffer.has(key)) {
      // stille Ausklingzeit vorher abschneiden, sonst beginnt der rückwärts gespielte Sound mit Stille
      const ende = hoerbarEnde(buf);
      const r = ctx.createBuffer(buf.numberOfChannels, ende, buf.sampleRate);
      for (let k = 0; k < buf.numberOfChannels; k++) r.getChannelData(k).set(Float32Array.from(buf.getChannelData(k).subarray(0, ende)).reverse());
      puffer.set(key, r);
    }
    return puffer.get(key);
  }

  // ---------------------------------------------------------------- Zeit-Dehnen
  // Macht ein Sample länger, OHNE die Tonhöhe zu ändern und OHNE es zu wiederholen.
  // Zwei Verfahren, je nach Sound:
  // - Töne und Akkorde (Phasen-Vocoder): Das Sample wird in überlappende Stückchen (~190 ms) zerlegt
  //   und jedes Stückchen in seine einzelnen Frequenzen aufgeteilt (FFT). Jede Frequenz läuft mit
  //   ihrer eigenen Phase sauber weiter. So bleiben auch Akkorde (viele Töne gleichzeitig) glatt,
  //   statt abgehackt zu klingen. Der Anschlag (die ersten 25 ms) bleibt unverändert.
  // - Drums, Effekte und eigene Aufnahmen (WSOLA): kleine, weich überblendete Stückchen (60 ms),
  //   die langsamer aus dem Original gelesen werden; jedes Stückchen wird ein paar Millisekunden
  //   verschoben, bis es am besten an das vorherige passt. Das hält Schläge und Stimmen knackig.
  const MAX_GEDEHNT_SEK = 12;
  const dehnFaktor = (v) => Math.round((1 + Math.max(0, v - 1) * 7) * 4) / 4; // Länge 1 … 2  ->  1× … 8×
  const dehnCache = new Map();

  const fftTabellenCache = new Map();
  function fftTabellen(n) {
    if (!fftTabellenCache.has(n)) {
      const bits = Math.round(Math.log2(n));
      const umkehr = new Uint32Array(n);
      for (let i = 0; i < n; i++) {
        let r = 0;
        for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
        umkehr[i] = r;
      }
      const cos = new Float64Array(n / 2);
      const sin = new Float64Array(n / 2);
      for (let i = 0; i < n / 2; i++) {
        cos[i] = Math.cos((2 * Math.PI * i) / n);
        sin[i] = Math.sin((2 * Math.PI * i) / n);
      }
      fftTabellenCache.set(n, { n, umkehr, cos, sin });
    }
    return fftTabellenCache.get(n);
  }

  // FFT direkt in re/im. invers = true rechnet zurück (und teilt durch n).
  function fft(re, im, t, invers) {
    const n = t.n;
    for (let i = 0; i < n; i++) {
      const j = t.umkehr[i];
      if (j > i) {
        let x = re[i]; re[i] = re[j]; re[j] = x;
        x = im[i]; im[i] = im[j]; im[j] = x;
      }
    }
    for (let groesse = 2; groesse <= n; groesse <<= 1) {
      const halb = groesse >> 1;
      const schritt = n / groesse;
      for (let start = 0; start < n; start += groesse) {
        for (let k = 0; k < halb; k++) {
          const wr = t.cos[k * schritt];
          const wi = invers ? t.sin[k * schritt] : -t.sin[k * schritt];
          const a = start + k;
          const b = a + halb;
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
    if (invers) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }

  // Phasen-Vocoder für einen Kanal: Eingang d (Länge len) -> gedehnte Fassung (Länge ziel).
  // Das Original wird ab Position anfang gedehnt gelesen; davor liegt der unveränderte Anschlag.
  function vocoder(d, len, ziel, faktor, N, anfang) {
    const tab = fftTabellen(N);
    const halb = N / 2;
    const H = N / 4; // Abstand der Stückchen in der neuen Fassung
    const fenster = new Float64Array(N);
    for (let i = 0; i < N; i++) fenster[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    const aus = new Float64Array(ziel + N);
    const gewicht = new Float64Array(ziel + N);
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    const betrag = new Float64Array(halb + 1);
    const phase = new Float64Array(halb + 1);
    const altPhase = new Float64Array(halb + 1);
    const synPhase = new Float64Array(halb + 1);
    const neuPhase = new Float64Array(halb + 1);
    const spitzen = new Int32Array(halb + 1);
    const ZWEI_PI = 2 * Math.PI;
    let erster = true;
    let altStart = 0;

    for (let m = 0; ; m++) {
      const ausStart = anfang + m * H - halb; // Platz in der neuen Fassung
      if (ausStart >= ziel) break;
      const einStart = Math.round(anfang + (m * H) / faktor) - halb; // Platz im Original
      for (let i = 0; i < N; i++) {
        const j = einStart + i;
        re[i] = (j >= 0 && j < len ? d[j] : 0) * fenster[i];
        im[i] = 0;
      }
      fft(re, im, tab, false);
      for (let k = 0; k <= halb; k++) {
        betrag[k] = Math.hypot(re[k], im[k]);
        phase[k] = Math.atan2(im[k], re[k]);
      }

      if (erster) {
        synPhase.set(phase);
        erster = false;
      } else {
        // Spitzen im Spektrum = die einzelnen Töne
        let anzahl = 0;
        for (let k = 1; k < halb; k++) {
          if (betrag[k] > 1e-9 && betrag[k] > betrag[k - 1] && betrag[k] >= betrag[k + 1]) spitzen[anzahl++] = k;
        }
        const weiter = einStart - altStart; // so weit ist es im Original weitergegangen
        if (anzahl === 0 || weiter <= 0) {
          neuPhase.set(phase);
        } else {
          // Jeder Ton läuft mit seiner echten Frequenz weiter; die Nachbar-Frequenzen
          // behalten ihren Abstand zur Spitze (dann klingt es nicht verwaschen).
          let links = 0;
          for (let q = 0; q < anzahl; q++) {
            const p = spitzen[q];
            const rechts = q + 1 < anzahl ? (p + spitzen[q + 1]) >> 1 : halb;
            const omega = (ZWEI_PI * p) / N;
            let abweichung = phase[p] - altPhase[p] - omega * weiter;
            abweichung -= ZWEI_PI * Math.round(abweichung / ZWEI_PI);
            const frequenz = omega + abweichung / weiter;
            const spitzePhase = synPhase[p] + frequenz * H;
            for (let k = links; k <= rechts; k++) neuPhase[k] = spitzePhase + phase[k] - phase[p];
            links = rechts + 1;
          }
        }
        synPhase.set(neuPhase);
      }
      altPhase.set(phase);
      altStart = einStart;

      // Stückchen mit den neuen Phasen zurückrechnen und überlappend addieren
      for (let k = 0; k <= halb; k++) {
        re[k] = betrag[k] * Math.cos(synPhase[k]);
        im[k] = betrag[k] * Math.sin(synPhase[k]);
      }
      im[0] = 0;
      im[halb] = 0;
      for (let k = 1; k < halb; k++) {
        re[N - k] = re[k];
        im[N - k] = -im[k];
      }
      fft(re, im, tab, true);
      for (let i = 0; i < N; i++) {
        const j = ausStart + i;
        if (j < 0 || j >= aus.length) continue;
        aus[j] += re[i] * fenster[i];
        gewicht[j] += fenster[i] * fenster[i];
      }
    }
    const ergebnis = new Float32Array(ziel);
    for (let i = 0; i < ziel; i++) ergebnis[i] = gewicht[i] > 1e-6 ? aus[i] / gewicht[i] : 0;
    return ergebnis;
  }

  function dehnenVocoder(buf, faktor) {
    const sr = buf.sampleRate;
    const len = buf.length;
    const ziel = Math.min(Math.round(len * faktor), Math.round(sr * MAX_GEDEHNT_SEK));
    const N = sr > 60000 ? 16384 : 8192; // Stückchen ~190 ms: fein genug, um Akkordtöne zu trennen
    const anschlag = Math.min(Math.round(sr * 0.025), len); // bleibt unverändert
    const blende = Math.round(sr * 0.02); // so lange wird vom Original in die gedehnte Fassung übergeblendet
    const kanaele = Array.from({ length: buf.numberOfChannels }, (_, k) => buf.getChannelData(k));
    const neu = ctx.createBuffer(kanaele.length, ziel, sr);
    let spitze = 0;
    const fertig = [];
    kanaele.forEach((d, c) => {
      // gleiche Kanäle (Mono als Stereo) nur einmal rechnen
      const gleich = fertig.findIndex((f) => f.quelle.length === d.length && f.quelle.every((x, i) => x === d[i]));
      const pv = gleich >= 0 ? fertig[gleich].pv : vocoder(d, len, ziel, faktor, N, anschlag);
      fertig.push({ quelle: d, pv });
      const ziel_d = neu.getChannelData(c);
      for (let i = 0; i < ziel; i++) {
        const original = i < len ? d[i] : 0;
        if (i < anschlag) ziel_d[i] = original;
        else if (i < anschlag + blende) {
          const t = (i - anschlag) / blende;
          ziel_d[i] = original * (1 - t) + pv[i] * t;
        } else ziel_d[i] = pv[i];
        spitze = Math.max(spitze, Math.abs(ziel_d[i]));
      }
    });
    const leiser = spitze > 0.95 ? 0.95 / spitze : 1; // nie übersteuern
    const ende = Math.min(Math.round(sr * 0.01), Math.floor(ziel / 2));
    for (let c = 0; c < kanaele.length; c++) {
      const d = neu.getChannelData(c);
      if (leiser < 1) for (let i = 0; i < ziel; i++) d[i] *= leiser;
      for (let i = 0; i < ende; i++) d[ziel - 1 - i] *= i / ende; // am Ende weich aus
    }
    return neu;
  }

  function dehnenWsola(buf, faktor) {
    const sr = buf.sampleRate;
    const N = 2 * Math.round(sr * 0.03); // Stückchen-Länge ~60 ms
    const hopAus = N / 2;
    const hopEin = hopAus / faktor;
    const tol = Math.round(sr * 0.012); // bis 12 ms verschieben
    const len = buf.length;
    const ziel = Math.min(Math.round(len * faktor), Math.round(sr * MAX_GEDEHNT_SEK));
    const kanaele = Array.from({ length: buf.numberOfChannels }, (_, k) => buf.getChannelData(k));
    const ref = kanaele[0];
    const aus = kanaele.map(() => new Float32Array(ziel + N));
    const summe = new Float32Array(ziel + N);
    const fenster = new Float32Array(N);
    for (let i = 0; i < N; i++) fenster[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    const wert = (d, i) => (i >= 0 && i < len ? d[i] : 0);
    let vorher = 0;
    for (let k = 0, posAus = 0; posAus < ziel; k++, posAus += hopAus) {
      const soll = Math.round(k * hopEin);
      let best = soll;
      if (k > 0) {
        // natürliche Fortsetzung des vorigen Stückchens suchen
        const natur = vorher + hopAus;
        let bestWert = -Infinity;
        for (let delta = -tol; delta <= tol; delta += 2) {
          const kand = soll + delta;
          if (kand < 0 || kand + N > len + N) continue;
          let korr = 0;
          for (let i = 0; i < hopAus; i += 4) korr += wert(ref, natur + i) * wert(ref, kand + i);
          if (korr > bestWert) { bestWert = korr; best = kand; }
        }
      }
      for (let i = 0; i < N; i++) {
        const w = fenster[i];
        summe[posAus + i] += w;
        for (let c = 0; c < kanaele.length; c++) aus[c][posAus + i] += wert(kanaele[c], best + i) * w;
      }
      vorher = best;
    }
    const neu = ctx.createBuffer(kanaele.length, ziel, sr);
    const blende = Math.min(Math.round(sr * 0.01), Math.floor(ziel / 2));
    for (let c = 0; c < kanaele.length; c++) {
      const d = neu.getChannelData(c);
      for (let i = 0; i < ziel; i++) d[i] = summe[i] > 0.05 ? aus[c][i] / summe[i] : aus[c][i];
      for (let i = 0; i < blende; i++) d[ziel - 1 - i] *= i / blende; // am Ende weich aus
    }
    return neu;
  }

  // tonal = true für Töne/Akkorde aus der Sound-Liste
  function dehnen(buf, faktor, tonal) {
    return tonal ? dehnenVocoder(buf, faktor) : dehnenWsola(buf, faktor);
  }

  // gedehnter Puffer für einen Part (wird gemerkt, damit er nur einmal berechnet wird)
  function gedehnterPuffer(id, rueckwaerts, faktor) {
    const quelle = holePuffer(id, rueckwaerts);
    if (!quelle || faktor <= 1) return quelle;
    const key = `${id}|${rueckwaerts ? "r" : "v"}|${faktor}`;
    if (!dehnCache.has(key)) {
      if (dehnCache.size > 40) dehnCache.delete(dehnCache.keys().next().value);
      dehnCache.set(key, dehnen(quelle, faktor, sampleInfo(id.split("@")[0])?.art === "ton"));
    }
    return dehnCache.get(key);
  }
  // Während der Beat läuft: nur fertig gedehnte Puffer nehmen, sonst im Hintergrund rechnen
  // (sonst kommt der Taktgeber aus dem Tritt). Bis dahin spielt das Sample ungedehnt.
  const dehnInArbeit = new Set();
  function gedehntWennFertig(id, rueckwaerts, faktor) {
    const key = `${id}|${rueckwaerts ? "r" : "v"}|${faktor}`;
    if (dehnCache.has(key)) return dehnCache.get(key);
    if (!dehnInArbeit.has(key)) {
      dehnInArbeit.add(key);
      setTimeout(() => { try { gedehnterPuffer(id, rueckwaerts, faktor); } finally { dehnInArbeit.delete(key); } }, 0);
    }
    return null;
  }
  // vorab berechnen, damit es beim Abspielen nicht hakt
  function dehnenVorbereiten(muster) {
    if (!ctx || !soundsFertig) return;
    (muster || aktPattern()).parts.forEach((p) => { if (p.decay > 1.005) gedehnterPuffer(pufferId(p), p.reverse, dehnFaktor(p.decay)); });
  }

  // Übersteuern: über 100 % wird das Signal weich abgeschnitten (klingt verzerrt und druckvoll)
  const zerrCache = new Map();
  function zerrKurve(zuViel) { // zuViel 0..1 (= 100 % … 200 %)
    const stufe = Math.round(Math.max(0, Math.min(1, zuViel)) * 50);
    if (!stufe) return null;
    if (!zerrCache.has(stufe)) {
      const k = 1 + (stufe / 50) * 7, n = 2048, kurve = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; kurve[i] = Math.tanh(k * x) / Math.tanh(k); }
      zerrCache.set(stufe, kurve);
    }
    return zerrCache.get(stufe);
  }
  function masterSetzen(b, sofort) {
    const kurve = zerrKurve(daten.laut - 1);
    b.zerre.curve = kurve;
    b.zerre.oversample = kurve ? "4x" : "none";
    if (sofort) b.master.gain.value = daten.laut;
    else b.master.gain.setTargetAtTime(daten.laut, b.c.currentTime, 0.02);
  }
  // Signalweg: Stimme -> Panorama -> trocken + Effekt-Anteil -> DJ-Filter -> Lautstärke -> Übersteuern -> Kompressor
  function baueBus(c) {
    const b = {
      c, trocken: c.createGain(), fxIn: c.createGain(), fxOut: c.createGain(),
      lp: c.createBiquadFilter(), hp: c.createBiquadFilter(), master: c.createGain(), zerre: c.createWaveShaper(),
      presse: c.createDynamicsCompressor(), fxKnoten: [], aktiv: []
    };
    b.lp.type = "lowpass"; b.lp.frequency.value = 20000; b.lp.Q.value = 1.2;
    b.hp.type = "highpass"; b.hp.frequency.value = 10; b.hp.Q.value = 1.2;
    b.presse.threshold.value = -10; b.presse.ratio.value = 4;
    b.trocken.connect(b.lp); b.fxOut.connect(b.lp);
    b.lp.connect(b.hp); b.hp.connect(b.master); b.master.connect(b.zerre); b.zerre.connect(b.presse); b.presse.connect(c.destination);
    masterSetzen(b, true);
    return b;
  }
  const DELAY_SCHLAEGE = { "1/16": 0.25, "1/8T": 1 / 3, "1/8": 0.5, "3/16": 0.75, "1/4": 1 };
  function hallImpuls(c, sek) {
    const len = Math.ceil(c.sampleRate * sek);
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    return b;
  }
  // Hall-Impuls mit frühen Reflexionen (kleiner Raum) bzw. weich und lang (Kathedrale)
  function raumImpuls(c, sek, form, reflexionen) {
    const len = Math.ceil(c.sampleRate * sek);
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const d = b.getChannelData(k);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, form) * 0.6;
      for (let n = 0; n < reflexionen; n++) {
        const pos = Math.floor(c.sampleRate * (0.007 + Math.random() * 0.06));
        if (pos < len) d[pos] += (Math.random() < 0.5 ? -1 : 1) * (0.9 - n * 0.06);
      }
    }
    return b;
  }
  // Wann beginnt der Takt? (Anfang der laufenden Schleife). Beim WAV-Export fest vorgegeben.
  function taktAnker(b) {
    if (b.ankerVon) return taktAnker(b.ankerVon); // Pad-Effekt: Takt vom Haupt-Signalweg
    if (b.ankerFest !== undefined) return b.ankerFest;
    if (b === bus && lauf.spielt) return lauf.naechste - lauf.i * (60 / aktPattern().bpm / 4);
    return b.c.currentTime;
  }
  // nächster Zeitpunkt (ab jetzt), der genau im Raster der Periode liegt; versatz = Anteil der Periode
  function naechsterTakt(b, periode, versatz = 0) {
    const jetzt = b.c.currentTime;
    let t = taktAnker(b) + versatz * periode;
    if (t < jetzt) t += Math.ceil((jetzt - t) / periode - 1e-9) * periode;
    return t;
  }
  // Hüllkurve, die sich jede Periode wiederholt und genau auf dem Schlag beginnt (z. B. Pumpen)
  function huelleImTakt(b, periode, form, ziel) {
    const c = b.c;
    const n = Math.max(32, Math.round(periode * c.sampleRate));
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = form(i / n);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(ziel);
    src.start(naechsterTakt(b, periode));
    b.fxKnoten.push(src);
    return src;
  }
  // langsamer Schwinger (LFO), der einen Regler (AudioParam) hin und her bewegt.
  // imTakt: Zahl = startet genau im Takt-Raster (mit diesem Versatz), sonst sofort
  function schwinger(b, rate, tiefe, ziel, typ = "sine", imTakt) {
    const c = b.c;
    const o = c.createOscillator();
    o.type = typ;
    o.frequency.value = rate;
    const g = c.createGain();
    g.gain.value = tiefe;
    o.connect(g);
    g.connect(ziel);
    o.start(typeof imTakt === "number" ? naechsterTakt(b, 1 / rate, imTakt) : 0);
    b.fxKnoten.push(o, g);
    return o;
  }

  function fxBauen(b, fx, bpm) {
    const c = b.c;
    b.fxKnoten.forEach((n) => { try { if (n.stop) n.stop(); } catch (e) { /* lief nicht */ } try { n.disconnect(); } catch (e) { /* schon weg */ } });
    b.fxKnoten = [];
    try { b.fxIn.disconnect(); } catch (e) { /* noch nicht verbunden */ }
    b.fxArt = fx.art;
    const m = fx.menge;
    if (fx.art === "delay") {
      const d = c.createDelay(2);
      d.delayTime.value = Math.min(1.9, (60 / bpm) * DELAY_SCHLAEGE[fx.zeit]);
      const fb = c.createGain(); fb.gain.value = 0.15 + m * 0.7;
      const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 3500;
      b.fxIn.connect(d); d.connect(f); f.connect(fb); fb.connect(d); f.connect(b.fxOut);
      b.fxKnoten = [d, fb, f];
    } else if (fx.art === "hall") {
      const conv = c.createConvolver();
      conv.buffer = hallImpuls(c, 0.8 + m * 3.2);
      b.fxIn.connect(conv); conv.connect(b.fxOut);
      b.fxKnoten = [conv];
    } else if (fx.art === "verzerrer" || fx.art === "bitcrush") {
      const w = c.createWaveShaper();
      const k = new Float32Array(2048);
      const stufen = Math.pow(2, 2 + Math.round((1 - m) * 6)); // 4 … 256 Stufen
      for (let i = 0; i < k.length; i++) {
        const x = i / 1024 - 1;
        // Bitcrusher mit Verstärkung davor und „Mitte zwischen den Stufen“, damit leise Teile nicht verschwinden
        k[i] = fx.art === "verzerrer" ? Math.tanh((2 + m * 30) * x) : Math.sign(x) * Math.min(1, Math.ceil(Math.abs(Math.tanh(3 * x)) * stufen / 2) / (stufen / 2));
      }
      w.curve = k;
      const nach = c.createGain(); nach.gain.value = 0.7;
      b.fxIn.connect(w); w.connect(nach); nach.connect(b.fxOut);
      b.fxKnoten = [w, nach];
    } else {
      weitereFx(b, fx, bpm);
    }
  }

  // die 10 neuen Effekte
  function weitereFx(b, fx, bpm) {
    const c = b.c;
    const m = fx.menge;
    const neu = (n) => { b.fxKnoten.push(n); return n; };
    const schlag = (60 / bpm) * DELAY_SCHLAEGE[fx.zeit]; // Abstand in Sekunden (im Takt)
    const ein = b.fxIn;
    const aus = b.fxOut;
    if (fx.art === "pingpong") {
      // Echo springt abwechselnd links und rechts
      const dl = neu(c.createDelay(2)), dr = neu(c.createDelay(2));
      dl.delayTime.value = dr.delayTime.value = Math.min(1.9, schlag);
      const fb = neu(c.createGain()); fb.gain.value = 0.2 + m * 0.65;
      const pl = neu(c.createStereoPanner()), pr = neu(c.createStereoPanner());
      pl.pan.value = -0.9; pr.pan.value = 0.9;
      const f = neu(c.createBiquadFilter()); f.type = "lowpass"; f.frequency.value = 4000;
      ein.connect(dl); dl.connect(pl); pl.connect(aus); dl.connect(dr); dr.connect(pr); pr.connect(aus);
      dr.connect(f); f.connect(fb); fb.connect(dl);
    } else if (fx.art === "bandecho") {
      // altes Band-Echo: leicht leiernd, warm und angezerrt
      const d = neu(c.createDelay(2)); d.delayTime.value = Math.min(1.9, schlag);
      const fb = neu(c.createGain()); fb.gain.value = 0.3 + m * 0.6;
      const lp = neu(c.createBiquadFilter()); lp.type = "lowpass"; lp.frequency.value = 2200;
      const hp = neu(c.createBiquadFilter()); hp.type = "highpass"; hp.frequency.value = 200;
      const w = neu(c.createWaveShaper());
      const k = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) k[i] = Math.tanh(2 * (i / 512 - 1));
      w.curve = k;
      schwinger(b, 0.6, 0.0025, d.delayTime);
      ein.connect(d); d.connect(lp); lp.connect(hp); hp.connect(w); w.connect(fb); fb.connect(d); hp.connect(aus);
    } else if (fx.art === "chorus") {
      // drei leicht schwankende, kurze Verzögerungen: klingt breiter und voller
      [[0.015, 0.6, -0.7], [0.021, 0.8, 0], [0.027, 1.1, 0.7]].forEach(([basis, rate, pan]) => {
        const d = neu(c.createDelay(0.1)); d.delayTime.value = basis;
        const p = neu(c.createStereoPanner()); p.pan.value = pan;
        schwinger(b, rate, 0.001 + m * 0.004, d.delayTime);
        ein.connect(d); d.connect(p); p.connect(aus);
      });
    } else if (fx.art === "flanger") {
      // sehr kurze Verzögerung mit Rückkopplung: „Düsenjet“-Rauschen
      const d = neu(c.createDelay(0.05)); d.delayTime.value = 0.004;
      const fb = neu(c.createGain()); fb.gain.value = 0.4 + m * 0.5;
      schwinger(b, 0.25, 0.0032, d.delayTime);
      ein.connect(d); d.connect(fb); fb.connect(d); d.connect(aus);
    } else if (fx.art === "phaser") {
      // sechs Allpass-Filter, deren Frequenz wandert
      let vorher = ein;
      const stufen = [];
      for (let i = 0; i < 6; i++) {
        const a = neu(c.createBiquadFilter()); a.type = "allpass"; a.frequency.value = 900; a.Q.value = 0.7;
        vorher.connect(a); vorher = a; stufen.push(a);
      }
      const fb = neu(c.createGain()); fb.gain.value = 0.2 + m * 0.5;
      vorher.connect(fb); fb.connect(stufen[0]); vorher.connect(aus);
      stufen.forEach((a) => schwinger(b, 0.35, 700, a.frequency));
    } else if (fx.art === "tremolo") {
      // Lautstärke pulsiert im Takt
      const g = neu(c.createGain()); g.gain.value = 1 - m * 0.5;
      schwinger(b, 1 / schlag, m * 0.5, g.gain, "square", 0);
      ein.connect(g); g.connect(aus);
    } else if (fx.art === "autowah") {
      // Bandpass, der im Takt auf und zu geht („wah-wah“)
      const f = neu(c.createBiquadFilter()); f.type = "bandpass"; f.frequency.value = 1200; f.Q.value = 3 + m * 9;
      const nach = neu(c.createGain()); nach.gain.value = 1.6;
      schwinger(b, 1 / schlag, 1000, f.frequency, "sine", 0);
      ein.connect(f); f.connect(nach); nach.connect(aus);
    } else if (fx.art === "ringmod") {
      // Ringmodulator: Klang wird mit einem Ton multipliziert, klingt metallisch/robotisch
      const g = neu(c.createGain()); g.gain.value = 0;
      schwinger(b, 120 + m * 1100, 1, g.gain);
      ein.connect(g); g.connect(aus);
    } else if (fx.art === "raum") {
      const conv = neu(c.createConvolver());
      conv.buffer = raumImpuls(c, 0.3 + m * 0.6, 2.5, 10);
      ein.connect(conv); conv.connect(aus);
    } else if (PAKET_FX_MAP.has(fx.art)) {
      const W = {
        c, ein, aus, m, schlag, bpm, neu,
        gain: (v) => { const g = neu(c.createGain()); g.gain.value = v; return g; },
        delay: (t) => { const d = neu(c.createDelay(2)); d.delayTime.value = Math.max(0.0005, Math.min(1.9, t)); return d; },
        filter: (typ, fr, q, g = 0) => { const x = neu(c.createBiquadFilter()); x.type = typ; x.frequency.value = fr; x.Q.value = q; x.gain.value = g; return x; },
        shaper: (fn) => { const w = neu(c.createWaveShaper()), k = new Float32Array(2048); for (let i = 0; i < 2048; i++) k[i] = fn(i / 1023.5 - 1); w.curve = k; return w; },
        conv: (buf) => { const x = neu(c.createConvolver()); x.buffer = buf; return x; },
        pan: (v) => { const p = neu(c.createStereoPanner()); p.pan.value = v; return p; },
        impuls: (sek, form, refl) => raumImpuls(c, sek, form, refl),
        lfo: (rate, tiefe, ziel, typ) => schwinger(b, rate, tiefe, ziel, typ),
        lfoTakt: (rate, tiefe, ziel, typ, versatz = 0) => schwinger(b, rate, tiefe, ziel, typ, versatz),
        huelleTakt: (periode, form, ziel) => huelleImTakt(b, periode, form, ziel),
        kette: (...glieder) => { glieder.reduce((v, n) => { v.connect(n); return n; }, ein).connect(aus); }
      };
      PAKET_FX_MAP.get(fx.art).bau(W);
    } else if (fx.art === "kathedrale") {
      const vor = neu(c.createDelay(0.2)); vor.delayTime.value = 0.05;
      const conv = neu(c.createConvolver());
      conv.buffer = raumImpuls(c, 3.5 + m * 5, 1.4, 0);
      const lp = neu(c.createBiquadFilter()); lp.type = "lowpass"; lp.frequency.value = 5000;
      ein.connect(vor); vor.connect(conv); conv.connect(lp); lp.connect(aus);
    }
  }
  let djFilter = 0; // -1 = alles dumpf (Tiefpass) … 0 = aus … +1 = alles dünn (Hochpass)
  function djFilterSetzen(v) {
    djFilter = v;
    if (!bus) return;
    const t = ctx.currentTime;
    const lp = v < 0 ? 18000 * Math.pow(0.014, -v) : 20000; // ganz links: 250 Hz (Bass bleibt hörbar)
    const hp = v > 0 ? 20 * Math.pow(150, v) : 10; // ganz rechts: 3 kHz (Hi-Hats bleiben hörbar)
    bus.lp.frequency.setTargetAtTime(lp, t, 0.02);
    bus.hp.frequency.setTargetAtTime(hp, t, 0.02);
  }

  const cutoffHz = (v) => 60 * Math.pow(300, v); // 60 Hz … 18 kHz

  // alle eingeschalteten Filter-Plätze eines Parts (als eigene kleine Objekte für filterKette)
  function filterPlaetze(part) {
    return [["filter", "cutoff", "reso"], ["filter2", "cutoff2", "reso2"], ["filter3", "cutoff3", "reso3"]]
      .filter(([f]) => part[f] && part[f] !== "aus")
      .map(([f, cu, re]) => ({ filter: part[f], cutoff: part[cu], reso: part[re] }));
  }
  // Filter eines Parts: hängt die Filter hinter "quelle" und gibt das letzte Glied zurück
  function filterKette(c, part, quelle, zeit, len) {
    const fq = cutoffHz(part.cutoff);
    const q = 0.7 + part.reso * 18;
    const staerke = 3 + part.reso * 15; // dB für Boost-Filter
    const biquad = (typ, freq, guete, gain = 0) => {
      const x = c.createBiquadFilter();
      x.type = typ;
      x.frequency.value = Math.max(20, Math.min(20000, freq));
      x.Q.value = guete;
      x.gain.value = gain;
      return x;
    };
    const kette = (glieder) => { glieder.reduce((v, n) => { v.connect(n); return n; }, quelle); return glieder[glieder.length - 1]; };
    // Lautstärke-Ausgleich: schmale Filter lassen viel weniger durch, deshalb danach verstärken
    const ausgleich = (faktor) => { const g = c.createGain(); g.gain.value = faktor; return g; };
    // sichere Grenzen: Tiefpass nie unter 150 Hz, Hochpass nie über 6 kHz (sonst ist der Sound weg)
    const tief = Math.max(150, fq);
    const hoch = Math.min(6000, fq);
    const qBand = 0.7 + part.reso * 9;
    switch (part.filter) {
      case "lpf": return kette([biquad("lowpass", tief, q)]);
      case "hpf": return kette([biquad("highpass", hoch, q), ausgleich(1 + part.cutoff * 0.8)]);
      case "bpf": return kette([biquad("bandpass", Math.max(120, Math.min(8000, fq)), qBand), ausgleich(1.2 * Math.sqrt(qBand) + 0.6)]);
      case "lpf24": return kette([biquad("lowpass", tief, 0.54 + part.reso * 6), biquad("lowpass", tief, 1.3 + part.reso * 6)]);
      case "hpf24": return kette([biquad("highpass", hoch, 0.54 + part.reso * 6), biquad("highpass", hoch, 1.3 + part.reso * 6), ausgleich(1 + part.cutoff)]);
      case "notch": return kette([biquad("notch", fq, 0.5 + part.reso * 8)]);
      case "peak": return kette([biquad("peaking", fq, 1 + part.reso * 4, staerke)]);
      case "bass": return kette([biquad("lowshelf", Math.min(fq, 400), 0.7, staerke)]);
      case "hoehen": return kette([biquad("highshelf", Math.max(fq, 2000), 0.7, staerke)]);
      case "telefon": return kette([biquad("highpass", 400, 0.7), biquad("lowpass", 3200, 0.7), biquad("peaking", 1600, 1.5, 6 + part.reso * 8), ausgleich(1.4)]);
      case "wah":
      case "zu": {
        // Filter bewegt sich während des Sounds: "wah" geht auf, "zu" geht zu (wie ein Zupfen)
        const wahQ = 2 + part.reso * 6;
        const ziel = Math.max(600, fq); // Wah geht mindestens bis 600 Hz auf
        const f = part.filter === "wah" ? biquad("bandpass", ziel * 0.15, wahQ) : biquad("lowpass", tief, q);
        const ende = zeit + Math.max(0.05, len * 0.85);
        if (part.filter === "wah") {
          f.frequency.setValueAtTime(Math.max(150, ziel * 0.15), zeit);
          f.frequency.exponentialRampToValueAtTime(Math.min(16000, ziel), ende);
          return kette([f, ausgleich(1.2 * Math.sqrt(wahQ) + 0.6)]);
        }
        f.frequency.setValueAtTime(Math.min(16000, Math.max(800, fq)), zeit);
        f.frequency.exponentialRampToValueAtTime(150, ende); // geht zu, aber nicht bis zur Stille
        return kette([f]);
      }
      case "vokal": {
        // drei Resonanzen wie beim Vokal „A“; die Filter-Frequenz verschiebt sie (Mitte = normal)
        const faktor = Math.pow(2, (part.cutoff - 0.5) * 2);
        const summe = c.createGain();
        const vq = 4 + part.reso * 8;
        summe.gain.value = 1.3 * Math.sqrt(vq);
        [[800, 1], [1150, 0.6], [2900, 0.3]].forEach(([fr, lautst]) => {
          const bp = biquad("bandpass", fr * faktor, vq);
          const g = c.createGain();
          g.gain.value = lautst;
          quelle.connect(bp); bp.connect(g); g.connect(summe);
        });
        return summe;
      }
      default: {
        const pf = PAKET_FILTER_MAP.get(part.filter);
        if (!pf) return quelle;
        const bpm = aktPattern().bpm;
        const F = {
          c, part, quelle, zeit, len, fq, bpm, kette, ende: zeit + Math.max(0.05, len * 0.85),
          bq: biquad, aus: ausgleich,
          lfo: (rate, tiefe, ziel, typ) => {
            const o = c.createOscillator(), g = c.createGain();
            o.type = typ; o.frequency.value = rate; g.gain.value = tiefe;
            o.connect(g); g.connect(ziel); o.start(zeit); o.stop(zeit + len + 0.1);
          },
          // Vokal-Filter: drei Resonanzen; mit "nach" wandert der Vokal während des Sounds
          formant: (von, nach) => {
            const faktor = Math.pow(2, (part.cutoff - 0.5) * 2), vq = 4 + part.reso * 8, summe = c.createGain();
            summe.gain.value = 1.3 * Math.sqrt(vq);
            formanten[von].forEach((fr, k) => {
              const bp = biquad("bandpass", fr * faktor, vq), g = c.createGain();
              g.gain.value = [1, 0.5, 0.25][k];
              if (nach) { bp.frequency.setValueAtTime(fr * faktor, zeit); bp.frequency.exponentialRampToValueAtTime(formanten[nach][k] * faktor, zeit + Math.max(0.05, len * 0.7)); }
              quelle.connect(bp); bp.connect(g); g.connect(summe);
            });
            return summe;
          }
        };
        return pf.bau(F);
      }
    }
  }

  // Pad-Effekte: pro Pad eine feste Kette (Effekt 1 -> 2 -> 3), damit Echo und Hall ausklingen können.
  // Jeder Platz mischt Original und Effekt. Bei Echo/Hall bleibt das Original immer voll da.
  const padFxAktiv = (part) => part.padFx && part.padFx.some((x) => x.art !== "aus");
  function padKetteAbbauen(k) {
    if (!k) return;
    k.knoten.forEach((n) => { try { if (n.stop) n.stop(); } catch (e) { /* lief nicht */ } try { n.disconnect(); } catch (e) { /* schon weg */ } });
  }
  function padKette(b, part, bpm) {
    if (!b.padKetten) b.padKetten = new Map();
    const sig = JSON.stringify(part.padFx) + "|" + bpm;
    let k = b.padKetten.get(part);
    if (k && k.sig === sig) return k;
    if (k) { const alt = k; setTimeout(() => padKetteAbbauen(alt), 6000); } // alte Kette (Echo/Hall) ausklingen lassen
    const c = b.c;
    const ein = c.createGain(), trocken = c.createGain(), send = c.createGain();
    k = { sig, ein, trocken, send, knoten: [ein, trocken, send] };
    let vorher = ein;
    part.padFx.forEach((fx) => {
      if (fx.art === "aus") return;
      const platz = { c, fxIn: c.createGain(), fxOut: c.createGain(), fxKnoten: [], ankerVon: b };
      const aus = c.createGain(), dry = c.createGain(), nass = c.createGain();
      fxBauen(platz, { art: fx.art, menge: fx.menge, zeit: fx.zeit }, bpm);
      dry.gain.value = ERSETZT_ORIGINAL.has(fx.art) ? 1 - fx.mix : 1;
      nass.gain.value = ERSETZT_ORIGINAL.has(fx.art) ? fx.mix : fx.mix * 1.2;
      vorher.connect(dry); dry.connect(aus);
      vorher.connect(platz.fxIn); platz.fxOut.connect(nass); nass.connect(aus);
      k.knoten.push(platz.fxIn, platz.fxOut, aus, dry, nass, ...platz.fxKnoten);
      vorher = aus;
    });
    vorher.connect(trocken); trocken.connect(b.trocken);
    vorher.connect(send); send.connect(b.fxIn);
    b.padKetten.set(part, k);
    if (b.padKetten.size > 40) {
      const [altPart, alt] = b.padKetten.entries().next().value;
      if (altPart !== part) { padKetteAbbauen(alt); b.padKetten.delete(altPart); }
    }
    return k;
  }

  // Spielt einen Part. velocity 0..1, ton = Halbtöne zusätzlich zur Tonhöhe des Parts.
  function stimme(b, part, zeit, velocity, ton) {
    const gedehnt = part.decay > 1.005;
    const pid = pufferId(part);
    // im laufenden Beat nicht auf das Dehnen warten (WAV-Export und einzelnes Antippen rechnen sofort)
    const imTakt = b === bus && lauf.spielt;
    const buf = !gedehnt ? holePuffer(pid, part.reverse)
      : imTakt ? (gedehntWennFertig(pid, part.reverse, dehnFaktor(part.decay)) || holePuffer(pid, part.reverse))
      : gedehnterPuffer(pid, part.reverse, dehnFaktor(part.decay));
    if (!buf) {
      // Paket-Sound oder eigener Akkord noch nicht gebaut: jetzt bauen, ab dem nächsten Schlag ist er da
      const s = EINGEBAUT.find((x) => x.id === part.sample);
      if (pid !== part.sample) akkordPufferBauen(pid).catch(() => {});
      else if (s && s.paket) soundBauen(s).catch(() => {});
      return;
    }
    const c = b.c;
    const src = c.createBufferSource();
    src.buffer = buf;
    const rate = Math.pow(2, (part.pitch + ton) / 12);
    src.playbackRate.value = rate;
    let letzter = src;
    const amp = c.createGain();
    const laut = Math.max(0.0002, part.level * velocity);
    const offset = part.start * Math.max(0.01, hoerbarEnde(buf) / buf.sampleRate - 0.03); // nie in die Stille am Ende springen
    const rest = (buf.duration - offset) / rate;
    // gedehnt: das ganze (längere) Sample spielen
    const len = gedehnt || part.decay >= 0.99 ? rest : Math.min(rest, 0.04 + part.decay * part.decay * 3);
    // bis zu 3 Filter hintereinander
    filterPlaetze(part).forEach((fp) => { letzter = filterKette(c, fp, letzter, zeit, len); });
    amp.gain.setValueAtTime(laut, zeit);
    if (len < rest) {
      amp.gain.setValueAtTime(laut, zeit + len * 0.3);
      amp.gain.exponentialRampToValueAtTime(0.0005, zeit + len);
    }
    if (part.level > 1.005) {
      // Pad übersteuern: weich verzerren, bevor die Hüllkurve kommt
      const zerre = c.createWaveShaper();
      zerre.curve = zerrKurve(part.level - 1);
      zerre.oversample = "2x";
      letzter.connect(zerre);
      letzter = zerre;
    }
    letzter.connect(amp);
    let ausgang = amp;
    if (c.createStereoPanner) {
      const pan = c.createStereoPanner();
      pan.pan.value = part.pan;
      amp.connect(pan);
      ausgang = pan;
    }
    if (padFxAktiv(part)) {
      // durch die Pad-Effekte; Effekt-Anteil (Master-Effekt) danach wie gewohnt
      const k = padKette(b, part, b.bpm || aktPattern().bpm);
      const t = c.currentTime;
      k.trocken.gain.setValueAtTime(part.send > 0.5 && ERSETZT_ORIGINAL.has(b.fxArt) ? (1 - part.send) * 2 : 1, t);
      k.send.gain.setValueAtTime(part.send, t);
      ausgang.connect(k.ein);
    } else if (part.send > 0.5 && ERSETZT_ORIGINAL.has(b.fxArt)) {
      const trocken = c.createGain();
      trocken.gain.value = (1 - part.send) * 2;
      ausgang.connect(trocken);
      trocken.connect(b.trocken);
    } else {
      ausgang.connect(b.trocken);
    }
    if (part.send > 0 && !padFxAktiv(part)) {
      const s = c.createGain();
      s.gain.value = part.send;
      ausgang.connect(s);
      s.connect(b.fxIn);
    }
    // Stopp-Gruppe: andere Sounds derselben Gruppe abschneiden
    b.aktiv = b.aktiv.filter((v) => v.ende > zeit);
    if (part.gruppe) {
      b.aktiv.forEach((v) => {
        if (v.gruppe !== part.gruppe) return;
        try {
          v.amp.gain.cancelScheduledValues(zeit);
          v.amp.gain.setTargetAtTime(0.0001, zeit, 0.008);
          v.src.stop(zeit + 0.06);
        } catch (e) { /* schon zu Ende */ }
      });
    }
    src.start(zeit, offset);
    src.stop(zeit + len + 0.05);
    b.aktiv.push({ src, amp, gruppe: part.gruppe, ende: zeit + len + 0.05 });
  }

  // Ein Step eines Patterns: alle Parts mit Schlag auf Step i spielen.
  function spieleSchritt(b, p, i, zeit, skip) {
    const S = 60 / p.bpm / 4;
    const t = zeit + (i % 2 === 1 ? S * p.swing : 0);
    const getroffen = [];
    p.parts.forEach((part, k) => {
      const z = part.steps[i];
      if (z !== "x" && z !== "X") return;
      if (part.mute || (soloPart !== null && soloPart !== k)) return;
      if (skip && skip.delete(k + ":" + i)) return;
      stimme(b, part, t, z === "X" ? 1 : 0.7, tonVon(part, i));
      getroffen.push(k);
    });
    return { t, getroffen };
  }

  function klick(zeit, betont) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, zeit);
    g.gain.linearRampToValueAtTime(betont ? 0.35 : 0.2, zeit + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0001, zeit + 0.05);
    g.connect(bus.master);
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = betont ? 1800 : 1200;
    o.connect(g);
    o.start(zeit);
    o.stop(zeit + 0.06);
    return o;
  }

  async function audioBereit() {
    if (ctx && soundsFertig) return true;
    const Klasse = window.AudioContext || window.webkitAudioContext;
    if (!Klasse) { meldung("Dein Browser kann leider keine Töne abspielen."); return false; }
    if (!ctx) {
      try { ctx = new Klasse({ latencyHint: "interactive" }); } catch (e) { ctx = new Klasse(); }
      bus = baueBus(ctx);
      fxBauen(bus, aktPattern().fx, aktPattern().bpm);
    }
    if (!soundsFertig) {
      meldung("Sounds werden gebaut …");
      try {
        await soundsBauen();
        await eigeneLaden();
        soundsFertig = true;
        setTimeout(dehnenVorbereiten, 50);
        meldung("Bereit. Tipp auf ein Pad!");
      } catch (e) {
        meldung("Fehler beim Bauen der Sounds: " + (e.message || e));
        return false;
      }
    }
    return true;
  }
  function weckeAudio() {
    if (ctx && ctx.state === "suspended") ctx.resume();
  }

  // ===================================================================== Sequenzer
  const lauf = { spielt: false, timer: 0, raf: 0, i: 0, naechste: 0, warte: null, anzeige: [], skip: new Set(), metronom: true,
    // Aufnahme: aus -> einzaehlen (4 Klicks) bzw. wartet (auf Takt 1) -> laeuft -> aus
    rec: { phase: "aus", start: 0, ende: 0, ersetzt: new Set(), text: "" } };
  const hoerZeit = () => ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
  const schrittSek = () => 60 / aktPattern().bpm / 4;

  function planen() {
    if (!lauf.spielt) { clearInterval(lauf.timer); return; }
    while (lauf.naechste < ctx.currentTime + 0.12) {
      const p = aktPattern();
      const len = p.laenge * 16;
      if (lauf.i >= len) lauf.i = 0;
      const r = spieleSchritt(bus, p, lauf.i, lauf.naechste, lauf.skip);
      if (lauf.metronom && lauf.rec.phase !== "aus" && lauf.i % 4 === 0 &&
          lauf.naechste >= lauf.rec.start - 0.001 && lauf.naechste < lauf.rec.ende - 0.001) klick(lauf.naechste, lauf.i % 16 === 0);
      lauf.anzeige.push({ t: r.t, i: lauf.i, parts: r.getroffen });
      lauf.naechste += 60 / p.bpm / 4;
      lauf.i++;
      if (lauf.i >= len) {
        lauf.i = 0;
        if (lauf.warte !== null) {
          daten.aktiv = lauf.warte;
          lauf.warte = null;
          speichern();
          fxBauen(bus, aktPattern().fx, aktPattern().bpm);
          setTimeout(() => { renderAlles(); dehnenVorbereiten(); }, 0);
        }
      }
    }
  }
  function anzeigeSchleife() {
    if (!lauf.spielt) return;
    const jetzt = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
    let letzter = null;
    while (lauf.anzeige.length && lauf.anzeige[0].t <= jetzt) {
      letzter = lauf.anzeige.shift();
      letzter.parts.forEach(padBlitz);
    }
    if (letzter) zeigePosition(letzter.i);
    aufnahmePhase(jetzt);
    lauf.raf = requestAnimationFrame(anzeigeSchleife);
  }
  async function start(beginn) {
    if (!(await audioBereit())) return;
    if (lauf.spielt) return; // zweimal Start gedrückt, während die Sounds noch geladen wurden
    clearInterval(lauf.timer);
    weckeAudio();
    lauf.spielt = true;
    lauf.i = 0;
    lauf.anzeige = [];
    lauf.skip.clear();
    lauf.naechste = beginn || ctx.currentTime + 0.08;
    lauf.spielt = true;
    // Takt-Effekte (Pumpen, Gate, Tremolo …) genau auf Takt 1 ausrichten
    fxBauen(bus, aktPattern().fx, aktPattern().bpm);
    if (bus.padKetten) { bus.padKetten.forEach((k) => padKetteAbbauen(k)); bus.padKetten.clear(); }
    planen();
    lauf.timer = setInterval(planen, 25);
    lauf.raf = requestAnimationFrame(anzeigeSchleife);
    renderTransport();
  }
  function stopp() {
    (lauf.einzaehlKlicks || []).forEach((o) => { try { o.stop(); } catch (e) { /* schon vorbei */ } });
    lauf.einzaehlKlicks = [];
    clearInterval(lauf.timer);
    cancelAnimationFrame(lauf.raf);
    lauf.timer = 0;
    lauf.spielt = false;
    lauf.warte = null;
    lauf.anzeige = [];
    lauf.rec.phase = "aus";
    lauf.rec.text = "";
    zeigePosition(-1);
    renderTransport();
    renderLcd();
  }

  // ---------------------------------------------------------------- Aufnahme-Knopf
  // Gestoppt: 4 Klicks einzählen, dann startet die Schleife und die Aufnahme bei Takt 1.
  // Läuft schon: Aufnahme beginnt sofort und kommt zum bestehenden Rhythmus dazu (oder ersetzt ihn).
  // Nach 1 oder 2 Durchläufen (oder bis man nochmal drückt) hört sie auf, die Schleife läuft weiter.
  async function aufnahmeKnopf() {
    if (lauf.rec.phase !== "aus") { aufnahmeEnde("Aufnahme beendet. Die Schleife läuft weiter."); return; }
    if (!(await audioBereit())) return;
    if (lauf.rec.phase !== "aus") return; // zweimal gedrückt, während die Sounds geladen wurden
    weckeAudio();
    const p = aktPattern();
    const S = schrittSek();
    const len = p.laenge * 16;
    lauf.rec.ersetzt = new Set();
    if (lauf.warte !== null) { lauf.warte = null; renderPatterns(); }
    if (!lauf.spielt) {
      const t0 = ctx.currentTime + 0.15;
      lauf.einzaehlKlicks = [0, 1, 2, 3].map((n) => klick(t0 + n * 4 * S, n === 0));
      lauf.rec.phase = "einzaehlen";
      lauf.rec.start = t0 + 16 * S;
      lauf.rec.ende = lauf.rec.start + (daten.durchlaeufe ? daten.durchlaeufe * len * S : Infinity);
      await start(lauf.rec.start);
    } else {
      // Schleife läuft schon: sofort mitschneiden (nicht erst auf Takt 1 warten),
      // für 1 bzw. 2 ganze Durchläufe ab jetzt
      lauf.rec.phase = "laeuft";
      lauf.rec.start = hoerZeit();
      lauf.rec.ende = lauf.rec.start + (daten.durchlaeufe ? daten.durchlaeufe * len * S : Infinity);
      meldung(daten.aufnahmeModus === "ersetzen" ? "Aufnahme läuft: tipp jetzt (ersetzt den alten Rhythmus des Pads)." : "Aufnahme läuft: tipp jetzt dazu!");
    }
    renderTransport();
  }
  function aufnahmeEnde(text) {
    lauf.rec.phase = "aus";
    lauf.rec.text = "";
    renderTransport();
    renderPads();
    if (text) meldung(text);
  }
  // wird ca. 60-mal pro Sekunde aufgerufen (mit der gehörten Zeit)
  function aufnahmePhase(jetzt) {
    const rec = lauf.rec;
    if (rec.phase === "aus") return;
    const p = aktPattern();
    const S = schrittSek();
    let text = rec.text;
    if (jetzt < rec.start) {
      if (rec.phase === "einzaehlen") {
        const schlag = Math.floor((jetzt - (rec.start - 16 * S)) / (4 * S)) + 1;
        text = schlag >= 1 ? "EINZÄHLEN  " + ["1", "1 2", "1 2 3", "1 2 3 4"][Math.min(3, schlag - 1)] : "EINZÄHLEN …";
      } else {
        text = "AUFNAHME AB TAKT 1 …";
      }
    } else if (jetzt >= rec.ende) {
      aufnahmeEnde(`Aufnahme fertig! Dein Rhythmus läuft jetzt in Schleife.`);
      return;
    } else {
      if (rec.phase !== "laeuft") { rec.phase = "laeuft"; renderTransport(); }
      const schritt = Math.floor((jetzt - rec.start) / S);
      const takt = positionJetzt >= 0 ? Math.floor(positionJetzt / 16) + 1 : 1;
      const durchlauf = Math.floor(schritt / (p.laenge * 16)) + 1;
      text = `● AUFNAHME  TAKT ${takt}/${p.laenge}${daten.durchlaeufe === 2 ? `  (${durchlauf}/2)` : daten.durchlaeufe === 0 ? "  (bis Stopp)" : ""}`;
    }
    if (text !== rec.text) { rec.text = text; renderLcd(); }
  }
  // Nimmt ein Schlag gerade auf? (innerhalb des Aufnahme-Fensters, halber Step Toleranz)
  function aufnahmeAktiv() {
    if (!lauf.spielt || lauf.rec.phase === "aus") return false;
    const jetzt = hoerZeit();
    const halb = schrittSek() / 2;
    return jetzt >= lauf.rec.start - halb && jetzt < lauf.rec.ende - halb;
  }

  // Live-Aufnahme: Schlag auf den nächsten Step einrasten
  function aufnehmen(k, ton) {
    const p = aktPattern();
    const S = 60 / p.bpm / 4;
    const len = p.laenge * 16;
    const gehoert = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
    // nächsten Step suchen – mit Swing liegen die ungeraden Steps etwas später
    const grob = Math.round((gehoert - lauf.naechste) / S);
    const stepZeit = (a) => lauf.naechste + a * S + ((((lauf.i + a) % 2) + 2) % 2 === 1 ? S * p.swing : 0);
    const abstand = [grob - 1, grob, grob + 1].reduce((best, a) => (Math.abs(gehoert - stepZeit(a)) < Math.abs(gehoert - stepZeit(best)) ? a : best), grob);
    const i = (((lauf.i + abstand) % len) + len) % len;
    const part = p.parts[k];
    if (daten.aufnahmeModus === "ersetzen" && !lauf.rec.ersetzt.has(k)) {
      lauf.rec.ersetzt.add(k);
      part.steps = ".".repeat(MAX_STEPS);
      part.toene = "";
      if (k === gewaehlt) renderSteps();
    }
    setzeStep(part, i, "x");
    setzeTon(part, i, ton);
    // ist der Step noch nicht eingeplant, beim ersten Mal nicht doppelt spielen
    if (abstand >= 0) lauf.skip.add(k + ":" + i);
    speichern();
    if (k === gewaehlt && Math.floor(i / 16) === bearbeiteTakt) renderSteps();
    renderPads();
  }

  // ===================================================================== eigene Samples (IndexedDB)
  function idb() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error("Dieser Browser kann keine eigenen Samples speichern."));
      const r = indexedDB.open("pad-werk", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("samples", { keyPath: "id" });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function idbAktion(modus, wert) {
    const db = await idb();
    return new Promise((res, rej) => {
      const tx = db.transaction("samples", modus === "alle" ? "readonly" : "readwrite");
      const store = tx.objectStore("samples");
      const q = modus === "alle" ? store.getAll() : modus === "rein" ? store.put(wert) : store.delete(wert);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  }
  async function eigeneLaden() {
    let alle = [];
    try { alle = (await idbAktion("alle")) || []; } catch (e) { return; }
    eigene = [];
    alle.forEach((s) => {
      if (!s || !s.daten || !s.rate) return;
      const b = ctx.createBuffer(1, s.daten.length, s.rate);
      b.getChannelData(0).set(s.daten);
      puffer.set(s.id, b);
      eigene.push({ id: s.id, name: s.name });
    });
  }
  function dekodieren(ab) {
    return new Promise((res, rej) => {
      const p = ctx.decodeAudioData(ab, res, rej);
      if (p && p.then) p.then(res, rej);
    });
  }
  async function neuesSample(ab, name) {
    if (eigene.length >= MAX_EIGENE) throw new Error(`Höchstens ${MAX_EIGENE} eigene Samples. Lösche zuerst eins.`);
    const buf = await dekodieren(ab);
    // Mono mischen
    const mono = new Float32Array(buf.length);
    for (let k = 0; k < buf.numberOfChannels; k++) { const d = buf.getChannelData(k); for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels; }
    // Stille am Anfang und Ende abschneiden, höchstens MAX_SAMPLE_SEK Sekunden
    let spitze = 0;
    for (let i = 0; i < mono.length; i++) spitze = Math.max(spitze, Math.abs(mono[i]));
    if (spitze < 0.005) throw new Error("Da war fast nichts zu hören. Geh näher ans Mikrofon.");
    const schwelle = spitze * 0.06;
    let anfang = 0;
    while (anfang < mono.length && Math.abs(mono[anfang]) < schwelle) anfang++;
    anfang = Math.max(0, anfang - Math.round(buf.sampleRate * 0.005));
    let ende = mono.length - 1;
    while (ende > anfang && Math.abs(mono[ende]) < schwelle * 0.5) ende--;
    ende = Math.min(mono.length, ende + Math.round(buf.sampleRate * 0.05), anfang + buf.sampleRate * MAX_SAMPLE_SEK);
    const stueck = mono.slice(anfang, ende);
    for (let i = 0; i < stueck.length; i++) stueck[i] *= 0.95 / spitze;
    // kurz ein- und ausblenden, damit es nicht knackt
    const blende = Math.min(Math.round(buf.sampleRate * 0.004), Math.floor(stueck.length / 2));
    for (let i = 0; i < blende; i++) { stueck[i] *= i / blende; stueck[stueck.length - 1 - i] *= i / blende; }
    const id = "e-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const b = ctx.createBuffer(1, stueck.length, buf.sampleRate);
    b.getChannelData(0).set(stueck);
    puffer.set(id, b);
    eigene.push({ id, name });
    try { await idbAktion("rein", { id, name, rate: buf.sampleRate, daten: stueck }); }
    catch (e) { meldung("Sample geht, wird aber nicht dauerhaft gespeichert."); }
    const part = aktPattern().parts[gewaehlt];
    part.sample = id;
    part.start = 0;
    part.reverse = false;
    speichern();
    renderAlles();
    stimme(bus, part, ctx.currentTime + 0.01, 1, 0);
    return id;
  }
  function naechsterName(basis) {
    let n = 1;
    while (eigene.some((s) => s.name === `${basis} ${n}`)) n++;
    return `${basis} ${n}`;
  }

  let mikro = null;
  async function mikroUmschalten() {
    if (mikro) { mikro.stopp(); return; }
    if (!(await audioBereit())) return;
    weckeAudio();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      meldung("Mikrofon-Aufnahme geht in diesem Browser nicht. Lade stattdessen eine Datei.");
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      meldung("Kein Zugriff aufs Mikrofon. Erlaube es oben in der Adressleiste.");
      return;
    }
    const teile = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => { if (e.data && e.data.size) teile.push(e.data); };
    let rest = 5;
    const uhr = setInterval(() => { rest--; meldung(`● Aufnahme läuft … noch ${rest} s`); if (rest <= 0) mikro && mikro.stopp(); }, 1000);
    rec.onstop = async () => {
      clearInterval(uhr);
      stream.getTracks().forEach((t) => t.stop());
      mikro = null;
      renderSampleKnoepfe();
      try {
        const blob = new Blob(teile, { type: rec.mimeType || "audio/webm" });
        const name = naechsterName("Aufnahme");
        await neuesSample(await blob.arrayBuffer(), name);
        meldung(`„${name}“ liegt jetzt auf Pad ${gewaehlt + 1}.`);
      } catch (e) {
        meldung(e.message || "Die Aufnahme konnte nicht gelesen werden.");
      }
    };
    mikro = { stopp: () => { if (rec.state !== "inactive") rec.stop(); } };
    rec.start();
    meldung("● Aufnahme läuft … noch 5 s (nochmal tippen = stoppen)");
    renderSampleKnoepfe();
  }

  async function dateiLaden(datei) {
    if (!datei) return;
    if (!(await audioBereit())) return;
    if (datei.size > 15 * 1024 * 1024) { meldung("Die Datei ist zu groß (höchstens 15 MB)."); return; }
    try {
      const name = (datei.name.replace(/\.[^.]+$/, "") || "Datei").slice(0, 16);
      await neuesSample(await datei.arrayBuffer(), name);
      meldung(`„${name}“ liegt jetzt auf Pad ${gewaehlt + 1}. Nimm nur Sounds, die du selbst gemacht hast oder frei benutzen darfst.`);
    } catch (e) {
      meldung(e.message && !/decod/i.test(e.message) ? e.message : "Diese Datei kann der Browser nicht lesen. Nimm z.B. WAV oder MP3.");
    }
  }

  async function eigenesLoeschen() {
    const part = aktPattern().parts[gewaehlt];
    const s = eigene.find((x) => x.id === part.sample);
    if (!s) return;
    try { await idbAktion("raus", s.id); } catch (e) { /* trotzdem aus der Liste */ }
    eigene = eigene.filter((x) => x.id !== s.id);
    puffer.delete(s.id);
    puffer.delete(s.id + "|r");
    daten.pattern.forEach((p) => p.parts.forEach((pt, i) => { if (pt.sample === s.id) pt.sample = KIT[i]; }));
    speichern();
    renderAlles();
    meldung(`„${s.name}“ gelöscht.`);
  }

  // ===================================================================== WAV-Export
  function alsWav(buf) {
    const kanaele = buf.numberOfChannels;
    const laenge = buf.length;
    const daten16 = new DataView(new ArrayBuffer(44 + laenge * kanaele * 2));
    const schreib = (o, s) => { for (let i = 0; i < s.length; i++) daten16.setUint8(o + i, s.charCodeAt(i)); };
    schreib(0, "RIFF"); daten16.setUint32(4, 36 + laenge * kanaele * 2, true); schreib(8, "WAVE");
    schreib(12, "fmt "); daten16.setUint32(16, 16, true); daten16.setUint16(20, 1, true); daten16.setUint16(22, kanaele, true);
    daten16.setUint32(24, buf.sampleRate, true); daten16.setUint32(28, buf.sampleRate * kanaele * 2, true);
    daten16.setUint16(32, kanaele * 2, true); daten16.setUint16(34, 16, true);
    schreib(36, "data"); daten16.setUint32(40, laenge * kanaele * 2, true);
    const ch = Array.from({ length: kanaele }, (_, k) => buf.getChannelData(k));
    let o = 44;
    for (let i = 0; i < laenge; i++) {
      for (let k = 0; k < kanaele; k++) {
        const v = Math.max(-1, Math.min(1, ch[k][i]));
        daten16.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
        o += 2;
      }
    }
    return new Blob([daten16], { type: "audio/wav" });
  }
  async function exportieren() {
    if (!(await audioBereit())) return;
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const p = aktPattern();
    const S = 60 / p.bpm / 4;
    const schritte = p.laenge * 16 * 2; // zwei Durchläufe
    const dauer = schritte * S + 2.5; // plus Ausklingen (Echo, Hall)
    meldung("WAV wird erstellt …");
    try {
      const oc = new Off(2, Math.ceil(44100 * dauer), 44100);
      const b = baueBus(oc);
      b.ankerFest = 0.05; // erster Step – Takt-Effekte (Pumpen, Gate …) richten sich danach
      fxBauen(b, p.fx, p.bpm);
      for (let n = 0; n < schritte; n++) spieleSchritt(b, p, n % (p.laenge * 16), 0.05 + n * S, null);
      const blob = alsWav(await rendern(oc));
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `pad-werk-${String(daten.aktiv + 1).padStart(2, "0")}-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "pattern"}.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      meldung(`WAV gespeichert (${dauer.toFixed(1)} s, zwei Durchläufe). Schau in deinen Downloads.`);
    } catch (e) {
      meldung("WAV ging nicht: " + (e.message || e));
    }
  }

  // ===================================================================== Oberfläche
  const stil = document.createElement("style");
  stil.textContent = `
    #sampler-screen .pw-geraet { background: linear-gradient(160deg, #30343c, #1b1e24); color: #e9edf2; border-radius: 18px;
      padding: 14px; border: 1px solid #0d0f12; box-shadow: inset 0 1px 0 rgba(255,255,255,.08), 0 10px 30px rgba(0,0,0,.35);
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif; text-align: left; }
    #sampler-screen .pw-kopf { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; margin-bottom: 8px; }
    #sampler-screen .pw-logo { font-weight: 900; letter-spacing: .14em; font-size: .95rem; }
    #sampler-screen .pw-logo b { color: #2ee6c5; }
    #sampler-screen .pw-untertitel { font-size: .7rem; letter-spacing: .12em; color: #8d96a1; text-transform: uppercase; }
    #sampler-screen .pw-lcd { background: #140f02; color: #ffb340; font-family: "Courier New", Courier, monospace; border-radius: 8px;
      padding: 8px 10px; border: 2px solid #000; box-shadow: inset 0 0 14px rgba(255,160,40,.15); font-size: .9rem; line-height: 1.4;
      white-space: pre-wrap; min-height: 4.4em; overflow: hidden; text-shadow: 0 0 6px rgba(255,170,50,.5); margin: 0; }
    #sampler-screen .pw-reihe { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 8px 0; }
    #sampler-screen #pw-akkord-zeile select { flex: 1 1 8em; width: auto; }
    #sampler-screen .pw-etikett { font-size: .68rem; letter-spacing: .12em; color: #8d96a1; text-transform: uppercase; margin-right: 2px; }
    #sampler-screen .pw-knopf { background: linear-gradient(#4a4f58, #353940); color: #e9edf2; border: 1px solid #111; border-radius: 8px;
      padding: 6px 10px; font: inherit; font-size: .82rem; font-weight: 700; cursor: pointer; min-height: 36px; min-width: 36px;
      box-shadow: 0 2px 0 #0b0c0e; width: auto; height: auto; }
    #sampler-screen .pw-knopf:active { transform: translateY(1px); box-shadow: none; }
    #sampler-screen .pw-knopf:disabled { opacity: .4; cursor: not-allowed; }
    #sampler-screen .pw-knopf[aria-pressed="true"] { background: linear-gradient(#2ee6c5, #1fb89c); color: #06231d; }
    #sampler-screen .pw-knopf.pw-rec[aria-pressed="true"] { background: linear-gradient(#ff5a4e, #d93a2f); color: #fff; }
    #sampler-screen .pw-knopf.pw-gross { min-width: 64px; font-size: .95rem; }
    #sampler-screen .pw-knopf.pw-frage { background: linear-gradient(#ff5a4e, #c62f25); color: #fff; }
    #sampler-screen .pw-knopf.pw-warte { outline: 2px dashed #ffb340; outline-offset: 1px; }
    #sampler-screen .pw-feld { background: #15171b; color: #e9edf2; border: 1px solid #000; border-radius: 6px; padding: 6px; font: inherit;
      font-size: .85rem; min-height: 34px; width: auto; }
    #sampler-screen input.pw-feld[type="number"] { width: 4.6em; }
    #sampler-screen input.pw-feld[type="text"] { width: 8em; }
    #sampler-screen .pw-pads { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 10px 0; touch-action: none; }
    #sampler-screen .pw-pad { --pad-farbe: #666; aspect-ratio: 1 / 0.82; border-radius: 10px; border: 2px solid #0b0c0e; position: relative;
      background: radial-gradient(circle at 50% 35%, #50555f, #2c3036); color: #e9edf2; font: inherit; font-size: .7rem; font-weight: 700;
      padding: 6px; display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start; text-align: left; cursor: pointer;
      user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; overflow: hidden; width: auto; height: auto; min-height: 0;
      box-shadow: inset 0 -5px 0 var(--pad-farbe), 0 2px 0 #0b0c0e; transition: background .08s; line-height: 1.15; }
    #sampler-screen .pw-pad .pw-nr { position: absolute; top: 5px; left: 7px; opacity: .7; }
    #sampler-screen .pw-pad .pw-taste { position: absolute; top: 5px; right: 7px; opacity: .4; text-transform: uppercase; }
    #sampler-screen .pw-pad .pw-name { padding-bottom: 5px; word-break: break-word; }
    #sampler-screen .pw-pad.pw-gewaehlt { outline: 3px solid #2ee6c5; outline-offset: 1px; }
    #sampler-screen .pw-pad.pw-blitz { background: radial-gradient(circle at 50% 40%, var(--pad-farbe), #2c3036 85%); }
    #sampler-screen .pw-pad.pw-stumm { opacity: .35; }
    #sampler-screen .pw-pad.pw-steps .pw-nr::after { content: " ●"; color: var(--pad-farbe); }
    #sampler-screen .pw-steps { display: grid; grid-template-columns: repeat(16, 1fr); gap: 4px; margin: 6px 0; }
    @media (max-width: 600px) { #sampler-screen .pw-steps { grid-template-columns: repeat(8, 1fr); } }
    #sampler-screen .pw-step { height: 40px; border-radius: 6px; border: 1px solid #0b0c0e; background: #24272d; color: #9aa3ad;
      font: 700 .66rem system-ui, sans-serif; cursor: pointer; padding: 0; width: auto; min-height: 0; }
    #sampler-screen .pw-step:nth-child(4n+1) { background: #31353d; }
    #sampler-screen .pw-step.pw-an { background: #2ee6c5; color: #06231d; }
    #sampler-screen .pw-step.pw-akzent { background: #ff9f2e; color: #2a1600; }
    #sampler-screen .pw-step.pw-jetzt { box-shadow: inset 0 0 0 3px #fff; }
    #sampler-screen .pw-panel { background: rgba(0,0,0,.22); border-radius: 12px; padding: 8px 12px; margin-top: 10px; border: 1px solid rgba(255,255,255,.06); }
    #sampler-screen .pw-panel > summary { cursor: pointer; font-weight: 800; letter-spacing: .04em; padding: 4px 0; }
    #sampler-screen .pw-regler { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; margin: 8px 0 4px; }
    @media (max-width: 440px) { #sampler-screen .pw-regler { grid-template-columns: 1fr; } }
    #sampler-screen .pw-regler label { display: flex; flex-direction: column; gap: 2px; font-size: .76rem; color: #b9c2cc; }
    #sampler-screen .pw-regler label > span { display: flex; justify-content: space-between; gap: 8px; }
    #sampler-screen .pw-regler .pw-ganz { grid-column: 1 / -1; margin: 2px 0 0; }
    #sampler-screen .pw-wert { color: #ffb340; font-family: "Courier New", monospace; }
    #sampler-screen input[type="range"] { width: 100%; accent-color: #2ee6c5; background: transparent; border: 0; padding: 0; min-height: 28px; box-shadow: none; }
    #sampler-screen .pw-hinweis { font-size: .78rem; color: #9aa3ad; margin: 6px 0 0; line-height: 1.4; }
    #sampler-screen .pw-hilfe p, #sampler-screen .pw-hilfe li { font-size: .82rem; line-height: 1.45; color: #c9d0d8; }
    #sampler-screen .pw-sperre { text-align: center; padding: 10px 0; }
    #sampler-screen .pw-sperre p { color: #c9d0d8; }
    section#sampler-screen.gross-aktiv .pw-geraet { max-width: 1200px; margin: 0 auto; }
    @media (min-width: 980px) {
      section#sampler-screen.gross-aktiv .pw-haupt { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; }
    }
  `;
  document.head.appendChild(stil);

  const seite = document.createElement("section");
  seite.id = "sampler-screen";
  seite.className = "card";
  seite.hidden = true;
  seite.innerHTML = `
    <div class="quiz-top">
      <button id="pw-zurueck" type="button" class="text-btn back-btn">← Zu den Spielen</button>
    </div>
    <p class="task-label">Musik-Gerät</p>
    <h2 class="start-title">Pad-Werk S16</h2>
    <p class="start-text">Ein Groove-Sampler: Bau eigene Beats mit 16 Pads und einem Step-Sequenzer. Nimm mit dem Mikrofon eigene Sounds auf und spiel live dazu.</p>
    <div id="pw-sperre" class="pw-sperre" hidden>
      <p>Das Gerät schaltest du einmal mit Coins frei. Danach gehört es dir und du kannst so lange Beats bauen, wie du willst.</p>
      <button id="pw-kaufen" type="button" class="primary-btn">Freischalten (${PREIS} Coins)</button>
    </div>
    <div id="pw-geraet" class="pw-geraet" hidden>
      <div class="pw-kopf"><span class="pw-logo">PAD-WERK <b>S16</b></span><span class="pw-untertitel">Groove-Sampler</span></div>
      <pre id="pw-lcd" class="pw-lcd" aria-live="polite"></pre>
      <div class="pw-reihe">
        <button id="pw-play" type="button" class="pw-knopf pw-gross" aria-pressed="false" title="Leertaste">▶ Start</button>
        <button id="pw-rec" type="button" class="pw-knopf pw-rec pw-gross" aria-pressed="false" title="4 Klicks einzählen, dann im Takt auf die Pads tippen">● Aufnahme</button>
        <button id="pw-beat-loeschen" type="button" class="pw-knopf" title="Alle Steps in diesem Pattern löschen">🗑 Beat löschen</button>
        <span class="pw-etikett">BPM</span>
        <button id="pw-bpm-minus" type="button" class="pw-knopf" aria-label="Tempo langsamer">−</button>
        <input id="pw-bpm" class="pw-feld" type="number" min="60" max="200" inputmode="numeric" aria-label="Tempo in BPM">
        <button id="pw-bpm-plus" type="button" class="pw-knopf" aria-label="Tempo schneller">+</button>
        <button id="pw-tap" type="button" class="pw-knopf" title="Im Takt mehrmals tippen">Tap</button>
      </div>
      <div class="pw-reihe">
        <span class="pw-etikett">Aufnahme</span>
        <button type="button" class="pw-knopf pw-recmodus" data-auswahl="dazu" title="Neue Schläge kommen zu den alten dazu">Dazu spielen</button>
        <button type="button" class="pw-knopf pw-recmodus" data-auswahl="ersetzen" title="Neue Schläge ersetzen den alten Rhythmus des Pads">Ersetzen</button>
        <span class="pw-etikett">Durchläufe</span>
        <button type="button" class="pw-knopf pw-durch" data-auswahl="1">1</button>
        <button type="button" class="pw-knopf pw-durch" data-auswahl="2">2</button>
        <button type="button" class="pw-knopf pw-durch" data-auswahl="0" title="Nimmt auf, bis du nochmal auf Aufnahme drückst">bis Stopp</button>
        <button id="pw-metro" type="button" class="pw-knopf" aria-pressed="true" title="Klicks beim Aufnehmen">Metronom</button>
      </div>
      <div class="pw-reihe"><span class="pw-etikett">Pattern</span><span id="pw-patterns" class="pw-reihe" style="margin:0"></span></div>
      <div class="pw-reihe">
        <span class="pw-etikett">Länge</span><span id="pw-laengen" class="pw-reihe" style="margin:0"></span>
        <span class="pw-etikett">Swing</span>
        <input id="pw-swing" type="range" min="0" max="0.6" step="0.02" style="width:110px" aria-label="Swing">
      </div>
      <div class="pw-haupt">
        <div>
          <div class="pw-reihe">
            <span class="pw-etikett">Pads</span>
            <button type="button" class="pw-knopf pw-modus" data-modus="spielen">Spielen</button>
            <button type="button" class="pw-knopf pw-modus" data-modus="tasten">Tasten</button>
            <button type="button" class="pw-knopf pw-modus" data-modus="stumm">Stumm</button>
            <span id="pw-oktave" class="pw-reihe" style="margin:0">
              <button id="pw-okt-minus" type="button" class="pw-knopf" aria-label="Oktave tiefer">Okt −</button>
              <button id="pw-okt-plus" type="button" class="pw-knopf" aria-label="Oktave höher">Okt +</button>
            </span>
          </div>
          <div id="pw-pads" class="pw-pads"></div>
          <div class="pw-reihe" style="justify-content:space-between">
            <span id="pw-steps-titel" class="pw-etikett"></span>
            <span id="pw-takte" class="pw-reihe" style="margin:0"></span>
          </div>
          <div id="pw-steps" class="pw-steps"></div>
          <p class="pw-hinweis">Step antippen: an → Akzent (lauter) → aus. Im Tasten-Modus bekommt ein neuer Step den zuletzt gespielten Ton.</p>
        </div>
        <div>
          <details class="pw-panel" open>
            <summary id="pw-part-titel">Part</summary>
            <div class="pw-regler">
              <label><span>Sample</span><select id="pw-sample" class="pw-feld"></select></label>
              <div id="pw-akkord-zeile" class="pw-reihe pw-ganz" hidden><span class="pw-etikett">Akkord</span>
                <select id="pw-akkord-ton" class="pw-feld" aria-label="Grundton des Akkords"></select>
                <select id="pw-akkord-art" class="pw-feld" aria-label="Art des Akkords"></select></div>
              <label><span>Stopp-Gruppe</span><select id="pw-gruppe" class="pw-feld">
                <option value="">keine</option><option value="A">A</option><option value="B">B</option></select></label>
              <label><span>Lautstärke <b class="pw-wert" data-wert="level"></b></span><input type="range" data-param="level" min="0" max="2" step="0.01"></label>
              <label><span>Panorama <b class="pw-wert" data-wert="pan"></b></span><input type="range" data-param="pan" min="-1" max="1" step="0.05"></label>
              <label><span>Tonhöhe <b class="pw-wert" data-wert="pitch"></b></span><input type="range" data-param="pitch" min="-24" max="24" step="1"></label>
              <label><span>Startpunkt <b class="pw-wert" data-wert="start"></b></span><input type="range" data-param="start" min="0" max="0.95" step="0.01"></label>
              <label><span>Länge <b class="pw-wert" data-wert="decay"></b></span><input type="range" data-param="decay" min="0" max="2" step="0.01"></label>
              <label><span>Effekt-Anteil <b class="pw-wert" data-wert="send"></b></span><input type="range" data-param="send" min="0" max="1" step="0.01"></label>
              <div class="pw-reihe pw-ganz"><span class="pw-etikett">Filter-Platz</span>
                <button type="button" class="pw-knopf pw-fplatz" data-platz="0">1</button><button type="button" class="pw-knopf pw-fplatz" data-platz="1">2</button><button type="button" class="pw-knopf pw-fplatz" data-platz="2">3</button></div>
              <label><span id="pw-filter-titel">Filter</span><select id="pw-filter" class="pw-feld">
                <option value="aus">aus</option>
                <optgroup label="Klassisch"><option value="lpf">Tiefpass (dumpf)</option><option value="hpf">Hochpass (dünn)</option><option value="bpf">Bandpass</option>
                  <option value="lpf24">Tiefpass steil</option><option value="hpf24">Hochpass steil</option><option value="notch">Kerbe (Loch in der Mitte)</option></optgroup>
                <optgroup label="Klangfarbe"><option value="peak">Glocke (Frequenz anheben)</option><option value="bass">Bass-Boost</option><option value="hoehen">Höhen-Boost</option>
                  <option value="telefon">Telefon</option><option value="vokal">Vokal „A“ (sprechend)</option></optgroup>
                <optgroup label="Bewegt"><option value="wah">Wah (geht auf)</option><option value="zu">Filter zu (Zupf-Effekt)</option></optgroup></select></label>
              <label><span>Filter-Frequenz <b class="pw-wert" data-wert="cutoff"></b></span><input type="range" data-param="cutoff" min="0" max="1" step="0.01"></label>
              <label><span>Resonanz / Stärke <b class="pw-wert" data-wert="reso"></b></span><input type="range" data-param="reso" min="0" max="1" step="0.01"></label>
            </div>
            <div class="pw-reihe">
              <button id="pw-anhoeren" type="button" class="pw-knopf">▶ Anhören</button>
              <button id="pw-rueckwaerts" type="button" class="pw-knopf" aria-pressed="false">Rückwärts</button>
              <button id="pw-solo" type="button" class="pw-knopf" aria-pressed="false">Solo</button>
              <button id="pw-part-leeren" type="button" class="pw-knopf">Steps leeren</button>
              <button id="pw-pad-loeschen" type="button" class="pw-knopf">Pad löschen</button>
            </div>
            <p class="pw-hinweis">Bis zu 3 Filter gleichzeitig: Platz 1, 2 oder 3 wählen und dort einen Filter einstellen. Sie laufen hintereinander (1 → 2 → 3). Ein ● zeigt, welche Plätze an sind.</p>
          </details>
          <details class="pw-panel" open>
            <summary id="pw-padfx-titel">Pad-Effekte</summary>
            <div class="pw-reihe"><span class="pw-etikett">Effekt-Platz</span>
              <button type="button" class="pw-knopf pw-xplatz" data-platz="0">1</button><button type="button" class="pw-knopf pw-xplatz" data-platz="1">2</button><button type="button" class="pw-knopf pw-xplatz" data-platz="2">3</button></div>
            <div class="pw-regler">
              <label><span id="pw-padfx-titel2">Effekt</span><select id="pw-padfx" class="pw-feld"></select></label>
              <label><span>Takt (Echo, Tremolo, Wah)</span><select id="pw-padfx-zeit" class="pw-feld"></select></label>
              <label><span>Stärke <b class="pw-wert" id="pw-padfx-menge-wert"></b></span><input id="pw-padfx-menge" type="range" min="0" max="1" step="0.01"></label>
              <label><span>Mischung <b class="pw-wert" id="pw-padfx-mix-wert"></b></span><input id="pw-padfx-mix" type="range" min="0" max="1" step="0.01"></label>
            </div>
            <div class="pw-reihe">
              <button id="pw-padfx-anhoeren" type="button" class="pw-knopf">▶ Anhören</button>
              <button id="pw-padfx-leeren" type="button" class="pw-knopf">Platz aus</button>
              <button id="pw-padfx-alle" type="button" class="pw-knopf">Alle Pad-Effekte aus</button>
            </div>
            <p class="pw-hinweis">Bis zu 3 Effekte nur für dieses Pad, gleichzeitig und hintereinander (1 → 2 → 3). „Mischung“ = wie viel Effekt dazukommt. Der Effekt unter „Effekt &amp; Master“ gilt zusätzlich für alle Pads mit Effekt-Anteil.</p>
          </details>
          <details class="pw-panel">
            <summary>Effekt &amp; Master</summary>
            <div class="pw-regler">
              <label><span>Effekt</span><select id="pw-fx" class="pw-feld">
                <option value="aus">aus</option>
                <optgroup label="Echo"><option value="delay">Echo</option><option value="pingpong">Ping-Pong-Echo (links/rechts)</option><option value="bandecho">Band-Echo (alt, leiernd)</option></optgroup>
                <optgroup label="Hall"><option value="raum">Kleiner Raum</option><option value="hall">Hall</option><option value="kathedrale">Kathedrale (riesig)</option></optgroup>
                <optgroup label="Bewegung"><option value="chorus">Chorus (breit)</option><option value="flanger">Flanger (Düsenjet)</option><option value="phaser">Phaser (wabernd)</option>
                  <option value="tremolo">Tremolo (pulsiert im Takt)</option><option value="autowah">Auto-Wah (im Takt)</option></optgroup>
                <optgroup label="Kaputt"><option value="verzerrer">Verzerrer</option><option value="bitcrush">Bitcrusher</option><option value="ringmod">Ringmodulator (Roboter)</option></optgroup></select></label>
              <label><span>Takt (Echo, Tremolo, Wah)</span><select id="pw-fx-zeit" class="pw-feld">
                <option value="1/16">1/16</option><option value="1/8T">1/8 Triole</option><option value="1/8">1/8</option>
                <option value="3/16">3/16 (punktiert)</option><option value="1/4">1/4</option></select></label>
              <label><span>Effekt-Stärke <b class="pw-wert" id="pw-fx-menge-wert"></b></span><input id="pw-fx-menge" type="range" min="0" max="1" step="0.01"></label>
              <label><span>DJ-Filter <b class="pw-wert" id="pw-dj-wert"></b></span><input id="pw-dj" type="range" min="-1" max="1" step="0.01" value="0"></label>
              <label><span>Lautstärke gesamt <b class="pw-wert" id="pw-laut-wert"></b></span><input id="pw-laut" type="range" min="0" max="2" step="0.01"></label>
            </div>
            <p class="pw-hinweis">Der Effekt wirkt auf jeden Part mit „Effekt-Anteil“ über 0. Über 50 % wird der Original-Klang leiser, bei 100 % hörst du nur noch den Effekt. DJ-Filter: nach links dumpf, nach rechts dünn, Mitte = aus (Doppeltipp setzt zurück).</p>
          </details>
          <details class="pw-panel">
            <summary>Eigene Samples</summary>
            <div class="pw-reihe">
              <button id="pw-mikro" type="button" class="pw-knopf pw-rec" aria-pressed="false">● Mikrofon (5 s)</button>
              <button id="pw-datei-knopf" type="button" class="pw-knopf">Datei laden</button>
              <input id="pw-datei" type="file" accept="audio/*" hidden>
              <button id="pw-eigen-loeschen" type="button" class="pw-knopf">Eigenes Sample löschen</button>
            </div>
            <p class="pw-hinweis">Das neue Sample landet auf dem gewählten Pad. Eigene Samples bleiben nur in diesem Browser. Nimm nur Sounds auf, die du selbst machst oder frei benutzen darfst (keine Songs aus dem Radio).</p>
          </details>
          <details class="pw-panel">
            <summary>Pattern-Werkzeuge</summary>
            <div class="pw-reihe">
              <span class="pw-etikett">Name</span><input id="pw-name" class="pw-feld" type="text" maxlength="12">
            </div>
            <div class="pw-reihe">
              <button id="pw-kopieren" type="button" class="pw-knopf">Kopieren nach</button>
              <select id="pw-kopie-ziel" class="pw-feld" aria-label="Ziel-Pattern"></select>
            </div>
            <div class="pw-reihe">
              <button id="pw-pattern-leeren" type="button" class="pw-knopf">Pattern leeren</button>
              <button id="pw-demos" type="button" class="pw-knopf">Demos 1–4 zurück</button>
              <button id="pw-wav" type="button" class="pw-knopf">Als WAV speichern</button>
            </div>
          </details>
          <details class="pw-panel pw-hilfe">
            <summary>So geht’s</summary>
            <ul>
              <li><b>Start</b> spielt das Pattern in Schleife. Ein anderes Pattern wählen, während es läuft: Es wechselt am Ende der Schleife.</li>
              <li><b>Pad antippen</b> spielt den Sound und wählt den Part aus. Unten siehst du seine 16 Steps.</li>
              <li><b>Aufnahme</b>: Es werden 4 Klicks eingezählt, dann tippst du im Takt auf die Pads. Die Schläge rasten ins Raster ein. Nach dem Durchlauf (1, 2 oder „bis Stopp“) läuft dein Rhythmus in Schleife weiter. Wie lang ein Durchlauf ist, stellst du mit „Länge“ (1–4 Takte) ein.</li>
              <li><b>Dazu spielen</b>: Nochmal Aufnahme drücken und z.B. eine Snare über die Bassdrum legen. <b>Ersetzen</b>: Das Pad, auf das du tippst, verliert seinen alten Rhythmus.</li>
              <li><b>Tasten</b>: Die Pads spielen den gewählten Sound in 16 Tonhöhen, gut für Bass und Melodien.</li>
              <li><b>Stumm</b>: Pad antippen schaltet den Part stumm oder wieder an, perfekt zum Live-Spielen.</li>
              <li><b>Stopp-Gruppe</b>: Sounds derselben Gruppe schneiden sich ab (z.B. offene und geschlossene Hi-Hat).</li>
              <li>Am PC: Pads auf <b>1 2 3 4 / Q W E R / A S D F / Y X C V</b>, Leertaste = Start/Stopp.</li>
            </ul>
          </details>
        </div>
      </div>
    </div>
  `;
  main.appendChild(seite);
  const $ = (id) => document.getElementById(id);

  // Eintrag in der Spiele-Übersicht
  const spieleKnopf = document.createElement("button");
  spieleKnopf.type = "button";
  spieleKnopf.id = "sampler-btn";
  spieleKnopf.className = "topic-btn";
  spieleKnopf.innerHTML = 'Pad-Werk S16<span id="sampler-btn-info" class="topic-count"></span>';
  spieleListe.appendChild(spieleKnopf);
  function spieleInfo() {
    $("sampler-btn-info").textContent = daten.frei
      ? "Groove-Sampler · freigeschaltet · eigene Beats bauen"
      : `Groove-Sampler · einmal ${PREIS} Coins zum Freischalten`;
  }

  // ---------------------------------------------------------------- Zustand der Oberfläche
  let gewaehlt = 0;
  let bearbeiteTakt = 0;
  let modus = "spielen";
  let oktave = 0;
  let letzterTon = 0;
  let meldungText = "";
  let meldungTimer = 0;

  function meldung(text) {
    meldungText = text;
    clearTimeout(meldungTimer);
    meldungTimer = setTimeout(() => { meldungText = ""; renderLcd(); }, 6000);
    renderLcd();
  }
  const notenName = (ton) => {
    const n = NOTEN[((ton % 12) + 12) % 12];
    return ton >= 12 ? n + "'" : ton < 0 ? n + "," : n;
  };
  const zwei = (n) => String(n).padStart(2, "0");

  function renderLcd() {
    if (!$("pw-lcd")) return;
    const p = aktPattern();
    const part = p.parts[gewaehlt];
    const warte = lauf.warte !== null ? ` → P${zwei(lauf.warte + 1)}` : "";
    const zeile1 = `P${zwei(daten.aktiv + 1)} ${p.name.padEnd(12)} ${lauf.spielt ? "▶" : "■"} ${p.bpm} BPM${lauf.rec.phase !== "aus" ? "  ●REC" : ""}${warte}`;
    const zeile2 = `PAD ${zwei(gewaehlt + 1)} ${partName(part).toUpperCase()}${modus === "tasten" ? `  TON ${notenName(letzterTon)}` : ""}${part.mute ? "  STUMM" : ""}${soloPart === gewaehlt ? "  SOLO" : ""}`;
    const zeile3 = (lauf.rec.phase !== "aus" && lauf.rec.text) || meldungText || `TAKT ${bearbeiteTakt + 1}/${p.laenge}  SWING ${Math.round(50 + p.swing * 50)}%`;
    $("pw-lcd").textContent = `${zeile1}\n${zeile2}\n${zeile3}`;
  }

  function renderTransport() {
    const p = aktPattern();
    $("pw-play").textContent = lauf.spielt ? "■ Stopp" : "▶ Start";
    $("pw-play").setAttribute("aria-pressed", String(lauf.spielt));
    const ph = lauf.rec.phase;
    $("pw-rec").setAttribute("aria-pressed", String(ph !== "aus"));
    $("pw-rec").textContent = ph === "einzaehlen" ? "Einzählen …" : ph === "wartet" ? "● wartet auf Takt 1" : ph === "laeuft" ? "● Nimmt auf" : "● Aufnahme";
    seite.querySelectorAll(".pw-recmodus").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.auswahl === daten.aufnahmeModus)));
    seite.querySelectorAll(".pw-durch").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.auswahl) === daten.durchlaeufe)));
    $("pw-metro").setAttribute("aria-pressed", String(lauf.metronom));
    if (document.activeElement !== $("pw-bpm")) $("pw-bpm").value = p.bpm;
    $("pw-swing").value = p.swing;
    renderLcd();
  }

  function renderPatterns() {
    const box = $("pw-patterns");
    box.replaceChildren();
    daten.pattern.forEach((p, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pw-knopf" + (lauf.warte === i ? " pw-warte" : "");
      b.textContent = i + 1;
      b.title = p.name;
      b.setAttribute("aria-pressed", String(daten.aktiv === i));
      b.setAttribute("aria-label", `Pattern ${i + 1}: ${p.name}`);
      b.addEventListener("click", () => wahlPattern(i));
      box.appendChild(b);
    });
    const laengen = $("pw-laengen");
    laengen.replaceChildren();
    [1, 2, 3, 4].forEach((n) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pw-knopf";
      b.textContent = n;
      b.setAttribute("aria-label", `${n} Takt${n > 1 ? "e" : ""}`);
      b.setAttribute("aria-pressed", String(aktPattern().laenge === n));
      b.addEventListener("click", () => {
        aktPattern().laenge = n;
        if (bearbeiteTakt >= n) bearbeiteTakt = n - 1;
        speichern();
        renderPatterns();
        renderSteps();
        renderLcd();
      });
      laengen.appendChild(b);
    });
    const ziel = $("pw-kopie-ziel");
    ziel.replaceChildren();
    daten.pattern.forEach((p, i) => {
      if (i === daten.aktiv) return;
      const o = document.createElement("option");
      o.value = i;
      o.textContent = `Pattern ${i + 1} (${p.name})`;
      ziel.appendChild(o);
    });
    if (document.activeElement !== $("pw-name")) $("pw-name").value = aktPattern().name;
  }

  function wahlPattern(i) {
    fragenAbbrechen();
    if (i === daten.aktiv) { lauf.warte = null; renderPatterns(); renderLcd(); return; }
    if (lauf.spielt) {
      lauf.warte = i; // wechselt am Ende der Schleife
      setTimeout(() => dehnenVorbereiten(daten.pattern[i]), 0);
    } else {
      daten.aktiv = i;
      if (bus) fxBauen(bus, aktPattern().fx, aktPattern().bpm);
      setTimeout(dehnenVorbereiten, 0);
      speichern();
    }
    renderAlles();
  }

  function renderPads() {
    const box = $("pw-pads");
    if (!box.children.length) {
      for (let k = 0; k < ANZ_PARTS; k++) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pw-pad";
        b.dataset.k = k;
        b.innerHTML = `<span class="pw-nr"></span><span class="pw-taste">${TASTEN[k]}</span><span class="pw-name"></span>`;
        b.addEventListener("pointerdown", (e) => { e.preventDefault(); padDruck(k); });
        b.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); padDruck(k); } });
        b.addEventListener("contextmenu", (e) => e.preventDefault());
        box.appendChild(b);
      }
    }
    const p = aktPattern();
    [...box.children].forEach((b, k) => {
      const part = p.parts[k];
      b.style.setProperty("--pad-farbe", modus === "tasten" ? sampleFarbe(p.parts[gewaehlt].sample) : sampleFarbe(part.sample));
      b.classList.toggle("pw-gewaehlt", modus === "tasten" ? false : k === gewaehlt);
      b.classList.toggle("pw-stumm", modus !== "tasten" && (part.mute || (soloPart !== null && soloPart !== k)));
      b.classList.toggle("pw-steps", modus !== "tasten" && /[xX]/.test(part.steps.slice(0, p.laenge * 16)));
      b.querySelector(".pw-nr").textContent = k + 1;
      b.querySelector(".pw-name").textContent = modus === "tasten" ? notenName(k + 12 * oktave) : partName(part);
      b.setAttribute("aria-label", modus === "tasten" ? `Ton ${notenName(k + 12 * oktave)}` : `Pad ${k + 1}: ${partName(part)}${part.mute ? " (stumm)" : ""}`);
    });
    document.querySelectorAll("#sampler-screen .pw-modus").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modus === modus)));
    $("pw-oktave").hidden = modus !== "tasten";
  }

  const blitzTimer = new Map();
  function padBlitz(k) {
    const b = $("pw-pads").children[k];
    if (!b) return;
    b.classList.add("pw-blitz");
    clearTimeout(blitzTimer.get(k));
    blitzTimer.set(k, setTimeout(() => b.classList.remove("pw-blitz"), 110));
  }

  let positionJetzt = -1;
  function zeigePosition(i) {
    positionJetzt = i;
    const takt = i >= 0 ? Math.floor(i / 16) : -1;
    [...$("pw-steps").children].forEach((b, s) => b.classList.toggle("pw-jetzt", takt === bearbeiteTakt && i % 16 === s));
  }

  function renderSteps() {
    const box = $("pw-steps");
    const p = aktPattern();
    const part = p.parts[gewaehlt];
    if (!box.children.length) {
      for (let s = 0; s < 16; s++) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pw-step";
        b.addEventListener("click", () => stepTippen(s));
        box.appendChild(b);
      }
    }
    [...box.children].forEach((b, s) => {
      const i = bearbeiteTakt * 16 + s;
      const z = part.steps[i];
      const t = tonVon(part, i);
      b.classList.toggle("pw-an", z === "x");
      b.classList.toggle("pw-akzent", z === "X");
      b.textContent = z !== "." && t ? notenName(t) : s + 1;
      b.setAttribute("aria-label", `Step ${s + 1}: ${z === "x" ? "an" : z === "X" ? "Akzent" : "aus"}${t ? ", Ton " + notenName(t) : ""}`);
      b.setAttribute("aria-pressed", String(z !== "."));
    });
    $("pw-steps-titel").textContent = `Steps · Pad ${gewaehlt + 1} · ${partName(part)}`;
    const takte = $("pw-takte");
    takte.replaceChildren();
    if (p.laenge > 1) {
      for (let n = 0; n < p.laenge; n++) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pw-knopf";
        b.textContent = `Takt ${n + 1}`;
        b.setAttribute("aria-pressed", String(n === bearbeiteTakt));
        b.addEventListener("click", () => { bearbeiteTakt = n; renderSteps(); renderLcd(); });
        takte.appendChild(b);
      }
    }
    zeigePosition(positionJetzt);
  }

  function stepTippen(s) {
    const part = aktPattern().parts[gewaehlt];
    const i = bearbeiteTakt * 16 + s;
    const z = part.steps[i];
    const neu = z === "." ? "x" : z === "x" ? "X" : ".";
    setzeStep(part, i, neu);
    if (z === ".") setzeTon(part, i, modus === "tasten" ? letzterTon : 0);
    speichern();
    renderSteps();
    renderPads();
    if (neu !== "." && !lauf.spielt && ctx && soundsFertig) {
      weckeAudio();
      stimme(bus, part, ctx.currentTime + 0.01, neu === "X" ? 1 : 0.7, tonVon(part, i));
    }
  }

  function renderAkkord(part) {
    const s = EINGEBAUT.find((x) => x.id === part.sample);
    const zeile = $("pw-akkord-zeile");
    zeile.hidden = !istAkkordSound(part.sample);
    if (zeile.hidden) return;
    const tonWahl = $("pw-akkord-ton");
    const artWahl = $("pw-akkord-art");
    if (!tonWahl.options.length) {
      tonWahl.append(new Option("", ""));
      NOTEN.forEach((n, i) => tonWahl.append(new Option(n, String(i))));
      AKKORD_ARTEN.forEach(([k, titel]) => artWahl.append(new Option(titel, k)));
    }
    tonWahl.options[0].textContent = "Original (" + originalAkkord(s) + ")";
    const eigen = AKKORD_MUSTER.test(part.akkord);
    tonWahl.value = eigen ? part.akkord.split("/")[0] : "";
    artWahl.value = eigen ? part.akkord.split("/")[1] : originalTeile(s).art; // zeigt, was das Original ist
    artWahl.disabled = false;
  }

  function renderPart() {
    const part = aktPattern().parts[gewaehlt];
    $("pw-part-titel").textContent = `Part ${gewaehlt + 1}: ${partName(part)}`;
    const auswahl = $("pw-sample");
    auswahl.replaceChildren();
    const gruppe = (titel, liste) => {
      if (!liste.length) return;
      const g = document.createElement("optgroup");
      g.label = titel;
      liste.forEach((s) => { const o = document.createElement("option"); o.value = s.id; o.textContent = s.name; g.appendChild(o); });
      auswahl.appendChild(g);
    };
    const ARTEN = [["drum", "Drums"], ["becken", "Becken & Hi-Hats"], ["perc", "Percussion"], ["ton", "Töne & Bass"], ["fx", "Effekte"]];
    ARTEN.forEach(([art, titel]) => gruppe(titel, EINGEBAUT.filter((s) => s.art === art && !s.paket)));
    [["hiphop", "Hip-Hop"], ["techno", "Hard Techno"]].forEach(([paket, name]) =>
      ARTEN.forEach(([art, titel]) => gruppe(name + " · " + titel, EINGEBAUT.filter((s) => s.paket === paket && s.art === art))));
    gruppe("Eigene", eigene);
    const leer = document.createElement("option");
    leer.value = "";
    leer.textContent = "— leer (kein Sound) —";
    auswahl.prepend(leer);
    if (part.sample !== "" && !sampleInfo(part.sample)) { const o = document.createElement("option"); o.value = part.sample; o.textContent = "(fehlt)"; auswahl.appendChild(o); }
    auswahl.value = part.sample;
    renderAkkord(part);
    $("pw-gruppe").value = part.gruppe;
    // Filter-Platz: dieselben Regler bearbeiten Filter 1, 2 oder 3
    const nr = filterPlatz === 0 ? "" : String(filterPlatz + 1);
    seite.querySelector('input[data-param^="cutoff"]').dataset.param = "cutoff" + nr;
    seite.querySelector('input[data-param^="reso"]').dataset.param = "reso" + nr;
    seite.querySelector('[data-wert^="cutoff"]').dataset.wert = "cutoff" + nr;
    seite.querySelector('[data-wert^="reso"]').dataset.wert = "reso" + nr;
    $("pw-filter").value = part["filter" + nr];
    $("pw-filter-titel").textContent = "Filter " + (filterPlatz + 1);
    seite.querySelectorAll(".pw-fplatz").forEach((b) => {
      const k = Number(b.dataset.platz), an = part["filter" + (k === 0 ? "" : k + 1)] !== "aus";
      b.textContent = (k + 1) + (an ? " ●" : "");
      b.setAttribute("aria-pressed", String(k === filterPlatz));
    });
    seite.querySelectorAll("input[data-param]").forEach((r) => { r.value = part[r.dataset.param]; });
    renderPadFx();
    renderWerte();
    $("pw-rueckwaerts").setAttribute("aria-pressed", String(part.reverse));
    $("pw-solo").setAttribute("aria-pressed", String(soloPart === gewaehlt));
    $("pw-eigen-loeschen").disabled = !eigene.some((s) => s.id === part.sample);
  }
  let filterPlatz = 0, fxPlatz = 0;
  const fxKurzname = (art) => { const o = [...$("pw-fx").options].find((x) => x.value === art); return o ? o.textContent.replace(/\s*\(.*\)$/, "") : art; };
  function renderPadFx() {
    const part = aktPattern().parts[gewaehlt];
    const fx = part.padFx[fxPlatz];
    $("pw-padfx-titel").textContent = `Pad-Effekte: Part ${gewaehlt + 1}` + (padFxAktiv(part) ? " (" + part.padFx.filter((x) => x.art !== "aus").length + " an)" : "");
    $("pw-padfx-titel2").textContent = "Effekt " + (fxPlatz + 1);
    $("pw-padfx").value = fx.art;
    $("pw-padfx-zeit").value = fx.zeit;
    $("pw-padfx-zeit").disabled = !taktFx(fx.art);
    $("pw-padfx-menge").value = fx.menge;
    $("pw-padfx-mix").value = fx.mix;
    $("pw-padfx-menge-wert").textContent = Math.round(fx.menge * 100) + "%";
    $("pw-padfx-mix-wert").textContent = Math.round(fx.mix * 100) + "%" + (fx.mix >= 0.99 && ERSETZT_ORIGINAL.has(fx.art) ? " (nur Effekt)" : "");
    seite.querySelectorAll(".pw-xplatz").forEach((b) => {
      const k = Number(b.dataset.platz), x = part.padFx[k];
      b.textContent = (k + 1) + (x.art !== "aus" ? ": " + fxKurzname(x.art) : "");
      b.setAttribute("aria-pressed", String(k === fxPlatz));
    });
  }
  function renderWerte() {
    const part = aktPattern().parts[gewaehlt];
    const f = {
      level: (v) => Math.round(v * 100) + "%" + (v > 1.005 ? " übersteuert" : ""),
      pan: (v) => (Math.abs(v) < 0.03 ? "Mitte" : v < 0 ? "L " + Math.round(-v * 100) : "R " + Math.round(v * 100)),
      pitch: (v) => (v > 0 ? "+" : "") + v + " HT",
      start: (v) => Math.round(v * 100) + "%",
      decay: (v) => {
        if (v > 1.005) {
          const q = puffer.get(part.sample);
          const sek = q ? Math.min(q.duration * dehnFaktor(v), MAX_GEDEHNT_SEK) : 0;
          return `gedehnt ${String(dehnFaktor(v)).replace(".", ",")}×${q ? " (" + sek.toFixed(1).replace(".", ",") + " s)" : ""}`;
        }
        return v >= 0.99 ? "voll" : (0.04 + v * v * 3).toFixed(2) + " s";
      },
      send: (v) => (v >= 0.99 && ERSETZT_ORIGINAL.has(aktPattern().fx.art) ? "100% (nur Effekt)" : Math.round(v * 100) + "%"),
      cutoff: (v) => { const h = cutoffHz(v); return h >= 1000 ? (h / 1000).toFixed(1) + " kHz" : Math.round(h) + " Hz"; },
      reso: (v) => Math.round(v * 100) + "%"
    };
    f.cutoff2 = f.cutoff3 = f.cutoff;
    f.reso2 = f.reso3 = f.reso;
    seite.querySelectorAll("[data-wert]").forEach((el) => { el.textContent = f[el.dataset.wert](part[el.dataset.wert]); });
  }

  function renderFx() {
    const p = aktPattern();
    $("pw-fx").value = p.fx.art;
    $("pw-fx-zeit").value = p.fx.zeit;
    $("pw-fx-zeit").disabled = !taktFx(p.fx.art);
    $("pw-fx-menge").value = p.fx.menge;
    $("pw-fx-menge-wert").textContent = Math.round(p.fx.menge * 100) + "%";
    $("pw-laut").value = daten.laut;
    $("pw-laut-wert").textContent = Math.round(daten.laut * 100) + "%" + (daten.laut > 1.005 ? " übersteuert" : "");
    $("pw-dj").value = djFilter;
    $("pw-dj-wert").textContent = Math.abs(djFilter) < 0.02 ? "aus" : djFilter < 0 ? "dumpf " + Math.round(-djFilter * 100) : "dünn " + Math.round(djFilter * 100);
  }

  function renderSampleKnoepfe() {
    $("pw-mikro").setAttribute("aria-pressed", String(!!mikro));
    $("pw-mikro").textContent = mikro ? "■ Aufnahme stoppen" : "● Mikrofon (5 s)";
  }

  function renderAlles() {
    const frei = daten.frei;
    $("pw-sperre").hidden = frei;
    $("pw-geraet").hidden = !frei;
    if (!frei) {
      const genug = typeof fortschritt !== "undefined" && fortschritt.coins >= PREIS;
      $("pw-kaufen").disabled = !genug;
      $("pw-kaufen").textContent = genug ? `Freischalten (${PREIS} Coins)` : `Noch ${PREIS - (typeof fortschritt !== "undefined" ? fortschritt.coins : 0)} Coins bis zum Freischalten`;
      return;
    }
    renderTransport();
    renderPatterns();
    renderPads();
    renderSteps();
    renderPart();
    renderFx();
    renderSampleKnoepfe();
    renderLcd();
  }

  // ---------------------------------------------------------------- Sicherheitsfrage ohne Browser-Dialog
  // Erstes Tippen: Knopf zeigt „Wirklich? Nochmal tippen“. Zweites Tippen (innerhalb 4 s): Aktion.
  // (confirm() wird in manchen Vorschau-Fenstern und Apps blockiert, dann passierte vorher gar nichts.)
  // offene „Wirklich?“-Fragen zurücksetzen (sonst trifft das 2. Tippen ein anderes Pad/Pattern)
  function fragenAbbrechen() {
    seite.querySelectorAll('[data-fragt="1"]').forEach((knopf) => {
      clearTimeout(knopf._frageTimer);
      knopf.dataset.fragt = "";
      knopf.textContent = knopf.dataset.text;
      knopf.classList.remove("pw-frage");
    });
  }
  function sicherFragen(knopf, frage, aktion) {
    if (knopf.dataset.fragt === "1") {
      clearTimeout(knopf._frageTimer);
      knopf.dataset.fragt = "";
      knopf.textContent = knopf.dataset.text;
      knopf.classList.remove("pw-frage");
      aktion();
      return;
    }
    knopf.dataset.text = knopf.textContent;
    knopf.dataset.fragt = "1";
    knopf.textContent = "Wirklich? Nochmal tippen";
    knopf.classList.add("pw-frage");
    meldung(frage);
    knopf._frageTimer = setTimeout(() => {
      knopf.dataset.fragt = "";
      knopf.textContent = knopf.dataset.text;
      knopf.classList.remove("pw-frage");
    }, 4000);
  }

  // ganzen Beat (alle Steps im Pattern) löschen; Sounds und Einstellungen bleiben
  function beatLoeschen() {
    if (lauf.rec.phase !== "aus") aufnahmeEnde("");
    lauf.skip.clear();
    aktPattern().parts.forEach((part) => { part.steps = ".".repeat(MAX_STEPS); part.toene = ""; part.mute = false; });
    soloPart = null;
    try { localStorage.setItem(KEY, JSON.stringify(daten)); } catch (e) { /* speichern() versucht es nochmal */ }
    speichern();
    renderAlles();
    meldung(`Beat in Pattern ${daten.aktiv + 1} gelöscht. Du kannst neu anfangen.`);
  }

  // ---------------------------------------------------------------- Bedienung
  async function padDruck(k) {
    if (!(await audioBereit())) return;
    weckeAudio();
    const p = aktPattern();
    if (modus === "stumm") {
      p.parts[k].mute = !p.parts[k].mute;
      speichern();
      renderPads();
      renderLcd();
      return;
    }
    if (modus === "tasten") {
      const ton = k + 12 * oktave;
      letzterTon = ton;
      stimme(bus, p.parts[gewaehlt], ctx.currentTime + 0.003, 1, ton);
      padBlitz(k);
      if (aufnahmeAktiv()) aufnehmen(gewaehlt, ton);
      renderLcd();
      return;
    }
    stimme(bus, p.parts[k], ctx.currentTime + 0.003, 1, 0);
    padBlitz(k);
    if (aufnahmeAktiv()) aufnehmen(k, 0);
    if (k !== gewaehlt) {
      fragenAbbrechen();
      gewaehlt = k;
      renderPads();
      renderSteps();
      renderPart();
    }
    renderLcd();
  }

  $("pw-play").addEventListener("click", () => (lauf.spielt ? stopp() : start()));
  $("pw-rec").addEventListener("click", aufnahmeKnopf);
  seite.querySelectorAll(".pw-recmodus").forEach((b) => b.addEventListener("click", () => {
    daten.aufnahmeModus = b.dataset.auswahl;
    speichern();
    renderTransport();
    meldung(daten.aufnahmeModus === "ersetzen" ? "Ersetzen: Ein Pad verliert beim ersten Schlag seinen alten Rhythmus." : "Dazu spielen: Neue Schläge kommen zu den alten dazu.");
  }));
  seite.querySelectorAll(".pw-durch").forEach((b) => b.addEventListener("click", () => {
    daten.durchlaeufe = Number(b.dataset.auswahl);
    speichern();
    renderTransport();
  }));
  $("pw-metro").addEventListener("click", () => { lauf.metronom = !lauf.metronom; renderTransport(); });

  function setzeBpm(wert) {
    const p = aktPattern();
    p.bpm = Math.max(60, Math.min(200, Math.round(Number(wert) || p.bpm)));
    if (bus) fxBauen(bus, p.fx, p.bpm); // Echo-Abstand passt sich dem Tempo an
    speichern();
    renderTransport();
  }
  $("pw-bpm-minus").addEventListener("click", () => setzeBpm(aktPattern().bpm - 1));
  $("pw-bpm-plus").addEventListener("click", () => setzeBpm(aktPattern().bpm + 1));
  $("pw-bpm").addEventListener("change", (e) => setzeBpm(e.target.value));
  const taps = [];
  $("pw-tap").addEventListener("click", () => {
    const jetzt = performance.now();
    if (taps.length && jetzt - taps[taps.length - 1] > 2000) taps.length = 0;
    taps.push(jetzt);
    if (taps.length > 5) taps.shift();
    if (taps.length >= 3) {
      const abstaende = taps.slice(1).map((t, i) => t - taps[i]);
      setzeBpm(60000 / (abstaende.reduce((a, b) => a + b, 0) / abstaende.length));
      meldung(`Tap: ${aktPattern().bpm} BPM`);
    } else {
      meldung("Weiter im Takt tippen …");
    }
  });
  $("pw-swing").addEventListener("input", (e) => { aktPattern().swing = Number(e.target.value); speichern(); renderLcd(); });

  seite.querySelectorAll(".pw-modus").forEach((b) => b.addEventListener("click", () => {
    modus = b.dataset.modus;
    renderPads();
    renderLcd();
    if (modus === "tasten") meldung(`Tasten: Pads spielen „${sampleName(aktPattern().parts[gewaehlt].sample)}“ in 16 Tönen.`);
    if (modus === "stumm") meldung("Stumm: Pad antippen = Part aus/an.");
  }));
  $("pw-okt-minus").addEventListener("click", () => { oktave = Math.max(-2, oktave - 1); renderPads(); });
  $("pw-okt-plus").addEventListener("click", () => { oktave = Math.min(1, oktave + 1); renderPads(); });

// Beim Loslassen des Länge-Reglers das gedehnte Sample schon mal ausrechnen und vorspielen
  seite.querySelector('input[data-param="decay"]').addEventListener("change", () => {
    const part = aktPattern().parts[gewaehlt];
    if (part.decay <= 1.005 || !ctx || !soundsFertig) return;
    meldung("Sound wird gedehnt …");
    setTimeout(() => {
      gedehnterPuffer(pufferId(part), part.reverse, dehnFaktor(part.decay));
      meldung(`Gedehnt auf ${String(dehnFaktor(part.decay)).replace(".", ",")}× (Tonhöhe bleibt gleich).`);
      if (!lauf.spielt) { weckeAudio(); stimme(bus, part, ctx.currentTime + 0.02, 1, 0); }
    }, 20);
  });
  seite.querySelectorAll("input[data-param]").forEach((r) => r.addEventListener("input", () => {
    aktPattern().parts[gewaehlt][r.dataset.param] = Number(r.value);
    speichern();
    renderWerte();
  }));
  $("pw-sample").addEventListener("change", (e) => {
    const part = aktPattern().parts[gewaehlt];
    part.sample = e.target.value;
    speichern();
    renderAlles();
    if (ctx && soundsFertig) {
      const s = EINGEBAUT.find((x) => x.id === part.sample);
      const anspielen = () => { weckeAudio(); stimme(bus, part, ctx.currentTime + 0.01, 1, 0); };
      if (s && s.paket && !puffer.has(s.id)) soundBauen(s).then(anspielen, () => meldung("Dieser Sound ließ sich nicht bauen."));
      else anspielen();
    }
  });
  function akkordGeaendert(e) {
    const part = aktPattern().parts[gewaehlt];
    const s = EINGEBAUT.find((x) => x.id === part.sample);
    const orig = originalTeile(s);
    let ton = $("pw-akkord-ton").value;
    const art = $("pw-akkord-art").value;
    // Art geändert, Grundton steht noch auf "Original": Grundton des Originals nehmen (Cmaj7 -> C)
    if (ton === "" && e && e.target === $("pw-akkord-art")) ton = String(orig.ton);
    // genau das Original gewählt: dann den echten Original-Sound nehmen
    part.akkord = ton === "" || (Number(ton) === orig.ton && art === orig.art) ? "" : ton + "/" + art;
    speichern();
    renderAlles();
    if (!ctx || !soundsFertig) return;
    const anspielen = () => { weckeAudio(); stimme(bus, part, ctx.currentTime + 0.01, 1, 0); };
    const pid = pufferId(part);
    if (pid !== part.sample && !puffer.has(pid)) akkordPufferBauen(pid).then(() => { anspielen(); setTimeout(dehnenVorbereiten, 0); }, () => meldung("Dieser Akkord ließ sich nicht bauen."));
    else { anspielen(); setTimeout(dehnenVorbereiten, 0); }
    if (part.akkord) meldung("Akkord: " + akkordName(part.akkord));
  }
  $("pw-akkord-ton").addEventListener("change", akkordGeaendert);
  $("pw-akkord-art").addEventListener("change", akkordGeaendert);
  $("pw-gruppe").addEventListener("change", (e) => { aktPattern().parts[gewaehlt].gruppe = e.target.value; speichern(); });
  $("pw-filter").addEventListener("change", (e) => {
    aktPattern().parts[gewaehlt]["filter" + (filterPlatz === 0 ? "" : filterPlatz + 1)] = e.target.value;
    speichern();
    renderPart();
  });
  seite.querySelectorAll(".pw-fplatz").forEach((b) => b.addEventListener("click", () => { filterPlatz = Number(b.dataset.platz); renderPart(); }));
  // Pad-Effekte
  const optGruppe = (sel, titel, liste) => {
    const g = document.createElement("optgroup");
    g.label = titel;
    liste.forEach((x) => { const o = document.createElement("option"); o.value = x.id; o.textContent = x.name; g.appendChild(o); });
    sel.appendChild(g);
  };
  optGruppe($("pw-fx"), "Hip-Hop", PAKET_FX.filter((x) => x.gruppe === "hiphop"));
  optGruppe($("pw-fx"), "Hard Techno", PAKET_FX.filter((x) => x.gruppe === "techno"));
  optGruppe($("pw-filter"), "Hip-Hop", PAKET_FILTER.filter((x) => x.gruppe === "hiphop"));
  optGruppe($("pw-filter"), "Hard Techno", PAKET_FILTER.filter((x) => x.gruppe === "techno"));
  $("pw-padfx").innerHTML = $("pw-fx").innerHTML;
  $("pw-padfx-zeit").innerHTML = $("pw-fx-zeit").innerHTML;
  const padFxJetzt = () => aktPattern().parts[gewaehlt].padFx[fxPlatz];
  const padFxAnspielen = async () => {
    if (lauf.spielt || !(await audioBereit())) return;
    weckeAudio();
    stimme(bus, aktPattern().parts[gewaehlt], ctx.currentTime + 0.01, 1, 0);
    padBlitz(gewaehlt);
  };
  seite.querySelectorAll(".pw-xplatz").forEach((b) => b.addEventListener("click", () => { fxPlatz = Number(b.dataset.platz); renderPadFx(); }));
  $("pw-padfx").addEventListener("change", (e) => { padFxJetzt().art = e.target.value; speichern(); renderPadFx(); padFxAnspielen(); });
  $("pw-padfx-zeit").addEventListener("change", (e) => { padFxJetzt().zeit = e.target.value; speichern(); });
  $("pw-padfx-menge").addEventListener("input", (e) => { padFxJetzt().menge = Number(e.target.value); speichern(); renderPadFx(); });
  $("pw-padfx-mix").addEventListener("input", (e) => { padFxJetzt().mix = Number(e.target.value); speichern(); renderPadFx(); });
  $("pw-padfx-anhoeren").addEventListener("click", () => { if (lauf.spielt) return; padFxAnspielen(); });
  $("pw-padfx-leeren").addEventListener("click", () => { aktPattern().parts[gewaehlt].padFx[fxPlatz] = neuerPadFx(); speichern(); renderPadFx(); });
  $("pw-padfx-alle").addEventListener("click", () => { const part = aktPattern().parts[gewaehlt]; part.padFx = part.padFx.map(() => neuerPadFx()); speichern(); renderPadFx(); });
  $("pw-anhoeren").addEventListener("click", async () => {
    if (!(await audioBereit())) return;
    weckeAudio();
    stimme(bus, aktPattern().parts[gewaehlt], ctx.currentTime + 0.01, 1, 0);
    padBlitz(gewaehlt);
  });
  $("pw-rueckwaerts").addEventListener("click", () => {
    const part = aktPattern().parts[gewaehlt];
    part.reverse = !part.reverse;
    speichern();
    renderPart();
  });
  $("pw-solo").addEventListener("click", () => {
    soloPart = soloPart === gewaehlt ? null : gewaehlt;
    renderPart();
    renderPads();
    renderLcd();
  });
  $("pw-part-leeren").addEventListener("click", () => {
    const part = aktPattern().parts[gewaehlt];
    part.steps = ".".repeat(MAX_STEPS);
    part.toene = "";
    speichern();
    renderSteps();
    renderPads();
    meldung(`Steps von Pad ${gewaehlt + 1} gelöscht.`);
  });

  $("pw-pad-loeschen").addEventListener("click", (e) => sicherFragen(e.currentTarget, `Pad ${gewaehlt + 1} komplett löschen? Dann nochmal tippen.`, () => {
    aktPattern().parts[gewaehlt] = Object.assign(neuerPart(gewaehlt), { sample: "", gruppe: "" });
    if (soloPart === gewaehlt) soloPart = null;
    speichern();
    renderAlles();
    meldung(`Pad ${gewaehlt + 1} ist jetzt leer. Unter „Sample“ kannst du einen neuen Sound draufpacken.`);
  }));

  $("pw-fx").addEventListener("change", (e) => { const p = aktPattern(); p.fx.art = e.target.value; if (bus) fxBauen(bus, p.fx, p.bpm); speichern(); renderFx(); });
  $("pw-fx-zeit").addEventListener("change", (e) => { const p = aktPattern(); p.fx.zeit = e.target.value; if (bus) fxBauen(bus, p.fx, p.bpm); speichern(); });
  $("pw-fx-menge").addEventListener("change", (e) => { const p = aktPattern(); p.fx.menge = Number(e.target.value); if (bus) fxBauen(bus, p.fx, p.bpm); speichern(); renderFx(); });
  $("pw-fx-menge").addEventListener("input", (e) => { $("pw-fx-menge-wert").textContent = Math.round(Number(e.target.value) * 100) + "%"; });
  $("pw-dj").addEventListener("input", (e) => { djFilterSetzen(Number(e.target.value)); renderFx(); });
  $("pw-dj").addEventListener("dblclick", () => { djFilterSetzen(0); renderFx(); });
  $("pw-laut").addEventListener("input", (e) => {
    daten.laut = Number(e.target.value);
    if (bus) masterSetzen(bus, false);
    speichern();
    renderFx();
  });

  $("pw-mikro").addEventListener("click", mikroUmschalten);
  $("pw-datei-knopf").addEventListener("click", () => $("pw-datei").click());
  $("pw-datei").addEventListener("change", (e) => { dateiLaden(e.target.files[0]); e.target.value = ""; });
  $("pw-eigen-loeschen").addEventListener("click", (e) => {
    const s = eigene.find((x) => x.id === aktPattern().parts[gewaehlt].sample);
    if (s) sicherFragen(e.currentTarget, `Eigenes Sample „${s.name}“ löschen? Dann nochmal tippen.`, eigenesLoeschen);
  });
  $("pw-beat-loeschen").addEventListener("click", (e) => sicherFragen(e.currentTarget, "Ganzen Beat in diesem Pattern löschen? Dann nochmal tippen.", beatLoeschen));

  $("pw-name").addEventListener("input", (e) => { aktPattern().name = e.target.value.slice(0, 12) || "Ohne Name"; speichern(); renderLcd(); });
  $("pw-name").addEventListener("change", () => renderPatterns());
  $("pw-kopieren").addEventListener("click", () => {
    const ziel = Number($("pw-kopie-ziel").value);
    if (!Number.isInteger(ziel)) return;
    sicherFragen($("pw-kopieren"), `Pattern ${ziel + 1} wird überschrieben. Dann nochmal tippen.`, () => kopieren(ziel));
  });
  $("pw-kopie-ziel").addEventListener("change", fragenAbbrechen);
  function kopieren(ziel) {
    daten.pattern[ziel] = normPattern(JSON.parse(JSON.stringify(aktPattern())));
    speichern();
    renderPatterns();
    meldung(`Kopiert nach Pattern ${ziel + 1}.`);
  }
  $("pw-pattern-leeren").addEventListener("click", (e) => sicherFragen(e.currentTarget, "Alle Steps in diesem Pattern löschen? Dann nochmal tippen.", beatLoeschen));
  $("pw-demos").addEventListener("click", (e) => sicherFragen(e.currentTarget, "Pattern 1 bis 4 auf die Demo-Beats zurücksetzen? Dann nochmal tippen.", () => {
    demos().forEach((p, i) => { daten.pattern[i] = p; });
    if (bus) fxBauen(bus, aktPattern().fx, aktPattern().bpm);
    speichern();
    renderAlles();
    meldung("Demos 1–4 sind zurück.");
  }));
  $("pw-wav").addEventListener("click", exportieren);

  $("pw-kaufen").addEventListener("click", async () => {
    if (daten.frei || typeof fortschritt === "undefined" || fortschritt.coins < PREIS) return;
    fortschritt.coins -= PREIS;
    speichereFortschritt();
    if (typeof zeigeCoins === "function") zeigeCoins();
    daten.frei = true;
    try { localStorage.setItem(KEY, JSON.stringify(daten)); } catch (e) { /* trotzdem weiter */ }
    spieleInfo();
    renderAlles();
    await audioBereit();
    renderAlles();
    meldung(`Freigeschaltet! Du hast noch ${fortschritt.coins} Coins. Drück Start.`);
  });

  // Tastatur am PC
  document.addEventListener("keydown", (e) => {
    if (seite.hidden || !daten.frei || e.ctrlKey || e.metaKey || e.altKey) return;
    const ziel = e.target;
    if (ziel && (ziel.tagName === "SELECT" || ziel.tagName === "TEXTAREA" || (ziel.tagName === "INPUT" && ziel.type !== "range"))) return;
    if (e.key === " ") {
      if (ziel && ziel.tagName === "BUTTON") return; // Leertaste drückt dann den Knopf
      e.preventDefault();
      lauf.spielt ? stopp() : start();
      return;
    }
    if (e.repeat) return;
    const taste = e.key.toLowerCase() === "z" ? "y" : e.key.toLowerCase();
    const k = TASTEN.indexOf(taste);
    if (k >= 0) { e.preventDefault(); padDruck(k); }
  });

  // ---------------------------------------------------------------- Öffnen und Schließen
  function oeffnen() {
    oeffneExtra("sampler-screen"); // versteckt alles andere und merkt sich, wo man war
    seite.hidden = false;
    renderAlles();
    window.scrollTo(0, 0);
    if (daten.frei) audioBereit().then(renderAlles);
  }
  spieleKnopf.addEventListener("click", oeffnen);
  $("pw-zurueck").addEventListener("click", () => { if (typeof oeffneSpiele === "function") oeffneSpiele(); });

  // Wird ein anderer Bildschirm geöffnet (Shop, Spiele, Glücksrad …), den Sampler schließen
  const altOeffne = oeffneExtra;
  oeffneExtra = function (id) {
    if (id !== "sampler-screen" && !seite.hidden) {
      seite.hidden = true;
      // damit „Zurück“ danach nicht auf der Aufgabe landet, sondern dort, wo man vor dem Sampler war
      const spiele = document.getElementById("spiele-screen");
      if (spiele) spiele.hidden = false;
    }
    return altOeffne(id);
  };
  const altSchliesse = schliesseExtra;
  schliesseExtra = function () {
    seite.hidden = true;
    return altSchliesse();
  };

  new MutationObserver(() => {
    if (seite.hidden) {
      if (lauf.spielt) stopp();
      if (mikro) mikro.stopp();
    }
  }).observe(seite, { attributes: true, attributeFilter: ["hidden"] });
  new MutationObserver(() => { if (!$("spiele-screen").hidden) spieleInfo(); })
    .observe($("spiele-screen"), { attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("visibilitychange", () => { if (document.hidden && lauf.spielt) stopp(); });

  spieleInfo();
  window.padWerk = { daten: () => daten, alsWav, spieleSchritt, normPattern, demos }; // für Tests
})();

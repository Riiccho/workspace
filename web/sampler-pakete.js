// Sound-Pakete für das Pad-Werk: 70 Hip-Hop- und 70 Hard-Techno-Sounds.
// Alle Sounds werden im Browser selbst erzeugt (Klangsynthese mit Oszillatoren, Rauschen, Filtern),
// es sind keine fremden Aufnahmen dabei. Namen mit „-Stil“ sind Nachbauten im Stil bekannter Geräte.
// sampler.js ruft window.padWerkPakete(werkzeuge) auf und hängt die Liste an seine Sounds an.
// Die Pakete werden erst gebaut, wenn sie gebraucht werden (schneller Start auf dem Handy).
window.padWerkPakete = function (w) {
  "use strict";
  const { osz, huelle, rauschen, filt, saett, lfo, hz, akkord } = w;
  const liste = [];
  // akkord = Noten des Original-Akkords: dann kann man im Pad-Werk einen anderen Akkord wählen (bau bekommt die Noten)
  const neu = (paket, id, name, art, dauer, bau, akkord) => liste.push({ id: (paket === "hiphop" ? "hh-" : "ht-") + id, name, art, dauer, paket, bau, ...(akkord ? { akkord } : {}) });

  // ------------------------------------------------------------------ Bausteine
  function gain(c, wert, ziel) {
    const g = c.createGain();
    g.gain.value = wert;
    g.connect(ziel);
    return g;
  }
  // Bitcrusher: wenige Lautstärke-Stufen = körniger Lo-Fi-Klang
  function crush(c, stufen, ziel) {
    const s = c.createWaveShaper();
    const k = new Float32Array(1024);
    // Stufen auf einer gestauchten Kurve: leise Teile (der Ausklang) bleiben hörbar, klingen aber körnig
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; k[i] = Math.sign(x) * Math.pow(Math.round(Math.sqrt(Math.abs(x)) * stufen) / stufen, 2); }
    s.curve = k;
    s.connect(ziel);
    return s;
  }
  // Hall: Faltung mit selbst erzeugtem, abklingendem Rauschen
  function hall(c, ziel, sek, menge) {
    const len = Math.ceil(c.sampleRate * sek);
    const b = c.createBuffer(1, len, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const conv = c.createConvolver();
    conv.buffer = b;
    conv.connect(gain(c, menge, ziel));
    return conv;
  }
  // ein Eingang, mehrere Ausgänge
  function verteiler(c, ...ziele) {
    const g = c.createGain();
    ziele.forEach((z) => g.connect(z));
    return g;
  }
  // gleichbleibende "Zufalls"-Zahlen, damit ein Sound immer gleich klingt
  function zufall(start) {
    let s = start;
    return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  }
  function kurve(c, param, werte, t, dauer) {
    param.setValueCurveAtTime(Float32Array.from(werte), t, dauer);
  }

  // Bassdrum: Sinus mit fallender Tonhöhe, optional Klick, Verzerrung und "Rumble" (verhallter Nachklang)
  function kick(c, d, o, t = 0) {
    const ziel = o.drive ? saett(c, o.drive, d) : d;
    const welle = o.welle || "sine";
    const k = osz(c, welle, o.f0, huelle(c, ziel, t, o.laut || 1, o.lang, 0.002), t, o.lang + 0.05);
    k.frequency.exponentialRampToValueAtTime(o.f1, t + o.fall);
    if (o.klick) rauschen(c, filt(c, "highpass", o.klickF || 2500, 0.7, huelle(c, d, t, o.klick, 0.012, 0.001)), t, 0.04);
    if (o.rumble) {
      const lp = filt(c, "lowpass", o.rumbleF || 160, 0.9, saett(c, 4, gain(c, o.rumble, d)));
      const h = hall(c, lp, o.rumbleLang || 0.6, 1);
      const r = osz(c, "sine", o.f0, huelle(c, h, t, 1, 0.2, 0.002), t, 0.3);
      r.frequency.exponentialRampToValueAtTime(o.f1, t + o.fall);
    }
  }
  // Snare: Ton-Anteil + Rauschen
  function snare(c, d, o, t = 0) {
    const ziel = o.drive ? saett(c, o.drive, d) : d;
    const k = osz(c, "triangle", o.ton || 190, huelle(c, ziel, t, o.tonLaut || 0.6, o.tonLang || 0.12), t, (o.tonLang || 0.12) + 0.08);
    k.frequency.exponentialRampToValueAtTime(o.tonEnde || 150, t + 0.1);
    rauschen(c, filt(c, "highpass", o.hp || 1300, 0.7, huelle(c, ziel, t, o.rauschLaut || 0.7, o.lang || 0.22)), t, (o.lang || 0.22) + 0.08);
  }
  // Klatschen: mehrere kurze Rauschstöße und ein Ausklang
  function clap(c, d, o, t = 0) {
    const ziel = o.drive ? saett(c, o.drive, d) : d;
    const schlaege = o.schlaege || [0, 0.012, 0.024];
    schlaege.forEach((v) => rauschen(c, filt(c, "bandpass", o.f || 1200, o.q || 1.2, huelle(c, ziel, t + v, 0.8, 0.02, 0.001)), t + v, 0.03));
    const ende = t + schlaege[schlaege.length - 1] + 0.01;
    rauschen(c, filt(c, "bandpass", (o.f || 1200) * 0.92, 1, huelle(c, ziel, ende, 0.9, o.lang || 0.22, 0.001)), ende, (o.lang || 0.22) + 0.08);
  }
  // Hi-Hat: metallische Rechteck-Töne + etwas Rauschen
  function hat(c, d, o, t = 0) {
    const ziel = o.drive ? saett(c, o.drive, d) : d;
    const env = huelle(c, ziel, t, o.laut || 0.8, o.lang, o.angriff || 0.001);
    const bp = filt(c, "bandpass", o.bp || 10000, 0.8, filt(c, "highpass", o.hp || 7000, 0.7, env));
    const summe = gain(c, 0.3, bp);
    const faktor = o.faktor || 1.5;
    [205.3, 304.4, 369.6, 522.7, 540, 800].forEach((f) => osz(c, "square", f * faktor, summe, t, o.lang + 0.05));
    if (o.rausch) rauschen(c, filt(c, "highpass", o.hp || 7000, 0.7, huelle(c, ziel, t, o.rausch, o.lang, 0.001)), t, o.lang + 0.05);
  }
  // Becken/Ride: Glocken-Teiltöne + Rauschen
  function ride(c, d, o) {
    const ziel = o.drive ? saett(c, o.drive, d) : d;
    hat(c, ziel, { hp: o.hp || 5000, bp: o.bp || 7000, lang: o.lang, laut: 0.5, faktor: o.faktor || 2.2 });
    [o.glocke || 3200, (o.glocke || 3200) * 1.47, (o.glocke || 3200) * 2.09].forEach((f, i) =>
      osz(c, "sine", f, huelle(c, ziel, 0, 0.12 / (i + 1), o.lang * 0.8, 0.001), 0, o.lang));
    rauschen(c, filt(c, "highpass", o.hp || 5000, 0.7, huelle(c, ziel, 0, o.rausch || 0.25, o.lang, 0.001)), 0, o.lang + 0.05);
  }
  // Ton-Schlag (Bongo, Tom, Holz …)
  function schlag(c, d, o, t = 0) {
    const ziel = o.drive ? saett(c, o.drive, d) : d;
    const env = huelle(c, o.bp ? filt(c, "bandpass", o.bp, o.q || 3, ziel) : ziel, t, o.laut || 0.9, o.lang, 0.001);
    const k = osz(c, o.welle || "sine", o.f, env, t, o.lang + 0.05);
    if (o.fEnde) k.frequency.exponentialRampToValueAtTime(o.fEnde, t + (o.fall || o.lang * 0.6));
    if (o.rausch) rauschen(c, filt(c, "bandpass", o.rauschF || o.f * 2, 1, huelle(c, ziel, t, o.rausch, 0.02, 0.001)), t, 0.04);
  }
  // Glocke aus nicht-harmonischen Teiltönen (Metall, Amboss, Triangel)
  function glocke(c, d, teile, lang, laut = 0.5, t = 0) {
    teile.forEach((f, i) => osz(c, "sine", f, huelle(c, d, t, laut / (1 + i * 0.6), lang / (1 + i * 0.5), 0.001), t, lang + 0.05));
  }
  // Bass: ein Ton mit Filter, optional Gleiten und Verzerrung
  function bass(c, d, o) {
    const ziel = o.drive ? saett(c, o.drive, d) : d;
    const env = huelle(c, ziel, 0, o.laut || 0.8, o.lang, o.angriff || 0.004);
    const f = filt(c, "lowpass", o.cut || 1200, o.q || 1, env);
    if (o.cutEnde) f.frequency.exponentialRampToValueAtTime(o.cutEnde, o.cutZeit || o.lang * 0.6);
    const wellen = o.wellen || [["sawtooth", 1, 1]];
    wellen.forEach(([typ, mal, laut]) => {
      const k = osz(c, typ, hz(o.note) * mal * (o.glide ? Math.pow(2, o.glide / 12) : 1), gain(c, laut, f), 0, o.lang + 0.05);
      if (o.glide) k.frequency.exponentialRampToValueAtTime(hz(o.note) * mal, o.glideZeit || 0.1);
    });
    return f;
  }
  // E-Piano im Rhodes-Stil: Sinus + kurzer Oberton + "Tine"-Klick, mit Tremolo
  function epiano(c, d, noten, lang, laut = 0.2) {
    const trem = gain(c, 1, d);
    lfo(c, 4.5, 0.22, trem.gain, lang + 0.1);
    noten.forEach((m, k) => {
      const t = k * 0.008;
      osz(c, "sine", hz(m), huelle(c, trem, t, laut, lang, 0.004), t, lang + 0.05);
      osz(c, "sine", hz(m) * 2, huelle(c, trem, t, laut * 0.35, lang * 0.3, 0.002), t, lang * 0.4);
      osz(c, "sine", hz(m) * 7, huelle(c, trem, t, laut * 0.06, 0.05, 0.001), t, 0.08);
    });
  }
  // Vokal "Aah": Sägezahn durch drei Formant-Filter
  function formant(c, ziel, formanten) {
    const ein = c.createGain();
    formanten.forEach(([f, q, l]) => ein.connect(filt(c, "bandpass", f, q, gain(c, l, ziel))));
    return ein;
  }
  // Scratch: eine Vokal-Stimme, deren "Plattengeschwindigkeit" der Kurve folgt
  function scratch(c, d, tempo, gesamt) {
    const dauer = gesamt * 0.88; // Rest bleibt still, damit nichts abgeschnitten klingt
    const n = 64;
    const werte = Array.from({ length: n }, (_, i) => Math.max(0.001, tempo(i / (n - 1))));
    const amp = c.createGain();
    amp.connect(d);
    kurve(c, amp.gain, werte.map((v) => Math.min(1, v * 1.3)), 0, dauer);
    const filter = [[730, 6, 1], [1090, 8, 0.6], [2440, 10, 0.3]].map(([f, q, l]) => {
      const x = filt(c, "bandpass", f, q, gain(c, l, amp));
      kurve(c, x.frequency, werte.map((v) => Math.max(40, f * v)), 0, dauer);
      return x;
    });
    const ein = verteiler(c, ...filter);
    [1, 1.01].forEach((v) => {
      // eigener Oszillator ohne festen Startwert, sonst lehnt der Browser die Kurve ab
      const k = c.createOscillator();
      k.type = "sawtooth";
      kurve(c, k.frequency, werte.map((x) => Math.max(1, 180 * v * x)), 0, dauer);
      k.connect(ein);
      k.start(0);
      k.stop(dauer);
    });
    rauschen(c, filt(c, "bandpass", 2500, 1, gain(c, 0.15, amp)), 0, dauer);
  }
  // Vinyl-Knistern: zufällige kurze Knackser
  function knistern(c, d, dauer, dichte, laut, start = 7) {
    const z = zufall(start);
    const b = c.createBuffer(1, Math.ceil(c.sampleRate * dauer), c.sampleRate);
    const x = b.getChannelData(0);
    for (let i = 0; i < x.length; i++) {
      x[i] = (Math.random() * 2 - 1) * 0.04;
      if (z() < dichte / c.sampleRate) { const h = (z() * 2 - 1) * laut; for (let j = 0; j < 30 && i + j < x.length; j++) x[i + j] += h * Math.exp(-j / 6); }
    }
    const blende = Math.round(c.sampleRate * Math.min(0.2, dauer / 4)); // weich ein und aus
    for (let i = 0; i < blende; i++) { x[i] *= i / blende; x[x.length - 1 - i] *= i / blende; }
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(filt(c, "bandpass", 3000, 0.5, d));
    s.start(0);
  }

  // ================================================================== HIP-HOP (70)
  const H = (id, name, art, dauer, bau, akkord) => neu("hiphop", id, name, art, dauer, bau, akkord);
  // Kicks
  H("kick-dumpf", "Kick dumpf", "drum", 0.5, (c, d) => kick(c, d, { f0: 120, f1: 48, fall: 0.1, lang: 0.45, klick: 0.15, klickF: 1500 }));
  H("kick-knack", "Kick knackig", "drum", 0.35, (c, d) => kick(c, d, { f0: 180, f1: 52, fall: 0.06, lang: 0.3, klick: 0.5, klickF: 3500, drive: 1.5 }));
  H("kick-staub", "Kick staubig", "drum", 0.5, (c, d) => { kick(c, filt(c, "lowpass", 2500, 0.7, d), { f0: 140, f1: 50, fall: 0.08, lang: 0.4, klick: 0.3 }); knistern(c, gain(c, 0.5, d), 0.5, 40, 0.3); });
  H("kick-tief", "Kick tief", "drum", 0.75, (c, d) => kick(c, d, { f0: 100, f1: 38, fall: 0.15, lang: 0.7 }));
  H("kick-kurz", "Kick kurz", "drum", 0.2, (c, d) => kick(c, d, { f0: 160, f1: 60, fall: 0.04, lang: 0.15, klick: 0.4 }));
  H("808-lang", "808-Kick lang", "drum", 2, (c, d) => kick(c, d, { f0: 110, f1: 42, fall: 0.2, lang: 1.8, drive: 1.4 }));
  H("808-verzerrt", "808-Kick verzerrt", "drum", 1.4, (c, d) => kick(c, d, { f0: 120, f1: 44, fall: 0.18, lang: 1.2, drive: 5 }));
  H("kick-trap", "Kick Trap", "drum", 0.65, (c, d) => kick(c, d, { f0: 200, f1: 50, fall: 0.05, lang: 0.6, klick: 0.6, klickF: 4000, drive: 2 }));
  H("kick-weich", "Kick weich", "drum", 0.45, (c, d) => kick(c, filt(c, "lowpass", 400, 0.7, d), { welle: "triangle", f0: 130, f1: 55, fall: 0.09, lang: 0.4 }));
  H("kick-lofi", "Kick Lo-Fi", "drum", 0.45, (c, d) => kick(c, crush(c, 10, filt(c, "lowpass", 1800, 0.7, d)), { f0: 150, f1: 50, fall: 0.07, lang: 0.4, klick: 0.3 }));
  // Snares und Claps
  H("snare-bb", "Snare Boom-Bap", "drum", 0.3, (c, d) => snare(c, filt(c, "lowpass", 6000, 0.7, d), { ton: 185, tonEnde: 150, tonLang: 0.1, hp: 1500, lang: 0.2 }));
  H("snare-knall", "Snare knallig", "drum", 0.35, (c, d) => snare(c, d, { ton: 220, tonEnde: 170, hp: 1800, lang: 0.25, rauschLaut: 0.9, drive: 2 }));
  H("snare-lofi", "Snare Lo-Fi", "drum", 0.3, (c, d) => snare(c, crush(c, 8, filt(c, "lowpass", 3500, 0.7, d)), { ton: 200, tonEnde: 160, hp: 1200, lang: 0.2 }));
  H("snare-trap", "Snare Trap", "drum", 0.3, (c, d) => { snare(c, d, { ton: 240, tonEnde: 200, tonLang: 0.08, hp: 2500, lang: 0.15 }); clap(c, gain(c, 0.6, d), { f: 1600, lang: 0.15 }); });
  H("snare-hoch", "Snare hoch", "drum", 0.22, (c, d) => snare(c, d, { ton: 330, tonEnde: 280, tonLang: 0.08, hp: 3000, lang: 0.14 }));
  H("snare-tief", "Snare tief", "drum", 0.4, (c, d) => snare(c, d, { ton: 150, tonEnde: 110, tonLang: 0.18, hp: 900, lang: 0.3 }));
  H("snare-hall", "Snare mit Hall", "drum", 1.4, (c, d) => snare(c, verteiler(c, d, hall(c, d, 1.2, 0.5)), { ton: 200, tonEnde: 160, hp: 1500, lang: 0.2 }));
  H("snare-rim", "Snare Rim", "drum", 0.15, (c, d) => { schlag(c, d, { welle: "triangle", f: 420, fEnde: 380, lang: 0.06, laut: 0.7 }); schlag(c, d, { welle: "triangle", f: 1700, bp: 1700, q: 3, lang: 0.04, laut: 0.6, rausch: 0.4, rauschF: 3000 }); });
  H("clap-trap", "Clap Trap", "drum", 0.3, (c, d) => clap(c, d, { schlaege: [0, 0.008, 0.016, 0.026], f: 1500, lang: 0.18 }));
  H("clap-dick", "Clap dick", "drum", 0.4, (c, d) => { clap(c, d, { f: 900, lang: 0.28, drive: 2 }); clap(c, gain(c, 0.6, d), { f: 1900, lang: 0.2 }); });
  H("clap-lofi", "Clap Lo-Fi", "drum", 0.35, (c, d) => clap(c, crush(c, 8, filt(c, "lowpass", 3000, 0.7, d)), { f: 1200, lang: 0.22 }));
  H("snap-hall", "Snap mit Hall", "perc", 1, (c, d) => { const z = verteiler(c, d, hall(c, d, 0.9, 0.5)); rauschen(c, filt(c, "bandpass", 2500, 4, huelle(c, z, 0, 0.9, 0.03, 0.001)), 0, 0.05); schlag(c, z, { f: 1800, lang: 0.03, laut: 0.4 }); });
  // Hi-Hats
  H("hat-staub", "Hi-Hat staubig", "becken", 0.1, (c, d) => hat(c, filt(c, "lowpass", 9000, 0.7, d), { hp: 6000, lang: 0.05, rausch: 0.3 }));
  H("hat-hell", "Hi-Hat hell", "becken", 0.08, (c, d) => hat(c, d, { hp: 9000, bp: 12000, lang: 0.04 }));
  H("hat-trap", "Hi-Hat Trap (für Rolls)", "becken", 0.06, (c, d) => hat(c, d, { hp: 8000, lang: 0.025, laut: 0.9, rausch: 0.3 }));
  H("hat-offen-kurz", "Hi-Hat offen kurz", "becken", 0.3, (c, d) => hat(c, d, { lang: 0.22, rausch: 0.2 }));
  H("hat-offen-lang", "Hi-Hat offen lang", "becken", 0.8, (c, d) => hat(c, d, { lang: 0.7, rausch: 0.2 }));
  H("hat-lofi", "Hi-Hat Lo-Fi", "becken", 0.12, (c, d) => hat(c, crush(c, 6, d), { hp: 6500, lang: 0.08, rausch: 0.3 }));
  H("ride", "Ride", "becken", 1.6, (c, d) => ride(c, d, { lang: 1.5 }));
  H("shaker-lofi", "Shaker Lo-Fi", "becken", 0.16, (c, d) => rauschen(c, filt(c, "bandpass", 5000, 1, filt(c, "lowpass", 7000, 0.7, huelle(c, d, 0, 0.6, 0.1, 0.02))), 0, 0.15));
  // Percussion
  H("rim-holz", "Rim Holz", "perc", 0.08, (c, d) => schlag(c, d, { welle: "triangle", f: 1200, bp: 1200, q: 5, lang: 0.04, rausch: 0.3 }));
  H("tamburin-schuettel", "Tamburin geschüttelt", "perc", 0.45, (c, d) => { [0, 0.06, 0.12, 0.2, 0.27].forEach((t, i) => hat(c, d, { hp: 7000, bp: 9000, lang: 0.08, laut: i === 0 ? 0.9 : 0.5, faktor: 2.1, rausch: 0.5 }, t)); });
  H("djembe-schlag", "Djembe Schlag", "perc", 0.25, (c, d) => schlag(c, d, { f: 380, fEnde: 300, fall: 0.05, lang: 0.18, rausch: 0.7, rauschF: 2500 }));
  H("djembe-tief", "Djembe tief", "perc", 0.4, (c, d) => schlag(c, d, { f: 110, fEnde: 80, fall: 0.15, lang: 0.32, rausch: 0.3, rauschF: 500 }));
  H("cowbell-trap", "Kuhglocke Trap", "perc", 0.55, (c, d) => { const f = filt(c, "bandpass", 1000, 2, huelle(c, d, 0, 0.7, 0.5, 0.001)); osz(c, "square", 560, f, 0, 0.55); osz(c, "square", 840, f, 0, 0.55); });
  H("holz-klopf", "Holz-Klopfen", "perc", 0.18, (c, d) => [0, 0.07].forEach((t) => schlag(c, d, { welle: "triangle", f: 950, bp: 1000, q: 8, lang: 0.05, laut: 0.7 }, t)));
  H("gloeckchen", "Glöckchen", "perc", 0.5, (c, d) => [0, 0.05, 0.09, 0.16, 0.22].forEach((t, i) => glocke(c, d, [6200 + i * 150, 8900 + i * 120], 0.12, 0.3 * (1 - i * 0.15), t)));
  H("klick", "Klick", "perc", 0.04, (c, d) => { rauschen(c, filt(c, "highpass", 4000, 0.7, huelle(c, d, 0, 0.8, 0.008, 0.0005)), 0, 0.02); schlag(c, d, { f: 3000, lang: 0.01, laut: 0.5 }); });
  // Bass
  H("808-rund", "808-Bass rund (C)", "ton", 1.5, (c, d) => bass(c, d, { note: 36, wellen: [["sine", 1, 1]], drive: 2, lang: 1.4, cut: 3000 }));
  H("808-gleit", "808-Bass gleitend (C)", "ton", 1.5, (c, d) => bass(c, d, { note: 36, wellen: [["sine", 1, 1]], drive: 2, lang: 1.4, cut: 3000, glide: 7, glideZeit: 0.12 }));
  H("808-hart", "808-Bass hart (C)", "ton", 1.2, (c, d) => bass(c, d, { note: 36, wellen: [["sine", 1, 1], ["square", 1, 0.1]], drive: 6, lang: 1.1, cut: 2000 }));
  H("808-kurz", "808-Bass kurz (C)", "ton", 0.45, (c, d) => bass(c, d, { note: 36, wellen: [["sine", 1, 1]], drive: 2, lang: 0.35, cut: 3000 }));
  H("sub-lofi", "Sub-Bass Lo-Fi (C)", "ton", 1, (c, d) => bass(c, crush(c, 12, d), { note: 36, wellen: [["sine", 1, 1], ["triangle", 2, 0.3]], lang: 0.9, cut: 300 }));
  H("bass-funk", "Funk-Bass (C)", "ton", 0.45, (c, d) => bass(c, d, { note: 36, lang: 0.35, cut: 1500, cutEnde: 250, cutZeit: 0.2, q: 6 }));
  H("bass-wobble", "Trap-Wobble-Bass (C)", "ton", 1.5, (c, d) => { const f = bass(c, d, { note: 36, wellen: [["sawtooth", 1, 1], ["square", 0.5, 0.6]], lang: 1.4, cut: 500, q: 6 }); lfo(c, 6, 400, f.frequency, 1.5); });
  H("bass-zupf", "Kontrabass gezupft (C)", "ton", 0.7, (c, d) => bass(c, d, { note: 36, wellen: [["triangle", 1, 1], ["sine", 1, 0.6]], lang: 0.6, angriff: 0.005, cut: 900, cutEnde: 400, glide: 0.5, glideZeit: 0.05 }));
  // Töne und Akkorde
  H("rhodes-cm9", "E-Piano Cm9", "ton", 1.8, (c, d, n = [48, 51, 55, 58, 62]) => epiano(c, d, n, 1.6, 0.18), [48, 51, 55, 58, 62]);
  H("rhodes-fmaj7", "E-Piano Fmaj7", "ton", 1.8, (c, d, n = [53, 57, 60, 64]) => epiano(c, d, n, 1.6, 0.2), [53, 57, 60, 64]);
  H("piano-lofi", "Lo-Fi-Klavier Am7", "ton", 1.6, (c, d, n = [57, 60, 64, 67]) => {
    const ziel = crush(c, 24, filt(c, "lowpass", 3500, 0.7, d));
    n.forEach((m, k) => {
      const t = k * 0.01;
      osz(c, "triangle", hz(m), huelle(c, ziel, t, 0.2, 1.4, 0.003), t, 1.5);
      osz(c, "sine", hz(m) * 2, huelle(c, ziel, t, 0.08, 0.5, 0.002), t, 0.6);
      osz(c, "sine", hz(m) * 3, huelle(c, ziel, t, 0.04, 0.25, 0.002), t, 0.3);
    });
  }, [57, 60, 64, 67]);
  H("orgel-soul", "Soul-Orgel Dm7", "ton", 1.3, (c, d, n = [50, 53, 57, 60]) => {
    const g = huelle(c, d, 0, 0.12, 1.2, 0.02);
    n.forEach((m) => [[1, 1], [2, 0.5], [3, 0.3]].forEach(([mal, l]) => {
      const k = osz(c, "sine", hz(m) * mal, gain(c, l, g), 0, 1.3);
      lfo(c, 6.2, 8, k.detune, 1.3);
    }));
  }, [50, 53, 57, 60]);
  H("blaeser", "Bläser-Stab G", "ton", 0.5, (c, d, n = [55, 59, 62, 67]) => akkord(c, d, n, "sawtooth", 0.18, 0.35, 0.02, 1200, 2600), [55, 59, 62, 67]);
  H("streicher-stab", "Streicher-Stab Cm", "ton", 0.65, (c, d, n = [48, 55, 60, 63]) => akkord(c, d, n, "sawtooth", 0.15, 0.5, 0.01, 3000), [48, 55, 60, 63]);
  H("glocke-trap", "Trap-Glocke (C)", "ton", 1.5, (c, d) => glocke(c, d, [hz(84), hz(84) * 2.4, hz(84) * 4.1], 1.4, 0.5));
  H("floete", "Flöte (C)", "ton", 1, (c, d) => {
    const env = huelle(c, d, 0, 0.4, 0.85, 0.06);
    const k = osz(c, "sine", hz(72), env, 0, 1);
    lfo(c, 5, 4, k.frequency, 1);
    rauschen(c, filt(c, "bandpass", hz(72), 6, gain(c, 0.25, env)), 0, 1);
  });
  H("pluck", "Synth-Pluck (C)", "ton", 0.4, (c, d) => bass(c, d, { note: 60, lang: 0.3, cut: 4000, cutEnde: 300, cutZeit: 0.15, laut: 0.5 }));
  H("kalimba", "Kalimba (C)", "ton", 0.9, (c, d) => { osz(c, "sine", hz(72), huelle(c, d, 0, 0.6, 0.8, 0.002), 0, 0.9); osz(c, "sine", hz(72) * 5.4, huelle(c, d, 0, 0.15, 0.06, 0.001), 0, 0.1); });
  H("vibraphon", "Vibraphon (G)", "ton", 1.6, (c, d) => { const trem = gain(c, 1, d); lfo(c, 5, 0.3, trem.gain, 1.6); glocke(c, trem, [hz(67), hz(67) * 4], 1.5, 0.5); });
  H("chor", "Chor „Aah“ Cm", "ton", 1.6, (c, d, n = [60, 63, 67]) => {
    const ein = formant(c, huelle(c, d, 0, 0.3, 1.2, 0.2), [[730, 6, 1], [1090, 8, 0.5], [2440, 10, 0.25]]);
    n.forEach((m) => [0.997, 1.003].forEach((v) => osz(c, "sawtooth", hz(m) * v, ein, 0, 1.6)));
  }, [60, 63, 67]);
  H("gitarre", "Gitarre gezupft Cm", "ton", 1.2, (c, d, n = [48, 55, 60, 63, 67]) => {
    const f = filt(c, "lowpass", 2500, 0.8, d);
    f.frequency.exponentialRampToValueAtTime(500, 1);
    n.forEach((m, k) => {
      const t = k * 0.018;
      const env = huelle(c, f, t, 0.15, 0.9, 0.002);
      osz(c, "sawtooth", hz(m), gain(c, 0.6, env), t, 1);
      osz(c, "triangle", hz(m), env, t, 1);
    });
  }, [48, 55, 60, 63, 67]);
  H("gfunk-lead", "G-Funk-Lead (C)", "ton", 1, (c, d) => {
    const env = huelle(c, d, 0, 0.35, 0.9, 0.03);
    const k = osz(c, "sine", hz(70), env, 0, 1);
    k.frequency.exponentialRampToValueAtTime(hz(72), 0.08);
    const k2 = osz(c, "square", hz(70), gain(c, 0.06, env), 0, 1);
    k2.frequency.exponentialRampToValueAtTime(hz(72), 0.08);
    lfo(c, 5.5, 8, k.frequency, 1);
  });
  // Effekte
  H("scratch-vor", "Scratch vor", "fx", 0.25, (c, d) => scratch(c, d, (x) => Math.sin(Math.PI * x) * 1.6, 0.25));
  H("scratch-rueck", "Scratch zurück", "fx", 0.25, (c, d) => scratch(c, d, (x) => (x < 0.15 ? x / 0.15 : 1 - (x - 0.15) / 0.85) * 1.4, 0.25));
  H("scratch-doppel", "Scratch doppelt", "fx", 0.4, (c, d) => scratch(c, d, (x) => Math.abs(Math.sin(2 * Math.PI * x)) * 1.5, 0.4));
  H("vinyl", "Vinyl-Knistern", "fx", 2, (c, d) => knistern(c, d, 2, 25, 0.6, 11));
  H("platte-stopp", "Platten-Stopp", "fx", 1.3, (c, d) => {
    const f = filt(c, "lowpass", 2000, 0.7, huelle(c, d, 0, 0.3, 1.2, 0.005));
    [51, 55, 58].forEach((m) => { const k = osz(c, "sawtooth", hz(m), f, 0, 1.3); k.frequency.exponentialRampToValueAtTime(hz(m) * 0.1, 1.1); });
  });
  H("airhorn", "Air Horn", "fx", 1.1, (c, d) => {
    const ziel = saett(c, 3, filt(c, "bandpass", 1500, 0.8, d));
    [[0, 0.12], [0.18, 0.12], [0.36, 0.6]].forEach(([t, l]) => {
      const env = huelle(c, ziel, t, 0.3, l, 0.01);
      [0.99, 1.01, 1.5].forEach((v) => { const k = osz(c, "sawtooth", 415 * v * 0.94, env, t, l + 0.05); k.frequency.exponentialRampToValueAtTime(415 * v, t + 0.04); });
    });
  });
  H("riser", "Riser", "fx", 2, (c, d) => {
    const env = c.createGain(); env.connect(d);
    env.gain.setValueAtTime(0.0001, 0); env.gain.exponentialRampToValueAtTime(0.8, 1.9); env.gain.linearRampToValueAtTime(0, 2);
    const f = filt(c, "bandpass", 300, 3, env); f.frequency.exponentialRampToValueAtTime(9000, 1.95);
    rauschen(c, f, 0, 2);
  });
  H("rueck-snare", "Rückwärts-Snare", "fx", 0.8, (c, d) => {
    const env = c.createGain(); env.connect(d);
    env.gain.setValueAtTime(0.0001, 0); env.gain.exponentialRampToValueAtTime(0.9, 0.7); env.gain.linearRampToValueAtTime(0, 0.72);
    const z = verteiler(c, env, hall(c, env, 0.5, 0.4));
    rauschen(c, filt(c, "highpass", 1300, 0.7, z), 0, 0.75);
    osz(c, "triangle", 185, gain(c, 0.5, z), 0, 0.75);
  });
  H("laser", "Laser Trap", "fx", 0.5, (c, d) => [0, 0.15, 0.3].forEach((t) => { const k = osz(c, "sine", 2000, huelle(c, d, t, 0.5, 0.12, 0.002), t, 0.15); k.frequency.exponentialRampToValueAtTime(200, t + 0.12); }));
  H("sub-drop", "Sub-Drop", "fx", 1.6, (c, d) => { const k = osz(c, "sine", 80, saett(c, 1.5, huelle(c, d, 0, 0.9, 1.5, 0.01)), 0, 1.6); k.frequency.exponentialRampToValueAtTime(30, 1.5); });

  // ================================================================== HARD TECHNO (70)
  const T = (id, name, art, dauer, bau, akkord) => neu("techno", id, name, art, dauer, bau, akkord);
  // Kicks
  T("kick-rumble", "Rumble-Kick", "drum", 0.9, (c, d) => kick(c, d, { f0: 150, f1: 48, fall: 0.07, lang: 0.3, drive: 3, klick: 0.3, rumble: 0.6 }));
  T("kick-hart", "Kick hart", "drum", 0.4, (c, d) => kick(c, d, { f0: 200, f1: 50, fall: 0.05, lang: 0.35, drive: 4, klick: 0.6 }));
  T("kick-verzerrt", "Kick verzerrt", "drum", 0.5, (c, d) => kick(c, d, { f0: 170, f1: 45, fall: 0.08, lang: 0.45, drive: 9 }));
  T("kick-industrial", "Kick industrial", "drum", 0.5, (c, d) => { const z = crush(c, 16, d); kick(c, z, { f0: 180, f1: 48, fall: 0.06, lang: 0.4, drive: 6 }); rauschen(c, filt(c, "bandpass", 1800, 4, huelle(c, z, 0, 0.5, 0.05, 0.001)), 0, 0.08); });
  T("kick-gabber", "Gabber-Kick", "drum", 0.45, (c, d) => kick(c, filt(c, "lowpass", 5000, 0.7, d), { f0: 300, f1: 60, fall: 0.08, lang: 0.4, drive: 25 }));
  T("kick-schranz", "Schranz-Kick", "drum", 0.3, (c, d) => { const z = filt(c, "highpass", 40, 0.7, d); kick(c, z, { f0: 180, f1: 55, fall: 0.05, lang: 0.25, drive: 8 }); rauschen(c, filt(c, "highpass", 3000, 0.7, huelle(c, z, 0, 0.2, 0.08, 0.001)), 0, 0.1); });
  T("kick-lang", "Kick dumpf lang", "drum", 1, (c, d) => kick(c, filt(c, "lowpass", 800, 0.7, d), { f0: 120, f1: 40, fall: 0.12, lang: 0.9, drive: 2 }));
  T("kick-punch", "Kick Punch", "drum", 0.3, (c, d) => kick(c, d, { f0: 250, f1: 55, fall: 0.03, lang: 0.25, klick: 0.8, klickF: 4000, drive: 3 }));
  T("kick-rumble-tief", "Rumble-Kick tief", "drum", 1.3, (c, d) => kick(c, d, { f0: 120, f1: 40, fall: 0.09, lang: 0.35, drive: 3, rumble: 0.9, rumbleLang: 1, rumbleF: 100 }));
  T("kick-hardstyle", "Hardstyle-Kick", "drum", 0.6, (c, d) => {
    kick(c, d, { f0: 400, f1: 55, fall: 0.04, lang: 0.5, drive: 12 });
    schlag(c, d, { welle: "square", f: 900, fEnde: 300, fall: 0.03, bp: 1200, q: 2, lang: 0.04, laut: 0.4 });
  });
  T("kick-trocken", "Kick kurz trocken", "drum", 0.16, (c, d) => kick(c, d, { f0: 180, f1: 60, fall: 0.03, lang: 0.12, drive: 2 }));
  T("kick-hall", "Kick mit Hall", "drum", 1.6, (c, d) => kick(c, verteiler(c, d, filt(c, "highpass", 200, 0.7, hall(c, d, 1.5, 0.4))), { f0: 160, f1: 48, fall: 0.06, lang: 0.35, drive: 3 }));
  T("kick-doppel", "Doppel-Kick", "drum", 0.5, (c, d) => { kick(c, d, { f0: 170, f1: 50, fall: 0.05, lang: 0.15, drive: 3 }); kick(c, d, { f0: 170, f1: 50, fall: 0.05, lang: 0.3, drive: 3 }, 0.09); });
  T("kick-909", "Kick 909-Stil", "drum", 0.5, (c, d) => kick(c, d, { f0: 230, f1: 50, fall: 0.05, lang: 0.45, drive: 1.5, klick: 0.5, klickF: 5000 }));
  // Claps und Snares
  T("clap-909", "Clap 909-Stil", "drum", 0.35, (c, d) => clap(c, filt(c, "highpass", 600, 0.7, d), { schlaege: [0, 0.01, 0.02], f: 1100, lang: 0.25 }));
  T("clap-hall", "Clap mit Hall", "drum", 1.8, (c, d) => clap(c, verteiler(c, d, hall(c, d, 1.6, 0.6)), { f: 1200, lang: 0.2 }));
  T("clap-metall", "Clap metallisch", "drum", 0.35, (c, d) => { clap(c, d, { f: 1400, lang: 0.22 }); hat(c, gain(c, 0.5, d), { hp: 3000, bp: 4000, lang: 0.15, faktor: 1 }, 0.025); });
  T("snare-industrial", "Snare industrial", "drum", 0.3, (c, d) => snare(c, crush(c, 10, d), { ton: 210, tonEnde: 160, hp: 1500, lang: 0.2, drive: 6 }));
  T("snare-rausch", "Rausch-Snare", "drum", 0.45, (c, d) => rauschen(c, filt(c, "highpass", 800, 0.7, saett(c, 2, huelle(c, d, 0, 0.9, 0.4, 0.001))), 0, 0.45));
  T("clap-doppel", "Doppel-Clap", "drum", 0.4, (c, d) => { clap(c, d, { f: 1200, lang: 0.08 }); clap(c, d, { f: 1250, lang: 0.25 }, 0.06); });
  T("snare-crush", "Snare Bitcrush", "drum", 0.3, (c, d) => snare(c, crush(c, 5, d), { ton: 200, tonEnde: 150, hp: 1300, lang: 0.22 }));
  T("peitsche", "Peitsche", "perc", 0.25, (c, d) => { const f = filt(c, "bandpass", 6000, 2, huelle(c, d, 0, 0.9, 0.2, 0.001)); f.frequency.exponentialRampToValueAtTime(1500, 0.15); rauschen(c, f, 0, 0.25); });
  // Hi-Hats und Becken
  T("hat-909-zu", "Hi-Hat 909-Stil zu", "becken", 0.08, (c, d) => hat(c, d, { hp: 8000, lang: 0.05, rausch: 0.4 }));
  T("hat-909-offen", "Hi-Hat 909-Stil offen", "becken", 0.45, (c, d) => hat(c, d, { hp: 8000, lang: 0.35, rausch: 0.4 }));
  T("hat-hart", "Hi-Hat hart", "becken", 0.12, (c, d) => hat(c, d, { hp: 6000, lang: 0.08, drive: 3, rausch: 0.3 }));
  T("hat-metall", "Hi-Hat metallisch", "becken", 0.15, (c, d) => hat(c, d, { hp: 5000, bp: 8000, lang: 0.1, faktor: 3 }));
  T("ride", "Ride Techno", "becken", 1.5, (c, d) => ride(c, d, { lang: 1.4, glocke: 3600 }));
  T("ride-hell", "Ride hell", "becken", 1.1, (c, d) => ride(c, d, { lang: 1, hp: 9000, bp: 11000, glocke: 5200 }));
  T("crash-hart", "Crash hart", "becken", 2.2, (c, d) => ride(c, d, { lang: 2, hp: 4000, rausch: 0.6, drive: 3, glocke: 2600 }));
  T("hat-rausch", "Rausch-Hat", "becken", 0.06, (c, d) => rauschen(c, filt(c, "highpass", 9000, 0.7, huelle(c, d, 0, 0.8, 0.03, 0.001)), 0, 0.05));
  T("shaker", "Shaker Techno", "becken", 0.1, (c, d) => rauschen(c, filt(c, "bandpass", 7000, 1.2, huelle(c, d, 0, 0.7, 0.06, 0.01)), 0, 0.1));
  T("hat-offen-schnell", "Hi-Hat offen schnell", "becken", 0.2, (c, d) => hat(c, d, { hp: 7500, bp: 9000, lang: 0.15, rausch: 0.3 }));
  // Percussion
  T("metall", "Metall-Schlag", "perc", 0.7, (c, d) => { glocke(c, d, [523, 1197, 1873, 2650], 0.6, 0.5); rauschen(c, filt(c, "highpass", 3000, 0.7, huelle(c, d, 0, 0.4, 0.02, 0.001)), 0, 0.04); });
  T("amboss", "Amboss", "perc", 1.1, (c, d) => glocke(c, d, [1200, 2830, 4250], 1, 0.6));
  T("rohr", "Rohr", "perc", 0.5, (c, d) => { rauschen(c, filt(c, "bandpass", 600, 25, huelle(c, d, 0, 1, 0.4, 0.001)), 0, 0.45); schlag(c, d, { welle: "triangle", f: 600, lang: 0.3, laut: 0.4 }); });
  T("klopf", "Klopfen industrial", "perc", 0.12, (c, d) => rauschen(c, filt(c, "bandpass", 400, 4, saett(c, 4, huelle(c, d, 0, 0.9, 0.08, 0.001))), 0, 0.1));
  T("rim-hart", "Rim hart", "perc", 0.08, (c, d) => schlag(c, d, { welle: "triangle", f: 1800, bp: 1800, q: 3, lang: 0.05, drive: 3, rausch: 0.4 }));
  T("tom-industrial", "Tom industrial", "perc", 0.45, (c, d) => schlag(c, d, { f: 180, fEnde: 90, fall: 0.3, lang: 0.4, drive: 5, rausch: 0.3 }));
  T("glitch", "Glitch-Klick", "perc", 0.12, (c, d) => [[0, 3000], [0.02, 5200], [0.035, 1800], [0.06, 4100]].forEach(([t, f]) => osz(c, "square", f, huelle(c, d, t, 0.5, 0.012, 0.0005), t, 0.02)));
  T("zisch", "Zisch", "perc", 0.35, (c, d) => rauschen(c, filt(c, "highpass", 4000, 0.7, huelle(c, d, 0, 0.7, 0.25, 0.05)), 0, 0.35));
  T("funke", "Funke", "perc", 0.4, (c, d) => { const z = zufall(23); for (let i = 0; i < 9; i++) { const t = z() * 0.3; rauschen(c, filt(c, "highpass", 5000, 0.7, huelle(c, d, t, 0.3 + z() * 0.6, 0.01, 0.0005)), t, 0.02); } });
  T("kette", "Kette", "perc", 0.6, (c, d) => { const z = zufall(5); const hp = filt(c, "highpass", 2500, 1, d); for (let i = 0; i < 12; i++) { const t = i * 0.04 + z() * 0.015; const env = huelle(c, hp, t, 0.2 + z() * 0.2, 0.03, 0.0005); osz(c, "square", 2000 + z() * 3000, env, t, 0.04); osz(c, "sine", 4500 + z() * 2000, env, t, 0.04); } });
  // Bass und Synths
  T("acid-hart", "Acid-Bass hart (C)", "ton", 0.5, (c, d) => bass(c, d, { note: 36, lang: 0.4, cut: 3000, cutEnde: 200, cutZeit: 0.25, q: 20, drive: 4, laut: 0.5 }));
  T("acid-quietsch", "Acid quietschend (C)", "ton", 0.4, (c, d) => bass(c, d, { note: 48, lang: 0.3, cut: 5000, cutEnde: 600, cutZeit: 0.2, q: 25, drive: 3, laut: 0.4 }));
  T("rumble-bass", "Rumble-Bass (C)", "ton", 1.3, (c, d) => { bass(c, d, { note: 36, wellen: [["sine", 1, 1]], lang: 1.2, cut: 200, drive: 3 }); rauschen(c, filt(c, "lowpass", 120, 1, huelle(c, d, 0, 0.5, 1.1, 0.05)), 0, 1.2); });
  T("hoover", "Hoover-Stab (C)", "ton", 1, (c, d) => {
    const f = filt(c, "lowpass", 3000, 1, huelle(c, d, 0, 0.18, 0.9, 0.01));
    [0.98, 0.995, 1, 1.005, 1.02, 0.5].forEach((v) => { const k = osz(c, "sawtooth", hz(46) * v, f, 0, 1); k.frequency.exponentialRampToValueAtTime(hz(48) * v, 0.15); });
  });
  T("rave-stab", "Rave-Stab Cm", "ton", 0.45, (c, d, n = [60, 63, 67, 72]) => akkord(c, d, n, "square", 0.15, 0.35, 0.003, 3500), [60, 63, 67, 72]);
  T("rave-akkord", "Rave-Akkord Cm", "ton", 1.1, (c, d, n = [48, 55, 60, 63]) => {
    const f = filt(c, "lowpass", 4000, 0.8, huelle(c, d, 0, 0.12, 1, 0.01));
    n.forEach((m) => [0.99, 0.997, 1.003, 1.01].forEach((v) => osz(c, "sawtooth", hz(m) * v, f, 0, 1.1)));
  }, [48, 55, 60, 63]);
  T("saw-stab", "Saw-Stab hart (C)", "ton", 0.35, (c, d, n = [48, 60, 67]) => akkord(c, saett(c, 4, d), n, "sawtooth", 0.25, 0.25, 0.003, 4000, 800), [48, 60, 67]);
  T("reese-hart", "Reese-Bass hart (C)", "ton", 1.4, (c, d) => bass(c, d, { note: 36, wellen: [["sawtooth", 0.98, 1], ["sawtooth", 1.02, 1]], lang: 1.3, cut: 900, drive: 3, angriff: 0.02 }));
  T("bass-puls", "Puls-Bass (C)", "ton", 0.25, (c, d) => bass(c, d, { note: 36, wellen: [["square", 1, 1]], lang: 0.18, cut: 600 }));
  T("sub-rumble", "Sub-Rumble (C)", "ton", 1.6, (c, d) => { osz(c, "sine", hz(24), huelle(c, d, 0, 0.9, 1.5, 0.05), 0, 1.6); rauschen(c, filt(c, "lowpass", 90, 1, huelle(c, d, 0, 0.6, 1.4, 0.1)), 0, 1.6); });
  T("screech", "Screech (C)", "ton", 0.8, (c, d) => { const f = filt(c, "bandpass", 1000, 15, saett(c, 6, huelle(c, d, 0, 0.5, 0.7, 0.01))); f.frequency.exponentialRampToValueAtTime(4000, 0.6); osz(c, "sawtooth", hz(72), f, 0, 0.8); });
  T("laser-synth", "Laser-Synth (C)", "ton", 0.45, (c, d) => { const k = osz(c, "square", hz(84), filt(c, "lowpass", 5000, 1, huelle(c, d, 0, 0.3, 0.4, 0.002)), 0, 0.45); k.frequency.exponentialRampToValueAtTime(hz(60), 0.12); });
  T("lead-verstimmt", "Lead verstimmt (C)", "ton", 0.9, (c, d) => { const f = filt(c, "lowpass", 5000, 0.8, saett(c, 2, huelle(c, d, 0, 0.2, 0.8, 0.01))); [0.991, 1, 1.009].forEach((v) => osz(c, "sawtooth", hz(72) * v, f, 0, 0.9)); });
  T("drone", "Industrie-Drohne (C)", "ton", 2.6, (c, d) => {
    const env = huelle(c, d, 0, 0.25, 2.4, 0.4);
    const f = filt(c, "lowpass", 600, 4, env);
    lfo(c, 0.7, 300, f.frequency, 2.6);
    [[36, 0.995], [36, 1.005], [43, 1]].forEach(([m, v]) => osz(c, "sawtooth", hz(m) * v, f, 0, 2.6));
    rauschen(c, filt(c, "bandpass", 400, 2, gain(c, 0.3, env)), 0, 2.6);
  });
  // Effekte
  T("sirene", "Rave-Sirene", "fx", 1.9, (c, d) => { const k = osz(c, "square", 700, filt(c, "lowpass", 3000, 0.7, huelle(c, d, 0, 0.25, 1.8, 0.05)), 0, 1.9); lfo(c, 6, 300, k.frequency, 1.9); });
  T("riser", "Riser hart", "fx", 2.6, (c, d) => {
    const env = c.createGain(); env.connect(d);
    env.gain.setValueAtTime(0.0001, 0); env.gain.exponentialRampToValueAtTime(0.7, 2.5); env.gain.linearRampToValueAtTime(0, 2.6);
    const f = filt(c, "highpass", 300, 1, env); f.frequency.exponentialRampToValueAtTime(8000, 2.5);
    rauschen(c, f, 0, 2.6);
    const k = osz(c, "sawtooth", 100, gain(c, 0.3, env), 0, 2.6); k.frequency.exponentialRampToValueAtTime(1600, 2.5);
  });
  T("downlifter", "Downlifter hart", "fx", 1.6, (c, d) => { const k = osz(c, "sawtooth", 2000, saett(c, 3, huelle(c, d, 0, 0.4, 1.5, 0.01)), 0, 1.6); k.frequency.exponentialRampToValueAtTime(60, 1.5); });
  T("alarm", "Alarm", "fx", 1.3, (c, d) => { for (let i = 0; i < 10; i++) { const t = i * 0.12; osz(c, "square", i % 2 ? 1200 : 900, huelle(c, filt(c, "lowpass", 4000, 0.7, d), t, 0.3, 0.11, 0.003), t, 0.12); } });
  T("impact", "Impact Techno", "fx", 2.1, (c, d) => {
    const ziel = verteiler(c, d, hall(c, d, 1.8, 0.5));
    const k = osz(c, "sine", 60, saett(c, 3, huelle(c, ziel, 0, 1, 1.5, 0.002)), 0, 1.6); k.frequency.exponentialRampToValueAtTime(30, 1.2);
    rauschen(c, filt(c, "lowpass", 1500, 0.7, huelle(c, ziel, 0, 0.7, 0.5, 0.001)), 0, 0.6);
  });
  T("stotter", "Stotter-Rauschen", "fx", 1.05, (c, d) => { for (let i = 0; i < 16; i++) { const t = i * 0.0625; rauschen(c, filt(c, "bandpass", 1500 + i * 400, 1.5, huelle(c, d, t, 0.3 + i * 0.035, 0.04, 0.002)), t, 0.05); } });
  T("sweep", "Rausch-Sweep", "fx", 2, (c, d) => { const f = filt(c, "bandpass", 200, 4, huelle(c, d, 0, 0.8, 1.9, 0.3)); f.frequency.exponentialRampToValueAtTime(12000, 1); f.frequency.exponentialRampToValueAtTime(200, 1.95); rauschen(c, f, 0, 2); });
  T("zap", "Zap hart", "fx", 0.2, (c, d) => { const k = osz(c, "sine", 3000, saett(c, 5, huelle(c, d, 0, 0.8, 0.15, 0.001)), 0, 0.2); k.frequency.exponentialRampToValueAtTime(80, 0.15); });
  T("explosion", "Explosion", "fx", 2.6, (c, d) => {
    const env = saett(c, 3, huelle(c, d, 0, 1, 2.4, 0.003));
    const f = filt(c, "lowpass", 2000, 0.7, env); f.frequency.exponentialRampToValueAtTime(100, 2);
    rauschen(c, f, 0, 2.6);
    const k = osz(c, "sine", 70, gain(c, 0.6, env), 0, 2); k.frequency.exponentialRampToValueAtTime(25, 1.8);
  });
  T("dampf", "Dampf", "fx", 0.9, (c, d) => { const f = filt(c, "bandpass", 3000, 1, filt(c, "highpass", 2000, 0.7, huelle(c, d, 0, 0.6, 0.8, 0.1))); f.frequency.exponentialRampToValueAtTime(7000, 0.8); rauschen(c, f, 0, 0.9); });
  T("funk", "Funkstörung", "fx", 1.3, (c, d) => {
    const z = zufall(42);
    const k = osz(c, "square", 800, filt(c, "bandpass", 2000, 1, huelle(c, d, 0, 0.25, 1.2, 0.01)), 0, 1.3);
    for (let i = 0; i < 26; i++) k.frequency.setValueAtTime(300 + z() * 2500, i * 0.05);
    rauschen(c, filt(c, "bandpass", 3000, 0.7, huelle(c, d, 0, 0.15, 1.2, 0.01)), 0, 1.3);
  });
  T("piep", "Countdown-Piep", "fx", 1.1, (c, d) => [[0, 1000], [0.25, 1000], [0.5, 1000], [0.75, 2000]].forEach(([t, f]) => osz(c, "sine", f, huelle(c, d, t, 0.5, f > 1000 ? 0.3 : 0.12, 0.003), t, 0.35)));
  T("warp", "Warp", "fx", 1.1, (c, d) => { const k = osz(c, "sawtooth", 100, filt(c, "lowpass", 4000, 2, huelle(c, d, 0, 0.3, 1, 0.01)), 0, 1.1); k.frequency.exponentialRampToValueAtTime(2000, 1); lfo(c, 12, 40, k.frequency, 1.1); });
  T("kick-rolle", "Kick-Rolle (Aufbau)", "fx", 1.4, (c, d) => { let t = 0; for (let i = 0; i < 10; i++) { kick(c, d, { f0: 170, f1: 50, fall: 0.04, lang: 0.1, drive: 3, laut: 0.5 + i * 0.05 }, t); t += 0.2 * Math.pow(0.8, i); } });

  return liste;
};

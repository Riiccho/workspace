// Backend fuer deine Lern-App.
//
// Starten:   cd ~/workspace && node server.js
// Im Hintergrund:  nohup node server.js > backend.log 2>&1 &
//
// WICHTIG: Port 8000 und Host 0.0.0.0 — sonst ist /api/ von aussen nicht erreichbar.
// Alle Routen behalten das Praefix /api/...
//
// Der Aufgaben-Generator arbeitet lokal mit festen Regeln.
// Er ist keine echte KI und braucht keinen API-Schluessel.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { promisify } = require('util');
const os = require('os');

const execAsync = promisify(exec);
const PORT = Number(process.env.PORT) || 8000; // im Kurs immer 8000
const DATEI = path.join(__dirname, 'fortschritt.json');
const PI_BIN = process.env.PI_BIN || '/home/coder/.pi/agent/bin/pi';
const PI_MODEL = process.env.PI_MODEL || 'claude-haiku-4-5';

function lesen() {
  try {
    return JSON.parse(fs.readFileSync(DATEI, 'utf8'));
  } catch (e) {
    return { richtig: 0, gesamt: 0 };
  }
}

function schreiben(daten) {
  fs.writeFileSync(DATEI, JSON.stringify(daten, null, 2));
}

function json(res, status, daten) {
  const body = JSON.stringify(daten);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readBody(req, limit = 20000) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > limit) {
        req.destroy();
        reject(new Error('Zu gross'));
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function parseKiJson(text) {
  const cleaned = String(text || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Pi hat kein JSON geliefert.');
  return JSON.parse(match[0]);
}

async function piJson(prompt) {
  const promptFile = path.join(os.tmpdir(), `pi-prompt-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);
  fs.writeFileSync(promptFile, prompt, 'utf8');

  const cmd = [
    JSON.stringify(PI_BIN),
    '-p',
    '--no-tools',
    '--no-skills',
    '--no-context-files',
    '--no-mcp',
    '--no-extensions',
    '--no-session',
    '--thinking', 'off',
    '--provider', 'anthropic',
    '--model', JSON.stringify(PI_MODEL),
    `@${JSON.stringify(promptFile)}`,
    '< /dev/null'
  ].join(' ');

  try {
    const { stdout, stderr } = await execAsync(cmd, {
      timeout: 90000,
      maxBuffer: 200000,
      cwd: __dirname
    });

    if (stderr && /error|fehler/i.test(stderr)) {
      throw new Error(String(stderr).trim().slice(0, 300));
    }

    return parseKiJson(stdout);
  } finally {
    try { fs.unlinkSync(promptFile); } catch (e) { /* ignore */ }
  }
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function fmt(n) {
  const value = round2(n);
  const text = Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return text.replace('.', ',');
}

function zufall(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function wahl(liste) {
  return liste[Math.floor(Math.random() * liste.length)];
}

function ggT(a, b) {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) {
    const r = a % b;
    a = b;
    b = r;
  }
  return a || 1;
}

function bruchText(zaehler, nenner) {
  const g = ggT(zaehler, nenner);
  const z = zaehler / g;
  const n = nenner / g;
  return n === 1 ? String(z) : `${z}/${n}`;
}

function parseZahl(raw) {
  let s = String(raw ?? '').toLowerCase().trim();
  s = s.replace(/^x\s*=\s*/, '');

  const gemischt = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (gemischt) {
    return Number(gemischt[1]) + Number(gemischt[2]) / Number(gemischt[3]);
  }

  s = s.replace(/\s*(g\/cm³|g\/cm3|km\/h|m\/s²|m\/s2|m\/s|minuten?|stunden?|sekunden?|personen|punkte|songs|tänzer|euro|cm²|cm2|cm³|cm3|cm|km|kg|pa|ω|n|j|w|v|a|m|g|s|%|€)\s*/g, '');
  s = s.replace(/\s+/g, '').replace(',', '.').replace(/^\+/, '');

  const bruch = s.match(/^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/);
  if (bruch) {
    const nenner = Number(bruch[2]);
    if (nenner === 0) return NaN;
    return Number(bruch[1]) / nenner;
  }

  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return NaN;
  return Number(s);
}

function aufgabe(frage, wert, muster, hinweis, erklaerung, thema) {
  return {
    frage,
    musterAntwort: muster || fmt(wert),
    hinweis,
    erklaerung,
    thema
  };
}

function erkenneThema(thema) {
  const t = String(thema || '').toLowerCase();

  if (/rabatt|nachlass|senk|sale/.test(t)) return 'rabatt';
  if (/steig|erhöh|erhoeh|teurer|zins/.test(t)) return 'steigerung';
  if (/prozent/.test(t)) return 'prozent';
  if (/addition|addieren|plus|summe/.test(t)) return 'addition';
  if (/subtraktion|subtration|subtrahieren|minus|abziehen|differenz/.test(t)) return 'subtraktion';
  if (/multiplikation|mulitplikation|multiplizieren|mal|produkt/.test(t)) return 'multiplikation';
  if (/division|dividieren|geteilt|quotient/.test(t)) return 'division';
  if (/bruch|brüche|brueche/.test(t)) return 'bruch';
  if (/gleichung|lineare|x/.test(t)) return 'gleichung';
  if (/pythagoras|rechtwinklig|dreieck|hypotenuse|kathete/.test(t)) return 'pythagoras';
  if (/fläche|flaeche|flächeninhalt|flaecheninhalt|rechteck|quadrat|inhalt/.test(t)) return 'flaeche';
  if (/umfang/.test(t)) return 'umfang';
  if (/volumen|quader|körper|koerper/.test(t)) return 'volumen';
  if (/durchschnitt|mittelwert|statistik/.test(t)) return 'durchschnitt';

  // Physik
  if (/km\/h|kmh|m\/s|umrechnung|einheit/.test(t)) return 'einheiten';
  if (/kraft|newton|beschleunigung|newtonsch/.test(t)) return 'kraft';
  if (/dichte|densitat/.test(t)) return 'dichte';
  if (/druck|pascal/.test(t)) return 'druck';
  if (/arbeit|joule/.test(t)) return 'arbeit';
  if (/leistung|watt/.test(t)) return 'leistung';
  if (/ohm|spannung|strom|widerstand/.test(t)) return 'ohm';
  if (/kinetisch|bewegungsenergie/.test(t)) return 'kinetisch';
  if (/energie|lageenergie|potential|höhe|hoehe/.test(t)) return 'potenzial';
  if (/hebel|drehmoment/.test(t)) return 'hebel';
  if (/physik|mechanik|elektrik/.test(t)) return 'physik';
  if (/geschwindigkeit|tempo|weg|zeit/.test(t)) return 'geschwindigkeit';

  if (/rechnen|arithmetik|grundrechen|mathe|mathematik/.test(t)) return 'gemischt';
  return null;
}

function physikAufgabe(art, thema) {
  if (art === 'kraft') {
    const m = zufall(2, 20);
    const a = zufall(2, 9);
    return aufgabe(
      `Ein Körper mit der Masse ${m} kg wird mit ${a} m/s² beschleunigt. Wie groß ist die wirkende Kraft?`,
      m * a,
      `${m * a} N`,
      'Nutze das zweite Newtonsche Gesetz: F = m · a.',
      `F = ${m} kg · ${a} m/s² = ${m * a} N.`,
      thema
    );
  }

  if (art === 'dichte') {
    const v = zufall(2, 12);
    const m = v * zufall(1, 20);
    return aufgabe(
      `Ein Körper hat die Masse ${m} g und das Volumen ${v} cm³. Wie groß ist seine Dichte?`,
      m / v,
      `${m / v} g/cm³`,
      'Dichte = Masse ÷ Volumen.',
      `Dichte = ${m} g ÷ ${v} cm³ = ${m / v} g/cm³.`,
      thema
    );
  }

  if (art === 'druck') {
    const a = zufall(1, 10);
    const f = a * zufall(5, 50);
    return aufgabe(
      `Auf eine Fläche von ${a} m² wirkt die Kraft ${f} N. Wie groß ist der Druck?`,
      f / a,
      `${f / a} Pa`,
      'Druck = Kraft ÷ Fläche.',
      `p = ${f} N ÷ ${a} m² = ${f / a} Pa.`,
      thema
    );
  }

  if (art === 'arbeit') {
    const f = zufall(5, 80);
    const s = zufall(2, 20);
    return aufgabe(
      `Mit einer Kraft von ${f} N wird ein Gegenstand ${s} m weit bewegt. Wie viel Arbeit wird verrichtet?`,
      f * s,
      `${f * s} J`,
      'Arbeit = Kraft · Weg.',
      `W = ${f} N · ${s} m = ${f * s} J.`,
      thema
    );
  }

  if (art === 'leistung') {
    if (/strom|spannung|elektr/.test(String(thema).toLowerCase())) {
      const u = wahl([6, 12, 24, 48, 110, 230]);
      const i = zufall(1, 10);
      return aufgabe(
        `Ein Gerät läuft mit ${u} V Spannung und ${i} A Strom. Wie groß ist seine elektrische Leistung?`,
        u * i,
        `${u * i} W`,
        'Elektrische Leistung = Spannung · Stromstärke.',
        `P = ${u} V · ${i} A = ${u * i} W.`,
        thema
      );
    }
    const t = zufall(2, 10);
    const w = t * zufall(20, 200);
    return aufgabe(
      `Es wird eine Arbeit von ${w} J in ${t} s verrichtet. Wie groß ist die Leistung?`,
      w / t,
      `${w / t} W`,
      'Leistung = Arbeit ÷ Zeit.',
      `P = ${w} J ÷ ${t} s = ${w / t} W.`,
      thema
    );
  }

  if (art === 'ohm') {
    const r = wahl([2, 4, 5, 10, 20, 50, 100]);
    const i = zufall(1, 8);
    return aufgabe(
      `Ein Widerstand von ${r} Ω wird von einem Strom von ${i} A durchflossen. Wie groß ist die Spannung?`,
      r * i,
      `${r * i} V`,
      'Nutze das Ohmsche Gesetz: U = R · I.',
      `U = ${r} Ω · ${i} A = ${r * i} V.`,
      thema
    );
  }

  if (art === 'potenzial') {
    const m = zufall(2, 30);
    const h = zufall(2, 15);
    return aufgabe(
      `Ein Körper mit der Masse ${m} kg liegt ${h} m über dem Boden. Wie groß ist seine Lageenergie? Nutze g ≈ 10 m/s².`,
      m * 10 * h,
      `${m * 10 * h} J`,
      'Lageenergie = Masse · Fallbeschleunigung · Höhe.',
      `E = ${m} kg · 10 m/s² · ${h} m = ${m * 10 * h} J.`,
      thema
    );
  }

  if (art === 'kinetisch') {
    const m = zufall(2, 20);
    const v = wahl([2, 4, 6, 8, 10, 12]);
    const e = round2(0.5 * m * v * v);
    return aufgabe(
      `Ein Körper mit der Masse ${m} kg bewegt sich mit ${v} m/s. Wie groß ist seine kinetische Energie?`,
      e,
      `${fmt(e)} J`,
      'Kinetische Energie = 1/2 · Masse · Geschwindigkeit².',
      `E = 1/2 · ${m} kg · (${v} m/s)² = ${fmt(e)} J.`,
      thema
    );
  }

  if (art === 'hebel') {
    const q = zufall(5, 30);
    const r1 = zufall(2, 8);
    const r2 = zufall(2, 8);
    const f1 = q * r2;
    const f2 = q * r1;
    return aufgabe(
      `An einem Hebel wirkt die Kraft ${f1} N im Abstand ${r1} m vom Drehpunkt. Auf der anderen Seite greift die Kraft im Abstand ${r2} m an. Wie groß ist diese Kraft?`,
      f2,
      `${f2} N`,
      'Nutze die Hebelbedingung F₁ · r₁ = F₂ · r₂.',
      `${f1} N · ${r1} m = ${f2} N · ${r2} m.`,
      thema
    );
  }

  if (art === 'einheiten') {
    const kmh = wahl([18, 36, 54, 72, 90, 108, 126, 144]);
    return aufgabe(
      `Eine Geschwindigkeit von ${kmh} km/h entspricht wie vielen m/s?`,
      kmh / 3.6,
      `${kmh / 3.6} m/s`,
      'Teile km/h durch 3,6.',
      `${kmh} ÷ 3,6 = ${kmh / 3.6} m/s.`,
      thema
    );
  }

  if (art === 'geschwindigkeit') {
    const v = zufall(20, 90);
    const t = zufall(2, 6);
    const s = v * t;
    return aufgabe(
      `Ein Zug fährt ${s} km in ${t} Stunden. Wie hoch ist die Durchschnittsgeschwindigkeit?`,
      v,
      `${v} km/h`,
      'Geschwindigkeit = Weg ÷ Zeit.',
      `${s} km ÷ ${t} h = ${v} km/h.`,
      thema
    );
  }

  const arten = ['kraft', 'dichte', 'druck', 'arbeit', 'leistung', 'ohm', 'potenzial', 'kinetisch', 'hebel', 'einheiten', 'geschwindigkeit'];
  return physikAufgabe(wahl(arten), thema);
}

function erstelleAufgabe(thema) {
  const art = erkenneThema(thema);

  const physikArten = ['kraft', 'dichte', 'druck', 'arbeit', 'leistung', 'ohm', 'potenzial', 'kinetisch', 'hebel', 'einheiten', 'physik'];
  if (physikArten.includes(art)) {
    return physikAufgabe(art, thema);
  }

  if (art === 'addition') {
    const a = zufall(110, 890);
    const b = zufall(45, 760);
    return aufgabe(
      `${a} + ${b}`,
      a + b,
      fmt(a + b),
      'Addiere zuerst die Zehner und danach die Einer.',
      `Addiere ${a} und ${b} Stelle für Stelle. Das Ergebnis ist ${fmt(a + b)}.`,
      thema
    );
  }

  if (art === 'subtraktion') {
    const a = zufall(400, 950);
    const b = zufall(80, 380);
    return aufgabe(
      `${a} - ${b}`,
      a - b,
      fmt(a - b),
      'Ziehe zuerst die Zehner und dann die Einer ab.',
      `Bei ${a} - ${b} musst du Stelle für Stelle subtrahieren. Das Ergebnis ist ${fmt(a - b)}.`,
      thema
    );
  }

  if (art === 'multiplikation') {
    const a = zufall(12, 29);
    const b = zufall(11, 19);
    const zehner = Math.floor(b / 10) * 10;
    const einer = b % 10;
    return aufgabe(
      `${a} × ${b}`,
      a * b,
      fmt(a * b),
      `Zerlege ${b} in ${zehner} + ${einer} und rechne zweimal kurz aus.`,
      `${a} × ${zehner} = ${a * zehner} und ${a} × ${einer} = ${a * einer}. Zusammen ergibt das ${fmt(a * b)}.`,
      thema
    );
  }

  if (art === 'division') {
    const divisor = zufall(3, 12);
    const quotient = zufall(8, 25);
    const dividend = divisor * quotient;
    return aufgabe(
      `${dividend} ÷ ${divisor}`,
      quotient,
      fmt(quotient),
      `Frage dich: ${divisor} × wie viel ergibt ${dividend}?`,
      `Die Umkehraufgabe lautet ${divisor} × ${quotient} = ${dividend}. Also ist das Ergebnis ${fmt(quotient)}.`,
      thema
    );
  }

  if (art === 'rabatt' || art === 'steigerung' || art === 'prozent') {
    const g = wahl([80, 120, 150, 200, 240, 300, 360, 400, 480, 500, 600, 750]);
    const p = wahl([5, 10, 15, 20, 25, 30, 40]);
    const prozentwert = round2((g * p) / 100);

    if (art === 'rabatt') {
      const neu = round2(g - prozentwert);
      return aufgabe(
        `Ein Artikel kostet ${g} €. Es gibt ${p} % Rabatt. Wie hoch ist der neue Preis?`,
        neu,
        `${fmt(neu)} €`,
        'Berechne zuerst den Rabatt und ziehe ihn dann vom alten Preis ab.',
        `Rabatt = ${g} × ${p} ÷ 100 = ${fmt(prozentwert)} €. Neuer Preis = ${g} - ${fmt(prozentwert)} = ${fmt(neu)} €.`,
        thema
      );
    }

    if (art === 'steigerung') {
      const neu = round2(g + prozentwert);
      return aufgabe(
        `Ein Artikel kostet ${g} €. Der Preis steigt um ${p} %. Wie hoch ist der neue Preis?`,
        neu,
        `${fmt(neu)} €`,
        'Berechne zuerst die Erhöhung und addiere sie danach zum alten Preis.',
        `Erhöhung = ${g} × ${p} ÷ 100 = ${fmt(prozentwert)} €. Neuer Preis = ${g} + ${fmt(prozentwert)} = ${fmt(neu)} €.`,
        thema
      );
    }

    return aufgabe(
      `${p} % von ${g} € sind wie viel?`,
      prozentwert,
      `${fmt(prozentwert)} €`,
      'Prozentwert = Grundwert × Prozentsatz ÷ 100.',
      `${g} × ${p} ÷ 100 = ${fmt(prozentwert)} €.`,
      thema
    );
  }

  if (art === 'bruch') {
    const variante = wahl(['von', 'plus', 'minus']);

    if (variante === 'von') {
      const n = zufall(1, 5);
      const d = wahl([2, 3, 4, 5, 6, 8]);
      const g = d * zufall(2, 12);
      const wert = (g / d) * n;
      return aufgabe(
        `Wie viel ist ${n}/${d} von ${g}?`,
        wert,
        fmt(wert),
        'Teile zuerst durch den Nenner und multipliziere dann mit dem Zähler.',
        `${g} ÷ ${d} = ${g / d}. Davon ${n} Teile: ${g / d} × ${n} = ${fmt(wert)}.`,
        thema
      );
    }

    const d = wahl([2, 3, 4, 5, 6, 8, 10]);
    let z1 = zufall(1, d - 1);
    let z2 = zufall(1, d - 1);
    if (variante === 'minus' && z2 > z1) [z1, z2] = [z2, z1];

    const wert = variante === 'plus' ? (z1 + z2) / d : (z1 - z2) / d;
    const zeichen = variante === 'plus' ? '+' : '-';
    return aufgabe(
      `Berechne ${z1}/${d} ${zeichen} ${z2}/${d}.`,
      wert,
      bruchText(Math.round(wert * d), d),
      'Die Nenner sind schon gleich. Addiere oder subtrahiere nur die Zähler.',
      `${z1}/${d} ${zeichen} ${z2}/${d} = ${bruchText(Math.round(wert * d), d)}.`,
      thema
    );
  }

  if (art === 'gleichung') {
    const x = zufall(2, 12);
    const a = zufall(2, 9);
    const b = zufall(1, 20);
    const minus = Math.random() < 0.5;
    const rechts = minus ? a * x - b : a * x + b;
    const zeichen = minus ? '-' : '+';
    return aufgabe(
      `Löse nach x auf: ${a}x ${zeichen} ${b} = ${rechts}`,
      x,
      `x = ${x}`,
      `Bringe ${b} auf die andere Seite und teile danach durch ${a}.`,
      `${a}x = ${rechts} ${minus ? '+' : '-'} ${b} = ${a * x}, also x = ${x}.`,
      thema
    );
  }

  if (art === 'pythagoras') {
    const triple = wahl([[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [9, 12, 15], [7, 24, 25]]);
    const [a, b, c] = triple;
    if (Math.random() < 0.5) {
      return aufgabe(
        `Ein rechtwinkliges Dreieck hat die Katheten ${a} cm und ${b} cm. Wie lang ist die Hypotenuse?`,
        c,
        `${c} cm`,
        'Nutze a² + b² = c².',
        `${a}² + ${b}² = ${a * a} + ${b * b} = ${c * c}, also c = ${c} cm.`,
        thema
      );
    }
    const gegeben = Math.random() < 0.5 ? a : b;
    const gesucht = gegeben === a ? b : a;
    return aufgabe(
      `Ein rechtwinkliges Dreieck hat die Hypotenuse ${c} cm und eine Kathete ${gegeben} cm. Wie lang ist die andere Kathete?`,
      gesucht,
      `${gesucht} cm`,
      'Nutze a² + b² = c² und ziehe dann die Wurzel.',
      `Die andere Kathete ist ${gesucht} cm, denn ${gegeben}² + ${gesucht}² = ${gegeben * gegeben} + ${gesucht * gesucht} = ${c * c}.`,
      thema
    );
  }

  if (art === 'flaeche') {
    if (/quadrat/.test(String(thema).toLowerCase())) {
      const a = zufall(4, 25);
      return aufgabe(
        `Ein Quadrat hat die Seitenlänge ${a} cm. Wie groß ist der Flächeninhalt?`,
        a * a,
        `${a * a} cm²`,
        'Flächeninhalt eines Quadrats = Seite × Seite.',
        `${a} cm × ${a} cm = ${a * a} cm².`,
        thema
      );
    }
    const a = zufall(4, 25);
    const b = zufall(3, 18);
    return aufgabe(
      `Ein Rechteck ist ${a} cm lang und ${b} cm breit. Wie groß ist der Flächeninhalt?`,
      a * b,
      `${a * b} cm²`,
      'Flächeninhalt eines Rechtecks = Länge × Breite.',
      `${a} cm × ${b} cm = ${a * b} cm².`,
      thema
    );
  }

  if (art === 'umfang') {
    const a = zufall(4, 25);
    const b = zufall(3, 18);
    return aufgabe(
      `Ein Rechteck ist ${a} cm lang und ${b} cm breit. Wie groß ist der Umfang?`,
      2 * (a + b),
      `${2 * (a + b)} cm`,
      'Umfang eines Rechtecks = 2 × (Länge + Breite).',
      `2 × (${a} + ${b}) = 2 × ${a + b} = ${2 * (a + b)} cm.`,
      thema
    );
  }

  if (art === 'volumen') {
    const a = zufall(3, 15);
    const b = zufall(2, 12);
    const c = zufall(2, 10);
    return aufgabe(
      `Ein Quader hat die Maße ${a} cm, ${b} cm und ${c} cm. Wie groß ist sein Volumen?`,
      a * b * c,
      `${a * b * c} cm³`,
      'Volumen eines Quaders = Länge × Breite × Höhe.',
      `${a} × ${b} × ${c} = ${a * b * c} cm³.`,
      thema
    );
  }

  if (art === 'durchschnitt') {
    const werte = [zufall(4, 20), zufall(4, 20), zufall(4, 20), zufall(4, 20)];
    const summe = werte.reduce((a, b) => a + b, 0);
    return aufgabe(
      `Berechne den Durchschnitt von ${werte.join(', ')}.`,
      summe / 4,
      fmt(summe / 4),
      'Durchschnitt = Summe aller Werte ÷ Anzahl der Werte.',
      `Die Summe ist ${summe}. ${summe} ÷ 4 = ${fmt(summe / 4)}.`,
      thema
    );
  }

  if (art === 'geschwindigkeit') {
    const v = zufall(20, 90);
    const t = zufall(2, 6);
    const s = v * t;
    return aufgabe(
      `Ein Zug fährt ${s} km in ${t} Stunden. Wie hoch ist die Durchschnittsgeschwindigkeit?`,
      v,
      `${v} km/h`,
      'Geschwindigkeit = Weg ÷ Zeit.',
      `${s} km ÷ ${t} h = ${v} km/h.`,
      thema
    );
  }

  // Allgemeines Rechnen für Begriffe wie „Mathe“ oder „Rechnen“.
  const a = zufall(20, 120);
  const b = zufall(3, 19);
  const operation = wahl(['+', '-', '×', '÷']);
  if (operation === '+') {
    return aufgabe(`${a} + ${b}`, a + b, fmt(a + b), 'Addiere Schritt für Schritt.', `${a} + ${b} = ${fmt(a + b)}.`, thema);
  }
  if (operation === '-') {
    return aufgabe(`${a} - ${b}`, a - b, fmt(a - b), 'Subtrahiere Schritt für Schritt.', `${a} - ${b} = ${fmt(a - b)}.`, thema);
  }
  if (operation === '×') {
    return aufgabe(`${a} × ${b}`, a * b, fmt(a * b), 'Zerlege eine Zahl in Zehner und Einer.', `${a} × ${b} = ${fmt(a * b)}.`, thema);
  }
  const quotient = zufall(4, 15);
  const dividend = b * quotient;
  return aufgabe(`${dividend} ÷ ${b}`, quotient, fmt(quotient), `Frage dich: ${b} × wie viel ergibt ${dividend}?`, `${dividend} ÷ ${b} = ${quotient}.`, thema);
}

const { heftRoute } = require("./heft-server");
const { kontoRoute } = require("./konto-server");

const server = http.createServer(async (req, res) => {
  // Hefteintraege, Ordner, Notizen und Aufgaben aus dem Heft (siehe heft-server.js)
  if (req.url.startsWith("/api/heft")) return heftRoute(req, res);
  // Anmelden, Registrieren, Fortschritt pro Konto (siehe konto-server.js)
  if (req.url.startsWith("/api/konto/")) return kontoRoute(req, res);

  // Healthcheck — wird auch vom Kurs-Check genutzt
  if (req.method === 'GET' && req.url === '/api/health') {
    return json(res, 200, { ok: true });
  }

  // Fortschritt lesen
  if (req.method === 'GET' && req.url === '/api/fortschritt') {
    return json(res, 200, lesen());
  }

  // Fortschritt speichern
  if (req.method === 'POST' && req.url === '/api/fortschritt') {
    try {
      const daten = JSON.parse(await readBody(req, 10000));
      schreiben({
        richtig: Number(daten.richtig) || 0,
        gesamt: Number(daten.gesamt) || 0,
        stand: new Date().toISOString()
      });
      return json(res, 200, { gespeichert: true });
    } catch (e) {
      return json(res, 400, { fehler: 'Ungueltiges JSON' });
    }
  }

  // Aufgabe zu einem selbst gewaehlten Thema erstellen – Pi zuerst, lokaler Fallback danach
  if (req.method === 'POST' && req.url === '/api/aufgabe/erstellen') {
    try {
      const daten = JSON.parse(await readBody(req));
      const thema = String(daten.thema || '').trim().slice(0, 120);
      if (!thema) return json(res, 400, { fehler: 'Bitte gib ein Thema ein.' });

      // Schwierigkeit waehlt der Nutzer selbst (leicht, mittel, schwer). Unbekanntes = mittel.
      // Die drei Stufen muessen sich klar unterscheiden: Anzahl der Schritte, Zahlen, Einkleidung.
      const stufenText = {
        leicht: `LEICHT.
- Die einfachste sinnvolle Aufgabe zu diesem Thema: Grundwissen abfragen oder Werte direkt in die Grundformel einsetzen. Hoechstens ZWEI kleine Schritte.
- Nur kleine, glatte ganze Zahlen. Das Ergebnis ist eine ganze Zahl.
- Keine Geschichte drumherum, die Aufgabe ist ein kurzer Satz.`,
        mittel: `MITTEL.
- Typische Uebungsaufgabe aus dem Schulbuch mit ZWEI bis DREI Schritten, z. B. Formel umstellen, Klammern aufloesen oder eine kurze Sachaufgabe (hoechstens zwei Saetze).
- Groessere Zahlen oder Kommazahlen kommen vor, das Ergebnis geht aber glatt auf.
- Deutlich schwerer als reines Einsetzen. Aber KEINE verschachtelte Aufgabe mit mehreren Bedingungen, das waere schon schwer.`,
        schwer: `SEHR SCHWER (Niveau Klassenarbeit Klasse 10-12, letzte Aufgabe).
- VIER bis FUENF Schritte, als Sachaufgabe eingekleidet. Der Schueler muss den Ansatz selbst finden und eine Gleichung aufstellen.
- Rueckwaertsdenken, Umstellen der Formel UND zwei Ideen kombinieren. Eine typische Falle einbauen, bei der der naheliegende Rechenweg falsch ist.
- Die Aufgabe muss trotzdem eindeutig loesbar sein. Wenn du dich verrechnest, ist die Aufgabe wertlos: Baue sie deshalb streng rueckwaerts aus der Loesung.`
      };
      const stufe = Object.keys(stufenText).includes(daten.stufe) ? daten.stufe : 'mittel';

      // Anzahl: ohne Angabe eine Aufgabe (wie bisher), sonst 1 bis 5 in einer Runde
      const alsListe = daten.anzahl !== undefined;
      const anzahl = Math.min(5, Math.max(1, Math.round(Number(daten.anzahl)) || 1));
      const vermeiden = (Array.isArray(daten.vermeiden) ? daten.vermeiden : [])
        .map((f) => String(f || '').replace(/\s+/g, ' ').trim().slice(0, 200))
        .filter(Boolean)
        .slice(-15);
      const schluessel = (frage) => String(frage).toLowerCase().replace(/\s+/g, ' ').trim();
      const antworte = (liste, extra) => {
        const fertig = liste.map((a) => ({ ...a, ...extra }));
        return json(res, 200, alsListe ? { aufgaben: fertig, thema, ...extra } : fertig[0]);
      };

      // Bei einer Runde zwei Aufgaben mehr bestellen: Aufgaben, bei denen Pi sich in der
      // Loesung selbst korrigiert oder widerspricht, werden unten aussortiert.
      const bestellt = anzahl > 1 ? anzahl + 2 : 1;
      const unsicher = (a) => a.erklaerung.length > 700
        || /\b(moment|widerspruch|hm+|ugh|nochmal|rechne neu|ich gebe auf|ich nehme|ich waehle|ich wähle|lass mich|lasse mich)\b/i.test(a.erklaerung);

      const prompt = `Du bist ein Lern-Tutor fuer Schueler (Klasse 9-12).
Erstelle genau ${bestellt} ${bestellt === 1 ? 'Uebungsaufgabe' : 'VERSCHIEDENE Uebungsaufgaben'} zum Thema: "${thema}".
Schwierigkeit: ${stufenText[stufe]}. Halte dich bei jeder Aufgabe genau an diese Schwierigkeit.
Jede Aufgabe muss fachlich richtig, eindeutig und verstaendlich sein. Rechne jede Loesung nach.
${bestellt > 1 ? 'Die Aufgaben muessen sich deutlich unterscheiden: andere Zahlen, andere Situation und, wo es geht, ein anderer Aufgabentyp. Keine Aufgabe darf nur eine Umformulierung einer anderen sein.\n' : ''}${vermeiden.length ? `Diese Aufgaben gab es schon, erstelle keine davon noch einmal:\n${vermeiden.map((f) => `- ${f}`).join('\n')}\n` : ''}Gib NUR ein JSON-Objekt zurueck (ohne Markdown) in genau dieser Form:
{"aufgaben":[{"frage":"...","erklaerung":"...","musterAntwort":"...","hinweis":"..."}]}
- aufgaben: genau ${bestellt} Eintraege.
- frage: der VOLLSTAENDIGE Aufgabentext mit allen Angaben und Zahlen, die man zum Loesen braucht, und am Ende genau EINE Frage nach genau EINEM Ergebnis (eine Zahl oder ein kurzer Begriff). Keine Teilaufgaben, kein "erklaere" oder "begruende".
- erklaerung: der Loesungsweg zur frage, Schritt fuer Schritt gerechnet, in 1-3 kurzen Saetzen. Nur der fertige richtige Weg: keine Wiederholung des Aufgabentexts, keine Korrekturen, kein "Moment" oder "Rueckwaerts".
- musterAntwort: genau das Endergebnis aus der erklaerung, kurz, bei Zahlen nach Moeglichkeit mit Einheit. Sie darf der erklaerung nie widersprechen.
- hinweis: hilft weiter, ohne die Loesung zu verraten.
Waehle die Zahlen so, dass die Ergebnisse glatt aufgehen oder hoechstens zwei Nachkommastellen haben und keine Personen oder Stueckzahlen gerundet werden muessen. Rechne jede Aufgabe vor dem Aufschreiben selbst durch.
Keine weiteren Felder.`;

      try {
        const ki = await piJson(prompt);
        const roh = Array.isArray(ki.aufgaben) ? ki.aufgaben : [ki];
        const gesehen = new Set(vermeiden.map(schluessel));
        const liste = [];
        for (const eintrag of roh) {
          const a = {
            frage: String((eintrag && eintrag.frage) || '').trim(),
            musterAntwort: String((eintrag && eintrag.musterAntwort) ?? '').trim(),
            hinweis: String((eintrag && eintrag.hinweis) || '').trim(),
            erklaerung: String((eintrag && eintrag.erklaerung) || '').trim(),
            thema
          };
          if (!a.frage || !a.musterAntwort || unsicher(a) || gesehen.has(schluessel(a.frage))) continue;
          gesehen.add(schluessel(a.frage));
          liste.push(a);
          if (liste.length === anzahl) break;
        }
        if (liste.length === 0) {
          throw new Error('Pi hat keine vollstaendige Aufgabe geliefert.');
        }
        return antworte(liste, { stufe, quelle: 'Pi' });
      } catch (piFehler) {
        if (erkenneThema(thema)) {
          // Lokaler Ersatz: kennt keine Stufen, deshalb wird keine Stufe gemeldet
          const gesehen = new Set(vermeiden.map(schluessel));
          const liste = [];
          for (let versuch = 0; versuch < 60 && liste.length < anzahl; versuch++) {
            const lokal = erstelleAufgabe(thema);
            if (gesehen.has(schluessel(lokal.frage))) continue;
            gesehen.add(schluessel(lokal.frage));
            liste.push(lokal);
          }
          if (liste.length > 0) {
            return antworte(liste, {
              quelle: 'Lokal',
              fallback: true,
              piFehler: String(piFehler.message || 'Pi nicht erreichbar').slice(0, 160)
            });
          }
        }
        return json(res, 502, {
          fehler: `Pi konnte zu „${thema}“ keine Aufgabe erstellen: ${String(piFehler.message || 'unbekannter Fehler').slice(0, 200)}`
        });
      }
    } catch (e) {
      return json(res, 400, { fehler: 'Ungueltige Anfrage' });
    }
  }

  // Antwort pruefen – Pi zuerst, lokale Zahlenpruefung als Fallback
  if (req.method === 'POST' && req.url === '/api/antwort/pruefen') {
    try {
      const daten = JSON.parse(await readBody(req));
      const nutzerAntwort = String(daten.nutzerAntwort || '').trim();
      const muster = String(daten.musterAntwort || '').trim();
      const erklaerung = String(daten.erklaerung || '').trim();
      const frage = String(daten.frage || '').trim();
      const thema = String(daten.thema || '').trim();

      if (!nutzerAntwort) return json(res, 400, { fehler: 'Bitte gib eine Antwort ein.' });
      if (!muster) return json(res, 400, { fehler: 'Die Aufgabe hat keine Musterloesung.' });

      const prompt = `Du bist ein fairer Lern-Tutor fuer Schueler (Klasse 9-12).
Pruefe die Antwort des Schuelers.

Thema: ${thema}
Aufgabe: ${frage}
Musterloesung: ${muster}
Erwarteter Loesungsweg: ${erklaerung}
Antwort des Schuelers: ${nutzerAntwort}

Bewerte tolerant und fair:
- Akzeptiere Komma statt Punkt, Leerzeichen, Einheiten, "x = 5", gleichwertige Formulierungen und sinnvolle Rundungen.
- Eine inhaltlich falsche Antwort ist falsch.
Gib NUR ein JSON-Objekt zurueck (ohne Markdown) mit genau diesen Feldern:
{"richtig":true,"feedback":"..."}
feedback: 1-3 Saetze. Bei falsch: kurz sagen, was statt dessen richtig ist und warum. Wiederhole die Aufgabe nicht mit abweichenden Zahlen oder Woertern.`;

      try {
        const ki = await piJson(prompt);
        return json(res, 200, {
          richtig: ki.richtig === true || ki.richtig === 'true',
          feedback: String(ki.feedback || '').trim() || (ki.richtig === true ? 'Richtig!' : 'Leider nicht richtig.'),
          quelle: 'Pi'
        });
      } catch (piFehler) {
        const antwort = parseZahl(nutzerAntwort);
        const erwartet = parseZahl(muster);
        if (Number.isNaN(antwort) || Number.isNaN(erwartet)) {
          return json(res, 200, {
            richtig: false,
            feedback: `Pi ist gerade nicht erreichbar. Bitte gib eine Zahl ein. Die gesuchte Antwort ist ${muster}.`,
            quelle: 'Lokal',
            fallback: true
          });
        }
        const richtig = Math.abs(antwort - erwartet) < 0.011;
        const feedback = richtig
          ? `Richtig! ${wahl(['Stark!', 'Gut gemacht!', 'Das sitzt!', 'Weiter so!'])} (Pi war nicht erreichbar, lokale Pruefung.)`
          : `Leider falsch. Richtig ist ${muster}. ${erklaerung} (Pi war nicht erreichbar, lokale Pruefung.)`;
        return json(res, 200, { richtig, feedback, quelle: 'Lokal', fallback: true });
      }
    } catch (e) {
      return json(res, 400, { fehler: 'Ungueltige Anfrage' });
    }
  }

  // Webseite aus dem Ordner web/ ausliefern (damit die App auch zu Hause mit "npm start" laeuft;
  // im Kurs liefert der Kurs-Server web/ selbst aus)
  if ((req.method === 'GET' || req.method === 'HEAD') && !req.url.startsWith('/api')) {
    return webDatei(req, res);
  }

  json(res, 404, { fehler: 'Route nicht gefunden', hinweis: 'Routen brauchen das Praefix /api/' });
});

const WEB = path.join(__dirname, 'web');
const TYPEN = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8'
};
function webDatei(req, res) {
  let pfad;
  try { pfad = decodeURIComponent(req.url.split('?')[0]); } catch (e) { return json(res, 400, { fehler: 'Ungueltige Adresse' }); }
  if (pfad.endsWith('/')) pfad += 'index.html';
  const datei = path.join(WEB, path.normalize(pfad));
  if (datei !== WEB && !datei.startsWith(WEB + path.sep)) return json(res, 403, { fehler: 'Verboten' }); // nicht aus web/ heraus
  fs.stat(datei, (fehler, info) => {
    if (fehler || !info.isFile()) return json(res, 404, { fehler: 'Datei nicht gefunden' });
    res.writeHead(200, { 'Content-Type': TYPEN[path.extname(datei).toLowerCase()] || 'application/octet-stream', 'Content-Length': info.size, 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(datei).pipe(res);
  });
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Backend laeuft auf Port ${PORT}`);
  console.log('App im Browser: http://localhost:' + PORT + '/');
  console.log('Test: curl http://localhost:8000/api/health');
});

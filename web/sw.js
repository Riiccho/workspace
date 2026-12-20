// Service Worker für Mathe-Training: Damit startet die App auch ohne Internet.
//
// Regel: Mit Internet kommt immer die neueste Version vom Server (Änderungen sieht man also
// sofort), und sie wird nebenbei gespeichert. Ohne Internet (oder wenn der Server länger als
// 4 Sekunden braucht) kommt die zuletzt gespeicherte Version.
// Alles unter /api/ (KI-Aufgaben, Heft, Konto) geht immer direkt zum Server und wird nie gespeichert.
const CACHE = "mathe-training-v5";
const WARTEZEIT = 4000;
const DATEIEN = [
  "./", "index.html", "app.js", "heft.js", "werkzeuge.js", "musik.js", "konto.js", "sampler-pakete.js", "sampler.js", "grossformat.js", "umzug.js",
  "hiphop-80er.css", "sampler-look.css", "hiphop-wand.svg", "manifest.json",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // jede Datei einzeln: Fehlt eine, wird sie beim nächsten Laden gespeichert
    await Promise.all(DATEIEN.map(async (datei) => {
      try {
        const antwort = await fetch(datei, { cache: "no-cache" });
        if (antwort.ok) await cache.put(datei, antwort);
      } catch (e) { /* später */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const namen = await caches.keys();
    await Promise.all(namen.filter((n) => n.startsWith("mathe-training-") && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const anfrage = event.request;
  if (anfrage.method !== "GET") return;
  const url = new URL(anfrage.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (url.searchParams.has("anmelden")) return; // neu beim Kurs anmelden: direkt zum Server
  event.respondWith(netzZuerst(event, anfrage, anfrage.mode === "navigate"));
});

async function ausSpeicher(anfrage, istSeite) {
  const cache = await caches.open(CACHE);
  const treffer = await cache.match(anfrage, { ignoreSearch: istSeite });
  if (treffer || !istSeite) return treffer;
  return (await cache.match("./")) || cache.match("index.html");
}

function netzZuerst(event, anfrage, istSeite) {
  let speichern = Promise.resolve();
  const vomNetz = fetch(anfrage).then((antwort) => {
    if (antwort.ok && antwort.type === "basic") {
      const kopie = antwort.clone();
      speichern = caches.open(CACHE).then((c) => c.put(anfrage, kopie)).catch(() => {});
    }
    return antwort;
  });
  event.waitUntil(vomNetz.then(() => speichern, () => {}));

  return new Promise((fertig) => {
    let erledigt = false;
    const nimm = (antwort) => {
      if (!erledigt && antwort) {
        erledigt = true;
        fertig(antwort);
      }
      return Boolean(antwort);
    };
    const ersatz = async () => nimm(await ausSpeicher(anfrage, istSeite));
    const uhr = setTimeout(ersatz, WARTEZEIT);
    vomNetz.then(async (antwort) => {
      clearTimeout(uhr);
      // Kurs-Login abgelaufen (401) oder Server kaputt: lieber die gespeicherte Version zeigen
      if (antwort.status === 401 || antwort.status >= 500) {
        if (await ersatz()) return;
      }
      nimm(antwort);
    }, async () => {
      clearTimeout(uhr);
      if (!(await ersatz())) nimm(Response.error());
    });
  });
}

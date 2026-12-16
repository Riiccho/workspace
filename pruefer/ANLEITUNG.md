# Fehler-Pruefer fuer die Mathe-Lern-App

Starten (nach jedem Schritt aus PROMPTS.md):

    cd ~/workspace/pruefer
    node pruefen.js            # prueft die Seite
    node pruefen.js --server   # prueft zusaetzlich, ob das Backend auf Port 8000 laeuft

Am Ende steht eine Liste "Das muss repariert werden". Gib sie der KI:
"Repariere diese Fehler der Reihe nach."

Was geprueft wird:
- Quelltext: Platzhalter/TODO, Syntaxfehler, doppelte IDs, fehlende Elemente, [hidden]-CSS, fetch ohne location.origin, /api/health
- Aufgaben: Felder gefuellt, Ergebnis stimmt mit dem Rechenweg ueberein (unabhaengig nachgerechnet), mindestens 20 Aufgaben pro Thema
- Funktionen: Eingaben wie "12,5", "12.5", "+2", "15 %" werden gelesen; vier Antworten sind verschieden, genau eine richtig, Position wechselt
- Durchklicken: richtig/falsch-Feedback, Erklaerung, Tipp, Wiederholung, Themenwahl, Zurueck-Button, JavaScript-Fehler

Grenzen: Der Pruefer kann Textaufgaben nur nachrechnen, wenn im Rechenweg eine Rechnung steht
(dann steht ein HINWEIS). Aussehen, Handy-Layout, Mikrofon und Mini-Spiele pruefst du selbst.
Neue Funktionen (Level, Muenzen, Einstellungen) kann man hier als neue Pruefungen ergaenzen:
sag der KI "Erweitere pruefer/pruefen.js um Tests fuer <Funktion>".

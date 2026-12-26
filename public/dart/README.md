# Darts mit Kamera

Eigenständige Web-App, unabhängig von der Drohnenlage (kein gemeinsamer Code, keine gemeinsamen Daten).
Reines JavaScript ohne Build-Schritt und ohne Bibliotheken.

- **Kamera:** `vision.js` sucht die Scheibe, eicht sie und findet neue Pfeile per Differenzbild. Alles läuft auf dem Gerät, es werden keine Bilder übertragen.
- **Spiele:** `engine.js` mit 501 & Co., Cricket, Rund um die Uhr, Shanghai, Killer, Halve It, High Score, Bob’s 27, Zieltraining und Checkout-Training.
- **Statistik und Trainer:** `coach.js`
- **Konten:** `store.js`. Daten liegen verschlüsselt (Schlüssel aus Name und Kennwort) im Browser. Auf ein anderes Gerät kommen sie über „Sicherung“, oder automatisch, wenn die App als Claude-Artefakt läuft.

## Tests
```bash
node --test tools/dart-test/engine.test.mjs tools/dart-test/watcher.test.mjs   # Regeln, Statistik, Ablauf vor der Kamera
sh tools/dart-test/run.sh 10                                                     # Genauigkeit auf künstlichen Bildern
node tools/dart-test/e2e.cjs                                                     # ganze App im Browser (braucht Playwright)
node tools/dart-test/zoom.cjs                                                     # Kamerazoom, Licht, Objektiv, Drehen
```

## Kamera einrichten

Die App vergleicht einmal alle Rückkameras (`bestLens`), stellt den Kamerazoom ein und misst die Scheibe laufend aus; ein Tipp auf „Los geht's“ genügt. Beim nächsten Spiel sucht `locate` die Scheibe selbst. „Von Hand“ öffnet die vier Eichpunkte.

## Wackeln und Verrutschen

`track.js` rechnet jedes Bild auf das Standbild der Einrichtung zurück (Lucas-Kanade, Homographie). Erst danach wird verglichen. Bei großen Sprüngen meldet der `Watcher` `lost`, die Scheibe wird neu gesucht und das Spiel läuft weiter. Der Autofokus wird festgehalten, wo das Gerät es zulässt. `node tools/dart-test/shake.mjs` misst die Genauigkeit.

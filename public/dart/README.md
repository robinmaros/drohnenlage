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

Vollbild mit laufender Schnellsuche (`detectBoard(img, true)`). Der Zoom nutzt zuerst den Zoom der Kamera (`MediaStreamTrack`-Fähigkeit `zoom`), darüber hinaus und auf Geräten ohne diese Fähigkeit den Bildausschnitt. Objektiv, Kamerazoom und Licht werden mit der Eichung gespeichert und beim nächsten Spiel wiederhergestellt.

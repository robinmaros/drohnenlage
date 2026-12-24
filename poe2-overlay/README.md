# PoE2 Build Overlay

Overlay für Path of Exile 2 (Windows): beschreibt man seinen Wunsch-Build, plant es den Skilltree,
bewertet Ausrüstung und markiert Loot am Boden.

> This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

## Starten

**Fertiges Paket:** ZIP entpacken, `PoE2 Build Overlay.exe` starten. Das Programm ist nicht signiert,
Windows zeigt deshalb eine SmartScreen-Warnung („Weitere Informationen“ → „Trotzdem ausführen“).

**Aus dem Quellcode:** [Node.js](https://nodejs.org) 22 oder neuer installieren, dann in diesem Ordner:

```
npm install
npm start
```

Ein eigenes Windows-Paket entsteht mit `npm run build` im Ordner `dist`.

**Wichtig:** Path of Exile 2 auf **Randloses Fenster** stellen. Im exklusiven Vollbild ist kein Overlay sichtbar.

## Bedienung

| Taste | Wirkung |
| --- | --- |
| F7 | Loot am Boden scannen und markieren |
| F8 | Fenster ein- und ausblenden |
| F9 | Nächste Passivpunkte einblenden |
| Strg+C über einem Gegenstand | Gegenstand bewerten |

Alle F-Tasten lassen sich in den Optionen ändern. Dort kann auch jeder Druck auf Alt einen Scan auslösen,
passend zum Einblenden der Itemnamen im Spiel.

1. **Build:** Wunsch frei beschreiben, Rückfragen beantworten, mit Reglern nachstellen.
2. **Skilltree:** nächste Punkte oder kompletter Plan. Gesetzte Punkte kommen aus der Logdatei des Spiels,
   per Klick oder aus einem Path-of-Building-Code. Der Plan rechnet ab dem Stand neu.
3. **Ausrüstung:** jedes getragene Teil einmal mit Strg+C prüfen und „Trage ich“ wählen. Danach zeigt die Liste,
   was zuerst ersetzt werden sollte, und jeder neue Fund wird damit verglichen.
4. **Loot:** Wertvoll, Evtl. wertvoll, Gut für dich, Mitnehmen, Irrelevant.

## Was es liest und was nicht

- Bildschirm: ein Bild pro Tastendruck. Zwischenablage: einmal pro Strg+C. Logdatei `Client.txt`: fortlaufend.
- Keine Eingaben an das Spiel, kein Zugriff auf Speicher oder Spieldateien.
- Kein automatischer Dauerscan: Die [Regeln von GGG](https://www.pathofexile.com/developer/docs) erlauben das Lesen
  von Bildschirm und Zwischenablage nur einmal pro Tastendruck.
- Ins Internet geht nur die Preisabfrage bei poe2scout.com.

## Grenzen

- Die Empfehlungen sind Näherungen aus gewichteten Werten, keine Schadensberechnung wie in Path of Building.
- Seltene Gegenstände bekommen den Hinweis „auf der Handelsseite prüfen“, keinen Preis.
- Bei nicht identifizierten Uniques nennt das Overlay das teuerste, das zur Basis passt.
- Die Seltenheit am Boden wird an der Textfarbe erkannt. Loot-Filter mit eigenen Textfarben können das verfälschen.
- Knotennamen im Skilltree sind englisch.

## Entwicklung

`npm test` prüft die Kernlogik. Nach einem Spiel-Patch neue Daten aus einem Klon von
[PathOfBuilding-PoE2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) erzeugen:

```
python3 tools/build-data.py <Klon>/src
```

Herkunft und Lizenzen: [LICENSES.md](LICENSES.md)

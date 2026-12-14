# Drohnenlage

Lagekarte zur Koordination bei Drohnensichtungen (z. B. rund um den Flughafen Köln/Bonn).
Läuft als **Web-App (PWA)** auf Android **und** iPhone: Man öffnet nur einen Link und kann die App
dann zum Startbildschirm hinzufügen. Es gibt keinen App Store und keine APK.

## Funktionen
- **Karte:** OpenStreetMap, Satellit (Esri) und Topografisch, umschaltbar oben rechts
- **Live-Ortung** aller Teilnehmer über das Handy-GPS, mit **Blickrichtungskegel** (Kompass)
- **Kompass** unten links mit Gradzahl. Antippen aktiviert ihn, beim iPhone nötig.
- **Pings:** 🛸 Drohne, ❓ Verdacht, 🚩 Posten, ℹ️ Info. Setzen geht über den roten Knopf oder durch langes Drücken auf die Karte.
  Bei einer Drohnensichtung bekommen alle Alarmton, Vibration und eine Meldung mit Entfernung.
- **🎯 Ziel:** Im Ping-Popup antippen. Ein Banner zeigt dann Entfernung, Kurs und einen Pfeil relativ zur eigenen Blickrichtung.
- **🧭 Peilung:** Die Kamera öffnet sich mit Fadenkreuz. Handy auf die Drohne richten und „Peilung senden“ drücken.
  Auf der Karte erscheint eine Linie in diese Richtung. Peilen **zwei Personen** von verschiedenen Orten,
  berechnet die App den **Kreuzpeilungspunkt ✖** als geschätzte Drohnenposition. Diesen kann man mit einem Tipp als Drohne melden.
- **Räume** mit Code und Passwort. Wer den Raum erstellt, ist **Besitzer**:
  - legt **feste Kilometerringe für alle** fest, entweder selbst gewählt oder automatisch (Anzahl × Abstand),
    um den Flughafen, die eigene Position, einen Punkt auf der Karte oder **automatisch um die neueste Drohnensichtung**
  - kann alle Pings löschen
  - Alle anderen können sich zusätzlich **eigene Ringe** anlegen, die nur sie selbst sehen.
- **Chat** im Raum. Sichtungen und Peilungen erscheinen dort automatisch als Meldung.
- Teilnehmerliste mit Entfernung und Richtung zu jedem Teilnehmer, Bildschirm-wach-halten, Einladungslink teilen

## Wichtig zu wissen
- **HTTPS ist Pflicht.** Ohne HTTPS geben Handys weder GPS noch Kompass oder Kamera frei.
- Der Standort wird nur gesendet, **solange die App offen ist**. Das ist eine Grenze von Web-Apps.
  Deshalb ist „Bildschirm anlassen“ standardmäßig aktiv.
- Kompass: Beim ersten Mal das Handy in Form einer 8 schwenken, damit sich der Sensor kalibriert. Metall und Autos in der Nähe stören die Messung.
- Pings verschwinden nach 4 Stunden, Peilungen nach 15 Minuten. Einstellbar über `PING_TTL_MIN` und `BEARING_TTL_MIN`.
- Die OSM-Karte ist für kleine Gruppen in Ordnung. Für einen großen Dauerbetrieb sollte ein eigener Kartenanbieter eingetragen werden.

## Lokal starten (zum Ausprobieren)
```bash
npm install
npm start          # -> http://localhost:3000
```
Für Handys im gleichen Netz braucht man HTTPS, z. B. mit `npx cloudflared tunnel --url http://localhost:3000`.

## Online stellen (für alle per Link)

**Empfohlen: eigener kleiner Server** (z. B. Hetzner oder netcup, ca. 4–5 €/Monat) mit Docker und einer Domain:
1. Einen DNS-Eintrag (A-Record) anlegen, z. B. `lage.deine-domain.de` → IP des Servers
2. Diesen Ordner auf den Server kopieren und dort ausführen:
   ```bash
   DOMAIN=lage.deine-domain.de docker compose up -d
   ```
3. Fertig: `https://lage.deine-domain.de`. Das HTTPS-Zertifikat holt Caddy automatisch.

**Alternative ohne eigenen Server:** Render.com, Railway oder Fly.io. Dort das Repo verbinden;
das `Dockerfile` wird erkannt. Bei kostenlosen Tarifen „schläft“ die App nach einer Weile, und ohne
gebuchten Speicher (Volume) gehen Räume, Ringe und Chat bei Neustarts verloren.

## Auf dem Handy installieren
- **Android (Chrome):** Link öffnen → Menü ⋮ → „App installieren“ oder „Zum Startbildschirm hinzufügen“
- **iPhone (Safari):** Link öffnen → Teilen-Symbol → „Zum Home-Bildschirm“
- Beim ersten Start **Standort**, **Bewegung & Ausrichtung** (Kompass) und für die Peilung die **Kamera** erlauben.

## Aufbau
- `server.js`: Node.js-Server mit Express und WebSocket. Räume werden in `data/rooms.json` gespeichert.
- `public/`: die App selbst (Leaflet-Karte, ohne Build-Schritt)

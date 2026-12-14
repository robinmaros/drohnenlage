# Drohnenlage

Lagekarte zur Koordination bei Drohnensichtungen (z. B. rund um den Flughafen Köln/Bonn).
Läuft als **Web-App** auf Android **und** iPhone: Man öffnet nur einen Link und kann die App dann
zum Startbildschirm hinzufügen. **Komplett kostenlos:** Die App liegt auf GitHub Pages, die Echtzeitdaten
laufen über Google Firebase im Gratis-Tarif „Spark“, ohne Kreditkarte.

## Funktionen
- **Zugangssperre:** Beim ersten Start braucht jedes Gerät den gemeinsamen Benutzernamen und das Passwort.
  Die Prüfung macht die Datenbank; im Code steht kein Passwort. Groß-/Kleinschreibung spielt keine Rolle.
  Abmelden geht über das Menü.
- **Karte:** OpenStreetMap, Satellit und Topografisch, umschaltbar oben rechts
- **Live-Ortung** aller Teilnehmer über das Handy-GPS, mit **Blickrichtungskegel** (Kompass)
- **Kompass** unten links. Antippen aktiviert ihn, beim iPhone nötig.
- **Pings:** 🛸 Drohne, 🎮 Pilot, ❓ Verdacht, 🚩 Posten, ℹ️ Info. Drohne und Pilot tragen die **Sichtungszeit**
  (auch nachträglich einstellbar) und lassen sich **verschieben**: Eine gestrichelte Pfeillinie mit Uhrzeiten zeigt den bisherigen Weg. Setzen über den roten Knopf oder durch langes Drücken auf die Karte.
  Bei einer Drohnensichtung bekommen alle Alarmton, Vibration und eine Meldung mit Entfernung.
- **🎯 Ziel:** zeigt Entfernung, Kurs und einen Pfeil zum Ping
- **👤 Person hinschicken:** über einen Ping, eine Kreuzpeilung oder langes Drücken auf die Karte. Die Person
  bekommt einen Alarm, alle sehen die **Straßenroute** (Auto, zu Fuß, Fahrrad) mit Entfernung und Fahrzeit.
  Mit „Navi“ öffnet sich Google Maps oder Apple Karten. Die Route wird unterwegs automatisch aktualisiert.
  Routen kommen vom kostenlosen OpenStreetMap-Routingdienst der FOSSGIS (routing.openstreetmap.de).
- **🧭 Peilung:** Kamera mit Fadenkreuz. Handy auf die Drohne richten und senden.
  Peilen zwei Personen von verschiedenen Orten, berechnet die App den **Kreuzpeilungspunkt ✖**.
- **Räume** mit Code und Passwort. Der **Besitzer**:
  - legt **feste km-Ringe für alle** fest, selbst gewählt oder automatisch,
    auch **automatisch um die neueste Drohnensichtung**
  - kann alle Pings löschen
  - bekommt einen **Besitzer-Schlüssel**. Damit wird man auf einem anderen Handy wieder Besitzer,
    oder man gibt ihn einem Stellvertreter.
  - Alle anderen können sich eigene Ringe anlegen, die nur sie selbst sehen.
- **Chat.** Sichtungen und Peilungen erscheinen dort automatisch.

## Einrichtung (einmalig, ca. 15 Minuten, kostenlos)

### 1. Firebase (Datenbank)
1. https://console.firebase.google.com öffnen, mit einem Google-Konto anmelden, dann **„Projekt erstellen“** wählen,
   Name z. B. `drohnenlage`. Google Analytics wird nicht gebraucht.
2. Im Menü links: **Build → Authentication → Jetzt starten → Anmeldemethode → „Anonym“ aktivieren** → Speichern
3. **Build → Realtime Database → Datenbank erstellen**, Standort **Belgien (europe-west1)**, „Im gesperrten Modus starten“
4. In der Datenbank auf den Reiter **„Regeln“** wechseln, alles löschen, den kompletten Inhalt der Datei
   `database.rules.json` einfügen und auf **„Veröffentlichen“** klicken.
5. Das Zahnrad ⚙ öffnen, dann **Projekteinstellungen**, unten **„Meine Apps“** und das Web-Symbol `</>` wählen.
   Einen Namen eingeben (kein Hosting nötig) und auf „App registrieren“ klicken.
   Die angezeigten Werte (`apiKey`, `authDomain`, `databaseURL`, `projectId`, `appId`) in **`public/config.js`** eintragen.
   Fehlt `databaseURL`, steht sie oben in der Realtime Database (`https://…firebasedatabase.app`).

6. **Zugangssperre:** Im Reiter **„Daten“** der Realtime Database mit **+** einen Eintrag direkt unter der
   obersten Ebene anlegen: Schlüssel `appSecret`, Wert = SHA-256 von `drohnenlage-zugang|BENUTZERNAME|PASSWORT`
   (alles in Großbuchstaben). Der Wert steht **nicht** im Repository; ihn gibt es nur beim Administrator.
   Wird der Wert geändert, sind alle Geräte abgemeldet und brauchen die neuen Zugangsdaten.

### 2. GitHub Pages (Webseite)
1. Ein Repository auf github.com anlegen, z. B. `drohnenlage`, und die Projektdateien hochladen.
2. Im Repository **Settings → Pages**, bei „Source“ **GitHub Actions** wählen. Den Rest erledigt der
   mitgelieferte Workflow (`.github/workflows/pages.yml`) bei jedem Hochladen automatisch.
3. Der Link lautet dann: `https://DEIN-NAME.github.io/drohnenlage/`

## Auf dem Handy installieren
- **Android (Chrome):** Link öffnen → Menü ⋮ → „App installieren“ oder „Zum Startbildschirm hinzufügen“
- **iPhone (Safari):** Link öffnen → Teilen-Symbol → „Zum Home-Bildschirm“
- Beim ersten Start **Standort**, **Bewegung & Ausrichtung** (Kompass) und für die Peilung die **Kamera** erlauben.

## Wichtig zu wissen
- Der Standort wird nur gesendet, **solange die App offen ist**. Das ist eine Grenze von Web-Apps.
  Deshalb ist „Bildschirm anlassen“ standardmäßig an.
- Kompass: Beim ersten Mal das Handy in Form einer 8 schwenken, damit er sich kalibriert. Metall und Autos stören die Messung.
- Pings verschwinden nach 4 Stunden, Peilungen nach 15 Minuten, Offline-Teilnehmer nach 30 Minuten.
- **Grenzen des Gratis-Tarifs:** 100 gleichzeitige Verbindungen und 10 GB Datenübertragung im Monat.
  Für eine Gruppe von 10 bis 20 Leuten reicht das für Hunderte Einsatzstunden im Monat.
  Bei Überschreitung hört die Datenbank bis zum Monatsende auf; es entstehen **keine Kosten**.
- Wer Raum-Code **und** Passwort kennt, sieht alle Standorte im Raum. Das Passwort also nur an das Team geben.

## Lokal testen (für Entwickler)
```bash
npm install
npm run build:vendor   # bündelt Firebase + Leaflet nach public/vendor
npm start              # http://localhost:8080
```

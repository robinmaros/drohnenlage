# Drohnenlage

Lagekarte zur Koordination bei Drohnensichtungen. Läuft als Web-App auf Android und iPhone
und lässt sich zum Startbildschirm hinzufügen.

## Funktionen

- **Zugang** nur mit gemeinsamem Benutzernamen und Passwort
- **Räume** mit Raumname und Passwort. Im Raum darf jeder alles.
- **Ende-zu-Ende-Verschlüsselung** (AES-256-GCM): Der Schlüssel wird auf dem Gerät aus Raumname und Passwort
  abgeleitet. Die Datenbank sieht nur verschlüsselte Inhalte. Neue Räume sind immer verschlüsselt (🔒).
- **E-Akte** zum Einsatzabschluss: Bericht mit Beteiligten, Sichtungen samt Verlauf, Peilungen, Aufträgen und Protokoll,
  als PDF (Drucken) oder Datei. Wird nur auf dem Gerät erstellt.
- **Löschfrist 24 h:** Ältere Einträge werden zum Löschen vorgeschlagen. Gelöscht wird nur nach Prüfung und Bestätigung,
  abgewählte Einträge bleiben erhalten.
- **Karte:** OpenStreetMap, Satellit und Topografisch, wahlweise dunkel
- **Offizielle Drohnen-Geozonen** der DFS (dipul): Flughafen-Sperrzonen, Kontrollzonen, Flugbeschränkungsgebiete,
  temporäre Einschränkungen, jeweils zuschaltbar
- **Live-Standorte** aller Teilnehmer mit **Blickrichtung**
- **Kompass** mit Gradzahl
- **Pings:** 🛸 Drohne, 🎮 Pilot, ❓ Verdacht, 🚩 Posten, ℹ️ Info
  - Alarm bei Drohne und Pilot: roter Balken mit Entfernung und Richtung („Zeigen“ springt hin), roter Bildschirmrand, Ton und Vibration (Vibration nur Android; iPhones unterstützen das im Browser nicht)
  - Einsatzuhr: dezente Anzeige „Lage seit …“ ab der ersten Sichtung; Lagebeginn und Zeit bis zum ersten Auftrag stehen in der E-Akte
  - Bildschirm bleibt an, solange die App offen ist (abschaltbar im Menü)
  - Sichtungszeit wird auf der Karte angezeigt
  - Pings verschieben, mit gestrichelter Pfeilspur und Uhrzeiten
- **Peilung** per Kamera mit Fadenkreuz. Aus zwei Peilungen werden Position und grob die Flughöhe berechnet (Kreuzpeilung).
- **Person hinschicken:** Straßenroute mit Fahrzeit, Navigation mit Google Maps oder Apple Karten
- **Ziel:** Entfernung und Richtungspfeil zu einem Ping
- **Adresssuche** 🔍 mit Vorschlägen beim Tippen (auch Koordinaten). Treffer als Ort speichern, Ping setzen oder
  jemanden hinschicken. Suchdienst: Photon (photon.komoot.io, OpenStreetMap). Übertragen wird nur der Suchtext.
- **Kilometerringe:** frei oder automatisch, z. B. um den Flughafen oder die neueste Drohnensichtung
- **Orte:** dauerhafte, unauffällige Markierungen, z. B. Tore oder Sammelpunkte
- **Zeichnen:** Linien und Flächen, z. B. Sektoren oder Absperrungen
- **Chat.** Sichtungen, Peilungen und Aufträge erscheinen dort automatisch.
- **Teilnehmerliste** mit Entfernung und Richtung
- **Admin:** alle Räume sehen, ohne Passwort beitreten, Räume löschen, Mitglieder entfernen
- **Routen und Wegspur** der anderen, im Menü ein- und ausschaltbar
- **Am PC:** Chat und Teilnehmer als Seitenleiste neben der Karte, einzeln minimierbar

Schriften: Oswald, Inter und JetBrains Mono (SIL Open Font License, siehe `public/vendor/fonts/`), lokal eingebunden – kein Abruf bei Google.

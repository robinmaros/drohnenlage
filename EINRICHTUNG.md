# Einrichtung (einmalig)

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

7. **Admin-Zugang (optional):** genauso einen Eintrag `adminSecret` anlegen, Wert = SHA-256 von
   `drohnenlage-admin|ADMINBENUTZER|AdminPasswort` (Benutzer in Großbuchstaben, Passwort genau wie eingegeben).
   Admins sehen im Menü unter „🛡 Admin“ alle Räume, können ohne Passwort beitreten, Räume löschen
   und Mitglieder entfernen. Wird der Wert geändert, verlieren alle Geräte die Admin-Rechte.
   Beim ersten Admin-Login erzeugt die App ein Admin-Schlüsselpaar (`adminPub`, `adminKey`). Damit kann der Admin
   verschlüsselte Räume öffnen, sobald dort ein Mitglied die App einmal geöffnet hat.

> **Nach jedem Update mit geänderten Regeln** den Inhalt von `database.rules.json` erneut in den Reiter „Regeln“
> kopieren und **Veröffentlichen** drücken.

### 2. GitHub Pages (Webseite)
1. Ein Repository auf github.com anlegen, z. B. `drohnenlage`, und die Projektdateien hochladen.
2. Im Repository **Settings → Pages**, bei „Source“ **GitHub Actions** wählen. Den Rest erledigt der
   mitgelieferte Workflow (`.github/workflows/pages.yml`) bei jedem Hochladen automatisch.
3. Der Link lautet dann: `https://DEIN-NAME.github.io/drohnenlage/`



## Lokal testen (für Entwickler)
```bash
npm install
npm run build:vendor   # bündelt Firebase + Leaflet nach public/vendor
npm start              # http://localhost:8080
```

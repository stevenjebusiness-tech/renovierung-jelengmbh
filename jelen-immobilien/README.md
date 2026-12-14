# JELEN Immobilien – Website

Website für **JELEN Immobilien**, Steven Jelen, Immobilienmakler (IHK). Tätig in Bochum, Gelsenkirchen und im Ruhrgebiet.
Leitgedanke: *„Sie haben die Immobilie. Wir kümmern uns um den Rest.“*

Die Website ist ein eigenständiges Projekt. Die Website der Jelen GmbH im übergeordneten Ordner bleibt davon unberührt. Die Jelen GmbH erscheint hier nur als Kooperationspartner, in einem eigenen Abschnitt.

## Inhalt

| Bereich | Umsetzung |
|---|---|
| Startseite | Hero, Unser Ansatz mit Gegenüberstellung „Belastung → Lösung“, Bento-Leistungen, Scroll-Timeline, Kooperation Jelen GmbH mit Vorher-Nachher-Regler, Immobilienrechner, Über uns, Kontakt |
| Regionalseiten | `/immobilienmakler-bochum/`, `/immobilienmakler-gelsenkirchen/`, jeweils mit eigenen Inhalten und FAQ |
| Rechtliches | `/impressum/`, `/datenschutz/`, `/rechtliche-hinweise/`. Entwürfe mit markierten Lücken |
| Admin | `/admin/`. Geschützte Verwaltung der Kundenanfragen: Status, Notiz, Löschen |
| SEO | Titel und Beschreibungen, eine H1 je Seite, Schema.org (RealEstateAgent, FAQPage, BreadcrumbList), Open Graph, robots.txt, sitemap.xml und Canonical-URLs, sobald die Domain eingetragen ist |

**Technik:** statische HTML-Seiten (Build-Skript ohne Framework) und ein schlanker Node.js-Server ohne Web-Framework. Einzige Laufzeit-Abhängigkeit ist `nodemailer`, und auch nur für die optionale E-Mail-Benachrichtigung. Die Schriften sind lokal eingebunden. Es gibt keine Tracking-Dienste und keine Cookies für Besucher. Die Content-Security-Policy erlaubt nur eigene Ressourcen.

## Schnellstart

```bash
cd jelen-immobilien
npm install
npm run build          # erzeugt dist/
npm run hash-password  # Admin-Passwort-Hash erzeugen
ADMIN_PASSWORD_HASH='scrypt$…' FORM_SECRET=$(openssl rand -hex 32) npm start
# → http://localhost:3000  und  http://localhost:3000/admin/
npm test               # Rechner- und Validierungstests
```

## Vor der Veröffentlichung – Checkliste

1. **`site.config.json` ausfüllen:** Anschrift, Telefon, E-Mail, Rechtsform, USt-IdNr. und Domain (`siteUrl`). Danach `npm run build` ausführen.
2. **Erlaubnis nach § 34c GewO:** Erst nach Erteilung `license34c.confirmed` auf `true` setzen und Behörde, Anschrift und Datum eintragen. Solange der Wert `false` ist, kennzeichnet die Website alle Vermittlungsleistungen als „in Vorbereitung“. Die IHK-Qualifikation wird ausdrücklich nicht als Ersatz für die Erlaubnis dargestellt.
3. **Rechtstexte prüfen lassen:** Impressum, Datenschutzerklärung und rechtliche Hinweise sind Entwürfe. Alle Platzhalter sind gelb markiert. Ergänzt werden müssen unter anderem Hosting-Anbieter, E-Mail-Anbieter, Löschfrist und die Offenlegung der Verbindung zur Jelen GmbH.
4. **Porträtfoto:** In `src/pages/index.html`, Abschnitt „Über uns“, den Platzhalter durch ein `<picture>` im Format 4:5 ersetzen.
5. **Bildrechte:** Die verwendeten Projektfotos stammen aus dem Bildbestand der Jelen GmbH (`../images`). Das Nutzungsrecht sollte schriftlich bestätigt werden. Der Vorher-Nachher-Vergleich zeigt zwei verschiedene Räume und ist deshalb als illustrativ gekennzeichnet. Echte Vorher-Nachher-Paare können Sie in `scripts/images.mjs` eintragen und mit `npm run images` verarbeiten.
6. **Google Search Console / Business Profile:** Die Domain am besten per DNS bestätigen. Alternativ ist in `src/partials/layout.html` ein Platz für das Meta-Tag vorgesehen. Die Sitemap liegt unter `/sitemap.xml`, sobald `siteUrl` gesetzt ist. Für das Google Business Profile sollten Name, Anschrift und Telefonnummer exakt mit dem Impressum übereinstimmen.

## Hosting

Kontaktformular und Admin-Bereich brauchen den Node-Server. **Eine reine GitHub-Pages-Auslieferung reicht dafür nicht aus.** Geeignet sind zum Beispiel ein Node-Hosting mit **persistentem Speicher** (Render, Railway, Fly.io, ein vServer mit nginx) oder der beiliegende `Dockerfile`:

```bash
docker build --build-arg SITE_URL=https://www.ihre-domain.de -t jelen-immobilien .
docker run -p 3000:3000 -v jelen-data:/data --env-file .env jelen-immobilien
```

Alle Umgebungsvariablen stehen in `.env.example`. HTTPS stellt der Hoster bzw. der Reverse-Proxy bereit. Setzen Sie `TRUST_PROXY=1` und `FORCE_HTTPS=1`. Die Anfragen liegen in `DATA_DIR/inquiries.json` (Dateirechte 600) und müssen auf einem persistenten Volume liegen und gesichert werden.

**E-Mail-Benachrichtigung:** Sie wird aktiv, sobald `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` und `NOTIFY_TO` gesetzt sind. Ohne diese Angaben zeigt der Admin-Bereich „nicht eingerichtet“ an. Eine Funktion wird dann nicht vorgetäuscht. Die E-Mail enthält bewusst nur eine Kurzinfo, die vollständige Anfrage steht im Admin-Bereich.

## Sicherheit und Datenschutz

- Serverseitige Validierung aller Felder mit Längenbegrenzung und Whitelists für Auswahlfelder
- Spam-Schutz: Honeypot-Feld, signiertes Zeit-Token (Mindest-Ausfüllzeit, kein Wiederverwenden), Rate-Limits pro IP und Inhaltsheuristik. Es wird kein externer Captcha-Dienst eingebunden.
- Admin: scrypt-Passworthash, Login-Rate-Limit, HttpOnly-/SameSite=Strict-/Secure-Cookie, CSRF-Schutz über Origin-Prüfung und Pflicht-Header, Sitzungsablauf, `noindex`
- Sicherheits-Header: CSP, HSTS (bei HTTPS), `X-Frame-Options`, `nosniff`, Referrer- und Permissions-Policy
- Ohne JavaScript funktioniert das Formular trotzdem (klassischer POST mit Weiterleitung). Der Rechner läuft vollständig im Browser und überträgt nichts.

## Immobilienrechner

Die Logik stammt aus der Ausgangsdatei `docs/entwurf-ausgangsdatei.html` und wurde erweitert. Sie liegt testbar in `src/assets/js/calc-core.js`:

- Wohnung/Haus: Fläche × Vergleichspreis × Lage × Ausstattung × Zustand × Baujahr × Objekttyp, mit einer Spanne von ±15 %
- Mehrfamilienhaus: Jahresnettokaltmiete × Kaufpreisfaktor
- Renovierung: Fläche × Beispielsatz (0/100/300/700 €/m²) oder eigene Kosten. Hinzu kommen die angenommene Wertveränderung, der Mehrerlös, der Vergleich „Verkauf heute“ gegen „Verkauf nach Renovierung“ und die Schwelle, ab der die Kosten gedeckt sind.
- Alle Werte sind als Beispielwerte gekennzeichnet. Die Postleitzahl wird nicht ausgewertet, und es sind keine Marktdaten angebunden.

## Projektstruktur

```
site.config.json      Unternehmensangaben & § 34c-Status
src/pages/            Seiten (Meta-Block oben im Kommentar)
src/partials/         Layout, Header, Footer, Icons, Hero-Grafik
src/assets/           CSS, JS, Bilder (AVIF/WebP), Favicons
scripts/              build.mjs, images.mjs, hash-password.mjs
server/               server.mjs, validate.mjs, store.mjs, security.mjs, mailer.mjs
tests/                node:test-Tests
```

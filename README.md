# CSM — moderniseret React-version

En ny, containerklar udgave af et klassiske CSM. Klienten er skrevet i React og TypeScript, API'et kører på Node/Express, og data gemmes i PostgreSQL i sin egen container.
Denne er customized til Fixphone, men man kan tage deres produkter og priser ud af den og fork den til en neutral udgave
## Start

Forudsætning: Docker Desktop eller en anden Docker Compose-kompatibel installation.


```bash
docker compose up --build
```

Åbn derefter `http://localhost:8080`.

Den første administrator bruger brugernavnet `admin`. Angiv adgangskoden med `ADMIN_PASSWORD` i en lokal `.env`-fil før første opstart.

Skift `SESSION_SECRET`, `DB_PASSWORD` og `ADMIN_PASSWORD` via den lokale `.env` før produktionsbrug. Sæt `COOKIE_SECURE=true`, når løsningen ligger bag HTTPS. Data og uploadede dokumenter ligger i navngivne Docker-volumener og overlever genstart og opgradering af app-containeren. `.env`, databasedata og uploads er ikke en del af Git-backuppen.

## Lokal testserver (Docker Desktop på Windows)

```powershell
docker compose -f docker-compose.local.yml up -d --build
```

Åbn `http://localhost:8090` og log ind med **admin / Admin1234** (sæt `ADMIN_PASSWORD` i `.env` for at ændre det før første start). Den lokale opsætning bruger almindelige cookies over http; `docker-compose.yml` er produktionsopsætningen til csm.winther-it.dk og kræver HTTPS.

Stop med `docker compose -f docker-compose.local.yml down` (data bevares) – tilføj `-v` for at slette alle data.

## Udvidelser (december 2026)

Nye funktioner ligger i `server/extensions.ts` og `src/Extensions.tsx`, så de eksisterende filer kun har små koblingspunkter:

- **Indstillinger › Firmaoplysninger** – navn, CVR, adresse, kontakt, bank, betalingsfrist, fakturatekst og logo. Bruges overalt (sidemenu, login, portaler, PDF'er, mail, kasse).
- **Logistik** – *Luk sager* med scanner (sagsnr. + serienr./IMEI, lukkekode, label/servicerapport), *Dagens forsendelser* med afhentningskvittering til fragtføreren og *Find pakkeseddel*.
- **Overførsler mellem butikker** – afsendte varer står som *undervejs*, til modtagerbutikken kvitterer; "Send varer" direkte fra eget lager.
- **Servicebiler (VanKit)** – lager i teknikerens bil med standardantal og genopfyldning.
- **Fejlsøgning ("Spørge Jørgen")** – beslutningstræer, som teknikere følger på sagen; resultatet gemmes i historikken.
- **Nyheder og servicebulletiner** – på dashboardet og på sager med matchende fabrikat.
- **Partnerportal** – partnere ser egne sager, statushistorik, besvarer prisoverslag og henter fakturaer som PDF.
- **Aktiviteter** – gemte søgninger, kolonnevalg, dubletadvarsel ved oprettelse og beskyttelse mod samtidig redigering.

## Accepttest

`bash scripts/acceptance/run-all.sh` kører 300+ kontroller mod en kørende **testinstallation** (standard: `http://localhost:8090`). Scriptene opretter testdata – kør dem aldrig mod produktion. Se kommentaren i `run-all.sh` for andre adresser.

**e-conomic uden rigtig aftale:** start den lokale attrap `node scripts/acceptance/economic-mock.mjs 9911`, start CSM med `ECONOMIC_TEST_BASE_URL=http://127.0.0.1:9911 ECONOMIC_QUEUE_INTERVAL_MS=1000` og kør `CSM_ECONOMIC_MOCK=http://127.0.0.1:9911 bash scripts/acceptance/run-all.sh`. Attrappen validerer det, CSM sender, efter e-conomics egne JSON-skemaer. `ECONOMIC_TEST_BASE_URL` ignoreres, når `NODE_ENV=production`. Uden `CSM_ECONOMIC_MOCK` springes e-conomic-testen over.

## Funktioner

- Login og rollefelt med sikre, HTTP-only sessions
- Dashboard med åbne, nye, prioriterede og reservedelsafventende aktiviteter
- Direkte åbning med aktivitetsnummer samt avanceret søgning og filtrering
- Oprettelse via Kunde, Partner, AON, KF eller Andet
- Kunde-, produkt-, garanti-, leverings- og afregningsdata
- Kø, status, prioritet og ansvarlig medarbejder
- Styret statusworkflow med understatus, ETA, lukkekode, lukningskontrol, genåbning og valgfri kundemail
- Dokumentupload og download
- Katalogkoblede reservedelsordrer, udlevering, retur, DOA, WPIB, erstatningsbestilling og samlet historik
- Tilbud med flere linjer, e-mail, accept/afvisning og automatisk reservedelsbestilling
- Fakturagrundlag med linjer, betalingsbetingelser, statuskontrol, print og kreditnota
- Kunde- og beskedhistorik
- Komplet revisionsspor pr. aktivitet
- Kundeoprettelse og kundekartotek
- Printvenlige sags- og rapportvisninger
- Responsivt layout til desktop, tablet og mobil

FSC, Adler, Blueline/Fujitsu-regler, ScalePoint-statusintegration og automatisk forsikringsmail er bevidst udfaset. Historiske navne kan stadig forekomme som almindelige kø-/leverandørværdier ved datamigrering.

Økonomisystemet er leverandørneutralt konfigureret under **Indstillinger → Økonomisystemer**. Her kan en administrator oprette og aktivere Navision, Billy, Dinero eller en anden API-baseret connector. API-nøgler krypteres, og nye fakturagrundlag knyttes til den aktive forbindelse. Leverandørspecifik eksport og bogføring implementeres som separate connector-moduler, når det valgte systems adgangsoplysninger og ønskede workflow er fastlagt.

Kundekommunikation sker kun via e-mail. SMTP-server, port, STARTTLS/SSL, brugernavn, krypteret adgangskode og afsender konfigureres under **Indstillinger → Kommunikation** og kan forbindelsestestes. SMS er ikke en aktiv kanal; indstillingssiden reserverer alene plads til en fremtidig SMS-gateway.

## Arkitektur

- `src/`: React-klient
- `server/`: API, sessions, databaseskema og startdata
- `docker-compose.yml`: app + separat PostgreSQL
- `server/schema.sql`: idempotent databaseskema og relevante søgeindekser
- `data/uploads`: dokumentlager i udvikling; Docker bruger et persistent volume

## Lokal udvikling

Start en PostgreSQL-database og sæt `DATABASE_URL`, eller brug kun database-servicen fra Compose. Kør derefter:

```bash
npm install
npm run dev
```

Produktionsbuild kontrolleres med:

```bash
npm run build
```

## Prisaftaler, rettigheder og sprog

- **Prisaftaler** (Indstillinger › Prisaftaler, kræver økonomiindstillinger for at rette): én aftale pr. partner med timepris, rabat på reservedele og ydelser, faste priser på enkelte varer og gyldighedsperiode. Nye partnersager får den aftalte timepris, og vare-/ydelsesvalg på sagen viser aftaleprisen. Eksisterende sager og fakturaer ændres ikke.
- **Rettigheder pr. status og kø**: på hver rettighedsprofil vælges, hvilke statusser medarbejderen må sætte og hvilke køer sager må lægges i (alle markeret = ingen begrænsning). Håndhæves på serveren; administratorer er aldrig begrænset.
- **Dele hos teknikere**: Overblik viser dele, der er udleveret til teknikeren for mere end X dage siden uden at være monteret, og defekte DOA/WPIB-dele, der ikke er sendt retur. Daglig rykkermail til teknikeren slås til under Indstillinger › Drift.
- **Engelske kundemails**: flueben under Indstillinger › Drift. Derefter kan sager og kunder sættes til Engelsk, og beskedskabeloner får en engelsk tekst. Uden engelsk tekst sendes den danske.

## Backup

Docker Compose har en `backup`-tjeneste, der hver nat kl. 02:30 laver en backup af databasen og alle dokumenter/billeder i mappen `backups` ved siden af `docker-compose.yml` (fx `G:\OriginalCSM\CSM2026\backups`). Hver backup er en mappe med `database.dump`, `uploads.tar.gz` og `SHA256SUMS`. Backups ældre end 14 dage slettes, men de 3 nyeste beholdes altid. Status vises under Indstillinger › Drift (rød, hvis seneste backup er over 30 timer gammel eller fejlede).

- Andet tidspunkt/antal dage/mappe: sæt `BACKUP_TIME=03:00`, `BACKUP_KEEP_DAYS=30` eller `BACKUP_PATH=D:/csm-backup` i `.env`.
- Kopiér gerne `backups`-mappen til et andet sted (NAS/OneDrive) – en backup på samme disk beskytter ikke mod diskfejl.
- Gendan (stopper app og backup, gendanner database + dokumenter, starter igen). I Git Bash:
  - lokal test: `CSM_PROJECT=csm2026-local sh scripts/restore.sh backups/20261221-023000 RESTORE-CSM`
  - produktion: `sh scripts/restore.sh backups/20261221-023000 RESTORE-CSM`
- Test en gendannelse på den lokale installation mindst én gang, før systemet går i drift.

## Kundernes statusside

`/status` (fx https://csm.winther-it.dk/status) – kunden skriver sagsnummer + telefonnummer (8 cifre) eller postnummer og ser status, forventet færdigdato, forsendelse og historik. Ingen personoplysninger vises, og opslag er begrænset til 30 pr. 15 min. Brug `{{statuslink}}` i beskedskabelonerne for et direkte link. Kan slås fra under Indstillinger › Drift.

## Forberedt: tofaktor-login og SMS

- **Tofaktor (TOTP):** `server/totp.ts` (RFC 6238, testet) og kolonnerne `users.totp_enabled`, `totp_secret_encrypted`, `totp_recovery_hashes` findes. Login kræver allerede en kode for brugere med `totp_enabled=true`. Mangler: skærmbillede til at slå det til pr. bruger (QR-kode via `totpUri`), gendannelseskoder og evt. krav for administratorer/økonomi.
- **SMS:** Indstillinger › Mailserver › SMS-gateway (GatewayAPI). Når den er slået til med API-token, sendes SMS-skabelonerne automatisk; ellers gemmes de som "Afventer SMS-gateway". Kræver en GatewayAPI-konto. Bør testes med én SMS til eget nummer, før den slås til for kunder.

## Dataimport

Der flyttes ingen data fra det gamle CSM (beslutning 21.12.2026). Skal der importeres noget, kommer det fra FixPhones nuværende system – se `MIGRATION.md`.

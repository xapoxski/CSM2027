# Funktionsaudit: klassisk CSM mod React-versionen

> **Opdatering 19. december 2026** – følgende huller fra auditten nedenfor er lukket. Nedenstående tabeller er rettet tilsvarende; øvrig tekst er bevaret som historik.
>
> | Område | Nu |
> |---|---|
> | Firmaoplysninger | Ny indstillingsboks (navn, slogan, CVR, adresse, kontakt, bank, betalingsfrist, fakturatekst, logo). Bruges i sidemenu, login, portaler, PDF'er (rapporter, faktura, prisoverslag, ordre), mail-afsender og kasse. |
> | Faktura-PDF | Firmahoved med logo/adresse/CVR, kolonner, momsspecifikation, betalingslinje (bank, forfald, fakturanr.) og fodtekst. |
> | Partnerportal | Statushistorik, prisoverslag med accept/afvis, fakturaer og kreditnotaer med PDF-download (kun egne sager, kun endelige fakturaer). |
> | `Logistics/LukSager/Luk_IOS_Sager.aspx` | **Indført** som Logistik › Luk sager: scan sagsnr. + serienr./IMEI, lukkekode, label og servicerapport med/uden pris; ombytning kræver bekræftelse; respekterer blokeringer. GSX udfaset. |
> | `Logistics/Packages/PackagesOfTheDay*.aspx`, `FindPackage.aspx` | **Indført** som Logistik › Dagens forsendelser (pr. butik/dato/retning + PDF-afhentningskvittering med underskriftsfelt) og Find pakkeseddel. |
> | Rapporter og udskrifter (21.12.2026) | Alle syv rapporter under Rapporter laver rigtige PDF'er for den valgte periode (aktivitetsliste, serienummerhistorik, reservedelshistorik, bekræftelsesrapport, faktureringsgrundlag, returdele uden kreditnota, flow og kapacitet). Sagens udskriftsmenu giver servicerapport med/uden priser, kunderapport/kvittering, følgeseddel og label. Udskriv kø giver arbejdslisten som PDF. |
| Prisoverslag-PDF (21.12.2026) | Designet PDF med kunde/produkt, "Ved accept"- og "Ved afvisning"-sektioner, moms og svarstatus (accepteret/afvist med dato og begrundelse). Hentes internt fra Tilbud-fanen, af partneren i partnerportalen og af kunden fra svarlinket. Kladder vises aldrig udadtil. |
| Forretningsregler (21.12.2026) | **Prisaftaler** pr. partner (gammel PriceAggreement/PartnerDiscount): timepris, rabat på dele og ydelser, faste varepriser, gyldighedsperiode – bruges automatisk på partnerens sager. **Reservedelssøgning** (gammel PartSearch2): tekst/EAN/leverandørvarenr., producent, type, kun på lager, beholdning og placering pr. lager, aftalepris. **Dele hos teknikere** (gammel EngineerPartReturns + rykkermail): udleverede dele der ikke er monteret og defekte DOA/WPIB-dele, liste på Overblik og daglig rykkermail. **Rettigheder pr. status og kø** på rettighedsprofiler, håndhævet på serveren. **Kundesøgning i e-conomic** (gammel Navision-debitorsøgning). **Engelske kundemails** (flueben). |
| Drift (21.12.2026) | Nyt ud over det gamle system: kundernes statusside `/status` (gammel Track.aspx), automatisk natlig backup med status i Indstillinger, advarsler om sager der står stille (overblik + daglig mail), reklamationsforslag på samme IMEI inden for en reklamationsperiode, afsendernavn/svaradresse pr. partner, mailskabeloner til manuelle mails. Forberedt: tofaktor-login og SMS (GatewayAPI). |
| Tilbehørslabels og mail (21.12.2026) | Udskriv › Tilbehørslabels laver én label pr. stykke medfølgende tilbehør med sagsnr. og stregkode. Mails fra sagen kan have Cc/Bcc og kan sendes igen (vedhæftninger dannes på ny); fejl fra mailserveren vises på mailen. |
| e-conomic (21.12.2026) | Gennemgået mod apis.e-conomic.com og REST-skemaerne. Bogføring/afsendelse findes kun i REST-API'et, som vi bruger. Rettet: `sendBy` for EAN skal være "EAN", feltlængder, dansk fakturadato, 429/nedetid giver genforsøg, totalkontrol mod e-conomics moms. Nyt: kreditnotaer overføres og bogføres i e-conomic (negativt antal), når den oprindelige faktura er bogført dér. Testet mod en lokal e-conomic-attrap (`scripts/acceptance/economic.sh`). |
| E-mail med vedhæftninger (21.12.2026) | Fra sagens Beskeder-fane kan der vedhæftes sagsdokumenter, servicerapport (med/uden priser), kunderapport, følgeseddel, prisoverslag og fakturerede fakturaer som PDF (højst 10 stk./15 MB). Prisoverslag sendes nu altid med PDF vedhæftet. Prisoverslag, fakturaer og priser kræver økonomiadgang. Vedhæftningernes navne gemmes i mailhistorikken. |
| Overførsler mellem butikker | Lageranmodninger afsendes nu som **undervejs** og kvitteres af modtagerbutikken (difference noteres); afsender kan annullere; "Send varer" direkte fra eget lager. |
> | `Activity/VanKit2.aspx`, `Logistics/ServiceCar*`, `Warehouse/VanKit*` | **Indført**: servicebil som lager med tilknyttet tekniker, standardantal pr. vare og genopfyldning fra butikken (som overførsel undervejs). |
> | `FlowChart.aspx` / `FlowCharts.aspx` ("Spørge Jørgen") | **Indført**: fejlsøgningsflows med Ja/Nej/Næste-trin, editor under Indstillinger, fane "Fejlsøgning" på sagen; forløb valideres og gemmes i historikken. |
> | `Admin/SB*.aspx`, `Admin/Message*.aspx` | **Indført**: nyheder, servicebulletiner og procedurer med vigtighed, gyldighed, læst-markering; bulletiner vises på sager med matchende fabrikat. |
> | Gemte søgeskabeloner og kolonnevalg (`Activities2.aspx`) | **Indført**: gemte søgninger (private/delte) og kolonnevalg (14 kolonner), huskes pr. browser og gemmes med søgningen. |
> | Dublet/åben sag på serienr. | **Indført**: advarsel ved oprettelse ved åbne sager eller sager lukket inden for 90 dage. |
> | Samtidig redigering | **Indført**: sagen afvises med 409, hvis den er ændret siden den blev åbnet; fejl ved gem vises nu. |
> | Dokumenter | Omdøbning og bekræftelse før sletning; sletning og omdøbning logges i historikken. |
> | Dashboard | Dynamisk ugedag; "Nye i dag" tæller kun dagens nye; "Høj prioritet" medtager Kritisk. |
> | Profil | Profilknappen åbner "Skift adgangskode" (kræver nuværende kode, logger øvrige sessioner ud). |
> | Fejlrettelse | Oprettelse af forsendelse fejlede altid ("status is not defined") – rettet. |
> | `Warehouse/PartReturns*.aspx`, `EngineerPartReturns.aspx`, Excel "returdele uden kreditnota" | **Indført** som Lagre › Leverandørretur (RMA): DOA/WPIB-dele fra sager foreslås automatisk, lagervarer kan sendes retur med årsag; kladde → afsendt (lageret reguleres, sagen får en note) → delvist krediteret/krediteret eller afvist (evt. tilbage på lager). Returseddel-PDF og rapporten "Returdele uden kreditnota". Kostpris og beløb kun med økonomiadgang. |
> | Rettigheder pr. butik (`Users`/`*ProfileAccess`) | **Indført**: "Kun egen butiks sager" pr. medarbejder (Indstillinger › Brugere › Butik og lager). Begrænser lister, sagsoversigt, overblik, historik, reservedelslister, fakturaliste, logistik, rapporter og Luk sager-scanneren; direkte adgang til sagen og dens dele, tilbud, dokumenter, forsendelser og fakturaer afvises (404). Sager uden butik og egne ansvarlige sager er altid synlige; nye sager lægges i egen butik. Gælder ikke administratorer/revisorer. |
> | Rettighedsprofiler (`*ProfileAccess`, menuadgang) | **Indført** under Indstillinger › Rettighedsprofiler: navngivne profiler med rettigheder og synlige menupunkter (fire standardprofiler: Butiksmedarbejder, Tekniker, Lager og logistik, Økonomi). Medarbejderens rettigheder = profil + egne tilføjelser; rettighedsdialogen viser danske navne grupperet og markerer, hvad der kommer fra profilen. Ændringer slår igennem med det samme. Menupunkter skjules kun i menuen – data beskyttes af rettighederne og "Kun egen butiks sager". |
> | Sikkerhed | Den åbne `/uploads`-rute er fjernet (filer hentes kun via sagens dokumenter med adgangskontrol). Dubletadvarslen viser kun "sag i anden butik" uden sagsnr./kunde for butiksbegrænsede medarbejdere. |
> | `PrintList.aspx`, `ActivityList.aspx`, `Activity/Print.aspx` | **Indført**: "Udskriv kø" på Overblik åbner arbejdslisten (kø, tekniker/ikke tildelt, butik, status) som liggende A4-PDF med kunde, produkt/serie, opgave, status/tekniker, arbejdsdage, ETA og bestilte dele; sorteret efter prioritet, ETA og alder og begrænset af "Kun egen butiks sager". Sagen har en udskriftsmenu: servicerapport med/uden priser, kunderapport/kvittering, følgeseddel og label. |
>
> Fortsat bevidst udeladt: Apple GSX/FMI, Fujitsu FSC/WCM/Adler, Xerox, ScalePoint, Kunde-/KF-forsikringssærflows (Tryg 6000/5823, aldersafskrivning) og intranetdelen (medarbejderfotos, månedens medarbejder, SMS). Produktionsdata kan først migreres, når der er adgang til den aktive SQL Server – de fundne scripts indeholder kun skema.
>
> Accepttest: `bash scripts/acceptance/run-all.sh` (238 kontroller mod en kørende testinstallation).

Audit udført 26. august 2026 ud fra alle produktionsrelevante `.aspx`-sider og deres code-behind i `WebSiteKopi/CSM`, API/datamodel i den nye løsning samt en skrivebeskyttet browsergennemgang af alle nye menuer og aktivitetsfaner.

Status: **Indført** = den centrale funktion virker. **Delvist** = en enklere udgave findes. **Mangler** = ikke implementeret eller kun en visuel pladsholder. **Udfaset** = skal efter aftale ikke videreføres.

## Konklusion

React-versionen har en moderne, sammenhængende kerne, men har endnu ikke 100 % funktionsparitet. Avanceret søgning, AON/Partner/Andet, sagsfelterne, reservedelslogistik, tilbudsworkflow og intern fakturering er nu indført. De største resterende huller er de fortsat relevante Kunde-/KF-særflows, egentlig forsendelsesstyring, PDF-/labelrapporter, leverandørspecifik økonomibogføring, finmaskede rettigheder og migration af produktionsdata.

## Menuer og hovedsider

| Original | Status | Resultat |
|---|---|---|
| `Default.aspx` / CSM-menu | **Indført** | Moderne navigation og dashboard med nøgletal, seneste sager og køfordeling. |
| `Activities2.aspx` | **Indført (kerne)** | Fritekstsøgning og kombinerbare filtre for åben/lukket, status, kø, team, leverandør, afregning, partner, kilde, prioritet, ansvarlig, datoart/periode, gamle sager og sortering. Kolonnevalg og gemte søgeskabeloner mangler fortsat. |
| `Quick.aspx` | **Indført** | Skriv et eksakt aktivitetsnummer eller `#nummer` i topfeltet og tryk Enter for at åbne sagen direkte. |
| `ActivityList.aspx` / `PrintList.aspx` | **Indført** | Arbejdsliste pr. kø/tekniker/butik/status som PDF (dec. 2026). |
| `History.aspx` | **Indført og udvidet** | Serie/IMEI-, kunde- og referencesøgning, antal besøg og links til tidligere sager. |
| `PartsHistory.aspx` | **Indført (kerne)** | Samlet søgbar bestillings-, udleverings-, retur-, DOA- og WPIB-historik med ordre-/returreferencer og direkte sagslinks. |
| `FlowChart.aspx` / `FlowCharts.aspx` | **Indført** | Fejlsøgningsflows med editor og fane på sagen (dec. 2026). |
| `Adler/Default.aspx` | **Udfaset** | Eksternt Adler-opslag fjernet efter aftale. |
| FSC/WCM-opslag | **Udfaset** | Eksternt FSC-opslag fjernet efter aftale; lokal reservedelsregistrering beholdes. |

## Oprettelse af aktivitet

| Original | Status | Resultat |
|---|---|---|
| `NewActivity2.aspx` | **Indført (kerne)** | Firetrinsflow med kunde/kilde, produkt/opgave, reparation/workflow samt levering/faktura og alle nye domænefelter. |
| `NewActivityOther.aspx` | **Indført (kerne)** | “Andet” har standardflow med komplette kunde-, produkt-, opgave-, reparations-, leverings- og fakturafelter. |
| `NewActivityByAON2.aspx` | **Udfaset** | AON som kilde (med fast kø, status og afregning) er fjernet 21.12.2026. Skadenr., police og skadebehandler vises kun på gamle sager, hvor de er udfyldt. |
| `NewActivityByCustomer.aspx` | **Udfaset** | Forsikringsflow – bruges ikke længere (aftalt 21.12.2026). |
| `NewActivityByKF.aspx` | **Udfaset** | Forsikringsflow – bruges ikke længere (aftalt 21.12.2026). |
| `NewActivityByPartner.aspx` | **Indført (kerne)** | Partner, partnerreference, modtagelsesdato, kunde-/kontaktdata, fax og alternativ leveringsadresse samt partnerstandarder for team og kø. |
| Dublet/åben sag på serienr. | **Indført** | Advarsel ved oprettelse ved åbne/nyligt lukkede sager på samme enhed. |
| Rapport/følgeseddel/labels efter oprettelse | **Indført** | Udskriftsmenu på sagen (dec. 2026). |

De efterspurgte oprettelsesfelter er nu indført, herunder partner-indleveringsdato, adresse 2/fax, konfiguration, installationsdato, skader/tilbehør, fejlkode, servicetype, selvhenter/fragt og startstatus. Produkt- og reparationsskabeloner, dubletadvarsel, rapporter/labels og automatisk Apple FMI-opslag mangler fortsat; FMI-status kan registreres manuelt.

## Aktivitetens faner

| Klassisk område | Status | Resultat |
|---|---|---|
| Oversigt / `Summary.aspx` | **Indført** | Kunde, produkt, workflow og antal relaterede elementer vises. |
| Kunde / kundesøgning | **Indført (felter)** | Egen redigerbar fane med kunde, sagssnapshot, adresse 2, fax, SP-kontakt, aftale, “træffes bedst”, ETA og kundenote. |
| Produkt | **Indført (felter)** | Egen redigerbar fane med identifikation, konfiguration, skader, tilbehør, installation, prisfelter og manuel FMI-status. |
| Opgave | **Indført (felter)** | Egen redigerbar fane med opgave, leverandør-/partner-/AON-data, VIP, fejlkode, servicetype, garanti og goodwill. |
| Reparation | **Indført (felter)** | Egen redigerbar fane med reparationstekst, tidsforbrug, beregnet pris, tilbudspris og afvisningsgebyr. Skabeloner og særskilt momsberegning mangler. |
| Levering | **Indført (felter)** | Egen redigerbar fane med selvafhentning, transportør, tracking/reference, leveringsmodtager/adresse og note. Pakke-/forsendelsesobjekter mangler. |
| Faktura | **Indført (felter)** | Egen redigerbar fane med fakturamodtager/adresse, debitor, kontrol/faktureret, flatrate/bonus, leverandørreference og note. Eksterne faktura-/kreditnotalinks mangler. |
| Links | **Indført (kerne)** | Pakkesporing og “Kopiér sag”. |

## Status og workflow

**Indført:** kontrollerede statusovergange, understatus, kø, prioritet, ETA/kommentar, intern note, obligatorisk lukkekode, lukningskontrol, administratorstyret genåbning, hændelsestidslinje og valgfri kundemail.

**Mangler/delvist:** mere detaljerede, konfigurerbare statusregler; ETA-start/slut som to separate felter; valg/varsling af tekniker; beskedskabeloner og finmaskede rettighedsstyrede statusvalg. SMTP-afsendelse er indført; SMS er ikke aktiv. ScalePoint-statusintegration er bevidst udfaset.

Auditsporet registrerer nu oprettelse, redigering, statusskift/lukning, reservedelsbestilling og -handlinger, tilbudshandlinger, beskeder, dokumentupload og fakturering/kreditering. Sletning af dokumenter, kundeændringer og brugeradministration er endnu ikke fuldt dækket.

## Dokumenter

**Indført:** multifil-upload, download, filnavn/størrelse/dato, sletning og lagring på Docker-volume med PostgreSQL-metadata.

**Mangler:** historiske dokumentstier; objektrettigheder; antivirus-/filtypekontrol ud over størrelsesgrænse. (Omdøbning og valg af bilag til e-mail er indført dec. 2026.)

## Reservedele og lager

**Indført:** separat katalog; opret/rediger/deaktivér; producent, type, lager, placering, kost-/salgspris og genbestillingsniveau; lagerbevægelser; katalogkoblede aktivitetsordrer med egne ordrenumre; bestil, annullér, genbestil, udlever, returnér, DOA og WPIB; automatisk lagerregulering; parent-/erstatningsordre; leverandør- og returreferencer; global reservedelshistorik; automatisk delbestilling fra accepteret tilbud.

**Mangler/delvist:**

- original reservedelssøgning med leverandør, varetype, rabat og lagerstatus;
- varegruppe, statusnoter, leverandørrabat og prisberegning;
- VanKit/teknikerbil-lager og lager pr. bruger;
- særskilt overrule/rettighedsflow og integration til ekstern reservedelsleverandør.

## Tilbud

**Indført:** tilbud med titel, tekst, modtager, gyldighed, moms, flere arbejds-/reservedelslinjer, redigering af kladde, print, SMTP-afsendelse, accept, afvisning/begrundelse, annullering, kundesvarstidspunkt og automatisk reservedelsbestilling efter accept.

**Mangler/delvist:** særskilte gebyrtyper og afvisningsgebyr; skabeloner; bilag; dedikeret PDF-layout (browserprint findes); sikker kundesvarportal og onlinebetaling.

## Beskeder

**Indført:** kundemail med modtager, emne, tekst, historik og SMTP-afsendelse. SMTP-vært, port, kryptering, login, krypteret adgangskode, afsender og svaradresse konfigureres af administrator og kan forbindelsestestes.

**Indført (dec. 2026):** flere modtagere, Cc/Bcc, vedhæftninger (dokumenter, rapporter, prisoverslag, fakturaer) og gensendelse med fejlbesked, hvis mailserveren fejler. **Indført (21.12.2026):** afsendernavn og svaradresse pr. partner; skabeloner ved manuelle mails. **Mangler:** sprogvalg. SMS er bevidst ikke en aktiv kundekanal.

## Fakturering

**Indført:** internt fakturagrundlag med Bill-to-snapshot, betalingsbetingelser, forfaldsdato, sporbare linjer fra arbejde/udleverede dele eller accepteret tilbud, moms/total, kontrolleret statusflow, økonomiconnector-reference, printvisning og kreditnota med negative linjer.

**Indført (e-conomic, gennemgået mod e-conomics API-dokumentation 21.12.2026):** fakturaer og kreditnotaer overføres som kladde til e-conomic (60 min. fortrydelse), bogføres fra CSM og kan sendes via e-mail eller EAN/NemHandel fra e-conomic. Kunder findes på CVR eller oprettes. Totalen kontrolleres mod e-conomic (moms), og rate limit/nedetid giver automatisk genforsøg. Øvrige økonomisystemer (Navision, Billy, Dinero) har kun opsætning, ingen eksport.

## Rapporter, print og labels

**Indført (dec. 2026):** alle rapporter under Rapporter er rigtige PDF'er for den valgte periode; servicerapport, kunderapport med/uden pris, bekræftelsesrapport, følgeseddel, label, arbejdsliste, prisoverslag-PDF og faktura-/kreditnota-PDF.

Tilbehørslabels er indført (én label pr. stykke tilbehør, dec. 2026).

## Kunder og brugere – indført/forbedret

- selvstændig kundeoversigt med opret, redigér, deaktivér/genaktivér;
- kundenummer, CVR, noter, kontaktdata og aktivitetstællere;
- kundefilter i servicehistorikken;
- brugeradministration med opret/deaktivér;
- brugernavn/e-mail-login, password-hashes og sessionscookies;
- administrator-/medarbejderrolle.

## Rettigheder, konfiguration og produktionsdata

Før produktionsparitet mangler:

- originalens objekt-, kolonne-, team-, kø-, partner- og brugerrettigheder;
- rollebegrænsning på kunde-, aktivitet-, dokument-, lager- og fakturahandlinger;
- brugerstandarder for filtre, kolonner, søgeskabelon, lager og kø;
- administration af køer, statusser, underkoder, leverandører, produkter, afregningstyper, partnere, transportører, lande, servicetyper og skabeloner;
- backup/restore for PostgreSQL og upload-volume;
- produktionsoplysninger til SMTP og det valgte økonomisystem;
- fuld end-to-end-test af alle skrivende workflows.

Den nye database indeholder eksempeldata. **Data fra det gamle CSM flyttes ikke** (beslutning 21.12.2026); en eventuel import kommer fra FixPhones nuværende system – se `MIGRATION.md`.

## Integrationer fundet i originalen

Følgende integrationer eller integrationsafhængige funktioner blev fundet i code-behind:

- økonomisystem: e-conomic er fuldt indført (faktura, kreditnota, bogføring, EAN). Navision, Billy, Dinero og “Anden” har kun opsætning – eksport mangler;
- ScalePoint-afhængige statusvalg, tilbudsregler og workflowopdateringer — **udfaset efter aftale**;
- Blueline/Fujitsu-regler — **udfaset efter aftale**;
- automatisk forsikringsmail — **udfaset efter aftale**;
- Apple-produktinformation og FMI/Lost Mode-kontrol;
- partnerbestemt mailafsender;
- SMS-gateway — **ikke aktiv; reserveret som fremtidig mulighed**;
- scannings-/dokumentmapper på filserver;
- pakkeoplysninger, carrier-reference og links til logistik/tracking;
- printer-/labelintegration med brugerens valgte labelprinter;
- bruger-, kø- og lagerafhængige standarder;
- dynamiske aktivitetslinks;
- FlowChart/“Spørge Jørgen”-historik, som specialflows lagde ind i statusnoten.

FSC, Adler, Blueline/Fujitsu-regler, ScalePoint-statusintegration og automatisk forsikringsmail forbliver bevidst udfaset. Økonomiintegration skal ske gennem den nye leverandørneutrale connectorramme.

## Side-for-side inventar (41 produktionsrelevante ASPX-sider)

| # | Original side | Status i ny løsning | Kontrolleret funktion |
|---:|---|---|---|
| 1 | `Activities2.aspx` | **Delvist** | Avanceret liste, filtre, kolonner, sortering og personlige skabeloner. |
| 2 | `Activity/Activity.aspx` | **Delvist** | 12 faner, fuld sagsredigering, rettigheder, pakker, priser og fakturalinks. |
| 3 | `Activity/Customer.aspx` | **Delvist** | Navision-debitor, opret/vælg/fjern og faktureringskunde på sag. |
| 4 | `Activity/CustomerSearch.aspx` | **Indført/anderledes** | Søgning i e-conomic (navn, CVR, kundenummer) ved oprettelse af kunder; Navision er erstattet af e-conomic (dec. 2026). |
| 5 | `Activity/Documents.aspx` | **Delvist** | Liste, hent, slet og omdøb fra aktive/gamle scanningsmapper. |
| 6 | `Activity/Email.aspx` | **Indført** | Rigtig afsendelse, Til/Cc/Bcc med validering, vedhæftninger inkl. tilbud og gensendelse. Afsendernavn/svaradresse pr. partner og skabeloner er indført. |
| 7 | `Activity/FscWcmParts.aspx` | **Udfaset/erstattet** | Eksternt FSC-katalog udfaset; lokale katalogordrer, DOA/WPIB og erstatningsbestilling er indført. |
| 8 | `Activity/Links.aspx` | **Indført (kerne)** | Pakkesporing og “Kopiér sag”. |
| 9 | `Activity/PartOrder.aspx` | **Indført (kerne)** | Ordrenummer, reference, bestilling, annullering, genbestilling og statusspor. |
| 10 | `Activity/PartReturn.aspx` | **Ingen aktiv funktion** | Originalsiden er kun en tom skal; returlogikken ligger i `PartSupply.aspx`. |
| 11 | `Activity/Parts2.aspx` | **Indført (kerne)** | Samlet aktivitetsliste med handlinger for bestilling, udlevering, retur og erstatningsforløb. |
| 12 | `Activity/PartSearch2.aspx` | **Indført** | Søgning på tekst, producent, type og lagerstatus med beholdning pr. lager og aftalepris (dec. 2026). |
| 13 | `Activity/PartSearch2ResultDetail.aspx` | **Delvist** | Vælg antal/pris og bestil, udlever eller føj til tilbud. |
| 14 | `Activity/PartSupply.aspx` | **Indført (kerne)** | Udlevering med lagertræk, retur, DOA, WPIB og automatisk genbestilling. |
| 15 | `Activity/Print.aspx` | **Indført** | Udskriftsmenu på sagen: servicerapport med/uden priser, kunderapport/kvittering, følgeseddel og label. |
| 16 | `Activity/Quote.aspx` | **Indført (kerne)** | Flere linjer, typer, katalogdele, moms, gem/redigér kladde og ordre ved accept; skabeloner mangler. |
| 17 | `Activity/QuoteLine.aspx` | **Indført (kerne)** | Kladde-redigering erstatter alle linjer samlet; linjer har type og reservedelskobling. |
| 18 | `Activity/QuotePDF.aspx` | **Indført** | PDF med kunde-, pris-, gebyr-, svar- og linjesektioner; vedhæftes automatisk mailen og kan hentes internt, i partnerportalen og fra kundens svarlink. |
| 19 | `Activity/QuoteSummary.aspx` | **Indført** | E-mail med PDF, print, accept/afvisning, annullering og automatisk delordre; sagsdokumenter kan vedhæftes via Beskeder. |
| 20 | `Activity/Report.aspx` | **Indført** | Servicerapport og kunderapport med/uden priser, status, dele, fakturaadresse og stregkode. |
| 21 | `Activity/Status.aspx` | **Indført (kerne)** | Statuswizard, under-/lukkekode, ETA, lukningskontrol, e-mail og admin-genåbning. ScalePoint-regler er udfaset. |
| 22 | `Activity/Summary.aspx` | **Delvist** | Samlet sagsoversigt, workflowstatus, links og typehistorik. |
| 23 | `Activity/Upload.aspx` | **Indført/delvist** | Multifil-upload er indført; filservernavngivning og gamle scanningsmapper mangler. |
| 24 | `Activity/VanKit2.aspx` | **Indført** | Servicebil som lager med tekniker, standardantal og genopfyldning (dec. 2026). |
| 25 | `ActivityList.aspx` | **Indført** | Overblik › Udskriv kø: vælg kø, tekniker, butik og status og udskriv som PDF. |
| 26 | `Adler/Default.aspx` | **Udfaset** | Adler-serienummer-/garantiopslag og logning. |
| 27 | `ConfirmationReport.aspx` | **Indført** | Bekræftelsesrapport pr. sag (kundekvittering) og samlet for en periode under Rapporter. |
| 28 | `Default.aspx` | **Indført** | Hovedindgang/menu; ny løsning har desuden dashboard. |
| 29 | `FlowChart.aspx` | **Indført** | Trin med Ja/Nej/Næste, tilbage, note og historik. |
| 30 | `FlowCharts.aspx` | **Indført** | Oversigt og editor under Indstillinger. |
| 31 | `History.aspx` | **Indført og udvidet** | Serienummerhistorik; ny løsning har også kunde/IMEI og antal besøg. |
| 32 | `Invoice.aspx` | **Indført/anderledes** | Leverandørneutralt grundlag med Bill-to, linjer, kontrolflow, print og kreditnota; ekstern bogføring/PDF mangler. |
| 33 | `NewActivity2.aspx` | **Delvist** | Standard/salg, historik/genåbning, skader, tilbehør og print. Blueline/Fujitsu og FSC er udfaset. |
| 34 | `NewActivityByAON2.aspx` | **Udfaset** | AON som kilde fjernet 21.12.2026; forsikringsfelter vises kun på gamle sager med værdi. |
| 35 | `NewActivityByCustomer.aspx` | **Udfaset** | Forsikringsflow (aldersafskrivning, nypris, max-erstatning, Tryg 6000/5823) bruges ikke længere. |
| 36 | `NewActivityByKF.aspx` | **Udfaset** | KF-forsikringsflow bruges ikke længere. |
| 37 | `NewActivityByPartner.aspx` | **Delvist** | Partnerbruger/-adresse, leverandørprodukt, levering, afregning, mail og følgeseddel. |
| 38 | `NewActivityOther.aspx` | **Delvist** | Alternativ standardoprettelse med samme avancerede regler som `NewActivity2`. |
| 39 | `PartsHistory.aspx` | **Indført (kerne)** | Global søgbar historik for bestilling, udlevering, retur, DOA og WPIB med sagslinks. |
| 40 | `PrintList.aspx` | **Indført** | Arbejdsliste med kunde, produkt, åbningstid, ETA, opgave, tekniker og bestilte dele (liggende A4-PDF). |
| 41 | `Quick.aspx` | **Indført** | Direkte åbning via eksakt aktivitetsnummer eller `#nummer` i topfeltet. |

De tre ekskluderede sider er `Test.aspx`, `test2.aspx` og `TestPage.aspx`; de er udviklings-/testsider uden et produktionskrav.

## Funktionelle observationer i den nye løsning

- Dashboardteksten “Nye i dag” tæller alle aktiviteter med status `Ny`, ikke kun dagens oprettelser.
- Dashboardoverskriften har ugedagen `TIRSDAG` hardkodet.
- “Høj prioritet” tæller `Høj`, men ikke `Kritisk`.
- Dashboardets “Se alle”, tre af fire hurtighandlinger, profilknappen og notifikationsklokken har ingen handling.
- Aktivitetens “Print” udskriver kun den aktuelle drawer/skærm og er ikke en aktivitetsrapport.
- Historiens fire nøgletal følger kundefilteret, men ikke den indtastede søgetekst.
- Fakturakandidater omfatter alle aktiviteter uden fakturagrundlag, også åbne/ikke-godkendte sager.
- Fakturastatus følger faste overgange, men handlingerne er endnu ikke rollebegrænsede ud over login.
- Alle autentificerede brugere kan ændre aktiviteter, kunder, dokumenter, dele, lager og fakturastatus; kun brugeradministration er admin-begrænset.
- Hårdkodede køer, statusser og afregningstyper erstatter originalens konfigurerede stamdata.
- Der er ingen konfliktkontrol/versionering ved samtidig redigering.
- Oprettelse kræver kun opgavebeskrivelse på API-niveau; kunde, serienr., produkt og kontakt kan være tomme.
- Sletning af dokumenter giver endnu ingen hændelse i historikken; reservedelsordrer annulleres nu sporbart i stedet for at blive slettet.

## Testobservationer

- Alle hovedmenuer og alle aktivitetsfaner kunne åbnes uden synlig sidefejl efter workflow-deployet.
- API, React-build og eksisterende databasetests var grønne ved seneste deploy.
- Den globale direkte åbning, reservedelshistorik, fakturering og “Ny aktivitet” virker. “Udskriv kø” og alle rapportknapper laver nu rigtige PDF'er (dec. 2026).
- Der er kun få automatiske tests og ingen dækkende browser-/workflowtests.
- Status-/lukningsdialog, reservedelsbestilling, tilbudsformular med flere linjer, fakturadialog og reservedelshistorik kunne åbnes uden at skrive testdata.
- Browserkonsollen viste ingen fejl under den ekstra dialog-/fanegennemgang.
- `Test.aspx`, `test2.aspx` og `TestPage.aspx` regnes ikke som produktionsfunktioner.

## Anbefalet rækkefølge

1. Gør alle synlige knapper reelle; byg aktivitets-, kø- og bekræftelsesrapporter samt labels.
2. Udvid aktivitetsmodellen/oprettelsen med manglende kunde-, produkt-, skade-, service-, reparations-, leverings- og fakturafelter.
3. Kobl aktivitetsdele til lager og implementér ordre, levering, retur, DOA, WPIB og VanKit.
4. Byg komplet tilbudsworkflow med flere linjer, gebyrer, PDF, bilag, afsendelse, accept/afvisning og delbestilling.
5. Tilføj mailkø med automatisk genforsøg og eventuel fremtidig SMS-connector.
6. Implementér avanceret aktivitetsliste, kolonner, gemte filtre, sortering og print.
7. Partnerflowet er det eneste specialflow, der bruges; alle forsikringsflows (AON, kunde, KF) er udfaset 21.12.2026.
8. Indfør finmaskede rettigheder og konfigurerbare stamdata.
9. Afklar Apple FMI, transport/tracking, økonomisystem og “Spørge Jørgen”. FSC og Adler forbliver udfaset.
10. Migrér produktionsdata/dokumenter, tilføj backup og kør fuld accepttest.

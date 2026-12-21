# Dataimport

**Beslutning 21.12.2026:** Der flyttes ingen data fra det gamle CSM (ServicePartner, SQL Server 2014–2019). Det gamle system er kun brugt som funktionsforlæg.

Skal der importeres data, kommer de fra **FixPhones nuværende system** – hvilket system og format det er, er endnu ikke afklaret.

## Når kilden er kendt

1. Få en eksport fra FixPhones nuværende system (CSV/Excel, database-dump eller API) og en beskrivelse af felterne.
2. Aftal hvad der skal med: typisk kunder, åbne sager og evt. lukkede sager til historik. Dokumenter/billeder kun hvis de kan eksporteres med sagsnummer.
3. Kortlæg felter og værdier (status, butik, afregning, leverandør) til CSM's værdier.
4. Opret en fuld backup med `scripts/backup.sh`.
5. Importér til en separat prøveinstallation – aldrig direkte i produktion. Gem det gamle sagsnummer, så sager kan findes igen.
6. Sammenlign antal kunder og åbne/lukkede sager, og stikprøvekontrollér enkelte sager.
7. Kør accepttesten, og lav den endelige import ved et aftalt skifte.

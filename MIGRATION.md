# Migration af klassisk CSM

Migrationen må kun køres mod en autoritativ eksport fra den aktive SQL Server og den tilhørende dokumentmappe.

## Krævede kilder

- SQL Server-eksport af brugere, kunder, aktiviteter, hændelser, dele, tilbud, fakturareferencer og stamdata.
- Dokumentroden fra produktion med uændrede filnavne og tidsstempler.
- Mapping af gamle id'er for status, kø, partner, leverandør, servicetype og afregning.

## Kontrolforløb

1. Opret en fuld CSM-backup med `scripts/backup.sh`.
2. Importér til en separat prøveinstallation, aldrig direkte til produktionsdatabasen.
3. Bevar gammelt aktivitetsnummer som nyt aktivitetsnummer, hvor det er muligt.
4. Kopiér dokumenter og kontrollér størrelse samt SHA-256.
5. Sammenlign totaler for kunder, åbne/lukkede aktiviteter, dele, tilbud og dokumenter.
6. Stikprøvekontrollér sager fra forskellige år og specialflows.
7. Kør accepttest før det aftalte driftsstop og den endelige deltaimport.

Den faktiske import kan ikke afsluttes sikkert fra kildekoden alene; der kræves adgang til den aktive database og dokumenthistorik.

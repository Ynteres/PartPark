# PartPark

PartPark to aplikacja dla serwisantów i pracowników utrzymania ruchu: wskazują uszkodzoną część na modelu 3D produktu, widzą dobrany komplet z cenami poglądowymi i wysyłają producentowi zapytanie ofertowe.

| | |
|---|---|
| Aplikacja | https://partpark-app.vercel.app (logowanie hasłem i kodem z aplikacji uwierzytelniającej; konta zaprasza administrator PartPark) |
| Prototyp | https://partpark-prototype.vercel.app/partpark-prototyp.html (bez logowania, dane fikcyjne) |
| Stan | Aplikacja MVP z trzema panelami: Klienta, Producenta i Administratora, wdrożona na Vercel i Supabase. Specyfikacja w wersji 1.17, prototyp w wersji 12. Stan na 2026-12-09 |
| Charakter | Projekt szkoleniowy kursu AIDEAS Vibe Coding. Wszystkie dane są fikcyjne |
| Czego jeszcze nie ma | Klucza usługi pocztowej: dopóki właściciel PartPark nie wpisze go w Supabase, przycisk „Wyślij” jest nieaktywny, a klient pobiera pliki zapytania i wysyła je sam. Bez własnej domeny usługa wysyła tylko na skrzynkę platformy part.park@proton.me. Nie ma też jeszcze ekranu „Instrukcje” ani zapraszania kont z aplikacji |

## Trzy panele aplikacji

Po zalogowaniu konto widzi panel swojej roli. Konto z kilkoma rolami, np. Administrator i Klient, przełącza panel w nagłówku. O tym, co widzi i zmienia każda rola, decydują reguły dostępu w bazie, a nie sam ekran.

### Panel Klienta

Dla serwisanta, który widzi uszkodzoną część, ale nie zna jej indeksu.

- **Katalog:** wszystkie produkty z opublikowaną wersją sBoM, od każdego producenta, z miniaturą modelu.
- **Części:** model 3D do obracania i rozsuwania; kliknięta część zmienia kolor, a aplikacja sama dobiera komplet elementów zależnych z cenami poglądowymi „ok.”.
- **Zapytanie:** pozycje pogrupowane po producentach, suma szacunkowa netto, zastrzeżenie cenowe i formularz z domyślnymi danymi firmy.
- **Potwierdzenie:** numer zapytania, adres biura obsługi klienta (BOK) producenta, podgląd i pobranie plików PDF i XML. Zapytanie wychodzi e-mailem do BOK; odpowiedź BOK trafia na e-mail klienta i do PartPark.
- **Moje zapytania:** każde utworzone zapytanie ze stanem wysyłki („nie wysłane”, „wysłane e-mailem”, „wysyłka nieudana”), przyciskiem „Wyślij” albo „Wyślij ponownie” i statusem od producenta („w przygotowaniu”, „oferta wysłana”).

### Panel Producenta (sBoM Studio)

Dla właściciela produktu po stronie producenta. Producent widzi i zmienia wyłącznie produkty i dane swojego producenta.

- **Repozytorium:** modele producenta z wersją i stanem; nowy produkt z pliku STEP do 20 MB, zamienianego na model w przeglądarce.
- **Przegląd:** zatwierdzanie części zamiennych, indeks, cena poglądowa i komplet; zmiany leżą w wersji roboczej, której klient nie widzi.
- **Publikacja:** nowa wersja sBoM trafia do katalogu klientów; część bez indeksu albo ceny blokuje publikację. Przy publikacji powstaje miniatura do katalogu.
- **Cennik:** nowe ceny w wierszu albo z pliku CSV, wersje cennika, trend i historia cen.
- **Zapytania:** zapytania klientów do producenta i status widoczny dla klienta.
- **Poczta:** adres biura obsługi klienta, na który wychodzą zapytania.

### Panel Administratora

Dla administratora PartPark.

- **Konta i role:** lista kont, role Klient i Producent (przy roli Producent wybór producenta), kilka ról na jednym koncie, liczba kont według ról i lista wszystkich produktów.
- Zaproszenia, rolę administratora, reset hasła i aplikacji uwierzytelniającej administrator obsługuje w panelu Supabase.

### Wspólne dla wszystkich paneli

- **Logowanie:** e-mail, hasło (co najmniej 12 znaków) i kod z aplikacji uwierzytelniającej. Bez kodu baza nie zwraca żadnego wiersza. Nowy użytkownik dostaje jednorazowy link i sam ustawia hasło.
- **Oznaczenie AI:** model 3D i miniatury mają w prawym dolnym rogu napis „Wygenerowano przy pomocy AI” (decyzja właściciela PartPark z 2026-12-08).

## Technologia

| Warstwa | Co robi |
|---|---|
| Przeglądarka | React 19 i TypeScript (Vite), model 3D w three.js, pliki PDF (jsPDF) i XML, ZIP (fflate), zamiana pliku STEP na model (Open CASCADE w WebAssembly) |
| Supabase (Frankfurt, UE) | Logowanie z drugim składnikiem, PostgreSQL z regułami dostępu do każdej tabeli, funkcje bazy do publikacji, cen, zapytań i statusów, funkcja `wyslij-zapytanie` |
| Resend | Usługa pocztowa, przez którą funkcja `wyslij-zapytanie` wysyła zapytanie do BOK producenta |
| Vercel | Hosting strony, HTTPS i nagłówki bezpieczeństwa z `app/vercel.json` |

Testy: reguły dostępu i funkcje bazy na bazie testowej w pamięci (PGlite, 71 testów) oraz ekrany w przeglądarce Chromium na atrapie Supabase (Playwright, 26 scenariuszy). Szczegóły zabezpieczeń, testów i uruchomienia na Supabase i Vercel są w [app/README.md](./app/README.md).

## Uruchomienie aplikacji lokalnie

Potrzebny jest Node.js 22 lub nowszy.

```bash
cd app
npm install
npm test                      # reguły dostępu w bazie i ekrany aplikacji
cp .env.example .env.local    # wpisz adres projektu Supabase i klucz publiczny
npm run dev                   # http://localhost:5173
```

## Prototyp

W przeglądarce: https://partpark-prototype.vercel.app/partpark-prototyp.html

Bez internetu: otwórz plik [`prototype/partpark-prototyp.html`](./prototype/partpark-prototyp.html) dwuklikiem na komputerze. Plik działa bez instalacji.

Prototyp nie ma logowania. Ma dwie ścieżki, przełączane w nagłówku:

- **Klient:** Produkt → Części → Zapytanie → Potwierdzenie.
- **Producent · sBoM Studio:** Repozytorium → Przegląd → Publikacja → Cennik.

Praca nad prototypem (w katalogu głównym repozytorium, Node.js 20 lub nowszy):

```bash
npm install                      # biblioteki: three.js, jsPDF, JSZip, Playwright
npm run build                    # składa prototype/partpark-prototyp.html ze źródeł
npx playwright install chromium  # raz, przed pierwszym uruchomieniem testów
npm test                         # budowanie i trzy zestawy testów
```

Szczegóły są w [prototype/README.md](./prototype/README.md).

## Struktura repozytorium

```text
PartPark/
├── README.md                  ten plik
├── SPEC.md                    specyfikacja MVP (7 sekcji)
├── DESIGN.md                  system projektowy
├── DESIGN-LICENSE.md          źródło i licencja DESIGN.md oraz krojów pisma
├── package.json               skrypty budowania i testów prototypu
├── package-lock.json          dokładne wersje zależności prototypu
├── .gitignore
├── .gitattributes
├── app/                       aplikacja MVP (React + TypeScript)
│   ├── README.md              zabezpieczenia, pliki, testy, uruchomienie na Supabase i Vercel
│   ├── src/screens/           ekrany: logowanie, Panel Klienta, sBoM Studio, Panel Administratora, listy zapytań
│   ├── src/lib/               dostęp do danych: katalog, zapytania, sBoM Studio, cennik, import STEP, poczta
│   ├── src/viewer/            model 3D (three.js) i miniatury produktów
│   ├── tests/                 testy bazy (PGlite) i ekranów (Playwright)
│   ├── tools/miniatury.mjs    tworzy miniatury produktów z danych przykładowych
│   └── vercel.json            nagłówki bezpieczeństwa
├── supabase/
│   ├── migrations/            tabele, reguły dostępu i funkcje bazy
│   ├── functions/wyslij-zapytanie/  funkcja wysyłki zapytania e-mailem
│   ├── seed.sql               dane pilotażu: trzy produkty z prototypu
│   ├── seed-rowery.sql        dane przykładowe „Rowery”: cztery produkty Producenta E
│   ├── seed-miniatury.sql     miniatury siedmiu produktów
│   └── config.jsonc           ustawienia logowania dla pracy lokalnej
├── docs/
│   ├── brief.md               brief: problem, użytkownik, wartość, zakres, wymagania do MVP
│   ├── wyniki-testow.md       uwagi osób testujących i co z nich wynikło
│   ├── otwarte-kwestie.md     decyzje właściciela, rzeczy do zrobienia i założenia do sprawdzenia
│   ├── specyfikacja.md        szeroka specyfikacja 2.4 (archiwum)
│   ├── kurs/                  odpowiedzi do zadań kursu (PR1, PR2)
│   └── szkice/                materiały robocze
└── prototype/
    ├── README.md              opis źródeł, budowania i testów prototypu
    ├── THIRD-PARTY-NOTICES.md licencje bibliotek i kroju użytych w prototypie
    ├── partpark-prototyp.html plik gotowy do otwarcia (wynik budowania)
    ├── src/                   źródła: page.html, app.js, fonts/
    ├── scripts/build.js       budowanie
    └── tests/                 testy w przeglądarce (Playwright)
```

## Dokumentacja

| Plik | Co zawiera | Kiedy czytać |
|---|---|---|
| [SPEC.md](./SPEC.md) | Zakres MVP (M1–M13), ekrany, user stories US1–US14 z kryteriami „Sprawdzam”, kierunek budowy | Przed każdą zmianą funkcji |
| [DESIGN.md](./DESIGN.md) | Kolory, typografia, ramka aplikacji, komponenty, dostępność, język; wzory ekranów MVP w sekcjach 6.14–6.19 | Przy każdym ekranie |
| [app/README.md](./app/README.md) | Zabezpieczenia, pliki aplikacji, testy, uruchomienie na Supabase i Vercel, stan wdrożenia | Przed pracą nad aplikacją i przed wdrożeniem |
| [docs/otwarte-kwestie.md](./docs/otwarte-kwestie.md) | Decyzje właściciela PartPark, czynności po jego stronie i założenia do sprawdzenia | Przed każdym kolejnym etapem |
| [docs/brief.md](./docs/brief.md) | Brief prototypu i wymagania do MVP dodane po prototypie | Żeby sprawdzić, czy funkcja jest w zakresie |
| [docs/wyniki-testow.md](./docs/wyniki-testow.md) | Wyniki testów z użytkownikami i zmiany, które z nich wynikły | Po każdym teście |
| [DESIGN-LICENSE.md](./DESIGN-LICENSE.md) | Źródło DESIGN.md, licencja CC BY 4.0, licencje krojów | Przed udostępnieniem DESIGN.md innym |
| [docs/specyfikacja.md](./docs/specyfikacja.md) | Specyfikacja 2.4: formaty danych, XML zapytania, architektura | Archiwum. Przy różnicach obowiązuje SPEC.md |
| [docs/kurs/](./docs/kurs/) | Odpowiedzi do pól formularzy PR1 i PR2 | Przy oddawaniu zadań kursu |

## Zasady

- **Dane fikcyjne.** W aplikacji, prototypie i przykładach nie ma imion i nazwisk, adresów, telefonów ani nazw firm. Zamiast osób są role („Serwisant”), producenci nazywają się „Producent B” do „Producent E”, a adresy e-mail mają domenę `.example`. Wyjątkiem jest skrzynka platformy part.park@proton.me.
- **Ceny są poglądowe.** Każda kwota ma dopisek „ok.” albo „szacunkowo netto”; ostateczną ofertę przesyła biuro obsługi klienta producenta.
- **Zakres pilnuje SPEC.md.** Funkcja, której nie ma w briefie ani w decyzjach właściciela, trafia do kolumny „Poza zakresem”. Pytanie bez odpowiedzi ma oznaczenie `[DO USTALENIA: …]`.
- **Najpierw baza, potem strona.** Migrację wykonuje się w projekcie Supabase przed wdrożeniem kodu, który jej potrzebuje, a każda zmiana bazy działa też ze starszą wersją strony.
- **Plik gotowy do otwarcia jest w repozytorium.** Po każdej zmianie w `prototype/src/` uruchom `npm run build` i zapisz w tym samym commicie źródła razem z `prototype/partpark-prototyp.html`.
- **Sekrety nie trafiają do repozytorium.** Pliki `.env` są pominięte w `.gitignore`; klucz usługi pocztowej jest sekretem funkcji w Supabase, a w przeglądarce jest tylko klucz publiczny.

## Licencje

| Co | Licencja |
|---|---|
| `DESIGN.md` | Creative Commons Uznanie autorstwa 4.0 (CC BY 4.0). Treść i nota w [DESIGN-LICENSE.md](./DESIGN-LICENSE.md) |
| Kod aplikacji i prototypu oraz pozostałe dokumenty | Bez licencji: wszelkie prawa zastrzeżone. Decyzja właściciela PartPark z 2026-12-05 |
| Biblioteki aplikacji | React, three.js, supabase-js, jsPDF i fflate (MIT); `occt-import-js` i Open CASCADE (LGPL-2.1); krój DejaVu Sans (licencja Bitstream Vera). Zbudowana aplikacja podaje teksty licencji jsPDF, fflate, DejaVu Sans, `occt-import-js` i Open CASCADE pod adresem `/licenses/` |
| Biblioteki i krój osadzone w prototypie | three.js (MIT), jsPDF (MIT), JSZip (MIT albo GPLv3), DejaVu Sans (licencja Bitstream Vera). Teksty w [prototype/THIRD-PARTY-NOTICES.md](./prototype/THIRD-PARTY-NOTICES.md) |
| Kroje Bricolage Grotesque, Figtree i JetBrains Mono | SIL Open Font License 1.1 |

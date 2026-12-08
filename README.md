# PartPark

PartPark to aplikacja dla serwisantów i pracowników utrzymania ruchu: wskazują uszkodzoną część na modelu 3D produktu, widzą dobrany komplet z cenami poglądowymi i wysyłają producentowi zapytanie ofertowe.

| | |
|---|---|
| Stan | Prototyp w wersji 12, specyfikacja MVP w wersji 1.17 i aplikacja MVP: logowanie z rolami, cała ścieżka klienta „Produkt → Części → Zapytanie → Potwierdzenie” z miniaturami w katalogu, plikami PDF i XML, wysyłką e-mailem i listą „Moje zapytania” z przyciskiem „Wyślij”, panel administratora „Konta i role” i sBoM Studio producenta (Repozytorium z importem pliku STEP, Przegląd, Publikacja, Cennik, Zapytania ze statusem dla klienta, Poczta). Model i miniatury mają napis „Wygenerowano przy pomocy AI”. Wszystko jest wdrożone na Vercel i Supabase (ostatnio w nocy z 8 na 9 grudnia: przycisk „Wyślij” i „Wyślij ponownie”) |
| Charakter | Projekt szkoleniowy. Wszystkie dane w prototypie są fikcyjne |
| Co jest w repozytorium | Prototyp (źródła, plik gotowy do otwarcia, testy), aplikacja MVP z logowaniem, baza i dokumentacja |
| Czego jeszcze nie ma | Klucza usługi pocztowej: wysyłka e-mailem rusza, gdy właściciel PartPark założy konto usługi i wpisze klucz w Supabase; do tego czasu klient pobiera pliki i wysyła je sam. W bazie są dwa konta: administrator, który ma też rolę Klient, i producent |

## Jak obejrzeć prototyp

W przeglądarce: https://partpark-prototype.vercel.app/partpark-prototyp.html

Bez internetu: otwórz plik [`prototype/partpark-prototyp.html`](./prototype/partpark-prototyp.html) dwuklikiem na komputerze. Plik działa bez instalacji.

Prototyp ma dwie ścieżki, przełączane w nagłówku:

- **Klient:** Produkt → Części → Zapytanie → Potwierdzenie.
- **Producent · sBoM Studio:** Repozytorium → Przegląd → Publikacja → Cennik.

## Struktura repozytorium

```text
PartPark/
├── README.md                  ten plik
├── SPEC.md                    specyfikacja MVP (7 sekcji)
├── DESIGN.md                  system projektowy
├── DESIGN-LICENSE.md          źródło i licencja DESIGN.md oraz krojów pisma
├── package.json               skrypty budowania i testów, wersje bibliotek
├── package-lock.json          dokładne wersje zależności
├── .gitignore
├── .gitattributes
├── app/                       aplikacja MVP (React + TypeScript): logowanie z rolami, testy
├── supabase/                  baza: migracje, dane pilotażu, ustawienia logowania
├── docs/
│   ├── brief.md               brief: problem, użytkownik, wartość, zakres, wymagania do MVP
│   ├── wyniki-testow.md       uwagi osób testujących i co z nich wynikło
│   ├── otwarte-kwestie.md     decyzje właściciela i rzeczy do zrobienia
│   ├── specyfikacja.md        szeroka specyfikacja 2.4 (archiwum)
│   ├── kurs/                  odpowiedzi do zadań kursu (PR1, PR2)
│   └── szkice/                materiały robocze, m.in. wcześniejszy szkic sekcji 6 i 7 SPEC.md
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
| [SPEC.md](./SPEC.md) | Zakres MVP, ekrany głównej ścieżki, user stories z kryteriami | Przed budową aplikacji |
| [DESIGN.md](./DESIGN.md) | Kolory, typografia, ramka aplikacji, komponenty, dostępność, język | Przy każdym ekranie |
| [DESIGN-LICENSE.md](./DESIGN-LICENSE.md) | Źródło DESIGN.md, licencja CC BY 4.0, licencje krojów | Przed udostępnieniem DESIGN.md innym |
| [docs/brief.md](./docs/brief.md) | Brief prototypu i wymagania do MVP dodane po prototypie | Żeby sprawdzić, czy funkcja jest w zakresie |
| [docs/wyniki-testow.md](./docs/wyniki-testow.md) | Wyniki testów i zmiany, które z nich wynikły | Po każdym teście |
| [docs/specyfikacja.md](./docs/specyfikacja.md) | Specyfikacja 2.4: formaty danych, XML zapytania, architektura | Archiwum. Źródło opisu formatów danych i pliku XML; przy różnicach obowiązuje SPEC.md |
| [docs/otwarte-kwestie.md](./docs/otwarte-kwestie.md) | Decyzje właściciela PartPark, rzeczy do zrobienia i założenia do sprawdzenia przed budową | Przed każdym kolejnym etapem |
| [docs/kurs/](./docs/kurs/) | Odpowiedzi do pól formularzy PR1 i PR2 | Przy oddawaniu zadań kursu |
| [docs/szkice/SPEC-szkic-sekcji-6-7.md](./docs/szkice/SPEC-szkic-sekcji-6-7.md) | Wcześniejszy szkic sekcji „Kierunek budowy” i „Wygląd” | Zastąpiony przez sekcje 6 i 7 w SPEC.md 1.5 |

## Aplikacja MVP

Pierwszy krok to logowanie e-mailem, hasłem i kodem z aplikacji uwierzytelniającej dla trzech ról: klienta, producenta i administratora platformy. Drugi to początek ścieżki klienta: katalog i model serwisowy 3D, na którym klient zaznacza części i widzi komplet z cenami poglądowymi. Trzeci to panel administratora: administrator PartPark nadaje w aplikacji role Klient albo Producent. Klient widzi wszystkie opublikowane produkty, a producent tylko produkty i dane swojego producenta. Czwarty to sBoM Studio właściciela produktu: repozytorium modeli, przegląd części z indeksem, ceną i kompletem oraz publikacja wersji sBoM; producent pracuje na wersji roboczej i zmienia tylko swoje produkty. W tym samym module producent dodaje nowy produkt z pliku STEP i publikuje cennik: ceny wpisuje ręcznie albo wczytuje z pliku CSV, a każda wersja cennika zostawia trend i historię cen. Konto może mieć kilka ról naraz, np. Administrator i Klient: wybiera wtedy perspektywę przełącznikiem w nagłówku. Zapytanie ofertowe wychodzi e-mailem do biura obsługi klienta producenta, a adres tego biura producent ustawia w sekcji „Poczta” w sBoM Studio. Baza ma dane pilotażu (trzy produkty z prototypu) i dane przykładowe „Rowery”: cztery rowery Producenta E z sBoM, cenami, kompletami i instrukcjami wymiany. Opis zabezpieczeń, testów i uruchomienia na Supabase i Vercel jest w [app/README.md](./app/README.md).

Aplikacja jest wdrożona pod adresem https://partpark-app.vercel.app. Baza działa w projekcie Supabase we Frankfurcie. Konta administratora platformy i klienta zalogowały się 2026-12-06. Kolejne konta administrator PartPark zaprasza w panelu Supabase, a role nadaje im w aplikacji.

```bash
cd app
npm install
npm test        # reguły dostępu w bazie i ekrany aplikacji
```

## Praca nad prototypem

Potrzebny jest Node.js 20 lub nowszy.

```bash
npm install                      # biblioteki: three.js, jsPDF, JSZip, Playwright
npm run build                    # składa prototype/partpark-prototyp.html ze źródeł
npx playwright install chromium  # raz, przed pierwszym uruchomieniem testów
npm test                         # budowanie i trzy zestawy testów
```

Szczegóły są w [prototype/README.md](./prototype/README.md).

## Zasady

- **Dane fikcyjne.** W prototypie i w przykładach nie ma imion i nazwisk, adresów, telefonów ani nazw firm. Zamiast osób są role („Serwisant”), producenci nazywają się „Producent B”, „Producent C” i „Producent D”, a adresy e-mail mają domenę `.example`.
- **Plik gotowy do otwarcia jest w repozytorium.** Po każdej zmianie w `prototype/src/` uruchom `npm run build` i zapisz w tym samym commicie źródła razem z `prototype/partpark-prototyp.html`.
- **Zakres pilnuje SPEC.md.** Funkcja, której nie ma w briefie, trafia do kolumny „Poza zakresem”. Pytanie bez odpowiedzi ma oznaczenie `[DO USTALENIA: …]`.
- **Sekrety nie trafiają do repozytorium.** Pliki `.env` są pominięte w `.gitignore`.

## Licencje

| Co | Licencja |
|---|---|
| `DESIGN.md` | Creative Commons Uznanie autorstwa 4.0 (CC BY 4.0). Treść i nota w [DESIGN-LICENSE.md](./DESIGN-LICENSE.md) |
| Kod prototypu i pozostałe dokumenty | Bez licencji: wszelkie prawa zastrzeżone. Decyzja właściciela PartPark z 2026-12-05 |
| Biblioteki i krój osadzone w prototypie | three.js (MIT), jsPDF (MIT), JSZip (MIT albo GPLv3), DejaVu Sans (licencja Bitstream Vera). Teksty w [prototype/THIRD-PARTY-NOTICES.md](./prototype/THIRD-PARTY-NOTICES.md) |

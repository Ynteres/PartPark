# Aplikacja PartPark (MVP)

Zbudowane są: logowanie z drugim składnikiem dla trzech ról, cała ścieżka klienta, czyli ekrany „Produkt” i „Części” z modelem 3D, kompletem i cenami poglądowymi oraz „Zapytanie” i „Potwierdzenie” z plikami PDF i XML, wysyłka zapytania e-mailem do biura obsługi klienta producenta (funkcja Supabase `wyslij-zapytanie`, rusza po wpisaniu klucza usługi pocztowej), panel administratora „Konta i role” oraz sBoM Studio producenta: Repozytorium z importem pliku STEP, Przegląd, Publikacja, Cennik, sekcja „Poczta” z adresem biura obsługi klienta i „Zapytania” ze statusem dla klienta. Od 2026-12-08 karty katalogu mają miniaturę modelu, model i miniatury mają w prawym dolnym rogu napis „Wygenerowano przy pomocy AI”, a klient ma listę „Moje zapytania” z przyciskiem „Wyślij” i „Wyślij ponownie”.

| Rola | Co widzi po zalogowaniu |
|---|---|
| Klient | Katalog: wszystkie produkty z opublikowaną wersją sBoM, od każdego producenta, z miniaturą modelu. Karta produktu otwiera model serwisowy, na którym klient zaznacza części. Potem zapytanie ofertowe: pozycje po producentach, suma szacunkowa, dane firmy, wysyłka e-mailem do biura obsługi klienta producenta (gdy jest włączona) i pliki PDF i XML do pobrania, osobno albo w ZIP. Lista „Moje zapytania”: każde zapytanie z tego konta, stan wysyłki, przycisk „Wyślij” albo „Wyślij ponownie” (nieaktywny, dopóki wysyłka e-mailem nie jest włączona), status od producenta i ponowne pobranie plików |
| Producent (właściciel produktu) | sBoM Studio: repozytorium swoich modeli, przegląd części (nazwa, indeks, cena poglądowa, komplet, zatwierdzenie jako część zamienna) i publikacja wersji sBoM, nowy produkt z pliku STEP, cennik z importem CSV, trendem i historią cen sekcja „Poczta” z adresem biura obsługi klienta swojego producenta oraz „Zapytania”: zapytania klientów do swojego producenta i status „w przygotowaniu” albo „oferta wysłana”. Po publikacji przeglądarka zapisuje miniaturę produktu. Produktów, części, cen i kont innych producentów nie widzi i nie zmieni |
| Administrator platformy | Administracja platformy: lista kont z nadawaniem ról Klient i Producent, liczba kont według ról i wszystkie produkty |
| Konto bez roli | Informację „Konto bez nadanej roli” i żadnych danych |
| Konto z kilkoma rolami | Pierwszą perspektywę z kolejności Administrator, Producent, Klient oraz przełącznik perspektywy w nagłówku. Każda perspektywa to ekran jednej roli z tej tabeli |

Zakres opisuje [SPEC.md](../SPEC.md) (M1–M13, US1–US14, w wersji 1.17), a wygląd [DESIGN.md](../DESIGN.md), sekcje 6.8–6.12 i 6.14–6.19.

**Stan na 2026-12-06:** aplikacja działa pod adresem https://partpark-app.vercel.app i jest połączona z projektem Supabase `partpark` we Frankfurcie. Dwa konta przeszły całą ścieżkę na prawdziwej bazie: administrator platformy i klient. Każde: zaproszenie, ustawienie hasła, dodanie aplikacji uwierzytelniającej i ekran roli. Klient widzi w katalogu trzy opublikowane produkty. Konta producenta jeszcze nie ma, więc ten ekran jest sprawdzony tylko testami.

**Zmiana 2026-12-07:** w bazie są dwa konta: administrator platformy, który ma też rolę Klient, i producent przypisany do Producenta D (obie role nadane zapytaniem SQL na polecenie właściciela). Osobnego konta klienta, które przeszło tę ścieżkę 2026-12-06, już w bazie nie ma. Po migracjach sBoM Studio, cennika, importu i kilku ról baza ma 11 tabel z RLS i 32 reguły dostępu; kolumny `role` już w niej nie ma; niezalogowany nie ma żadnych praw, a zalogowany ma prawo zapisu na poziomie tabeli tylko do wersji roboczych (`sbom_drafts`).

**Wdrożenie 2026-12-08:** strona pokazuje od 8:45 czasu polskiego wersję z commita `24464d6`, czyli także ekrany „Zapytanie” i „Potwierdzenie”. Migracja `…_zapytanie_bok_i_dane_firmy.sql` jest wykonana w projekcie `partpark` kilka minut wcześniej. Sprawdzone na wdrożonej stronie w Chrome, bez logowania: ekran logowania, 7 nagłówków bezpieczeństwa i Content-Security-Policy bez `'unsafe-eval'`, teksty licencji jsPDF, fflate i DejaVu pod `/licenses/`, osobny plik modułu PDF i oba pliki kroju (`font/ttf`); bibliotek html2canvas, dompurify i canvg w paczce nie ma. Moduł PDF uruchomiony na tej stronie z fikcyjnym zapytaniem utworzył plik PDF (53 kB) bez naruszeń Content-Security-Policy. Ekranów po zalogowaniu na wdrożonej stronie nie sprawdziłem: haseł nie wpisuję.

**Wdrożenie 2026-12-08, wieczór:** migracja `…_wysylka_zapytan_i_poczta.sql` wykonana w projekcie `partpark` ok. 21:37 i sprawdzona zapytaniem w imieniu kont, z wycofaniem prób (rezerwacja numerów, przejęcie raz, odmowy, zmiana adresu BOK tylko przez producenta). Funkcja `wyslij-zapytanie` wdrożona ok. 21:40. Strona od 21:45 pokazuje wersję z commita `b7e8544`: „Wyślij zapytanie ofertowe” po włączeniu wysyłki i sekcję „Poczta” w sBoM Studio. Wysyłka ruszy po wpisaniu sekretu `RESEND_API_KEY` (krok 4).

**Wdrożenie 2026-12-08, późny wieczór:** migracja `…_miniatury_i_lista_zapytan.sql` i plik `supabase/seed-miniatury.sql` wykonane w projekcie `partpark` (SHA-256 obu plików sprawdzony przed wykonaniem). Sprawdzone zapytaniem w imieniu kont, z wycofaniem prób: 7 z 7 produktów ma miniaturę WebP; 12 tabel z RLS i 36 reguł (12 restrykcyjnych); aplikacja ma do `rfq_sends` tylko odczyt; `reserve_rfqs` już nie ma. Administrator z rolami Klient i Producent E tworzy dwa zapytania (do Producentów D i E) ze stanem „utworzone” i treścią, widzi oba, nie zapisze tabeli wprost, ustawi status tylko zapytaniu do Producenta E i miniaturę tylko produktowi Producenta E; zły format miniatury i nieznany status baza odrzuca. Producent D widzi 1 zapytanie (do siebie), ustawia mu „oferta wysłana”, którą klient od razu widzi, nie zmieni zapytania do Producenta E i nie utworzy zapytania. Bez drugiego składnika: 0 wierszy i odmowa. Po próbach `rfq_sends` jest pusta, a miniatury bez zmian. Funkcja `wyslij-zapytanie` się nie zmienia.

**Wdrożenie w nocy z 8 na 9 grudnia:** migracja `…_wyslij_z_listy_zapytan.sql` wykonana w projekcie `partpark` (SHA-256 sprawdzony) i sprawdzona zapytaniem w imieniu kont, z wycofaniem prób: istniejące zapytanie konta administratora da się przejąć do wysyłki (próba 1), po odrzuceniu ponownie (próba 2), w toku i po wysłaniu nie, a konto producenta D nie przejmie cudzego. Funkcja `wyslij-zapytanie` wdrożona ponownie w panelu Supabase (Edge Functions → wyslij-zapytanie → Code → „Deploy updates”), „Verify JWT with legacy secret” nadal wyłączone. Potem strona z przyciskiem „Wyślij” (commit `c7eed30`).

**Wdrożenie 2026-12-07:** strona pokazuje od 9:49 czasu polskiego wersję z commita `23c9b82`: ścieżkę klienta „Produkt → Części”, panel „Konta i role”, sBoM Studio z cennikiem i importem pliku STEP oraz kilka ról na koncie z przełącznikiem perspektywy. Poprzednie wdrożenie (0:24, commit `7aede0a`) nie miało jeszcze kilku ról. Dzień wcześniej Vercel odmawiał wdrożeń: plan darmowy pozwala na 100 dziennie, a każdy commit wdrażał pięć projektów podłączonych do repozytorium (od 2026-12-06 dwa). Sprawdzone na wdrożonej stronie w Chrome, bez logowania (na wdrożeniu z 0:24; po wdrożeniu z 9:49 sprawdziłem ekran logowania i to, że strona jest w nowej wersji): ekran logowania, nagłówek Content-Security-Policy z `'wasm-unsafe-eval'` i bez `'unsafe-eval'`, teksty licencji pod `/licenses/`, plik konwertera podany jako `application/wasm`. Konwerter uruchomiony na tej stronie odczytał plik testowy z repozytorium: 8 elementów, 0 naruszeń Content-Security-Policy. Ekranów po zalogowaniu na wdrożonej stronie nie sprawdziłem: haseł nie wpisuję.

## Jak to jest zabezpieczone

- **Hasło i kod.** Logowanie e-mailem i hasłem, potem kod z aplikacji uwierzytelniającej (TOTP). Przy pierwszym logowaniu konto musi dodać aplikację uwierzytelniającą.
- **Baza pilnuje dostępu, nie ekran.** Każda tabela ma włączone RLS. Polityka restrykcyjna wymaga poziomu `aal2`, więc bez kodu z aplikacji baza nie zwraca żadnego wiersza. Zalogowany użytkownik ma tylko odczyt, z czterema wyjątkami: administrator może zmienić rolę i producenta w profilu konta, a producent może zapisać wersję roboczą sBoM swojego produktu, dopisać indeks serwisowy swojego producenta i zmienić adres biura obsługi klienta swojego producenta (tylko kolumnę `bok_email`).
- **Do katalogu klientów prowadzi jedna droga: publikacja.** Aplikacja nie ma prawa zapisu do części, kompletów, produktów ani cenników. Zmiany producenta leżą w wersji roboczej, której klient nie widzi. Funkcja `publish_sbom` przenosi je do katalogu, podnosi numer wersji i sama sprawdza, czy wywołuje ją producent tego produktu z drugim składnikiem. Część zamienna bez indeksu albo bez ceny zatrzymuje publikację w bazie, nie tylko na ekranie.
- **Ceny i nowe produkty też zmieniają tylko funkcje bazy.** `publish_prices` przyjmuje ceny wyłącznie dla indeksów producenta zalogowanego konta, zapisuje wersję cennika i każdą zmianę ceny. `import_model` zakłada produkt jako szkic bez wersji sBoM, którego klient nie widzi; `import_parts` dopisuje elementy tylko do własnego szkicu i pilnuje limitów (500 elementów, wielkość siatki); `delete_draft_model` usuwa tylko własny szkic, nigdy opublikowany produkt. Każda z tych funkcji sama sprawdza producenta i drugi składnik.
- **Pliki zapytania powstają w przeglądarce klienta.** XML i PDF (biblioteka jsPDF, krój DejaVu Sans z polskimi znakami osadzony w pliku) tworzy przeglądarka z danych, które klient już widzi; nic nie wychodzi do serwera. Domyślne dane firmy aplikacja tylko czyta: wpisuje je administrator PartPark w panelu Supabase (konto, które dostaje rolę Klient bez danych, dostaje fikcyjne dane wersji demo), a zmiana w formularzu dotyczy jednego zapytania. Numer zapytania nadaje baza przy zapisie zapytania (RFQ-data-kolejny numer-numer producenta), a treść zapytania zostaje w bazie, więc lista „Moje zapytania” odtwarza z niej pliki. jsPDF sięga po trzy biblioteki tylko dla funkcji, których aplikacja nie używa (html2canvas, dompurify, canvg); `vite.config.ts` podmienia je na moduł, który zgłasza błąd, więc paczka strony ich nie zawiera. Teksty licencji jsPDF i fflate (MIT) oraz kroju DejaVu Sans (licencja Bitstream Vera) zbudowana aplikacja podaje pod adresem `/licenses/`.
- **Wysyłka e-mailem: adresata wybiera baza, nie przeglądarka.** Każde zapytanie zapisuje funkcja `create_rfqs` (jedno na producenta, limit 20 na konto w ciągu doby). Przeglądarka tworzy pliki i przekazuje je funkcji Supabase `wyslij-zapytanie`. Funkcja woła bazę tokenem klienta: `claim_rfq_send` oddaje aktualny adres BOK tylko dla zapytania tego konta, które jeszcze nie wyszło, najwyżej 5 razy, a `finish_rfq_send` zapisuje wynik. Funkcja nie ma klucza serwisowego; ma tylko klucz usługi pocztowej (sekret `RESEND_API_KEY`). Aplikacja ma do tabeli `rfq_sends` tylko odczyt: klient swoich zapytań, producent zapytań do swojego producenta; status od producenta zmienia funkcja `set_offer_status`. Pole „Odpowiedz do” to e-mail klienta z formularza i part.park@proton.me.
- **Plik STEP nie opuszcza komputera producenta.** Na model zamienia go przeglądarka (Open CASCADE w WebAssembly, biblioteka `occt-import-js`). Do bazy trafiają siatki i nazwy elementów. Biblioteka i Open CASCADE mają licencję LGPL-2.1; zbudowana aplikacja podaje teksty obu licencji pod adresem `/licenses/`.
- **Role są w tabeli `profiles`**, a nie w metadanych użytkownika, które użytkownik mógłby zmienić. To trzy niezależne cechy konta: administrator (`is_administrator`), klient (`is_client`) i przypisany producent (`producer_id`). Klient widzi wszystkie opublikowane produkty, producent tylko dane swojego producenta, administrator wszystko. Konto bez roli nie widzi niczego poza własnym profilem.
- **Konto może mieć kilka ról, a ich uprawnienia się sumują.** Baza pokazuje kontu to, na co pozwala każda z jego ról; konto z rolami Klient i Producent widzi opublikowane produkty wszystkich producentów. Perspektywa w nagłówku wybiera tylko ekran. Dlatego sBoM Studio i cennik pytają wprost o dane swojego producenta, a katalog klienta o produkty opublikowane: bez tego konto z kilkoma rolami zobaczyłoby w repozytorium cudze modele, a w katalogu własne szkice. Zapisy i tak rozstrzyga baza: wersję roboczą, publikację i ceny przyjmuje tylko dla producenta konta.
- **Role nadaje administrator, a granic pilnuje baza.** Reguła dostępu pozwala administratorowi z drugim składnikiem zmienić role Klient i Producent na każdym koncie, także swoim. Roli administratora nie nada i nie zdejmie nikt przez aplikację: zalogowany użytkownik ma prawo zapisu tylko do kolumn `is_client` i `producer_id`, więc odmowa zapada, zanim baza sprawdzi reguły. Baza zapisuje, kto i kiedy ostatnio zmienił role.
- **Nie ma rejestracji ani samodzielnego resetu hasła.** Konta zakłada administrator PartPark zaproszeniem w panelu Supabase. Każde nowe konto dostaje od razu profil bez roli. Nowy użytkownik dostaje jednorazowy link i sam ustawia hasło (co najmniej 12 znaków). Hasło nigdy nie idzie pocztą.
- **Ekran nie zdradza, czy konto istnieje.** Zły e-mail i złe hasło dają ten sam komunikat.
- **Sesja żyje w jednej karcie** (`sessionStorage`) i znika po jej zamknięciu. Po 30 minutach bezczynności aplikacja wylogowuje.
- **Nagłówki z `vercel.json`:** Content-Security-Policy bez skryptów i stylów spoza własnej domeny, HSTS, zakaz osadzania w ramce, brak nagłówka Referer. `script-src` ma `'wasm-unsafe-eval'`, bo konwerter plików STEP to WebAssembly. `'unsafe-eval'` nie ma: biblioteka konwertera składała dwie funkcje z tekstu, więc wtyczka w `vite.config.ts` podmienia te fragmenty przy budowaniu na zwykły kod. Budowanie przerywa się, gdy plik biblioteki jest inny niż sprawdzony (skrót SHA-256), czyli po zmianie wersji `occt-import-js` trzeba przejrzeć podmiany od nowa.
- **W przeglądarce jest tylko klucz publiczny** (`sb_publishable_…`). Klucza `secret` aplikacja nie używa.

## Pliki

| Plik | Co zawiera |
|---|---|
| `src/lib/supabase.ts` | Klient Supabase i odczyt linku z e-maila |
| `src/lib/auth.ts` | Kolejność ekranów, komunikaty, potwierdzenie kodu, wylogowanie |
| `src/screens/` | Ekrany: logowanie, kod, pierwsze logowanie z kodem QR, ustawienie hasła, ekran roli, ścieżka klienta (`Client.tsx`), panel administratora (`Admin.tsx`), sBoM Studio (`Studio.tsx`) |
| `src/lib/studio.ts` | sBoM Studio: repozytorium, wersja robocza, blokady publikacji, opis zmian, zapis zaimportowanego modelu |
| `src/lib/step.ts` | Zamiana pliku STEP na elementy modelu w przeglądarce: metry, oś Y do góry, siatki zapisane zwięźle, kierunki rozsunięcia |
| `src/lib/prices.ts` | Cennik: odczyt, trend, historia, wzór i odczyt pliku CSV, publikacja |
| `src/screens/ImportStep.tsx`, `src/screens/Prices.tsx` | Karta „Nowy model z pliku STEP” w repozytorium i ekran „Cennik” |
| `vite.config.ts` | Budowanie; wtyczka, która usuwa z biblioteki konwertera składanie funkcji z tekstu |
| `src/lib/catalog.ts` | Katalog i model z bazy, pozycje kompletu, sumy poglądowe |
| `src/lib/rfq.ts`, `src/screens/Request.tsx` | Zapytanie ofertowe: grupy pozycji po producentach, formularz z danymi domyślnymi, plik XML, paczka ZIP, zapis zapytań w bazie (numer, treść), wysyłka, odczyt listy i status od producenta; ekrany „Zapytanie” i „Potwierdzenie” |
| `src/screens/RfqList.tsx` | Listy zapytań: „Moje zapytania” klienta i „Zapytania” w sBoM Studio ze statusem dla klienta |
| `src/viewer/thumbnail.ts` | Miniatura produktu z modelu 3D (WebP 600 × 400) i napis „Wygenerowano przy pomocy AI”, ten sam co na modelu |
| `tools/miniatury.mjs` | Narzędzie, które tworzy miniatury produktów z danych przykładowych: baza testowa z migracjami i danymi, ten sam kod co w aplikacji, przeglądarka testowa; wynik zapisuje w `../supabase/seed-miniatury.sql` |
| `../supabase/seed-miniatury.sql` | Miniatury 7 produktów z danych pilotażu i danych przykładowych. Wykonuje się po `seed.sql` i `seed-rowery.sql` |
| `src/lib/poczta.ts`, `src/screens/Mail.tsx` | Sekcja „Poczta” w sBoM Studio: odczyt i zapis adresu BOK swojego producenta |
| `../supabase/functions/wyslij-zapytanie/index.ts` | Funkcja Supabase, która wysyła zapytanie e-mailem przez usługę pocztową (Resend) |
| `src/lib/rfqPdf.ts`, `src/fonts/` | Plik PDF zapytania (jsPDF) i krój DejaVu Sans, podzbiór z polskimi znakami, z licencją. Przeglądarka pobiera je dopiero przy pierwszym pobraniu pliku PDF |
| `src/viewer/` | Model serwisowy 3D (three.js): obrót, rozsunięcie, wskazywanie części. Przeglądarka pobiera tę część aplikacji dopiero po otwarciu produktu |
| `vercel.json` | Nagłówki bezpieczeństwa |
| `tests/rls.test.mjs` | Testy reguł dostępu na bazie testowej w pamięci |
| `tests/e2e.mjs` | Testy ekranów w przeglądarce, z atrapą Supabase |
| `../supabase/migrations/` | Tabele, role i reguły dostępu |
| `../supabase/seed.sql` | Dane pilotażu: trzech producentów, trzy produkty, 25 części zamiennych z kompletami i cenami poglądowymi oraz kształty modeli. Przeniesione z prototypu w wersji 12, fikcyjne |
| `../supabase/seed-rowery.sql` | Dane przykładowe „Rowery”: Producent E i cztery produkty (rower górski, szosowy, turystyczny, dziecięcy), razem 77 elementów modeli, 66 części zamiennych, 111 pozycji kompletów, 32 indeksy serwisowe i 66 instrukcji wymiany. Fikcyjne. Wykonuje się po `seed.sql` |
| `tests/seed-rowery.test.mjs` | Testy danych rowerów i tabeli instrukcji |
| `tests/studio.test.mjs` | Testy sBoM Studio w bazie: wersja robocza, publikacja, dopisywanie indeksów |
| `tests/cennik-import.test.mjs` | Testy cennika i importu w bazie: publikacja cen, historia, odmowy, szkic, publikacja wersji 1, usunięcie szkicu |
| `tests/zapytanie.test.mjs` | Testy danych do zapytania w bazie: kto widzi adres BOK i domyślne dane firmy, odmowa zmiany z aplikacji, migracja na bazie z producentami |
| `tests/wysylka.test.mjs` | Testy wysyłki w bazie: tworzenie zapytań z numerami, limit 20 na dobę, przejęcie numeru jeden raz, wysyłka później i ponowna (najwyżej 5 prób, aktualny adres BOK), adres BOK zmieniany przez producenta, fikcyjne dane domyślne |
| `tests/lista-miniatury.test.mjs` | Testy listy zapytań i miniatur w bazie: kto widzi które zapytania, status tylko od producenta zapytania, zapis miniatury tylko przez producenta produktu, format miniatury, plik `seed-miniatury.sql` |
| `tests/kilka-rol-przejscie.test.mjs` | Test przejścia z jednej roli na kilka: baza z kontami w starym układzie, migracja, okres, w którym starsza wersja strony nadal czyta jedną rolę, i migracja porządkowa |
| `tests/fixtures/wozek-platformowy.step` | Plik STEP do testów importu: fikcyjny wózek platformowy z 8 elementów, wygenerowany programem (CadQuery) |
| `../supabase/config.jsonc` | Ustawienia logowania dla pracy lokalnej, wzór dla projektu w chmurze |

## Praca lokalna

Potrzebny jest Node.js 22 lub nowszy.

```bash
cd app
npm install
cp .env.example .env.local   # wpisz adres projektu i klucz publiczny
npm run dev                  # http://localhost:5173
```

## Testy

```bash
npm run test:rls   # 71 testów: 23 reguł dostępu, 7 danych rowerów z instrukcjami, 9 sBoM Studio, 6 cennika i importu, 3 przejścia na kilka ról, 7 danych do zapytania, 9 wysyłki, 7 listy zapytań i miniatur
npm run test:e2e   # 26 scenariuszy w przeglądarce; kończy się wierszem ALL OK albo FAILED
npm test           # oba zestawy
```

- `test:rls` ładuje prawdziwe migracje do bazy testowej (PGlite, Postgres w WebAssembly) i sprawdza, co widzi każda rola z drugim składnikiem i bez niego. Osobne testy pytają jako jeden producent o dane drugiego po identyfikatorach oraz próbują zmienić rolę z każdego konta: udaje się to tylko administratorowi i tylko w dozwolonym zakresie.
- `test:e2e` buduje aplikację, podaje ją z nagłówkami z `vercel.json` i przechodzi ekrany w Chromium. Supabase zastępuje atrapa odpowiedzi HTTP, więc ten zestaw nie sprawdza prawdziwego serwera logowania.
- Scenariusze zapytania pobierają pliki ZIP, PDF i XML i sprawdzają ich zawartość. Tekst pliku PDF, także polskie znaki, czyta program `pdftotext` (pakiet poppler); gdy go nie ma, ten jeden test jest pomijany z informacją w wyniku.
- Zrzuty w ciemnym motywie: zmienne `SHOTS` (katalog na zrzuty) i `COLOR_SCHEME=dark`.
- Scenariusz importu wczytuje w przeglądarce testowej prawdziwy plik STEP z `tests/fixtures/` przy nagłówkach z `vercel.json`, więc sprawdza też, że konwerter działa pod Content-Security-Policy.
- Jeden scenariusz: zmienna `E2E_ONLY` z fragmentem nazwy, np. w PowerShell `$env:E2E_ONLY = "cennik"; npm run test:e2e`.
- Przed pierwszym uruchomieniem `test:e2e`: `npx playwright install chromium`.
- Gdy pobranie Chromium się nie uda, np. sieć blokuje `cdn.playwright.dev`, testy mogą użyć przeglądarki z systemu. W PowerShell: `$env:PW_CHANNEL = "msedge"; npm run test:e2e` (albo `"chrome"`).

## Uruchomienie na Supabase i Vercel

Kroki 1 i 2 są wykonane (2026-12-06). Zostają tu jako opis, jak odtworzyć środowisko. Krok 3 opisuje zakładanie kont; dwa pierwsze już działają. Krok 4 włącza wysyłkę e-mailem.

### Co jest uruchomione

| | |
|---|---|
| Aplikacja | https://partpark-app.vercel.app. Projekt Vercel `partpark-app` w zespole PartPark, repozytorium `Ynteres/PartPark`, Root Directory `app`, gałąź `main`. Każda zmiana na `main` wdraża się sama |
| Baza | Projekt Supabase `partpark` w organizacji PartPark, region Central EU (Frankfurt, `eu-central-1`), plan darmowy. Adres: `https://kiosykxcfxkxyrtmsouw.supabase.co` |
| Zmienne w Vercel | `VITE_SUPABASE_URL` jest ustawiona dla Production, Preview i Development, a `VITE_SUPABASE_PUBLISHABLE_KEY` tylko dla Production (klucz wpisał właściciel PartPark), więc wdrożenia Preview nie połączą się z bazą (stan na 2026-12-13). `VITE_ADMIN_CONTACT_EMAIL` = part.park@proton.me (od 2026-12-08, Production i Preview), więc ekran logowania pokazuje „Napisz do administratora PartPark: part.park@proton.me” z linkiem do poczty |
| Funkcja Supabase | `wyslij-zapytanie`, wdrożona 2026-12-08 w panelu, z wyłączonym „Verify JWT with legacy secret”. Sekretu `RESEND_API_KEY` jeszcze nie ma, więc funkcja odpowiada `{"ready": false}`, a strona działa bez wysyłki |
| Sprawdzone 2026-12-06 | Budowanie na Vercel i nagłówki bezpieczeństwa w odpowiedzi serwera. W bazie: 9 tabel z RLS, 28 reguł dostępu, brak uprawnień dla niezalogowanych; zalogowani mają odczyt oraz zmianę dwóch kolumn profilu (rola, producent), którą reguła dostępu dopuszcza tylko administratorowi. Na wdrożonej stronie: ekran logowania; serwer logowania przyjmuje klucz publiczny i zgłasza wyłączoną rejestrację; zapytanie o tabelę `products` bez logowania kończy się odmową (HTTP 401); w paczce aplikacji jest tylko klucz publiczny. Konto administratora: zaproszenie przy wyłączonej rejestracji, hasło, kod z aplikacji uwierzytelniającej i ekran roli z trzema produktami. Konto klienta: ta sama ścieżka i katalog z trzema produktami. Po migracji panelu administratora, zapytaniem w panelu Supabase w imieniu obu kont: klient z kodem widzi 3 produkty, 3 producentów, 32 elementy modeli i 48 pozycji kompletów, bez kodu nic, i nie zmieni żadnej roli; administrator zapisuje rolę Klient innemu kontu, nie zmieni własnej roli, a nadanie roli administratora baza odrzuca |

Starszy, pusty projekt Supabase `supabase-aqua-flame` (region `us-east-1`, USA) usunąłem na polecenie właściciela 2026-12-08, razem z unieważnieniem jego kluczy; wcześniej był podłączony do usuniętego tego samego dnia projektu Vercel `my-part-park-demo`. W organizacji PartPark jest już tylko projekt `partpark`.

### 1. Projekt Supabase

1. Utwórz projekt i wskaż **konkretny region w Unii Europejskiej**, np. „Central EU (Frankfurt)”. Ogólny region „Europe” umieścił pierwszy projekt w Londynie, czyli poza UE, i trzeba go było usunąć. Hasło bazy zapisz w menedżerze haseł.
2. W tym samym formularzu, w części „Data access”: zostaw „Enable Data API”, wyłącz „Grant API access to new tables automatically” i włącz „Enable RLS on new tables automatically”. Uprawnienia do tabel nadają wtedy wyłącznie migracje.
3. W SQL Editor wykonaj po kolei pliki z `supabase/migrations/`, potem `supabase/seed.sql`, `supabase/seed-rowery.sql`, a na koniec `supabase/seed-miniatury.sql` (miniatury produktów do katalogu). Panel ostrzega przy tym ostatnim pliku o „UPDATE without a WHERE clause”; każdy wiersz ma warunek `where code = …`, a ostrzeżenie bierze się z długości obrazów w zapytaniu.
4. Authentication → Sign In / Providers:
   - wyłącz „Allow new users to sign up”, zostaw włączone „Confirm email”;
   - w dostawcy Email ustaw „Minimum password length” na 12 i włącz „Secure password change”;
   - nie włączaj „Require current password when updating”, bo zaproszony użytkownik nie ma jeszcze hasła.
5. Authentication → URL Configuration: w „Site URL” wpisz adres aplikacji na Vercel, a w „Redirect URLs” ten sam adres z końcówką `/**` oraz `http://localhost:5173/**` do pracy lokalnej.
6. TOTP jest włączone domyślnie. Niczego nie zmieniaj w ustawieniach MFA.
7. Na koniec otwórz Advisors → Security Advisor. Po wszystkich migracjach pokazuje 0 błędów i jedno ostrzeżenie: wyłączoną ochronę przed hasłami z wycieków, która jest dostępna dopiero w planie Pro.

Dwa ustawienia zostały na wartościach domyślnych, bo nie sprawdziłem ich wpływu na zaproszenia:

- „Enable magic links and email OTP” (włączone). Aplikacja nie pokazuje logowania linkiem, ale serwer Supabase je przyjmuje. Taki link nie omija kodu z aplikacji uwierzytelniającej: bez niego baza nie zwraca żadnego wiersza.
- „Limit duration of AAL1 sessions” w ustawieniach MFA. Kończy sesję, jeśli użytkownik nie poda kodu w ciągu 15 minut od logowania.

### 2. Projekt Vercel

1. Nowy projekt z repozytorium `Ynteres/PartPark`, Root Directory: `app`, Framework Preset: Vite.
2. Zmienne środowiskowe: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (klucz „Publishable key” z Project Settings → API Keys, nigdy klucz z sekcji „Secret keys”) i adres kontaktowy `VITE_ADMIN_CONTACT_EMAIL` (w wersji demo part.park@proton.me).
3. Zmienne trafiają do aplikacji przy budowaniu. Po każdej zmianie zmiennej potrzebne jest nowe wdrożenie.
4. Po wdrożeniu wróć do kroku 1.5 i wpisz adres aplikacji.

### 3. Konta i role

Konto powstaje w dwóch ruchach.

1. **Zaproszenie** w panelu Supabase: Authentication → Users → „Invite user”. Baza od razu zakłada kontu profil bez roli (wyzwalacz na `auth.users`). Takie konto loguje się, ale widzi tylko informację „Konto bez nadanej roli”.
2. **Rola.** Klient albo Producent: administrator PartPark nadaje ją w aplikacji, na ekranie „Administracja platformy”, w części „Konta i role”. Przy roli Producent wybiera producenta z listy.

Rolę administratora platformy nadaje się tylko zapytaniem w SQL Editor, bo aplikacja celowo tego nie umożliwia. Tak samo dodaje się na razie nowego producenta:

```sql
-- administrator platformy
update public.profiles set is_administrator = true
where user_id = (select id from auth.users where email = 'ADRES');

-- nowy producent na liście wyboru w panelu, z adresem biura obsługi klienta
insert into public.producers (name, bok_email) values ('NAZWA', 'ADRES-BOK');
```

Adres biura obsługi klienta producenta i domyślne dane firmy klienta (sześć pól formularza zapytania) też wpisuje się w panelu Supabase: w Table Editor, w tabelach `producers` (kolumna `bok_email`) i `profiles` (kolumny `company_name`, `contact_person`, `tax_id`, `phone`, `contact_email`, `delivery_address`), albo zapytaniem:

```sql
update public.producers set bok_email = 'ADRES-BOK' where name = 'NAZWA';

update public.profiles
set company_name = 'FIRMA', contact_person = 'OSOBA', tax_id = 'NIP', phone = 'TELEFON',
    contact_email = 'E-MAIL', delivery_address = 'ADRES DOSTAWY'
where user_id = (select id from auth.users where email = 'ADRES');
```

Migracja `…_zapytanie_bok_i_dane_firmy.sql` wpisała producentom przykładowe adresy w domenie `.example`, która nie przyjmuje poczty. 2026-12-08, na polecenie właściciela, wszyscy producenci w bazie `partpark` dostali adres BOK part.park@proton.me, tak jak w `supabase/seed.sql` i `supabase/seed-rowery.sql`: w wersji demo to jedna skrzynka platformy, z której mają też wychodzić zapytania. Konto z rolą Klient dostało wtedy fikcyjne dane domyślne: firma „Serwis testowy”, osoba kontaktowa „Kierownik utrzymania ruchu”, NIP 0000000000, telefon 000 000 000, e-mail serwis@firma.example, adres dostawy „Hala 1, zakład testowy”. Kolejnym kontom z rolą Klient wpisuje się je tym samym zapytaniem.

### 4. Wysyłka e-mailem

1. Supabase → Edge Functions → „Deploy a new function” → „Via Editor”. Nazwa: `wyslij-zapytanie`, treść: plik `supabase/functions/wyslij-zapytanie/index.ts`. Potem w zakładce Settings funkcji wyłącz „Verify JWT with legacy secret” i zapisz: projekt podpisuje tokeny logowania kluczem ECC (P-256), a ten przełącznik przepuszcza tylko tokeny podpisane starym kluczem. Dostępu pilnuje baza: funkcja woła ją tokenem klienta, więc bez logowania z drugim składnikiem nic nie wyśle; bez logowania można tylko zapytać, czy wysyłka jest włączona.
2. Konto usługi pocztowej Resend zakłada właściciel PartPark, w wersji demo na part.park@proton.me, i tworzy w nim klucz API z prawem wysyłki.
3. Supabase → Edge Functions → Secrets: sekret `RESEND_API_KEY` z tym kluczem. Klucz wpisuje właściciel; nie trafia do repozytorium ani do przeglądarki.
4. Strony nie trzeba wdrażać ponownie: po zalogowaniu ekran pyta funkcję, czy wysyłka jest włączona, i wtedy pokazuje „Wyślij zapytanie ofertowe”.
5. Bez własnej domeny usługa przyjmuje tylko nadawcę onboarding@resend.dev i wysyła tylko na adres właściciela konta usługi, czyli w demo na part.park@proton.me. Zapytanie na inny adres BOK kończy się na ekranie „Potwierdzenie” informacją, że nie zostało wysłane. Po dodaniu domeny w usłudze wpisz sekret `RFQ_FROM`, np. `PartPark <zapytania@twoja-domena>`. (Zachowanie trybu testowego to wiedza agenta, niepotwierdzona w dokumentacji usługi.)

### Panel administratora: co jest, a czego jeszcze nie ma

- **Jest:** lista kont z adresem e-mail i obecnymi rolami, pola wyboru Klient i Producent (z wyborem producenta) na każdym koncie, także na koncie administratora i własnym, kafle z liczbą kont według ról, lista wszystkich produktów. Zmiana działa od następnego zapytania tego konta, bez ponownego logowania. Konto z kilkoma rolami jest liczone w każdym kaflu swojej roli.
- **Kilka ról (2026-12-07):** migracja `…_kilka_rol_na_koncie.sql` zamienia jedną kolumnę `role` na cechy konta i zostawia `role` jako wartość pochodną, żeby wdrożona wcześniej strona działała do wdrożenia nowej. Migracja `…_kilka_rol_porzadki.sql` usuwa `role`; wykonuje się ją dopiero, gdy strona jest w nowej wersji.
- **Nie ma:** zapraszania kont, dodawania producentów, nadawania roli administratora, domyślnych danych firmy klienta, adresów biur obsługi klienta, resetu hasła i aplikacji uwierzytelniającej. Te czynności zostają w panelu Supabase. Zaproszenie wymaga klucza serwisowego, którego przeglądarka nie może dostać, więc dojdzie razem z funkcją po stronie serwera.
- **Zostało w bazie:** tabela `client_product_access` z czasu, gdy klient widział tylko wskazane produkty. Żadna reguła z niej nie korzysta.

### sBoM Studio: co jest, a czego jeszcze nie ma

- **Jest (2026-12-06):** repozytorium modeli producenta z wersją i stanem (opublikowany, zmiany robocze, szkic); przegląd z modelem 3D i listą wszystkich elementów; edytor elementu: nazwa, indeks serwisowy, cena poglądowa, „Zatwierdź jako część zamienną”, „Wyłącz z części zamiennych”, komplet z elementów modelu i indeksów serwisowych, „Dodaj indeks ręcznie”; publikacja z liczbą części, listą zmian i blokadą, gdy części zamiennej brakuje indeksu albo ceny.
- **Wersja robocza:** tabela `sbom_drafts`, jedna na produkt, zapisuje się sama chwilę po zmianie. Klient jej nie widzi.
- **Nowy produkt z pliku STEP (2026-12-06):** karta „Nowy model z pliku STEP” pod listą modeli: nazwa produktu, kod produktu, „Importuj STEP”. Plik do 20 MB, model do 500 elementów. Elementy dostają nazwy komponentów z pliku, kolory z pliku i kierunek rozsunięcia od środka modelu. Produkt powstaje jako szkic bez części zamiennych; „Usuń szkic” kasuje go razem z elementami. Po publikacji wersji 1 widzi go klient.
- **Cennik (2026-12-06):** wszystkie indeksy producenta, czyli części zamienne i indeksy serwisowe, z ceną poglądową netto. Nowa cena w polu wiersza albo z pliku CSV (`indeks;nazwa;cena_netto`; pierwsza kolumna to indeks, ostatnia to cena); „Pobierz wzór CSV” daje plik z obecnymi cenami. Wiersze pliku z nieznanym indeksem albo błędną ceną nie są wczytywane i trafiają na listę do sprawdzenia. „Opublikuj cennik vN” zapisuje wersję; wiersz pokazuje trend względem poprzedniej wersji (wzrost, stała, spadek ze zmianą w procentach) i historię zmian.
- **Zapytania i miniatury (2026-12-08):** pozycja „Zapytania” w pasku kroków Studio otwiera listę zapytań klientów do swojego producenta; rozwinięty wiersz ma podgląd plików, listę wyboru statusu i „Zapisz status”. Po „Opublikuj sBoM vN” przeglądarka tworzy miniaturę z modelu i zapisuje ją przy produkcie (funkcja `set_product_thumbnail`); gdy to się nie uda, publikacja i tak zostaje, a karta ma starą miniaturę albo pustą ramkę. Nową miniaturę dla danych przykładowych tworzy `node tools/miniatury.mjs`.
- **Poczta (2026-12-08):** pozycja „Poczta” w pasku kroków Studio otwiera pole z adresem biura obsługi klienta swojego producenta, „Zapisz” i potwierdzenie zapisu. Baza dopuszcza zmianę tylko tej kolumny i tylko własnego producenta.
- **Nie ma:** propozycji automatu, importu PNG, „Zobacz jako klient”, serwera konwersji plików STEP.
- **Ograniczenia importu:** konwersja działa w głównym wątku karty, więc przy dużym pliku ekran nie reaguje do jej końca. Czas i pamięć dla plików bliskich 20 MB nie są zmierzone. Element modelu ma jedną siatkę i jeden kolor.
- **Inaczej niż we wzorze z `DESIGN.md` 6.12:** model nie koloruje elementów według stanu (zielony, bursztynowy), lista nie ma filtrów, a kafle publikacji pokazują części zamienne, elementy modelu i zmienione elementy. Karta importu nie ma importu PNG, plików przykładowych ani kart pomocy. Cennik jest listą wierszy z polem nowej ceny: kafle trendu nie filtrują i nie mają ikon ani paska udziałów, historia jest listą bez wykresu, a import CSV wpisuje ceny w pola zamiast osobnego trybu podglądu.
- **Sprawdzone:** testami w bazie testowej i w przeglądarce testowej na atrapie; import na pliku testowym z repozytorium. Na prawdziwej bazie odmowy: klient i administrator nie widzą wersji roboczych i niczego nie opublikują; administrator, konto bez roli, konto bez drugiego składnika i niezalogowany nie widzą cenników, nie opublikują cen, nie założą szkicu i nie usuną produktu.
- **Sprawdzone na prawdziwej bazie w imieniu konta producenta (2026-12-07), zapytaniem w panelu Supabase, z wycofaniem każdego zapisu:** konto Producenta D widzi 1 produkt, 10 elementów i 13 indeksów serwisowych, a obcego produktu po identyfikatorze nie widzi; publikacja cennika daje wersję 1 i wpis historii; wersja robocza z publikacją daje sBoM v5; szkic z importu powstaje, przyjmuje element i daje się usunąć; cena cudzego indeksu, publikacja cudzego produktu, dopisanie elementów do opublikowanego produktu, usunięcie opublikowanego produktu i zmiana własnej roli kończą się odmową; bez kodu konto nie widzi niczego. Po próbach baza jest bez zmian.
- **Nie sprawdzone:** te same czynności na ekranach po zalogowaniu kontem producenta (haseł nie wpisuję) oraz pliki STEP producenta.

### Dane przykładowe „Rowery” i instrukcje wymiany

- **Co jest w bazie (2026-12-06):** Producent E z czterema opublikowanymi produktami: rower górski RG 290, szosowy RS 280, turystyczny RT 281 i dziecięcy RD 200. Każdy ma model 3D złożony z prostych brył, części zamienne z indeksem i ceną poglądową, komplety (np. łańcuch: spinka wymagana, smar i kaseta zalecane) oraz instrukcję wymiany dla każdej części zamiennej: czas, narzędzia, momenty dokręcenia, kroki i ostrzeżenie.
- **Skąd dane:** są fikcyjne. Producent jest rolą, a modele, indeksy i ceny nie odwzorowują żadnego prawdziwego roweru ani sklepu.
- **Instrukcje:** tabela `part_instructions`. Widzi je ten, kto widzi część: klient dla opublikowanych produktów, producent tylko dla swoich. **Aplikacja nie ma jeszcze ekranu „Instrukcje”** (SPEC, N9), więc instrukcji nie widać na stronie.
- **Model:** viewer dostał czwartą bryłę, pierścień (`tor`), z której są opony i obręcze.
- **Sprawdzone na prawdziwej bazie** zapytaniem w imieniu konta klienta: z kodem widzi 7 produktów, 109 elementów modeli i 66 instrukcji, bez kodu nic.

### Ścieżka klienta: co jest, a czego jeszcze nie ma

- **Jest:** katalog z wersją i datą sBoM, model do obracania i rozsuwania, zaznaczanie części na modelu i na liście, komplet z oznaczeniem „wymagane” albo „zalecane”, ceny z dopiskiem „ok.”, suma szacunkowa netto, zakładki „Model”, „Lista części” i „Zaznaczone” na wąskim oknie.
- **Zapytanie i Potwierdzenie (2026-12-07):** tabela pozycji pogrupowana po producentach z adresem biura obsługi klienta, suma każdego producenta i suma szacunkowa netto, zastrzeżenie cenowe, formularz z sześcioma polami wymaganymi wypełnionymi danymi domyślnymi konta, pilność i blok „Dodatkowe informacje (opcjonalnie)”. „Utwórz zapytanie ofertowe” sprawdza pola i tworzy jedno zapytanie na producenta. Potwierdzenie pokazuje numer, adres biura obsługi klienta, podgląd PDF i XML oraz przyciski „Pobierz ZIP (XML + PDF)”, „Pobierz PDF” i „Pobierz XML”. Zmiana zaznaczenia albo danych po utworzeniu unieważnia potwierdzenie; „Nowe zapytanie” czyści zaznaczenie i przywraca dane domyślne. Producent bez adresu biura obsługi klienta dostaje zapytanie bez adresu, a ekran mówi, żeby zapytać administratora PartPark.
- **Wysyłka e-mailem (2026-12-08):** gdy funkcja `wyslij-zapytanie` ma klucz usługi pocztowej, główna akcja kroku 3 to „Wyślij zapytanie ofertowe”. Numery i adresy BOK nadaje baza, a potwierdzenie mówi, które zapytania wyszły; odrzucone ma informację z US6 K4 i przyciski pobrania. Limit: 20 wysyłek na konto w ciągu doby. Bez klucza ekran działa jak wcześniej: „Utwórz zapytanie ofertowe” i pliki do wysłania samemu.
- **Moje zapytania i miniatury (2026-12-08):** każde utworzone zapytanie, także bez wysyłki, zapisuje funkcja `create_rfqs` z numerem i treścią; numer nadaje baza. Pozycja „Moje zapytania” w pasku kroków pokazuje do 100 ostatnich zapytań konta ze stanem wysyłki i statusem od producenta; kliknięty wiersz ma podgląd plików i przyciski pobrania. Limit 20 na dobę liczy wszystkie utworzone zapytania. Karty katalogu mają miniaturę z bazy, a model napis „Wygenerowano przy pomocy AI” w prawym dolnym rogu.
- **„Wyślij” i „Wyślij ponownie” (noc z 8 na 9 grudnia):** przy zapytaniu „nie wysłane” na liście i na potwierdzeniu jest przycisk „Wyślij”, po nieudanej wysyłce „Wyślij ponownie”. Przeglądarka odtwarza pliki z treści zapisanej w bazie i woła funkcję `wyslij-zapytanie`; baza pilnuje, że wysłane zapytanie nie wychodzi drugi raz, że jedno zapytanie ma najwyżej 5 prób i że adres BOK jest aktualny. Dopóki nie ma sekretu `RESEND_API_KEY`, przycisk jest nieaktywny, a nad listą stoi wyjaśnienie. Potwierdzenie bez wysyłki ma tytuł „… utworzone, jeszcze nie wysłane”.
- **Nie ma:** licznika ilości części (każda część to 1 sztuka, ilości kompletu są z sBoM).
- **Inaczej niż w prototypie:** część schowaną w środku modelu, np. wirnik pompy, widać dopiero po kliknięciu „Rozsuń części”. Aplikacja nie rozsuwa modelu sama.
- **Zabezpieczenie danych:** części, komplety, ceny i kształty modeli są w bazie, a nie w kodzie strony. Klient pobiera je tylko dla produktów z opublikowaną wersją sBoM, a producent tylko dla swoich. Sprawdzone na prawdziwej bazie 2026-12-06: klient po podaniu kodu widzi swoje dane, a z samym hasłem, bez kodu, nie dostaje żadnego wiersza.

### Ograniczenia planu darmowego Supabase

Sprawdzone w dokumentacji Supabase 2026-12-05:

- Wbudowana poczta wysyła 2 wiadomości na godzinę. Więcej zaproszeń wymaga własnego serwera SMTP.
- Nowe projekty w planie darmowym nie mogą zmieniać szablonów wiadomości bez własnego serwera SMTP. Zaproszenie przychodzi więc po angielsku, z linkiem domyślnym. Aplikacja obsługuje ten link.
- Skaner poczty, który otwiera linki, może zużyć jednorazowy link, zanim kliknie go użytkownik. Po podłączeniu własnego SMTP zmień szablon zaproszenia na `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=invite`: aplikacja potwierdza taki link dopiero po kliknięciu przycisku „Kontynuuj”.
- Ochrona przed hasłami z wycieków oraz limit czasu sesji i bezczynności po stronie serwera są w planie Pro. Bezczynność po 30 minutach pilnuje sama aplikacja.

Sprawdzone 2026-12-06 przy pierwszym koncie: zaproszenie działa przy wyłączonej rejestracji.

Gdy dojdą funkcje po stronie serwera (wysyłka zapytania), migracja musi nadać uprawnienia do tabel także roli `service_role`. Przy wyłączonym „Grant API access to new tables automatically” ta rola nie dostaje ich sama.

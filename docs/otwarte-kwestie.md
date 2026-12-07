# PartPark — otwarte kwestie

| | |
|---|---|
| Stan na | 2026-12-06, po uruchomieniu logowania na Vercel i Supabase, po budowie ekranów klienta „Produkt” i „Części” i panelu administratora „Konta i role” po wgraniu danych przykładowych „Rowery” oraz po budowie sBoM Studio z cennikiem i importem pliku STEP (stan bazy i kont sprawdzony 2026-12-07 tuż po północy; strona wdrożona 2026-12-07 o 0:24; konto producenta z rolą od 0:35; kilka ról na koncie w bazie i na stronie od 9:49) |
| Co się zmieniło | Z 51 pozycji z poprzedniej wersji listy właściciel rozstrzygnął wszystkie decyzje (Z1–Z19) i odpowiedział na pytania O1–O11. Po kolejnych odpowiedziach doszły: limit 20 MB dla plików STEP (O6), prototyp w wersji 12 bez placów zabaw (P1) i pierwsze hasło e-mailem (H3). Potem właściciel rozstrzygnął hosting, bibliotekę interfejsu i pierwsze hasło (H1–H3) oraz dostęp klienta do wybranych produktów, a pierwszy krok aplikacji MVP, logowanie, jest zbudowany. Odpowiedzi są naniesione do `SPEC.md` 1.7 i pozostałych dokumentów. 2026-12-06 katalogi `app/` i `supabase/` trafiły na GitHub, aplikacja działa pod adresem `https://partpark-app.vercel.app`, a baza w projekcie Supabase `partpark` we Frankfurcie. Tego samego dnia konta administratora platformy i klienta zalogowały się na prawdziwej bazie, a folder roboczy został wyrównany z GitHubem. Wieczorem powstały ekrany klienta „Produkt” i „Części”: są w repozytorium i w bazie, a na stronę trafią po zniesieniu dziennego limitu wdrożeń Vercel. Na koniec dnia zleciłeś panel administratora: role Klient i Producent nadaje się w aplikacji, klient widzi wszystkie opublikowane produkty, a producent tylko dane swojego producenta. Zmiana jest w `SPEC.md`, w repozytorium i w bazie; na stronę trafi tym samym wdrożeniem. Potem zleciłeś dane przykładowe z kategorii „Rowery”: cztery rowery Producenta E z sBoM, cenami, kompletami i instrukcjami są w bazie (`SPEC.md` 1.9) |
| Co zostało | 2 otwarte pozycje, 15 czynności po stronie właściciela, 19 założeń do sprawdzenia |

Identyfikatory są te same co wcześniej: **Z** decyzja, **O** odpowiedź, **U** uzupełnienie w dokumencie, **S** sprawdzenie techniczne.

## 1. Co zostało otwarte

| Nr | Kwestia | Kto | Kiedy potrzebne |
|---|---|---|---|
| U5 | `DESIGN.md` ma już wzór ekranu logowania (6.14) i ekranu „Konta i role” (6.15). Nie ma wzoru sekcji „Poczta”, a w starszych sekcjach nadal opisuje wyszukiwarkę i przełącznik perspektywy | Ja, na Twoje polecenie | Przed budową modułu administratora |
| U13 | Przekierowanie ze strony głównej demo na prototyp (Z18). Żeby je napisać, potrzebuję ustawień projektu `partpark-prototype` w panelu Vercel: Root Directory, Output Directory, Build Command | Ty podajesz ustawienia, ja piszę plik | Przed podaniem krótkiego adresu komukolwiek |

## 2. Czynności po Twojej stronie

Żadnej z nich nie wykonałem: zmieniają historię gita, usuwają pliki albo wymagają Twojego konta.

1. **Folder roboczy: zostało sprzątanie.** Wyrównałeś go z GitHubem 2026-12-06 poleceniami `git fetch PartPark`, `git reset PartPark/main` i `git restore .`. Lokalny commit z „Testami zespołowymi” zniknął z historii, a sam folder został na dysku. `git status` pokazuje już tylko rzeczy spoza repozytorium: oba zagnieżdżone klony (punkt 2), plik `docs/zalacznik-erp-api.md`, który możesz usunąć, i folder `Claude outputs`. Po każdej mojej zmianie na GitHubie folder aktualizuje jedno polecenie: `git pull PartPark main`.
2. **Usuń oba zagnieżdżone klony** (Z19): foldery `PartPark\` i `PartPark-demo\` w `C:\0.Projekt\PartPark\`. Pierwszy ma to samo co `Ynteres/PartParkPlatform`. Drugi ma niewysłany commit `68ed0ec` z tymi samymi zmianami, które są już na GitHubie, więc nic w nim nie przepada.
3. **Przejrzyj sekcje 6 i 7 w `SPEC.md`.** Napisałem je z Twoich odpowiedzi; zdanie „Pasuje, bo…” w sekcji 7 pochodzi z wcześniejszego szkicu.
4. **Vercel: podaj mi ustawienia projektu `partpark-prototype`** (U13): Root Directory, Output Directory i Build Command. Projekt `my-parts` jest już odłączony od repozytorium (Z15).
5. **GitHub: zarchiwizuj `Ynteres/PartParkPlatform`**, jeśli nie ma do niczego służyć (Z14).
6. **PR2: wklej pola do formularza kursu.** Pole 1 to pełny adres demo z `pr2-odpowiedzi.md`. Demo pokazuje już wersję 12.
7. **Załóż testowe konto gmail.com** dla wersji demo, gdy zacznie się budowa wysyłki. Hasła nie zapisuj w repozytorium.
8. **Pliki STEP trzymaj poza repozytorium.** Repozytorium jest publiczne, a pliki producenta mogą być poufne. Jeśli leżą w `C:\0.Projekt\PartPark\`, podaj nazwę folderu, a dopiszę go do `.gitignore`.
9. **Ustal, z którego konta idą wysyłki.** Git na Twoim komputerze loguje się do GitHuba jako Jseretny-hub, a to konto nie ma prawa zapisu do `Ynteres/PartPark`: `git push` kończy się błędem 403. Albo dodaj Jseretny-hub jako współpracownika repozytorium, albo zaloguj gita jako Ynteres.
10. **Zaloguj się oboma kontami i wypróbuj obie ścieżki.** W bazie są dwa konta: administrator platformy, który od 2026-12-07 ma też rolę Klient, i producent (Producent D). Osobne konto klienta nie jest już potrzebne do prób ścieżki „Produkt → Części”: konto administratora wybiera perspektywę „Klient” przełącznikiem w nagłówku. Kolejne konta zapraszasz w Supabase → Authentication → Users, a role Klient i Producent nadajesz sam na ekranie „Administracja platformy”, także kilka naraz. Wbudowana poczta wysyła 2 wiadomości na godzinę, a link z zaproszenia jest ważny godzinę. Adres e-mail, hasło i kod wpisujesz sam.
11. **Sprawdź wdrożoną stronę swoimi kontami.** Strona `https://partpark-app.vercel.app` pokazuje od 2026-12-07 (9:49) wersję z commita `23c9b82`: ścieżkę klienta, panel administratora, sBoM Studio z cennikiem i importem STEP oraz kilka ról na koncie. Kontem administratora: w nagłówku ma być przełącznik „Administrator” i „Klient”, na ekranie „Administracja platformy” lista kont z polami „Klient” i „Producent”, a po kliknięciu „Klient” katalog z 7 produktami. Kontem producenta: sBoM Studio z pompą, cennik i „Importuj STEP”. Bez logowania sprawdziłem ekran logowania, nagłówki, teksty licencji i sam konwerter plików STEP (część 6). Ekranów po zalogowaniu nie sprawdziłem, bo haseł nie wpisuję.
12. **Zdecyduj, co ze starym projektem Supabase `supabase-aqua-flame`.** Jest pusty, działa w USA (`us-east-1`) i jest podłączony do projektu Vercel `my-part-park-demo`. Aplikacja z niego nie korzysta. Nie usuwałem go, bo usunięcia nie da się cofnąć.
13. **Zdecyduj, co z tabelą `client_product_access`.** Trzymała listę produktów wskazanych klientowi. Od 2026-12-06 klient widzi wszystkie opublikowane produkty i żadna reguła już z niej nie korzysta. Zostawiłem ją z trzema wpisami konta klienta, bo usunięcia nie da się cofnąć. Na Twoje polecenie usunę ją kolejną migracją.
14. **Zdecyduj o ekranie „Instrukcje”.** Instrukcje wymiany dla 66 części rowerów są w bazie, ale aplikacja ich nie pokazuje: ekran „Instrukcje” jest w `SPEC.md` funkcją N9. Na Twoje polecenie zbuduję go w ścieżce klienta.
15. **Zdecyduj, czy licencja konwertera plików STEP Ci odpowiada.** Import korzysta z biblioteki `occt-import-js` (Open CASCADE w WebAssembly). Obie mają licencję LGPL-2.1, a kod PartPark jest bez licencji (Z13). Aplikacja podaje teksty obu licencji pod adresem `/licenses/`, a zmiana, którą wprowadzam w bibliotece przy budowaniu, jest jawna w `app/vite.config.ts`. To informacja o stanie, nie porada prawna: przed użyciem komercyjnym warto, żeby warunki LGPL sprawdził prawnik.

## 3. Decyzje i odpowiedzi z 2026-12-05

### Kierunek budowy i zakres

| Nr | Kwestia | Odpowiedź |
|---|---|---|
| Z1 | Następny etap | MVP z Supabase. Demo prototypu bez bazy zostaje jako etap 0 |
| Z4 | Wielkość katalogu na starcie | Od jednego do trzech producentów, do 20 produktów u największego. Wyszukiwarka zostaje poza zakresem |
| Z3 | Gdzie powstają konta | W panelu Supabase. Ekran „Konta i uprawnienia” przechodzi do nice-to-have (N11). Zmienione 2026-12-06: role nadaje się w aplikacji (niżej) |
| Z5 | Domyślne dane firmy | Sześć pól wpisuje administrator PartPark przy zakładaniu konta. Klient może je zmienić dla jednego zapytania |
| Z7 | Utrata dostępu do konta | Hasło albo aplikację uwierzytelniającą resetuje ręcznie administrator PartPark. Ekran logowania podaje, do kogo napisać |
| Z6 | Część zamienna bez ceny | Blokuje publikację, tak jak część bez indeksu |
| Z9 | Odrzucona wiadomość | Klient może pobrać pliki PDF i XML |
| Z8 | Wniosek o dostęp do kolejnego producenta | E-mail do administratora PartPark, link w katalogu, bez zapisu w bazie. Nieaktualne od 2026-12-06: klient widzi wszystkie opublikowane produkty |
| Z10 | Claude AI | Po MVP. Dostaje zdjęcia PNG oraz rysunki DWG zapisane jako PDF albo PNG. Pliku STEP aplikacja do Claude nie wysyła |
| Z11 | Termin MVP | Bez daty. Pierwsze wydanie to dokładnie M1–M12, a datę ustalisz po próbach technicznych |
| — | Konwersja pliku STEP | W przeglądarce właściciela produktu, najpierw próba. Serwer konwersji tylko wtedy, gdy próba się nie powiedzie |
| O5 | Poczta | Twoje słowa: „każdy producent ma własny serwer pocztowy, ma możliwość tego skonfigurowania w panelu administracyjnym producenta, ale na potrzeby wersji demo stosujemy jedno testowe konto email gmail.com” |
| — | Sekcja „Poczta” w MVP | Sam adres BOK. Dane serwera są w MVP sekretem platformy, a własny serwer producenta przechodzi do nice-to-have (N10) |
| O6 | Pliki STEP | Import obsługuje pliki STEP do 20 MB. Pliki do prób masz lokalnie, więc próba konwersji może iść od razu na nich |
| O11 | Producenci i produkty w pilotażu | Bez placów zabaw, reszta zostaje: Producent B (wózek paletowy), Producent C (krzesło obrotowe) i Producent D (pompa odśrodkowa) |
| P1 | Place zabaw w prototypie i demo | Usunięte w wersji 12 prototypu: Producent A, karuzela i huśtawka. Przykładowy model importu STEP też był z placu zabaw (bujak sprężynowy), więc zastąpił go wózek platformowy WP 300 Producenta B. Demo na Vercel pokazuje wersję 12 (sprawdzone 2026-12-05 po wysyłce) |
| O5 | Serwer poczty | Dla celów demonstracyjnych przyjmujemy serwer poczty gmail.com |
| N8 | Ustawienia MFA w module administratora | Wybór drugiego składnika: kod na e-mail, kod SMS albo Google Authenticator. W pierwszym wydaniu zostaje aplikacja uwierzytelniająca |
| U5 | Ekran logowania | Wzór według najlepszych praktyk cyberbezpieczeństwa, zapisany w `DESIGN.md` 6.14 |
| H3 | Pierwsze hasło | Najpierw: hasło wysyłane na wcześniej zweryfikowany adres e-mail. Potem zmienione: nowy użytkownik dostaje jednorazowy link i sam ustawia hasło. Hasło nie idzie pocztą |
| H1 | Hosting aplikacji MVP | Vercel, osobny projekt obok demo prototypu |
| H2 | Biblioteka interfejsu | React z TypeScript |
| — | Dostęp klienta | Tylko produkty wskazane klientowi, a nie cały katalog producenta. Zmienione M2, M12, US2 i US11 w `SPEC.md`. Zastąpione 2026-12-06 (niżej) |
| — | Logowanie | Prawdziwe logowanie w aplikacji MVP dla trzech ról: klient, producent (właściciel produktu) i administrator platformy |
| O7 | Zastrzeżenie cenowe | Treść robocza zostaje w MVP i w wersji demo, jedna dla wszystkich producentów. Prawnik zatwierdza ją przed startem produkcyjnym |
| Z12 | Ekran „Instrukcje” | Dopisany do briefu. W `SPEC.md` jest w nice-to-have (N9), zgodnie z regułą, że must-have to tylko główna ścieżka |

### Kurs i testy

| Nr | Kwestia | Odpowiedź |
|---|---|---|
| O3 | Peer test PartPark | Odbył się, bez notatek. Trzy osoby z kursu, inne niż Ewa i Cezary. Wszystkie zaznaczyły wirnik w dwie minuty, nikt nie mówił o zakupie, większość zauważyła komplet. Uwag do zmiany nie było |
| O1 | Daty pokazu T1 i peer testu | Nie pamiętasz dokładnych dat. Zapisane: listopad 2026, bez dokładnej daty |
| O2 | Czy Ewa i Cezary widzieli wersję z zapytaniem | Wykonane: wersja została im pokazana. Uwag z pokazu nie podałeś |
| O4 | Folder „Testy zespołowe” | To Twój test cudzego prototypu, co wynika z dokumentu w folderze. PartPark testowały trzy inne osoby |
| O8 | PR1 | Oddane |
| O9 | PR2 | Nieoddane. W polu 1 idzie pełny adres demo na Vercel |

### Repozytorium i porządki

| Nr | Kwestia | Odpowiedź |
|---|---|---|
| Z2 | „Testy zespołowe” | Poza repozytorium. Na GitHub nie trafiły. Lokalny commit `86d0385` zniknął z historii po wyrównaniu folderu roboczego 2026-12-06 |
| Z14 | Repozytorium dla kodu MVP | `Ynteres/PartPark`, nowy katalog obok `prototype/`. `PartParkPlatform` nie jest potrzebne |
| Z19 | Zagnieżdżone klony | Usunąć oba |
| Z18 | Adres demo | Przekierowanie ze strony głównej na prototyp |
| Z15, O10 | Projekt Vercel `my-parts` | Niepotrzebny. Odłączony od repozytorium 2026-12-06, razem z `my-part-park-demo` i `partpark-prototype-o76o` |
| Z13 | Licencja kodu i pozostałych dokumentów | Bez licencji, jak dziś. Wyjątkiem zostaje `DESIGN.md` na CC BY 4.0 |
| Z16 | `specyfikacja.md` 2.4 | Archiwum z adnotacją na początku pliku |
| Z17 | Załącznik ERP | Usunięty z repozytorium 2026-12-05 (commit `62caa8f`) |
| — | Sekcje 6 i 7 `SPEC.md` | Pisze Claude, Ty przeglądasz |

### Decyzje z 2026-12-06

| Nr | Kwestia | Odpowiedź |
|---|---|---|
| — | Panel administratora | Twoje słowa: „Stwórz Panel Administracyjny w którym przypisywane są role - Klient lub Producent przez Administratora”. Role nadaje administrator PartPark w aplikacji, na ekranie „Konta i role”. Zaproszenia i rola administratora zostają w panelu Supabase. N11 to już tylko zapraszanie kont z aplikacji |
| — | Dostęp klienta | „Klient widzi wszystkie możliwe produkty.” Klient widzi każdy produkt z opublikowaną wersją sBoM. Zastępuje decyzję z 2026-12-05 i Z8; N7 wypada z zakresu. Zmienione M2, M12, US2 i US11 w `SPEC.md` 1.8 |
| — | Dostęp producenta | „Producent A nie widzi innych produktów i ich danych pozostałych producentów w systemie.” Ta reguła działa w bazie od pierwszej migracji. Doszedł test, który pyta jako jeden producent o dane drugiego po identyfikatorach, w każdej tabeli |
| — | Dane przykładowe „Rowery” | Twoje słowa: „Zasil bazę przykładowymi danymi z kategorii: Rowery: górski; szosowy; turystyczny; dziecięcy wraz z sBoM i cenami, zestawami/kit i instrukcjami naprawczymi”. W bazie jest Producent E z czterema rowerami. Wskazane strony sklepów nie oddały treści, więc rozmiary, komponenty i ceny są moje i fikcyjne, bez nazw marek |
| — | sBoM Studio | Zapytałeś o moduł producenta ze ścieżką Repozytorium → Przegląd → Publikacja → Cennik. Ustalone: dostęp ma tylko właściciel produktu, tak jak w `SPEC.md` („Studio jest tylko dla właściciela produktu, zostawmy to tak jak było w spec”); klient i administrator platformy go nie mają; producent modyfikuje, edytuje i dodaje tylko swoje produkty. Zgodziłeś się zacząć od etapu 1: Repozytorium, Przegląd i Publikacja dla modeli, które są w bazie, z wersją roboczą. Etap 2 to Cennik, etap 3 dodawanie produktu z importem STEP |
| — | Cennik i nowy produkt z pliku STEP | Twoje słowa: „dodaj Cennik oraz funkcjonalność dodawania nowego produktu z importem STEP”. Zbudowane razem jako etapy 2 i 3 sBoM Studio. Moje założenia, o których napisałem przed budową: cennik obejmuje części zamienne i indeksy serwisowe producenta, ceny zmienia dopiero „Opublikuj cennik vN”, a każda wersja zostawia historię i trend; plik STEP do 20 MB zamienia się na model w przeglądarce, nowy produkt powstaje jako szkic i klient widzi go po publikacji wersji 1. Dodałem „Usuń szkic”, żeby nieudany albo pomyłkowy import nie zostawał w repozytorium na stałe |
| — | Rola nowego konta (2026-12-07) | Napisałeś, że nowe konto to Producent, a z listy producentów wybrałeś Producenta D. Rolę nadałem zapytaniem SQL po identyfikatorze konta, po sprawdzeniu, że adres konta zgadza się z podanym |
| — | Kilka ról na jednym koncie (2026-12-07) | Poprosiłeś o dopisanie roli Klient kontu, które jest administratorem platformy. Konto miało wtedy jedną rolę, więc zapytałem, co zrobić, a Ty wybrałeś „Jedno konto, kilka ról”. Moje założenia, o których napisałem przed budową: role się sumują; perspektywę wybiera przełącznik w nagłówku; administrator nadaje w aplikacji role Klient i Producent każdemu kontu, także swojemu, a roli Administrator w aplikacji nadać ani zdjąć się nie da. Zastępuje to zasadę „jedno konto, jedna rola” i zdanie „administrator nie zmienia własnego konta” (`SPEC.md` 1.12, US12) |

## 4. Stan uzupełnień w dokumentach

| Nr | Co | Stan |
|---|---|---|
| U1 | `SPEC.md` §6 „Kierunek budowy” | Napisana. Czeka na Twój przegląd |
| U2 | `SPEC.md` §7 „Wygląd” | Napisana. Czeka na Twój przegląd |
| U3 | Oznaczenia `[DO USTALENIA]` w `SPEC.md` | Nie zostało żadne |
| U4 | Reguła dla części bez ceny | Jest w M10 i w US9 K3 |
| U5 | Wzory ekranów w `DESIGN.md` | Wzór ekranu logowania jest w sekcji 6.14, a ekranu „Konta i role” w 6.15. Sekcja „Poczta” czeka |
| U6 | `wyniki-testow.md` | Dopisany test T2, zapis o dacie T1, o pokazaniu wersji z zapytaniem Ewie i Cezaremu oraz o „Testach zespołowych” |
| U7 | PR1 i PR2 | PR1 oznaczone jako oddane. W PR2 jest adres demo i dwie zmienione pozycje tabeli zgodności |
| U8 | `README.md` | Stan, adres demo, lista plików i wiersz o licencji |
| U9 | `specyfikacja.md` | Adnotacja o archiwum na początku pliku |
| U10 | Załącznik ERP | Odwołania usunięte z `README.md`, `DESIGN.md` i `specyfikacja.md`. Plik usunięty z repozytorium 2026-12-05 |
| U11 | Link do prototypu | Adres demo jest w `SPEC.md`, `DESIGN.md`, `DESIGN-LICENSE.md`, `README.md` i `pr2-odpowiedzi.md` |
| U12 | Repozytorium | `.gitignore` obejmuje „Testy zespołowe”. Zmiany wysłane 2026-12-05. Folder roboczy wyrównany z GitHubem 2026-12-06 |
| U13 | Ustawienia wdrożenia demo | Czekają na dane z panelu Vercel |
| U14 | Prototyp w wersji 12 | Zmienione: źródła, plik gotowy do otwarcia, trzy oczekiwania w testach i opisy w dokumentach. Zestawy testów „Ścieżki” i „Układ” kończą się wynikiem `ALL OK`. Zestaw „Formularz” w zwykłym uruchomieniu zatrzymał się w przeglądarce testowej na limicie 30 s ładowania strony przy trzecim oknie, tak samo na pliku wersji 11; ten sam test uruchomiony z osobną przeglądarką dla każdego okna kończy się wynikiem `ALL OK` w pięciu oknach. |
| U15 | Logowanie w aplikacji MVP | Zbudowane w `app/` i `supabase/`, wysłane na GitHub i wdrożone 2026-12-06. 10 testów reguł dostępu i 9 scenariuszy ekranów w przeglądarce kończy się powodzeniem. Na prawdziwym projekcie sprawdziłem bazę, reguły dostępu, nagłówki strony i ekran logowania; serwer logowania odpowiada. Konta administratora platformy i klienta zalogowały się 2026-12-06 i widzą swoje ekrany. Ekran producenta czeka na konto |
| U17 | Ścieżka klienta „Produkt → Części” | Zbudowana 2026-12-06 w `app/` i `supabase/`: katalog, model 3D, zaznaczanie części, komplet, ceny poglądowe. 17 testów reguł dostępu i 11 scenariuszy ekranów kończy się powodzeniem. Baza w projekcie `partpark` ma nową migrację i dane pilotażu. Na wdrożonej stronie od 2026-12-07 (część 6). Ekrany „Zapytanie” i „Potwierdzenie” są następnym etapem |
| U18 | Panel administratora „Konta i role” | Zbudowany 2026-12-06 w `app/` i `supabase/`: lista kont, nadanie roli Klient albo Producent z wyborem producenta, zdjęcie roli. 23 testy reguł dostępu i 13 scenariuszy ekranów kończą się powodzeniem. Baza w projekcie `partpark` ma czwartą migrację. Sprawdziłem ją zapytaniem w panelu Supabase w imieniu obu kont: klient widzi 3 produkty i nie zmieni żadnej roli; administrator zapisuje rolę innemu kontu, nie zmieni własnej, a nadanie roli administratora baza odrzuca. Na wdrożonej stronie od 2026-12-07 (część 6) |
| U19 | Dane przykładowe „Rowery” i instrukcje wymiany | Wgrane 2026-12-06: migracja z tabelą `part_instructions` i plik `supabase/seed-rowery.sql`. Cztery produkty, 77 elementów modeli, 66 części zamiennych, 111 pozycji kompletów, 32 indeksy serwisowe, 66 instrukcji. 30 testów bazy i 13 scenariuszy ekranów kończy się powodzeniem; modele obejrzałem w przeglądarce testowej. Na prawdziwej bazie klient z kodem widzi 7 produktów i 66 instrukcji, bez kodu nic. Ekranu „Instrukcje” aplikacja nie ma (część 2, punkt 14) |
| U20 | sBoM Studio, etap 1 | Zbudowane 2026-12-06 w `app/` i `supabase/`: repozytorium, przegląd z edytorem elementu i kompletem, publikacja z blokadą. Zmiany producenta leżą w wersji roboczej (`sbom_drafts`), a do katalogu klientów przenosi je funkcja `publish_sbom`. 39 testów bazy i 15 scenariuszy ekranów kończy się powodzeniem. Migracja jest wykonana w projekcie `partpark`. Na wdrożonej stronie od 2026-12-07 (część 6) |
| U21 | sBoM Studio, etapy 2 i 3: Cennik i nowy produkt z pliku STEP | Zbudowane 2026-12-06 w `app/` i `supabase/`. Cennik: tabele `price_lists` i `price_changes`, funkcja `publish_prices`, ekran z polem nowej ceny, importem i wzorem CSV, trendem i historią. Import: funkcje `import_model`, `import_parts` i `delete_draft_model`, karta „Nowy model z pliku STEP”, konwersja w przeglądarce biblioteką `occt-import-js`. Content-Security-Policy dostała tylko `'wasm-unsafe-eval'`; fragmenty biblioteki, które wymagałyby `'unsafe-eval'`, podmienia wtyczka w `vite.config.ts`. 45 testów bazy i 17 scenariuszy ekranów kończy się powodzeniem; scenariusz importu wczytuje prawdziwy plik STEP (fikcyjny wózek z 8 elementów, `app/tests/fixtures/`). Obie migracje są wykonane w projekcie `partpark` 2026-12-07 tuż po północy. Na wdrożonej stronie od 2026-12-07 (część 6): konwerter uruchomiony tam w Chrome odczytał plik testowy (8 elementów, 0 naruszeń Content-Security-Policy) |
| U22 | Kilka ról na jednym koncie | Zbudowane 2026-12-07 w `app/` i `supabase/`. Role konta to trzy niezależne cechy profilu: `is_administrator`, `is_client` i przypisany producent. Aplikacja ma prawo zapisu tylko do dwóch ostatnich. Konto z kilkoma rolami ma w nagłówku przełącznik perspektywy, a panel „Konta i role” pola wyboru zamiast listy jednej roli. sBoM Studio i cennik pytają wprost o dane swojego producenta, a katalog o produkty opublikowane, bo konto z kilkoma rolami widzi w bazie więcej niż jedna perspektywa. 48 testów bazy i 17 scenariuszy ekranów kończy się powodzeniem; osobny test przechodzi migrację na kontach w starym układzie. Na prawdziwej bazie: pierwsza migracja, potem wdrożenie strony (9:49), rola Klient dla konta administratora i migracja porządkowa. Po nich sprawdziłem zapytaniem w imieniu kont: administrator z rolą Klient widzi 7 produktów i nie zdejmie sobie roli administratora, nie założy wersji roboczej i nie opublikuje cennika; producent D widzi 1 produkt; bez kodu nikt nie widzi niczego |
| U16 | Uruchomienie na Vercel i Supabase | Opisane w `app/README.md`: co jest uruchomione, jak to odtworzyć, które ustawienia zostały domyślne. Doszła druga migracja, która odbiera prawo wywołania funkcji `rls_auto_enable` |

Do briefu doszedł ekran „Instrukcje wymiany” w części 4 oraz listy ustaleń z 2026-12-05 i 2026-12-06 w części 6.

## 5. Do sprawdzenia przed budową

S1, S2 i S10–S12 porównałem 2026-12-05 z dokumentacją Supabase. Pozostałych punktów nie potwierdziłem. Od 2026-12-06 jest prawdziwy projekt Supabase i dwa konta: S11 jest potwierdzone, a S1 i S13 częściowo. S1, S2, S4–S6 i S9–S12 są też w `SPEC.md`, sekcja 6.

| Nr | Co sprawdzić |
|---|---|
| S1 | Supabase: wymuszenie drugiego składnika w regułach dostępu do danych. **Potwierdzone w dokumentacji:** poziom logowania jest w polu `aal` tokenu, a reguła dostępu może wymagać `aal2`. Reguły są wgrane do projektu `partpark`. **Sprawdzone 2026-12-06:** konta administratora i klienta po podaniu kodu widzą dane, a zapytanie bez logowania dostaje odmowę. Sesję z samym hasłem, bez kodu, sprawdziłem zapytaniem w panelu Supabase w imieniu konta klienta: nie dostaje żadnego wiersza z produktów, części, kompletów ani indeksów |
| S2 | Supabase: limit czasu funkcji po stronie serwera i połączenia wychodzące do serwera poczty. **Z dokumentacji:** 150 sekund w planie darmowym, 400 sekund w płatnych; porty 25 i 587 są zablokowane, portu 465 dokumentacja nie wymienia. Wysyłka przez gmail.com wymaga próby na porcie 465 albo użycia API Gmail |
| S3 | Claude AI: trafność szkicu modelu na rysunkach pilotażowych i warunki przetwarzania danych. Dotyczy dopiero N5 |
| S4 | Konwersja STEP w przeglądarce: czas i pamięć dla pliku o rozmiarze 20 MB, na Twoich plikach STEP. Import jest zbudowany i sprawdzony na pliku testowym (8 elementów, 91 KB). Twoich plików nie mam, więc czas, pamięć i wygląd modeli z prawdziwych plików są do sprawdzenia. Konwersja działa w głównym wątku karty: przy dużym pliku ekran nie reaguje do jej końca |
| S5 | Pliki XML i PDF zapytania tworzone po stronie serwera, z polskimi znakami w PDF |
| S6 | Plan i limity Supabase dla ok. 500 kont i ok. 100 użytkowników dziennie |
| S7 | Prototyp na prawdziwym telefonie. Dotąd była tylko emulacja, a peer test według planu odbywał się na komputerze |
| S8 | Układ z czytnikiem ekranu. Nie był sprawdzany |
| S9 | Gmail: logowanie konta technicznego hasłem aplikacji, dzienny limit wysyłki i zasady Google dla wiadomości wysyłanych przez program |
| S10 | Drugi składnik z N8. **Z dokumentacji Supabase:** drugim składnikiem może być aplikacja uwierzytelniająca albo telefon (SMS, WhatsApp); telefon to płatny dodatek i wymaga dostawcy SMS. Kodu na e-mail jako drugiego składnika dokumentacja nie wymienia, więc wymagałby własnego rozwiązania |
| S11 | Zaproszenia e-mailem. **Z dokumentacji Supabase:** wbudowana poczta ma limit 2 wiadomości na godzinę, a nowe projekty w planie darmowym nie mogą zmieniać szablonów wiadomości bez własnego serwera SMTP. **Sprawdzone 2026-12-06:** zaproszenie działa przy wyłączonej rejestracji |
| S12 | Funkcje bezpieczeństwa zależne od planu Supabase. **Z dokumentacji:** ochrona przed hasłami z wycieków oraz limit czasu sesji i bezczynności po stronie serwera są w planie Pro. W planie darmowym bezczynność pilnuje aplikacja |
| S13 | Logowanie na prawdziwym projekcie Supabase: zaproszenie, ustawienie hasła, kod QR i ekrany ról. **Sprawdzone 2026-12-06 dla administratora i klienta:** zaproszenie, ustawienie hasła, dodanie aplikacji uwierzytelniającej i ekran roli: „Administracja platformy” z trzema produktami oraz „Katalog” z trzema produktami. Od 2026-12-06 klient widzi wszystkie opublikowane produkty, więc ukrywanie produktów niewskazanych już nie obowiązuje. Ekran producenta sprawdzony dotąd tylko na atrapie i na bazie testowej |
| S15 | Ekran „Części” na wdrożonej stronie i na prawdziwym telefonie: model 3D, zaznaczanie dotykiem, komplet. Dotąd sprawdzony w przeglądarce testowej, na komputerze i w oknie o rozmiarze telefonu |
| S16 | Panel „Konta i role” na wdrożonej stronie: nadanie roli prawdziwemu kontu i zalogowanie się tym kontem. Dotąd ekran sprawdzony w przeglądarce testowej na atrapie, a reguły w bazie testami i zapytaniem w panelu Supabase w imieniu kont klienta i administratora. Od 2026-12-07 jest konto producenta (Producent D): zapytaniem w jego imieniu sprawdziłem na prawdziwej bazie, że widzi 1 produkt i 10 elementów swojego producenta, a obcego produktu i jego elementów po identyfikatorze nie widzi. Nadanie roli na ekranie i logowanie tym kontem zostają do wykonania |
| S17 | sBoM Studio na prawdziwej bazie kontem producenta. **Sprawdzone 2026-12-07 zapytaniem w panelu Supabase w imieniu konta Producenta D, z wycofaniem każdego zapisu:** publikacja cennika (wersja 1, wpis historii), wersja robocza z publikacją (sBoM v5), szkic z importu z elementem i jego usunięcie; odmowy: cena cudzego indeksu, publikacja cudzego produktu, elementy do opublikowanego produktu, usunięcie opublikowanego produktu, zmiana własnej roli; bez kodu konto nie widzi niczego. Po próbach baza jest bez zmian. Wcześniej sprawdzone odmowy dla klienta, administratora, konta bez roli i niezalogowanego. **Zostaje:** te same czynności na ekranach po zalogowaniu kontem producenta, a potem sprawdzenie kontem klienta, że widzi nową wersję i nowe ceny |
| S18 | Wielkość zapisu przy imporcie STEP. Elementy modelu idą do bazy partiami po ok. 600 tys. znaków, a jeden element może mieć do 4 mln znaków. Limitu wielkości jednego żądania do Data API w Supabase nie potwierdziłem w dokumentacji ani na prawdziwej bazie: [DO USTALENIA: limit wielkości żądania w planie darmowym Supabase] |
| S19 | Kilka ról na wdrożonej stronie: przełącznik perspektywy po zalogowaniu kontem administratora (pozycje „Administrator” i „Klient”), katalog w perspektywie klienta, zapis ról polami wyboru. Dotąd sprawdzone w przeglądarce testowej na atrapie i zapytaniami na prawdziwej bazie; na wdrożonej stronie sprawdziłem tylko, że jest w nowej wersji i pokazuje ekran logowania |
| S14 | Dwa ustawienia Supabase zostawione na wartościach domyślnych: „Enable magic links and email OTP” (włączone) oraz „Limit duration of AAL1 sessions”. Przed zmianą trzeba sprawdzić, czy nie blokują zaproszeń i pierwszego logowania |

## 6. Stan repozytorium i demo

Sprawdzone 2026-12-06.

- **GitHub.** `Ynteres/PartPark`, gałąź `main`. Zmiany z 2026-12-05 są wysłane: osiem commitów wgranych przez stronę GitHub z konta Ynteres, od `a593872` (źródła prototypu) do commita z dokumentami w `docs/`. 2026-12-06 doszły katalogi `app/` i `supabase/` (osiem commitów, od `50ca183` do `af9f77a`; 28 plików porównanych z kopią roboczą, wszystkie identyczne), a po nich druga migracja i dokumenty. Wieczorem doszły ścieżka klienta z trzecią migracją i panel administratora z czwartą, potem dane „Rowery”, sBoM Studio (commit `1c39fb3`), a w nocy z 6 na 7 grudnia cennik i import pliku STEP z dwiema migracjami oraz kilka ról na koncie z dwiema kolejnymi (kod do commita `23c9b82`).
- **Folder roboczy.** `C:\0.Projekt\PartPark\` jest wyrównany z GitHubem (2026-12-06): ta sama historia i te same pliki. Poza repozytorium zostają w nim oba zagnieżdżone klony, plik `docs/zalacznik-erp-api.md`, „Testy zespołowe” i folder `Claude outputs`.
- **Demo.** Pod adresem `https://partpark-prototype.vercel.app/partpark-prototyp.html` działa prototyp w wersji 12: plik jest identyczny z `prototype\partpark-prototyp.html` w repozytorium, a katalog ma trzy produkty. Strona główna tego adresu zwraca błąd 404.
- **Strona prototypu w Claude.** Pokazuje wersję 11. Zaktualizuję ją na Twoje polecenie.
- **Aplikacja MVP na Vercel.** Projekt `partpark-app` w zespole PartPark, katalog `app`, adres `https://partpark-app.vercel.app`. Budowanie przechodzi, serwer wysyła nagłówki bezpieczeństwa z `vercel.json`. Ustawione są obie zmienne: adres bazy i klucz publiczny, który wpisałeś sam. Strona pokazuje ekran logowania, a w paczce aplikacji jest tylko klucz publiczny. Od 2026-12-07 (9:49 czasu polskiego) wdrożona jest wersja z commita `23c9b82`: ścieżka klienta, panel administratora, sBoM Studio z cennikiem i importem STEP oraz kilka ról na koncie. Na wdrożeniu z 0:24 (commit `7aede0a`, jeszcze bez kilku ról) sprawdziłem w Chrome, bez logowania: ekran logowania, nagłówek Content-Security-Policy z `'wasm-unsafe-eval'` i bez `'unsafe-eval'`, teksty licencji pod `/licenses/`, plik konwertera podany jako `application/wasm`; konwerter odczytał plik testowy z repozytorium (8 elementów, 0 naruszeń Content-Security-Policy). Ekranów po zalogowaniu nie sprawdziłem. 2026-12-06 wieczorem Vercel odmawiał wdrożeń z powodu limitu 100 dziennie; pojedyncze wdrożenia przechodziły, gdy zwalniało się miejsce w limicie. Limit wyczerpał się, bo każdy commit wdrażał pięć projektów. Tego samego dnia, za Twoją zgodą, odłączyłem od repozytorium trzy niepotrzebne: `my-parts`, `my-part-park-demo` i `partpark-prototype-o76o`. Podłączone zostały `partpark-app` i `partpark-prototype`, więc commit wdraża teraz dwa projekty. Adresu kontaktowego na ekranie logowania na razie nie ma, zgodnie z Twoją decyzją.
- **Baza na Supabase.** Projekt `partpark` w organizacji PartPark, region Central EU (Frankfurt, `eu-central-1`), plan darmowy. Pierwsza próba z ogólnym regionem „Europe” trafiła do Londynu, czyli poza UE; ten pusty projekt usunąłem za Twoją zgodą. Wgrane: obie migracje i dane pilotażu. W bazie są 4 tabele z RLS, 14 reguł dostępu, żadnych uprawnień dla niezalogowanych i sam odczyt dla zalogowanych. Rejestracja jest wyłączona, hasło ma co najmniej 12 znaków, adresy aplikacji są wpisane. Wieczorem doszła trzecia migracja i dane ścieżki klienta: razem 7 tabel z RLS, 22 reguły dostępu, 25 części zamiennych, 48 pozycji kompletów i 28 indeksów serwisowych. Security Advisor pokazuje 0 błędów i jedno ostrzeżenie: ochrona przed hasłami z wycieków jest wyłączona, bo należy do planu Pro (S12). Zapytanie o tabelę `products` bez logowania kończy się odmową (HTTP 401). Po czwartej migracji (panel administratora) są 23 reguły dostępu, każde konto ma profil zakładany w chwili zaproszenia, a jedyne prawo zapisu dla zalogowanych to zmiana roli i producenta w profilu, dozwolona tylko administratorowi. Security Advisor pokazuje to samo co wcześniej. Po piątej migracji i danych „Rowery”: 8 tabel z RLS, 25 reguł dostępu, 4 producentów, 7 produktów, 109 elementów modeli, 159 pozycji kompletów, 60 indeksów serwisowych i 66 instrukcji wymiany. Po migracjach sBoM Studio, cennika i importu (2026-12-07 tuż po północy): 11 tabel z RLS, 32 reguły dostępu, w tym 11 restrykcyjnych; niezalogowany nie ma żadnych praw, a zalogowany ma prawo zapisu na poziomie tabeli tylko do `sbom_drafts`. Dane bez zmian, 0 wersji roboczych i 0 cenników. Po migracjach kilku ról (2026-12-07 rano) liczby są te same, kolumny `role` w profilu już nie ma, a zalogowany może zmienić w profilu tylko `is_client` i `producer_id` (reguła dopuszcza to administratorowi). Są dwa konta: administrator platformy z rolą Klient (dopisaną 2026-12-07) i producent przypisany do Producenta D (konto z 2026-12-06 23:32, rola nadana 2026-12-07 o 0:35); wcześniejszego konta klienta już nie ma (część 2, punkt 10).
- **Projekt Claude.** Dokumenty w projekcie mają te same zmiany. Plik `docs/zalacznik-erp-api.md` nadal w nim jest.

## 7. Wcześniejsze ustalenia

- Drugim składnikiem logowania jest aplikacja uwierzytelniająca.
- Konta zakłada administrator PartPark. Od 2026-12-06 klient widzi wszystkie opublikowane produkty; wcześniej widział produkty tylko wskazanych producentów.
- Dane są przechowywane w Unii Europejskiej. Projekt Supabase aplikacji MVP działa we Frankfurcie.
- `DESIGN.md` jest udostępniany na licencji CC BY 4.0.
- Repozytorium `Ynteres/PartPark` jest publiczne, a dokumenty trafiły do niego bez zmiany imion i nazwiska.

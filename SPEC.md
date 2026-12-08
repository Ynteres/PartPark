# SPEC.md — PartPark

| | |
|---|---|
| Wersja | 1.17 (szkic MVP po decyzjach właściciela PartPark z 2026-12-05, 2026-12-06, 2026-12-07 i 2026-12-08; logowanie jest wdrożone od 2026-12-06; ścieżka klienta do kroku „Części” i ekran „Konta i role” są zbudowane 2026-12-06; w bazie są dane przykładowe „Rowery” z instrukcjami wymiany; sBoM Studio ma cztery ekrany: Repozytorium z importem pliku STEP, Przegląd, Publikacja i Cennik; konto może mieć kilka ról i wybiera perspektywę w nagłówku; ekrany „Zapytanie” i „Potwierdzenie” są zbudowane 2026-12-07 z plikami PDF i XML do pobrania, od 2026-12-08 adres platformy part.park@proton.me jest adresem odpowiedzi na zapytania, adresem BOK w wersji demo i adresem kontaktowym na ekranie logowania; wieczorem 2026-12-08 zbudowane są: wysyłka e-mailem przez usługę pocztową z limitem 20 zapytań na dobę, sekcja „Poczta” w sBoM Studio i fikcyjne dane domyślne dla każdego konta z rolą Klient; późnym wieczorem 2026-12-08 dochodzą: miniatury produktów w katalogu, napis „Wygenerowano przy pomocy AI” na modelach i miniaturach, lista „Moje zapytania” u klienta i ekran „Zapytania” w sBoM Studio, w którym producent ustawia status zapytania; w nocy z 8 na 9 grudnia: przycisk „Wyślij” i „Wyślij ponownie” przy niewysłanym zapytaniu, na liście i na potwierdzeniu), 2026-12-08 |
| Źródła | [brief.md](./docs/brief.md), części 1–6 · [wyniki-testow.md](./docs/wyniki-testow.md) · [prototyp, wersja 12](https://partpark-prototype.vercel.app/partpark-prototyp.html) |

Oznaczenie `[DO USTALENIA: …]` to pytanie otwarte z osobą, która je rozstrzyga.

**Uwaga osób testujących.** Pierwszą wersję prototypu pokazano na żywo podczas cyklicznego spotkania. Ewa i Cezary skomentowali: „super aplikacja się zapowiada, brakuje elementu wysyłania zapytania ofertowego”. Pierwsza wersja nie miała zapytania ofertowego. Zmiany, które wynikają z tej uwagi, mają dopisek „dotyczy: Ewa, Cezary”. Wersję z zapytaniem ofertowym pokazano im później, co właściciel PartPark potwierdził 2026-12-05. Pełny zapis jest w [wyniki-testow.md](./docs/wyniki-testow.md).

**Peer test.** Trzy osoby z kursu przeszły zadanie z wirnikiem pompy. Wszystkie zaznaczyły wirnik w ciągu dwóch minut, żadna nie mówiła o zakupie, a większość zauważyła komplet. Uwag do zmiany nie zgłosiły, więc żadna zmiana w tym pliku nie ma dopisku z tego testu. To zapis z pamięci właściciela PartPark z 2026-12-05, bez notatek z testu.

## 1. Aplikacja w jednym zdaniu

PartPark to aplikacja dla serwisantów i pracowników utrzymania ruchu, którzy widzą uszkodzoną część produktu, ale nie znają jej indeksu ani elementów zależnych potrzebnych do wymiany: wskazują część na modelu 3D produktu, widzą dobrany komplet z cenami poglądowymi i wysyłają producentowi zapytanie ofertowe.

## 2. Kontekst użytkownika i ograniczenia

- Gdzie, na czym i w jakiej sytuacji ktoś używa aplikacji: klient stoi przy uszkodzonym produkcie z telefonem w ręku albo pracuje przy komputerze. Otwiera aplikację w przeglądarce i loguje się hasłem oraz kodem z aplikacji uwierzytelniającej (MFA). Każdy krok to jeden ekran, który mieści się w oknie bez przewijania strony.
- Kto jeszcze z niej korzysta:
  - **Właściciel produktu (Product Owner)** po stronie producenta: przygotowuje sBoM i aktualizuje cennik w module sBoM Studio. Przeważnie jeden na producenta, z wieloma produktami.
  - **Administrator producenta:** osoba nominowana do tej roli przez przedsiębiorstwo, które produkuje dany produkt. W pierwszym wydaniu adres biura obsługi klienta zmienia konto z rolą Producent, w sekcji „Poczta” w sBoM Studio (decyzja właściciela PartPark z 2026-12-08), więc osobnej roli administratora producenta jeszcze nie ma. Kolejne ustawienia techniczne (własny serwer pocztowy, MFA, połączenie z API Claude AI, integracja z ERP) dochodzą w osobnym module administratora po pierwszym wydaniu.
  - **Administrator PartPark:** zaprasza nowe konta i nadaje im role. Role Klient i Producent nadaje w aplikacji, na ekranie „Konta i role”; przy roli Producent wskazuje producenta, do którego należy konto właściciela produktu. Konto może mieć kilka ról naraz, także konto administratora. Zaproszenie, rolę administratora producenta (po nominacji) i domyślne dane firmy klienta ustawia w panelu Supabase. Resetuje też hasło albo aplikację uwierzytelniającą użytkownika, który stracił dostęp.
  - **Biuro obsługi klienta (BOK) producenta:** odbiera zapytanie e-mailem i przesyła ostateczną ofertę. Pracuje poza aplikacją.
- Ograniczenia (czas, dane, dostęp, liczba użytkowników):
  - Liczba użytkowników: ok. 500 klientów łącznie, ok. 100 pracuje online w ciągu dnia. Na starcie MVP w aplikacji jest od jednego do trzech producentów, a największy ma do 20 produktów. Pilotaż nie obejmuje placów zabaw. Dane pilotażu to trzy produkty z prototypu w wersji 12: wózek paletowy Producenta B, krzesło obrotowe Producenta C i pompa odśrodkowa Producenta D. Poza danymi pilotażu baza ma dane przykładowe z kategorii „Rowery” (decyzja właściciela PartPark z 2026-12-06): rower górski, szosowy, turystyczny i dziecięcy Producenta E, każdy z sBoM, cenami poglądowymi, kompletami i instrukcjami wymiany. Te dane też są fikcyjne.
  - Dostęp: logowanie hasłem i kodem z aplikacji uwierzytelniającej (MFA). Konta zaprasza administrator PartPark w panelu Supabase, a role nadaje w aplikacji. Klient widzi wszystkie produkty z opublikowaną wersją sBoM, od każdego producenta. To decyzja właściciela PartPark z 2026-12-06; zastępuje decyzję z 2026-12-05, według której klient widział tylko produkty wskazane mu przez administratora. Klient nie widzi ekranów sBoM Studio ani modułu administratora. Właściciel produktu widzi wyłącznie dane swojego producenta: produktów, części, kompletów, cen i kont innych producentów nie widzi. Konto bez roli nie widzi żadnych danych. Konto może mieć kilka ról naraz (decyzja właściciela PartPark z 2026-12-07): uprawnienia ról się sumują, a perspektywę konto wybiera przełącznikiem w nagłówku. Konto z rolami Klient i Producent widzi więc w katalogu opublikowane produkty wszystkich producentów, tak jak każdy klient, a w sBoM Studio pracuje tylko na modelach swojego producenta.
  - Pierwsze hasło: nowy użytkownik dostaje e-mailem jednorazowy link zaproszenia i sam ustawia hasło, co najmniej 12 znaków. Hasło nie jest wysyłane pocztą. Ta decyzja właściciela PartPark z 2026-12-05 zastępuje wcześniejszą, o haśle w wiadomości.
  - Utrata dostępu: hasło albo aplikację uwierzytelniającą resetuje ręcznie administrator PartPark. Ekran logowania podaje adres, pod który użytkownik ma napisać: part.park@proton.me (decyzja właściciela PartPark z 2026-12-08).
  - Drugi składnik: w pierwszym wydaniu jest nim aplikacja uwierzytelniająca, np. Google Authenticator. Ustawienia MFA w module administratora (N8) dodają wybór: kod na e-mail, kod SMS albo aplikacja uwierzytelniająca.
  - Dane: klient widzi wyłącznie wersję sBoM i ceny opublikowane w sBoM Studio. Ceny są poglądowe, a ostateczną ofertę przesyła BOK. Część zamienna bez indeksu albo bez ceny poglądowej blokuje publikację. Dane są przechowywane w Unii Europejskiej.
  - Dane firmy: sześć pól formularza zapytania (firma, osoba kontaktowa, NIP, telefon, e-mail, adres dostawy) wpisuje administrator PartPark przy zakładaniu konta. Klient może je zmienić dla jednego zapytania. W bazie to sześć pól profilu konta, które administrator wpisuje w panelu Supabase; aplikacja ich nie zmienia. W wersji demo dane domyślne są fikcyjne i konto, które dostaje rolę Klient bez danych, dostaje je w bazie samo: „Serwis testowy”, „Kierownik utrzymania ruchu”, NIP 0000000000, telefon 000 000 000, e-mail serwis@firma.example, adres dostawy „Hala 1, zakład testowy” (decyzja właściciela PartPark z 2026-12-08).
  - Poczta: zapytanie wychodzi na adres BOK producenta, który ustawia konto z rolą Producent w sekcji „Poczta”. Wiadomość wysyła funkcja po stronie serwera przez usługę pocztową z API (Resend). Nadawcą widocznym w poczcie jest adres techniczny tej usługi, a pole „Odpowiedz do” to e-mail klienta z formularza i skrzynka platformy part.park@proton.me (Proton Mail), więc odpowiedź BOK trafia do klienta i do PartPark. W wersji demo konto usługi pocztowej jest założone na part.park@proton.me; bez własnej domeny usługa wysyła tylko na ten adres, i to on jest adresem BOK wszystkich producentów. Przed wysyłką do prawdziwych BOK potrzebna jest domena nadawcy. Jedno konto klienta wysyła najwyżej 20 zapytań na dobę, a zapytanie do dwóch producentów to dwie wysyłki. To decyzje właściciela PartPark z 2026-12-08; zastępują testowe konto gmail.com z 2026-12-05. Docelowo każdy producent ma własny serwer pocztowy i konfiguruje go w module administratora (N10). Gdy serwer odrzuci wiadomość, klient dostaje informację, że ma skontaktować się z BOK i wysłać zapytanie na ustalony adres e-mail, oraz może pobrać pliki PDF i XML.
  - Oznaczenie treści AI: w prawym dolnym rogu modelu 3D (u klienta i w sBoM Studio), każdej miniatury w katalogu i każdego zrzutu ekranu w prezentacji jest napis „Wygenerowano przy pomocy AI”. Napis jest na wszystkich modelach, także na modelach z plików STEP producenta. Właściciel PartPark wskazuje to jako wymaganie EU AI Act (decyzja z 2026-12-08). Agent nie jest prawnikiem i nie ocenia, czy widoczny napis spełnia ten wymóg: art. 50 rozporządzenia dotyczy głównie dostawców systemów AI i mówi o oznaczeniu w formacie do odczytu maszynowego. [DO USTALENIA: ocena prawnika, czy napis wystarcza, czy potrzebne jest też oznaczenie w pliku, i czy napis zostaje na modelach z plików STEP, których nie tworzy AI]
  - Zastrzeżenie cenowe: w MVP i w wersji demo obowiązuje treść robocza, jedna dla wszystkich producentów: „Ceny są poglądowe i nie stanowią oferty handlowej. Wymagają potwierdzenia przez biuro obsługi klienta, które prześle ostateczną ofertę.” Przed startem produkcyjnym zatwierdza ją prawnik.
  - Pliki STEP: import przyjmuje plik do 20 MB. Pliki STEP do prób ma właściciel PartPark lokalnie, na swoim komputerze.
  - Claude AI: generowanie modeli 3D wchodzi po MVP (N5). Claude dostaje zdjęcia PNG oraz rysunki DWG zapisane przez właściciela produktu jako PDF albo PNG. Pliku STEP aplikacja nie wysyła do Claude.
  - Zaplecze: Supabase (brief, część 6). Interfejs: React z TypeScript. Hosting: Vercel.
  - Integracja z ERP jest opcjonalna: aplikacja działa bez niej.
  - Czas: pierwsze wydanie to funkcje M1–M13, bez daty. Datę ustala właściciel PartPark po próbach technicznych z sekcji 6.

## 3. Zakres

Must-have to funkcje, bez których klient nie przejdzie głównej ścieżki z sekcji 4. Wiersze M8–M12 są na liście, bo bez opublikowanego modelu katalog jest pusty, bez adresu BOK zapytanie nie ma dokąd wyjść, a konto bez roli nie zobaczy żadnego produktu. Wiersz M13 dodał właściciel PartPark 2026-12-08.

| Must-have | Nice-to-have | Poza zakresem (powód) |
|---|---|---|
| M1 Logowanie e-mailem i hasłem z kodem z aplikacji uwierzytelniającej (MFA) | N1 Import PNG / JPG z ręcznym zaznaczaniem obszarów części (S1) | Płatności online i zamówienie wiążące — brief zostawia je poza prototypem; ofertę i zamówienie obsługuje BOK |
| M2 Katalog wszystkich opublikowanych produktów z miniaturą modelu na karcie i wybór produktu (K1); miniatury od 2026-12-08 | N2 Propozycje automatu z pewnością i uzasadnieniem (S2) | Praca biura obsługi klienta i ostateczna oferta — BOK pracuje poza aplikacją |
| M3 Model serwisowy: obrót, przybliżenie, rozsunięcie, zaznaczanie dowolnej liczby części (K2) | N3 „Zobacz jako klient” po publikacji (S3) | Ceny indywidualne — ceny w aplikacji są poglądowe |
| M4 Komplet: elementy zależne dobierane i podświetlane same, z cenami poglądowymi (K2, K3) | N4 Cennik poglądowy: import CSV z podglądem zmian, wzór CSV, historia cen, trend (S4); zbudowany 2026-12-06 | Aplikacje w sklepach mobilnych — aplikacja działa w przeglądarce |
| M5 Zapytanie ofertowe: pozycje pogrupowane po producentach, formularz z domyślnymi danymi firmy klienta, „Wyślij zapytanie ofertowe” (K3) (dotyczy: Ewa, Cezary) (zbudowane 2026-12-07; dopóki wysyłka e-mailem nie jest włączona, przycisk nazywa się „Utwórz zapytanie ofertowe”) | N5 Generowanie modeli 3D przez Claude AI ze zdjęć PNG oraz rysunków DWG zapisanych jako PDF albo PNG; konfiguracja API Claude w module administratora | Wyszukiwarka i filtr branż w katalogu — są w prototypie, nie ma ich w briefie; na starcie największy producent ma do 20 produktów, więc lista kart wystarcza |
| M6 Wysyłka zapytania e-mailem do BOK producenta z konta pocztowego platformy, z plikami XML i PDF; gdy serwer odrzuci wiadomość, informacja dla klienta o kontakcie z BOK i pobranie plików (dotyczy: Ewa, Cezary) (zbudowane 2026-12-08; działa po wpisaniu klucza usługi pocztowej w Supabase) | N6 Opcjonalna integracja z ERP w zakresie indeksów i cen oraz jej konfiguracja w module administratora | Widok „Zbiorczo po indeksach”, „Kopiuj listę indeksów”, autoobrót i wyszarzanie niezaznaczonych części — są w prototypie, nie ma ich w briefie |
| M7 Potwierdzenie: podgląd i pobranie plików PDF i XML (K4) (dotyczy: Ewa, Cezary) (zbudowane 2026-12-07, z pobraniem ZIP, PDF i XML) | N7 wypadł z zakresu 2026-12-06: klient widzi wszystkie opublikowane produkty, więc wniosek o dostęp do produktów kolejnego producenta nie ma zastosowania | Lista „Moje zapytania” przeszła do M13 decyzją właściciela PartPark z 2026-12-08 |
| M8 sBoM Studio: repozytorium modeli i import modelu z pliku STEP do 20 MB (S1) | N8 Ustawienia MFA w module administratora: wybór drugiego składnika spośród kodu na e-mail, kodu SMS i aplikacji uwierzytelniającej | Log doręczeń i wiadomość testowa w ustawieniach poczty — nie ma ich w briefie; ponowna wysyłka zapytania jest od 2026-12-08 w M13 |
| M9 sBoM Studio: zatwierdzanie części, indeks, cena poglądowa, komplet, indeksy dopisywane ręcznie (S2) | N9 Instrukcje wymiany dla zaznaczonych części (ekran „Instrukcje” z prototypu); tabela instrukcji i instrukcje dla rowerów są w bazie od 2026-12-06, ekranu jeszcze nie ma | Zaproszenia i odbieranie dostępu przez administratora producenta — konta zakłada administrator PartPark |
| M10 sBoM Studio: publikacja wersji sBoM z cenami; część bez indeksu albo bez ceny blokuje publikację (S3) | N10 Własny serwer pocztowy producenta konfigurowany w module administratora | Dziennik zdarzeń — nie ma go w briefie |
| M11 Sekcja „Poczta”: adres BOK (od 2026-12-08 w sBoM Studio, dla konta z rolą Producent) | N11 Zapraszanie kont, domyślne dane firmy i rola administratora producenta na ekranie „Konta i role” (w MVP w panelu Supabase) | Limit miesięczny, licznik zużycia i test połączenia API Claude; propozycje części i kompletów od Claude dla modelu ze STEP — nie ma ich w briefie |
| M12 Konta i role: administrator PartPark zaprasza konta i wpisuje domyślne dane firmy w panelu Supabase, a role Klient i Producent nadaje w aplikacji, na ekranie „Konta i role”; konto może mieć kilka ról i wybiera perspektywę w nagłówku; nowy użytkownik dostaje e-mailem jednorazowy link i sam ustawia hasło | — | Logowanie kontem firmowym (SSO) — nie ma go w briefie |
| M13 Lista „Moje zapytania”: każde utworzone zapytanie z numerem, producentem, datą, stanem wysyłki i statusem od producenta, z podglądem i ponownym pobraniem plików oraz przyciskiem „Wyślij” albo „Wyślij ponownie” przy zapytaniu, które jeszcze nie wyszło; producent widzi zapytania do siebie na ekranie „Zapytania” w sBoM Studio i ustawia status „w przygotowaniu” albo „oferta wysłana” (zbudowane 2026-12-08) | — | Samodzielny reset hasła i kody zapasowe do MFA — nie ma ich w briefie; reset wykonuje administrator PartPark |
| — | — | Oznaczenie „cena na zapytanie” dla części bez ceny — nie ma go w briefie; część bez ceny blokuje publikację |
| — | — | Edytor mapowania pól ERP, pobieranie z ERP według harmonogramu, przekazanie zapytania do ERP — brief mówi tylko o indeksach i cenach |
| — | — | Skan tabliczki znamionowej, praca bez zasięgu, dostępność i termin dostawy, status oferty przekazywany samoczynnie ze skrzynki BOK, zdjęcie uszkodzenia — nie ma ich w briefie |
| — | — | Wycofanie do poprzedniej wersji, import z PDM / PLM, przyszła data cennika, trend ceny widoczny dla klienta — nie ma ich w briefie |
| — | — | Wersja angielska i inne waluty, rozliczenia za platformę — nie ma ich w briefie |

## 4. Ekrany w kolejności głównej ścieżki

Główna ścieżka: klient loguje się, wybiera produkt, zaznacza uszkodzone części na modelu, sprawdza dobrany komplet i wysyła zapytanie ofertowe do producenta.

1. Logowanie — klient podaje e-mail, hasło i kod z aplikacji uwierzytelniającej.
2. K1 Produkt — klika kartę produktu z miniaturą modelu w katalogu.
3. K2 Części — obraca model, klika „Rozsuń części”, zaznacza części, otwiera „Komplet”, klika „Dalej: zapytanie”.
4. K3 Zapytanie — sprawdza pozycje, sumę szacunkową i domyślne dane firmy, klika „Wyślij zapytanie ofertowe” (dotyczy: Ewa, Cezary).
5. K4 Potwierdzenie — widzi numer zapytania i adres BOK, ogląda PDF i XML, pobiera pliki (dotyczy: Ewa, Cezary).
6. Moje zapytania — w dowolnym kroku klika „Moje zapytania” w pasku kroków i widzi swoje zapytania ze stanem wysyłki i statusem od producenta; kliknięty wiersz pokazuje podgląd plików i przyciski pobrania; przy niewysłanym zapytaniu klika „Wyślij”, a po nieudanej wysyłce „Wyślij ponownie”.

Ekrany, które przygotowują dane dla głównej ścieżki (must-have):

1. S1 Repozytorium — właściciel produktu otwiera model albo klika „Importuj STEP”.
2. S2 Przegląd — zatwierdza części, ustawia indeks, cenę poglądową i komplet.
3. S3 Publikacja — klika „Opublikuj sBoM vN”.
4. sBoM Studio, sekcja „Poczta” — właściciel produktu (konto z rolą Producent) wpisuje adres BOK swojego producenta.
5. sBoM Studio, „Zapytania” — właściciel produktu widzi zapytania klientów do swojego producenta, rozwija wiersz, wybiera status i klika „Zapisz status”.
6. Konta i role — administrator PartPark zaprasza konto w panelu Supabase. Konto pojawia się w aplikacji na ekranie „Administracja platformy”, w części „Konta i role”, bez roli. Administrator zaznacza mu role (Klient, Producent), przy roli Producent wybiera producenta, i klika „Zapisz”. Na tym samym ekranie widzi liczbę kont według ról i wszystkie produkty.

Ekrany funkcji nice-to-have, budowane po głównej ścieżce: S4 Cennik, „Instrukcje”, zapraszanie kont z aplikacji (N11) oraz sekcje „Claude AI”, „Integracja z ERP”, ustawienia MFA i własny serwer pocztowy w module administratora.

Z prototypu zachowuję:

- kolejność kroków K1–K4 i S1–S3 oraz ramkę aplikacji: nagłówek, pasek kroków, jeden ekran kroku, pasek akcji na dole;
- nazwy przycisków: „Dalej: części”, „Dalej: zapytanie”, „Wyślij zapytanie ofertowe”, „Nowe zapytanie”, „Rozsuń części” / „Złóż model”, „Cofnij”, „Komplet”, „Do zapytania”, „Podgląd PDF”, „XML”, „Pobierz ZIP (XML + PDF)”, „Importuj STEP”, „Dalej: przegląd”, „Zatwierdź jako część zamienną”, „Dalej: publikacja”, „Opublikuj sBoM vN”;
- zakładki ekranu na wąskim oknie („Model”, „Lista części”, „Zaznaczone”; „Pozycje”, „Dane do zapytania”) i układ formularza zapytania;
- znaczenie kolorów: pomarańczowy „do wymiany”, bursztynowy „komplet”, zielony „zatwierdzone”;
- układ plików PDF i XML zapytania.

Zmieniam względem prototypu (źródło zmian: brief, część 6, z ustaleniami właściciela z 22.11; zmiana wynikająca z uwagi osób testujących ma dopisek):

- przełącznik perspektywy w nagłówku nie udaje już logowania: o ekranach decydują role konta po logowaniu z MFA, a przełącznik widzi tylko konto, które ma kilka ról;
- zapytanie wychodzi e-mailem z konta pocztowego platformy, a nie kończy się na podglądzie plików (dotyczy: Ewa, Cezary);
- dane fikcyjne zapisane w pliku zastępują modele i ceny opublikowane przez producentów;
- katalog pokazuje klientowi wszystkie opublikowane produkty, a właściciel produktu widzi w sBoM Studio tylko modele swojego producenta;
- formularz zapytania ma wpisane domyślne dane firmy klienta zamiast danych demonstracyjnych;
- gdy serwer pocztowy odrzuci wiadomość, klient widzi informację o kontakcie z BOK i adresie e-mail oraz może pobrać pliki PDF i XML;
- dochodzi pięć ekranów: logowanie, „Konta i role” dla administratora PartPark, sekcja „Poczta” i „Zapytania” w sBoM Studio oraz lista „Moje zapytania” klienta;
- karty w katalogu mają miniaturę modelu, a model i miniatury mają w prawym dolnym rogu napis „Wygenerowano przy pomocy AI”;
- dopóki wysyłka e-mailem nie jest włączona (klucz usługi pocztowej w Supabase), główna akcja kroku 3 nazywa się „Utwórz zapytanie ofertowe”, potwierdzenie ma tytuł „Zapytanie … utworzone, jeszcze nie wysłane”, nieaktywny przycisk „Wyślij” i zdanie, że pliki trzeba wysłać na adres BOK samemu; obok „Pobierz ZIP (XML + PDF)” są przyciski „Pobierz PDF” i „Pobierz XML”, których wymaga US6 K4; „Kopiuj XML” z prototypu nie wraca;
- ekran „Instrukcje” jest w nice-to-have i nie wchodzi do pierwszego wydania, a dodatki wymienione w kolumnie „Poza zakresem” nie wchodzą do MVP.

## 5. User stories must-have

### US1 · Logowanie z aplikacją uwierzytelniającą (M1)

Jako klient chcę logować się hasłem i kodem z aplikacji uwierzytelniającej, żeby nikt z samym hasłem nie wszedł na moje konto.

- K1 Loguję się pierwszy raz: wpisuję e-mail i hasło → widzę kod QR do zeskanowania w aplikacji uwierzytelniającej i pole na kod.  
  Sprawdzam: loguję się nowym kontem testowym, skanuję kod QR i wpisuję 6 cyfr; zaliczone, gdy po kodzie widzę katalog.
- K2 Loguję się kolejny raz: wpisuję e-mail i hasło, potem kod z aplikacji → widzę katalog produktów i wiersz „Krok 1 z 4 · Produkt”.  
  Sprawdzam: wylogowuję się i loguję ponownie; zaliczone, gdy po haśle widzę pole na kod bez kodu QR, a po kodzie karty produktów.
- K3 Podaję błędny kod → zostaję na ekranie kodu i widzę komunikat o błędnym kodzie.  
  Sprawdzam: wpisuję 000000; zaliczone, gdy widzę komunikat i nadal nie widzę katalogu.
- K4 Otwieram adres katalogu bez zalogowania → widzę ekran logowania z adresem administratora PartPark dla osób, które straciły dostęp.  
  Sprawdzam: w oknie prywatnym wklejam adres katalogu; zaliczone, gdy widzę pola e-mail i hasło oraz adres do zgłoszenia utraty dostępu.

To samo logowanie obowiązuje właściciela produktu, administratora producenta i administratora PartPark. Hasło albo aplikację uwierzytelniającą resetuje administrator PartPark w panelu Supabase. Wygląd i zachowanie ekranu logowania opisuje `DESIGN.md`, sekcja 6.14. Pierwsze hasło użytkownik ustawia sam po kliknięciu jednorazowego linku z zaproszenia (US11).

### US2 · Wybór produktu (M2)

Jako klient chcę wybrać produkt z katalogu, żeby otworzyć jego model serwisowy.

- K1 Otwieram katalog → widzę karty wszystkich opublikowanych produktów, z nazwą, producentem, kodem oraz wersją i datą sBoM.  
  Sprawdzam: na danych pilotażu i danych przykładowych loguję się kontem klienta; zaliczone, gdy widzę 7 kart (wózek paletowy, krzesło obrotowe, pompa i cztery rowery), a na karcie pompy kod HT-50-160.
- K2 Klikam kartę produktu → widzę model tego produktu i wiersz „Krok 2 z 4 · Części”.  
  Sprawdzam: klikam kartę pompy na telefonie; zaliczone, gdy widzę model pompy i jej nazwę nad modelem.
- K3 Właściciel produktu zaimportował model, ale go nie opublikował → nie widzę karty tego produktu.  
  Sprawdzam: importuję model jako właściciel produktu, potem loguję się jako klient; zaliczone, gdy liczba kart się nie zmieniła.
- K4 Otwieram katalog → każda karta ma miniaturę modelu, a na miniaturze i na otwartym modelu widzę w prawym dolnym rogu napis „Wygenerowano przy pomocy AI”.  
  Sprawdzam: na danych pilotażu i danych przykładowych otwieram katalog, potem kartę pompy; zaliczone, gdy 7 kart ma miniaturę z napisem, a napis jest w rogu okna modelu pompy.

Stan 2026-12-08: miniaturę tworzy przeglądarka właściciela produktu z modelu 3D zaraz po publikacji w sBoM Studio i zapisuje ją przy produkcie (obraz WebP 600 × 400 z napisem w rogu, do 300 000 znaków). Miniatury 7 produktów z danych pilotażu i danych przykładowych tworzy skrypt `app/tools/miniatury.mjs`, który zapisuje je w pliku `supabase/seed-miniatury.sql`. Produkt bez miniatury ma pustą ramkę. Napis na modelu nie jest częścią obrazu modelu, tylko znakiem nad oknem, więc nie znika przy obrocie ani rozsunięciu.

### US3 · Zaznaczenie części na modelu (M3)

Jako klient chcę wskazać uszkodzoną część na modelu, żeby nie szukać jej indeksu.

- K1 Klikam „Rozsuń części” → części odsuwają się od siebie, a przycisk zmienia napis na „Złóż model”.  
  Sprawdzam: otwieram pompę i klikam przycisk; zaliczone, gdy widzę wirnik, który wcześniej był schowany w korpusie.
- K2 Klikam albo dotykam część → zmienia kolor na pomarańczowy, na dole modelu widzę pasek z jej nazwą, indeksem i ceną „ok.”, a licznik w nagłówku rośnie.  
  Sprawdzam: dotykam korpusu pompy; zaliczone, gdy pasek pokazuje „Korpus spiralny DN65/DN50”, a licznik nie pokazuje już 0.
- K3 Klikam drugą część → obie są pomarańczowe, a zakładka „Zaznaczone” pokazuje liczbę 2.  
  Sprawdzam: po K2 klikam silnik pompy; zaliczone, gdy na liście „Zaznaczone” są dwie części.
- K4 Nie zaznaczam nic → przycisk „Dalej: zapytanie” jest wyszarzony i podaje powód.  
  Sprawdzam: otwieram krok 2 bez zaznaczeń; zaliczone, gdy przycisk ma dymek „Najpierw zaznacz co najmniej jedną część”.

### US4 · Komplet i ceny poglądowe (M4)

Jako klient chcę zobaczyć elementy zależne dobrane do wskazanej części, żeby niczego nie zabrakło przy wymianie.

- K1 Zaznaczam część z kompletem → elementy zależne, które są elementami modelu, podświetlają się na bursztynowo, a pasek pokazuje „+ N poz. kompletu”.  
  Sprawdzam: zaznaczam wirnik pompy; zaliczone, gdy pasek pokazuje „+ 4 poz. kompletu”, a uszczelnienie mechaniczne na modelu jest bursztynowe.
- K2 Klikam „Komplet” → widzę listę pozycji kompletu z ilościami i wiersz „Część z kompletem: ok. …”.  
  Sprawdzam: po K1 klikam „Komplet”; zaliczone, gdy lista ma 4 pozycje, a wiersz pokazuje „ok. 1099,40 zł”.
- K3 Patrzę na dowolną kwotę w krokach 2–4 → ma dopisek „ok.” albo nazwę „szacunkowo netto”.  
  Sprawdzam: przechodzę kroki 2–4 z zaznaczonym wirnikiem; zaliczone, gdy żadna kwota nie stoi bez dopisku.

### US5 · Zapytanie ofertowe (M5)

Jako klient chcę zobaczyć wszystkie pozycje przed wysłaniem i podać dane firmy, żeby producent dostał komplet informacji do wyceny.

Historia odpowiada na uwagę o braku zapytania ofertowego (dotyczy: Ewa, Cezary).

- K1 Klikam „Dalej: zapytanie” → widzę pozycje pogrupowane po producentach z indeksem, ilością i wartością poglądową, sumę „Szacunkowo netto” i zastrzeżenie, że ceny nie są ofertą.  
  Sprawdzam: zaznaczam wirnik pompy i przechodzę do kroku 3; zaliczone, gdy widzę 5 pozycji i sumę 1099,40 zł.
- K2 Mam części dwóch producentów → widzę dwie grupy, każdą z nazwą producenta i adresem jego BOK.  
  Sprawdzam: zaznaczam część wózka paletowego (Producent B) i część pompy (Producent D); zaliczone, gdy tabela ma dwa wiersze producentów z dwoma różnymi adresami.
- K3 Otwieram formularz → sześć pól wymaganych jest wypełnionych danymi, które administrator PartPark wpisał przy zakładaniu konta; zmiana pola dotyczy tylko tego zapytania.  
  Sprawdzam: kontem klienta testowego zmieniam adres dostawy i wysyłam zapytanie, potem zaczynam nowe; zaliczone, gdy plik PDF pokazuje zmieniony adres, a nowy formularz znów pokazuje adres domyślny.
- K4 Zostawiam puste pole wymagane i klikam „Wyślij zapytanie ofertowe” → zostaję na kroku 3 i widzę komunikat „Uzupełnij pola: …”.  
  Sprawdzam: kasuję NIP i klikam przycisk; zaliczone, gdy widzę komunikat, a pasek kroków nadal pokazuje krok 3.

Stan 2026-12-07: ekran jest zbudowany. Do czasu M6 przycisk nazywa się „Utwórz zapytanie ofertowe”, a w kryteriach K3 i K4 zamiast wysłania jest utworzenie zapytania. Adres BOK w grupie producenta aplikacja czyta z bazy; zmienia go producent w sekcji „Poczta” (US10) albo administrator PartPark w panelu Supabase. Każda część to 1 sztuka; ilości pozycji kompletu pochodzą z sBoM. Od 2026-12-08, gdy wysyłka jest włączona, przycisk nazywa się „Wyślij zapytanie ofertowe”, a numer zapytania i adres BOK nadaje baza w chwili wysłania; po wyczerpaniu limitu 20 zapytań na dobę klient zostaje na kroku 3 z komunikatem o limicie.

### US6 · Wysyłka e-mailem i potwierdzenie (M6, M7)

Jako klient chcę wysłać zapytanie do producenta i dostać potwierdzenie, żeby wiedzieć, że biuro obsługi klienta ma komplet indeksów do wyceny.

Historia odpowiada na uwagę o braku wysyłania zapytania ofertowego (dotyczy: Ewa, Cezary).

- K1 Klikam „Wyślij zapytanie ofertowe” → widzę ekran „Potwierdzenie” z numerem zapytania i adresem BOK, na który wyszła wiadomość.  
  Sprawdzam: wysyłam zapytanie o wirnik pompy przy testowej skrzynce BOK; zaliczone, gdy ekran pokazuje numer i adres, a w skrzynce jest wiadomość z plikami XML i PDF.
- K2 Na potwierdzeniu przełączam „Podgląd PDF” i „XML” → widzę treść pliku z tymi samymi pozycjami i sumą co w kroku 3.  
  Sprawdzam: po K1 otwieram oba podglądy; zaliczone, gdy każdy ma 5 pozycji i sumę 1099,40 zł (w XML zapisaną jako 1099.40).
- K3 Klikam „Pobierz ZIP (XML + PDF)” → przeglądarka pokazuje pobrany plik z numerem zapytania w nazwie.  
  Sprawdzam: klikam przycisk; zaliczone, gdy na liście pobranych plików jest plik ZIP, a w nim XML i PDF.
- K4 Serwer pocztowy odrzuca wiadomość → widzę informację, że zapytanie nie zostało wysłane, że mam skontaktować się z biurem obsługi klienta i wysłać zapytanie ofertowe na podany adres e-mail BOK, oraz przyciski pobrania plików PDF i XML.  
  Sprawdzam: w środowisku testowym administrator PartPark ustawia błędne hasło konta pocztowego, a ja wysyłam zapytanie; zaliczone, gdy widzę tę informację z adresem e-mail BOK producenta i pobieram plik ZIP z XML i PDF.

Stan 2026-12-07: zbudowany jest ekran „Potwierdzenie” bez wysyłki. Działają K2 i K3, a także pobranie samego PDF i samego XML. Ekran pokazuje numer zapytania i adres BOK, a zamiast informacji o wysłaniu zdanie, że pliki trzeba wysłać e-mailem na ten adres, bo wysyłka z aplikacji dojdzie w następnej wersji; to ten sam stan, który K4 opisuje dla odrzuconej wiadomości. Numer zapytania nadaje przeglądarka (RFQ-data-liczba losowa-numer producenta) i nie jest zapisany w bazie. K1 i K4 czekały na M6. Zmiana zaznaczenia albo danych po utworzeniu zapytania unieważnia potwierdzenie.

Stan 2026-12-08: wysyłka e-mailem jest zbudowana (K1 i K4) i działa, gdy w Supabase jest klucz usługi pocztowej; bez niego ekran zostaje taki jak wyżej. Po „Wyślij zapytanie ofertowe” baza rezerwuje numery (RFQ-data-kolejny numer-numer producenta) i podaje adresy BOK, przeglądarka tworzy pliki, a funkcja `wyslij-zapytanie` po stronie serwera wysyła wiadomość na adres BOK zapisany przy rezerwacji. Potwierdzenie mówi, które zapytania wyszły. Odrzucone ma informację z K4 i te same przyciski pobrania. W trybie testowym usługi pocztowej (wersja demo, bez domeny) wiadomość wychodzi tylko na part.park@proton.me, więc w kryterium K1 testowa skrzynka BOK to part.park@proton.me, a K4 da się sprawdzić także przez wpisanie innego adresu BOK w sekcji „Poczta”. Od późnego wieczoru 2026-12-08 baza zapisuje i numeruje każde zapytanie, także utworzone bez wysyłki e-mailem; numer z przeglądarki nie jest już używany (US13). Od nocy z 8 na 9 grudnia potwierdzenie bez wysyłki e-mailem ma tytuł „Zapytanie … utworzone, jeszcze nie wysłane”, kopertę zamiast „ptaszka” i nieaktywny przycisk „Wyślij”, a po nieudanej wysyłce przycisk „Wyślij ponownie”.

### US7 · Repozytorium i import modelu ze STEP (M8)

Jako właściciel produktu chcę dodać model serwisowy z pliku STEP, żeby klient miał na czym wskazać część.

- K1 Otwieram sBoM Studio → widzę tabelę modeli mojego producenta z wersją i stanem: szkic, zmiany robocze, opublikowany.  
  Sprawdzam: loguję się jako właściciel produktu Producenta D; zaliczone, gdy w tabeli są tylko produkty Producenta D.
- K2 Klikam „Importuj STEP” i wybieram plik → widzę kolejne kroki importu, a po zakończeniu model z listą elementów nazwanych jak komponenty w pliku.  
  Sprawdzam: importuję plik STEP właściciela PartPark o rozmiarze do 20 MB; zaliczone, gdy model da się obracać, a lista elementów nie jest pusta.
- K3 Wybieram plik, którego nie da się odczytać → widzę powód, a tabela modeli się nie zmienia.  
  Sprawdzam: wybieram plik tekstowy z rozszerzeniem .step; zaliczone, gdy widzę komunikat z powodem, a liczba wierszy w tabeli jest ta sama.
- K4 Wybieram plik STEP większy niż 20 MB → widzę komunikat z limitem 20 MB, a tabela modeli się nie zmienia.  
  Sprawdzam: wybieram plik o rozmiarze 21 MB z rozszerzeniem .step; zaliczone, gdy widzę komunikat z limitem, a liczba wierszy w tabeli jest ta sama.

Przed wyborem pliku właściciel produktu wpisuje nazwę i kod produktu. Zaimportowany model jest szkicem: żaden element nie jest jeszcze częścią zamienną, a klient zobaczy produkt dopiero po publikacji wersji 1 (US9). Szkic właściciel produktu może usunąć; opublikowanego produktu usunąć się nie da.

### US8 · Zatwierdzanie i opis części (M9)

Jako właściciel produktu chcę wskazać, które elementy są częściami zamiennymi, i nadać im indeks, cenę i komplet, żeby klient po wskazaniu części dostał wszystko, co potrzebne do wymiany.

- K1 Klikam element i wybieram „Zatwierdź jako część zamienną” → element zmienia kolor na zielony i ma oznaczenie „część zamienna”.  
  Sprawdzam: zatwierdzam wał pompy; zaliczone, gdy wał jest zielony na modelu i na liście.
- K2 Zatwierdzam element bez indeksu → widzę komunikat „Najpierw wpisz indeks serwisowy tej części”, a element nie zmienia koloru.  
  Sprawdzam: kasuję indeks i klikam „Zatwierdź jako część zamienną”; zaliczone, gdy widzę komunikat.
- K3 Wpisuję indeks i cenę poglądową oraz dodaję do kompletu element modelu albo indeks dopisany ręcznie → wiersz części pokazuje indeks, cenę i liczbę pozycji kompletu.  
  Sprawdzam: dodaję do wału pompy indeks dopisany ręcznie; zaliczone, gdy wiersz wału pokazuje „kit 4” zamiast „kit 3”.

### US9 · Publikacja wersji (M10)

Jako właściciel produktu chcę opublikować sBoM z cenami, żeby klienci zobaczyli produkt w katalogu.

- K1 Klikam „Dalej: publikacja” → widzę, ile części trafi do klientów, i przycisk „Opublikuj sBoM vN”.  
  Sprawdzam: po US8 otwieram publikację; zaliczone, gdy licznik „Części zamienne” jest o 1 większy niż przed zatwierdzeniem wału.
- K2 Klikam „Opublikuj sBoM vN” → widzę „Opublikowano sBoM vN.”, a klient widzi w katalogu kartę produktu z tą wersją.  
  Sprawdzam: publikuję, potem loguję się jako klient; zaliczone, gdy karta pompy pokazuje nowy numer wersji, a wał da się zaznaczyć.
- K3 Zatwierdzona część nie ma indeksu albo ceny poglądowej → widzę „Publikacja jest zablokowana.” z nazwą części i informacją, czego brakuje, a przycisk publikacji jest wyszarzony.  
  Sprawdzam: kasuję cenę zatwierdzonej części i otwieram publikację, potem to samo robię z indeksem; zaliczone, gdy za każdym razem widzę komunikat, nazwę części i brakujące pole.

### US10 · Adres BOK (M11)

Jako właściciel produktu (konto z rolą Producent) chcę ustawić adres biura obsługi klienta, żeby zapytania klientów trafiały do naszej skrzynki.

- K1 Otwieram sBoM Studio i klikam „Poczta” → widzę pole z adresem BOK mojego producenta.
  Sprawdzam: loguję się kontem z rolą Producent; zaliczone, gdy widzę sekcję i pole z obecnym adresem.
- K2 Wpisuję adres BOK i zapisuję → widzę potwierdzenie zapisu.
  Sprawdzam: zapisuję i odświeżam stronę; zaliczone, gdy nowy adres jest w polu.
- K3 Klient wysyła zapytanie o produkt mojego producenta → na jego ekranie „Potwierdzenie” widać adres BOK, który wpisałem, a wiadomość jest w tej skrzynce.
  Sprawdzam: zmieniam adres BOK na testową skrzynkę i wysyłam zapytanie kontem klienta; zaliczone, gdy potwierdzenie pokazuje nowy adres, a w skrzynce jest wiadomość z plikami XML i PDF.
- K4 Konto bez roli Producent nie zmienia adresu BOK.
  Sprawdzam: loguję się kontem klienta; zaliczone, gdy nie widzę pozycji „Poczta”, a test bazy pokazuje, że zmiana adresu kontem klienta albo administratora nie zmienia żadnego wiersza.

Stan 2026-12-08: sekcja „Poczta” jest zbudowana w sBoM Studio, obok kroków, z jednym polem, przyciskiem „Zapisz” i potwierdzeniem zapisu. Baza dopuszcza zmianę samej kolumny adresu BOK i tylko dla producenta przypisanego do konta. Administrator PartPark może też zmienić adres w panelu Supabase (pole `bok_email` producenta). W wersji demo adres BOK wszystkich producentów to part.park@proton.me (w bazie od 2026-12-08). Danych konta pocztowego platformy w sekcji nie widać. Własny serwer pocztowy producenta to funkcja N10.

### US11 · Konta i role (M12)

Jako administrator PartPark chcę nadawać kontom role, żeby klient widział katalog, a producent wyłącznie dane swojego producenta.

- K1 Wybieram kontu rolę „Klient” i klikam „Zapisz” → to konto po zalogowaniu widzi w katalogu wszystkie opublikowane produkty.  
  Sprawdzam: na danych pilotażu i danych przykładowych nadaję rolę kontu bez roli i loguję się nim; zaliczone, gdy widzę 7 kart (wózek paletowy, krzesło obrotowe, pompa i cztery rowery).
- K2 Wybieram kontu rolę „Producent”, wskazuję Producenta D i klikam „Zapisz” → to konto po zalogowaniu widzi sBoM Studio tylko z modelami Producenta D.  
  Sprawdzam: loguję się tym kontem; zaliczone, gdy na pierwszym ekranie widzę pompę, a nie widzę wózka paletowego Producenta B ani krzesła Producenta C.
- K3 Konto Producenta B pyta bazę o dane Producenta D → nie dostaje żadnego wiersza: producenta, produktu, części, kompletu, indeksu z ceną ani konta.  
  Sprawdzam: test reguł dostępu zadaje jako konto Producenta B 9 pytań o dane Producenta D po ich identyfikatorach; zaliczone, gdy każde pytanie zwraca 0 wierszy, a te same pytania o dane Producenta B zwracają wiersze.
- K4 Zapraszam nowego użytkownika → dostaje e-mail z jednorazowym linkiem, sam ustawia hasło i dodaje aplikację uwierzytelniającą, a na liście kont pojawia się bez roli.  
  Sprawdzam: zapraszam konto z adresem testowej skrzynki i klikam link z wiadomości; zaliczone, gdy widzę ekran „Ustaw hasło”, po zapisaniu hasła kod QR z US1, a po zalogowaniu ekran „Konto bez nadanej roli”.

Role konta to dwa pola wyboru: Klient i Producent. Konto bez zaznaczonej roli jest „Bez roli”. Roli administratora PartPark nie da się w aplikacji nadać ani zdjąć: aplikacja nie ma prawa zapisu do tej cechy konta. Role Klient i Producent administrator może zmienić na każdym koncie, także na swoim. Pilnuje tego baza, a nie sam ekran. Rolę administratora PartPark i rolę administratora producenta (US10) nadaje się w panelu Supabase. Zaproszenie wychodzi z panelu Supabase, z wbudowanej poczty (sekcja 6, punkt 8); zapraszanie z aplikacji to funkcja N11.

### US12 · Kilka ról na jednym koncie (M12)

Jako użytkownik z kilkoma rolami chcę zmieniać perspektywę bez wylogowania, żeby jednym kontem wskazać część jako klient i przygotować sBoM jako właściciel produktu.

- K1 Moje konto ma role Producent (Producent D) i Klient → po zalogowaniu widzę sBoM Studio, a w nagłówku przełącznik z pozycjami „Producent · sBoM Studio” i „Klient”.  
  Sprawdzam: administrator zaznacza kontu obie role, a ja loguję się tym kontem; zaliczone, gdy repozytorium pokazuje tylko pompę Producenta D, a przełącznik ma dwie pozycje.
- K2 Klikam „Klient” w przełączniku → widzę katalog wszystkich opublikowanych produktów, bez szkiców mojego producenta; po odświeżeniu strony zostaję w tej perspektywie.  
  Sprawdzam: na danych pilotażu i danych przykładowych klikam „Klient”, potem odświeżam stronę; zaliczone, gdy za każdym razem widzę 7 kart.
- K3 Administrator zaznacza na własnym koncie rolę „Klient” i klika „Zapisz” → zostaje administratorem, a w nagłówku od razu widzi przełącznik „Administrator” i „Klient”.  
  Sprawdzam: zapisuję rolę na swoim koncie i klikam „Klient”; zaliczone, gdy widzę katalog, a po kliknięciu „Administrator” wracam na ekran „Administracja platformy”.
- K4 Moje konto ma jedną rolę → nie widzę przełącznika.  
  Sprawdzam: loguję się kontem z samą rolą Klient; zaliczone, gdy w nagłówku jest napis „Klient” i nie ma przełącznika.

Perspektywy otwierają się w kolejności: Administrator, Producent, Klient. Role sumują uprawnienia w bazie, a perspektywa wybiera ekran: sBoM Studio pyta tylko o modele swojego producenta, a katalog tylko o produkty opublikowane.

### US13 · Lista „Moje zapytania” (M13)

Jako klient chcę widzieć listę moich zapytań ofertowych ze statusem, żeby wiedzieć, które wyszły i na które producent przygotowuje ofertę.

- K1 Tworzę albo wysyłam zapytanie i klikam „Moje zapytania” w pasku kroków → na górze listy jest wiersz z numerem z potwierdzenia, datą, producentem, liczbą pozycji, sumą szacunkową i stanem wysyłki.  
  Sprawdzam: tworzę zapytanie o wirnik pompy; zaliczone, gdy pierwszy wiersz ma numer z ekranu „Potwierdzenie”, Producenta D, 5 pozycji i ok. 1099,40 zł.
- K2 Klikam wiersz → widzę podgląd PDF i XML tego zapytania oraz przyciski „Pobierz ZIP (XML + PDF)”, „Pobierz PDF” i „Pobierz XML”.  
  Sprawdzam: po K1 klikam wiersz i pobieram ZIP; zaliczone, gdy podgląd ma te same pozycje i sumę co w K1, a ZIP ma XML i PDF z numerem zapytania w nazwie.
- K3 Producent ustawił status → przy zapytaniu widzę „producent: w przygotowaniu” albo „producent: oferta wysłana”; bez statusu widzę „producent: brak informacji”.  
  Sprawdzam: właściciel produktu Producenta D ustawia „oferta wysłana” (US14 K2), a ja otwieram listę ponownie; zaliczone, gdy widzę ten status przy zapytaniu z K1.
- K4 Inne konto klienta nie widzi moich zapytań.  
  Sprawdzam: test reguł dostępu pyta o moje zapytanie kontem innego klienta; zaliczone, gdy dostaje 0 wierszy.

- K5 Wysyłka e-mailem z aplikacji jest wyłączona → przy niewysłanym zapytaniu widzę nieaktywny przycisk „Wyślij”, a nad listą zdanie, że wysyłka jest wyłączona i że zapytanie trzeba pobrać jako ZIP i wysłać samemu na adres BOK.  
  Sprawdzam: bez klucza usługi pocztowej otwieram listę po US13 K1; zaliczone, gdy przycisk „Wyślij” jest nieaktywny, a zdanie stoi nad listą.
- K6 Wysyłka jest włączona: klikam „Wyślij” przy niewysłanym zapytaniu albo „Wyślij ponownie” po nieudanej wysyłce → pod wierszem widzę „Wysłano na adres …”, a stan zmienia się na „wysłane e-mailem”; gdy wysyłka się nie uda, widzę powód i adres BOK.  
  Sprawdzam: z kluczem usługi pocztowej w trybie testowym wysyłam z listy zapytanie do producenta z adresem BOK part.park@proton.me; zaliczone, gdy w skrzynce jest wiadomość z plikami XML i PDF, a przy zapytaniu stan „wysłane e-mailem”.

Stan wysyłki ma cztery wartości: „nie wysłane”, „wysyłka w toku”, „wysłane e-mailem” i „wysyłka nieudana”. Wysłane zapytanie nie wychodzi drugi raz. Jedno zapytanie ma najwyżej 5 prób wysyłki; potem przy zapytaniu stoi „limit 5 prób wyczerpany”, a pliki zostają do pobrania. Przy każdej próbie adres BOK jest brany na nowo od producenta, więc po poprawce adresu w sekcji „Poczta” zapytanie wychodzi już na nowy adres. Wysyłkę, która utknęła na dłużej niż 5 minut, da się ponowić. Ostateczną ofertę nadal przesyła BOK, poza aplikacją.

### US14 · Status zapytania od producenta (M13)

Jako właściciel produktu chcę widzieć zapytania klientów do mojego producenta i ustawiać im status, żeby klient wiedział, na jakim etapie jest jego oferta.

- K1 Klikam „Zapytania” w sBoM Studio → widzę zapytania do mojego producenta, najnowsze na górze, z nazwą firmy klienta w wierszu.  
  Sprawdzam: loguję się kontem Producenta D po US13 K1; zaliczone, gdy widzę to zapytanie, a nie widzę zapytań do innych producentów.
- K2 Rozwijam zapytanie, wybieram „oferta wysłana” i klikam „Zapisz status” → widzę „Zapisano.”, a wiersz ma nowy status.  
  Sprawdzam: zapisuję status i odświeżam stronę; zaliczone, gdy status jest przy zapytaniu, a klient widzi go na swojej liście (US13 K3).
- K3 Konto Producenta B nie widzi zapytań do Producenta D i nie zmienia ich statusu.  
  Sprawdzam: test reguł dostępu jako konto Producenta B; zaliczone, gdy pytanie o zapytanie do Producenta D zwraca 0 wierszy, a zmiana statusu kończy się błędem.

Status ma dwie wartości, „w przygotowaniu” i „oferta wysłana”, albo brak informacji. Baza zapisuje, kto i kiedy go zmienił. W MVP status zależy od tego, czy właściciel produktu go ustawi: BOK pracuje poza aplikacją, a samoczynne przekazanie statusu ze skrzynki BOK jest poza zakresem.

## 6. Kierunek budowy

- Czy dane mają być wspólne — dla kilku osób albo kilku urządzeń? **Tak.** Właściciel produktu publikuje sBoM i ceny, które widzą wszyscy klienci (US2, US9). Konta, role, przypisania producentów, adres BOK oraz zapytania z ich statusem też są wspólne (US10, US11, US13, US14).
- Czy aplikacja wywołuje płatne API Twoim własnym kluczem? **Nie w pierwszym wydaniu.** Poczta wychodzi przez usługę pocztową z API (Resend) na koncie założonym na part.park@proton.me, w wersji demo w darmowym planie. Klucz usługi jest sekretem funkcji po stronie serwera, więc wysyłka odbywa się wyłącznie tam, a klucz nie trafia do przeglądarki. Płatne API Claude dochodzi po MVP razem z N5. Kody SMS z N8 też są płatne: według dokumentacji Supabase drugi składnik przez telefon to płatny dodatek i wymaga dostawcy SMS.
- Kierunek: **aplikacja z bazą.** Zapleczem jest Supabase: baza, logowanie z MFA, pliki modeli i funkcje po stronie serwera do wysyłki poczty. Aplikacja działa w przeglądarce: React z TypeScript, hosting na Vercel jako osobny projekt obok demo. Etapem 0 jest demo prototypu bez bazy, które działa na Vercel.
  - Pierwszy krok jest zbudowany 2026-12-05 i wdrożony 2026-12-06: logowanie dla klienta, producenta i administratora platformy w katalogu `app/` oraz tabele i reguły dostępu w `supabase/`. Aplikacja działa pod adresem https://partpark-app.vercel.app, a baza w projekcie Supabase we Frankfurcie. Konta administratora platformy i klienta zalogowały się na prawdziwej bazie.
  - Drugi krok jest zbudowany 2026-12-06: ścieżka klienta do kroku „Części” (US2, US3, US4 bez zapytania) oraz ekran „Konta i role” (US11). Tabele i reguły dostępu są wykonane w projekcie Supabase tego samego dnia. Strona pokazuje oba ekrany od wdrożenia z gałęzi `main` 2026-12-07; dzień wcześniej wyczerpał się dzienny limit wdrożeń planu darmowego Vercel.
  - Trzeci krok jest zbudowany 2026-12-06: sBoM Studio dla właściciela produktu, ekrany Repozytorium, Przegląd i Publikacja (US7 K1, US8, US9) dla modeli, które są już w bazie. Właściciel produktu pracuje na wersji roboczej, której klient nie widzi; do katalogu klientów zmiany przenosi dopiero publikacja.
  - Czwarty krok jest zbudowany 2026-12-06: nowy produkt z pliku STEP (US7 K2–K4) i ekran „Cennik” (N4). Cennik pokazuje wszystkie indeksy producenta: części zamienne i indeksy serwisowe. Nową cenę właściciel produktu wpisuje w wierszu albo wczytuje z pliku CSV; wiersze pliku z nieznanym indeksem albo błędną ceną trafiają na listę do sprawdzenia. Klient widzi nowe ceny dopiero po „Opublikuj cennik vN”. Każda publikacja zapisuje wersję cennika i zmiany cen, z których powstają trend i historia indeksu. Wdrożone 2026-12-07 razem z trzecim krokiem.
  - Piąty krok jest zbudowany 2026-12-07: kilka ról na jednym koncie (US12). Role konta to trzy niezależne cechy profilu: administrator, klient i przypisany producent. Reguły dostępu sumują uprawnienia ról, a aplikacja pokazuje przełącznik perspektywy kontu, które ma więcej niż jedną rolę.
  - Szósty krok jest zbudowany 2026-12-07: ekrany klienta „Zapytanie” i „Potwierdzenie” (US5, US6 bez wysyłki). Pliki XML i PDF tworzy przeglądarka klienta; PDF ma osadzony krój z polskimi znakami. Adres BOK producenta i domyślne dane firmy są w bazie i wpisuje je administrator PartPark w panelu Supabase. Wysyłka e-mailem (M6) była następnym krokiem. Migracja jest wykonana w projekcie `partpark`, a strona pokazuje oba ekrany od 2026-12-08 (8:45, commit `24464d6`).
  - Siódmy krok jest zbudowany 2026-12-08: wysyłka e-mailem (M6, US6 K1 i K4), sekcja „Poczta” w sBoM Studio (M11, US10) i fikcyjne dane domyślne dla konta z rolą Klient. Wysyłkę robi funkcja Supabase `wyslij-zapytanie` (katalog `supabase/functions/`). Funkcja przejmuje numer zapytania w bazie tokenem klienta, więc baza pilnuje, że numer należy do konta i wychodzi raz; adres BOK bierze z rezerwacji, a pliki z przeglądarki. Klucza serwisowego funkcja nie używa, a przełącznik „Verify JWT with legacy secret” jest w niej wyłączony (decyzja właściciela PartPark z 2026-12-08), bo projekt podpisuje tokeny kluczem ECC (P-256); dostępu pilnuje baza. Wysyłka rusza po wpisaniu klucza usługi pocztowej jako sekretu `RESEND_API_KEY`; bez niego strona działa jak po szóstym kroku.
  - Ósmy krok jest zbudowany 2026-12-08: miniatury w katalogu i napis „Wygenerowano przy pomocy AI” (M2, US2 K4) oraz lista zapytań (M13, US13, US14). Miniaturę tworzy przeglądarka właściciela produktu po publikacji; zapisuje ją funkcja bazy `set_product_thumbnail`, tylko dla produktu jego producenta. Każde zapytanie tworzy funkcja bazy `create_rfqs`: nadaje numer, zapisuje treść (data, dane formularza, pozycje, suma) i adres BOK, więc pliki PDF i XML da się odtworzyć bez przeglądarki, która je wysłała. Limit 20 zapytań na dobę liczy wszystkie zapytania, także utworzone bez wysyłki. Klient widzi swoje zapytania, właściciel produktu zapytania do swojego producenta, a status zmienia tylko funkcja `set_offer_status`. Funkcja `wyslij-zapytanie` się nie zmienia.
  - Dziewiąty krok jest zbudowany w nocy z 8 na 9 grudnia: przycisk „Wyślij” i „Wyślij ponownie” (US13 K5 i K6, decyzja właściciela PartPark z 2026-12-08). Funkcja bazy `claim_rfq_send` przyjmuje zapytanie jeszcze nie wysłane, odrzucone albo utknięte w wysyłce dłużej niż 5 minut, bez dawnego limitu godziny od utworzenia; liczy próby (najwyżej 5) i bierze aktualny adres BOK producenta. Funkcja `wyslij-zapytanie` składa klucz idempotencji usługi pocztowej z numeru zapytania i numeru próby, żeby ponowna próba nie dostała zapamiętanej odpowiedzi poprzedniej; wdrożona ponownie w panelu Supabase, z wyłączonym „Verify JWT with legacy secret”. Dopóki nie ma klucza usługi pocztowej, przycisk jest nieaktywny.
  - Kod aplikacji powstaje w repozytorium `Ynteres/PartPark`, w nowym katalogu obok `prototype/`.
  - Plik STEP zamienia się na model w przeglądarce właściciela produktu (biblioteka Open CASCADE). Import przyjmuje plik do 20 MB, model do 500 elementów. Plik nie wychodzi poza komputer właściciela produktu: do bazy trafiają siatki i nazwy elementów. Import jest sprawdzony na pliku testowym z repozytorium (8 elementów, 91 KB). Próba na plikach STEP, które właściciel PartPark ma lokalnie, jest jeszcze do wykonania (punkt 4 listy „Do sprawdzenia”).
  - Role Klient i Producent, razem z przypisaniem producenta, administrator PartPark nadaje w aplikacji. Zaproszenia, role administratorów, domyślne dane firmy oraz reset hasła i MFA obsługuje w panelu Supabase.
  - Nowy użytkownik dostaje zaproszenie z jednorazowym linkiem z wbudowanej poczty Supabase i sam ustawia hasło (punkt 8 listy „Do sprawdzenia”).
  - Viewer modelu przenoszę z prototypu.
- Co świadomie pomijam: osobny serwer aplikacyjny i własne API; serwer konwersji plików STEP; aplikacje natywne; zapraszanie kont z aplikacji (wymaga klucza serwisowego, czyli osobnej funkcji po stronie serwera); konfigurację serwera pocztowego producenta w pierwszym wydaniu; Claude AI w pierwszym wydaniu; wyszukiwarkę w katalogu.
- Co przenoszę do „Poza zakresem”: samodzielny reset hasła i kody zapasowe do MFA; oznaczenie „cena na zapytanie”. Do nice-to-have przenoszę instrukcje wymiany (N9), własny serwer pocztowy producenta (N10) i zapraszanie kont z aplikacji (N11).
- Warunek zmiany kierunku:
  - plik STEP o rozmiarze do 20 MB nie daje się zamienić na model w przeglądarce (czas albo pamięć) → dochodzi serwer konwersji;
  - funkcja po stronie serwera nie może połączyć się z usługą pocztową → inna usługa pocztowa z API;
  - darmowy plan usługi pocztowej nie wystarcza albo zapytania mają iść do prawdziwych BOK → domena nadawcy i płatny plan usługi, decyzja właściciela PartPark, albo wcześniejsza budowa N10;
  - kont przybywa tak, że panel Supabase przestaje wystarczać → wcześniejsza budowa N11;
  - katalog producenta przekracza 20 produktów → wyszukiwarka wraca do zakresu.

Do sprawdzenia przed budową. Punkty 1, 2, 7, 8 i 9 są porównane z dokumentacją Supabase (stan na 2026-12-05). Pozostałych agent nie potwierdził:

1. Supabase: wymuszenie drugiego składnika w regułach dostępu do danych. Dokumentacja to potwierdza: poziom logowania jest zapisany w polu `aal` tokenu, a reguła dostępu może wymagać poziomu `aal2`.
2. Supabase: limit czasu funkcji po stronie serwera i połączenia wychodzące do serwera poczty. Według dokumentacji funkcja działa do 150 sekund w planie darmowym i do 400 sekund w planach płatnych, a połączenia wychodzące na porty 25 i 587 są zablokowane. Portu 465 dokumentacja nie wymienia. Wysyłka idzie więc przez usługę pocztową z API, po HTTPS.
3. Usługa pocztowa (Resend): tryb testowy bez domeny, limity darmowego planu i doręczalność wiadomości z adresu technicznego. Według wiedzy agenta, niepotwierdzonej w dokumentacji usługi: bez domeny nadawcą może być tylko onboarding@resend.dev, a wiadomość wychodzi tylko na adres właściciela konta usługi. [DO USTALENIA: domena nadawcy przed wysyłką do prawdziwych BOK]. Wysyłka z programu z adresu @proton.me też jest niepotwierdzona (wysyłka SMTP jest prawdopodobnie tylko w płatnych planach Proton z własną domeną), dlatego part.park@proton.me stoi w polu „Odpowiedz do”, a nie jako nadawca.
4. Konwersja STEP w przeglądarce: czas i pamięć dla pliku o rozmiarze 20 MB, na plikach STEP właściciela PartPark. Import jest zbudowany 2026-12-06; czasu i pamięci dla plików tej wielkości agent nie zmierzył.
5. Pliki XML i PDF zapytania z polskimi znakami w PDF. Od 2026-12-07 tworzy je przeglądarka klienta (biblioteka jsPDF, krój DejaVu Sans osadzony w pliku); tekst pliku PDF z polskimi znakami sprawdza program `pdftotext` w testach ekranów. Rozstrzygnięte 2026-12-08: przy wysyłce e-mailem (M6) funkcja po stronie serwera wysyła pliki utworzone w przeglądarce.
6. Plan i limity Supabase dla ok. 500 kont i ok. 100 użytkowników dziennie.
7. Drugi składnik kodem na e-mail (N8). Dokumentacja Supabase wymienia jako drugi składnik tylko aplikację uwierzytelniającą i telefon (SMS albo WhatsApp). Kod na e-mail wymagałby własnego rozwiązania.
8. Zaproszenia e-mailem. Według dokumentacji Supabase wbudowana poczta ma limit 2 wiadomości na godzinę, a nowe projekty w planie darmowym nie mogą zmieniać szablonów wiadomości bez własnego serwera SMTP, więc zaproszenie przychodzi na początku po angielsku. Sprawdzone w projekcie 2026-12-06: zaproszenie działa przy wyłączonej rejestracji.
9. Funkcje bezpieczeństwa zależne od planu Supabase. Według dokumentacji ochrona przed hasłami z wycieków oraz limit czasu sesji i bezczynności po stronie serwera są w planie Pro. W planie darmowym bezczynność po 30 minutach pilnuje sama aplikacja.
10. Oznaczenie treści AI (EU AI Act, art. 50): czy napis „Wygenerowano przy pomocy AI” na modelach, miniaturach i zrzutach wystarcza, czy potrzebne jest też oznaczenie do odczytu maszynowego, np. w metadanych pliku. Agent tego nie ocenia; to pytanie do prawnika (sekcja 2, „Oznaczenie treści AI”).

## 7. Wygląd

DESIGN.md: PartPark DESIGN.md, źródło: własny system projektowy projektu PartPark, wyprowadzony z prototypu (plik `DESIGN.md`; prototyp: https://partpark-prototype.vercel.app/partpark-prototyp.html), licencja: CC BY 4.0, treść w `DESIGN-LICENSE.md`. Kroje Bricolage Grotesque, Figtree i JetBrains Mono są na licencji SIL Open Font License 1.1. Pasuje, bo serwisant z telefonem w ręku ma na każdym ekranie jeden cel i jedną główną akcję, a kolor zawsze znaczy to samo: pomarańczowy „do wymiany”, bursztynowy „komplet”, zielony „zatwierdzone”.

Wzór ekranu logowania jest w DESIGN.md, sekcja 6.14, a ekranu „Konta i role” w sekcji 6.15. Wysyłkę w potwierdzeniu i sekcję „Poczta” opisuje sekcja 6.18, a miniatury, napis „Wygenerowano przy pomocy AI” i listy zapytań sekcja 6.19.

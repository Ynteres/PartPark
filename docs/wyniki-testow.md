# PartPark — wyniki testów

| | |
|---|---|
| Stan na | 2026-12-05 |
| Powiązane | [SPEC.md](../SPEC.md) · [brief.md](./brief.md), część 5 · [pr2-odpowiedzi.md](./kurs/pr2-odpowiedzi.md), pole 4 |

Plik zbiera uwagi osób, które widziały albo testowały PartPark, i pokazuje, co z każdej uwagi wynikło. Każda zmiana w SPEC.md, która pochodzi z testu, ma tam dopisek z imionami osób testujących.

## 1. Zestawienie

| Nr | Kiedy | Forma | Wersja | Osoby testujące | Uwagi | Stan |
|---|---|---|---|---|---|---|
| T1 | Listopad 2026, bez dokładnej daty | Pokaz na żywo podczas cyklicznego spotkania | Pierwsza wersja prototypu | Ewa, Cezary | 1 o zachowaniu, 0 o wyglądzie | Wprowadzona: w prototypie bez wysyłki e-mail, w MVP jako must-have |
| T2 | Listopad 2026, bez dokładnej daty | Peer test: zadanie z wirnikiem pompy | Nie zapisano | Trzy osoby z kursu, bez imion | 0 o zachowaniu, 0 o wyglądzie | Bez zmian w SPEC.md |

## 2. T1 · Pokaz pierwszej wersji prototypu

**Co pokazano.** Pierwszą wersję prototypu. Ścieżka klienta kończyła się w niej zamówieniem części, a zapytania ofertowego nie było. Ten opis jest odtworzony z dokumentów projektu: specyfikacja 1.2 mówiła o zamówieniu i płatności.

**Kto.** Ewa i Cezary. Uwaga jest zapisana wspólnie, bez podziału na osoby.

**Komentarz.** „Super aplikacja się zapowiada, brakuje elementu wysyłania zapytania ofertowego.” Zapis z pamięci właściciela PartPark, potwierdzony 2026-11-22.

Zapis w układzie formularza testera z karty P3:

| Pole formularza | Zapis |
|---|---|
| Co zadziałało | Ogólna ocena: „super aplikacja się zapowiada”. Bez wskazania konkretnego ekranu |
| Gdzie utknąłem | Brak zapisu |
| Co bym zmienił | „Brakuje elementu wysyłania zapytania ofertowego” |

**Rodzaj uwagi.** Zachowanie, typ „brakujący krok”. Uwaga o zachowaniu staje się zmianą; uwag o wyglądzie nie było.

**Co z niej wynikło.**

| Gdzie | Zmiana | Stan |
|---|---|---|
| Prototyp, wersja 12 | Krok 3 „Zapytanie” z przyciskiem „Wyślij zapytanie ofertowe” i krok 4 „Potwierdzenie” z podglądem i pobraniem plików PDF i XML | Jest. Prototyp nie wysyła e-maila: pliki można tylko pobrać |
| SPEC.md, zakres | M5 Zapytanie ofertowe, M6 Wysyłka e-mailem do BOK producenta, M7 Potwierdzenie | Must-have, dopisek „dotyczy: Ewa, Cezary” |
| SPEC.md, ekrany | K3 Zapytanie, K4 Potwierdzenie | Dopisek „dotyczy: Ewa, Cezary” |
| SPEC.md, user stories | US5 Zapytanie ofertowe, US6 Wysyłka e-mailem i potwierdzenie | Dopisek „dotyczy: Ewa, Cezary” |

**Ograniczenia tego wyniku.**

- To był pokaz prowadzony przez autora, a nie test, w którym osoba sama przechodzi ścieżkę i mówi na głos.
- Komentarz jest jeden i wspólny. Nie ma zapisu, w którym miejscu ktoś się zatrzymał.
- Wersję z zapytaniem ofertowym pokazano Ewie i Cezaremu po teście T1, co właściciel PartPark potwierdził 2026-12-05. Ich uwag z tego pokazu nie zapisano.

## 3. T2 · Peer test z zadaniem o wirniku pompy

**Zadanie.** „Jesteś serwisantem, w pompie odśrodkowej uszkodził się wirnik: przygotuj i wyślij do producenta wszystko, czego potrzeba do jego wymiany.” Plan testu jest w `pr2-odpowiedzi.md`, pole 4.

**Kto.** Trzy osoby z kursu, inne niż Ewa i Cezary. Imion nie zapisano.

**Skąd ten zapis.** Z pamięci właściciela PartPark, podany 2026-12-05. Nie ma notatek słowo w słowo ani formularzy testera, a wersji prototypu nie zapisano.

| Co miało pokazać, że założenie się nie potwierdziło | Wynik |
|---|---|
| Co najmniej dwie z trzech osób nie zaznaczą wirnika w ciągu dwóch minut | Wszystkie trzy osoby zaznaczyły wirnik w tym czasie |
| Co najmniej dwie z trzech osób powiedzą, że kupiły albo zamówiły części w pokazanej cenie | Nikt tak nie powiedział |
| Sygnał dodatkowy: tester nie wspomni o uszczelnieniu ani o komplecie | Większość zauważyła komplet |

**Uwagi testerów.** Nie zgłosili niczego do zmiany. Żadna zmiana w SPEC.md nie pochodzi z tego testu.

**Wniosek.** Założenie o użyteczności z briefu, część 5, nie zostało obalone według obu kryteriów.

**Ograniczenia tego wyniku.**

- Zapis powstał z pamięci, po czasie. Czasów nie mierzono na piśmie.
- Nie wiadomo, w których miejscach testerzy się zawahali, bo nie ma zapisu ich słów.
- Brak uwag może znaczyć, że prototyp nie sprawiał trudności, albo że uwag nie zanotowano.

## 4. Czego testy jeszcze nie sprawdziły

- **Założenie o technologii** (brief, część 5): model wczytuje się i daje się obsłużyć dotykiem na telefonie osoby testującej. Dotąd są tylko sprawdzenia w emulacji telefonu, a plan peer testu przewidywał komputer.

Folder „Testy zespołowe” na dysku właściciela PartPark zawiera jego test cudzego prototypu. Nie dotyczy PartPark i nie jest częścią repozytorium.

# Gdańsk na dziś – BCM Hackaton

Codzienny cyfrowy pomocnik mieszkańca Gdańska: „Mam trochę wolnego czasu. Co ciekawego mogę dziś zrobić?”

Autorzy:
- Paweł Przybysz (tamtaramtam)
- Filip Klassa (GnizGdyni)
- Dominik Wojtacha (Dmino228)
- Mateusz Gogiel (Matebruh)

## Stack (local)

| Część | Technologia | Port |
|---|---|---|
| Frontend | React + Vite (TypeScript) | `http://localhost:5173` |
| Backend | FastAPI + Uvicorn | `http://127.0.0.1:8000` |
| Baza / auth | Supabase (klucze w `.env`) | cloud |
| LLM | Groq | API |
| Głos | ElevenLabs | API |

Frontend na localu proxy’uje `/api/*` do FastAPI, więc przeglądarka gada z backendem bez CORS-owego bólu głowy.

## Struktura

```text
backend/          # FastAPI
  app/main.py
  app/models/user.py              # model użytkownika / profilu
  app/models/event.py             # model wydarzenia
  supabase/migrations/001_*.sql   # tabela profiles
  supabase/migrations/002_*.sql   # tabele events + event_ratings
frontend/
  src/types/user.ts
  src/types/event.ts
  src/lib/profileCookie.ts
```

## Użytkownik: cookie vs konto

- **Bez konta (domyślnie):** preferencje (wiek, hobby, ulgi, transport, utrudnienia) zapisują się w cookie `gdansk_guest_profile`. Nie trzeba logowania.
- **Z kontem:** nick + e-mail (+ opcjonalnie imię, nazwisko, telefon, miejsce) trafiają do tabeli `profiles` w Supabase; profil preferencji można scalić z cookie.
- Profil onboardingowy da się **pominąć** (`profile_skipped`).
- Hobby: **3–5** pozycji, jeśli ktoś uzupełnia profil.

Schemat opcji: [http://127.0.0.1:8000/api/profile/schema](http://127.0.0.1:8000/api/profile/schema)

### Migracja Supabase

W Dashboard → **SQL Editor** wklej i uruchom po kolei:

1. `backend/supabase/migrations/001_user_profiles.sql` *(tylko raz — jeśli typy już istnieją, pomiń)*
2. `backend/supabase/migrations/002_events.sql`
3. `backend/supabase/migrations/003_scraper.sql` *(kolumny pod scrapery + log `scrape_runs`)*
4. `backend/supabase/migrations/005_profiles_signup_trigger.sql` *(naprawa zapisu profilu przy rejestracji)*
5. `backend/supabase/migrations/006_login_by_nick.sql` *(logowanie nickiem albo e-mailem)*

Schema eventów: [http://127.0.0.1:8000/api/events/schema](http://127.0.0.1:8000/api/events/schema)

### Wyszukiwanie wydarzeń — `GET /api/events`

Czyta tabelę `events` kluczem anon (`SUPABASE_URL` + `SUPABASE_ANON_KEY`; bez nich zwraca 503). Parametry (wszystkie opcjonalne):

| Parametr | Przykład | Znaczenie |
|---|---|---|
| `date`, `date_to` | `2026-12-05`, `2026-12-07` | dzień (domyślnie dziś) lub zakres, maks. 31 dni |
| `time_from`, `time_to` | `12:00`, `20:00` | wolny czas — wydarzenie musi zaczynać się / trwać w tym oknie |
| `max_price` | `50` | budżet w zł (darmowe zawsze pasują) |
| `free` | `true` | tylko potwierdzone w źródle jako bezpłatne |
| `type` | `koncert` (można powtarzać) | typ wydarzenia |
| `audience` | `seniorzy` (można powtarzać) | odbiorcy |
| `source`, `city`, `q` | `q=jazz` | źródło, miasto (domyślnie Gdańsk), szukanie tekstu |
| `accessible` | `true` | tylko z informacją o dostępności w źródle |
| `strict` | `true` | odrzuć wydarzenia z **brakiem danych** w filtrowanym polu (domyślnie zostają i UI pokazuje „brak danych”) |
| `limit`, `offset` | `50`, `0` | opcjonalne stronicowanie — domyślnie zwracane są **wszystkie** pasujące wydarzenia |

**Do wyświetlania daty używajcie `date_label` (np. „trwa do 24.01.2027”) i `next_date`, a nie `start_date`** — wydarzenia trwające (wystawy, cykle) mają `start_date` w przeszłości, bo tak podaje źródło (`ongoing: true`). Zakończone wydarzenia scrapery odrzucają już przy pobieraniu.

Każde wydarzenie ma dodatkowo `matching_dates` — dni z zakresu, w które się odbywa — oraz `schedule_precision`: `exact` (konkretny dzień / lista dni), `weekly` (cykl w jawnie podane dni tygodnia, np. „środy 15:30”) albo `range` (źródło podaje tylko zakres dat, np. wystawa — UI powinno dopisać „sprawdź dni w źródle”; `strict=true` je pomija).

Do testów bez bazy: `EVENTS_DATA_SOURCE=local` w `backend/.env` — endpoint czyta wtedy najnowsze pliki z `backend/scrape_output/` (tworzy je `python -m app.scrapers.preview`). Przykład: `/api/events?date=2026-12-06&time_from=12:00&time_to=20:00&max_price=50`.

### Plan dnia, dojazd i pogoda (C1 + C4)

| Endpoint | Do czego |
|---|---|
| `GET /api/places?q=Zaspa` | podpowiedzi punktu startu: przystanki ZTM (grupa słupków) + dzielnice/adresy (OpenStreetMap) |
| `GET /api/transit/route?from_lat&from_lon&to_lat&to_lon&date&time` | trasa ZTM + dojście pieszo; `max_transfers`, `walk_speed=slow`, `max_walk_m`, `wheelchair=true` |
| `GET /api/weather?date=` | prognoza godzinowa + okresy opadów: `rain_periods`, `snow_periods`, `bad_weather_periods` (deszcz lub śnieg); `available=false` bez klucza |
| `POST /api/plan` | plan dnia: wydarzenia + dojazd + przerwy; przy deszczu lub śniegu tylko pod dachem |
| `POST /api/plan/replace` | punkt odpada → zamiennik, reszta planu zostaje |
| `GET /api/plan/modifiers` | „Coś bliżej”, „Bez wieczoru”, „Taniej”, „Tylko pod dachem”, „Bez przesiadek”… (etykiety do przycisków / dla agenta) |

`POST /api/plan` — minimalne body: `{"start": {"query": "Zaspa"}, "date": "2026-12-05", "time_from": "12:00", "time_to": "20:00", "budget": 50}` (pełny przykład w `/docs`). Zmiana planu: odeślij `request` z odpowiedzi z dodanym `"modifiers": ["closer"]`. Odpowiedź: `items` (`travel` z odcinkami do narysowania na mapie, `event`, `break`), `totals`, `applied`, `warnings`, `summary` (zdanie po polsku dla UI/agenta).

**Profil użytkownika w planie:** dodaj do body `"profile": {...}` (to samo co `ProfilePreferences` z onboardingu). Twarde reguły: `wózek` → tylko kursy ZTM dla wózków, dojście ≤ 400 m, max 1 przesiadka, miejsca z OSM `wheelchair=yes/limited`; `mobilnosc`/`bez_schodow` → wolniejszy marsz, ≤ 500 m; transport `pieszo` → bez komunikacji. Miękkie (zmieniają kolejność): zainteresowania, wiek (odbiorcy ze źródła), `sluch` (pętla indukcyjna / PJM w opisie źródła), `cisza` (unika koncertów), preferowany tramwaj/autobus; `60_plus` i `latwy_jezyk` → 2 punkty i prostsze `summary`. Ulgi tylko jako informacja w `warnings` (ceny zostają ze źródła). Jawne pola zapytania (`mobility`, `max_items`) wygrywają z profilem. Odpowiedź ma `applied_profile`, a każdy punkt `match_reasons`, np. `["pasuje do zainteresowań: kultura", "pętla indukcyjna / PJM wg źródła"]`. Pliki rozkładu trzeba przebudować (`gtfs_build`), żeby trasy miały typ pojazdu (`mode`: `tram` / `bus`).

Zasady: godzina końca, której źródło nie podaje, jest **szacowana** (`end_time_estimated: true`, ostrzeżenie w `warnings`); „pod dachem” (`indoor`) wynika z reguł typu/miejsca i ma uzasadnienie (`indoor_basis`); do planu nie trafiają wydarzenia bez godziny, online ani cykle bez podanych dni tygodnia.

Dane do tras — rozkład ZTM Gdańsk (GTFS z Mobility Database `mdb-2093`, CC0), budowany do plików dziennych:

```powershell
cd backend
python -m app.transit.gtfs_build --days 7   # -> backend/transit_data/ (ok. 1 MB na dzień)
```

Pogoda: klucz `WEATHERAPI_KEY` (darmowy plan WeatherAPI.com, 3 dni prognozy). Współrzędne wydarzeń: scrapery geokodują adresy przez Nominatim (OpenStreetMap, 1 zapytanie/s, cache w `backend/geocode_cache.json`); `{"geocode": false}` w Labie wyłącza.

### Miejsca stałe (muzea, parki, baseny…) — `GET /api/attractions`

Aktywności, które można zrobić kiedykolwiek, z **OpenStreetMap** (Overpass API, licencja ODbL — atrybucja „© OpenStreetMap contributors” jest w każdej odpowiedzi). Google Places odpada: płatne i regulamin zabrania pokazywania tych danych na mapie innej niż Google (mamy Leaflet + OSM).

```powershell
cd backend
python -m app.attractions.build        # -> backend/attractions_data/ (ok. 390 miejsc w Gdańsku)
python -m app.attractions.build --offline   # przebudowa z zapisanej odpowiedzi Overpass
```

| Parametr | Przykład | Znaczenie |
|---|---|---|
| `date`, `time_from`, `time_to` | `2026-12-05`, `12:00`, `16:00` | otwarte w tym dniu / oknie (zamknięte są pomijane) |
| `kind` | `muzeum` (można powtarzać) | kategorie: `GET /api/attractions/kinds` |
| `free`, `accessible`, `indoor` | `true` | wstęp wolny (`fee=no`), dostępne dla wózków, pod dachem |
| `near_lat`, `near_lon`, `radius_m` | | w pobliżu (wynik ma `distance_m`) |
| `strict` | `true` | pomiń miejsca bez godzin w OSM |

Każde miejsce ma `open_status` (`open` / `unknown`), `date_label` („otwarte 10:00–18:00” albo „godziny: brak danych — sprawdź na stronie”), `source_url` (obiekt w OSM) i `website`. Godziny, wstęp i dostępność **tylko z tagów OSM** — brak tagu = brak danych (godziny ma tylko ok. 65 z 390 miejsc).

W `POST /api/plan` miejsca wypełniają luki między wydarzeniami (`include_attractions`, domyślnie `true`): tylko ze znanymi godzinami otwarcia, z szacowanym czasem wizyty (`end_time_estimated: true`), przy deszczu lub śniegu tylko pod dachem, przy budżecie 0 zł tylko z wstępem wolnym. W planie mają `kind: "attraction"` i pole `attraction` zamiast `event`.

## Scraper Lab (testy ekipy)

Osobna strefa do testowania scrapowania — nie dla użytkownika końcowego.

- UI: [http://localhost:5173/lab](http://localhost:5173/lab)
- API: `GET /api/lab/scrapers`, `POST /api/lab/scrapers/{id}/run`, `GET /api/lab/runs`

Dostępne scrapery na start:
- `demo_fixture` — lokalny HTML (offline)
- `http_preview` — podgląd dowolnego URL (status, tytuł, linki, wycinek)

Scrapery prawdziwych źródeł (zapis do tabeli `events`):
- `gbt` — Gdańsk Bay Tech, publiczne JSON API (`gdanskbaytech.pl/kalendarz/api/events`), bez naborów grantowych; brakujący adres / godzinę / cenę uzupełnia z JSON-LD strony wydarzenia (Meetup, Luma, PG…), tylko gdy data i miasto się zgadzają (`{"enrich": false}` wyłącza)
- `link_preview` — podgląd dowolnego linku (`{"url": "https://..."}`): JSON-LD `Event` → Open Graph → `<title>`/`<meta description>`. Daty, godziny, adresy i ceny tylko z JSON-LD; sprawdza `robots.txt`
- `gak` — Gdański Archipelag Kultury (`gak.gda.pl/kalendarz-wydarzen`), listing + strony szczegółów (godzina, wstęp, adres, **dostępność**)
- `nck` — Nadbałtyckie Centrum Kultury (`nck.org.pl/pl/kalendarium`), listing + strony szczegółów (termin, wstęp, **udogodnienia**: pętla indukcyjna, PJM, parter), tylko wydarzenia w Gdańsku
- `trojmiasto` — Trójmiasto.pl (JSON-LD), tylko Gdańsk; zapisujemy **tylko fakty + link** (bez opisów i zdjęć — to utwory portalu). Regulamin Portalu nie zabrania pobierania, `robots.txt` pozwala na `/imprezy/`, brak zastrzeżenia TDM

Parametry w Labie (pole JSON): `{"limit": 5}` szybki test, `{"save": true, "admin_token": "..."}` zapis do Supabase.

Z linii poleceń (to samo uruchamia GitHub Actions **co godzinę** — `.github/workflows/scrape.yml`):

```powershell
cd backend
python -m app.scrapers.cli --source gbt            # podgląd, bez zapisu
python -m app.scrapers.cli --source all --save     # wszystkie źródła -> Supabase
python -m pytest                                   # testy parserów (offline, na fixture'ach)
```

Deduplikacja: `UNIQUE (source_name, external_id)` + `upsert` — ponowny scrape **aktualizuje** ten sam rekord, nie tworzy kopii. Pełny run bez `limit` oznacza też nieaktywne wydarzenia, których już nie ma w źródle (`is_active=false`).

GitHub Actions (repo → Settings → Secrets): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, opcjonalnie `ADMIN_TOKEN`. Ręczny start: Actions → **Scrape events** → Run workflow.

Zasada: scraper zapisuje tylko to, co jest w źródle. Brak godziny/ceny/adresu = `NULL` → UI pokazuje „brak danych”. Surowy rekord ze źródła trafia do kolumny `raw`. Migracja `007_event_scrape_fields.sql` dodaje `ticket_url`, `registration_url`, `all_day`, `is_online`.

Nowy scraper: dodajcie klasę w `backend/app/scrapers/`, zarejestrujcie w `registry.py`. Dla źródła wydarzeń dziedziczcie po `EventScraper` (`event_scraper.py`) i zwracajcie `ScrapedEvent` — zapis, deduplikacja i statystyki braków działają wtedy same.

## Wymagania

- Node.js 20+ (npm)
- Python 3.11+ (u was działa też 3.14)
- (opcjonalnie) konta: Supabase, Groq, ElevenLabs

## Uruchomienie lokalne

### 1. Klucze (opcjonalnie na start)

Bez kluczy aplikacja i tak wstanie — status usług pokaże „oczekuje na klucz”.

```powershell
copy backend\.env.example backend\.env
copy frontend\.env.example frontend\.env
```

Uzupełnij w `backend/.env` m.in.:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GROQ_API_KEY`
- `ELEVENLABS_API_KEY`

### 2. Backend (terminal 1)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Sprawdzenie:

- API: [http://127.0.0.1:8000](http://127.0.0.1:8000)
- Docs: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
- Health: [http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health)

### 3. Frontend (terminal 2)

```powershell
cd frontend
npm install
npm run dev
```

Otwórz: [http://localhost:5173](http://localhost:5173)

Na stronie: workspace z eventami, asystent AI + mapa zasięgu, logowanie / rejestracja.

## Git – szybka zgapka

1. Tworzenie brancha:
   - `git checkout main`
   - `git pull origin main`
   - `git checkout -b nazwa-twojego-brancha`
2. Push:
   - `git add .` (ew. `git status` → `git add [nazwa pliku]`)
   - `git commit -m "[nazwa commitu]"`
   - `git push -u origin nazwa-twojego-brancha`
3. Aktualizacja brancha o kod z main:
   - `git checkout main`
   - `git pull origin main`
   - `git checkout nazwa-twojego-brancha`
   - `git merge main`

## Co jest już połączone

- React ↔ FastAPI (`/api/health`, `/api/events`, scraper lab)
- FastAPI ↔ Supabase / scrapery GBT, GAK, NCK, Trojmiasto
- UI: onboarding, auth (nick/email), kafelki eventów, asystent Orb + mapa zasięgu
- Model użytkownika: cookie gościa + tabela `profiles`
- CORS pod local Vite (`5173`)
- `.env.example` bez tajnych wartości

## Co dalej (niezrobione)

- podpięcie prawdziwych eventów z API do kafelków UI
- propozycje „na dziś” + plan dnia
- PWA / tryb uproszczony / pełny agent głosowy ElevenLabs

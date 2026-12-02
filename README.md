# TwójGdańsk

Codzienny przewodnik po Gdańsku: masz wolne okno w kalendarzu — aplikacja zbiera realne wydarzenia i miejsca, dopasowuje je do Twojego czasu, budżetu i startu, a potem układa dzień z dojazdem.

**Autorzy:** Paweł Przybysz · Filip Klassa · Dominik Wojtacha · Mateusz Gogiel

---

## Dla kogo

- **Mieszkaniec lub gość** z krótkim wolnym czasem — szybko odpowiada na „co dziś mogę zrobić?”
- **Osoba, która nie chce walczyć z formularzami** — trzy krótkie pytania albo rozmowa z asystentem; konto nie jest wymagane
- **Senior i osoby z ograniczeniami mobilności lub sensorycznymi** — większy tekst, tryb uproszczony, informacje o barierach ze źródeł
- **Ktoś z ograniczoną znajomością polskiego** — interfejs po polsku, angielsku i ukraińsku

Ścieżka od wejścia do propozycji: *Zacznij planować* → kilka odpowiedzi (lub asystent) → lista i mapa na dziś. Bez czytania instrukcji.

---

## Co robi aplikacja

### Jedno miejsce zamiast wielu portali

Wydarzenia i aktywności z kilku niezależnych źródeł trafiają do wspólnego formatu: **co, kiedy, gdzie, ile kosztuje, kategoria, link**. Gdy źródło nie podaje ceny albo godziny, pokazujemy **brak danych** — nic nie jest dopowiadane.

**Problem:** informacje o mieście są rozrzucone po stronach instytucji i portalach; porównanie oferty zajmuje wieczór.

### Propozycje na dziś pod Ciebie

Filtrujemy ofertę według **terminu, punktu startu, budżetu, zainteresowań i środka transportu**. Wyniki widać na liście i na mapie: godzina, miejsce, cena, dystans; szczegóły i link do źródła są pod ręką.

**Problem:** „co ciekawego dziś” zwykle oznacza losowe scrollowanie, bez sprawdzenia czy zdążysz i dojedziesz.

### Plan całego dnia

Podajesz skąd ruszasz (dzielnica, przystanek, GPS) i w jakich godzinach masz wolne. System układa **harmonogram bez nachodzących punktów**, z **czasem dojazdu** (komunikacja ZTM, pieszo, rower lub samochód), przerwami i możliwością **szybkiej korekty** — bliżej, bez wieczoru, taniej, tylko pod dachem, mniej przesiadek, wolniej, krócej. Przy dłuższym dojściu pieszym jest skrót **Sprawdź trasę**.

**Problem:** ułożenie dnia ręcznie (kolejność, dojazd, przerwy) zajmuje więcej czasu niż sam wyjazd.

### Asystent głosowy

Asystent ElevenLabs rozmawia po polsku i **korzysta z narzędzi aplikacji**: pogoda, lokalizacja, środek transportu, wyszukiwanie pomysłów, zmiana planu i daty. Brakujące informacje dopytuje; plan i mapa odświeżają się w trakcie rozmowy.

**Problem:** nie każdy chce klikać filtry — wygodniej powiedzieć, czego potrzebuje.

### Dostępność na co dzień

Tryb uproszczony, większy tekst, wysoki kontrast, ciemny motyw, ograniczenie ruchu. Preferencje dotyczące wózka, schodów, słuchu, wzroku czy ciszy wpływają na propozycje; przy wydarzeniach i miejscach widać informacje o barierach, gdy źródło je podaje.

**Problem:** typowe aplikacje miejskie zakładają sprawność cyfrową i pełną mobilność.

### Plan B przy pogodzie i zmianach

Prognoza pogody wpływa na dobór punktów (przy opadach preferowane miejsca pod dachem). Gdy coś odpada, dostajesz **zamienniki**, zamiast budować dzień od zera.

**Problem:** deszcz albo odwołanie jednego punktu nie powinno psuć całego popołudnia.

---

## Źródła danych

| Źródło | Co wnosi |
|---|---|
| **Gdańsk Bay Tech** ([gdanskbaytech.pl](https://gdanskbaytech.pl)) | Wydarzenia tech / networking (API + uzupełnienia z JSON-LD stron) |
| **Gdański Archipelag Kultury** ([gak.gda.pl](https://gak.gda.pl)) | Kalendarz kultury, w tym informacje o dostępności |
| **Nadbałtyckie Centrum Kultury** ([nck.org.pl](https://nck.org.pl)) | Kalendarium, udogodnienia (m.in. pętla indukcyjna, PJM) |
| **Trójmiasto.pl** | Imprezy w Gdańsku — fakty i link do źródła |
| **OpenStreetMap** | Miejsca stałe (muzea, parki, baseny…): godziny, wstęp, dostępność dla wózków |
| **ZTM Gdańsk (GTFS)** | Rozkłady komunikacji miejskiej |
| **OpenRouteService** | Czasy dojścia / roweru / auta |
| **WeatherAPI / Open-Meteo** | Prognoza pod decyzje „pod dachem / na zewnątrz” |
| **Nominatim (OSM)** | Geokodowanie adresów wydarzeń |

Scrapery zapisują wyłącznie to, co jest w źródle. Brak pola = puste w bazie = „brak danych” w interfejsie. Sugestie asystenta AI opierają się na tych samych zebranych rekordach — model nie wymyśla wydarzeń, cen ani godzin.

Odświeżanie wydarzeń: GitHub Actions co godzinę (`scrape.yml`) oraz ręcznie z CLI (patrz niżej).

---

## Stack

| Część | Technologia | Adres lokalny |
|---|---|---|
| Frontend | React + Vite (TypeScript) | http://127.0.0.1:5173 |
| Backend | FastAPI + Uvicorn | http://127.0.0.1:8000 |
| Baza / auth | Supabase | cloud |
| LLM | Groq | API |
| Głos | ElevenLabs | API |

Frontend proxy’uje `/api/*` do backendu.

---

## Jak uruchomić

### Wymagania

- Node.js 20+
- Python 3.11+
- (opcjonalnie) konta: Supabase, Groq, ElevenLabs, WeatherAPI

### 1. Klucze

```powershell
copy backend\.env.example backend\.env
copy frontend\.env.example frontend\.env
```

Uzupełnij w `backend/.env` m.in. `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `ELEVENLABS_API_KEY`, `WEATHERAPI_KEY`.  
Bez kluczy aplikacja wstanie — część usług będzie niedostępna.

W Dashboardzie Supabase → SQL Editor uruchom migracje z `backend/supabase/migrations/` po kolei.

### 2. Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- API: http://127.0.0.1:8000  
- Docs: http://127.0.0.1:8000/docs  
- Health: http://127.0.0.1:8000/api/health  

### 3. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Otwórz: http://127.0.0.1:5173

### Dane lokalne (opcjonalnie)

```powershell
cd backend
python -m app.scrapers.cli --source all --save          # wydarzenia → Supabase
python -m app.transit.gtfs_build --days 7               # rozkłady ZTM → transit_data/
python -m app.attractions.build                         # miejsca OSM → attractions_data/
```

---

## Struktura repozytorium

```text
backend/     # FastAPI, scrapery, planer, GTFS, atrakcje
frontend/    # React — onboarding, propozycje, plan, mapa, asystent
```

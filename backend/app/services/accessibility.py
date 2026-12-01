"""Ustrukturyzowane informacje o barierach i dostępności (C3) — wyłącznie z faktów ze źródła.

Zasada uczciwości (regulamin hackathonu):
- Niczego nie dopisujemy ani nie zgadujemy.
- Jeśli źródło nie wspomina o schodach, windzie, toalecie lub pętli indukcyjnej,
  pole ma status ``unknown`` i tekst ``"brak danych"``.
- Rozpoznajemy przeczenia po polsku (np. „bez windy”, „brak PJM”, „nie zapewniamy tłumaczenia”,
  „sala na piętrze jest niedostępna”, ale też „nie posiada barier w postaci schodów” = bez schodów!).
"""

from __future__ import annotations

import re
from typing import Any, Literal

BarrierStatus = Literal["available", "limited", "barrier", "unknown"]

MISSING_TEXT = "brak danych"

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\s*[;\n•—]+\s*|(?=\b(?:W budynku|Na warsztatach|Sala\b|Brak\b|Nie zapewniamy|Do budynku|Podjazd|Toaleta|Istnieje możliwość|Dostępne są|Wydarzenie|W przygotowaniu|Do wystawy|Obok znajduje|Wejście))")


def _item(key: str, label: str, status: BarrierStatus, text: str) -> dict[str, str]:
    return {"key": key, "label": label, "status": status, "text": text}


def _unknown(key: str, label: str) -> dict[str, str]:
    return _item(key, label, "unknown", MISSING_TEXT)


def _split_clauses(text: str) -> list[str]:
    """Dzieli opis dostępności na krótkie zdania/klauzule, żeby przeczenie nie psuło sąsiednich zdań."""
    raw_parts = _SENTENCE_SPLIT_RE.split(text.strip())
    clauses: list[str] = []
    for part in raw_parts:
        cleaned = " ".join(part.split()).strip(" ,.-—")
        if cleaned:
            clauses.append(cleaned)
    return clauses


def _has_negation_before(clause: str, keyword_re: str) -> bool:
    """Czy w klauzuli przed słowem kluczowym stoi zaprzeczenie (brak / bez / nie ma / nie zapewniamy / nie będzie)."""
    pattern = rf"\b(?:brak|bez|nie\s+ma|nie\s+zapewniamy|nie\s+posiada|nie\s+będzie|nie\s+jest|niedostępn\w*)\b[^.,;]*?(?:{keyword_re})"
    return bool(re.search(pattern, clause, re.I))


def _is_negated_after(clause: str, keyword_re: str) -> bool:
    """Czy po słowie kluczowym pada zaprzeczenie w tej samej klauzuli (np. 'sala na piętrze jest niedostępna')."""
    pattern = rf"(?:{keyword_re})[^.,;]*?\b(?:niedostępn\w*|nie\s+jest\s+dostępn\w*|nie\s+ma\s+dostępu)\b"
    return bool(re.search(pattern, clause, re.I))


def analyze_notes(notes: str | None, source_name: str | None = None) -> dict[str, Any]:
    """Parsuje dosłowny tekst ``accessibility_notes`` ze źródła (GAK, NCK itp.) do struktury C3."""
    if not notes or not notes.strip():
        return {
            "has_data": False,
            "core": [
                _unknown("stairs", "Schody / wejście"),
                _unknown("elevator", "Winda"),
                _unknown("toilet", "Toaleta"),
                _unknown("hearing_loop", "Pętla indukcyjna"),
            ],
            "extras": [],
            "raw": None,
            "source_name": source_name,
        }

    clauses = _split_clauses(notes)

    stairs_pos = False
    stairs_pos_labels: list[str] = []
    stairs_bar = False
    stairs_bar_labels: list[str] = []

    elevator_status: BarrierStatus = "unknown"
    elevator_text = MISSING_TEXT

    toilet_status: BarrierStatus = "unknown"
    toilet_text = MISSING_TEXT

    loop_status: BarrierStatus = "unknown"
    loop_text = MISSING_TEXT

    wheelchair_pos = False
    wheelchair_bar = False

    pjm_status: BarrierStatus = "unknown"
    pjm_text = MISSING_TEXT

    ad_status: BarrierStatus = "unknown"
    ad_text = MISSING_TEXT

    captions_status: BarrierStatus = "unknown"
    captions_text = MISSING_TEXT

    etr_status: BarrierStatus = "unknown"
    etr_text = MISSING_TEXT

    quiet_status: BarrierStatus = "unknown"
    quiet_text = MISSING_TEXT

    sensory_barrier = False

    changing_table = False

    parking_status: BarrierStatus = "unknown"
    parking_text = MISSING_TEXT

    for clause in clauses:
        low = clause.lower()

        # --- 1. Schody / wejście / parter / podjazd / wózek ---
        # "nie posiada barier architektonicznych w postaci schodów ani wysokich progów"
        if re.search(r"nie\s+posiada\s+barier|bez\s+barier(?:\s+architektonicznych)?|brak\s+barier|bez\s+schodów|brak\s+schodów", low):
            stairs_pos = True
            if "bez schodów i progów" not in stairs_pos_labels:
                stairs_pos_labels.append("bez schodów i progów")
            wheelchair_pos = True
        else:
            if re.search(r"\bpodjazd\b|\brampa\b", low):
                if _has_negation_before(low, r"podjazd|ramp"):
                    stairs_bar = True
                    if "brak podjazdu" not in stairs_bar_labels:
                        stairs_bar_labels.append("brak podjazdu")
                else:
                    stairs_pos = True
                    if "podjazd dla wózków" not in stairs_pos_labels:
                        stairs_pos_labels.append("podjazd dla wózków")
                    wheelchair_pos = True

            if re.search(r"\bparter(?:ze|u)?\b", low) and not _is_negated_after(low, r"parter\w*"):
                stairs_pos = True
                if "parter" not in stairs_pos_labels:
                    stairs_pos_labels.append("parter")
                if re.search(r"dostępn\w*\s+dla\s+osób|wózk|motoryk", low) and not _has_negation_before(low, r"dostępn"):
                    wheelchair_pos = True

            if re.search(r"\bschod(?:y|ach|ów)\b|\bwąskie\b", low):
                stairs_bar = True
                if "w budynku są schody" not in stairs_bar_labels:
                    stairs_bar_labels.append("w budynku są schody")

            if re.search(r"\bna\s+piętrze\b", low) and (
                re.search(r"bez\s+windy|nie\s+ma\s+dostępu|niedostępn|brak\s+windy|brak\s+udogodnień", low)
            ):
                stairs_bar = True
                if "sala na piętrze (niedostępna bez schodów)" not in stairs_bar_labels:
                    stairs_bar_labels.append("sala na piętrze (niedostępna bez schodów)")
                wheelchair_bar = True

        # Wózek / alternatywna motoryka
        if re.search(r"alternatywn\w*\s+motoryk|osób\s+poruszających\s+się\s+na\s+wózk|dla\s+wózk|osób\s+na\s+wózk", low):
            if re.search(r"niedostępn|nie\s+jest\s+dostępn|nie\s+ma\s+dostępu|brak\s+udogodnień|brak\s+dostępu", low):
                wheelchair_bar = True
            elif re.search(r"dostępn|dostosowan|podjazd|umożliwiając", low):
                wheelchair_pos = True

        # --- 2. Winda ---
        if re.search(r"\bwind[ayęie]?\b", low):
            if _has_negation_before(low, r"wind[ayęie]?") or _is_negated_after(low, r"wind[ayęie]?"):
                elevator_status = "barrier"
                elevator_text = "brak windy"
            else:
                elevator_status = "available"
                elevator_text = "jest winda"

        # --- 3. Toaleta ---
        if re.search(r"\btoalet[ayęie]?\b", low):
            if _has_negation_before(low, r"toalet[ayęie]?") or _is_negated_after(low, r"toalet[ayęie]?"):
                toilet_status = "barrier"
                toilet_text = "brak toalety dla OzN"
            elif re.search(r"ozn|niepełnosprawn|szczególnymi\s+potrzebami|wózk|dostosowan|dostępn", low):
                toilet_status = "available"
                toilet_text = "toaleta dostosowana dla OzN"
            else:
                toilet_status = "available"
                toilet_text = "toaleta na miejscu"

        # --- 4. Pętla indukcyjna ---
        if re.search(r"pętl[aię]\s+indukcyjn", low):
            if _has_negation_before(low, r"pętl[aię]\s+indukcyjn"):
                loop_status = "barrier"
                loop_text = "brak pętli indukcyjnej"
            elif re.search(r"mobiln|możliwość\s+podłączenia", low):
                loop_status = "available"
                loop_text = "mobilna pętla indukcyjna"
            else:
                loop_status = "available"
                loop_text = "pętla indukcyjna"

        # --- Dodatkowe udogodnienia / bariery ---
        if re.search(r"\bpjm\b|język\w*\s+migow", low):
            if _has_negation_before(low, r"\bpjm\b|tłumaczeni|język\w*\s+migow"):
                pjm_status = "barrier"
                pjm_text = "brak tłumaczenia PJM"
            else:
                pjm_status = "available"
                pjm_text = "tłumaczenie PJM"

        if re.search(r"audiodeskrypc", low):
            if _has_negation_before(low, r"audiodeskrypc"):
                ad_status = "barrier"
                ad_text = "brak audiodeskrypcji"
            else:
                ad_status = "available"
                ad_text = "audiodeskrypcja"

        if re.search(r"\bnapis(?:ami|y|ów)\b", low) and not _has_negation_before(low, r"napis"):
            captions_status = "available"
            captions_text = "napisy po polsku" if "polsk" in low else "napisy"

        if re.search(r"\betr\b|łatwym\s+do\s+czytania", low):
            if "w przygotowaniu" in low:
                etr_status = "limited"
                etr_text = "tekst łatwy (ETR) w przygotowaniu"
            elif not _has_negation_before(low, r"\betr\b|łatwym\s+do\s+czytania"):
                etr_status = "available"
                etr_text = "tekst łatwy do czytania (ETR)"

        if re.search(r"słuchaw\w*\s+wyciszaj", low) and not _has_negation_before(low, r"słuchaw"):
            quiet_status = "available"
            quiet_text = "słuchawki wyciszające"

        if re.search(r"brak\s+rozwiązań\s+dla\s+osób\s+z\s+niepełno\w*\s+sensoryczn", low):
            sensory_barrier = True

        if re.search(r"\bprzewijak\b", low) and not _has_negation_before(low, r"przewijak"):
            changing_table = True

        if re.search(r"miejsc\w*\s+parkingow|parking", low):
            if _has_negation_before(low, r"miejsc\w*\s+parkingow|parking"):
                parking_status = "barrier"
                parking_text = "brak wyznaczonych miejsc parkingowych"
            elif re.search(r"ozn|niepełnosprawn|wyznaczon", low):
                parking_status = "available"
                parking_text = "miejsce parkingowe dla OzN"

    # Składamy wynik dla "Schody / wejście"
    if stairs_pos and stairs_bar:
        stairs_item = _item(
            "stairs",
            "Schody / wejście",
            "limited",
            f"częściowo bez schodów ({', '.join(stairs_pos_labels)}; uwaga: {', '.join(stairs_bar_labels)})",
        )
    elif stairs_pos:
        stairs_item = _item("stairs", "Schody / wejście", "available", ", ".join(stairs_pos_labels))
    elif stairs_bar:
        stairs_item = _item("stairs", "Schody / wejście", "barrier", ", ".join(stairs_bar_labels))
    else:
        stairs_item = _unknown("stairs", "Schody / wejście")

    elevator_item = _item("elevator", "Winda", elevator_status, elevator_text)
    toilet_item = _item("toilet", "Toaleta", toilet_status, toilet_text)
    loop_item = _item("hearing_loop", "Pętla indukcyjna", loop_status, loop_text)

    core = [stairs_item, elevator_item, toilet_item, loop_item]

    extras: list[dict[str, str]] = []
    if wheelchair_pos and wheelchair_bar:
        extras.append(_item("wheelchair", "Wózek / mobilność", "limited", "częściowo dostępne dla wózków (wg źródła)"))
    elif wheelchair_pos:
        extras.append(_item("wheelchair", "Wózek / mobilność", "available", "dostępne dla wózków (wg źródła)"))
    elif wheelchair_bar:
        extras.append(_item("wheelchair", "Wózek / mobilność", "barrier", "niedostępne dla wózków (wg źródła)"))

    if pjm_status != "unknown":
        extras.append(_item("sign_language", "Język migowy (PJM)", pjm_status, pjm_text))
    if ad_status != "unknown":
        extras.append(_item("audio_description", "Audiodeskrypcja", ad_status, ad_text))
    if captions_status != "unknown":
        extras.append(_item("captions", "Napisy", captions_status, captions_text))
    if etr_status != "unknown":
        extras.append(_item("easy_read", "Tekst łatwy (ETR)", etr_status, etr_text))
    if quiet_status != "unknown":
        extras.append(_item("quiet_support", "Wyciszenie", quiet_status, quiet_text))
    if sensory_barrier:
        extras.append(_item("sensory", "Sensoryka", "barrier", "brak rozwiązań sensorycznych"))
    if changing_table:
        extras.append(_item("changing_table", "Przewijak", "available", "przewijak dla dzieci"))
    if parking_status != "unknown":
        extras.append(_item("accessible_parking", "Parking", parking_status, parking_text))

    has_data = any(item["status"] != "unknown" for item in core) or bool(extras)

    return {
        "has_data": has_data,
        "core": core,
        "extras": extras,
        "raw": notes.strip(),
        "source_name": source_name,
    }


def analyze_osm_tags(
    tags: dict[str, str] | None,
    *,
    wheelchair: str | None = None,
    notes: str | None = None,
    source_name: str = "OpenStreetMap",
) -> dict[str, Any]:
    """Buduje ustrukturyzowaną dostępność dla miejsca stałego wyłącznie z jawnych tagów OSM."""
    osm = tags or {}
    wc = wheelchair or osm.get("wheelchair")

    # 1. Schody / wejście (tylko z jawnych tagów ramp / step_count / wheelchair)
    step_count = osm.get("step_count")
    ramp = osm.get("ramp")
    if step_count and step_count.isdigit() and int(step_count) > 0:
        stairs_item = _item("stairs", "Schody / wejście", "barrier", f"schody ({step_count} stopni wg OSM)")
    elif ramp == "yes":
        stairs_item = _item("stairs", "Schody / wejście", "available", "podjazd / rampa (wg OSM)")
    elif ramp == "no":
        stairs_item = _item("stairs", "Schody / wejście", "barrier", "brak podjazdu (wg OSM)")
    elif wc == "yes":
        stairs_item = _item("stairs", "Schody / wejście", "available", "wejście bez barier dla wózka (wg OSM)")
    elif wc == "limited":
        stairs_item = _item("stairs", "Schody / wejście", "limited", "częściowa dostępność wejścia (wg OSM)")
    elif wc == "no":
        stairs_item = _item("stairs", "Schody / wejście", "barrier", "bariery architektoniczne — niedostępne dla wózka (wg OSM)")
    else:
        stairs_item = _unknown("stairs", "Schody / wejście")

    # 2. Winda
    elev = osm.get("elevator") or osm.get("lift")
    if elev == "yes":
        elevator_item = _item("elevator", "Winda", "available", "jest winda (wg OSM)")
    elif elev == "no":
        elevator_item = _item("elevator", "Winda", "barrier", "brak windy (wg OSM)")
    else:
        elevator_item = _unknown("elevator", "Winda")

    # 3. Toaleta
    wc_toilet = osm.get("toilets:wheelchair")
    plain_toilet = osm.get("toilets")
    if wc_toilet == "yes":
        toilet_item = _item("toilet", "Toaleta", "available", "toaleta dostępna dla wózków (wg OSM)")
    elif wc_toilet == "no":
        toilet_item = _item("toilet", "Toaleta", "barrier", "toaleta niedostępna dla wózków (wg OSM)")
    elif plain_toilet == "yes":
        toilet_item = _item("toilet", "Toaleta", "limited", "toaleta na miejscu (brak info o dostosowaniu w OSM)")
    elif plain_toilet == "no":
        toilet_item = _item("toilet", "Toaleta", "barrier", "brak toalety (wg OSM)")
    else:
        toilet_item = _unknown("toilet", "Toaleta")

    # 4. Pętla indukcyjna
    loop = osm.get("hearing_loop")
    if loop == "yes":
        loop_item = _item("hearing_loop", "Pętla indukcyjna", "available", "pętla indukcyjna (wg OSM)")
    elif loop == "no":
        loop_item = _item("hearing_loop", "Pętla indukcyjna", "barrier", "brak pętli indukcyjnej (wg OSM)")
    else:
        loop_item = _unknown("hearing_loop", "Pętla indukcyjna")

    core = [stairs_item, elevator_item, toilet_item, loop_item]

    extras: list[dict[str, str]] = []
    if wc == "yes":
        extras.append(_item("wheelchair", "Wózek / mobilność", "available", "dostępne dla osób na wózku (wg OSM)"))
    elif wc == "limited":
        extras.append(_item("wheelchair", "Wózek / mobilność", "limited", "częściowo dostępne dla wózków (wg OSM)"))
    elif wc == "no":
        extras.append(_item("wheelchair", "Wózek / mobilność", "barrier", "niedostępne dla wózków (wg OSM)"))

    if osm.get("changing_table") == "yes":
        extras.append(_item("changing_table", "Przewijak", "available", "przewijak (wg OSM)"))
    if osm.get("handrail") == "yes":
        extras.append(_item("handrail", "Poręcz", "available", "poręcz (wg OSM)"))

    has_data = any(item["status"] != "unknown" for item in core) or bool(extras)

    return {
        "has_data": has_data,
        "core": core,
        "extras": extras,
        "raw": notes,
        "source_name": source_name,
    }


def status_map(summary: dict[str, Any]) -> dict[str, BarrierStatus]:
    """Słownik key -> status do szybkiego sprawdzania reguł w planerze i filtrach."""
    result: dict[str, BarrierStatus] = {}
    for item in summary.get("core", []):
        result[item["key"]] = item["status"]
    for item in summary.get("extras", []):
        result[item["key"]] = item["status"]
    return result


def has_mobility_barrier(summary: dict[str, Any]) -> bool:
    """Czy źródło wprost potwierdza barierę ruchową (niedostępne dla wózka / schody bez podjazdu / brak windy)."""
    statuses = status_map(summary)
    return (
        statuses.get("wheelchair") == "barrier"
        or statuses.get("stairs") == "barrier"
        or statuses.get("elevator") == "barrier"
    )


def is_step_free_confirmed(summary: dict[str, Any]) -> bool:
    """Czy źródło wprost potwierdza wejście bez barier lub dostępność dla wózka (bez twardych barier)."""
    statuses = status_map(summary)
    if has_mobility_barrier(summary):
        return False
    return statuses.get("stairs") == "available" or statuses.get("wheelchair") == "available"

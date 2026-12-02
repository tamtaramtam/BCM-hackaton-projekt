"""Analiza informacji o rezerwacji i zapisach — wyłącznie z faktów ze źródła.

Zasada uczciwości (regulamin hackathonu):
- Niczego nie dopisujemy ani nie zgadujemy.
- Statusy:
  - ``not_required`` — źródło wprost pisze „bez zapisów” / OSM ``reservation=no``,
  - ``required``     — źródło wprost wymaga zapisów / rezerwacji / rejestracji (lub podaje ``registration_url``),
  - ``tickets``      — wydarzenie biletowane / płatne (``ticket_url``, „bilety”, cena > 0),
  - ``recommended``  — źródło zaleca / dopuszcza wcześniejszą rezerwację (np. OSM ``reservation=yes|recommended``),
  - ``unknown``      — źródło nie podaje, czy trzeba rezerwować wcześniej („brak danych”).
"""

from __future__ import annotations

import re
from typing import Any, Literal

from app.models.attraction import Attraction
from app.models.event import Event

ReservationStatus = Literal["required", "tickets", "recommended", "not_required", "unknown"]

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_DOMAIN_RE = re.compile(r"\b(?:https?://|www\.)[^\s,;)]+", re.I)

_NO_RESERVATION_RE = re.compile(
    r"\b(?:bez\s+(?:wcześniejszych\s+|wcześniejszej\s+)?(?:zapisów|rezerwacji|rejestracji)"
    r"|nie\s+obowiązują\s+(?:zapisy|rezerwacje)"
    r"|zapisy\s+nie\s+(?:są\s+wymagane|obowiązują)"
    r"|rezerwacja\s+nie\s+jest\s+wymagana"
    r"|brak\s+zapisów)\b",
    re.I,
)

_REQUIRED_NOTE_RE = re.compile(
    r"\b(?:zapisy|obowiązują\s+zapisy"
    r"|wymagan[aey]\s+(?:wcześniejsz\w*\s+)?(?:zapis\w*|rezerwacj\w*|rejestracj\w*)"
    r"|obowiązkow[aey]\s+(?:zapis\w*|rezerwacj\w*|rejestracj\w*)"
    r"|obowiązuje\s+(?:wcześniejsza\s+)?(?:rezerwacja|rejestracja)"
    r"|rezerwacja\s+(?:miejsc|obowiązkowa|wymagana)"
    r"|zapisy\s+online|zapisy\s+przez)\b",
    re.I,
)

_REQUIRED_DESC_RE = re.compile(
    r"\b(?:obowiązują\s+(?:wcześniejsze\s+)?(?:zapisy|rezerwacje|zapisy\s+online)"
    r"|wymagana\s+(?:jest\s+)?(?:wcześniejsza\s+)?(?:rezerwacja|rejestracja)"
    r"|wymagane\s+(?:są\s+)?(?:wcześniejsze\s+)?zapisy"
    r"|zapisy\s+(?:przez\s+formularz|na\s+adres|pod\s+numerem|online|mailow|telefoniczn)"
    r"|obowiązuje\s+(?:wcześniejsza\s+)?(?:rezerwacja|rejestracja)"
    r"|prosimy\s+o\s+(?:wcześniejsz\w*\s+)?(?:zapis|rezerwacj|rejestracj)"
    r"|liczba\s+miejsc\s+(?:jest\s+)?ograniczona[^.]{0,80}(?:zapis|rezerwacj|rejestracj))\b",
    re.I,
)

_RECOMMENDED_DESC_RE = re.compile(
    r"\b(?:rezerwacja\s+mile\s+widziana|zalecamy\s+(?:wcześniejszą\s+)?rezerwacj|warto\s+zarezerwować)\b",
    re.I,
)

_TICKET_NOTE_RE = re.compile(r"\b(?:bilet(?:y|ów)?|przedsprzedaż|do\s+nabycia|karnet|wejściówk)\b", re.I)


def _extract_url_from_text(text: str | None) -> str | None:
    if not text:
        return None
    if match := _DOMAIN_RE.search(text):
        url = match.group(0).rstrip(".,;:")
        return url if url.lower().startswith(("http://", "https://")) else f"https://{url}"
    return None


def _extract_email_from_text(text: str | None) -> str | None:
    if not text:
        return None
    if match := _EMAIL_RE.search(text):
        return match.group(0)
    return None


def analyze_event_reservation(event: Event) -> dict[str, Any]:
    """Określa status rezerwacji i konkretny komunikat dla użytkownika wyłącznie ze źródła."""
    note = (event.price.note or "").strip()
    desc = (event.description or "").strip()
    source_url = str(event.source_url)
    reg_url = str(event.registration_url) if event.registration_url else None
    ticket_url = str(event.ticket_url) if event.ticket_url else None
    note_url = _extract_url_from_text(note)
    email = str(event.contact.email) if event.contact.email else _extract_email_from_text(note)
    phone = event.contact.phone

    # 1. Jawne „bez zapisów” w nocie cenowej lub opisie (gdy nie ma linku do rejestracji)
    if not reg_url and (_NO_RESERVATION_RE.search(note) or _NO_RESERVATION_RE.search(desc)):
        return {
            "status": "not_required",
            "label": "Bez zapisów",
            "message": "Nie trzeba wcześniej rezerwować — według źródła wejście jest bez zapisów.",
            "action_url": source_url,
            "action_label": "Zobacz w źródle",
            "contact_email": email,
            "contact_phone": phone,
            "basis": f"ze źródła: {note}" if _NO_RESERVATION_RE.search(note) else "ze źródła (opis wydarzenia)",
        }

    # 2. Jawny wymóg zapisów / rejestracji / rezerwacji
    note_requires = bool(_REQUIRED_NOTE_RE.search(note))
    desc_requires = bool(_REQUIRED_DESC_RE.search(desc))
    if reg_url or note_requires or desc_requires:
        action_url = reg_url or note_url or source_url
        if reg_url:
            action_label = "Przejdź do zapisów"
        elif note_url:
            action_label = "Zapisz się na stronie"
        else:
            action_label = "Zapisy w źródle"

        if email and not reg_url:
            message = f"Złóż rezerwację wcześniej — źródło podaje obowiązkowe zapisy (e-mail: {email})."
        elif reg_url:
            message = "Złóż rezerwację wcześniej — źródło wymaga wcześniejszych zapisów przez formularz."
        else:
            message = "Złóż rezerwację wcześniej — źródło informuje, że obowiązują zapisy lub rezerwacja."

        basis = (
            "link do zapisów ze źródła"
            if reg_url
            else f"ze źródła: {note}"
            if note_requires
            else "ze źródła (opis wydarzenia)"
        )
        return {
            "status": "required",
            "label": "Wymagane zapisy",
            "message": message,
            "action_url": action_url,
            "action_label": action_label,
            "contact_email": email,
            "contact_phone": phone,
            "basis": basis,
        }

    # 3. Wydarzenie biletowane / płatne
    is_paid = (
        bool(ticket_url)
        or bool(_TICKET_NOTE_RE.search(note))
        or event.price.is_free is False
        or (event.price.amount_min is not None and event.price.amount_min > 0)
    )
    if is_paid:
        action_url = ticket_url or note_url or source_url
        action_label = "Kup / zarezerwuj bilet" if (ticket_url or note_url) else "Sprawdź bilety w źródle"
        basis = f"ze źródła: {note}" if note else "wydarzenie płatne wg źródła"
        return {
            "status": "tickets",
            "label": "Wymagany bilet",
            "message": "Wydarzenie biletowane — warto kupić lub zarezerwować bilet wcześniej w źródle.",
            "action_url": action_url,
            "action_label": action_label,
            "contact_email": email,
            "contact_phone": phone,
            "basis": basis,
        }

    # 4. Zalecana rezerwacja w opisie
    if _RECOMMENDED_DESC_RE.search(desc):
        return {
            "status": "recommended",
            "label": "Warto zarezerwować",
            "message": "Źródło zaleca wcześniejszą rezerwację miejsca przed wyjściem.",
            "action_url": note_url or source_url,
            "action_label": "Sprawdź w źródle",
            "contact_email": email,
            "contact_phone": phone,
            "basis": "ze źródła (opis wydarzenia)",
        }

    # 5. Brak danych w źródle — nie zgadujemy
    return {
        "status": "unknown",
        "label": "Rezerwacja: brak danych",
        "message": "Źródło nie podaje, czy trzeba rezerwować wcześniej — sprawdź na stronie organizatora.",
        "action_url": source_url,
        "action_label": "Sprawdź w źródle",
        "contact_email": email,
        "contact_phone": phone,
        "basis": None,
    }


def analyze_attraction_reservation(attraction: Attraction) -> dict[str, Any]:
    """Status rezerwacji dla miejsca stałego wyłącznie z jawnego tagu OSM ``reservation``."""
    tag = (attraction.reservation or "").strip().lower()
    action_url = attraction.website or attraction.source_url
    action_label = "Strona miejsca" if attraction.website else "Zobacz w OpenStreetMap"

    if tag == "no":
        return {
            "status": "not_required",
            "label": "Bez rezerwacji",
            "message": "Rezerwacja nie jest wymagana (wg OpenStreetMap).",
            "action_url": action_url,
            "action_label": action_label,
            "contact_email": None,
            "contact_phone": attraction.phone,
            "basis": "OpenStreetMap: reservation=no",
        }
    if tag == "required":
        return {
            "status": "required",
            "label": "Wymagana rezerwacja",
            "message": "Złóż rezerwację wcześniej — wymagana rezerwacja (wg OpenStreetMap).",
            "action_url": action_url,
            "action_label": "Zarezerwuj na stronie" if attraction.website else action_label,
            "contact_email": None,
            "contact_phone": attraction.phone,
            "basis": "OpenStreetMap: reservation=required",
        }
    if tag == "recommended":
        return {
            "status": "recommended",
            "label": "Warto zarezerwować",
            "message": "Warto złożyć rezerwację wcześniej — OpenStreetMap oznacza rezerwację jako zalecaną.",
            "action_url": action_url,
            "action_label": "Zarezerwuj na stronie" if attraction.website else action_label,
            "contact_email": None,
            "contact_phone": attraction.phone,
            "basis": "OpenStreetMap: reservation=recommended",
        }
    if tag == "yes":
        return {
            "status": "recommended",
            "label": "Możliwa rezerwacja",
            "message": "Miejsce przyjmuje wcześniejsze rezerwacje (wg OpenStreetMap) — w godzinach szczytu warto zarezerwować.",
            "action_url": action_url,
            "action_label": "Zarezerwuj na stronie" if attraction.website else action_label,
            "contact_email": None,
            "contact_phone": attraction.phone,
            "basis": "OpenStreetMap: reservation=yes",
        }

    return {
        "status": "unknown",
        "label": "Rezerwacja: brak danych",
        "message": "OpenStreetMap nie podaje, czy potrzebna jest rezerwacja — sprawdź na stronie miejsca lub telefonicznie.",
        "action_url": action_url,
        "action_label": action_label,
        "contact_email": None,
        "contact_phone": attraction.phone,
        "basis": None,
    }

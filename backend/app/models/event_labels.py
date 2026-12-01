from app.models.event import AudienceTag, EventGenre, EventType

EVENT_TYPE_LABELS: dict[EventType, str] = {
    EventType.KONCERT: "Koncert",
    EventType.SPEKTAKL: "Spektakl",
    EventType.WYSTAVA: "Wystawa",
    EventType.WARSZTAT: "Warsztat",
    EventType.SPOTKANIE: "Spotkanie",
    EventType.SPORT: "Sport",
    EventType.RODZINNE: "Wydarzenie rodzinne",
    EventType.FILM: "Film",
    EventType.FESTIWAL: "Festiwal",
    EventType.SPACER: "Spacer",
    EventType.INNE: "Inne",
}

EVENT_GENRE_LABELS: dict[EventGenre, str] = {
    EventGenre.ROCK: "Rock",
    EventGenre.POP: "Pop",
    EventGenre.JAZZ: "Jazz",
    EventGenre.KLASYCZNA: "Muzyka klasyczna",
    EventGenre.HIPHOP: "Hip-hop",
    EventGenre.ELEKTRONICZNA: "Elektroniczna",
    EventGenre.FOLK: "Folk",
    EventGenre.DRAMAT: "Dramat",
    EventGenre.ROMANS: "Romans",
    EventGenre.KRYMINAL: "Kryminał",
    EventGenre.KOMEDIA: "Komedia",
    EventGenre.THRILLER: "Thriller",
    EventGenre.FANTASY: "Fantasy",
    EventGenre.REPORTAZ: "Reportaż",
    EventGenre.POEZJA: "Poezja",
    EventGenre.EDUKACJA: "Edukacja",
    EventGenre.HISTORIA: "Historia",
    EventGenre.SZTUKA: "Sztuka",
    EventGenre.DLA_DZIECI: "Dla dzieci",
    EventGenre.INNE: "Inne",
}

AUDIENCE_LABELS: dict[AudienceTag, str] = {
    AudienceTag.WSZYSCY: "Dla wszystkich",
    AudienceTag.DZIECI: "Dzieci",
    AudienceTag.RODZINY: "Rodziny",
    AudienceTag.MLODZIEZ: "Młodzież",
    AudienceTag.DOROSLI: "Dorośli",
    AudienceTag.SENIORZY: "Seniorzy",
    AudienceTag.STUDENCI: "Studenci",
    AudienceTag.TURYSICI: "Turyści",
}

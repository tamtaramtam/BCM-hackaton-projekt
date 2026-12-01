import type { AudienceTag, EventGenre, EventType } from './event'

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  koncert: 'Koncert',
  spektakl: 'Spektakl',
  wystawa: 'Wystawa',
  warsztat: 'Warsztat',
  spotkanie: 'Spotkanie',
  sport: 'Sport',
  rodzinne: 'Wydarzenie rodzinne',
  film: 'Film',
  festiwal: 'Festiwal',
  spacer: 'Spacer',
  inne: 'Inne',
}

export const EVENT_GENRE_LABELS: Record<EventGenre, string> = {
  rock: 'Rock',
  pop: 'Pop',
  jazz: 'Jazz',
  klasyczna: 'Muzyka klasyczna',
  hiphop: 'Hip-hop',
  elektroniczna: 'Elektroniczna',
  folk: 'Folk',
  dramat: 'Dramat',
  romans: 'Romans',
  kryminal: 'Kryminał',
  komedia: 'Komedia',
  thriller: 'Thriller',
  fantasy: 'Fantasy',
  reportaz: 'Reportaż',
  poezja: 'Poezja',
  edukacja: 'Edukacja',
  historia: 'Historia',
  sztuka: 'Sztuka',
  dla_dzieci: 'Dla dzieci',
  inne: 'Inne',
}

export const AUDIENCE_LABELS: Record<AudienceTag, string> = {
  wszyscy: 'Dla wszystkich',
  dzieci: 'Dzieci',
  rodziny: 'Rodziny',
  mlodziez: 'Młodzież',
  dorosli: 'Dorośli',
  seniorzy: 'Seniorzy',
  studenci: 'Studenci',
  turysci: 'Turyści',
}

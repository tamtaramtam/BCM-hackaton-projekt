import type { AccessibilitySummary } from './accessibility'
import type { ReservationInfo } from './reservation'

export type EventType =
  | 'koncert'
  | 'spektakl'
  | 'wystawa'
  | 'warsztat'
  | 'spotkanie'
  | 'sport'
  | 'rodzinne'
  | 'film'
  | 'festiwal'
  | 'spacer'
  | 'inne'

export type EventGenre =
  | 'rock'
  | 'pop'
  | 'jazz'
  | 'klasyczna'
  | 'hiphop'
  | 'elektroniczna'
  | 'folk'
  | 'dramat'
  | 'romans'
  | 'kryminal'
  | 'komedia'
  | 'thriller'
  | 'fantasy'
  | 'reportaz'
  | 'poezja'
  | 'edukacja'
  | 'historia'
  | 'sztuka'
  | 'dla_dzieci'
  | 'inne'

export type AudienceTag =
  | 'wszyscy'
  | 'dzieci'
  | 'rodziny'
  | 'mlodziez'
  | 'dorosli'
  | 'seniorzy'
  | 'studenci'
  | 'turysci'

export type OpeningHoursEntry = {
  weekday?: number | null
  on_date?: string | null
  opens_at?: string | null
  closes_at?: string | null
  note?: string | null
  is_closed?: boolean
}

export type EventLocation = {
  name?: string | null
  address?: string | null
  district?: string | null
  city?: string
  latitude?: number | null
  longitude?: number | null
  raw?: string | null
}

export type EventPrice = {
  amount_min?: number | null
  amount_max?: number | null
  currency?: string
  is_free?: boolean | null
  missing?: boolean
  note?: string | null
}

export type ExternalRating = {
  source_name: string
  score?: number | null
  scale_max?: number
  ratings_count?: number | null
  url?: string | null
  missing?: boolean
}

export type AppRatingSummary = {
  average?: number | null
  ratings_count?: number
  scale_max?: number
}

export type TravelInfo = {
  how_to_get?: string | null
  parking?: string | null
  return_options?: string | null
  public_transport_hint?: string | null
  missing?: boolean
}

export type EventContact = {
  phone?: string | null
  email?: string | null
  missing?: boolean
}

export type EventSpecification = {
  event_type: EventType
  genres: EventGenre[]
  tags?: string[]
}

export type Event = {
  id: string
  external_id?: string | null
  title: string
  description?: string | null
  start_date?: string | null
  end_date?: string | null
  duration_days?: number | null
  start_time?: string | null
  end_time?: string | null
  opening_hours: OpeningHoursEntry[]
  schedule_missing?: boolean
  location: EventLocation
  price: EventPrice
  specification: EventSpecification
  audience: AudienceTag[]
  attractions: string[]
  organizer?: string | null
  travel: TravelInfo
  contact: EventContact
  external_ratings: ExternalRating[]
  app_rating: AppRatingSummary
  source_name: string
  source_url: string
  category?: string | null
  ticket_url?: string | null
  registration_url?: string | null
  image_url?: string | null
  all_day?: boolean
  is_online?: boolean | null
  indoor?: boolean | null
  accessibility_notes?: string | null
  accessibility?: AccessibilitySummary | null
  reservation?: ReservationInfo | null
  created_at?: string | null
  updated_at?: string | null
  /** Dni z zapytania API, w które wydarzenie faktycznie pasuje. */
  matching_dates?: string[]
  /** exact | weekly | range — z GET /api/events */
  schedule_precision?: 'exact' | 'weekly' | 'range' | string
}

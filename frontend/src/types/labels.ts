import type {
  AccessibilityNeed,
  AgeRange,
  DiscountBenefit,
  Interest,
  TransportPreference,
} from './user'

export const AGE_RANGE_LABELS: Record<AgeRange, string> = {
  under_18: 'poniżej 18 lat',
  '18_25': '18–25 lat',
  '26_40': '26–40 lat',
  '41_59': '41–59 lat',
  '60_plus': '60+ lat',
}

export const INTEREST_LABELS: Record<Interest, string> = {
  muzyka: 'Muzyka / koncerty',
  sport: 'Sport',
  kultura: 'Kultura',
  rodzina: 'Rodzina',
  rekodzielo: 'Rękodzieło',
  natura: 'Natura',
  jedzenie: 'Jedzenie',
  edukacja: 'Edukacja',
  spotkania: 'Spotkania',
  spacery: 'Spacery',
  film: 'Film',
  teatr: 'Teatr / spektakle',
  wystawy: 'Wystawy',
  muzea: 'Muzea',
  galerie: 'Galerie',
  warsztaty: 'Warsztaty',
  festiwale: 'Festiwale',
  parki: 'Parki',
  baseny: 'Baseny',
  rozrywka: 'Rozrywka',
  zoo: 'Zoo',
  biblioteki: 'Biblioteki',
  widoki: 'Punkty widokowe',
}

export const DISCOUNT_LABELS: Record<DiscountBenefit, string> = {
  karta_duzej_rodziny: 'Karta Dużej Rodziny',
  senior: 'Ulga seniora',
  mieszkanca: 'Karta mieszkańca',
  student: 'Status studenta',
  uczen: 'Status ucznia',
  niepelnosprawnosc: 'Orzeczenie o niepełnosprawności',
  bezrobotny: 'Status osoby bezrobotnej',
}

export const TRANSPORT_LABELS: Record<TransportPreference, string> = {
  pieszo: 'Pieszo',
  rower: 'Rower',
  tramwaj: 'Tramwaj',
  autobus: 'Autobus',
  samochod: 'Samochód',
  dowolny: 'Bez preferencji',
}

export const ACCESSIBILITY_LABELS: Record<AccessibilityNeed, string> = {
  mobilnosc: 'Ograniczona mobilność',
  wzrok: 'Problemy ze wzrokiem',
  sluch: 'Problemy ze słuchem',
  wózek: 'Poruszam się na wózku',
  bez_schodow: 'Unikam schodów',
  latwy_jezyk: 'Prosty, jasny język',
  cisza: 'Preferuję ciche miejsca',
}

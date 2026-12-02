/** 34 oficjalne dzielnice Gdańska (jednostki pomocnicze miasta) + okolice Trójmiasta. */
export const GDANSK_DISTRICTS = [
  'Aniołki',
  'Brętowo',
  'Brzeźno',
  'Chełm',
  'Jasień',
  'Kokoszki',
  'Krakowiec-Górki Zachodnie',
  'Letnica',
  'Matarnia',
  'Młyniska',
  'Nowy Port',
  'Oliwa',
  'Olszynka',
  'Orunia Górna-Gdańsk Południe',
  'Orunia-Św. Wojciech-Lipce',
  'Osowa',
  'Piecki-Migowo',
  'Przeróbka',
  'Przymorze Małe',
  'Przymorze Wielkie',
  'Rudniki',
  'Siedlce',
  'Stogi',
  'Strzyża',
  'Suchanino',
  'Śródmieście',
  'Ujeścisko-Łostowice',
  'VII Dwór',
  'Wrzeszcz Dolny',
  'Wrzeszcz Górny',
  'Wyspa Sobieszewska',
  'Wzgórze Mickiewicza',
  'Zaspa-Młyniec',
  'Zaspa-Rozstaje',
] as const

export const OUTSIDE_GDANSK = ['Gdynia', 'Sopot', 'Poza Trójmiastem'] as const

const ALLOWED = new Set<string>([...GDANSK_DISTRICTS, ...OUTSIDE_GDANSK])

/** Czy wartość to jedna z dozwolonych opcji (pusta = nie podano, też OK). */
export function isValidResidence(value: string): boolean {
  return value === '' || ALLOWED.has(value)
}

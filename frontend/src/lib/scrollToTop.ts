/** Przewija stronę na samą górę. Przy ograniczeniu ruchu — od razu, bez animacji. */
export function scrollPageToTop() {
  document.querySelector<HTMLElement>('.site-header a, .site-header button')?.focus({ preventScroll: true })
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
}

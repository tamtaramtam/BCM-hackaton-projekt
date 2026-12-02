import { useCallback, useRef } from 'react'

/**
 * Przesuwane czerwone tło w przełączniku `.seg`: zamiast przeskakiwać, zaznaczenie
 * „przejeżdża” do klikniętej opcji. Ustawia zmienne CSS --seg-x / --seg-w na kontenerze.
 * Zwraca ref-callback, więc działa też dla przełącznika, który pojawia się później (np. w panelu).
 */
export function useSegIndicator<T extends HTMLElement>() {
  const cleanup = useRef<(() => void) | null>(null)

  return useCallback((node: T | null) => {
    cleanup.current?.()
    cleanup.current = null
    if (!node) return

    const update = () => {
      const active = node.querySelector<HTMLElement>('button[aria-pressed="true"]')
      if (!active) {
        node.style.setProperty('--seg-w', '0px')
        return
      }
      node.style.setProperty('--seg-x', `${active.offsetLeft}px`)
      node.style.setProperty('--seg-y', `${active.offsetTop}px`)
      node.style.setProperty('--seg-w', `${active.offsetWidth}px`)
      node.style.setProperty('--seg-h', `${active.offsetHeight}px`)
      node.classList.add('seg--sliding')
    }
    update()
    // animacja dopiero po pierwszym ustawieniu — przy ładowaniu tło nie „wjeżdża” znikąd
    const frame = requestAnimationFrame(() => node.classList.add('seg--animate'))
    const resize = new ResizeObserver(update)
    resize.observe(node)
    const mutations = new MutationObserver(update)
    mutations.observe(node, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'], childList: true })
    cleanup.current = () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      mutations.disconnect()
    }
  }, [])
}

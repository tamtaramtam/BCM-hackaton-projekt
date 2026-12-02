import { useRef, type MouseEvent } from 'react'

/**
 * Zamykanie okna kliknięciem w tło — tylko gdy CAŁE kliknięcie (wciśnięcie i puszczenie)
 * było na tle. Zaznaczanie tekstu w panelu i puszczenie myszy poza nim nie zamyka okna.
 */
export function useBackdropClose(onClose: () => void) {
  const pressedOnBackdrop = useRef(false)
  return {
    onMouseDown(event: MouseEvent<HTMLElement>) {
      pressedOnBackdrop.current = event.target === event.currentTarget
    },
    onClick(event: MouseEvent<HTMLElement>) {
      const fullClick = pressedOnBackdrop.current && event.target === event.currentTarget
      pressedOnBackdrop.current = false
      if (fullClick) onClose()
    },
  }
}

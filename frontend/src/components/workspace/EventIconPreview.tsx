const EVENT_ICON_PREVIEWS = [
  {
    id: 'at-muzeum',
    label: 'Muzea',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 10h18M4 10V20M8 10V20M12 10V20M16 10V20M20 10V20M2 20h20M12 3 2 9h20L12 3Z" />
      </svg>
    ),
  },
  {
    id: 'at-galeria',
    label: 'Galerie',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8.5" cy="8" r="1.5" />
        <path d="m21 15-5-5L5 18" />
      </svg>
    ),
  },
  {
    id: 'at-park',
    label: 'Parki',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22V10M8 22h8" />
        <path d="M12 3 8 8h3l-4 5h10l-4-5h3l-4-5Z" />
      </svg>
    ),
  },
  {
    id: 'at-widok',
    label: 'Punkty widokowe',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 18 8 7l4 7 3-5 7 9H2Z" />
        <circle cx="18" cy="5" r="2" />
        <path d="M18 1v1M22 5h-1M15 5h-1" />
      </svg>
    ),
  },
  {
    id: 'at-biblioteka',
    label: 'Biblioteki',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 4h7v16H4zM13 4h7v16h-7z" />
        <path d="M6 7h3M6 10h3M15 7h3M15 10h3M2 20h20" />
      </svg>
    ),
  },
  {
    id: 'at-sport',
    label: 'Obiekty sportowe',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="m12 7 3 2.2-1.1 3.6h-3.8L9 9.2 12 7ZM9 9.2l-3.5-1M10.1 12.8 8 16M13.9 12.8l3.5 1M15 9.2l3.5-1M12 7V3M8 16l-2 2M17.4 13.8l1.5 2.5" />
      </svg>
    ),
  },
  {
    id: 'at-basen',
    label: 'Baseny',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 4h18v16H3z" />
        <circle cx="7" cy="9" r="1.5" />
        <path d="m9 10 3 2 3-1M4 15c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5M4 18c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5" />
      </svg>
    ),
  },
  {
    id: 'at-lodowisko',
    label: 'Lodowiska',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 3h8v7c0 2 1.3 3.4 3.3 4.2l2.4 1A3.5 3.5 0 0 1 23 18.5V19H4l-2-2 5-2V3Z" />
        <path d="M7 6h5M7 9h5M7 12h4M4 19v1.5l-1 1h18l1-1V19" />
      </svg>
    ),
  },
  {
    id: 'at-kregle',
    label: 'Kręgle',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 20 8 7a2 2 0 0 1 4 0l2 13H6Z" />
        <circle cx="9.5" cy="5" r=".5" />
        <path d="M16 18a3 3 0 1 0 6 0 3 3 0 0 0-6 0Z" />
        <circle cx="18" cy="17" r=".4" />
        <circle cx="19.5" cy="18.5" r=".4" />
      </svg>
    ),
  },
  {
    id: 'at-trampoliny',
    label: 'Park trampolin',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 18h18M5 18l2-7h10l2 7" />
        <path d="M12 10V4M9 7l3-3 3 3" />
        <path d="M8 11 5 8M16 11l3-3" />
      </svg>
    ),
  },
  {
    id: 'at-escape',
    label: 'Escape room',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M9 3v4h6V3M10 14h4M12 12v4" />
        <circle cx="17" cy="12" r="1" />
      </svg>
    ),
  },
  {
    id: 'at-zoo',
    label: 'Zoo',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <ellipse cx="6.5" cy="8" rx="1.5" ry="2" />
        <ellipse cx="11" cy="5.5" rx="1.5" ry="2" />
        <ellipse cx="16.5" cy="6.5" rx="1.5" ry="2" />
        <ellipse cx="19" cy="11" rx="1.5" ry="2" />
        <path d="M7.5 17c0-2.2 2-4 4.5-4s4.5 1.8 4.5 4c0 1.7-1.3 2.8-2.7 2.8-1 0-1.3-.6-1.8-.6s-.8.6-1.8.6C8.8 19.8 7.5 18.7 7.5 17Z" />
      </svg>
    ),
  },
  {
    id: 'at-akwarium',
    label: 'Akwarium',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M7 12c2-3 5-3 7 0-2 3-5 3-7 0Z" />
        <path d="m14 12 3-2v4l-3-2M6 17l2-1M18 7l1-1" />
      </svg>
    ),
  },
  {
    id: 'at-atrakcja',
    label: 'Atrakcje turystyczne',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2 14.5 8l6.5 1-4.5 4.5 1 6.5-5.5-3-5.5 3 1-6.5L3 9l6.5-1L12 2Z" />
      </svg>
    ),
  },
]

export function EventIconPreview() {
  return (
    <section className="event-icon-preview" aria-labelledby="event-icon-preview-title">
      <h2 id="event-icon-preview-title">Podgląd ikon wydarzeń</h2>
      <ul className="event-icon-preview__items">
        {EVENT_ICON_PREVIEWS.map(({ id, label, icon }) => (
          <li className="event-icon-preview__item" key={id}>
            {icon}
            <span>{label}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

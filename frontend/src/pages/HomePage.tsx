import { useEffect, useMemo, useState } from 'react'
import { Layout } from '../components/Layout'
import { OnboardingFlow } from '../components/onboarding/OnboardingFlow'
import { AiChatPanel } from '../components/workspace/AiChatPanel'
import { EventsPanel } from '../components/workspace/EventsPanel'
import { DEMO_EVENTS } from '../data/demoEvents'
import { INTEREST_LABELS } from '../types/labels'
import type { Interest, SearchArea } from '../types/user'
import { eventIsInSearchArea } from '../lib/eventDistance'
import { loadGuestProfile, saveGuestProfile } from '../lib/profileCookie'
import { loadOnboarding, saveOnboarding } from '../lib/onboarding'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

function isInterest(value: unknown): value is Interest {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(INTEREST_LABELS, value)
  )
}

function asCoordinate(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function HomePage() {
  const { user, loading: authLoading } = useAuth()
  const [showOnboarding, setShowOnboarding] = useState(() => !loadOnboarding().finished)
  const [selectedId, setSelectedId] = useState<string | null>(DEMO_EVENTS[0]?.id ?? null)
  const [mobileTab, setMobileTab] = useState<'events' | 'chat'>('events')
  const [profile, setProfile] = useState(loadGuestProfile)
  const [profileLoadedFor, setProfileLoadedFor] = useState<string | null>(null)
  const [mapSaveError, setMapSaveError] = useState<string | null>(null)

  useEffect(() => {
    if (authLoading) return
    const accountId = user?.id
    const client = supabase
    if (!accountId || !client) return
    const activeAccountId: string = accountId

    let active = true

    async function loadAccountProfile() {
      if (!client) return

      try {
        const { data, error } = await client
          .from('profiles')
          .select(
            'interests, include_paid_events, search_district, search_street, search_radius_km, search_latitude, search_longitude',
          )
          .eq('id', activeAccountId)
          .maybeSingle()

        if (!active) return
        if (error) {
          setMapSaveError(`Nie udało się wczytać profilu: ${error.message}`)
          return
        }

        if (data) {
          const guestProfile = loadGuestProfile()
          const accountInterests = Array.isArray(data.interests)
            ? data.interests.filter(isInterest)
            : []
          const latitude = asCoordinate(data.search_latitude)
          const longitude = asCoordinate(data.search_longitude)
          const accountHasSetup =
            typeof data.search_district === 'string' &&
            accountInterests.length >= 3 &&
            latitude !== null &&
            longitude !== null
          const accountSearchArea: SearchArea = {
            district: typeof data.search_district === 'string' ? data.search_district : null,
            street: typeof data.search_street === 'string' ? data.search_street : null,
            radius_km:
              typeof data.search_radius_km === 'number' &&
              data.search_radius_km >= 1 &&
              data.search_radius_km <= 25
                ? data.search_radius_km
                : guestProfile.search_area.radius_km,
            latitude: latitude !== null && longitude !== null ? latitude : null,
            longitude: latitude !== null && longitude !== null ? longitude : null,
          }
          const nextProfile = accountHasSetup
            ? {
                ...guestProfile,
                preferences: {
                  ...guestProfile.preferences,
                  interests: accountInterests,
                  include_paid_events:
                    typeof data.include_paid_events === 'boolean'
                      ? data.include_paid_events
                      : guestProfile.preferences.include_paid_events,
                },
                search_area: accountSearchArea,
              }
            : guestProfile

          setProfile(nextProfile)
          saveGuestProfile(nextProfile)

          const guestHasSetup =
            Boolean(guestProfile.search_area.district) &&
            guestProfile.preferences.interests.length >= 3 &&
            guestProfile.search_area.latitude !== null &&
            guestProfile.search_area.longitude !== null
          if (!accountHasSetup && guestHasSetup) {
            const { error: syncError } = await client
              .from('profiles')
              .update({
                interests: guestProfile.preferences.interests,
                include_paid_events: guestProfile.preferences.include_paid_events,
                profile_skipped: false,
                profile_completed: true,
                search_district: guestProfile.search_area.district,
                search_street: guestProfile.search_area.street,
                search_radius_km: guestProfile.search_area.radius_km,
                search_latitude: guestProfile.search_area.latitude,
                search_longitude: guestProfile.search_area.longitude,
              })
              .eq('id', activeAccountId)
            if (!active) return
            if (syncError) {
              setMapSaveError(`Nie udało się zapisać profilu: ${syncError.message}`)
            }
          }

          if (
            nextProfile.search_area.district &&
            nextProfile.preferences.interests.length >= 3
          ) {
            saveOnboarding({
              ...loadOnboarding(),
              finished: true,
              survey_done: true,
              survey_skipped: false,
              account_prompt_done: true,
            })
            setShowOnboarding(false)
          }
        }
      } catch (loadError) {
        if (active) {
          setMapSaveError(
            loadError instanceof Error
              ? `Nie udało się wczytać profilu: ${loadError.message}`
              : 'Nie udało się wczytać profilu.',
          )
        }
      } finally {
        if (active) setProfileLoadedFor(activeAccountId)
      }
    }

    void loadAccountProfile()
    return () => {
      active = false
    }
  }, [authLoading, user])

  const pricedEvents = useMemo(
    () =>
      profile.preferences.include_paid_events
        ? DEMO_EVENTS
        : DEMO_EVENTS.filter((event) => event.price.is_free === true),
    [profile.preferences.include_paid_events],
  )
  const filteredEvents = useMemo(
    () => pricedEvents.filter((event) => eventIsInSearchArea(event, profile.search_area)),
    [pricedEvents, profile.search_area],
  )
  const eventsWithoutLocation =
    profile.search_area.latitude === null || profile.search_area.longitude === null
      ? 0
      : pricedEvents.filter(
          (event) =>
            event.location.latitude == null || event.location.longitude == null,
        ).length

  const visibleSelectedId = filteredEvents.some((event) => event.id === selectedId)
    ? selectedId
    : filteredEvents[0]?.id ?? null

  return (
    <Layout fillViewport>
      {showOnboarding &&
        !authLoading &&
        (!user || profileLoadedFor === user.id) && (
        <OnboardingFlow
          initialProfile={profile}
          onFinished={() => {
            setProfile(loadGuestProfile())
            setShowOnboarding(false)
          }}
        />
      )}

      <main className="workspace workspace--no-map">
        <div className="workspace__mobile-tabs" role="tablist" aria-label="Widoki">
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'events'}
            className={mobileTab === 'events' ? 'is-active' : ''}
            onClick={() => setMobileTab('events')}
          >
            Wydarzenia
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'chat'}
            className={mobileTab === 'chat' ? 'is-active' : ''}
            onClick={() => setMobileTab('chat')}
          >
            Czat
          </button>
        </div>

        <div className={`workspace__col workspace__col--events is-${mobileTab}`}>
          <EventsPanel
            events={filteredEvents}
            selectedId={visibleSelectedId}
            onSelect={setSelectedId}
          />
        </div>

        <div className={`workspace__col workspace__col--chat is-${mobileTab}`}>
          <AiChatPanel
            area={profile.search_area}
            events={filteredEvents}
            eventsWithoutLocation={eventsWithoutLocation}
            mapSaveError={mapSaveError}
            onRadiusChange={(radiusKm) => {
              setProfile((current) => {
                const next = {
                  ...current,
                  search_area: { ...current.search_area, radius_km: radiusKm },
                }
                saveGuestProfile(next)
                return next
              })
            }}
            onRadiusCommit={async (radiusKm) => {
              if (!user || !supabase) return
              try {
                const { error } = await supabase
                  .from('profiles')
                  .update({ search_radius_km: radiusKm })
                  .eq('id', user.id)
                setMapSaveError(
                  error ? `Nie udało się zapisać zasięgu: ${error.message}` : null,
                )
              } catch (saveError) {
                setMapSaveError(
                  saveError instanceof Error
                    ? `Nie udało się zapisać zasięgu: ${saveError.message}`
                    : 'Nie udało się zapisać zasięgu.',
                )
              }
            }}
          />
        </div>
      </main>
    </Layout>
  )
}

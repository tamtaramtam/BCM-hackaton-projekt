import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { authCallbackUrl, supabase, supabaseConfigured } from '../lib/supabase'
import { loadGuestProfile } from '../lib/profileCookie'
import type { UserAccountCreate } from '../types/user'

export type AuthModalMode = 'login' | 'register' | null

type AuthContextValue = {
  user: User | null
  session: Session | null
  loading: boolean
  configured: boolean
  modal: AuthModalMode
  openLogin: () => void
  openRegister: () => void
  closeModal: () => void
  login: (identifier: string, password: string) => Promise<void>
  register: (payload: UserAccountCreate) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function syncProfilePreferences(
  userId: string,
  payload: UserAccountCreate,
) {
  if (!supabase) return

  const guest = loadGuestProfile()
  const preferences = payload.preferences ?? guest.preferences
  const searchArea = payload.search_area ?? guest.search_area

  const { error } = await supabase.from('profiles').upsert({
    id: userId,
    nick: payload.nick,
    email: payload.email,
    first_name: payload.first_name || null,
    last_name: payload.last_name || null,
    phone: payload.phone || null,
    residence: payload.residence || null,
    age_range: preferences.age_range,
    interests: preferences.interests,
    discounts: preferences.discounts,
    preferred_transport: preferences.preferred_transport,
    accessibility_needs: preferences.accessibility_needs,
    include_paid_events: preferences.include_paid_events,
    profile_skipped: preferences.profile_skipped,
    profile_completed: preferences.profile_completed,
    search_district: searchArea.district,
    search_street: searchArea.street,
    search_radius_km: searchArea.radius_km,
    search_latitude: searchArea.latitude,
    search_longitude: searchArea.longitude,
  })

  // Preferencje to bonus — profil bazowy tworzy trigger w bazie.
  if (error) {
    console.warn('Nie udało się dopisać preferencji do profiles:', error.message)
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<AuthModalMode>(null)

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    let mounted = true

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setUser(data.session?.user ?? null)
      setLoading(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setUser(nextSession?.user ?? null)
    })

    return () => {
      mounted = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const login = useCallback(async (identifier: string, password: string) => {
    if (!supabase) throw new Error('Supabase nie jest skonfigurowane.')

    const raw = identifier.trim()
    if (!raw) throw new Error('Podaj nick albo e-mail.')

    const { data: resolvedEmail, error: resolveError } = await supabase.rpc(
      'resolve_login_email',
      { identifier: raw },
    )

    if (resolveError) {
      throw new Error(
        `Nie udało się rozpoznać loginu: ${resolveError.message}. Uruchom migrację 006_login_by_nick.sql.`,
      )
    }

    const email =
      typeof resolvedEmail === 'string' && resolvedEmail.length > 0
        ? resolvedEmail
        : raw.includes('@')
          ? raw.toLowerCase()
          : null

    if (!email) {
      throw new Error('Nie znaleziono konta o takim nicku.')
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }, [])

  const register = useCallback(async (payload: UserAccountCreate) => {
    if (!supabase) throw new Error('Supabase nie jest skonfigurowane.')

    const { data, error } = await supabase.auth.signUp({
      email: payload.email,
      password: payload.password,
      options: {
        emailRedirectTo: authCallbackUrl(),
        data: {
          nick: payload.nick,
          first_name: payload.first_name ?? null,
          last_name: payload.last_name ?? null,
          phone: payload.phone ?? null,
          residence: payload.residence ?? null,
        },
      },
    })
    if (error) throw error
    if (!data.user) throw new Error('Nie udało się utworzyć użytkownika.')

    // Profil tworzy trigger w Supabase. Tu tylko dopisujemy preferencje, jeśli jest sesja.
    if (data.session) {
      await syncProfilePreferences(data.user.id, payload)
    }
  }, [])

  const logout = useCallback(async () => {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      loading,
      configured: supabaseConfigured,
      modal,
      openLogin: () => setModal('login'),
      openRegister: () => setModal('register'),
      closeModal: () => setModal(null),
      login,
      register,
      logout,
    }),
    [user, session, loading, modal, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth musi być użyte wewnątrz AuthProvider')
  return ctx
}

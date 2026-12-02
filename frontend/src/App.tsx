import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import { AccessibilityDisplayProvider } from './context/AccessibilityDisplayProvider'
import { AuthProvider } from './context/AuthContext'
import { LanguageProvider } from './context/LanguageProvider'
import { AuthCallbackPage } from './pages/AuthCallbackPage'
import { HomePage } from './pages/HomePage'
import { LandingPage } from './pages/LandingPage'

// Scraper Lab to narzędzie zespołu — ładowane dopiero po wejściu na /lab
const ScraperLabPage = lazy(() =>
  import('./pages/ScraperLabPage').then((module) => ({ default: module.ScraperLabPage })),
)

function App() {
  return (
    <LanguageProvider>
      <AccessibilityDisplayProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/plan" element={<HomePage />} />
              <Route
                path="/lab"
                element={
                  <Suspense fallback={<p className="page">Ładuję Scraper Lab…</p>}>
                    <ScraperLabPage />
                  </Suspense>
                }
              />
              <Route path="/auth/callback" element={<AuthCallbackPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </AccessibilityDisplayProvider>
    </LanguageProvider>
  )
}

export default App

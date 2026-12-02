import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import { AccessibilityDisplayProvider } from './context/AccessibilityDisplayProvider'
import { AuthProvider } from './context/AuthContext'
import { LanguageProvider } from './context/LanguageProvider'
import { AuthCallbackPage } from './pages/AuthCallbackPage'
import { HomePage } from './pages/HomePage'
import { LandingPage } from './pages/LandingPage'

function App() {
  return (
    <LanguageProvider>
      <AccessibilityDisplayProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/plan" element={<HomePage />} />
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

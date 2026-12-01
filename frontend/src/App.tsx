import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import { AuthProvider } from './context/AuthContext'
import { AuthCallbackPage } from './pages/AuthCallbackPage'
import { HomePage } from './pages/HomePage'
import { EventsPage } from './pages/EventsPage'
import { AssistantPage } from './pages/AssistantPage'
import { MapPage } from './pages/MapPage'
import { ScraperLabPage } from './pages/ScraperLabPage'

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/wydarzenia" element={<EventsPage />} />
          <Route path="/asystent" element={<AssistantPage />} />
          <Route path="/mapa" element={<MapPage />} />
          <Route path="/lab" element={<ScraperLabPage />} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App

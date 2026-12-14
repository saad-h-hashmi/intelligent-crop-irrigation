import { lazy, Suspense } from 'react'
import { BrowserRouter, HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './lib/auth.jsx'
import AppLayout from './components/Layout.jsx'
import { Loading } from './components/ui.jsx'
import NotFound from './pages/NotFound.jsx'

const Landing = lazy(() => import('./pages/Landing.jsx'))
const Login = lazy(() => import('./pages/Login.jsx'))
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'))
const Fields = lazy(() => import('./pages/Fields.jsx'))
const FieldDetail = lazy(() => import('./pages/FieldDetail.jsx'))
const Irrigation = lazy(() => import('./pages/Irrigation.jsx'))
const Fertilizer = lazy(() => import('./pages/Fertilizer.jsx'))
const Weather = lazy(() => import('./pages/Weather.jsx'))
const Analytics = lazy(() => import('./pages/Analytics.jsx'))
const Alerts = lazy(() => import('./pages/Alerts.jsx'))
const Settings = lazy(() => import('./pages/Settings.jsx'))

// The demo preview is served as static files, so it uses #/ links that work without server rules.
const Router = import.meta.env.VITE_HASH_ROUTER === '1' ? HashRouter : BrowserRouter

function RequireAuth({ children }) {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <Loading className="justify-center pt-24" />
  if (status !== 'signedIn') return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return children
}

export default function App() {
  return (
    <Router>
      <Suspense fallback={<Loading className="justify-center pt-24" />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route
            path="/app"
            element={
              <RequireAuth>
                <AppLayout />
              </RequireAuth>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="fields" element={<Fields />} />
            <Route path="fields/:id" element={<FieldDetail />} />
            <Route path="irrigation" element={<Irrigation />} />
            <Route path="fertilizer" element={<Fertilizer />} />
            <Route path="weather" element={<Weather />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="alerts" element={<Alerts />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Router>
  )
}

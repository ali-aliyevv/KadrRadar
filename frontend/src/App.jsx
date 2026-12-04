/** Marşrutlar: login açıqdır, qalan səhifələr autentifikasiya tələb edir. */
import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { useAuth } from './context/AuthContext'
import Analytics from './pages/Analytics'
import Batch from './pages/Batch'
import Company from './pages/Company'
import DataCenter from './pages/DataCenter'
import Dashboard from './pages/Dashboard'
import Employees from './pages/Employees'
import HistoryPage from './pages/History'
import Login from './pages/Login'
import Models from './pages/Models'
import Predict from './pages/Predict'
import Segments from './pages/Segments'
import WhatIf from './pages/WhatIf'

function RequireAuth({ children }) {
  const { user } = useAuth()
  return user ? children : <Navigate to="/login" replace />
}

export default function App() {
  const { user } = useAuth()
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="employees" element={<Employees />} />
        <Route path="predict" element={<Predict />} />
        <Route path="whatif" element={<WhatIf />} />
        <Route path="batch" element={<Batch />} />
        <Route path="models" element={<Models />} />
        <Route path="segments" element={<Segments />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="data" element={<DataCenter />} />
        <Route path="company" element={<Company />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

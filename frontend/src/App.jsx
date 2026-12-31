import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import CheckEmail from './pages/authentication/CheckEmail'
import ForgotPassword from './pages/authentication/ForgotPassword'
import Login from './pages/authentication/Login'
import Register from './pages/authentication/Register'
import ResetPassword from './pages/authentication/ResetPassword'
import VerifyEmail from './pages/authentication/VerifyEmail'
import DashboardPage from './pages/DashboardPage'
import SetupStatusPage from './pages/SetupStatusPage'
import ProtectedRoute from './routes/ProtectedRoute'
import PublicOnlyRoute from './routes/PublicOnlyRoute'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<SetupStatusPage />} />

          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <Login />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/register"
            element={
              <PublicOnlyRoute>
                <Register />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/forgot-password"
            element={
              <PublicOnlyRoute>
                <ForgotPassword />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/check-email"
            element={
              <PublicOnlyRoute>
                <CheckEmail />
              </PublicOnlyRoute>
            }
          />

          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

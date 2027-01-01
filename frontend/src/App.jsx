import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import AccountPage from './pages/AccountPage'
import AdminPage from './pages/AdminPage'
import CheckEmail from './pages/authentication/CheckEmail'
import ForgotPassword from './pages/authentication/ForgotPassword'
import Login from './pages/authentication/Login'
import Register from './pages/authentication/Register'
import ResetPassword from './pages/authentication/ResetPassword'
import VerifyEmail from './pages/authentication/VerifyEmail'
import DashboardPage from './pages/DashboardPage'
import LandingPage from './pages/LandingPage'
import SetupStatusPage from './pages/SetupStatusPage'
import ProtectedRoute from './routes/ProtectedRoute'
import PublicOnlyRoute from './routes/PublicOnlyRoute'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/setup" element={<SetupStatusPage />} />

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
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/account"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <AccountPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminPage />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AccountPage from './pages/AccountPage'
import AdminAIUsagePage from './pages/admin/AdminAIUsagePage'
import AdminAuditLogsPage from './pages/admin/AdminAuditLogsPage'
import AdminExamDetailsPage from './pages/admin/AdminExamDetailsPage'
import AdminExamsPage from './pages/admin/AdminExamsPage'
import AdminImportsPage from './pages/admin/AdminImportsPage'
import AdminOverviewPage from './pages/admin/AdminOverviewPage'
import AdminQuestionBankPage from './pages/admin/AdminQuestionBankPage'
import AdminQuestionsPage from './pages/admin/AdminQuestionsPage'
import AdminSettingsPage from './pages/admin/AdminSettingsPage'
import AdminSubjectsPage from './pages/admin/AdminSubjectsPage'
import AdminSubscriptionsPage from './pages/admin/AdminSubscriptionsPage'
import AdminTopicsPage from './pages/admin/AdminTopicsPage'
import AdminUserDetailsPage from './pages/admin/AdminUserDetailsPage'
import AdminUsersPage from './pages/admin/AdminUsersPage'
import AdminPage from './pages/AdminPage'
import AIAnalysisPage from './pages/AIAnalysisPage'
import AIStudyPlanPage from './pages/AIStudyPlanPage'
import CheckEmail from './pages/authentication/CheckEmail'
import ForgotPassword from './pages/authentication/ForgotPassword'
import Login from './pages/authentication/Login'
import Register from './pages/authentication/Register'
import ResetPassword from './pages/authentication/ResetPassword'
import VerifyEmail from './pages/authentication/VerifyEmail'
import CheckoutPage from './pages/CheckoutPage'
import ComingSoonPage from './pages/ComingSoonPage'
import ExamAttemptPage from './pages/ExamAttemptPage'
import ExamDetailsPage from './pages/ExamDetailsPage'
import ExamHistoryPage from './pages/ExamHistoryPage'
import ExamPage from './pages/ExamPage'
import ExamResultPage from './pages/ExamResultPage'
import LandingPage from './pages/LandingPage'
import MistakeVaultItemPage from './pages/MistakeVaultItemPage'
import MistakeVaultPage from './pages/MistakeVaultPage'
import MistakeVaultPracticePage from './pages/MistakeVaultPracticePage'
import PastExamsPage from './pages/PastExamsPage'
import PlansPage from './pages/PlansPage'
import PracticePage from './pages/PracticePage'
import SetupStatusPage from './pages/SetupStatusPage'
import SubjectQuestionsPage from './pages/SubjectQuestionsPage'
import UpcomingExamsPage from './pages/UpcomingExamsPage'
import ProtectedRoute from './routes/ProtectedRoute'
import PublicOnlyRoute from './routes/PublicOnlyRoute'

function ScrollToTop() {
  const { pathname, search, hash } = useLocation()

  useEffect(() => {
    if (hash || typeof window === 'undefined') {
      return
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname, search, hash])

  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/plans" element={<PlansPage />} />
        <Route path="/setup" element={<SetupStatusPage />} />
        <Route path="/exams" element={<ExamPage />} />
        <Route path="/exams/upcoming" element={<UpcomingExamsPage />} />
        <Route path="/exams/past" element={<PastExamsPage />} />
        <Route path="/exams/:examSlug" element={<ExamDetailsPage />} />
        <Route
          path="/exam-attempts/:attemptId"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <ExamAttemptPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/exam-attempts/:attemptId/result"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <ExamResultPage />
            </ProtectedRoute>
          }
        />
        <Route path="/practice" element={<PracticePage />} />
        <Route path="/practice/subject/:subjectSlug" element={<SubjectQuestionsPage />} />
        <Route
          path="/results"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <ExamHistoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mistake-vault"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <MistakeVaultPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mistake-vault/practice"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <MistakeVaultPracticePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mistake-vault/:itemId"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <MistakeVaultItemPage />
            </ProtectedRoute>
          }
        />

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
          path="/ai-analysis"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <AIAnalysisPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ai-study-plan"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <AIStudyPlanPage />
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
          path="/checkout"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <CheckoutPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/checkout/:checkoutId"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <CheckoutPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/checkout/:checkoutId/payment"
          element={
            <ProtectedRoute allowedRoles={['student', 'admin']}>
              <CheckoutPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminOverviewPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/users"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminUsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/users/:userId"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminUserDetailsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/question-bank"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminQuestionBankPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/question-bank/subjects"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminSubjectsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/question-bank/topics"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminTopicsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/question-bank/questions"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminQuestionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/question-bank/imports"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminImportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/exams"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminExamsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/exams/:examId"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminExamDetailsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/subscriptions"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminSubscriptionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/ai-usage"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminAIUsagePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/settings"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/audit-logs"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminAuditLogsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/legacy"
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

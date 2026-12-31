import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import SetupStatusPage from './pages/SetupStatusPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<SetupStatusPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

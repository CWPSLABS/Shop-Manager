import { useEffect } from "react"
import { Navigate, Outlet, Route, Routes, useNavigate } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { Toaster } from "@/components/ui/sonner"
import { tokens } from "@/lib/api"
import AuthPage from "@/pages/AuthPage"
import ProductsPage from "@/pages/ProductsPage"
import { startSync } from "@/lib/sync"
import AppLayout from "@/components/AppLayout"
import SalesPage from "@/pages/SalesPage"
import HistoryPage from "@/pages/HistoryPage"
import CustomerPage from "@/pages/CustomerPage"
import DebtsPage from "@/pages/DebtsPage"
import ImportPage from "@/pages/ImportPage"
import ReportsPage from "@/pages/ReportsPage"
import MorePage from "@/pages/MorePage"
import StaffPage from "@/pages/StaffPage"
import ForgotPasswordPage from "@/pages/ForgotPasswordPage"
import ResetPasswordPage from "@/pages/ResetPasswordPage"
import GuidePage from "@/pages/GuidePage"



function RequireAuth() {
  return tokens.access ? <Outlet /> : <Navigate to="/login" replace />
}

function LogoutListener() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  useEffect(() => {
    const handler = () => {
      qc.clear()
      navigate("/login", { replace: true })
    }
    window.addEventListener("auth:logout", handler)
    return () => window.removeEventListener("auth:logout", handler)
  }, [navigate, qc])
  return null
}


export default function App() {
  useEffect(() => startSync(), [])
  
 return (
  <>
    <LogoutListener />
    <Routes>
      <Route path="/login" element={<AuthPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/guide" element={<GuidePage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<SalesPage />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/debts" element={<DebtsPage />} />
          <Route path="/debts/:id" element={<CustomerPage />} />
          <Route path="/products/import" element={<ImportPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/more" element={<MorePage />} />
          <Route path="/staff" element={<StaffPage />} /> 
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    <Toaster />
  </>
)
}
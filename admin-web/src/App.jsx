import { Navigate, Route, Routes } from "react-router-dom";
import { RequireAuth, RequireCompany, RequirePlatformAdmin } from "./components/ProtectedRoute.jsx";
import AppLayout from "./layout/AppLayout.jsx";
import ClientsPage from "./pages/ClientsPage.jsx";
import ClientDetailPage from "./pages/ClientDetailPage.jsx";
import PetServiceHubPage from "./pages/PetServiceHubPage.jsx";
import CompanySelectPage from "./pages/CompanySelectPage.jsx";
import CatalogPage from "./pages/CatalogPage.jsx";
import DashboardV2Page from "./pages/DashboardV2Page.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import PasswordRecoveryPage from "./pages/PasswordRecoveryPage.jsx";
import PetsPage from "./pages/PetsPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import EmployeesPage from "./pages/EmployeesPage.jsx";
import TimeClockPage from "./pages/TimeClockPage.jsx";
import PackagesPage from "./pages/PackagesPage.jsx";
import PdvPage from "./pages/PdvPage.jsx";
import PdvErrorBoundary from "./components/PdvErrorBoundary.jsx";
import StockPage from "./pages/StockPage.jsx";
import ConsultorioPage from "./pages/ConsultorioPage.jsx";
import BanhoTosaPage from "./pages/BanhoTosaPage.jsx";
import FinancePage from "./pages/FinancePage.jsx";
import FiscalPage from "./pages/FiscalPage.jsx";
import ReportsPage from "./pages/ReportsPage.jsx";
import OnboardingPage from "./pages/OnboardingPage.jsx";
import SubscriptionPage from "./pages/SubscriptionPage.jsx";
import PlatformAdminPage from "./pages/PlatformAdminPage.jsx";
import SecurityPage from "./pages/SecurityPage.jsx";
import SupportPage from "./pages/SupportPage.jsx";
import ActivationPage from "./pages/ActivationPage.jsx";
import MyAccountPage from "./pages/MyAccountPage.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/recuperar-senha" element={<PasswordRecoveryPage />} />
      <Route path="/comecar" element={<OnboardingPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<RequirePlatformAdmin />}>
          <Route path="/plataforma" element={<PlatformAdminPage />} />
        </Route>
        <Route path="/selecionar-empresa" element={<CompanySelectPage />} />
        <Route element={<RequireCompany />}>
          <Route element={<AppLayout />}>
            <Route index element={<DashboardV2Page />} />
            <Route path="minha-conta" element={<MyAccountPage />} />
            <Route path="primeiros-passos" element={<ActivationPage />} />
            <Route path="clientes" element={<ClientsPage />} />
            <Route path="clientes/:id" element={<ClientDetailPage />} />
            <Route path="clientes/:id/pets/:petId/:area" element={<PetServiceHubPage />} />
            <Route path="pets" element={<PetsPage />} />
            <Route path="catalogo" element={<CatalogPage />} />
            <Route path="pdv" element={<PdvErrorBoundary><PdvPage /></PdvErrorBoundary>} />
            <Route path="pdv/unificado/simulacao" element={<Navigate to="/pdv" replace />} />
            <Route path="estoque" element={<StockPage />} />
            <Route path="consultorio" element={<ConsultorioPage />} />
            <Route path="consultorio/atendimentos/:atendimentoId/:aba?" element={<ConsultorioPage />} />
            <Route path="banho-e-tosa" element={<BanhoTosaPage />} />
            <Route path="pacotes" element={<PackagesPage />} />
            <Route path="funcionarios" element={<EmployeesPage />} />
            <Route path="ponto" element={<TimeClockPage />} />
            <Route path="financeiro" element={<FinancePage />} />
            <Route path="fiscal" element={<FiscalPage />} />
            <Route path="relatorios" element={<ReportsPage />} />
            <Route path="assinatura" element={<SubscriptionPage />} />
            <Route path="suporte" element={<SupportPage />} />
            <Route path="configuracoes" element={<SettingsPage />} />
            <Route path="seguranca" element={<SecurityPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

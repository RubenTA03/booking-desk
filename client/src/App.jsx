// Routes. HashRouter (#/path) so the static build works on GitHub Pages without server rewrites.
import { HashRouter, Navigate, Route, Routes, useLocation, Link } from 'react-router-dom';
import { useApp } from './context/AppContext.jsx';
import { useI18n } from './i18n/index.jsx';
import Layout from './components/Layout.jsx';
import LandingPage from './pages/LandingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import FindPage from './pages/FindPage.jsx';
import ResourcesPage from './pages/ResourcesPage.jsx';
import CalendarPage from './pages/CalendarPage.jsx';
import MyBookingsPage from './pages/MyBookingsPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import AdminOverviewPage from './pages/admin/AdminOverviewPage.jsx';
import AdminUsersPage from './pages/admin/AdminUsersPage.jsx';
import AdminBookingsPage from './pages/admin/AdminBookingsPage.jsx';
import AdminResourcesPage from './pages/admin/AdminResourcesPage.jsx';
import AdminAuditPage from './pages/admin/AdminAuditPage.jsx';

/** Client-side guard: not logged in -> login page (and back here afterwards); the bare address goes to the
 * public front page instead. The server checks again on every call. */
function RequireAuth({ children }) {
  const { user } = useApp();
  const location = useLocation();
  if (!user && location.pathname === '/') return <Navigate to="/welcome" replace />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return children;
}

function RequireAdmin({ children }) {
  const { isAdmin } = useApp();
  const { t } = useI18n();
  if (!isAdmin) {
    return (
      <div className="state state-error page-message">
        <span className="state-icon" aria-hidden="true">⛔</span>
        <h1>{t('errors.forbiddenTitle')}</h1>
        <p className="muted">{t('errors.forbiddenText')}</p>
        <Link className="button button-primary" to="/">{t('errors.goHome')}</Link>
      </div>
    );
  }
  return children;
}

function GuestOnly({ children }) {
  const { user } = useApp();
  const location = useLocation();
  // after signing in, go back to the page that asked for it (for example a room picked on the front page)
  return user ? <Navigate to={location.state?.from || '/'} replace /> : children;
}

function NotFound() {
  const { t } = useI18n();
  return (
    <div className="state page-message">
      <span className="state-icon" aria-hidden="true">?</span>
      <h1>{t('errors.notFoundTitle')}</h1>
      <p className="muted">{t('errors.notFoundText')}</p>
      <Link className="button button-primary" to="/">{t('errors.goHome')}</Link>
    </div>
  );
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/welcome" element={<LandingPage />} />
        <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
        <Route element={<RequireAuth><Layout /></RequireAuth>}>
          <Route index element={<DashboardPage />} />
          <Route path="find" element={<FindPage />} />
          <Route path="resources" element={<ResourcesPage />} />
          <Route path="resources/:id" element={<CalendarPage />} />
          <Route path="bookings" element={<MyBookingsPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="admin" element={<RequireAdmin><AdminOverviewPage /></RequireAdmin>} />
          <Route path="admin/users" element={<RequireAdmin><AdminUsersPage /></RequireAdmin>} />
          <Route path="admin/bookings" element={<RequireAdmin><AdminBookingsPage /></RequireAdmin>} />
          <Route path="admin/resources" element={<RequireAdmin><AdminResourcesPage /></RequireAdmin>} />
          <Route path="admin/audit" element={<RequireAdmin><AdminAuditPage /></RequireAdmin>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

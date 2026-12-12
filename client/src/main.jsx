import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { connect } from './api/index.js';
import { AppProvider } from './context/AppContext.jsx';
import { I18nProvider, useI18n } from './i18n/index.jsx';
import { ToastProvider, useToast } from './components/Toasts.jsx';
import { ConfirmProvider } from './components/Modal.jsx';
import { useTheme } from './components/Layout.jsx';
import App from './App.jsx';
import './styles.css';

/** Picks the data store (real API or browser demo), restores the session, then shows the app. */
function Boot() {
  const { t } = useI18n();
  const toast = useToast();
  useTheme(); // apply the saved theme before the first paint of the app
  const [ready, setReady] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const api = await connect();
        const user = await api.me();
        setReady({ api, user });
        if (sessionStorage.getItem('bookingdesk.flash') === 'demoReset') {
          sessionStorage.removeItem('bookingdesk.flash');
          toast.success(t('app.demoResetDone'));
        }
      } catch {
        setFailed(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) {
    return (
      <div className="boot" role="alert">
        <p>{t('errors.generic')}</p>
        <button type="button" className="button" onClick={() => window.location.reload()}>{t('common.retry')}</button>
      </div>
    );
  }
  if (!ready) {
    return <div className="boot"><span className="spinner" aria-hidden="true" /><span>{t('app.loading')}</span></div>;
  }
  return (
    <AppProvider api={ready.api} initialUser={ready.user}>
      <App />
    </AppProvider>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <I18nProvider>
      <ToastProvider>
        <ConfirmProvider>
          <Boot />
        </ConfirmProvider>
      </ToastProvider>
    </I18nProvider>
  </StrictMode>,
);

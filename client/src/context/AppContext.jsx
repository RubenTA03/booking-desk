// Global state: the chosen api store and the logged-in user.
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const AppContext = createContext(null);

export function AppProvider({ api, initialUser, children }) {
  const [user, setUser] = useState(initialUser);
  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
    }
  }, [api]);
  const value = useMemo(() => ({ api, user, setUser, logout, isAdmin: user?.role === 'admin', demo: api.mode === 'local' }), [api, user, logout]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}

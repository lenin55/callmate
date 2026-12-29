import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useState, type ReactNode } from 'react';
import { Layout } from './components/Layout';
import { ToastProvider } from './components/Toast';
import { ApiError } from './lib/api';
import { AuthProvider, useAuth } from './lib/auth';
import { Audit } from './pages/Audit';
import { BusinessProfiles } from './pages/BusinessProfiles';
import { Callbacks } from './pages/Callbacks';
import { Calls } from './pages/Calls';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { Playbooks } from './pages/Playbooks';
import { Spam } from './pages/Spam';
import { Templates } from './pages/Templates';
import { Users } from './pages/Users';
import { Voices } from './pages/Voices';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Client errors (auth, validation, missing endpoint) won't fix themselves; only retry network/5xx once.
        retry: (count, e) => count < 1 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
        refetchOnWindowFocus: false,
      },
    },
  });
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const location = useLocation();
  if (!token) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Dashboard />} />
        <Route path="users" element={<Users />} />
        <Route path="calls" element={<Calls />} />
        <Route path="callbacks" element={<Callbacks />} />
        <Route path="businesses" element={<BusinessProfiles />} />
        <Route path="playbooks" element={<Playbooks />} />
        <Route path="spam" element={<Spam />} />
        <Route path="templates" element={<Templates />} />
        <Route path="voices" element={<Voices />} />
        <Route path="audit" element={<Audit />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App({ client }: { client?: QueryClient }) {
  const [qc] = useState(() => client ?? makeQueryClient());
  return (
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter><AppRoutes /></BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

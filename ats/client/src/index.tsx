import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ErrorBoundary } from 'react-error-boundary';

import RoutesComponent from './app.tsx';
import './index.css';
import { AuthProvider } from './lib/auth';
import { Toaster } from './components/ui/sonner';

const CLIENT_BASE_PATH = process.env.CLIENT_BASE_PATH || '/';

function ErrorFallback({ error }: { error: Error }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="max-w-md rounded-xl border border-rose-200 bg-white p-6 text-sm">
        <div className="mb-2 text-base font-semibold text-rose-600">页面出错了</div>
        <div className="text-muted-foreground">{error.message}</div>
        <button className="mt-4 rounded-md bg-primary px-3 py-1.5 text-xs text-white" onClick={() => window.location.reload()}>
          重新加载
        </button>
      </div>
    </div>
  );
}

const MainApp = () => (
  <BrowserRouter basename={CLIENT_BASE_PATH}>
    <AuthProvider>
      <ErrorBoundary fallbackRender={({ error }) => <ErrorFallback error={error as Error} />}>
        <RoutesComponent />
        <Toaster />
      </ErrorBoundary>
    </AuthProvider>
  </BrowserRouter>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MainApp />
  </StrictMode>,
);

import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ErrorBoundary, type FallbackProps } from 'react-error-boundary';
import { createPortal } from 'react-dom';

import RoutesComponent from './app.tsx';
import { AuthProvider } from './lib/auth';
import { Toaster } from '@/components/ui/sonner';
import './index.css';

const CLIENT_BASE_PATH = process.env.CLIENT_BASE_PATH || '/';

function ErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-cream px-4">
      <div className="w-full max-w-md space-y-3 rounded-xl border border-cream-border bg-white p-6 text-center shadow-sm">
        <p className="text-base font-semibold">页面出现了一点问题</p>
        <p className="break-words text-xs text-muted-foreground">
          {error instanceof Error ? error.message : '未知错误'}
        </p>
        <div className="flex justify-center gap-2 pt-1">
          <button
            type="button"
            className="h-11 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
            onClick={resetErrorBoundary}
          >
            重试
          </button>
          <button
            type="button"
            className="h-11 rounded-md border border-border px-4 text-sm font-medium"
            onClick={() => window.location.reload()}
          >
            刷新页面
          </button>
        </div>
      </div>
    </div>
  );
}

const MainApp = () => {
  return (
    <BrowserRouter basename={CLIENT_BASE_PATH}>
      <AuthProvider>
        <ErrorBoundary FallbackComponent={ErrorFallback}>
          <RoutesComponent />
          {createPortal(<Toaster richColors closeButton />, document.body)}
        </ErrorBoundary>
      </AuthProvider>
    </BrowserRouter>
  );
};

createRoot(document.getElementById('root')!).render(<MainApp />);

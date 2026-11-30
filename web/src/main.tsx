import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { registerOpenPdfOnWindowAndWebMcp } from './lib/agentApi';
import './index.css';

// Register window.openpdf headless Agent SDK + WebMCP (document.modelContext / navigator.modelContext) synchronously on boot
registerOpenPdfOnWindowAndWebMcp();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);

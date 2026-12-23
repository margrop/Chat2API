import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { installWebBridge } from './lib/webBridge'
import { WebAuthGate } from './components/WebAuthGate'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { ThemeProvider } from './components/ThemeProvider'
import './i18n'
import './index.css'

installWebBridge()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ThemeProvider>
        <WebAuthGate>
          <HashRouter>
            <App />
          </HashRouter>
        </WebAuthGate>
      </ThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>
)

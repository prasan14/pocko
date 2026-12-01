import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { registerSW } from 'virtual:pwa-register'
import '@fontsource-variable/manrope'
import './base.css'
import { PockoProvider } from './data/PockoProvider'
import { App } from './App'

const query = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
registerSW({ immediate: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={query}>
      <PockoProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </PockoProvider>
    </QueryClientProvider>
  </StrictMode>,
)

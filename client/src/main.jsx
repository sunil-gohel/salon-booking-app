import '@fontsource-variable/plus-jakarta-sans'
import './styles/index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { ToastProvider } from './components/Toast.jsx'
import { routes } from './routes.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <RouterProvider router={createBrowserRouter(routes)} />
    </ToastProvider>
  </StrictMode>,
)

import React from 'react'
import ReactDom from 'react-dom/client'
import App from './App'
import './index.css'

// App's default export already wraps itself in an ErrorBoundary.
ReactDom.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

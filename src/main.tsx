import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { IconContext } from '@phosphor-icons/react'
import App from './App'
import { bootNative } from './native'
import './styles.css'
import './nav/nav.css'
import './account/account.css'
import './workout/workout.css'
import './food/food.css'

void bootNative()

const nativeShell = Boolean(
  (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
)

if (import.meta.env.PROD && 'serviceWorker' in navigator && !nativeShell) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js')
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Bold strokes match the weight of the logo's chevrons */}
    <IconContext.Provider value={{ weight: 'bold' }}>
      <App />
    </IconContext.Provider>
  </StrictMode>,
)

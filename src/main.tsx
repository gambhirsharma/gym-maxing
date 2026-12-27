import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { IconContext } from '@phosphor-icons/react'
import App from './App'
import { bootNative } from './native'
import './styles.css'
import './nav/nav.css'

void bootNative()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Bold strokes match the weight of the logo's chevrons */}
    <IconContext.Provider value={{ weight: 'bold' }}>
      <App />
    </IconContext.Provider>
  </StrictMode>,
)

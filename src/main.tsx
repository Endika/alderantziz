import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserAudio } from './infrastructure/audio/browserAudio'
import App from './presentation/App'
import './presentation/i18n'
import './styles/index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App audio={new BrowserAudio()} />
  </StrictMode>,
)

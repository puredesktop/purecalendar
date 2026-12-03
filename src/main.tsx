import './heldInRoom'
import './compact-in-room.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { CalendarStyles } from './ui/styles'
import { applyMobileEmbedAttribute } from './lib/mobileLayout'

// Before the first paint, so an app embedded in PureMobile never flashes the desk's chrome.
applyMobileEmbedAttribute()

createRoot(document.getElementById('root')!).render(
  <>
    <CalendarStyles />
    <App />
  </>,
)

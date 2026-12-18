import { getCurrentWindow } from '@tauri-apps/api/window'
import { createRoot } from 'react-dom/client'
import { Capture } from './components/Capture'
import { Settings } from './components/Settings'
import './styles.css'

const isSettings = getCurrentWindow().label === 'settings'
const container = document.getElementById('root')
if (!container) throw new Error('root element not found')
createRoot(container).render(isSettings ? <Settings /> : <Capture />)

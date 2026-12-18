import { createRoot } from 'react-dom/client'
import { Options } from './options'
import './styles.css'

const container = document.getElementById('root')
if (!container) throw new Error('root element not found')
createRoot(container).render(<Options />)

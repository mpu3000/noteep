import { mount } from 'svelte'
import App from './App.svelte'
import { language, loadTexts } from './i18n.ts'
import './styles/tokens.css'
import './styles/base.css'

document.documentElement.lang = language
// Only over HTTPS or on localhost. Without it the app works too, but needs the server to start.
if (import.meta.env.PROD) navigator.serviceWorker?.register('/sw.js').catch(() => {})

void loadTexts().then(() => mount(App, { target: document.getElementById('app')! }))

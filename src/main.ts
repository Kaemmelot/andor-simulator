import { mount } from 'svelte';
import App from './App.svelte';
import { startPwa } from './pwa';
import './styles/app.css';

const target = document.getElementById('app');
if (!target) {
  throw new Error('missing #app mount point');
}

console.info(`app: started (${import.meta.env.MODE})`);
window.addEventListener('error', (event) =>
  console.error('app: uncaught error', event.error ?? event.message),
);
window.addEventListener('unhandledrejection', (event) =>
  console.error('app: unhandled rejection', event.reason),
);

startPwa();

export default mount(App, { target });

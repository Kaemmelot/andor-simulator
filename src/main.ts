import { mount } from 'svelte';
import App from './App.svelte';
import { startPwa } from './pwa';
import './styles/app.css';

const target = document.getElementById('app');
if (!target) {
  throw new Error('missing #app mount point');
}

startPwa();

export default mount(App, { target });

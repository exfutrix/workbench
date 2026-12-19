import { mount } from 'svelte';
import '../../styles/tokens.css';
import '../../styles/app.css';
import SidePanelApp from './SidePanelApp.svelte';

const target = document.getElementById('app');
if (target) {
  mount(SidePanelApp, { target });
}

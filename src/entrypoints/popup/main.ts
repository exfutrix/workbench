import { mount } from 'svelte';
import '../../styles/tokens.css';
import '../../styles/app.css';
import PopupApp from './PopupApp.svelte';

const target = document.getElementById('app');
if (target) {
  mount(PopupApp, { target });
}

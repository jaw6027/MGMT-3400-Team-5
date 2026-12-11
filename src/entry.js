import './style.css';
import './fitting.css';
import { initializeAccount, showAccountStartupError } from './account.js';

async function start() {
  if (__CND_DEMO__ || await initializeAccount()) await import('./main.js');
}

start().catch(showAccountStartupError);

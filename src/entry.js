import './style.css';
import './fitting.css';
import { initializeAccount, showAccountStartupError } from './account.js';

async function start() {
  if (__CND_DEMO__) {
    await import('./main.js');
    return;
  }
  const account = await initializeAccount();
  if (!account) return;
  await import('./main.js');
  if (account.user.role === 'employee') {
    document.querySelector('nav').insertAdjacentHTML('beforeend',
      '<a class="nav-link" href="./referral-tracker/index.html" target="_blank" rel="noopener">Referrals</a>');
  }
}

start().catch(showAccountStartupError);

import './style.css';
import './fitting.css';
import './offline.css';
import { initializeAccount, showAccountStartupError } from './account.js';
import { demoCustomers, offlineStaffPassword } from './offline-seed.js';
import { createOfflineTransport } from './offline-store.js';
import { initializeOfflineReferrals } from './offline-referrals.js';

function labelOfflineDemo() {
  const notice = document.getElementById('demo-notice');
  notice.textContent = 'Offline classroom demo · Fictional accounts';
  notice.hidden = false;
  document.getElementById('demo-footer').textContent = 'Practice records stay in this browser';

  const intro = document.querySelector('.account-intro');
  intro.querySelector('h1').textContent = 'CraftNDetail offline demo';
  intro.querySelector('p').textContent = 'Sign in with a fictional account to try fittings, orders, and wardrobe. Your practice records stay in this browser.';
  intro.insertAdjacentHTML('beforeend', `
    <details class="offline-customer-logins">
      <summary>View demo customer logins</summary>
      <p>Customers 1–5 include sample records. Customers 6–10 start empty.</p>
      <table aria-label="Demo customer logins">
        <thead><tr><th scope="col">Customer</th><th scope="col">Email</th><th scope="col">Password</th></tr></thead>
        <tbody>${demoCustomers.map((customer, index) => `
          <tr><th scope="row">${index + 1}. ${customer.name}</th>
            <td><code>${customer.email}</code></td><td><code>${customer.password}</code></td></tr>`).join('')}
        </tbody>
      </table>
    </details>
    <p class="offline-employee-login">Shared demo password <code>${offlineStaffPassword}</code></p>
  `);
}

async function start() {
  labelOfflineDemo();
  const account = await initializeAccount({ request: createOfflineTransport(), offline: true });
  if (!account) return;
  await import('./main.js');
  if (account.user.role === 'employee') initializeOfflineReferrals(__CND_OFFLINE_REFERRALS__);
}

start().catch(showAccountStartupError);

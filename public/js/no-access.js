import { pageData } from './lib.js';
const d = pageData();
if (d.email) document.getElementById('who').textContent = `You’re signed in as ${d.email}, but this account doesn’t have access here yet.`;
else document.getElementById('who').textContent = 'Please sign in again to continue.';

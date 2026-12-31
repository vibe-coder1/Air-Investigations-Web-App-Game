import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { createUserWithEmailAndPassword, getAuth, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getDatabase } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js';

const configResponse = await fetch('./firebase-config.json', { cache: 'no-store' });
if (!configResponse.ok) throw new Error('Could not load firebase-config.json.');
const firebaseConfig = await configResponse.json();
const missing = ['apiKey', 'authDomain', 'projectId', 'appId']
  .some((key) => !firebaseConfig[key] || firebaseConfig[key].startsWith('YOUR_'));
if (missing) throw new Error('Add your Firebase web app values to firebase-config.json first.');

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
const databaseUrl = firebaseConfig.databaseURL;
export const database = databaseUrl && !databaseUrl.startsWith('YOUR_')
  ? getDatabase(app, databaseUrl)
  : null;
export { createUserWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut };

try {
  const client = await import('./firebase-client.js');
  const auth = client.auth;
  const database = client.database;
  const authSdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js');
  const dbSdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js');
  const fnSdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-functions.js');
  const functions = fnSdk.getFunctions(auth.app, 'us-central1');
  const claimAccess = fnSdk.httpsCallable(functions, 'claimCaseAccess');
  const createPin = fnSdk.httpsCallable(functions, 'createCollaborationPin');
  const redeemPin = fnSdk.httpsCallable(functions, 'redeemCollaborationPin');
  const status = document.querySelector('#syncStatus');
  const emailLabel = document.querySelector('#accountEmail');
  const signOutButton = document.querySelector('#signOut');
  const accessGate = document.querySelector('#accessGate');
  const tabs = document.querySelector('.tabs');
  const views = [...document.querySelectorAll('.view')];
  let listenersStarted = false;
  let authenticatedUser = null;

  function setStatus(text, offline = false) {
    status.textContent = text;
    status.classList.toggle('offline', offline);
  }

  function setAccess(member) {
    accessGate.hidden = member;
    tabs.hidden = !member;
    views.forEach((view) => { view.hidden = !member; });
    if (member) {
      document.querySelector('#evidenceView').hidden = false;
      if (!listenersStarted) startSharedBoard();
    }
  }

  function showMessage(id, text, ok = false) {
    const el = document.querySelector(id);
    el.textContent = text;
    el.style.color = ok ? '#18836e' : '';
  }

  function startSharedBoard() {
    if (listenersStarted || !database) return;
    listenersStarted = true;
    const base = 'caseCollaboration/cases/fi143';
    const pinsRef = dbSdk.ref(database, `${base}/pins`);
    const connectionsRef = dbSdk.ref(database, `${base}/connections`);
    dbSdk.onValue(pinsRef, (snapshot) => {
      const values = snapshot.val() || {};
      const ids = Object.entries(values).filter(([, value]) => value === true).map(([id]) => id);
      window.applySharedBoard(ids, window.sharedConnections || []);
    }, () => setStatus('SYNC ISSUE', true));
    dbSdk.onValue(connectionsRef, (snapshot) => {
      const values = snapshot.val() || {};
      window.sharedConnections = Object.entries(values).map(([id, item]) => ({ id, ...item }));
      window.applySharedBoard(window.currentPinnedIds(), window.sharedConnections);
    }, () => setStatus('SYNC ISSUE', true));

    window.addEventListener('case-pin', async (event) => {
      try { await dbSdk.set(dbSdk.ref(database, `${base}/pins/${event.detail.id}`), true); }
      catch { setStatus('SYNC ISSUE', true); }
    });
    window.addEventListener('case-unpin', async (event) => {
      try { await dbSdk.remove(dbSdk.ref(database, `${base}/pins/${event.detail.id}`)); }
      catch { setStatus('SYNC ISSUE', true); }
    });
    window.addEventListener('case-link', async (event) => {
      try {
        const { a, b, note } = event.detail;
        await dbSdk.push(connectionsRef, { a, b, note, createdBy: authenticatedUser.email || authenticatedUser.uid, createdAt: Date.now() });
      } catch { setStatus('SYNC ISSUE', true); }
    });
    window.addEventListener('case-unlink', async (event) => {
      if (event.detail.id.startsWith('local-')) return;
      try { await dbSdk.remove(dbSdk.ref(database, `${base}/connections/${event.detail.id}`)); }
      catch { setStatus('SYNC ISSUE', true); }
    });
  }

  document.querySelector('#gateForm').onsubmit = async (event) => {
    event.preventDefault();
    const pin = document.querySelector('#gatePin').value.trim();
    try {
      await redeemPin({ pin });
      document.querySelector('#gatePin').value = '';
      showMessage('#gateMessage', 'PIN accepted. Opening the shared case…', true);
      setAccess(true);
      setStatus('LIVE COLLABORATION');
    } catch (error) {
      showMessage('#gateMessage', error.message || 'That PIN could not be redeemed.');
    }
  };

  document.querySelector('#createPin').onclick = async () => {
    const button = document.querySelector('#createPin');
    button.disabled = true;
    try {
      const result = await createPin();
      document.querySelector('#pinValue').textContent = result.data.pin;
      document.querySelector('#pinExpiry').textContent = `Expires ${new Date(result.data.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · single use`;
      document.querySelector('#pinResult').hidden = false;
      showMessage('#createMessage', 'Copy this PIN and share it with your collaborator.', true);
    } catch (error) {
      showMessage('#createMessage', error.message || 'Could not create a PIN.');
    } finally { button.disabled = false; }
  };
  document.querySelector('#copyPin').onclick = async () => {
    try {
      await navigator.clipboard.writeText(document.querySelector('#pinValue').textContent);
      showMessage('#createMessage', 'PIN copied. Share it with your collaborator.', true);
    } catch { showMessage('#createMessage', 'Select and copy the PIN shown above.'); }
  };
  document.querySelector('#redeemForm').onsubmit = async (event) => {
    event.preventDefault();
    const pin = document.querySelector('#redeemPin').value.trim();
    try {
      await redeemPin({ pin });
      document.querySelector('#redeemPin').value = '';
      showMessage('#redeemMessage', 'PIN accepted. You joined the shared case.', true);
      setStatus('LIVE COLLABORATION');
    } catch (error) {
      showMessage('#redeemMessage', error.message || 'That PIN could not be redeemed.');
    }
  };
  document.querySelector('#signOut').onclick = async () => {
    try { await authSdk.signOut(auth); }
    catch { setStatus('SIGN OUT FAILED', true); }
  };

  authSdk.onAuthStateChanged(auth, async (user) => {
    if (!user) {
      location.replace(`sign-in.html?next=${encodeURIComponent('case.html')}`);
      return;
    }
    authenticatedUser = user;
    emailLabel.textContent = user.displayName || user.email || 'Investigator';
    if (!database) {
      setStatus('DATABASE URL NEEDED', true);
      setAccess(false);
      showMessage('#gateMessage', 'Add the Realtime Database URL to firebase-config.json to use the case PIN and shared board.');
      return;
    }
    try {
      const result = await claimAccess();
      if (result.data.member) {
        setAccess(true);
        setStatus('LIVE COLLABORATION');
      } else {
        setAccess(false);
        setStatus('PIN REQUIRED');
      }
    } catch (error) {
      setAccess(false);
      setStatus('ACCESS CHECK FAILED', true);
      showMessage('#gateMessage', error.message || 'Could not check your case access.');
    }
  });
} catch (error) {
  const status = document.querySelector('#syncStatus');
  const emailLabel = document.querySelector('#accountEmail');
  const signInButton = document.querySelector('#signOut');
  status.textContent = 'SETUP REQUIRED';
  status.classList.add('offline');
  emailLabel.textContent = error.message.includes('firebase-config')
    ? 'Add Firebase project values'
    : 'Start the app from a web server';
  signInButton.textContent = 'SIGN IN';
  signInButton.onclick = () => location.assign('sign-in.html?next=case.html');
}

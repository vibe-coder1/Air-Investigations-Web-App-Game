const account = document.querySelector('#archiveAccount');

try {
  const { auth, onAuthStateChanged } = await import('./firebase-client.js');
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      account.innerHTML = '<a class="archive-signin" href="sign-in.html">SIGN IN</a>';
      return;
    }

    const name = user.displayName || user.email || 'Investigator';
    const initials = (user.displayName || user.email || 'I')
      .split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');
    const link = document.createElement('a');
    link.className = 'archive-profile';
    link.href = 'profile.html';
    link.setAttribute('aria-label', `View profile for ${name}`);
    const avatar = document.createElement('span');
    avatar.className = 'archive-avatar';
    avatar.textContent = initials;
    const label = document.createElement('span');
    label.className = 'account-name';
    label.textContent = name;
    link.append(avatar, label);
    account.replaceChildren(link);
  });
} catch {
  account.innerHTML = '<a class="archive-signin" href="sign-in.html">SIGN IN</a>';
}

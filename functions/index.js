const { randomInt, createHmac } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const { defineSecret } = require('firebase-functions/params');
const { onCall, HttpsError } = require('firebase-functions/v2/https');

initializeApp();
const pinPepper = defineSecret('PIN_PEPPER');
const caseRef = () => getDatabase().ref('caseCollaboration/cases/fi143');
const memberRef = (uid) => caseRef().child(`members/${uid}`);
const pinDigest = (pin) => createHmac('sha256', pinPepper.value()).update(pin).digest('hex');
const accountInfo = (auth) => ({
  email: auth.token.email || '',
  displayName: auth.token.name || '',
  joinedAt: Date.now()
});

exports.claimCaseAccess = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to open this case.');
  const uid = request.auth.uid;
  const ref = caseRef().child('members');
  const result = await ref.transaction((current) => {
    const members = current || {};
    if (members[uid]) return;
    if (Object.keys(members).length) return;
    return { ...members, [uid]: { ...accountInfo(request.auth), role: 'owner' } };
  }, undefined, false);
  const isMember = result.snapshot.child(uid).exists();
  return { member: isMember, owner: isMember && result.snapshot.child(uid).child('role').val() === 'owner' };
});

exports.createCollaborationPin = onCall({ secrets: [pinPepper] }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to create a PIN.');
  if (!(await memberRef(request.auth.uid).get()).exists()) {
    throw new HttpsError('permission-denied', 'Join this case before inviting a collaborator.');
  }

  const now = Date.now();
  const throttleRef = caseRef().child(`pinRequests/${request.auth.uid}`);
  const throttle = await throttleRef.transaction((lastCreated) => {
    if (lastCreated && now - lastCreated < 20_000) return;
    return now;
  }, undefined, false);
  if (!throttle.committed) throw new HttpsError('resource-exhausted', 'Wait a few seconds before creating another PIN.');

  const pin = String(randomInt(10_000_000, 100_000_000));
  const expiresAt = now + 15 * 60 * 1000;
  const pinRef = caseRef().child(`invites/${pinDigest(pin)}`);
  const created = await pinRef.transaction((current) => current || {
    createdBy: request.auth.uid,
    createdAt: now,
    expiresAt,
    redeemedBy: null,
    redeemedAt: null
  }, undefined, false);
  if (!created.committed) throw new HttpsError('aborted', 'Could not create a unique PIN. Please try again.');
  return { pin, expiresAt };
});

exports.redeemCollaborationPin = onCall({ secrets: [pinPepper] }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to redeem a PIN.');
  const pin = String(request.data?.pin || '').replace(/\s/g, '');
  if (!/^\d{8}$/.test(pin)) throw new HttpsError('invalid-argument', 'Enter the 8-digit PIN.');

  const uid = request.auth.uid;
  const now = Date.now();
  const digest = pinDigest(pin);
  const result = await caseRef().transaction((current) => {
    if (!current) return;
    const members = current.members || {};
    if (members[uid]) return current;
    const invite = current.invites?.[digest];
    if (!invite || invite.redeemedBy || invite.expiresAt < now) return;
    return {
      ...current,
      members: { ...members, [uid]: { ...accountInfo(request.auth), role: 'member' } },
      invites: {
        ...current.invites,
        [digest]: { ...invite, redeemedBy: uid, redeemedAt: now }
      }
    };
  }, undefined, false);

  if (!result.committed) throw new HttpsError('permission-denied', 'That PIN is invalid, expired, or already used.');
  if (!result.snapshot.child('members').child(uid).exists()) {
    throw new HttpsError('permission-denied', 'That PIN is invalid, expired, or already used.');
  }
  return { member: true };
});

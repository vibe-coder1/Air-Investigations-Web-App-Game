# Flight Investigators · Firebase setup

The app uses Firebase Authentication for email/password accounts, Realtime Database for shared case boards, and callable Cloud Functions to issue and redeem one-time collaboration PINs. New accounts can view their profile. The first signed-in user to open FI-143 becomes its initial case member; additional signed-in users need a one-time PIN from a member.

## Connect Firebase

1. Create a Firebase project and register a Web app.
2. In **Authentication → Sign-in method**, enable **Email/Password**.
3. Create a **Realtime Database**. Copy its exact `databaseURL` and the Web app config values into `firebase-config.json`.
4. Install the Firebase CLI, select your project, and deploy the database rules and Hosting config:

   ```sh
   firebase use YOUR_PROJECT_ID
   firebase deploy --only database,hosting
   ```

5. Set a server-only pepper for PIN hashing, then deploy the callable functions:

   ```sh
   firebase functions:secrets:set PIN_PEPPER
   firebase deploy --only functions
   ```

   Enter a long random value when prompted. Keep it private. Cloud Functions deployment may require the Firebase project to use the Blaze billing plan.

6. Open the deployed site over HTTPS. The Firebase modules and config fetch do not work reliably from a `file://` page.

## Collaboration behavior

- PINs contain 8 digits, expire after 15 minutes, and can be redeemed once.
- A member creates a PIN and shares it with another signed-in user. The receiver enters it on the **Collaborate** tab.
- Only case members can read or change the shared FI-143 board. PIN records are inaccessible directly from the client; callable functions validate redemption and membership.
- The initial member is assigned by the first successful case-access claim. After that, access is invitation-only.

The Firebase web config is client-side project identification, not an authorization secret. Keep the Realtime Database rules and PIN pepper in place; do not enable public database access.

# Family Vault

Family Vault is a mobile-first installable web app for Salman and Ruth to manage shared logins, identity details, finance PINs, secure notes, and encrypted document scans.

## Security model

- Item payloads and document chunks are encrypted in the browser with AES-256-GCM and a fresh random 96-bit IV before Firestore writes.
- Unlocked devices subscribe to Firestore item updates so encrypted changes from Salman or Ruth appear after decryption in memory.
- A random vault data-encryption key is wrapped independently by a master password and a six-digit shared PIN. PBKDF2-SHA-256 uses 600,000 iterations and a random 16-byte salt for each wrapper.
- The unwrapped key stays in React memory while unlocked. The app locks after two minutes without interaction, when the page becomes hidden, or immediately from **Lock now**.
- Item names, categories, owners, identity fields, and attachment metadata live inside the encrypted item payload. Firebase necessarily sees account identifiers, document paths, and record timestamps.
- Device biometrics use WebAuthn platform credentials and the authenticator PRF extension, when supported, to wrap the vault key in device-local IndexedDB. This is not Firebase MFA and does not sync biometric credentials. Use the shared PIN or master password on devices without PRF support.
- Device labels and public credential identifiers are indexed in Firestore for the security view; biometric key material stays on the device. Removing an index blocks biometric unlock through this app on the removed device once it reconnects.
- Passwords, PINs, and IDs copied from item details are cleared from the clipboard after 30 seconds when clipboard read access is available.
- The service worker caches the app shell only. Vault operations require a Firebase network connection; sensitive vault records are not placed in a service-worker cache.

There is no password-reset or recovery mechanism. Keep the master password safe and maintain access to the family Firebase account. Losing both the master password and shared PIN means the encrypted vault cannot be recovered.

## Local setup

Requirements: Node.js 20.19+ or 22.12+ and npm.

```sh
npm install
Copy-Item .env.example .env
```

Fill in the six `VITE_FIREBASE_*` values in `.env`, then run:

```sh
npm run dev
```

If Firebase settings are missing, the app displays a setup guide instead of initializing Firebase or crashing.

### Firebase configuration

1. Create a Firebase project and register a Web app.
2. Enable **Authentication → Email/Password**.
3. Create a Cloud Firestore database.
4. Copy the Web app config values to `.env`. These client values identify the Firebase project; they are not service-account secrets.
5. Publish the included Firestore rules:

   ```sh
   firebase deploy --only firestore:rules
   ```

   Or copy `firestore.rules` into the Firebase Console rules editor and publish.
6. Create one shared Firebase email/password account for the family. Once signed in, create the master password and PIN. Register biometrics separately on each supported device.

`firestore.rules` limits all user documents and subcollections to the authenticated user whose UID matches the `/users/{userId}` path. Do not loosen these rules for client convenience. Never put service-account credentials in this frontend project.

## Install as a PWA

Deploy the production build on HTTPS (or use localhost for development):

```sh
npm run build
npm run preview
```

- **Android / Chrome:** open the HTTPS site, then choose **Install app** or **Add to Home screen**.
- **iPhone / iPad:** open the site in Safari, tap **Share**, then **Add to Home Screen**. Biometric unlock depends on iOS Safari support for WebAuthn PRF; the PIN and master password remain available as fallbacks.
- **Desktop:** use the install icon in the browser address bar or the browser's **Install Family Vault** menu.

WebAuthn biometrics require HTTPS and a platform authenticator that supports the PRF extension. A browser without that support can still use the shared PIN and master password.

## Verification

```sh
npm run build
npx tsc --noEmit
```

## Data layout

- `/users/{uid}/vault/main` contains salts and the two encrypted wrappers for the data key.
- `/users/{uid}/devices/{credentialId}` contains public device-registration metadata only.
- `/users/{uid}/items/{itemId}` contains one encrypted JSON payload.
- Item `history` and encrypted attachment chunks are stored in item subcollections. Attachment chunks are kept below Firestore's per-document size limit.

Firebase Auth and Firestore require a network connection. The app shell can load offline, but it does not persist decrypted vault data for offline browsing.

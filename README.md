# Family Vault

Family Vault is a mobile-first installable web app for Salman and Ruth to manage shared logins, identity details, finance PINs, secure notes, and encrypted document scans.

## Security model

- Item payloads and document chunks are encrypted in the browser with AES-256-GCM and a fresh random 96-bit IV before Firestore writes.
- Unlocked devices subscribe to Firestore item updates so encrypted changes from Salman or Ruth appear after decryption in memory.
- A random vault data-encryption key is wrapped independently by a master password and a six-digit shared PIN. PBKDF2-SHA-256 uses 600,000 iterations and a random 16-byte salt for each wrapper.
- The unwrapped key stays in React memory while unlocked. The app locks after two minutes without interaction, when the page becomes hidden, or immediately from **Lock now**.
- Item names, categories, owners, identity fields, and attachment metadata live inside the encrypted item payload. Firebase necessarily sees account identifiers, document paths, and record timestamps.
- Device biometrics use discoverable WebAuthn platform credentials and the authenticator PRF extension to wrap the vault key in device-local IndexedDB. Platform-authenticator availability controls whether registration is offered; if the authenticator does not return a PRF secret, registration cannot securely protect the key and the shared PIN or master password remains available. This is not Firebase MFA and does not sync biometric credentials.
- Device labels and public credential identifiers are indexed in Firestore for the security view; biometric key material stays on the device. Removing an index blocks biometric unlock through this app on the removed device once it reconnects.
- **Security → Export Encrypted Backup** downloads a versioned JSON file with vault ciphertext, encrypted item history, and attachment chunks. It includes the master-password-wrapped data key but deliberately excludes the six-digit-PIN wrapper to prevent offline PIN guessing. Keep the master password with the backup; importing backups is not currently supported in the app.
- Passwords, PINs, and IDs copied from item details are cleared from the clipboard after 30 seconds when clipboard read access is available.
- Optional Base32 TOTP secrets are encrypted as part of login items; six-digit RFC 6238 codes are generated locally with a 30-second period.
- The service worker caches the app shell only. Vault operations require a Firebase network connection; sensitive vault records are not placed in a service-worker cache.

There is no password-reset or recovery mechanism. Keep the master password safe and maintain access to the family Firebase account. Losing both the master password and shared PIN means the encrypted vault cannot be recovered.

## Vault conveniences

- Choose a dark, light, or system-matched theme; the preference is stored on the current device.
- Favorite items appear in a pinned section and stay encrypted with the rest of each item.
- Login passwords and finance PINs older than 90 days show a rotation reminder. Updating them saves the previous encrypted item version to history.
- Login details can display and copy a live TOTP code when a Base32 secret is saved.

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
- **iPhone / iPad:** open the site in Safari, tap **Share**, then **Add to Home Screen**. When Safari reports an available platform authenticator, the Security view offers registration; biometric DEK protection still requires WebAuthn PRF support. The PIN and master password remain available as fallbacks.
- **Desktop:** use the install icon in the browser address bar or the browser's **Install Family Vault** menu.

WebAuthn biometrics require HTTPS, an available platform authenticator, and PRF support to securely wrap the local vault key. A browser without those capabilities can still use the shared PIN and master password.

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

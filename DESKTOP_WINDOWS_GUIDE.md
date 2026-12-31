# DukaanAI — Windows Desktop Application Guide

This guide explains how to build, run, test, and distribute **DukaanAI** as a native Windows 64-bit desktop application using Electron and persistent local SQLite storage.

---

## What Is Included

- **Native Windows Window**: Launches directly from the Desktop or Start Menu with standard minimize, maximize, and close controls—no CMD window, no manual `localhost`, and no external browser needed.
- **Persistent SQLite Offline Database**: Stores products, sales, invoices, refunds, settings, and pending sync queue at:
  `%APPDATA%\DukaanAI\dukaanai.sqlite`
  Uses WAL mode + `PRAGMA synchronous = FULL` so completed sales survive app restarts and unexpected power loss.
- **Safe Local Loopback Host**: Serves the compiled app and `/api/staff/*` endpoints on `127.0.0.1` with an ephemeral port inside Electron. No private keys or Firebase service-account credentials are bundled in the desktop app.
- **Automatic Online Sync**: Detects internet connectivity, synchronizes queued transactions to Firebase Firestore, prevents duplicates, and preserves unsynchronized sales.
- **Windows 64-bit Installer (NSIS)**: `DukaanAI-Setup-1.0.0.exe` with custom icon (`build/icon.ico`), Desktop & Start Menu shortcuts, and `deleteAppDataOnUninstall: false` so updates and reinstalls never wipe local shop data.

---

## Prerequisites

1. **Windows 10 / 11 (64-bit)**
2. **Node.js 22 LTS** (https://nodejs.org/)
3. **Firebase Authorized Domain setup (Required once for Google Sign-In)**
   - Open Firebase Console → project `plexiform-composition-4tpdm`
   - Go to **Authentication → Settings → Authorized domains**
   - Click **Add domain** and add:
     - `127.0.0.1`
     - `localhost` (only needed when testing `desktop:dev`)

---

## Exact Commands to Build the Windows Installer

Open PowerShell or Terminal inside the project folder:

```bash
# 1. Install dependencies
npm install

# 2. Run automated tests (SQLite persistence, offline sync, bilingual UI)
npx tsx --test electron/sqliteStore.test.ts src/utils/offlineSync.test.ts src/i18n/i18n.test.ts

# 3. Build web renderer + Electron main/preload scripts
npm run desktop:build

# 4. Generate the Windows 64-bit installer (.exe)
npm run desktop:pack:win
```

Output installer location:

```text
release\DukaanAI-Setup-1.0.0.exe
```

> **Note:** To build without attempting to publish auto-update releases, run:
> `npx electron-builder --win nsis --x64 --publish never`

---

## Testing Desktop Launch Locally (Before Packaging)

```bash
npm run desktop:build
npm run desktop:dev
```

---

## Cloud Build via GitHub Actions (No Windows PC Required)

A ready-to-use workflow is included at `.github/workflows/build-windows.yml`.

1. Push this repository to GitHub.
2. Open the **Actions** tab → select **Build DukaanAI Windows Installer** → click **Run workflow**.
3. Wait for the `windows-latest` job to complete.
4. Download the **DukaanAI-Windows-x64-Installer** artifact (`DukaanAI-Setup-1.0.0.exe`).

---

## Verification Checklist on Windows

1. **Desktop Install & Launch**: Run `DukaanAI-Setup-1.0.0.exe`, finish setup, and launch **DukaanAI** from the Desktop shortcut. Confirm native window controls (minimize, maximize, close) work and no CMD window opens.
2. **Offline Billing**: Disconnect Wi-Fi/Ethernet, open Counter POS, scan/search products, and complete a sale. Confirm status shows **Offline** with the unsynchronized count incremented.
3. **App Restart Persistence**: Close DukaanAI completely while still offline, reopen it from the Desktop shortcut, and verify the offline sale, invoice, and pending sync count are still present from `%APPDATA%\DukaanAI\dukaanai.sqlite`.
4. **Online Synchronization**: Reconnect internet. Confirm status transitions **Offline → Syncing → Online · Synced** and verify the transaction appears in Firebase / on a second laptop logged into the same shop without duplicates.
5. **Multi-Device & Auth Security**: Sign in as Owner on Laptop A and as Employee on Laptop B; verify employee permissions stay restricted and each shop's data stays isolated.

---

## Safe Application Updates

1. Update the `publish:` section in `electron-builder.yml` with your real GitHub `owner` and `repo`.
2. Optionally install `electron-updater`:
   ```bash
   npm install electron-updater
   ```
3. Bump `"version"` in `package.json`, push a git tag (e.g., `v1.0.1`), and publish the release files (`DukaanAI-Setup-1.0.1.exe`, `*.blockmap`, `latest.yml`).
4. Local shop data in `%APPDATA%\DukaanAI\dukaanai.sqlite` is preserved across updates.

---

## Notes About AI Assistant Features

Never bundle private server keys (such as `GEMINI_API_KEY` or Firebase service-account JSON files) inside the Windows `.exe`. The desktop app works fully offline and online with Firebase without any private keys. Server-side AI features should remain hosted on your secure backend server.

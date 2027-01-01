# DukaanAI — Offline-Only Windows Desktop Application Guide

This guide explains how to build, run, test, and distribute **DukaanAI** as a **100% offline, encrypted Windows 64-bit desktop application** using Electron and local SQLite storage.

---

## Security & Offline-Only Architecture

- **Zero Internet / Zero Cloud Dependencies**: No Firebase, no Google Sign-In/OAuth, no cloud databases, no external fonts or scripts, and no outbound network requests (all outbound HTTP/HTTPS calls are blocked at the Electron session level except local loopback `127.0.0.1`).
- **Local Authentication (Argon2id)**: Built-in Owner, Manager, and Employee username/password accounts hashed with RFC 9106 **Argon2id**, persistent brute-force login attempt limits and escalating temporary lockouts, secure password changes, and automatic idle + absolute session expiration.
- **Backend-Enforced RBAC**: Permissions for Owner, Manager, and Employee are enforced inside the local API backend — only the Owner can manage accounts, permissions, security policy, encrypted backups, and audit logs.
- **Encrypted SQLite at Rest**: Business records, customer/employee PII, and audit details are encrypted with **AES-256-GCM** inside:
  `%APPDATA%\DukaanAI\dukaanai.sqlite`
  Keys are generated randomly on first launch and sealed via **Windows DPAPI / OS Credential Manager** (`safeStorage`) — never hardcoded.
- **Encrypted Offline Backups (`.dkbak`)**: Manual and scheduled automatic local backups encrypted with **Argon2id + AES-256-GCM + SHA-256** integrity checksums. Wrong passphrases or tampered files are rejected, and restoring automatically creates a pre-restore safety snapshot.
- **Tamper-Evident Audit Log**: Append-only SHA-256 hash-chained log tracking logins, lockouts, account/permission edits, password changes, critical sales/refunds, and backup/restore operations.
- **Electron Hardening**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict offline CSP, DevTools disabled in packaged builds, navigation/popup blocking, and OS-dialog-gated filesystem IPC.

---

## Exact Commands to Build the Windows Installer

Open PowerShell or Terminal inside the project folder on **Windows 10/11 (64-bit)** with **Node.js 22 LTS**:

```bash
# 1. Install dependencies
npm install

# 2. Run automated security, SQLite, auth, and bilingual tests
npx tsx --test electron/localAi.test.ts electron/securityCore.test.ts electron/sqliteStore.test.ts src/utils/localAuth.test.ts src/utils/offlineSync.test.ts src/i18n/i18n.test.ts

# 3. Build web renderer + Electron main/preload scripts
npm run desktop:build

# 4. Generate the Windows 64-bit installer (.exe)
npm run desktop:pack:win
```

Output installer location:

```text
release\DukaanAI-Setup-1.0.0.exe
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

1. **Offline Install & Launch**: Disconnect Wi-Fi/Ethernet, run `DukaanAI-Setup-1.0.0.exe`, and launch **DukaanAI** from the Desktop shortcut. Confirm native window controls (minimize, maximize, close) work and zero network calls are required.
2. **Owner Setup & Login**: Create the Owner account, complete shop setup, and verify repeated wrong passwords trigger temporary lockout.
3. **Employee RBAC**: Create an Employee account, sign out, sign in as the Employee, and verify **Security & Backups** and **Settings** are blocked both in the UI and backend API.
4. **POS Billing & Restart Persistence**: Scan/search products, complete a sale, close DukaanAI completely, reopen it, and confirm the sale, invoice, and stock update persist.
5. **Encrypted Backups & Integrity**: As Owner, open **Security & Backups**, run the **Integrity Check**, export a `.dkbak` encrypted backup, select a local auto-backup folder, and test restoring (plus verify wrong passphrase rejection).

---

## Local Offline AI Setup (Optional — 8GB RAM Windows)

DukaanAI runs optional AI features **100% locally** via `llama.cpp` (`llama-server.exe`) with **zero cloud APIs**. Model files stay **separate** from the installer and are **never downloaded automatically**.

1. **Install `llama-server.exe`**:
   - Download the Windows x64 CPU release ZIP from the official `ggml-org/llama.cpp` GitHub Releases page.
   - Extract `llama-server.exe` (and its `.dll` files) into:
     `%APPDATA%\DukaanAI\ai\bin\`
2. **Place the Recommended 4-bit Model (~1.1 GB)**:
   - Download `qwen2.5-1.5b-instruct-q4_k_m.gguf` from `https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF` (or `qwen2.5-0.5b-instruct-q4_k_m.gguf` if free RAM is tight).
   - Copy the `.gguf` file into:
     `%APPDATA%\DukaanAI\ai\models\`
3. **Configure Inside DukaanAI (Owner Only)**:
   - Open **AI Assistant → Model Setup**.
   - Select the detected `.gguf` file (or click **Browse**), keep **Context Size: 2048** and **Idle Auto-Unload: 5 min** for 8GB RAM PCs, and click **Verify SHA-256** to pin file integrity.
   - Click **Save Settings**. The model stays unloaded until you ask a question and automatically unloads when idle so POS billing and barcode scanning always stay responsive.
4. **Without a Model**:
   - POS billing, barcode scanning, inventory, reports, and the **Exact Local Shop Analytics** (Daily/Weekly/Monthly + demand estimates) continue working 100% offline with zero AI RAM usage. No fake AI responses are ever shown when `llama-server.exe` or a `.gguf` model is missing.


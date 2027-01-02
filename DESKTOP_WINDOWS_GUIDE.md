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

## Integrated Offline AI Engine (llama.cpp + Qwen GGUF)

DukaanAI includes a built-in `llama.cpp` engine manager (`electron/llamaEngine.ts`) and consent-gated model downloader (`electron/modelDownloader.ts`). **No LM Studio or Ollama is required**, and **no model is ever downloaded without explicit user consent**.

### How It Works

1. **Optional Bundled Runtime (`resources/llama/`)**:
   - Download the Windows x64 release ZIP from the official `ggml-org/llama.cpp` GitHub Releases page.
   - Extract `llama-server.exe` (and its `.dll` files) into **`build/llama/`** before running `npm run desktop:pack:win` so the installer ships the runtime inside `resources/llama/`.
   - Alternatively, users can extract them later to `%APPDATA%\DukaanAI\ai\bin\`.
   - **Important**: `electron-builder.yml` explicitly excludes `**/*.gguf` and `**/*.part` from the installer so large model files never bloat the `.exe`.

2. **First-Launch Model Setup (Consent-Gated)**:
   - On first launch, DukaanAI checks `%APPDATA%\DukaanAI\ai\models\` for a valid Qwen `.gguf` file.
   - If missing, Owners see the **Model Setup** screen showing RAM, free disk space, CPU/GPU compatibility, and three verified Qwen 2.5 presets (`0.5B`, recommended `1.5B`, and `3B` Q4_K_M).
   - After the Owner checks the explicit consent box and clicks **Download**, DukaanAI streams from official HTTPS Hugging Face (`Qwen/*`) URLs with live progress, speed, ETA, HTTP `Range` resume, GGUF header validation, and streaming SHA-256 verification. Corrupted or mismatched files are deleted immediately.
   - Model files stay in persistent `%APPDATA%\DukaanAI\ai\models\` (preserved across app updates and uninstalls because `deleteAppDataOnUninstall: false`).

3. **Automatic Engine Startup & Lifecycle**:
   - When DukaanAI launches and finds both `llama-server.exe` and a verified `.gguf` model (with enough free RAM), it automatically starts `llama-server` on loopback `127.0.0.1` in a separate child process with auto-tuned context size, CPU threads, and conservative GPU layer detection.
   - It automatically restarts up to 3 times on unexpected crash with backoff, exposes understandable logs in **AI Engine Manager**, and terminates cleanly when DukaanAI closes.

4. **Engine Modes (Owner Settings → AI Engine Manager)**:
   - **Automatic (`auto`)**: Prefers a running local Qwen API (`127.0.0.1:2414`), then built-in `llama.cpp`, and only falls back to Online AI if **both** server environment variables are configured **and** the Owner explicitly enables Online AI consent.
   - **Local Only (`local`)**: Uses strictly offline built-in `llama.cpp` or local Qwen API.
   - **Local Qwen API (`external_api`)**: Connects to an existing OpenAI-compatible server at `http://127.0.0.1:2414/v1/chat/completions` with model alias `bartowski/Qwen2.5.1-Coder-1.5B-Instruct-GGUF:Q4_K_M` without requiring `llama-server.exe`.
   - **Online (`online`)**: Disabled unless server-side environment variables are configured and the Owner explicitly checks **Allow Online AI**. Shop PII (emails, phones, customer records, password hashes) is always stripped before building any prompt context.

5. **Optional Online AI Environment Variables (Never Stored in UI/DB)**:
   ```powershell
   $env:DUKAANAI_ONLINE_AI_URL="https://your-openai-compatible-endpoint/v1/chat/completions"
   $env:DUKAANAI_ONLINE_AI_MODEL="your-model-name"
   $env:DUKAANAI_ONLINE_AI_API_KEY="your-secret-key"
   ```

6. **Without a Model or Runtime**:
   - POS billing, barcode scanning, inventory, customers, invoices, reports, and **Exact Local Shop Analytics** continue working 100% offline with zero AI RAM usage. No fake AI responses are ever generated.

---

## Testing & Verification Status Notes

- **Verified automatically via unit tests & TypeScript/Vite build in Linux**: config sanitization, GGUF header validation, streaming SHA-256, RAM/disk/hardware checks, HTTPS allowlist & redirect security, Range-resumable download & corruption deletion, consent gate enforcement, Local Qwen API loopback mocking, online consent gating, and `electron-builder.yml` schema validation.
- **Requires testing on a real Windows 10/11 x64 PC**: compiling the final `release\DukaanAI-Setup-1.0.0.exe` NSIS installer, executing Windows `llama-server.exe` with real GPU/CPU drivers, completing a live 1.1 GB Hugging Face model download, and connecting to a live local Qwen API on `http://127.0.0.1:2414`.

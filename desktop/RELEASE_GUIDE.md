# HelloReception Desktop Release & Auto-Update Guide

This guide covers signing, versioning, publishing to GitHub Releases, and updating the website download section once Phase 6 (production build & verification) is complete.

> **Status:** Prepared for release. No production installer has been built or published yet.

---

## 1. One-Time Updater Signing Key Setup

1. Generate an Ed25519 signing key pair **outside** this repository (never commit the private key):
   ```powershell
   cd D:\Code\ADP\hotel-management-application\desktop
   npx tauri signer generate -w $env:USERPROFILE\.tauri\helloreception.tauri.key
   ```
   This creates:
   - `%USERPROFILE%\.tauri\helloreception.tauri.key` (**PRIVATE** — keep secret!)
   - `%USERPROFILE%\.tauri\helloreception.tauri.key.pub` (**PUBLIC** — safe to commit)

2. Open `%USERPROFILE%\.tauri\helloreception.tauri.key.pub`, copy its full single-line content, and paste it into `plugins.updater.pubkey` in `desktop/src-tauri/tauri.conf.json`.

3. Add two **GitHub Actions Secrets** in your repo (**Settings → Secrets and variables → Actions → New repository secret**):
   - `TAURI_SIGNING_PRIVATE_KEY` → exact full contents of `helloreception.tauri.key`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` → the password you chose (leave blank if you set none)

---

## 2. Versioning Strategy

Keep versions synchronized in **both** files before every release:
- `desktop/src-tauri/tauri.conf.json` → `"version"`
- `desktop/src-tauri/Cargo.toml` → `[package] version`

Use Semantic Versioning with `desktop-v` Git tags (so desktop releases never collide with web/backend tags):

| Version | Tag | Meaning |
| :--- | :--- | :--- |
| `1.0.0` | `desktop-v1.0.0` | Initial stable Windows desktop release |
| `1.0.1` | `desktop-v1.0.1` | Bug fixes or desktop shell improvements |
| `1.1.0` | `desktop-v1.1.0` | New desktop functionality |

---

## 3. Manual Release Process (GitHub Releases)

1. Complete Phase 6 local production build & testing on Windows 10/11:
   ```powershell
   cd D:\Code\ADP\hotel-management-application\desktop
   npm run build
   ```
2. Update `"version"` in `tauri.conf.json` and `Cargo.toml` (e.g. `1.0.0`).
3. Commit and push the version bump, then either:
   - Push a tag: `git tag desktop-v1.0.0 && git push origin desktop-v1.0.0`
   - **OR** run **Actions → Release HelloReception Desktop (Draft) → Run workflow** manually.
4. Wait for the workflow to create a **Draft** GitHub Release containing:
   - `HelloReception-Setup.exe`
   - `HelloReception-Setup.exe.sig`
   - `HelloReception-Setup.exe.sha256`
   - `latest.json`
5. Test the draft installer manually on a clean Windows machine.
6. Click **Publish release** on GitHub.
7. Copy the exact metadata printed in the GitHub Actions **Summary** into your **Vercel Project Environment Variables** (Settings → Environment Variables — **never** add GitHub tokens or private keys):
   - `NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL=https://github.com/Shibu-tech/hotel-management-application/releases/latest/download/HelloReception-Setup.exe`
   - `NEXT_PUBLIC_DESKTOP_VERSION=1.0.0`
   - `NEXT_PUBLIC_DESKTOP_INSTALLER_SIZE_MB=<actual MB from summary>`
   - `NEXT_PUBLIC_DESKTOP_SHA256=<actual SHA-256 from summary>`
8. Redeploy `frontend/` on Vercel so the homepage download button activates with the real link, size, and checksum.

---

## 4. Testing Automatic Updates (e.g. `1.0.0` → `1.0.1`)

1. Install signed `HelloReception-Setup.exe` **v1.0.0** on a Windows test machine and sign in.
2. Bump version to `1.0.1` in `tauri.conf.json` and `Cargo.toml`.
3. Run the release workflow for `desktop-v1.0.1` and **Publish release** on GitHub.
4. Reopen (or wait for the next check on) your installed v1.0.0 app:
   - After ~5 seconds on a staff/admin route, the non-intrusive bottom-right banner appears: **"HelloReception v1.0.1 is ready"**.
   - Click **Update & Restart** → downloads, verifies Ed25519 signature, installs, and relaunches at v1.0.1.
   - Verify your login session (HttpOnly cookie) and hotel data remain intact.

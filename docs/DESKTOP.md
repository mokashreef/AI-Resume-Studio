# Desktop build and release

AI Resume Studio ships as a Tauri 2 desktop application. The desktop backend in
`src-tauri/` is the real implementation: SQLite through `rusqlite`, secrets in
the OS credential vault through `keyring`, and file export through a Rust
command. No mock backend is used.

> Status: **not built or launched in this environment.** `cargo` and `rustup`
> are installed, but the stable toolchain's manifest is incomplete
> (`rustc -V` reports "missing manifest in toolchain
> 'stable-x86_64-pc-windows-msvc'"), and Visual Studio Build Tools / the Windows
> SDK are absent (`cl.exe` and `link.exe` are not on `PATH`; `vswhere.exe` is not
> installed). No installer artifact was produced. The first real build must be
> produced by the `Desktop Release` workflow or by a local build on a machine
> with the prerequisites below.

## Prerequisites

### Rust toolchain

Install the stable Rust toolchain with [rustup](https://rustup.rs/):

```bash
rustup toolchain install stable
rustup default stable
rustc --version   # 1.77 or newer
```

### Platform system dependencies

- **Windows**: Visual Studio Build Tools 2022 with the _Desktop development with
  C++_ workload (MSVC linker, Windows SDK), plus the WebView2 runtime
  (preinstalled on current Windows 10/11). The `x86_64-pc-windows-msvc` target is
  the default on Windows.
- **macOS**: Xcode Command Line Tools (`xcode-select --install`). For a universal
  binary: `rustup target add aarch64-apple-darwin x86_64-apple-darwin`.
- **Linux**: `libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev
  libssl-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev pkg-config`.

## Build locally

```bash
npm ci
npm run desktop:dev    # starts Vite on port 1420, then the desktop shell
npm run desktop:build  # release desktop bundle for the host platform
```

`npm run desktop:build` runs `npm run build` first (Tauri `beforeBuildCommand`)
and writes bundles to `src-tauri/target/release/bundle/`.

Per-platform bundle folders:

| Platform | Path | Files |
| --- | --- | --- |
| Windows | `src-tauri/target/release/bundle/msi/` | `.msi` |
| Windows | `src-tauri/target/release/bundle/nsis/` | `*-setup.exe` |
| macOS | `src-tauri/target/release/bundle/dmg/` | `.dmg` |
| Linux | `src-tauri/target/release/bundle/deb/` | `.deb` |
| Linux | `src-tauri/target/release/bundle/appimage/` | `.AppImage` |

With an explicit `--target` (as CI does), insert the target directory, for
example `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/msi/`.

## Icons

`src-tauri/icons/icon.ico` is required for Windows bundling. The icon set is
committed under `src-tauri/icons/` (`icon.ico`, `icon.png`, `icon-16/32/128/
256/512.png`). Regenerate with `npm exec tauri icon <source.png>` if the artwork
changes.

## CI

- `.github/workflows/ci.yml` runs the type check, unit tests, production build,
  and `cargo check` on the Rust backend.
- `.github/workflows/release-desktop.yml` builds installers on Windows, macOS
  (universal) and Linux. It runs on `v*` tags and can also be started manually
  from the Actions tab (`workflow_dispatch`) to produce build artifacts without
  publishing a release.
- On a tag push the workflow attaches the installers to a **draft** GitHub
  release, so nothing is published until a maintainer reviews and publishes it.

## Release process

1. Update the version in `package.json`, `src-tauri/Cargo.toml` and
   `src-tauri/tauri.conf.json` (they must match; CI fails if the tag does not
   match `package.json`).
2. Commit, then create and push a tag:

   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```

3. Open the `Desktop Release` workflow run, download the artifacts, install and
   run at least the Windows build, then review and publish the draft release.

## Manual install test (required before declaring desktop-ready)

On a Windows machine with a produced installer:

1. Install and launch the app; confirm the window opens and the database is
   created under `%APPDATA%\ai.resume.studio\ai-resume-studio.sqlite`.
2. Create/edit a profile, restart the app, and confirm the data persists.
3. Import a CV, generate a resume, export PDF and DOCX to a chosen folder.
4. Add an AI provider key and confirm it appears as stored (Windows Credential
   Manager entry `ai-resume-studio`), then restart and confirm it is still there.
5. Export a backup, wipe all data, restore the backup, and confirm the profile
   and resume return.
6. Switch the UI to Arabic and confirm RTL layout and Arabic PDF export.
7. Uninstall and confirm app data is left in place or removed as documented.

Record the results in the release notes; do not mark the release desktop-ready
until this has been done.

## Security hardening before signing

These items are known and intentional for the first build, but should be closed
while a desktop toolchain is available to test the result:

- `src-tauri/tauri.conf.json` currently has `"csp": null`. Add a strict policy
  (`default-src 'self'`, `script-src 'self'`, `frame-src blob:` for the PDF
  preview, plus the IPC origins Tauri requires) and verify preview, PDF/DOCX
  export, and provider calls in the packaged app.
- The `write_export_file` command accepts the destination path from the
  frontend. The UI always obtains that path from the native save dialog, so the
  webview is the trust boundary; a CSP and continued avoidance of untrusted HTML
  are what keep it meaningful.
- `db_select` / `db_execute` intentionally expose SQL to the frontend because the
  whole data layer is frontend-owned. They are not reachable from other
  applications.


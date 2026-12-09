# Windows code signing and SmartScreen

This document explains why the published Windows installers can show an
"unknown publisher" or SmartScreen warning, what is required to remove it, and
how the project is prepared to sign builds once a certificate exists.

## Why the warning appears

The v1.0.0 installers are **unsigned**. Windows cannot cryptographically verify
who published them, so:

- The **publisher is unknown** (`Unknown publisher` in the UAC/download prompt).
- SmartScreen shows a warning because it has **no reputation** for the
  signature or the download hash.

There are two distinct mechanisms and they are often conflated:

| Mechanism | Cause | Removed by signing? |
| --- | --- | --- |
| Unknown publisher | No Authenticode signature | Yes |
| SmartScreen reputation | No/unknown signature **and** low download volume | Partially — a valid signature removes the "unknown publisher" block, but SmartScreen may still warn until reputation accrues |
| Antivirus detection | Heuristics/unknown file | Not directly — signing helps reduce false positives over time |

Changing the `publisher` string in `tauri.conf.json` or the application icon
**does not** change any of this. The publisher name shown by Windows comes from
the signing certificate's subject, not from the config.

## What cannot be fixed without a certificate

- An unsigned binary can never show a trusted publisher.
- No configuration change, icon, or installer setting eliminates the
  "unknown publisher" or SmartScreen warning for an unsigned file.
- Self-signed certificates do **not** help: they are not chained to a root in
  the Microsoft Trusted Root Program, so Windows still treats the binary as
  untrusted (and may show an even harsher warning).

## What the project owner must obtain

A **code-signing certificate from a public CA** in the
[Microsoft Trusted Root Program](https://learn.microsoft.com/en-us/security/trusted-root/participants-list).
For an individual or small publisher shipping a desktop app, an
**OV (Organization Validation) code-signing certificate** is the right choice:

- **OV**: validates the organization's identity; sufficient to sign and build
  SmartScreen reputation. The standard choice for independent/small publishers.
- **EV**: requires an HSM/token and provides the strongest immediate SmartScreen
  reputation, but is materially more expensive and harder to automate on CI.
  Not required to start.
- **Standard/IV** code-signing certificates are largely being phased out for
  public code signing; do not buy one for a new public app.

The owner will receive the certificate as a `.pfx`/`.p12` (with private key and
password), or on a hardware token. The `.pfx` and password are **secrets** and
must never be committed.

### SmartScreen reputation is earned over time

- Even with a valid OV signature, SmartScreen may warn for early downloads
  until the signature and the file hash accumulate download volume and
  positive signals.
- Reputation accrues with **real downloads of the signed binary**; it cannot be
  bought or configured.
- Re-signing the same unsigned build later does not retroactively trust earlier
  unsigned downloads.

## How signing is implemented here

The project is prepared for legitimate signing without requiring a certificate
to build or pass CI:

- `tauri.conf.json` sets `bundle.windows.digestAlgorithm` (`sha256`) and
  `bundle.windows.timestampUrl`. When a `certificateThumbprint` or a
  `signCommand` is later configured, Tauri signs the embedded app executable and
  the NSIS/MSI bundles with these settings.
- Both `.github/workflows/windows-build.yml` and
  `.github/workflows/release-desktop.yml` contain an optional
  **Sign Windows installers (Authenticode)** step. It runs only when the
  repository secrets are present, imports the `.pfx` into a temporary
  certificate store, signs every NSIS `.exe` and MSI with
  `signtool` (SHA-256 + RFC-3161 timestamp), then verifies each signature.
- When the secrets are absent, the workflow prints
  `Artifacts are unsigned.` and still completes successfully.

### Configuring the secrets

Set two repository secrets under **Settings → Secrets and variables → Actions**:

| Secret | Value |
| --- | --- |
| `WINDOWS_CERT_PFX_BASE64` | Base64 of the `.pfx` file: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("cert.pfx"))` |
| `WINDOWS_CERT_PASSWORD` | The `.pfx` password |

Do not commit the `.pfx`, the password, or the base64 string.

## Operational notes

- Use a timestamp server (`http://timestamp.digicert.com` is configured) so
  signatures remain valid after the certificate expires.
- Keep the certificate private; distribute only the signed binaries.
- Prices and CA policies change; obtain current quotes from a CA in the
  Microsoft Trusted Root Program rather than relying on historical figures.

## What SmartScreen cannot be "configured away"

The application must not, and does not, attempt to:

- disable SmartScreen,
- modify Windows security or registry settings,
- instruct users to bypass security warnings, or
- claim that unsigned binaries are fully trusted.

The only legitimate path to a trusted install is a valid Authenticode signature
plus earned SmartScreen reputation.

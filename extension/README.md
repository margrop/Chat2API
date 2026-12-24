# Quota2API Browser Extension (Chrome / Edge / Brave)

Companion Manifest V3 extension for **Quota2API Web / Docker / NAS** editions.
Captures `HttpOnly` cookies and `localStorage` tokens from your signed-in AI provider tabs and sends them directly to your self-hosted Quota2API Web callback endpoint (`/api/web/oauth/callback`).

## Install (Unpacked)

1. Unzip `Quota2API-Browser-Extension.zip` to a local folder.
2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the extracted folder (containing `manifest.json`).

## Usage

1. In Quota2API Web UI, open **Add Account → OAuth / Browser Sync** and copy the generated **Callback URL** (or enter your Quota2API Web server URL + Web Password directly in the extension).
2. Open and sign in to any supported AI web app (DeepSeek, Kimi, GLM, Qwen, MiniMax, Z.ai, Mimo, Perplexity, etc.).
3. Click the **Quota2API Sync** extension icon and click **Sync Credentials**.

# LocalSend Direct for Raycast

A lightning-fast, headless Raycast extension for [LocalSend](https://localsend.org/).

Unlike the official Raycast extension, this version is designed for pure speed and productivity. It skips all graphical menus, device discovery phases, and popups. Instead, it runs entirely in the background (`no-view` mode) and instantly fires your payload to a pre-configured target device (e.g., your MacBook or PC).

## Features

- **⚡ Instant Transmission:** No UI, no loading screens. Hit your shortcut, and the transfer starts immediately.
- **📝 Native Text Selection:** Automatically grabs whatever text you currently have highlighted and sends it over instantly. No need to press `Ctrl+C` first!
- **📁 File Support:** Select files in your Windows Explorer / Finder, trigger the command, and the files are dispatched.
- **📋 Clipboard Fallback:** If nothing is explicitly highlighted, the extension smartly checks your clipboard for files or text.
- **🔒 HTTPS & Large Files:** Fully supports LocalSend v2 with self-signed certificate handling and huge file transmissions without memory crashes.

## Setup

1. Open Raycast and search for **Send Via LocalSend**.
2. Press `Ctrl + K` (Windows) or `Cmd + K` (Mac) and select **Configure Extension**.
3. Enter the **IP Address** of your target device (e.g., `192.168.178.50`). You only need to do this once.
4. (Optional) Assign a global hotkey to the command for even faster sending.

## How it works

The extension communicates directly with the LocalSend v2 API endpoints (`/api/localsend/v2/prepare-upload` and `/api/localsend/v2/upload`). Because the IP is stored as a Raycast Preference rather than an argument, the command never steals focus from your active window, allowing native OS text/file selection to function flawlessly.

## Usage Example
- Highlight a paragraph in your browser.
- Hit your custom Raycast shortcut.
- The text appears in your LocalSend app on your target device a second later.

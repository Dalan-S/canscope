# CANscope desktop

A Windows desktop app for CAN / CAN FD log analysis and live bus capture, with projects, signal plotting and DBC decoding.

## Build it (no programming needed)

1. Install **Node.js LTS** from https://nodejs.org (normal "Next, Next, Finish" installer). Only needed to build; the installed app has no dependencies.
2. Install **Inno Setup 6** from https://jrsoftware.org/isdl.php.
3. Double-click **`BUILD.bat`**.
   - The first time, it generates a local signing key pair in `keys\` (git-ignored). The build embeds the public key; the private key never leaves your PC.
   - It downloads Electron (a few minutes, only once), assembles `dist\win-unpacked\CANscope.exe` with `tools\package.js` (no admin rights or Developer Mode needed), then compiles the installer with Inno Setup.
4. Your installer is **`installer\Output\CANscope-Setup-1.0.0.exe`**.

`RUN-DEV.bat` starts the app straight from the source folder for a quick try.

## Licensing

Release builds include a 14-day trial and an offline license-key check: keys are Ed25519-signed and verified in `license.js` with the embedded public key, so no server is needed. The private signing key and the license-issuing tools are not part of this repository.

## Live CAN (Bus tab)
Connect to a real bus, watch it live, and transmit — the receive monitor, transmit list and dashboard controls work like PCAN-View, and everything received is recorded so Trace, Plot, Messages, Replay, Insights and Export all work on the live capture.

| Interface | Needs on the PC | CAN FD |
|---|---|---|
| **PEAK PCAN** (PCAN-USB, USB FD, USB Pro, PCI, LAN) | PEAK device driver (includes `PCANBasic.dll`) — peak-system.com → Downloads | yes |
| **Kvaser** (Leaf, U100, Memorator, …) | Kvaser Drivers for Windows (CANlib) — kvaser.com/downloads | yes |
| **Vector** (VN1610/1630/1640, CANcase…) | Vector Driver Setup + XL Driver Library (`vxlapi64.dll`) — vector.com | classic CAN only for now |
| **SLCAN serial adapters** (CANable/candleLight with slcan firmware, USBtin, Lawicel CANUSB, many cheap USB-CAN sticks) | nothing — shows up as a COM port | if the firmware supports it |
| **Virtual** | nothing — a simulated vehicle and two loop-back buses for testing | yes |

* **Bus tab → Connect…** lists every interface found. Pick a bit rate (and a CAN FD data rate if you want FD). **Listen only** never transmits or acknowledges — use it on vehicles you don't own.
* **Transmit**: raw frames, or pick a message from your database and set signal values in physical units; give it a cycle time to send periodically. Sending is a Pro feature; receiving is free.
* **Dashboard**: switch the source between *Log replay* and *Live bus*. Push buttons, toggle switches, sliders and number inputs send signal values (or raw bits) to the bus; the transmit list in the Bus tab shows everything being sent.
* Status shows the controller state (error active / warning / passive / bus off), TX/RX error counters and bus load.
* Driver DLLs are loaded at run time, so the app starts fine on PCs without them — they just show "Driver not installed".

**Status (please read):** the PCAN, Kvaser, Vector and SLCAN drivers are written against each vendor's documented API and tested against simulated DLLs, but they haven't been run on real hardware yet. Test each adapter you plan to support on a bench bus before relying on it. The virtual bus and simulated vehicle are fully tested.

## Code signing (strongly recommended)
Unsigned installers trigger Windows SmartScreen ("Windows protected your PC"). Buy a code-signing certificate (e.g. Certum, Sectigo, SSL.com; OV ≈ US$100–300/yr, or Azure Trusted Signing ≈ US$10/month) and add a `SignTool=` line in `CANscope.iss` (Inno Setup docs: "SignTool"). SmartScreen warnings fade as your signed installer gains downloads.

## What's in the box
| File | Purpose |
|---|---|
| `main.js` | Window, menus, file access, recent projects, licensing |
| `preload.js` | Safe bridge between the UI and Windows |
| `license.js` | Trial + license-key verification |
| `can\` | Live CAN drivers (PCAN, Kvaser, Vector, SLCAN, virtual) and the connection manager |
| `app\index.html` | The whole CANscope UI (built from `..\source`) |
| `tools\make-keys.js` | Generates the local signing key pair used at build time |
| `installer\CANscope.iss` | Inno Setup script (shortcuts, .canproj association, "Open with" for logs) |

The UI ships as a single bundled file, `app\index.html`.

## Tips
* Keep the project **outside OneDrive** (e.g. `C:\dev\CANscope`). OneDrive tries to sync the thousands of files in `node_modules` and can lock them mid-build.
* If a build ever gets stuck, delete the `node_modules` and `dist` folders and run BUILD.bat again.

# CANscope desktop

A Windows desktop app for CAN / CAN FD log analysis, with projects, a 14-day trial and paid license keys.

## Build it (no programming needed)

1. Install **Node.js LTS** from https://nodejs.org (normal "Next, Next, Finish" installer). This is only needed on *your* PC to build; customers never need it.
2. Install **Inno Setup 6** from https://jrsoftware.org/isdl.php.
3. Double-click **`BUILD.bat`**.
   - The first time, it creates your license signing keys in `keys\` — **back that folder up**. If you lose `keys\private.pem` you can't make keys for your customers, and if someone else gets it they can make their own.
   - It downloads Electron (a few minutes, only once), assembles `dist\win-unpacked\CANscope.exe` with `tools\package.js` (no admin rights or Developer Mode needed), then compiles the installer with Inno Setup.
4. Your installer is **`installer\Output\CANscope-Setup-1.0.0.exe`**.

`RUN-DEV.bat` starts the app straight from the source folder for a quick try.

## Before you sell — edit these

| What | Where |
|---|---|
| Your store link ("Buy" buttons) | `main.js` → `BUY_URL` |
| Company name / version | `package.json` (`author`, `version`, `build.copyright`) and `installer\CANscope.iss` (`MyAppPublisher`, `MyAppVersion`, `MyAppURL`) |
| License terms | `installer\EULA.txt` (a template — have it reviewed) |
| Trial length | `license.js` → `TRIAL_DAYS` (default 14) |

When you change the version, change it in both `package.json` and `CANscope.iss`.

## How licensing works

* **Trial**: the first launch starts a 14-day trial with everything unlocked. The start date is stored twice (app data and `%USERPROFILE%\.canscope`), sealed to the PC, and moving the clock back ends the trial.
* **Free mode** after the trial: trace, messages, filters, databases, projects and up to 3 plotted signals. Locked: Insights, Dashboard, Replay, exports, calculated signals, archive scan, more than 3 plotted signals.
* **License keys** are signed offline with your private key (Ed25519) and checked inside the app with your public key — no server, works offline. Keys can't be forged without `keys\private.pem`.
* Customer enters the key in **Help → License…** (or the trial badge in the toolbar).

### Making keys
* One customer: double-click **`MAKE-LICENSE.bat`**, type name / email / number of PCs — the key is copied to your clipboard and logged in `keys\issued.csv`.
* Command line: `node tools\keygen.js --name "ACME" --email it@acme.com --seats 5 --expires 2027-12-31`
* A batch of 100 for a store that hands out pre-made codes: `node tools\keygen.js --batch 100 > keys.csv`

### Selling
Any store that can email a license key works:
* **Lemon Squeezy / Paddle** — merchant of record (they handle sales tax/VAT for you); both can deliver license codes you upload (use `--batch`).
* **Gumroad / Payhip** — simple; upload pre-made keys or send keys with MAKE-LICENSE.bat after each sale.
Typical niche-tool pricing: one-time US$79–149 per PC, or a team price for 5 seats.

### Honest limits
Any app that checks licenses on the customer's PC can be cracked by a determined person; this scheme stops casual sharing and key forging, which is what matters for a niche tool. Don't spend more effort on DRM than on features.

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

**Status (please read):** the PCAN, Kvaser, Vector and SLCAN drivers are written against each vendor's documented API and tested against simulated DLLs, but they haven't been run on real hardware yet. Test each adapter you plan to support on a bench bus before telling customers it works. The virtual bus and simulated vehicle are fully tested.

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
| `tools\make-keys.js`, `tools\keygen.js` | Your signing keys and license keys |
| `installer\CANscope.iss` | Inno Setup script (shortcuts, .canproj association, "Open with" for logs) |

To change the UI: edit files in `..\source\src`, run `node build.js` in `..\source`, copy `dist\app\index.html` over `desktop\app\index.html`, then BUILD.bat.

## Tips
* Keep the project **outside OneDrive** (e.g. `C:\dev\CANscope`). OneDrive tries to sync the thousands of files in `node_modules` and can lock them mid-build.
* If a build ever gets stuck, delete the `node_modules` and `dist` folders and run BUILD.bat again.

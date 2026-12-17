# CANscope

A Windows desktop app for analysing CAN and CAN FD logs and working with a live bus. Built for the day-to-day job of opening a large vehicle or battery-pack log, decoding it with a DBC and finding what went wrong.

## Features

- **Log formats:** ASAM MF4, Vector BLF and ASC. Parsing runs in background workers so the UI stays responsive.
- **DBC decoding:** standard and extended IDs, Intel and Motorola byte order, signed and float signals, multiplexed signals, CAN FD frames up to 64 bytes, and J1939 matching by PGN.
- **Trace, messages and signals views:** filter and search the raw trace, see per-message rates, and plot decoded signals on a shared time axis.
- **Insights:** automatic checks across a log, such as timing gaps, error frames and the busiest periods, with results that can be shown on the plot.
- **Live CAN:** receive, transmit and dashboard controls for PEAK PCAN, Kvaser, Vector XL and SLCAN adapters (CANable, USBtin, Lawicel), plus a virtual bus with a simulated vehicle for testing.
- **Projects:** save a set of logs, DBCs, filters and plots as a `.canproj` file and reopen it later.
- **Export:** decoded signals and trace data to CSV.

## Tech

- Electron desktop shell with a plain JavaScript UI (no framework), packaged into a Windows installer with Inno Setup.
- Native adapter drivers are called through their vendor DLLs (`PCANBasic`, `CANlib`, `vxlapi64`) using `koffi`; SLCAN uses `serialport`.
- Binary parsers for MF4 and BLF written from the format specifications, with a Python generator and a Node test runner for regression tests.

## Repository layout

| Folder | What's in it |
| --- | --- |
| [`desktop/`](desktop) | The Windows app: Electron main process, CAN drivers, installer script and build scripts. See [desktop/README.md](desktop/README.md) to build it. |
| [`source/test/`](source/test) | Test-log generator (`gen.py`) and parser tests (`run.js`). |
| [`samples/`](samples) | Small synthetic MF4, BLF and ASC logs and a DBC to try. |

## Try it

- **Without building:** open `desktop/app/index.html` in Chrome or Edge. It runs as a limited web preview for opening logs and DBCs.
- **Desktop app:** on Windows, run `desktop/BUILD.bat` (needs Node.js LTS and Inno Setup 6). It produces `CANscope.exe` and an installer.

The sample files are synthetic and contain no real vehicle or customer data.

## Status

Log analysis and the virtual bus are tested. The Kvaser and Vector drivers are written against each vendor's documented API and tested with simulated DLLs, but haven't been validated on real hardware yet. PCAN has been validated against real hardware.

## Licence

Copyright © 2026 Dalan Shakaj. All rights reserved. The source is published for viewing; it isn't licensed for redistribution or commercial use. See [LICENSE](LICENSE).

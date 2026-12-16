# Chiron 1:41 RC Studio

A browser-based Web Bluetooth controller, stunt studio, sports car sound engine, and interactive virtual track arena for the **Maisto Tech Mini Metal Die-Cast Bugatti Chiron 1:41 Bluetooth RC Car** (Model `#82650`).

Pair directly from Chrome or Edge without installing a native app—or practice stunts and laps immediately in Virtual Track Mode.

---

## Features

- **Direct Web Bluetooth Control**: Connects directly to the Maisto Bugatti Chiron 1:41 using the reverse-engineered native 13-byte BLE protocol at 40 Hz, with a Maisto-filtered device picker and live car status feedback.
- **Proportional Cockpit Controls**: Precision throttle slider, steering wheel/joystick, 3 speed limiters (`Cruise`, `Sport`, `Track`), headlights toggle, horn, boost, e-brake, and optional mobile gyroscope tilt steering.
- **W16 Sports Car Sound Synthesizer**: Real-time Web Audio API engine sound with ignition crank, RPM-reactive pitch, 7-speed DSG shifts, turbo spool & blow-off valve flutter, exhaust crackles, rev limiter, and tire screech.
- **Interactive 60fps Track Arena**: Real-time canvas simulator synced to your driving inputs with 3 switchable courses (`Slalom`, `Gymkhana`, `Pit Oval`), cone physics, skid marks, lap timer, and telemetry HUD.
- **Stunt Studio & Macro Recorder**: Built-in stunt routines plus a live 15-second macro recorder saved to `localStorage` that plays back on both the physical car and virtual arena.
- **Bluetooth Lab & GATT Inspector**: Inspect discovered services/characteristics, tune steering trim and throttle curves, switch protocol profiles, auto-probe compatible 1:41 RC protocols, or transmit raw hex test frames.

---

## Controls

| Action | Keyboard | Touch / Mouse |
| --- | --- | --- |
| Throttle / Reverse | `W` / `S` or `↑` / `↓` | Throttle paddle / slider |
| Steer Left / Right | `A` / `D` or `←` / `→` | Steering slider or Gyro Tilt (mobile) |
| Emergency Brake | `Space` | Brake button |
| Boost | `B` or `Shift` | Boost button |
| Rev Engine (Neutral) | `R` | Rev button |
| Headlights | `L` | Headlights toggle |
| Horn | `H` | Horn button |
| Speed Limiters | `1` (Cruise), `2` (Sport), `3` (Track) | Mode selector |

---

## Maisto Bugatti Chiron 1:41 BLE Protocol

Captured and verified from the official Maisto TECH BLE communication stream:

- **Primary Control Service**: `0xAE30` (`0000ae30-0000-1000-8000-00805f9b34fb`)
- **Control Write Characteristic**: `0xAE03` (`WriteWithoutResponse`, ~40 Hz / 25 ms cadence)
- **Status Telemetry Characteristic**: `0xAE05` (`Indicate`, returns 8-byte status frames such as `5A 41 00 70 00 A5 00 00` when lights are active)

### 13-Byte TX Packet Structure (`0xAE03`)

| Byte | Field | Values |
| --- | --- | --- |
| `0` | Header | `0x66` |
| `1` | Steering | `0x00` (Full Left) · `0x80` (Center) · `0xFF` (Full Right) |
| `2` | Fixed | `0x80` |
| `3` | Throttle | `0x00` (Full Reverse) · `0x80` (Neutral) · `0xFF` (Full Forward) |
| `4` | Fixed | `0x80` |
| `5` | Flags | `0x00` (Normal) · `0x40` (Headlights ON) |
| `6` | Checksum 1 | `Byte[1] ^ Byte[2] ^ Byte[3] ^ Byte[4] ^ Byte[5]` |
| `7` | Sub-Footer | `0x99` |
| `8` | Light Aux | `0x00` (Headlights OFF) · `0x03` (Headlights ON) |
| `9–10` | Reserved | `0x00`, `0x00` |
| `11` | Checksum 2 | `Byte[8] ^ Byte[9] ^ Byte[10]` |
| `12` | Terminator | `0xA5` |

#### Example Frames

- **Neutral (Lights Off):** `66 80 80 80 80 00 00 99 00 00 00 00 A5`
- **Full Forward:** `66 80 80 FF 80 00 7F 99 00 00 00 00 A5`
- **Full Left:** `66 00 80 80 80 00 80 99 00 00 00 00 A5`
- **Full Right:** `66 FF 80 80 80 00 7F 99 00 00 00 00 A5`
- **Headlights ON:** `66 80 80 80 80 40 40 99 03 00 00 03 A5`

---

## Browser Compatibility

Web Bluetooth requires a Chromium-based browser running over **HTTPS** (or `http://localhost`):

- Google Chrome (macOS, Windows, Linux, Android)
- Microsoft Edge (Desktop)
- Safari and Firefox do not support the Web Bluetooth API (Virtual Track Mode still works in all modern browsers).

---

## Getting Started

```bash
# Install dependencies
npm install

# Start the development server on http://localhost:3000
npm run dev

# Type-check the codebase
npm run lint

# Build for production
npm run build
```

---

## Tech Stack

- **React 19** + **TypeScript** + **Vite 8**
- **Tailwind CSS v4**
- **Web Bluetooth API** & **Web Audio API**
- **HTML5 Canvas** (60fps track simulation)
- **Lucide React** icons

---

## Disclaimer

This is an independent, unofficial open-source project and is not affiliated with, endorsed by, or sponsored by Maisto International, Inc. or Bugatti Automobiles S.A.S. All product names and trademarks belong to their respective owners.

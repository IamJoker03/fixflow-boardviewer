# FixFlow BoardViewer

Cross-platform **macOS & Windows** PCB boardview, schematic coupling, and bench diagnostics workstation inspired by FlexBV6.

## Features

- **Multi-Format Boardview Parsers**:
  - `.brd` / `.brd2` (Landrex/TestLink plaintext & obfuscated `0x23 0xE2 0x63 0x28`, plus BRD2)
  - `.bvr` / `.bv` / `BVRAW_FORMAT_3` (`BVR3`) & `.bdv` (Honhan)
  - `.fz` (Asus/Quanta zlib + RC6 decryption with user-supplied `FZKey`)
  - `.cad` / `.gcd` (GenCAD 1.4) & `.asc` / `.fat` (Fabmaster)
  - `.tgz` / `.tar.gz` / `.zip` / `.odb` (ODB++ archive extraction)
  - `.ffbv` (FixFlow Project Bundle with board geometry, bench diagnostics, couplings & logs)
- **Interactive 2D PCB Canvas**: Pan/zoom, flip sides (`F`), fit to window (`R`), **Mycelium** MST net tracing, **Zoom Ring** focus highlight, **Ghostmark** crosshair, copper traces, and inline diode-mode value overlays.
- **Butterfly View (`B`)**: Synchronized side-by-side Top & Mirrored Bottom inspection with linked cameras and crosshairs.
- **PDF Schematic Coupling (`S`)**: Powered by `pdfjs-dist` with automatic Part/Net cross-probing, text search highlights, click-to-jump from schematic symbols to boardview, and permanent pinned couplings.
- **Bench Diagnostics & Air-Gapped Mode**: Per-pin diode mode, voltage, resistance, status tags, repair logs, local Library Cache indexing, and strict No-Network Mode in Electron.
- **Built-in Demo Board & Schematic**: Ships with `820-02020-A Demo Logic Board` and a matching 2-page PDF schematic for immediate testing.

## Development & Packaging

```bash
# Install dependencies
npm install

# Run unit tests
npm test

# Run web dev server
npm run dev

# Run Electron desktop app (macOS / Windows)
npm run dev:electron

# Build production bundles
npm run build

# Package installers
npm run package:mac   # macOS .dmg & .zip (arm64 + x64)
npm run package:win   # Windows NSIS .exe & portable (x64)
```

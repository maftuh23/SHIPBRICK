# SHIPBRICK — Ekstensi VS Code (Flutter Device Lab & Emulator)

> 🇮🇩 **Bahasa Indonesia** | 🇬🇧 [English Version (README.md)](https://github.com/maftuh23/SHIPBRICK/blob/main/apps/vscode-extension/README.md)

**Publisher**: `MaftuhIchsan` (**Maftuh Ichsan**)

Jalankan aplikasi Flutter ke Emulator Android ringan SHIPBRICK dengan **Hot Reload penuh** dan **lihat layar Android langsung di samping kode Dart di VS Code** — tanpa bolak-balik membuka browser!

![Demo Ekstensi VS Code SHIPBRICK — Editor Flutter & Emulator Android Side-by-Side](https://raw.githubusercontent.com/maftuh23/SHIPBRICK/main/apps/vscode-extension/media/vscode-demo.png)

---

## Demo Penggunaan Langkah demi Langkah

### 1. Pastikan Server SHIPBRICK Aktif (Wajib)
```bash
docker compose up -d
# atau secara lokal:
cd apps/api && pnpm dev
```
Pantau Status Bar kanan bawah VS Code:
- `ShipBrick: Server Offline` → Server belum aktif (klik untuk menyalin perintah start atau cek ulang).
- `ShipBrick: Online (Idle)` → Server aktif dan siap!

### 2. Nyalakan Emulator & Buka Langsung di VS Code
1. Klik ikon **SHIPBRICK** di Activity Bar kiri.
2. Klik **Start Android** lalu **Buka Layar Emulator di VS Code** — layar Android tampil tepat di samping editor kode Anda.

### 3. Hubungkan ADB & Jalankan Flutter Hot Reload
1. Buka folder project Flutter Anda di VS Code.
2. Klik **Connect ADB** (otomatis `adb connect 127.0.0.1:15555`) hingga Status Bar menunjukkan **`ShipBrick: ADB Ready (127.0.0.1:15555)`**.
3. Klik **Run Flutter (Hot Reload)** (atau tekan **`F5`** dan pilih device `127.0.0.1:15555`).
4. Simpan perubahan kode Dart (`Cmd/Ctrl + S`) dan lihat hasil Hot Reload langsung di panel VS Code!

---

## Cara Install
### Opsi A — Download `.vsix` Langsung dari GitHub Releases (Tercepat)
Unduh `shipbrick-vscode-*.vsix` di [GitHub Releases](https://github.com/maftuh23/SHIPBRICK/releases), lalu jalankan:
```bash
code --install-extension shipbrick-vscode-1.0.0.vsix
```

### Opsi B — Build dari Source
```bash
cd apps/vscode-extension
pnpm install && pnpm run package
code --install-extension shipbrick-vscode-1.0.0.vsix
```

---

## Lisensi

Dilisensikan di bawah **[PolyForm Noncommercial License 1.0.0](LICENSE)** (`PolyForm-Noncommercial-1.0.0`). Gratis untuk penggunaan pribadi, belajar, dan non-komersial. Dilarang diperjualbelikan atau dipakai secara komersial tanpa izin tertulis dari **Maftuh Ichsan (`MaftuhIchsan`)**.

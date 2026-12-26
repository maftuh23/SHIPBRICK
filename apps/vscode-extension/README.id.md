# SHIPBRICK — Ekstensi VS Code (Flutter Device Lab & Emulator)

> 🇮🇩 **Bahasa Indonesia** | 🇬🇧 [English Version (README.md)](README.md)

Ekstensi VS Code resmi untuk **SHIPBRICK** agar Anda bisa:
- Memantau status **Server SHIPBRICK** secara real-time di Status Bar & Sidebar (otomatis memperingatkan jika server belum aktif).
- Menyalakan / menghentikan / mereset **Emulator Android ReDroid** langsung dari VS Code.
- **Menampilkan layar Emulator Android langsung di samping editor kode Dart (`ViewColumn.Beside`)** tanpa harus bolak-balik membuka browser.
- **Auto-connect ADB (`127.0.0.1:15555`)** dan menjalankan **`flutter run` dengan Hot Reload penuh** dalam 1 klik.
- Mengirim **auto-heartbeat** ke server agar **Auto-Sleep** tidak mematikan emulator saat Anda sedang coding di VS Code.
- Upload & install file `.apk` langsung dari VS Code.
- **UI Dwibahasa (`EN` default / `ID`)** dengan tombol ganti bahasa 1-klik di Sidebar & Panel Emulator.

---

## Prasyarat Wajib
1. **Server SHIPBRICK harus aktif** (Docker Compose atau lokal):
   ```bash
   docker compose up -d
   # atau secara lokal:
   cd apps/api && pnpm dev
   ```
2. **Android `adb`** tersedia di `PATH` atau `$ANDROID_HOME/platform-tools/adb` (atau atur path kustom lewat `shipbrick.adbPath`).
3. **Flutter SDK** terinstal untuk tombol 1-klik `Run Flutter`.

---

## Cara Menjalankan di Mode Development
1. Install dependensi dan compile:
   ```bash
   cd apps/vscode-extension
   pnpm install
   pnpm run compile
   ```
2. Buka folder `apps/vscode-extension` di VS Code lalu tekan **`F5`**.
3. Klik ikon **SHIPBRICK** di Activity Bar kiri.

---

## Cara Build & Install Permanen ke VS Code (`.vsix`)
```bash
cd apps/vscode-extension
pnpm install
pnpm run package
code --install-extension shipbrick-vscode-1.0.0.vsix
```

---

## Lisensi

Dilisensikan di bawah **[PolyForm Noncommercial License 1.0.0](LICENSE)** (`PolyForm-Noncommercial-1.0.0`). Gratis untuk penggunaan pribadi, belajar, dan non-komersial. Dilarang diperjualbelikan atau dipakai secara komersial tanpa izin tertulis dari `maftuh23`.

# PackVision 3D

**Dieline Generator, Artwork Studio & Live 3D Packaging Mockup Studio**

**PackVision 3D** adalah aplikasi web interaktif untuk membuat pola kemasan (*dieline*) parametrik secara otomatis, mengimpor file dieline vektor maupun gambar, menempelkan desain (*artwork*) ke tiap panel kemasan, dan mempratinjau hasil lipatan kemasan secara **3D real-time** di browser.

> **Saran Nama & Deskripsi Singkat untuk GitHub Repository:**
> - **Nama Repo:** `packvision-3d`
> - **About / Description:** `Parametric 2D packaging dieline generator, vector/image dieline importer, artwork studio, and real-time 3D folding mockup studio built with React, Vite, and Three.js.`

---

## Fitur Utama

### 1. Parametric 2D Dieline Generator
- Membuat pola kemasan siap cetak secara otomatis berdasarkan dimensi (`Panjang × Lebar × Tinggi` dalam `mm`, `cm`, atau `in`).
- Dilengkapi garis standar industri berkode warna: **Cut** (biru), **Crease / Lipatan** (merah putus-putus), **Bleed** (hijau), dan **Glue Flap**.
- **4 Template Struktur Siap Pakai:**
  - `Mailer Box` (`FEFCO 0427`)
  - `Rectangular Folding Carton` (`ECMA A20.20`)
  - `Paper Gift Bag` (`BAG-101`)
  - `Sleeve Box` (`SLV-204`)

### 2. Smart Dieline Importer (Vektor & Gambar)
- Mendukung impor file dieline hingga **35 MB**: `SVG` (utama), `PDF`, `AI` (PDF-compatible), `DXF`, `PNG`, dan `JPG`/`JPEG`.
- Klasifikasi otomatis layer garis (`cut`, `crease`, `bleed`, `glue_flap`), deteksi panel, ekstraksi dimensi, serta **kalibrasi foto** (*Photo Calibration*) untuk file raster.

### 3. Artwork Studio
- Menempatkan dan mengatur desain grafis/artwork ke masing-masing panel kemasan secara presisi sebelum dirender ke bentuk 3D.

### 4. Live 3D Folding & Mockup Studio
- Rekonstruksi panel 2D menjadi objek 3D WebGL lengkap dengan sistem engsel lipatan (*hinge system*).
- **Simulasi Lipatan Interaktif:** Slider `OPEN`–`CLOSE` dan tombol `Animate` untuk melihat proses pelipatan kemasan secara langsung, serta mode tampilan `Exterior` / `Interior`.
- **Material & Ketebalan Bahan:** Pilihan material (`E-flute Corrugated Board`, `B-flute Corrugated Board`, `Kraft 250`, `Art Carton 350`, `Coated Paper`, `Matte Paper`, `Glossy Paper`, `Rigid Board`) dengan pengaturan ketebalan (`mm`).
- **Studio Kontrol:** Preset kamera (`Hero 3/4`, `Front View`, `Top View`, `Side Angle`), pencahayaan (`Studio Lighting` & bayangan lantai), dan latar belakang (`Studio Gray`, `Pure White`, `Warm Ivory`, `Dark Slate`).

### 5. Export Center
- **Ekspor 2D Dieline:** `SVG` (terstruktur per layer), `PDF`, dan `DXF`.
- **Ekspor 3D Mockup:** Gambar resolusi tinggi (`PNG 1×`, `PNG 2× HD`, `JPG 2×`) dan model 3D **`GLB`** (`Model .GLB`).

---

## Cara Kerja Aplikasi

```text
[1. Pilih Template / Import File]
        │  (Parametrik: FEFCO/ECMA/Bag/Sleeve atau Import SVG/PDF/AI/DXF/PNG/JPG)
        ▼
[2. Sesuaikan Ukuran & Verifikasi Panel 2D]
        │  (Atur L × W × H, cek garis Cut / Crease / Bleed, & mapping panel)
        ▼
[3. Pasang Desain di Artwork Studio]
        │  (Komposisi artwork per panel kemasan)
        ▼
[4. Simulasi & Render di 3D Mockup Studio]
        │  (Pilih material, ketebalan, sudut kamera, pencahayaan, & simulasi lipat)
        ▼
[5. Export]
           (Unduh Dieline SVG/PDF/DXF atau Render PNG/JPG & Model .GLB)
```

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **3D Engine:** Three.js, `@react-three/fiber`, `@react-three/drei`
- **File Parsers:** `dxf-parser`, `pdfjs-dist`, custom SVG & Raster importer
- **Backend & Persistence:** Express + `tsx` (berjalan dalam **Local Demo Mode** secara default, atau terhubung ke **Supabase** jika `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` dikonfigurasi)
- **Testing:** Vitest & JSDOM

---

## Cara Menjalankan di Lokal

1. **Instal dependensi:**
   ```bash
   npm install --legacy-peer-deps
   ```
   *(Catatan: `--legacy-peer-deps` digunakan jika memakai `npm` karena project menggunakan `bun.lock`. Jika memakai `bun`, cukup jalankan `bun install`.)*

2. **Konfigurasi environment (opsional):**
   Salin `.env.example` menjadi `.env` jika ingin mengaktifkan `GEMINI_API_KEY` atau penyimpanan proyek via Supabase. Tanpa `.env`, aplikasi tetap berjalan normal dalam **Local Demo Mode**.

3. **Jalankan server development:**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000` di browser (atau atur `PORT=3005` jika port `3000` sudah digunakan).

4. **Perintah lainnya:**
   - `npm run build` — Build produksi dengan Vite
   - `npm run test` — Menjalankan unit test dengan Vitest
   - `npm run lint` — Pengecekan tipe TypeScript (`tsc --noEmit`)

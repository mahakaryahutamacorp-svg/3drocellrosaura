# Rosaura Skin Clinic — pratinjau ruang

Situs ringan untuk melihat model tiga dimensi **Rosaura Skin Clinic**. Versi ini memutar dan memperbesar tampilan. Belum ada avatar, berjalan di dalam ruang, atau tampilan bersama.

Model yang ditampilkan adalah `rosaura-live-latest-grey-20261107.glb` (ekspor Spline, 7 November 2026). Geometri, posisi, dan skala berkas itu tidak diubah. Warna dan tekstur marmer dipulihkan dari berkas sumber dengan mencocokkan nama mesh.

Rocell Gadget disebut di halaman sebagai **segera hadir**. Model tiga dimensinya belum ada.

Situs ini tidak dipasang ke hosting publik dan GitHub Pages tidak diaktifkan.

## Menjalankan

Perlu Node.js 20 atau lebih baru.

```bash
npm install
npm test
npm run dev
```

Buka alamat yang ditampilkan Vite. Untuk build produksi:

```bash
npm run build
npm run preview
```

Hasil build ada di folder `dist/`. Sajikan folder itu dengan server statis. Membuka `index.html` langsung dari disk biasanya gagal karena modul JavaScript.

## Kendali

- Tombol Jelajah menempatkan kamera di belakang avatar.
- Di komputer, tombol W, A, S, dan D, atau tombol panah, menggerakkan avatar.
- Di layar sentuh, geser kenop di kiri bawah untuk berjalan.
- Avatar dapat melewati pintu dan koridor di belakang tulisan Rosaura, lalu masuk ke ruang konsultasi dan ruang treatment. Dinding huruf logo tetap tertutup.
- Tombol Miring dan Atas menampilkan seluruh ruangan. Tombol Atur ulang mengembalikan avatar ke lobi.

Jika sistem meminta gerakan dikurangi, perpindahan kamera langsung tanpa animasi dan redaman orbit dimatikan.

## Warna

Setiap mesh pada model terbaru cocok dengan satu nama di berkas sumber:

- `sources/rosaura-reception-v03.glb`
- `sources/rosaura-consult-extension.glb`
- `sources/rosaura-treatment-extension.glb`

Peta namanya ada di `src/material-catalog.json`. Enam simpul jangkar (`anchor_*`) disembunyikan. Tidak ada nama yang tidak cocok.

`desk_body` memakai tekstur `public/models/textures/marble_vein_v02.png`. Faktor warna marmer pada berkas sumber adalah `1/255`, sehingga tekstur akan tampak hitam jika faktor itu dipakai. Situs menampilkan tekstur pada kekuatan penuh, dengan metalness `0.04` dan roughness `0.42` dari sumber. Piksel PNG itu sama dengan tekstur yang tertanam di berkas resepsionis.

## Batasan

- WebGL dipakai melalui Three.js. WebGPU tidak diperlukan.
- Tidak ada data alamat, telepon, harga, testimoni, daftar perawatan, atau tautan pemesanan — karena data itu tidak disediakan.
- Posisi pada berkas model dipakai apa adanya. Beberapa bagian sofa pada ekspor itu berada di bawah permukaan lantai lobi; bagian itu tidak digeser.

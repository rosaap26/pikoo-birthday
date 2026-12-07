# Happy 20th Birthday, Pikoo Ndutt! (08-12-2006)

Website ucapan ulang tahun interaktif bernuansa krem & burgundy dengan stiker kucing lucu, amplop bersegel lilin, surat romantis-lucu, galeri 2 momen spesial, kue ulang tahun interaktif, musik latar, dan generator QR Code.

## Struktur File
- `index.html` — Halaman utama (6 layar interaktif)
- `styles.css` — Tema krem & burgundy, responsif untuk HP
- `script.js` — Animasi amplop, konfeti, tiup lilin kue ke-20, galeri lightbox, & musik latar bawaan
- `config.js` — Pengaturan nama, teks surat, caption foto, dan musik
- `assets/` — Taruh foto & lagu custom di sini:
  - `assets/photo-first-met.jpg` (Foto awal bertemu)
  - `assets/photo-memorable.jpg` (Foto paling berkesan)
  - `assets/music.mp3` (Opsional: lagu latar MP3; jika kosong, otomatis memutar melodi kotak musik bawaan)
- `generate_qr.py` — Script Python pembuat kartu QR Code PNG siap scan HP

## Cara Buat QR Code Setelah Online di GitHub Pages
```powershell
python generate_qr.py "https://<username-github>.github.io/<nama-repo>/"
```
Output akan tersimpan sebagai `pikoo-birthday-qr.png`.

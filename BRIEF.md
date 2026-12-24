# BRIEF — remake-anything

> Video referensi → analisis shot (cut, jumlah frame, palet, gerak, beat) → project Remotion dengan timeline sama
> → skor kemiripan per shot + saran perbaikan → ulangi sampai mirip.
> Paket npm: `remake-anything` · zero dependency (butuh ffmpeg + ffprobe) · Node ≥ 18.17

## Status

| Hal | Status |
|---|---|
| Tes otomatis | ✅ 6/6 lulus di Linux & Windows lokal dengan `ffmpeg 8.1.1` (2026-12-24, durasi ~4.6s) |
| Deteksi cut & frame | ✅ tepat di video sintetis (2.00s, 3.50s; 60/45/75 frame) |
| Skor | ✅ identik = 100, remake mirip ≥ 80, remake salah ≤ 50, dengan saran konkret |
| Project Remotion hasil scaffold | ✅ `tsc` lulus, **di-render sungguhan dengan Remotion 4.0.551**, skor 91/100, cut 100% pas |
| Video nyata (reels/TikTok dengan footage asli) | ⚠️ Pipeline penuh `ffmpeg`/`ffprobe` terverifikasi di Windows (2026-12-24); kalibrasi dengan 3 video footage nyata milikmu tetap perlu dilakukan manual sebelum launch |

## Arsitektur

| File | Isi |
|---|---|
| `src/ff.js` | Wrapper ffmpeg/ffprobe: probe, frame RGB kecil, envelope audio, ekstrak frame |
| `src/analyze.js` | Deteksi cut (scene score), statistik per shot, onset audio, BPM, `analysis.json`, `REMAKE.md` |
| `src/color.js` | sRGB→Lab, ΔE, k-means deterministik |
| `src/score.js` | SSIM per frame, ΔE warna, F1 cut, gerak, korelasi audio, durasi → skor + `score.html` + video side-by-side |
| `src/scaffold.js` | Project Remotion: `timeline.ts`, `brand.ts`, `Remake.tsx` (`<Series>`), `shots/ShotNN.tsx`, `CLAUDE.md` |
| `fixtures/make-video.js` | Pembuat video sintetis untuk tes |

## Cara pakai & tes

```bash
npm test
npx remake-anything referensi.mp4 -o my-remake
cd my-remake && npm install && npm run dev      # Remotion Studio
npm run loop                                     # render + score
```

## Keamanan & hak cipta — yang perlu kamu tahu

- Referensi disalin sebagai `reference.mp4` **lokal** (git-ignored); keyframe hanya untuk overlay referensi. Render tidak memakai frame/audio referensi.
- README + SKILL.md: "tiru struktur, bukan konten". Saat promosi, jangan demo me-remake iklan merek terkenal satu-satu; pakai contoh milikmu sendiri.

## Keterbatasan teknis

- Deteksi cut hanya hard cut (threshold 0.3); transisi fade/dissolve belum.
- Skor "visual" (SSIM grayscale) tinggi untuk latar polos; di footage nyata nilainya jauh lebih rendah — kalibrasi bobot setelah uji video nyata.
- Belum ada OCR teks di layar dan deteksi gerak kamera.

## Backlog

**P0**
1. Uji dengan 3 video nyata (reels 9:16, video produk, video tutorial). Cek: jumlah shot masuk akal, skor scaffold awal, apakah saran membantu.
2. Kalibrasi bobot skor dari uji itu (target: remake "bagus menurut mata" ≥ 80).

**P1**
3. Deteksi transisi (fade/dissolve) dan zoom/pan. 4. OCR teks per shot → otomatis isi `brand.shots`.
5. Mode auto-iterate: panggil Claude Code headless sampai `--min` tercapai.
6. Output HyperFrames selain Remotion.

**P2**
7. Watermark & closing standar milikmu sebagai opsi template. 8. Galeri "before/after" di README.

## Prompt lanjutan untuk Claude Code

```
Baca BRIEF.md. Jalankan `node bin/remake-anything.js <video referensi> -o test-remake`,
lalu analisis hasilnya: apakah cut dan palet benar? Jalankan scaffold + render + score,
usulkan perubahan bobot di src/score.js berdasarkan hasilnya, dan tambahkan tes.
```

# Soalin

Quiz app statis untuk belajar dengan soal custom.

## Pakai

- **Kuis dari file sendiri:** seret file `.docx` atau `.pdf` ke app (atau pilih lewat tombol). File dikonversi di browser, termasuk gambarnya, lalu disimpan sebagai kuis custom di browser (IndexedDB).

## Format soal di file

- Soal normal (Bagian 1): `1. Pertanyaan`, lalu opsi `A.` sampai `E.` dengan penjelasan di dalam `{...}`, lalu `Kunci: X`. Gambar ditaruh di paragraf sendiri.
- Soal rusak (Bagian 2): tabel dengan kolom `No | Soal Asli | Penjelasan`, setelah heading "Bagian 2" atau "Gagal Diperbaiki".
- Soal isian (Bagian 3): tabel dengan kolom `No | Soal | Jawaban`, setelah heading "Bagian 3" atau "Soal Isian".
- Paragraf yang di-highlight dianggap kunci jawaban, kalau tidak ada baris `Kunci:`.

## Pengembangan

- `npm run audio-manifest` tidak perlu `npm install` (tidak ada dependency).
- Tes parser: `node --test test/convert.test.cjs`.
- Cek drift salinan Android: `node scripts/check-android-drift.cjs`.
- Setiap kali mengubah file, naikkan nama cache di `sw.js` supaya browser mengambil versi baru.

## Android APK

Folder `android/` berisi wrapper native WebView (Kotlin/Gradle) yang memuat bundle web statis dari `android/app/src/main/assets/www/` (di-generate otomatis dari `dist/`, tidak di-commit).

- Sinkronkan aset web ke Android: `npm run sync:android` (atau `node scripts/sync-android-www.cjs`).
- Buka folder `android/` di Android Studio untuk build APK debug/release, atau jalankan workflow GitHub Actions **Build Android APK** (`.github/workflows/build-apk.yml`).
- Untuk signing release lokal, salin `android/keystore.properties.example` ke `android/keystore.properties` (jangan di-commit).
- Untuk mengaktifkan cek update otomatis di `UpdateChecker.kt`, isi `updateBaseUrl=...` di `android/gradle.properties` (mengarah ke URL GitHub Releases yang berisi `output-metadata.json`, `app-release.apk`, dan `app-release.apk.sha256`).

## Firebase

- Rules: `firebase/database.rules.json`.
- Fungsi pembersih room (hapus room lebih dari 24 jam): folder `functions/`.
- Deploy: `firebase deploy --only database,functions` (fungsi butuh paket Blaze).

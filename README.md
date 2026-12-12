# Taskmate Backend

Backend Taskmate: Bun + Express + TypeScript + `bun:sqlite`. Spesifikasi lengkap ada di
`Spesifikasi-Teknis-Backend-Taskmate.md`; kontrak API di `openapi.yaml`.

## Menjalankan dari source

Butuh Bun (diuji dengan 1.1.42).

```bash
bun install --frozen-lockfile
cp .env.example .env        # Bun membaca .env otomatis; isi GOOGLE_WEB_CLIENT_ID dan JWT_SECRET (openssl rand -base64 48)
bun run migrate             # wajib sebelum serve; serve tidak mengubah skema
bun run dev                 # watch mode, hanya untuk lokal
```

Perintah lain:

| Perintah | Fungsi |
| --- | --- |
| `bun run typecheck` | `tsc --noEmit` |
| `bun test` | Test integrasi (SQLite sementara, Google verifier palsu) |
| `bun scripts/bench.ts` | Benchmark TM-21 |
| `bun src/cli.ts backup` | Snapshot ke `BACKUP_DIR` (`VACUUM INTO`, cek integritas, checksum, retensi) |
| `bun src/cli.ts cleanup-sessions` | Hapus sesi kedaluwarsa > 7 hari |
| `bun src/cli.ts revoke-all-sessions` | Cabut semua sesi aktif (wajib setelah restore) |
| `bun src/cli.ts healthcheck` | Exit 0 bila `/health/ready` menjawab 200 |

Dokumentasi interaktif (Swagger UI) tersedia di `/docs`, dimuat dari CDN jsdelivr dengan SRI;
nonaktifkan dengan `DOCS_ENABLED=false`. Spesifikasi dibundel ke binary dan disajikan di `/docs/openapi.yaml`.

Subcommand yang sama tersedia pada binary: `taskmate serve|migrate|backup|...`.

## Konfigurasi

Lihat `.env.example`. `serve` mewajibkan `GOOGLE_WEB_CLIENT_ID`, `JWT_SECRET` (≥32 byte),
`JWT_ISSUER`, `JWT_AUDIENCE`. `migrate`, `cleanup-sessions` dan `revoke-all-sessions` hanya
memakai `DATABASE_PATH`; `backup` menambah `BACKUP_DIR`; `healthcheck` hanya `HOST`/`PORT`.
`TRUST_PROXY` nonaktif secara default; isi jumlah hop atau IP/CIDR proxy tepercaya.
`TRUST_PROXY=true` ditolak.

## Build dan container

```bash
bun run build   # dist/taskmate untuk linux-x64-baseline
docker build --platform linux/amd64 \
  --build-arg BUN_IMAGE=oven/bun@sha256:<digest> \
  --build-arg RUNNER_IMAGE=gcr.io/distroless/cc-debian12@sha256:<digest> \
  -t taskmate:local .
```

Jalankan (satu replika, volume lokal; `/data` harus writable oleh UID 65532):

```bash
docker volume create taskmate-data
docker run --rm -v taskmate-data:/data taskmate:local migrate
docker run -d --name taskmate --read-only --tmpfs /tmp -v taskmate-data:/data -p 3000:3000 \
  -e GOOGLE_WEB_CLIENT_ID=... -e JWT_SECRET=... -e JWT_ISSUER=... -e JWT_AUDIENCE=... \
  taskmate:local
```

Deploy ulang memakai stop/start (bukan dua instance bersamaan), `migrate` dahulu pada volume
yang sama, dan backup dahulu bila ada perubahan skema. TLS diakhiri reverse proxy.
Container memakai `HEALTHCHECK` berbasis `/app/taskmate healthcheck`.

## Backup, restore, cleanup

- Backup harian: `taskmate backup` dengan `BACKUP_DIR` di disk terpisah. File
  `taskmate-<UTC>.sqlite` dan `.json` (checksum) tidak pernah ditimpa. Backup yang lebih tua dari
  `BACKUP_RETENTION_DAYS` (default 7) dan bernama sesuai pola dihapus. Salin ke host lain dan
  enkripsi bila disimpan di layanan eksternal. Jangan `cp` database saat WAL aktif.
- Restore:
  1. Hentikan layanan.
  2. Simpan database saat ini sebagai rollback copy (backup dahulu).
  3. Salin file backup ke `DATABASE_PATH` dan hapus `*.sqlite-wal`/`*.sqlite-shm` lama.
  4. `taskmate migrate`, lalu `taskmate revoke-all-sessions` (backup bisa menghidupkan kembali
     sesi yang sudah logout; pengguna login Google ulang). Alasan pencabutan tercatat `logout`
     karena CHECK skema baseline hanya mengizinkan `logout`/`refresh_reuse`.
  5. Jalankan `serve` dan smoke test.
- Cleanup harian (cron/scheduler deployment): `taskmate cleanup-sessions`.

## Integrasi Flutter

- `GOOGLE_WEB_CLIENT_ID` = Web OAuth Client ID, dipakai sebagai `serverClientId` di Flutter dan
  audience backend. Android OAuth client (package name + SHA-1 debug/release/Play App Signing)
  tetap dibuat di Google Cloud. Jangan menaruh client secret di aplikasi.
- Refresh token di secure storage (bukan SharedPreferences). Satu proses refresh bersama untuk
  request paralel; refresh hanya dipicu `ACCESS_TOKEN_EXPIRED`, satu kali.
- Jangan retry otomatis `POST /tasks` atau refresh yang hasilnya tidak diketahui.
  `PATCH /tasks/{id}/status` mengirim nilai tujuan (`is_done`), bukan toggle.
- `due_date` adalah `YYYY-MM-DD`. Pisahkan tahun/bulan/hari secara manual; jangan
  `DateTime.parse(...).toLocal()` karena label hari bisa bergeser.
- `dateLabel`/`supportingText` dibuat di client dari `due_date` dan `description`.
- Setelah create atau ubah status, fetch ulang `/dashboard` dan halaman pertama filter aktif.
- Cursor bersifat opaque; reset saat filter berganti.

## Hasil pengujian di lingkungan pengembangan

Semua angka berikut diukur di mesin ini, bukan jaminan produksi.

- `bun test`: 80 test lulus; `tsc --noEmit` bersih.
- Benchmark (`bun scripts/bench.ts`; Bun 1.1.42, macOS arm64 Apple M3 Pro, SQLite file lokal,
  1.000 tugas, 20 request bersamaan, klien dan server satu mesin, cache hangat, tanpa Google):

| Skenario | p50 | p95 | p99 | Error |
| --- | --- | --- | --- | --- |
| GET /auth/me | 1,4 ms | 2,5 ms | 3,0 ms | 0 |
| GET /dashboard | 3,2 ms | 3,8 ms | 4,1 ms | 0 |
| GET /tasks?limit=20 | 2,3 ms | 5,1 ms | 6,8 ms | 0 |
| GET /tasks?status=pending&limit=100 | 24,0 ms | 46,5 ms | 49,5 ms | 0 |
| PATCH /tasks/{id}/status | 3,0 ms | 5,1 ms | 6,7 ms | 0 |
| POST /tasks | 3,8 ms | 5,9 ms | 7,2 ms | 0 |

  Semua di bawah target p95 300 ms (daftar/dashboard/status) dan 200 ms (`/auth/me`).
  Latensi login dengan Google asli tidak diukur. `SQLITE_BUSY` tidak muncul pada beban ini.
- Image `linux/amd64` (distroless `cc-debian12:nonroot`): 122 MB tidak terkompresi. Smoke test
  lulus dengan root filesystem read-only: `migrate`, `serve`, ready, `healthcheck`, dan SIGTERM
  (exit 0). RSS idle sekitar 84 MiB (diukur di bawah emulasi amd64 di host arm64, jadi angka
  CPU/waktu start tidak representatif). Peak RSS di bawah beban, ukuran compressed, dan waktu
  start belum diukur.

## Belum diverifikasi

- Login Google nyata dari perangkat Android (package/fingerprint/audience) dan alur Flutter
  TM-22: perlu uji manual; repo Flutter tidak ada di folder ini. Hanya verifier dengan klien
  tiruan yang diuji, ditambah pengecekan bahwa key Google berhasil diambil lewat HTTPS dari
  dalam container.
- Image ARM64, uji di Linux x64 asli, dan latihan restore pada volume produksi.
- Lockfile: Bun 1.1.42 menghasilkan `bun.lockb` (biner). Bun ≥ 1.2 memakai `bun.lock`
  (teks); migrasikan bila toolchain dinaikkan. Dockerfile menerima keduanya.
- Rate limit per IP 300/menit pada NAT kampus adalah asumsi yang perlu diuji.

### Aplikasi web

Aplikasi web tersedia di `/` pada server yang sama dengan API. Web menyediakan login Google, ringkasan tugas, pembuatan tugas, filter, dan perubahan status. Token sesi disimpan di `sessionStorage` tab browser; tab baru perlu login lagi.

Untuk menjalankan secara lokal, isi `.env` dengan `GOOGLE_WEB_CLIENT_ID=719232078562-ekb5o8erg8hnd93754nfam2rblla5ni3.apps.googleusercontent.com`, jalankan migrasi dan server seperti di atas, lalu buka `http://localhost:3000`. Halaman web memakai `GOOGLE_BROWSER_CLIENT_ID` jika tersedia, atau `GOOGLE_WEB_CLIENT_ID` sebagai fallback. API menerima kedua audience sehingga client mobile yang sudah ada tetap dapat login.

Untuk publikasi di `https://taskmate.nxt.my.id`:

1. Tambahkan `https://taskmate.nxt.my.id` ke **Authorized JavaScript origins** pada OAuth 2.0 Web Client ID di Google Cloud Console. Tambahkan `http://localhost:3000` jika ingin menguji secara lokal. Pastikan OAuth consent screen sudah dikonfigurasi dan akun penguji ditambahkan jika aplikasi masih dalam mode Testing.
2. Atur `GOOGLE_BROWSER_CLIENT_ID` di `.env` produksi ke client ID di atas dan pertahankan `GOOGLE_WEB_CLIENT_ID` yang sudah digunakan aplikasi mobile, lalu build dan jalankan ulang service. Konfigurasi contoh Compose memublikasikan service di `127.0.0.1:3050`.
3. Arahkan DNS dan Cloudflare Tunnel/reverse proxy untuk `taskmate.nxt.my.id` ke `http://127.0.0.1:3050` dan aktifkan HTTPS. Domain, tunnel, dan pengaturan Google Cloud harus dikonfigurasi pada infrastruktur masing-masing.

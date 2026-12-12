# Spesifikasi Teknis Backend Taskmate

| Atribut | Nilai |
| --- | --- |
| Versi dokumen | 1.0 |
| Tanggal | 29 November 2026 |
| Produk | Taskmate — Manajemen Tugas Anda |
| Pemilik produk pada PRD | Dimas Rizieq Maulana |
| Client | Flutter / Dart, Android sebagai platform awal |
| Runtime backend | **Bun** |
| Framework / bahasa | Express + TypeScript |
| Penyimpanan | SQLite di server melalui `bun:sqlite` |
| Autentikasi | Google Sign-In, JWT access token, opaque refresh token; selaras PRD auth referensi |
| Deployment awal | Satu proses, satu instance, disk lokal persisten |
| Status | Spesifikasi rancangan untuk implementasi; bukan laporan fitur yang sudah dibangun |

## 1. Sumber, otoritas, dan batas pembacaan

### 1.1 Sumber produk

| ID | Sumber | Hasil pembacaan |
| --- | --- | --- |
| P1 | [PRD Taskmate v1.0, 20 November 2026](https://drive.google.com/file/d/1fUZfzC7PjSLv4SH0yBYAIhskZjv7hgoG/view) | Dibaca sebagai teks PDF. Menetapkan tugas, tanggal, deskripsi, tiga prioritas, status selesai, dan empat layar utama. |
| D1 | [Figma Taskmate, halaman 0:1](https://www.figma.com/design/0sYLAuBZPUFT39SaeM7RSS/Untitled?node-id=0-1) | Dibaca secara visual melalui browser pada 29 November 2026. Empat frame terlihat: Android Compact - 1 sampai - 4. Properti layer, koneksi prototype, dan node ID per kontrol tidak diekstrak. |
| A1 | [PRD Google Authentication Backend untuk Flutter v1.0](https://drive.google.com/file/d/1ecXw0FljkzQtHoAztASeBGopOT20OTMS/view) | Dibaca lengkap. Menjadi acuan kontrak auth, TTL, rotasi refresh token, pencabutan sesi, dan keamanan. |

Urutan keputusan: instruksi pengguna untuk runtime **Bun** dan alignment auth → kontrak A1 untuk autentikasi → P1 untuk perilaku tugas → D1 untuk kebutuhan tampilan. Keputusan teknis tambahan diberi alasan di dokumen ini. Fitur yang belum ada pada sumber tidak dianggap sudah diimplementasikan.

P1 menjelaskan implementasi Flutter dengan `setState()` dan data sementara, serta menempatkan backend/persistensi sebagai pengembangan lanjutan. Spesifikasi ini menetapkan rancangan pengembangan backend persisten sesuai permintaan pengguna. Tidak ada klaim bahwa backend, skema, login Google, atau sinkronisasi tersebut sudah tersedia di repositori proyek. Repositori aplikasi tidak diaudit dalam penyusunan dokumen ini.

### 1.2 Rekonsiliasi PRD dan desain

| Topik | P1 | D1 yang terlihat | Keputusan implementasi |
| --- | --- | --- | --- |
| Login | Mekanisme belum dipastikan | Email, Password, LOGIN, dan Login dengan Google | Mengikuti A1: hanya Google Sign-In. Hapus/nonaktifkan alur email/password dari UI final; tidak membuat endpoint password. |
| Prioritas | `high`, `medium`, `low`, wajib didukung | Kontrol prioritas tidak terlihat pada formulir | Tambahkan pilihan Tinggi/Sedang/Rendah pada UI. API mewajibkan `priority`. |
| Mata kuliah | Tidak tercantum sebagai atribut TaskItem | Dropdown Mata Kuliah; nama mata kuliah pada kartu | Tambahan desain: `course_name` opsional. Tidak membuat modul akademik/master mata kuliah. |
| Tanggal | `dateLabel` berupa String; makna belum dipastikan | Label Deadline dan pemilih tanggal | Simpan `due_date` sebagai tanggal kalender, bukan label tampilan. Dalam versi ini dimaknai sebagai deadline tanpa jam. |
| Tanggal kosong | AC-11 mengizinkan tanggal/deskripsi kosong | Placeholder Pilih Tanggal | Tanggal nullable agar perilaku AC-11 tetap valid. |
| Status saat membuat | Tugas baru `isDone=false` | Dropdown Status, nilai awal Belum dikerjakan | Tugas baru selalu belum selesai. Kontrol status pada form tambah menampilkan nilai awal tetap; perubahan dilakukan setelah tugas dibuat. |
| Filter | P1 FR-15 bersifat P1/kondisional | Semua, Proses, Selesai terlihat | Endpoint filter disediakan; Proses berarti seluruh tugas belum selesai, bukan state ketiga. |
| Dashboard | Halaman Beranda | Total Tugas, Belum Selesai, Selesai; daftar singkat; Lihat semua | Tambahkan ringkasan terhitung dari database milik pengguna. Angka/deskripsi contoh pada desain bukan seed data. |
| Edit/hapus | Keputusan terbuka | Tidak terlihat pada empat frame | Tidak masuk MVP; tidak menambahkan endpoint edit isi atau hapus. |

Keputusan rekonsiliasi merupakan baseline teknis dokumen ini, bukan bukti persetujuan perubahan desain oleh pemilik produk. Bila keputusan produk berubah, revisi kontrak dan acceptance criteria sebelum implementasi fitur terkait.

## 2. Cakupan implementasi

### 2.1 MVP

1. Google login/registrasi otomatis, profil pengguna, refresh, dan logout sesi saat ini.
2. Penyimpanan tugas per pengguna secara persisten.
3. Tambah tugas dengan judul, deskripsi opsional, deadline opsional, prioritas, dan mata kuliah opsional.
4. Ambil daftar dan detail tugas, filter status, serta pagination.
5. Ubah status selesai/belum selesai secara eksplisit.
6. Dashboard total, belum selesai, selesai, dan lima tugas terbaru.
7. Isolasi data pengguna, validasi, migrasi, logging teredaksi, rate limit, health check, backup/restore.
8. Panduan integrasi Flutter, dokumentasi OpenAPI, serta build Bun dan executable mandiri untuk deployment.

### 2.2 Di luar MVP

- Login password/OTP/Firebase; lupa password; account linking; logout semua perangkat.
- Admin, role kompleks, berbagi tugas, kolaborasi, lampiran, dan subtugas.
- Edit judul/deskripsi/deadline/prioritas, hapus tugas, dan CRUD master mata kuliah.
- Push notification, alarm, kalender eksternal, recurrence, jam deadline, atau background job pengingat.
- Offline-first, local write queue, conflict resolution lintas perangkat, WebSocket, dan realtime sync.
- Microservices, Redis, PostgreSQL, banyak replica, dan worker cluster.

Data server yang sama dapat dibaca dari dua perangkat setelah login dengan akun yang sama dan melakukan fetch ulang. Ini adalah persistensi akun melalui API; tidak mencakup protokol sinkronisasi offline/realtime.

## 3. Keputusan arsitektur

| ID | Keputusan | Alasan dan konsekuensi |
| --- | --- | --- |
| ADR-01 | Bun sebagai runtime, package manager, bundler, dan test runner | Menggantikan Node.js runtime dari referensi auth sesuai instruksi pengguna. Seluruh perintah aplikasi memakai Bun atau executable hasil Bun. |
| ADR-02 | Express + TypeScript dipertahankan | Mempertahankan framework A1 dan mengurangi perubahan kontrak integrasi. Tidak mengganti framework tanpa kebutuhan produk. |
| ADR-03 | `bun:sqlite`, prepared statement, repository layer | Driver bawaan Bun; tidak memerlukan addon `better-sqlite3`/`sqlite3` atau ORM pada MVP. |
| ADR-04 | Modular monolith: auth dan tasks dalam satu layanan | A1 adalah referensi spesifikasi, bukan URL layanan auth yang telah diberikan. Kontrak auth tetap sama; tidak mengasumsikan shared auth service eksternal sudah tersedia. |
| ADR-05 | Satu database `taskmate.sqlite` | Tabel users/sessions/refresh_tokens mengikuti A1; tasks memakai foreign key users. Pemeriksaan revokasi dilakukan langsung pada request. |
| ADR-06 | ID user/sesi UUID; ID tugas integer | Mengikuti A1 untuk identitas dan mempertahankan tipe `TaskItem.id int` dari P1. Semua task ID tetap dibatasi kepemilikan server. |
| ADR-07 | `due_date` nullable `YYYY-MM-DD` | Menghindari parsing `dateLabel` lokal dan pergeseran hari karena timezone. |
| ADR-08 | Write online, server sebagai sumber data utama | UI baru menampilkan hasil tersimpan setelah response sukses. Error jaringan tidak menghasilkan tugas lokal yang tampak sudah tersimpan. |
| ADR-09 | Satu instance, WAL, transaksi pendek | Sesuai batas SQLite MVP. Tidak memakai volume jaringan/NFS untuk WAL. |
| ADR-10 | Build executable mandiri + image minimal | Mengemas aplikasi dan runtime Bun; database dan secret selalu eksternal. Ukuran, kompatibilitas, dan kinerja harus diukur. |

Jika kelak memakai layanan auth terpisah, itu perubahan arsitektur: definisikan mekanisme introspeksi sesi, ownership subject, dan hubungan data. Memeriksa JWT saja tanpa status sesi tidak memenuhi pencabutan segera A1. Jangan mengakses file SQLite auth melalui shared network volume.

### 3.1 Komponen dan batas kepercayaan

```mermaid
flowchart TD
    F["Flutter Android"] -->|"Google Sign-In"| G["Google Identity"]
    G -->|"ID token"| F
    F -->|"HTTPS /api/v1"| P["Reverse proxy TLS"]
    P --> B["Bun + Express"]
    B --> A["Auth module"]
    B --> T["Task module"]
    A -->|"Public key cache"| G
    A --> D[("SQLite persisten")]
    T --> D
```

- Flutter mengelola interaksi akun resmi, secure storage, state halaman, dan refresh tunggal.
- Auth module memverifikasi Google ID token, menerbitkan token aplikasi, memeriksa sesi, dan mengelola pencabutan.
- Task module mengambil identitas hanya dari middleware. `user_id` dari request tidak diterima.
- SQLite menyimpan data aplikasi dan hash refresh token; tidak menyimpan token Google atau token aplikasi mentah.
- Reverse proxy mengakhiri TLS. IP forwarded hanya dipercaya dari proxy yang dikonfigurasi.

### 3.2 Alur request

`request ID → security headers → body/content-type limit → rate limit → route validation → auth/session check → service → repository → serializer → error handler`.

Endpoint publik auth tertentu tidak memakai middleware access token. Health check tidak melewati batas rate limit pengguna sehingga probe tidak mengganggu pemakaian aplikasi. Pengecekan konektivitas Google tidak dilakukan pada setiap request task.

## 4. Pemetaan fitur ke layar dan API

| Layar/kontrol | Sumber | Kontrak | Perilaku client |
| --- | --- | --- | --- |
| Login dengan Google | P1 FR-01/02, D1 frame 1, A1 | `POST /auth/google` | Cegah tap ganda; Google dibatalkan berarti tidak memanggil backend. |
| Pembukaan kembali aplikasi | A1 | `GET /auth/me` atau `POST /auth/refresh` | Pulihkan sesi; jangan membuka Beranda hanya berdasarkan flag lokal login. |
| Sapaan Halo ... dan avatar | D1 frame 2 | Profil dari login atau `/auth/me` | Nama null memakai sapaan umum; foto null memakai avatar bawaan. |
| Tiga kartu statistik | P1 FR-03, D1 frame 2 | `GET /dashboard` | Render total, pending, completed. |
| Daftar pendek dan Lihat semua | D1 frame 2 | `GET /dashboard`, `GET /tasks` | Ringkasan maksimum lima terbaru; navigasi ke daftar lengkap. |
| Daftar Tugas | P1 FR-04/05, D1 frame 4 | `GET /tasks` | Empty, loading, error, dan load-more terpisah. |
| Semua/Proses/Selesai | P1 FR-15, D1 frame 4 | `status=all/pending/completed` | Reset pagination ketika filter berubah. |
| Tambah Tugas | P1 FR-06–12, D1 frame 3 | `POST /tasks` | Isi form, validasi, kirim satu kali, lalu tampilkan hasil server. |
| Status tugas | P1 FR-13/14, D1 frame 2/4 | `PATCH /tasks/{id}/status` | Kirim boolean tujuan, bukan perintah toggle. |
| Logout | A1; lokasi UI tidak ditetapkan D1 | `POST /auth/logout` | Aksi sesi harus tersedia di UI final; penempatannya keputusan desain. |

## 5. Konvensi API

- Base path `/api/v1`; contoh endpoint selanjutnya relatif terhadap base path.
- Request body `application/json`, maksimum **32 KiB**. Tolak field body yang tidak dikenal.
- Response JSON memakai `snake_case`. Model Dart dapat mempertahankan `camelCase` melalui mapper eksplisit.
- `Authorization: Bearer <app_access_token>` untuk seluruh endpoint domain dan `/auth/me`.
- Token Google hanya masuk `/auth/google`; opaque refresh token hanya di body refresh/logout. Jangan menerima token pada query string.
- Timestamp response ISO 8601 UTC; timestamp database Unix epoch detik. `due_date` adalah date-only, bukan timestamp.
- Semua response yang memuat data pengguna/tugas/token memakai `Cache-Control: no-store`.
- `request_id` UUID dibuat server dan dikirim pada body JSON serta `X-Request-ID`. Response 204 tidak memiliki body tetapi tetap memiliki header request ID.
- ID tugas pada path dan JSON berupa integer positif aman JavaScript, maksimum `9007199254740991`; jangan menerima float, notasi eksponen, atau ID negatif.
- Unknown route `404 NOT_FOUND`; method yang tidak didukung pada route dikenal `405 METHOD_NOT_ALLOWED` dengan `Allow`.
- Semua parameter/field divalidasi sebelum SQL; nilai status dan urutan query berasal dari allowlist.

Success tunggal:

```json
{
  "data": { "id": 42 },
  "request_id": "887114b9-61a8-466d-a4db-b0de977a116b"
}
```

Error:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Periksa kembali data tugas.",
    "details": [{ "field": "title", "message": "Judul wajib diisi." }]
  },
  "request_id": "887114b9-61a8-466d-a4db-b0de977a116b"
}
```

`details` opsional, hanya untuk validasi, tanpa mengembalikan token atau nilai sensitif. Error handler tidak mengirim SQL, path database, stack trace, dan exception provider.

## 6. Autentikasi dan sesi — alignment A1

### 6.1 Kontrak endpoint tetap

| Method | Endpoint | Input autentikasi | Response sukses |
| --- | --- | --- | --- |
| POST | `/auth/google` | Google ID token pada body | 200, user + tokens + is_new_user |
| POST | `/auth/refresh` | Refresh token pada body | 200, tokens |
| GET | `/auth/me` | App access token Bearer | 200, user |
| POST | `/auth/logout` | Refresh token pada body | 204 tanpa body |
| GET | `/health/live` | Publik | 200 |
| GET | `/health/ready` | Publik | 200 atau 503 |

Perubahan dari A1 terbatas pada runtime/driver/build: **Node.js → Bun; driver SQLite → bun:sqlite**. TTL, algoritma, nama field, semantics endpoint, dan kebijakan sesi A1 dipertahankan.

### 6.2 Google login

```json
{
  "id_token": "<google_id_token>",
  "device_name": "Pixel 8"
}
```

- `id_token`: string wajib, tidak kosong, maksimum 16 KiB UTF-8.
- `device_name`: opsional, string maksimum 100 karakter; metadata tampilan, bukan bukti identitas. Jika tidak ada, simpan NULL.
- Gunakan `google-auth-library` dengan `verifyIdToken`, audience dari `GOOGLE_WEB_CLIENT_ID` server dan cache public key. Jangan memakai decode-only atau `tokeninfo` sebagai verifikasi production.
- Verifikasi signature, issuer Google, audience, expiry, dan `sub` tidak kosong. Jika verifikasi key tidak dapat dilakukan karena jaringan/provider, gunakan 503; jangan salah mengklasifikasikannya sebagai token palsu.
- Gunakan verified `sub` untuk `users.google_sub` UNIQUE. Email bukan kunci akun dan bukan dasar auto-link.
- Buat/update profil, sesi, dan hash refresh token dalam transaksi. Dua login bersamaan dengan sub sama harus menghasilkan satu user, dengan sesi terpisah untuk tiap login sukses.
- Akun `disabled` ditolak 403 tanpa sesi baru. Profil berasal dari claims terverifikasi; jangan melakukan fetch otomatis ke URL foto.

Response 200 login/registrasi:

```json
{
  "data": {
    "user": {
      "id": "ec0af1b8-a220-44fc-9f8e-9385bcc74da2",
      "email": "dimas@example.com",
      "email_verified": true,
      "name": "Dimas",
      "picture_url": null,
      "created_at": "2026-11-29T12:00:00.000Z"
    },
    "tokens": {
      "token_type": "Bearer",
      "access_token": "<app_access_token>",
      "expires_in": 900,
      "refresh_token": "<opaque_app_refresh_token>",
      "refresh_expires_at": "2026-12-29T12:00:00.000Z"
    },
    "is_new_user": true
  },
  "request_id": "887114b9-61a8-466d-a4db-b0de977a116b"
}
```

`email`, `name`, `picture_url` nullable; `email_verified=false` bila claim tidak ada. `is_new_user` true hanya untuk request yang berhasil melakukan insert user.

### 6.3 Access token

| Properti | Ketentuan |
| --- | --- |
| Algoritma | HS256, verifier mengunci allowlist ke HS256 |
| Secret | Acak minimal 32 byte, stabil antar restart, berbeda tiap environment |
| TTL default | 900 detik / 15 menit |
| Claims | `sub` UUID user, `sid` UUID sesi, `jti`, `iat`, `exp`, `iss`, `aud` |
| Payload terlarang | Secret, email, Google token, refresh token |
| Verifikasi tambahan | User aktif, sesi milik user, tidak dicabut, belum lewat expiry absolut |

Gunakan library JWT yang diuji pada Bun, misalnya `jose`, dengan konfigurasi eksplisit. Token yang signature/issuer/audience tidak valid adalah `UNAUTHENTICATED`; laporkan `ACCESS_TOKEN_EXPIRED` hanya setelah identitas penerbit/signature/audience valid. User disabled menghasilkan `ACCOUNT_DISABLED`. Sesi dicabut atau sudah berakhir menghasilkan `UNAUTHENTICATED`.

### 6.4 Refresh rotation dan pencabutan

Refresh request:

```json
{ "refresh_token": "<current_app_refresh_token>" }
```

Response 200 berisi `data.tokens` dengan struktur yang sama seperti login dan `request_id`; tidak menyertakan ulang `is_new_user`. Terapkan bentuk input refresh/logout sebagai string token URL-safe tidak kosong dengan batas 512 byte; token baru dihasilkan dari minimal 32 byte acak kriptografis dan di-encode base64url.

1. Hash token masuk dengan SHA-256; database hanya menyimpan hash hex.
2. Mulai transaksi write `BEGIN IMMEDIATE` atau `db.transaction(...).immediate()`.
3. Temukan token/sesi/user; periksa user aktif, revokasi, dan batas absolut sesi.
4. Jika belum dikonsumsi: tandai consumed secara kondisional dan insert hash token baru. Pastikan tepat satu perubahan dan maksimum satu token belum dikonsumsi per sesi.
5. Commit sebelum mengirim token baru. `expires_at` token baru tetap batas absolut sesi awal, **30 hari sejak login**, tidak sliding.
6. Jika token sudah consumed pada sesi aktif: cabut seluruh sesi dengan alasan `refresh_reuse`; **commit pencabutan**, kemudian kirim `401 REFRESH_TOKEN_INVALID` di luar transaksi. Jangan melempar error yang menyebabkan rollback pencabutan.
7. Token tidak dikenal/expired/revoked menghasilkan `401 REFRESH_TOKEN_INVALID`. Akun disabled menghasilkan 403.

Riwayat hash token consumed dipertahankan setidaknya selama sesi masih berlaku agar reuse terdeteksi. Dua refresh bersamaan: paling banyak satu response sukses; request reuse mencabut sesi, sehingga token yang sempat dikembalikan pemenang juga dapat langsung menjadi tidak berlaku. Flutter wajib mencegah kondisi ini dengan satu refresh bersama.

Jika response refresh hilang setelah commit, client tidak dapat memperoleh token pengganti dari hash server. Jangan melakukan retry otomatis dengan token lama; MVP meminta login ulang. Ini konsekuensi A1, bukan error yang boleh diatasi dengan mengabaikan reuse detection.

### 6.5 Profil dan logout

- `GET /auth/me` mengembalikan `data.user` dengan struktur profil di atas setelah verifikasi token/sesi; jangan mengembalikan `google_sub` atau hash token.
- `POST /auth/logout` menerima body `refresh_token`. Bila hash dikenal, termasuk token consumed, cabut sesi terkait dengan alasan `logout`.
- Token berbentuk valid tetapi tidak dikenal, sesi sudah dicabut, atau logout berulang tetap 204. Body invalid tetap 400; jangan mengungkap keberadaan sesi.
- Logout tidak memerlukan access token, tidak mencabut sesi perangkat lain, dan tidak menghapus tugas.
- Pemeriksaan database pada setiap request terlindungi membuat logout berlaku pada request baru walaupun JWT belum expired. Request yang sudah lolos pemeriksaan sebelum pencabutan dapat menyelesaikan pekerjaan yang sedang berjalan.
- Logout lokal tetap dilakukan jika backend tidak terjangkau; client tidak mengklaim sesi server sudah dicabut.

### 6.6 Konfigurasi Flutter/Google

- Android OAuth Client memakai package name serta SHA-1 fingerprint debug/release/Play App Signing sesuai distribusi.
- Web OAuth Client ID dari project Google yang sesuai digunakan sebagai `serverClientId` Flutter dan audience backend. Jangan memakai Android client ID sebagai pengganti audience tanpa mengubah flow yang diverifikasi.
- Google client secret tidak dibutuhkan untuk verifikasi ID token ini; jangan menaruh client secret di Flutter.
- ID token kosong menghentikan login sebelum request backend.
- Refresh token di secure storage platform; access token boleh di memori atau secure storage jika dipersistenkan. Jangan memakai SharedPreferences untuk token.
- Package name, fingerprint, Web Client ID, host API, dan secret aktual adalah input deployment, tidak diisi dengan nilai rekaan.

## 7. Model domain tugas

### 7.1 Resource Task

```json
{
  "id": 42,
  "title": "Tugas Pemrograman Mobile",
  "description": "Menyelesaikan integrasi API Taskmate.",
  "course_name": "Pemrograman Mobile",
  "due_date": "2026-11-30",
  "priority": "high",
  "is_done": false,
  "completed_at": null,
  "created_at": "2026-11-29T12:00:00.000Z",
  "updated_at": "2026-11-29T12:00:00.000Z"
}
```

| Field | Tipe API | Aturan |
| --- | --- | --- |
| `id` | integer | Dibuat database; readonly; integer positif aman JavaScript. |
| `title` | string | Wajib; trim; 1–200 Unicode code point setelah trim; newline/control character ditolak. |
| `description` | string | Opsional input; default `""`; trim; maksimum 5.000 code point; newline/tab diperbolehkan, control character lain ditolak. |
| `course_name` | string/null | Opsional; trim; maksimum 120 code point; kosong dinormalisasi NULL; satu baris. |
| `due_date` | string/null | Opsional; tanggal kalender valid `YYYY-MM-DD`, rentang tahun 1900–2100; kosong string ditolak; omitted/null berarti tanpa deadline. |
| `priority` | enum | Wajib `high`, `medium`, atau `low`; case-sensitive. |
| `is_done` | boolean | Readonly pada create; default false; hanya endpoint status yang mengubah. |
| `completed_at` | string/null | Server timestamp; diisi saat false→true; dibersihkan saat true→false. |
| `created_at`, `updated_at` | string | Server timestamp UTC; readonly. |

Batas panjang, rentang tanggal, dan pagination merupakan keputusan teknis baru. Validasi tanggal harus memeriksa kalender nyata, termasuk leap year; regex saja tidak cukup. Deadline masa lalu boleh disimpan. Tidak ada status tambahan overdue/cancelled dalam MVP.

### 7.2 Pemetaan model Flutter

| Model P1 / UI | Sumber API | Pemetaan |
| --- | --- | --- |
| `TaskItem.id int` | `id` | Langsung sebagai int. |
| `title String` | `title` | Langsung. |
| `description String` | `description` | Langsung, selalu string. |
| `dateLabel String` | `due_date` | Turunan presentasi lokal, contoh `Deadline: 30 Nov 2026`; null menjadi string kosong. |
| `TaskPriority.high` | `priority=high` | Label Tinggi. |
| `TaskPriority.medium` | `priority=medium` | Label Sedang. |
| `TaskPriority.low` | `priority=low` | Label Rendah. |
| `isDone bool` | `is_done` | Langsung boolean. |
| Tambahan `courseName` | `course_name` | Nullable; tampil sebagai baris mata kuliah pada kartu jika terisi. |

`supportingText` tetap mengikuti P1: deskripsi nonkosong → deskripsi; selain itu dateLabel nonkosong → dateLabel; selain itu **Tanpa deskripsi**. Bila kartu mengikuti D1 dengan baris mata kuliah/deadline tersendiri, tampilkan baris tersebut secara terpisah; jangan mengganti makna fallback P1 atau menaruh course_name ke description.

Parsing tanggal kalender dilakukan dengan memisahkan tahun/bulan/hari. Jangan mengubah date-only menjadi UTC midnight lalu `toLocal()`, karena label harinya dapat bergeser. Backend tidak menerima `dateLabel` yang telah diformat.

Pilihan dropdown Mata Kuliah dapat berasal dari konfigurasi UI awal. Nama Manajemen Proyek dan Pemrograman Mobile hanyalah contoh pada desain; bukan master akademik resmi. Backend menyimpan teks tervalidasi tanpa memvalidasi terhadap katalog institusi. Mengelola katalog dinamis memerlukan kontrak tambahan di fase berikutnya.

## 8. Kontrak API domain

Semua endpoint bab ini memerlukan app access token dan scope data berdasarkan `req.auth.userId`. Response task tidak perlu memuat `user_id`.

| Method | Endpoint | Fungsi | Sukses |
| --- | --- | --- | --- |
| GET | `/dashboard` | Statistik dan lima tugas terbaru | 200 |
| GET | `/tasks` | Daftar dengan filter/pagination | 200 |
| POST | `/tasks` | Buat tugas | 201 |
| GET | `/tasks/{id}` | Ambil tugas sendiri | 200 |
| PATCH | `/tasks/{id}/status` | Set selesai/belum selesai | 200 |

### 8.1 POST /tasks

```json
{
  "title": "Tugas Pemrograman Mobile",
  "description": "Menyelesaikan integrasi API Taskmate.",
  "course_name": "Pemrograman Mobile",
  "due_date": "2026-11-30",
  "priority": "high"
}
```

Body minimum sah:

```json
{ "title": "Membaca modul", "priority": "medium" }
```

Server mengisi id, user_id, is_done=false, completed_at=NULL, created_at, updated_at. Response 201 berisi `data.task` dengan seluruh resource Task dan `request_id`. Header `Location: /api/v1/tasks/42`.

Field `id`, `user_id`, `is_done`, `completed_at`, `created_at`, `updated_at`, atau `dateLabel` di body ditolak 400 sebagai field tidak dikenal/readonly. User ID tidak pernah ditentukan device. Form tambah menggunakan status awal tetap Belum dikerjakan.

Create bukan operasi idempotent. Client mencegah tap ganda dan tidak melakukan retry POST otomatis ketika hasil request tidak diketahui. Jika response hilang, tampilkan status belum dapat dipastikan dan muat ulang daftar sebelum pengguna memutuskan membuat lagi. Idempotency key untuk create dapat ditambahkan kemudian; judul sama tetap diperbolehkan dan bukan kunci deduplikasi.

### 8.2 GET /tasks

Contoh `/tasks?status=pending&limit=20`.

| Query | Default | Aturan |
| --- | --- | --- |
| `status` | `all` | `all`, `pending`, `completed`; `pending`=is_done false. |
| `limit` | `20` | Integer 1–100. |
| `cursor` | tidak ada | Opaque base64url, maksimum 512 byte, struktur versi yang tervalidasi. |

Urutan tetap **id DESC** (tugas terbaru dibuat lebih dulu). Tidak ada query sort, pencarian, filter priority, atau filter tanggal di MVP. Unknown/duplicate query parameter ditolak 400. Read tidak mengubah timestamp.

```json
{
  "data": {
    "items": [
      {
        "id": 42,
        "title": "Membaca modul",
        "description": "",
        "course_name": null,
        "due_date": null,
        "priority": "medium",
        "is_done": false,
        "completed_at": null,
        "created_at": "2026-11-29T12:00:00.000Z",
        "updated_at": "2026-11-29T12:00:00.000Z"
      }
    ],
    "pagination": { "limit": 20, "has_more": false, "next_cursor": null }
  },
  "request_id": "887114b9-61a8-466d-a4db-b0de977a116b"
}
```

Implementasi keyset: cursor memuat `{v:1,last_id:42,status:"pending"}` sebelum encoding. Decode/validasi hanya di server; cursor bukan token autentikasi dan bukan secret. Filter cursor harus sama dengan filter request, selain itu 400. Query selalu menambahkan `user_id` dari auth, lalu `id < last_id` bila ada, optional is_done, `ORDER BY id DESC LIMIT limit+1`. Buang item ekstra untuk menentukan has_more; next_cursor menggunakan id item terakhir yang benar-benar dikembalikan. Client tidak menyusun cursor sendiri.

Daftar kosong tetap 200, items=[], has_more=false, next_cursor=null. Insert baru saat pagination tidak ikut halaman lanjutan; refresh dari halaman pertama. Perubahan status dari perangkat lain dapat memindahkan item antarfilter; pagination ini bukan snapshot lintas request. Jangan menggabungkan hasil dari filter/request lama setelah pengguna pindah filter.

### 8.3 GET /tasks/{id}

Query `WHERE id = ? AND user_id = ?`. Sukses mengembalikan `data.task` dan `request_id`. ID sah tetapi tidak ada atau milik pengguna lain selalu `404 TASK_NOT_FOUND`, tanpa membedakan kedua kondisi. ID dengan format tidak sah menghasilkan 400.

Detail endpoint disediakan untuk membaca hasil `Location` dan mengambil ulang status; tidak mengharuskan layar Detail Tugas baru pada Flutter.

### 8.4 PATCH /tasks/{id}/status

```json
{ "is_done": true }
```

Hanya satu field `is_done` boolean JSON asli. String `"true"`, angka 1, null, body kosong, dan field tambahan ditolak 400.

| Sebelum | Request | Sesudah | Timestamp |
| --- | --- | --- | --- |
| Belum selesai | true | Selesai | completed_at dan updated_at = waktu server saat transisi. |
| Selesai | false | Belum selesai | completed_at=NULL; updated_at diperbarui. |
| Selesai | true | Selesai | No-op; completed_at dan updated_at dipertahankan. |
| Belum selesai | false | Belum selesai | No-op; updated_at dipertahankan. |

Operasi set status bersifat idempotent. Read-check-update-read dikerjakan dalam transaksi pendek dengan scope owner, lalu return `data.task` terbaru. Dua perangkat yang mengirim nilai berbeda memakai urutan commit terakhir; optimistic concurrency/version check belum tersedia. Gunakan nilai tujuan, jangan `toggle` di server. UI menonaktifkan kontrol selama request dan merekonsiliasi response server.

Jika gagal 401 karena access expired, client boleh refresh satu kali lalu mengulang operasi set status satu kali. Jangan melakukan retry otomatis create. Setelah sukses, fetch ulang dashboard dan halaman pertama filter aktif; jangan hanya menambah/mengurangi counter lokal.

### 8.5 GET /dashboard

Tanpa query parameter. Sukses:

```json
{
  "data": {
    "summary": { "total": 0, "pending": 0, "completed": 0 },
    "recent_tasks": [],
    "recent_limit": 5
  },
  "request_id": "887114b9-61a8-466d-a4db-b0de977a116b"
}
```

`recent_tasks` berisi maksimal lima resource Task sesuai urutan id DESC. Contoh di atas adalah pengguna tanpa tugas. Pada fixture acceptance test total=2, recent_tasks harus berisi dua task tersebut.

Summary mencakup seluruh tugas pengguna, tidak hanya satu halaman: total=COUNT(*), completed=jumlah is_done=1, pending=total-completed. Pengguna baru: ketiga angka 0 dan array kosong. Ringkasan dan daftar diambil dalam **satu read transaction** agar konsisten pada snapshot yang sama. Jangan memasukkan data contoh desain sebagai data default pengguna.

## 9. Persistensi dan skema SQLite

### 9.1 Konvensi

- Lokasi production `/data/taskmate.sqlite`; folder database bukan folder publik.
- UUID user/sesi/token disimpan TEXT. Task ID memakai INTEGER AUTOINCREMENT.
- Semua timestamp disimpan INTEGER epoch detik; serializer mengubah ke ISO UTC.
- Boolean database INTEGER 0/1; API mengubah menjadi boolean asli.
- `due_date` adalah TEXT nullable date-only; validasi kalender ada pada service.
- Tidak ada soft delete, histori status lengkap, dan field password.

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : memiliki
    SESSIONS ||--o{ REFRESH_TOKENS : merotasi
    USERS ||--o{ TASKS : memiliki
    USERS {
        text id PK
        text google_sub UK
        text status
    }
    SESSIONS {
        text id PK
        text user_id FK
        integer expires_at
        integer revoked_at
    }
    REFRESH_TOKENS {
        text id PK
        text session_id FK
        text token_hash UK
        integer consumed_at
    }
    TASKS {
        integer id PK
        text user_id FK
        text due_date
        text priority
        integer is_done
    }
```

### 9.2 DDL baseline

SQL berikut adalah target migrasi awal. PRAGMA journal_mode dijalankan sebelum transaksi migrasi; migration runner mencatat versi dan checksum. Jika modul auth sudah memiliki database nyata, evaluasi migrasi data secara terpisah; jangan menjalankan CREATE untuk menimpa skema yang ada.

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = FULL;

CREATE TABLE schema_migrations (
  version TEXT PRIMARY KEY NOT NULL,
  checksum TEXT NOT NULL,
  applied_at INTEGER NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0
    CHECK (email_verified IN (0, 1)),
  name TEXT,
  picture_url TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'disabled')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_login_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_name TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  revoked_at INTEGER,
  revocation_reason TEXT CHECK (
    revocation_reason IS NULL OR
    revocation_reason IN ('logout', 'refresh_reuse')
  )
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE refresh_tokens (
  id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE INDEX idx_refresh_tokens_session ON refresh_tokens(session_id);
CREATE UNIQUE INDEX idx_refresh_one_unconsumed
  ON refresh_tokens(session_id) WHERE consumed_at IS NULL;

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT
    CHECK (id BETWEEN 1 AND 9007199254740991),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 5000),
  course_name TEXT CHECK (
    course_name IS NULL OR length(trim(course_name)) BETWEEN 1 AND 120
  ),
  due_date TEXT CHECK (
    due_date IS NULL OR
    (length(due_date) = 10 AND
      due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
  ),
  priority TEXT NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
  is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
  completed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((is_done = 0 AND completed_at IS NULL) OR
         (is_done = 1 AND completed_at IS NOT NULL))
);
CREATE INDEX idx_tasks_user_id ON tasks(user_id, id DESC);
CREATE INDEX idx_tasks_user_status_id ON tasks(user_id, is_done, id DESC);
```

CHECK due_date melindungi bentuk dasar; service tetap menolak tanggal mustahil dan tahun di luar batas. Unique partial index refresh memastikan satu token belum consumed per sesi, tetapi status sesi tetap harus diverifikasi. Email sengaja tidak diberi UNIQUE.

### 9.3 Query dan transaksi

Contoh daftar pending (parameter di-bind, bukan interpolasi):

```sql
SELECT id, title, description, course_name, due_date, priority,
       is_done, completed_at, created_at, updated_at
FROM tasks
WHERE user_id = ? AND is_done = 0 AND id < ?
ORDER BY id DESC
LIMIT ?;
```

Halaman awal menghilangkan kondisi id; filter all menghilangkan is_done. Gunakan beberapa template query tervalidasi; jangan menyisipkan nama kolom dari input.

```sql
SELECT COUNT(*) AS total,
       COALESCE(SUM(CASE WHEN is_done = 1 THEN 1 ELSE 0 END), 0) AS completed
FROM tasks
WHERE user_id = ?;
```

Ketentuan transaksi:

1. Google verification dan pengambilan public key selesai **sebelum** transaksi write. Jangan menahan lock saat menunggu jaringan.
2. Callback transaksi `bun:sqlite` harus sinkron; jangan `await` di dalam callback.
3. Login/upsert+sesi+refresh, refresh rotation, dan perubahan status menggunakan transaksi write atomik.
4. Reuse refresh menghasilkan hasil transaksi bertipe `reused` setelah update revokasi; error HTTP baru dikirim setelah commit.
5. Bind ownership pada semua SELECT/UPDATE task. Jangan query task hanya dengan ID lalu mempercayai user_id dari client.
6. `SQLITE_BUSY` melewati busy_timeout dipetakan 503; jangan loop retry tanpa batas.
7. Database sinkron dapat menahan event loop; query pendek, pagination, dan benchmark wajib. Bun tidak otomatis menjamin TPS lebih tinggi.

Migrasi disimpan sebagai SQL berurutan `001_auth.sql`, `002_tasks.sql` dan registry import statis. Schema_migrations dibuat oleh runner sekali dengan mekanisme bootstrap. Semua SQL skema suatu versi dan pencatatan versinya di-commit bersama. Migrasi yang sudah diterapkan tidak diedit; perubahan berikutnya memakai versi baru.

## 10. Struktur kode dan kontrak internal

```text
taskmate-backend/
  src/
    cli.ts
    server.ts
    app.ts
    config/env.ts
    db/connection.ts
    db/migrate.ts
    db/migrations/001_auth.sql
    db/migrations/002_tasks.sql
    db/migrations/index.ts
    shared/errors.ts
    shared/request-id.ts
    shared/rate-limit.ts
    shared/serialize.ts
    modules/auth/routes.ts
    modules/auth/schema.ts
    modules/auth/google-verifier.ts
    modules/auth/token-service.ts
    modules/auth/service.ts
    modules/auth/repository.ts
    modules/auth/middleware.ts
    modules/tasks/routes.ts
    modules/tasks/schema.ts
    modules/tasks/service.ts
    modules/tasks/repository.ts
    modules/tasks/mapper.ts
    modules/dashboard/routes.ts
    modules/dashboard/service.ts
    ops/backup.ts
    ops/cleanup-sessions.ts
    ops/healthcheck.ts
  tests/
    auth.integration.test.ts
    tasks.integration.test.ts
    dashboard.integration.test.ts
    deployment.smoke.test.ts
  openapi.yaml
  package.json
  bun.lock
  tsconfig.json
  Dockerfile
  .dockerignore
  .env.example
  README.md
```

Daftar ini target deliverable implementasi, bukan file yang telah dibuat oleh dokumen ini. `bun.lock` memakai format yang didukung versi Bun terpilih; bila toolchain lama masih memakai bun.lockb, migrasikan secara eksplisit dan commit lockfile final.

- Route: parsing/validasi, middleware, HTTP mapping; tidak memuat SQL.
- Service: aturan bisnis dan transaksi; menerima user ID tervalidasi.
- Repository: prepared statement dan row DB; tidak mengambil user ID dari request global.
- Mapper: konversi snake_case, boolean, dan timestamp; jangan menyebar row DB langsung ke response.
- Auth middleware: menghasilkan `{userId, sessionId}` terverifikasi.
- Google verifier dan clock/random generator dapat diinjeksi pada test tanpa endpoint bypass production.
- `app.ts` tidak langsung listen agar dapat diuji; `server.ts` mengelola HTTP server dan shutdown.
- `cli.ts` memilih subcommand `serve`, `migrate`, `backup`, `cleanup-sessions`, `healthcheck` yang ikut terkompilasi dalam binary.

Dependensi runtime minimum: `express`, `google-auth-library`, `jose`, `zod`, `helmet`, dan limiter yang kompatibel Bun. Gunakan logger JSON teredaksi, misalnya `pino`, tanpa transport worker tambahan pada binary MVP. Dev dependencies mencakup TypeScript dan type definitions Bun/Express. Pin versi exact dan commit lockfile; dokumen ini tidak menetapkan versi npm yang belum diuji.

## 11. Keamanan, error, dan pembatasan

### 11.1 Status error

| HTTP | Code | Kondisi/perilaku |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | JSON malformed, tipe/enum/tanggal/cursor salah, field/query tidak dikenal. |
| 401 | `GOOGLE_TOKEN_INVALID` | Token Google gagal verifikasi; login Google ulang. |
| 401 | `ACCESS_TOKEN_EXPIRED` | Token aplikasi valid secara signature/issuer/audience tetapi exp lewat; refresh sekali. |
| 401 | `UNAUTHENTICATED` | Token hilang/invalid, sesi dicabut/berakhir, sub-sid tidak cocok. |
| 401 | `REFRESH_TOKEN_INVALID` | Token refresh tidak dikenal/expired/reused atau sesi tidak aktif. |
| 403 | `ACCOUNT_DISABLED` | User dinonaktifkan; hentikan refresh. |
| 404 | `TASK_NOT_FOUND` | Task tidak ada atau bukan milik user. |
| 404 | `NOT_FOUND` | Route tidak dikenal. |
| 405 | `METHOD_NOT_ALLOWED` | Method salah pada route dikenal. |
| 413 | `PAYLOAD_TOO_LARGE` | Body >32 KiB. |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Endpoint body tidak memakai JSON. |
| 429 | `RATE_LIMITED` | Batas request terlampaui; sertakan `Retry-After`. |
| 503 | `AUTH_PROVIDER_UNAVAILABLE` | Verifikasi tidak tersedia karena pengambilan key Google gagal. |
| 503 | `SERVICE_UNAVAILABLE` | SQLite tidak siap/sibuk melewati timeout. |
| 500 | `INTERNAL_ERROR` | Kegagalan internal yang tidak dipetakan. |

### 11.2 Perlindungan

- HTTPS untuk deployment; HTTP hanya development lokal terkontrol.
- Helmet, SQL parameterized, strict schema, body limit, dan error handler terpusat.
- Login/refresh/logout: batas gabungan default 20 request/menit/IP sesuai A1.
- Domain task/dashboard: baseline tambahan 120 request/menit/user setelah auth; limiter awal per IP 300 request/menit pada route terlindungi membatasi request gagal auth. Angka ini asumsi operasional yang perlu diuji pada NAT kampus.
- Limiter memory hanya untuk satu proses dan reset saat restart. Jika butuh replica, desain ulang storage limiter dan database.
- Konfigurasi trust proxy hanya alamat/hop proxy yang benar-benar dipercaya; jangan percaya seluruh X-Forwarded-For dari internet.
- CORS bukan pengamanan API Android; tidak memakai cookie sesi MVP. Flutter web membutuhkan evaluasi tersendiri.
- Judul/deskripsi disajikan sebagai teks biasa di Flutter; jangan interpretasikan sebagai HTML/script.
- Endpoint tidak menerima URL untuk di-fetch server, upload file, atau query SQL.
- Log token/body auth dan header Authorization diredaksi. Jangan log email, nama, judul/deskripsi tugas, raw cursor, dan picture URL secara default.
- Access log menyimpan event/route template, method, HTTP status, latency, request_id, serta user/session ID internal bila diperlukan. Gunakan `/tasks/:id`, bukan URL berisi input mentah.
- Database/backup dibatasi akses filesystem; secret tidak masuk Git, image, build argument, atau log.

## 12. Integrasi Flutter

### 12.1 State dan alur

Flutter dapat mempertahankan setState untuk skala MVP, tetapi pisahkan `AuthRepository`, `TaskRepository`, API client, DTO mapper, dan secure token store dari widget. Data dalam widget adalah hasil fetch, bukan sumber persistensi.

1. Startup: baca secure storage. Tanpa refresh token tampilkan login; dengan token pulihkan sesi sesuai A1.
2. Login: Google Sign-In → backend → simpan pasangan token sebagai satu unit logis → profil → dashboard.
3. Beranda: satu request dashboard untuk statistik dan preview; navigasi Lihat semua menuju daftar.
4. Daftar: filter default Semua; load-more dengan cursor; hasil filter lama tidak boleh menimpa filter baru.
5. Form tambah: title, course opsional, due_date opsional, description opsional, priority wajib. UI boleh mengawali pilihan prioritas Sedang tetapi harus selalu mengirim nilai final. Status awal tetap belum selesai.
6. Setelah create sukses: pakai task server, invalidate/refetch daftar dan dashboard, baru reset form/navigasi. Jika error, pertahankan input.
7. Set status: kirim nilai tujuan; disable aksi per task sementara; gunakan response dan refetch statistik/filter.
8. Logout: backend jika memungkinkan → hapus seluruh token/state lokal → reset Google Sign-In → login.

### 12.2 Refresh dan retry

- Satu proses refresh bersama untuk semua request paralel; request lain menunggu hasilnya.
- Hanya `ACCESS_TOKEN_EXPIRED` memicu refresh otomatis satu kali. Error 401 lain tidak diputar dalam loop.
- Simpan pasangan baru sebelum melanjutkan request. Jika penyimpanan gagal, hentikan alur dan minta login ulang dengan aman.
- 401 refresh: hapus sesi lokal. 403 disabled: hentikan sesi. Gangguan jaringan/503 saat API biasa tidak otomatis menghapus token.
- Timeout/response refresh tidak diketahui setelah request dikirim: jangan retry refresh lama secara buta; meminta login ulang jika token pengganti tidak tersedia.
- Retry otomatis GET yang aman boleh dibatasi satu kali untuk gangguan jaringan, dengan jeda pendek. POST create tidak di-retry otomatis; PATCH set status tidak memakai toggle.
- 429 mengikuti Retry-After. Hindari retry pada 400/404/413/415.

### 12.3 State tampilan wajib

| State | Perilaku |
| --- | --- |
| Loading login/save | Tombol dinonaktifkan; indikator proses. |
| Empty | Pesan belum ada tugas atau belum ada hasil filter. |
| API error | Pesan ramah dan opsi coba lagi yang sesuai jenis operasi. |
| Validasi field | Pesan dekat field; input tidak hilang. |
| Sesi habis | Kembali login, tidak menampilkan data akun lama. |
| Tidak ada jaringan | Jelaskan operasi belum tersimpan; jangan tampilkan keberhasilan palsu. |

Lokasi foto/greeting UI memakai profil Google yang nullable. URL foto tidak diambil backend; client memakai image loader dengan fallback. Jangan menampilkan email atau password contoh yang terlihat pada mockup sebagai data login nyata.

## 13. Konfigurasi dan operasi Bun

| Variabel | Default / ketentuan |
| --- | --- |
| `NODE_ENV` | development / production; nama dipertahankan untuk kompatibilitas library, runtime tetap Bun. |
| `HOST` | `0.0.0.0` di container; localhost dapat dipakai saat lokal. |
| `PORT` | `3000` |
| `DATABASE_PATH` | Lokal `./data/taskmate.sqlite`; production `/data/taskmate.sqlite`. |
| `GOOGLE_WEB_CLIENT_ID` | Wajib untuk serve; audience dari konfigurasi server. |
| `JWT_SECRET` | Wajib untuk serve; minimal 32 byte acak. |
| `JWT_ISSUER` | Wajib; identitas stabil penerbit token. |
| `JWT_AUDIENCE` | Wajib; identitas API Taskmate environment terkait. |
| `ACCESS_TOKEN_TTL_SECONDS` | `900` |
| `REFRESH_TOKEN_TTL_DAYS` | `30`, batas absolut sesi. |
| `AUTH_RATE_LIMIT_PER_MINUTE` | `20` gabungan/IP. |
| `API_RATE_LIMIT_PER_MINUTE` | `120` / user, baseline tambahan. |
| `API_IP_RATE_LIMIT_PER_MINUTE` | `300` pada route terlindungi. |
| `TRUST_PROXY` | Nonaktif kecuali konfigurasi eksplisit proxy tepercaya. |
| `LOG_LEVEL` | info |
| `BACKUP_DIR` | Direktori output backup terpisah; wajib untuk subcommand backup. |

Konfigurasi divalidasi per subcommand: serve membutuhkan Google/JWT/database; migrate/backup/cleanup hanya konfigurasi yang relevan; healthcheck hanya host/port. Hindari CLI healthcheck gagal karena tidak memerlukan secret. Contoh `.env` hanya placeholder. Environment variable dibaca saat runtime, bukan di-inline ke executable saat build.

Perintah target implementasi:

```bash
bun install --frozen-lockfile
bun run typecheck
bun test
bun run src/cli.ts migrate
bun --watch src/cli.ts serve
bun run src/cli.ts backup
bun run src/cli.ts cleanup-sessions
```

`typecheck` menjalankan `tsc --noEmit`; Bun mengeksekusi TypeScript tetapi transpilation bukan type checking. Script dev memakai watch hanya lokal. Production tanpa watch, tanpa PM2 multi-worker, dan tanpa Node runtime fallback.

Startup serve membuka database dengan strict parameter binding, mengaktifkan PRAGMA per koneksi, dan memverifikasi migrasi sudah up-to-date. Gagal startup bila konfigurasi wajib salah, file database tidak dapat dibuka, atau versi skema tidak cocok. Jalankan migrate eksplisit sebelum serve; jangan mengubah skema diam-diam saat menerima traffic.

Health response: `{"status":"ok"}` untuk live, `{"status":"ready"}` untuk ready. Ready memeriksa schema version, koneksi DB melalui SELECT ringan, dan status shutting-down; kegagalan 503 tidak menampilkan detail internal. Google outage tidak otomatis membuat readiness gagal bagi sesi yang sudah aktif.

Shutdown SIGTERM/SIGINT: tandai not-ready, berhenti menerima request baru, tunggu request aktif maksimum 10 detik, tutup koneksi DB, lalu exit. Jangan menghapus WAL/SHM manual. Jika koneksi/response terputus saat mutation, perlakukan outcome sebagai belum diketahui sesuai kebijakan client.

## 14. Build executable dan container

### 14.1 Build

Versi Bun di development/CI/builder harus dipin sama setelah uji kompatibilitas. Jangan memakai tag latest. Framework dan verifikasi Google harus diuji pada versi Bun yang dipilih; kompatibilitas Node API tidak menggantikan pengujian.

```bash
bun build --compile --minify --target=bun-linux-x64-baseline src/cli.ts --outfile dist/taskmate
```

Untuk ARM64 gunakan `--target=bun-linux-arm64` pada build terpisah. Jangan menjalankan executable Linux di macOS untuk menyatakan smoke test lulus. Uji di Linux/container target. Target baseline x64 dipilih agar tidak mengasumsikan CPU deployment mendukung instruksi yang lebih baru.

Executable mengemas kode dan runtime Bun. Ini bukan jaminan seluruh TypeScript menjadi native machine code AOT atau program menjadi fully static; dependency OS/ABI tetap harus cocok. Runtime Node dan install Bun terpisah tidak diperlukan pada runner jika seluruh dependensi berhasil dibundel dan smoke test lulus. Perintah compile ini tidak menyertakan database pengguna.

Migrasi dibundel melalui import statis, misalnya:

```typescript
import authSql from './001_auth.sql' with { type: 'text' };
import tasksSql from './002_tasks.sql' with { type: 'text' };
export const migrations = [
  { version: '001_auth', sql: authSql },
  { version: '002_tasks', sql: tasksSql },
];
```

Jangan membaca folder SQL relatif yang tidak ikut image. Database production dibuka dari DATABASE_PATH; jangan import `.sqlite` sebagai embedded asset. Hindari dynamic require, worker transport logger, dan native addon tak perlu; smoke test harus menangkap dependensi yang belum dibundel.

### 14.2 Dockerfile acuan

Contoh berikut adalah template untuk source yang akan diimplementasikan, **belum merupakan image yang telah dibangun**. Build argument harus diberi image reference versi+digest hasil pemilihan CI. Runner memakai distroless `cc-debian12:nonroot` yang sesuai target Linux x64, lalu dipin digest. Verifikasi ABI executable serta akses HTTPS/key Google di runner tersebut.

```dockerfile
# syntax=docker/dockerfile:1
ARG BUN_IMAGE
ARG RUNNER_IMAGE
FROM ${BUN_IMAGE} AS build
WORKDIR /build
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY tsconfig.json ./
COPY src ./src
RUN bun build --compile --minify --target=bun-linux-x64-baseline src/cli.ts --outfile /out/taskmate
RUN mkdir -p /out/data && chown 65532:65532 /out/data

FROM ${RUNNER_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATABASE_PATH=/data/taskmate.sqlite
COPY --from=build --chown=65532:65532 /out/taskmate /app/taskmate
COPY --from=build --chown=65532:65532 /out/data /data
USER 65532:65532
EXPOSE 3000
ENTRYPOINT ["/app/taskmate"]
CMD ["serve"]
```

Ketentuan deployment:

- Build Linux amd64 contoh harus memakai platform builder/runner yang sesuai. ARM64 memerlukan target dan smoke test ARM64 tersendiri.
- Final image hanya binary dan OS libraries/CA yang diperlukan; tidak menyalin node_modules, source, npm, compiler, atau development tooling.
- `.dockerignore` mencakup `.env*` selain example bila dibutuhkan, data/, backups/, node_modules/, .git/, log, dan artefak lokal yang tidak perlu.
- Tidak mengasumsikan scratch/Alpine kompatibel dengan binary glibc. Runner final diputuskan melalui uji dependency OS, DNS, TLS, Google verifier, SQLite, dan SIGTERM.
- Mount `/data` sebagai volume lokal persisten writable oleh UID/GID 65532. Root filesystem dapat read-only dengan writable `/data` dan tmpfs `/tmp` bila diperlukan.
- Mount menimpa permission direktori image; siapkan ownership volume pada provisioning. Jangan menjalankan container sebagai root untuk mengatasi permission.
- Satu replica. Deployment memakai stop/start atau strategi Recreate agar dua versi aplikasi tidak menulis database yang sama secara bersamaan.
- Jalankan subcommand `migrate` pada volume yang sama sebelum `serve`; backup dahulu untuk perubahan skema.
- Probe HTTP dari orchestrator ke `/api/v1/health/live` dan `/api/v1/health/ready`. Runner distroless tidak diasumsikan memiliki curl/shell. Alternatif Docker healthcheck memakai binary `/app/taskmate healthcheck` setelah subcommand tersebut diimplementasikan.
- Limit awal untuk uji: 0,5 CPU / 256 MiB, lalu sesuaikan hasil pengukuran. Ini baseline uji, bukan jaminan kapasitas.
- Catat compressed/uncompressed image size, ukuran binary, peak RSS, dan startup time. Tidak menetapkan klaim ukuran image/TPS sebelum build dan benchmark aktual.

CI menjalankan typecheck/test pada source, membangun binary/image, lalu smoke test **binary dalam final image tanpa Bun/Node tambahan**. Jangan menyatakan native build berhasil hanya karena source dapat berjalan dengan `bun run`.

## 15. Backup, cleanup, dan pemulihan

### 15.1 Backup

- Backup harian, retensi default 7 hari, salinan di media/host terpisah dari disk database.
- Gunakan mekanisme snapshot SQLite yang konsisten dengan WAL. Untuk `bun:sqlite`, pilihan implementasi MVP adalah `VACUUM INTO` ke file baru dengan path yang dikontrol operator; fitur ini menghasilkan snapshot konsisten, tetapi perlu ruang disk dan pengujian dampak latency.
- Jangan `cp taskmate.sqlite` saat WAL aktif. Jangan mengabaikan file WAL sebagai data yang mungkin belum masuk file utama.
- Path backup ditentukan konfigurasi/CLI operator, tidak diekspos endpoint publik. File tujuan baru/unik; jangan overwrite backup diam-diam.
- Setelah snapshot, periksa `PRAGMA integrity_check` dan `foreign_key_check` pada backup, lalu simpan metadata waktu/checksum dan pindahkan salinan ke lokasi terpisah.
- Backup mengandung akun/tugas/hash token: akses dibatasi dan dienkripsi bila disimpan di layanan eksternal. Jangan mencatat secret/JWT key ke file backup data.

### 15.2 Restore

1. Hentikan layanan dan semua writer; simpan database saat ini sebagai rollback copy konsisten.
2. Restore backup ke lokasi terisolasi dan periksa integrity/foreign keys serta versi migrasi.
3. Sesuaikan ownership volume, pindahkan database hasil restore saat layanan berhenti, dan hindari WAL/SHM lama yang tidak cocok.
4. Jalankan migrasi kompatibel bila dibutuhkan, lalu serve dan smoke test akun/tugas.
5. **Cabut seluruh sesi hasil restore sebelum membuka traffic** karena backup dapat menghidupkan kembali sesi yang sebelumnya sudah logout dan kehilangan histori refresh rotation terbaru. Pengguna login Google ulang; ini pengecualian pemulihan yang tidak memengaruhi restart normal.

Target awal RPO 24 jam dan RTO 1 jam mengikuti A1 sebagai target yang harus dibuktikan lewat latihan restore, bukan hasil yang sudah tercapai.

### 15.3 Cleanup

CLI cleanup harian menghapus sesi dengan `expires_at < now - 7 hari` beserta token melalui cascade, sesuai retensi A1. Jangan membersihkan hash token consumed pada sesi yang masih aktif atau belum melewati retensi. Cleanup tidak menghapus task/user. Operasi dibatasi batch untuk menghindari lock panjang; jadwal ini dikelola deployment, bukan reminder ChatGPT.

Log teredaksi retensi maksimal 14 hari untuk pilot. Cache state UI dan memory limiter boleh hilang saat restart; database, secret stabil, dan sesi normal harus tetap tersedia.

## 16. Target non-fungsional dan observabilitas

| Aspek | Target rancangan / validasi |
| --- | --- |
| Ownership | Seluruh task/dashboard hanya membaca atau menulis data user terautentikasi. |
| Persistensi | Tugas dan sesi valid tetap ada setelah restart dengan volume dan secret yang sama. |
| Kinerja auth | Mengikuti A1: p95 me <200 ms; login <2 detik dengan public-key cache hangat, 20 request bersamaan. |
| Kinerja domain | Target tambahan p95 daftar/dashboard/set status <300 ms, 20 request bersamaan, 1.000 tugas/user pada lingkungan uji yang dicatat. |
| Kapasitas awal | Satu proses; belum ada jaminan TPS/SLA availability sebelum pengukuran. |
| Konsistensi | Insert/status ter-commit atomik; summary+recent dalam snapshot read yang sama. |
| Recovery | Backup harian dan satu latihan restore sebelum pilot. |
| Resource | Ukur CPU, RSS, disk/WAL, startup, lock contention, dan ukuran artefak. |

Uji mencatat Bun/package versions, OS/architecture, CPU/memory limit, storage, jumlah user/task, concurrency, cache hangat/dingin, throughput, p50/p95/p99, error rate, dan SQLITE_BUSY. Pisahkan waktu Google UI dan jaringan perangkat dari latency backend. Jangan memakai benchmark umum Bun untuk menyatakan peningkatan TPS Taskmate.

Log event: login_success/failure, refresh_success/reuse, logout, task_created/status_changed, migration_failure, backup_result, SQLITE_BUSY, request_error. Hindari label metrik user_id/task_id/request_id yang berkardinalitas tinggi. Request ID tersedia untuk penelusuran insiden tanpa membocorkan konten tugas.

## 17. Acceptance criteria dan rencana verifikasi

Pemetaan task mengacu ID P1; ID auth merujuk A1 dan tidak boleh tertukar karena keduanya memakai penomoran FR/AC sendiri.

| ID test | Referensi | Skenario dan hasil wajib |
| --- | --- | --- |
| TM-01 | P1 FR-01/02; A1 AC-01/02 | Login Google baru menghasilkan satu user; login lagi sub sama memakai user ID yang sama. |
| TM-02 | A1 AC-03/04/05/14 | Login paralel tidak menduplikasi user; token palsu/claims salah ditolak tanpa mutasi; provider gagal menghasilkan 503. |
| TM-03 | A1 AC-06/07/19/20 | Token hilang, sub-sid salah, sesi expired/revoked, dan akun disabled ditolak pada endpoint domain juga. |
| TM-04 | A1 AC-08/09/10/16 | Refresh sukses berotasi; reuse commit pencabutan; request paralel maksimal satu sukses; response hilang tidak memicu loop retry. |
| TM-05 | A1 AC-11/12 | Logout idempotent; access token sesi langsung ditolak pada request baru; sesi device lain tetap berlaku. |
| TM-06 | P1 AC-05/08; FR-07–13 | Create dengan title+priority minimum mengembalikan 201, id int, description kosong, due_date null, is_done false. |
| TM-07 | P1 AC-06/07 | high/medium/low tersimpan dan dipetakan Tinggi/Sedang/Rendah. Enum lain ditolak 400. |
| TM-08 | P1 AC-09; FR-14 | Set false→true mengisi completed_at; true→false menghapusnya; set nilai sama tidak mengubah timestamp. |
| TM-09 | P1 AC-10/11 | Deskripsi kosong memakai dateLabel; keduanya kosong menampilkan Tanpa deskripsi. Test ini di mapper/UI Flutter. |
| TM-10 | P1 FR-04/05/15; D1 | Semua/Proses/Selesai mengembalikan data yang sesuai; empty list 200; pagination tanpa duplikasi untuk dataset stabil. |
| TM-11 | D1 dashboard | Counts benar pada dataset campuran, termasuk semua 0; recent maksimal lima dan milik user yang sama. |
| TM-12 | Keamanan ownership | User B tidak melihat task A di list/detail/dashboard dan tidak bisa mengubah status; detail/status menghasilkan 404. |
| TM-13 | Validasi | Blank title, panjang berlebih, boolean string, field user_id/is_done create, unknown query, tanggal mustahil, dan cursor rusak ditolak 400. |
| TM-14 | P1 tanggal | 2028-02-29 sah; 2026-02-29 tidak sah; null sah; tanggal masa lalu sah; label hari sama pada timezone device berbeda. |
| TM-15 | Persistensi; A1 AC-13 | Restart dengan DB/secret sama mempertahankan task, akun, dan sesi aktif; logout tidak menghapus task. |
| TM-16 | A1 AC-15/17 | Body >32 KiB menghasilkan 413, media type salah 415, limit 429; log/DB tidak memuat token mentah. |
| TM-17 | Transaksi | Kegagalan insert refresh/task tidak meninggalkan data setengah jadi; ownership masuk predicate; busy_timeout dipetakan 503. |
| TM-18 | Operasional | Migrate dua kali aman; checksum mismatch gagal jelas; ready gagal bila schema tidak cocok. |
| TM-19 | A1 AC-18; pemulihan | Backup WAL konsisten, restore lolos integrity/foreign key; tugas kembali; sesi hasil restore dicabut sebelum traffic. |
| TM-20 | Bun deployment | Final image menjalankan binary tanpa node_modules/runtime terpisah; migrasi SQL tersedia; SQLite writable; HTTPS Google, health, SIGTERM lolos. |
| TM-21 | Kinerja | Ukur target bab 16 dengan workload/environment terdokumentasi; tidak menganggap target lulus tanpa hasil. |
| TM-22 | Flutter end-to-end | Login → tambah → filter → selesai → dashboard berubah → restart → data tetap ada → logout → login akun sama → tugas kembali. |

Gunakan `bun test` dengan SQLite sementara berbasis file untuk test WAL/transaksi/restart; in-memory dapat dipakai untuk unit test murni. Mock/inject Google verifier untuk test service, lalu uji verifier dengan signature/claims fixture dan transport key terkontrol. CI tidak memakai akun Google nyata dan tidak memasukkan bypass verification ke production.

Uji refresh race memakai request paralel; bila perlu uji lock melalui dua koneksi database sementara. Kontrak status idempotent diuji dengan waktu tetap/injected clock. Smoke test login Google nyata di Android development tetap diperlukan untuk package/fingerprint/audience, karena test backend tidak membuktikan konfigurasi perangkat.

## 18. Tahapan dan deliverable implementasi

| Tahap | Hasil | Kriteria keluar |
| --- | --- | --- |
| 1. Fondasi | Bun toolchain pinned, konfigurasi, repository SQLite, migrasi, health/error | DB baru dapat dimigrasi; invalid config/schema gagal jelas. |
| 2. Auth | Google verifier, user/session, JWT, refresh/logout, limiter | Acceptance A1 yang relevan lulus termasuk reuse dan session check. |
| 3. Task API | Create/list/detail/status, ownership, validasi | CRUD parsial MVP dan isolasi dua user lulus. |
| 4. Dashboard/Flutter | Counts/recent, mapper, form prioritas, Google-only UI, refresh bersama | Alur TM-22 berjalan pada Android. |
| 5. Operasi | Binary/container, backup/restore/cleanup, observability | Final image smoke test dan restore drill lulus. |
| 6. Serah terima | OpenAPI, README, env example, hasil test/benchmark | Developer lain dapat menjalankan layanan dari source dan binary. |

Deliverable:

1. Source backend Bun + Express + TypeScript dan lockfile.
2. Migrasi auth/task, registry SQL yang terbundel, dan repository prepared statement.
3. Kontrak OpenAPI `/api/v1` dengan DTO, seluruh status error, dan contoh request/response.
4. `.env.example`, README integrasi Flutter/Google, petunjuk server, volume, dan proxy.
5. Test integrasi auth/domain, ownership, transaksi, dan smoke test final image.
6. Dockerfile, binary per target platform, image pinned, dan laporan ukuran/resource aktual.
7. Prosedur backup/restore/cleanup serta catatan hasil latihan recovery.

Dokumen Markdown ini adalah deliverable spesifikasi. Source backend, OpenAPI YAML terpisah, executable, container, dan hasil pengujian di atas merupakan pekerjaan implementasi berikutnya, bukan artefak yang sudah disertakan.

## 19. Keputusan terbuka dan risiko

| Topik | Baseline dokumen | Jika kebutuhan berubah |
| --- | --- | --- |
| Email/password pada Figma | Dihilangkan dari flow aktif, mengikuti A1 Google-only | Login password membutuhkan PRD auth baru; jangan menambah endpoint diam-diam. |
| Status pada form create | Tetap belum selesai | Membolehkan create selesai perlu perubahan kontrak dan AC P1. |
| Mata kuliah | Teks opsional, katalog UI bukan data institusi | Katalog dinamis/relasi akademik perlu model dan endpoint baru. |
| Priority hilang pada desain | Tambahkan pilihan tiga tingkat | Jangan menghilangkan fitur P0 P1 karena mockup belum memuatnya. |
| Edit/hapus tugas | Tidak masuk MVP | Rancang authorization, concurrency, dan acceptance criteria saat ditambahkan. |
| Deadline tanpa jam | Date-only, opsional | Jam/notifikasi perlu timezone dan scheduler yang terdefinisi. |
| Tidak ada offline queue | Operasi write memerlukan jaringan | Offline sync perlu ID strategy, retry idempotent, dan konflik lintas device. |
| Create response hilang | Tidak retry otomatis; reload daftar | Tambahkan Idempotency-Key persisten bila dibutuhkan. |
| Restore data lama | Wajib invalidate sesi hasil restore | Pisahkan data/session recovery bila kebutuhan lebih ketat. |
| SQLite write contention | Single instance, query pendek dan monitoring | Evaluasi PostgreSQL sebelum scale horizontal. |
| Bun/library compatibility | Versi pinned dan test source+binary | Ganti implementasi kompatibel tanpa mengubah auth contract. |
| Fingerprint/audience salah | Smoke test Android sebelum pilot | Koreksi konfigurasi, jangan melemahkan token verification. |

## 20. Referensi teknis resmi

Sumber P1/D1/A1 menetapkan kebutuhan produk. Referensi berikut mendasari pilihan API/platform; angka limit, skema task, dan target operasional adalah keputusan rancangan dokumen ini.

- [T1 — Bun: Express](https://bun.sh/guides/ecosystem/express): acuan menjalankan Express pada Bun.
- [T2 — Bun: SQLite](https://bun.sh/docs/runtime/sqlite): driver bawaan, prepared statement, dan transaksi sinkron.
- [T3 — Bun: Single-file executable](https://bun.sh/docs/compiler/executables): compile dan target platform binary.
- [T4 — Google: Authenticate with a backend server](https://developers.google.com/identity/sign-in/android/backend-auth): ID token dan verifikasi backend.
- [T5 — SQLite WAL](https://www.sqlite.org/wal.html): penggunaan disk lokal dan batas konkurensi WAL.
- [T6 — SQLite VACUUM INTO](https://www.sqlite.org/lang_vacuum.html): snapshot konsisten untuk backup.
- [T7 — GoogleContainerTools distroless](https://github.com/GoogleContainerTools/distroless/blob/main/README.md): runner minimal dan user nonroot.
- [T8 — Flutter google_sign_in_android](https://pub.dev/packages/google_sign_in_android): konfigurasi Android/serverClientId, juga dirujuk A1.
- [T9 — IETF RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html): prinsip refresh token protection, juga dirujuk A1; API Taskmate bukan authorization server OAuth lengkap.

Referensi online diperiksa untuk Bun, Google backend auth, SQLite WAL/VACUUM, dan distroless saat penyusunan. Pin versi implementasi serta uji dependency yang nyata; tidak menafsirkan nomor versi yang ditampilkan situs sebagai versi yang sudah lolos pengujian proyek.

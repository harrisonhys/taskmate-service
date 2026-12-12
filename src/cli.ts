import { ConfigError, loadBackupConfig, loadDatabaseConfig } from './config/env.ts';
import { openDatabase } from './db/connection.ts';
import { MigrationError, runMigrations } from './db/migrate.ts';
import { runBackup } from './ops/backup.ts';
import { cleanupSessions, revokeAllSessions } from './ops/cleanup-sessions.ts';
import { healthcheck } from './ops/healthcheck.ts';
import { serve } from './server.ts';

const USAGE = `Penggunaan: taskmate <perintah>

  serve                Jalankan server HTTP
  migrate              Terapkan migrasi database
  backup               Buat snapshot database ke BACKUP_DIR
  cleanup-sessions     Hapus sesi kedaluwarsa > 7 hari
  revoke-all-sessions  Cabut semua sesi aktif (wajib setelah restore)
  healthcheck          Cek /health/ready (exit 0 bila siap)`;

async function main(command: string | undefined): Promise<void> {
  switch (command) {
    case 'serve':
      await serve();
      return;

    case 'migrate': {
      const config = loadDatabaseConfig();
      const db = openDatabase(config.databasePath);
      try {
        const applied = runMigrations(db);
        console.log(applied.length ? `Migrasi diterapkan: ${applied.join(', ')}` : 'Database sudah up-to-date.');
      } finally {
        db.close();
      }
      return;
    }

    case 'backup': {
      const result = runBackup(loadBackupConfig());
      console.log(JSON.stringify({ event: 'backup_result', ok: true, ...result }));
      return;
    }

    case 'cleanup-sessions': {
      const db = openDatabase(loadDatabaseConfig().databasePath);
      try {
        console.log(`Sesi dihapus: ${cleanupSessions(db)}`);
      } finally {
        db.close();
      }
      return;
    }

    case 'revoke-all-sessions': {
      const db = openDatabase(loadDatabaseConfig().databasePath);
      try {
        console.log(`Sesi dicabut: ${revokeAllSessions(db)}`);
      } finally {
        db.close();
      }
      return;
    }

    case 'healthcheck':
      process.exit((await healthcheck()) ? 0 : 1);
      return;

    default:
      console.error(USAGE);
      process.exit(command === undefined ? 0 : 2);
  }
}

main(process.argv[2]).catch((err) => {
  if (err instanceof ConfigError || err instanceof MigrationError || err instanceof Error) {
    console.error(err.message);
  } else {
    console.error('Kesalahan tidak dikenal.');
  }
  process.exit(1);
});

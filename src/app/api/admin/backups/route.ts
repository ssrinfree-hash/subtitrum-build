import { NextRequest } from 'next/server';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { getDb } from '@/db';
import { runMaintenanceOnce } from '@/lib/maintenance';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { writeAudit } from '@/lib/audit';

/** GET /api/admin/backups — список копий; POST — сделать копию сейчас. */
export async function GET(req: NextRequest) {
  const auth = requireApiUser(req, { role: 'admin', csrf: false });
  if (!auth.ok) return auth.res;
  const db = getDb();
  const dbPath = String((db.prepare('PRAGMA database_list').all()[0] as Record<string, unknown> | undefined)?.file ?? '');
  const dir = dbPath ? path.dirname(dbPath) : '';
  const backups: Array<{ name: string; size: number; mtime: number }> = [];
  if (dir) {
    try {
      for (const f of readdirSync(path.join(dir, 'backups'))) {
        const st = statSync(path.join(dir, 'backups', f));
        backups.push({ name: f, size: st.size, mtime: st.mtimeMs });
      }
    } catch { /* папки ещё нет */ }
  }
  backups.sort((a, b) => b.mtime - a.mtime);
  return jsonOk({ backups, db_path_exists: Boolean(dbPath) });
}

export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { role: 'admin', bucket: 'admin-backups', limit: 5, windowMs: 3600_000 });
  if (!auth.ok) return auth.res;
  try {
    runMaintenanceOnce();
    writeAudit(req, auth.user.id, 'backup:manual', 'system', null, {});
    return jsonOk({ message: 'Backup выполнен (checkpoint WAL + копия БД + чистка)' });
  } catch (e) {
    return jsonError(500, 'backup_failed', (e as Error).message);
  }
}

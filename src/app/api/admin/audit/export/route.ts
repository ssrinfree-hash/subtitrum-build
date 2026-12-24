import { NextRequest } from 'next/server';
import { auditQuery } from '@/lib/audit';
import { jsonError, requireApiUser } from '@/lib/auth/guard';

/** GET /api/admin/audit/export — экспорт журнала в CSV (неизменяемые записи, ТЗ §14). */
export async function GET(req: NextRequest) {
  const auth = requireApiUser(req, { role: 'admin', csrf: false, bucket: 'audit-export', limit: 10, windowMs: 3600_000 });
  if (!auth.ok) return auth.res;

  const url = new URL(req.url);
  const limit = Math.min(parseInt(url.searchParams.get('limit') ?? '5000', 10) || 5000, 50_000);
  const rows = auditQuery({
    actorId: url.searchParams.get('actor') ?? undefined,
    action: url.searchParams.get('action') ?? undefined,
    limit,
    offset: 0,
  }) as Array<Record<string, unknown>>;

  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = 'id,actor_id,action,entity_type,entity_id,ip_hash,created_at,metadata';
  const lines = rows.map((r) => [r.id, r.actor_id, r.action, r.entity_type, r.entity_id, r.ip_hash, new Date(Number(r.created_at)).toISOString(), r.metadata_json].map(esc).join(';'));
  const csv = '\uFEFF' + header + '\n' + lines.join('\n');
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="subtitrum-audit.csv"',
    },
  });
}

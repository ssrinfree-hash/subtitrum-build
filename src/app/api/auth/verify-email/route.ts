import { NextRequest } from 'next/server';
import { z } from 'zod';
import { confirmVerification } from '@/lib/mail-verification';
import { jsonOk, jsonError, rateLimited, reqIp } from '@/lib/auth/guard';
import { limitIp } from '@/lib/auth/rate-limit';

const schema = z.object({ token: z.string().min(20).max(200) });

export async function POST(req: NextRequest) {
  const rl = limitIp(reqIp(req), 'verify-email', 10, 3600_000);
  if (!rl.ok) return rateLimited(rl);
  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Некорректная ссылка');
  const ok = await confirmVerification(parsed.data.token);
  if (!ok) return jsonError(400, 'invalid_token', 'Ссылка недействительна или истекла');
  return jsonOk({ message: 'Email подтверждён' });
}

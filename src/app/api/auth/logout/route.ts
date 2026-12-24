import { NextRequest } from 'next/server';
import { revokeCurrent } from '@/lib/auth/session';
import { jsonOk } from '@/lib/auth/guard';

export async function POST(req: NextRequest) {
  revokeCurrent(req.cookies.get('st_session')?.value ?? null);
  return jsonOk({});
}

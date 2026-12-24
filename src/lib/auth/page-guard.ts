import { redirect } from 'next/navigation';
import { getSessionUser, roleLevel, type SessionUser } from './session';

/** Guard для страниц (server components): не залогинен — на /login. */
export async function requirePageUser(nextPath?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login${nextPath ? `?next=${encodeURIComponent(nextPath)}` : ''}`);
  if (user.status === 'banned') redirect('/banned');
  if (user.status === 'deleted') redirect('/login');
  return user;
}

export async function requirePageRole(role: string, nextPath?: string): Promise<SessionUser> {
  const user = await requirePageUser(nextPath);
  if (roleLevel(user.role) < roleLevel(role)) redirect('/dashboard?error=forbidden');
  return user;
}

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Автовыход из админки через 30 минут бездействия (ТЗ §14). */
export default function AdminIdleLogout() {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        router.replace('/login?next=/admin');
      }, 30 * 60 * 1000);
    };
    reset();
    for (const ev of ['mousemove', 'keydown', 'click', 'scroll'] as const) {
      window.addEventListener(ev, reset, { passive: true });
    }
    return () => {
      clearTimeout(timer);
      for (const ev of ['mousemove', 'keydown', 'click', 'scroll'] as const) {
        window.removeEventListener(ev, reset);
      }
    };
  }, [router]);
  return null;
}

import type { Metadata, Viewport } from 'next';
import { Manrope, Inter, JetBrains_Mono } from 'next/font/google';
import { getSessionUser } from '@/lib/auth/session';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import { getSetting } from '@/lib/settings';
import { activeAnnouncement } from '@/lib/data/public';
import './globals.css';

const head = Manrope({ subsets: ['latin', 'cyrillic'], variable: '--font-head', display: 'swap' });
const body = Inter({ subsets: ['latin', 'cyrillic'], variable: '--font-body', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });

export async function generateMetadata(): Promise<Metadata> {
  const title = getSetting('seo_title') || 'Субтитрум — субтитры на языке оригинала';
  const description = getSetting('seo_description') || 'Автоматическая AI-транскрипция аниме и видео в субтитры на языке оригинала. Без перевода.';
  return {
    title: { default: title, template: '%s — Субтитрум' },
    description,
    robots: { index: true, follow: true },
    icons: { icon: '/icon.svg' },
  };
}

export const viewport: Viewport = {
  themeColor: '#070A11',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [user, announcement] = await Promise.all([
    getSessionUser().catch(() => null),
    activeAnnouncement(),
  ]);

  return (
    <html lang="ru" className="dark">
      <body className={`${head.variable} ${body.variable} ${mono.variable} font-body bg-aurora min-h-screen`}>
        {announcement ? (
          <div
            role="status"
            className={`px-4 py-2 text-sm text-center ${
              announcement.level === 'danger' ? 'bg-danger/10 text-danger' : announcement.level === 'warn' ? 'bg-warn/10 text-warn' : 'bg-accent/10 text-accent'
            }`}
          >
            <strong>{announcement.title}</strong> {announcement.body}
          </div>
        ) : null}
        <Header user={user} />
        <main className="pb-24 md:pb-12">{children}</main>
        <Footer />
        <MobileNav user={user} />
      </body>
    </html>
  );
}

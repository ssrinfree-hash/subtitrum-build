import type { Config } from 'tailwindcss';

/**
 * Дизайн-система «Субтитрум». Тёмная тема по умолчанию, светлая — через класс .light на <html>.
 * Палитра зафиксирована в ТЗ: фон #070A11, поверхности, акценты cyan/violet.
 */
const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#070A11',
        surface: '#0D1320',
        raised: '#121A2A',
        line: 'rgba(255,255,255,0.08)',
        txt: '#E8EEF8',
        muted: '#8D9AB0',
        accent: '#5EEAD4',
        accent2: '#67E8F9',
        violet: '#A78BFA',
        ok: '#34D399',
        warn: '#FBBF24',
        danger: '#FB7185',
        link: '#7DD3FC',
      },
      fontFamily: {
        head: ['var(--font-head)', 'system-ui', 'sans-serif'],
        body: ['var(--font-body)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        card: '16px',
        btn: '12px',
      },
      boxShadow: {
        card: '0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.35)',
        'card-hover': '0 1px 0 rgba(255,255,255,0.06) inset, 0 12px 32px rgba(0,0,0,0.45)',
      },
      transitionTimingFunction: {
        out: 'ease-out',
      },
      maxWidth: {
        shell: '1180px',
      },
    },
  },
  plugins: [],
};

export default config;

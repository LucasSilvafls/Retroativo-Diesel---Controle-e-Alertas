import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Retroativo Automático - Casagrande Gestão Contratual',
  description:
    'Plataforma de acompanhamento de reajuste tarifário, memória de cálculo oficial e série histórica ANP do Diesel S-10.',
  openGraph: {
    title: 'Retroativo Automático - Casagrande Gestão Contratual',
    description:
      'Plataforma de acompanhamento de reajuste tarifário, memória de cálculo oficial e série histórica ANP do Diesel S-10.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Retroativo Automático - Casagrande Gestão Contratual',
    description:
      'Plataforma de acompanhamento de reajuste tarifário, memória de cálculo oficial e série histórica ANP do Diesel S-10.',
  },
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var raw = window.localStorage.getItem('retroativo_theme_v1');
    var stored = null;
    if (raw) {
      try { stored = JSON.parse(raw); } catch (e) { stored = raw; }
    }
    var isDark = stored === 'dark' || (stored !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', Boolean(isDark));
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className="scroll-smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}

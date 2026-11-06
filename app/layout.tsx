import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Retroativo Automático - Reajuste Tarifário Eldorado Brasil | Casagrande',
  description:
    'Sistema de apuração contínua de variação de combustível ANP Diesel S-10, disparo de gatilho contratual, memória de cálculo analítica e homologação de virada de base para Eldorado Brasil Celulose.',
  openGraph: {
    title: 'Retroativo Automático - Reajuste Tarifário Eldorado Brasil | Casagrande',
    description:
      'Sistema de apuração contínua de variação de combustível ANP Diesel S-10, disparo de gatilho contratual, memória de cálculo analítica e homologação de virada de base para Eldorado Brasil Celulose.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Retroativo Automático - Reajuste Tarifário Eldorado Brasil | Casagrande',
    description:
      'Sistema de apuração contínua de variação de combustível ANP Diesel S-10, disparo de gatilho contratual, memória de cálculo analítica e homologação de virada de base para Eldorado Brasil Celulose.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className="dark scroll-smooth">
      <body
        className="font-sans antialiased min-h-screen bg-[#0c1017] text-[#f8fafc] selection:bg-emerald-500/30 transition-colors duration-200"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}

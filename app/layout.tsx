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

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className="scroll-smooth" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}

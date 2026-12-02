import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Figtree, Zilla_Slab } from 'next/font/google';
import { RegistrarServiceWorker } from '@/components/registrar-sw';
import './globals.css';

const titulo = Zilla_Slab({ subsets: ['latin'], weight: ['500', '700'], variable: '--fonte-titulo' });
const texto = Figtree({ subsets: ['latin'], variable: '--fonte-texto' });

export const metadata: Metadata = {
  title: { default: 'DJ Boss', template: '%s · DJ Boss' },
  description: 'Gestão da operação artística de DJ Boss.',
  applicationName: 'DJ Boss',
  appleWebApp: { capable: true, title: 'DJ Boss', statusBarStyle: 'default' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#7a3f22' },
    { media: '(prefers-color-scheme: dark)', color: '#1f1a16' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  const tema = (await cookies()).get('tema')?.value === 'escuro' ? 'escuro' : 'claro';
  return (
    <html lang="pt-BR" data-tema={tema} className={`${titulo.variable} ${texto.variable}`}>
      <body className="min-h-dvh antialiased">
        {children}
        <RegistrarServiceWorker />
      </body>
    </html>
  );
}

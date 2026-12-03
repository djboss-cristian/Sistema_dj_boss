import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Geist } from 'next/font/google';
import { RegistrarServiceWorker } from '@/components/registrar-sw';
import './globals.css';

const texto = Geist({ subsets: ['latin'], variable: '--fonte-texto' });

export const metadata: Metadata = {
  title: { default: 'DJ Boss', template: '%s · DJ Boss' },
  description: 'Gestão da operação artística de DJ Boss.',
  applicationName: 'DJ Boss',
  appleWebApp: { capable: true, title: 'DJ Boss', statusBarStyle: 'default' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f3f4f8' },
    { media: '(prefers-color-scheme: dark)', color: '#101218' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  const tema = (await cookies()).get('tema')?.value === 'escuro' ? 'escuro' : 'claro';
  return (
    <html lang="pt-BR" data-tema={tema} className={texto.variable}>
      <body className="min-h-dvh antialiased">
        {children}
        <RegistrarServiceWorker />
      </body>
    </html>
  );
}

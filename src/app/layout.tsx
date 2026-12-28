import type { Metadata, Viewport } from 'next';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './globals.css';
import { Casca } from '@/ui/casca';
export const metadata: Metadata = { title: 'Double Tiger', description: 'Carteirinha, treinos, notícias e mensalidade da equipe Double Tiger.', manifest: '/manifest.webmanifest',
  icons: { icon: '/icone-192.png', apple: '/apple-touch-icon.png' }, appleWebApp: { capable: true, title: 'Double Tiger', statusBarStyle: 'black' }, robots: { index: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#151213' };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="pt-BR"><body><Casca>{children}</Casca></body></html>; }

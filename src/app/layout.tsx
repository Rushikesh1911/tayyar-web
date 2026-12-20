import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import 'leaflet/dist/leaflet.css';
import './globals.css';
import { Providers } from '@/components/Providers';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Tayyar Web — Control Room & Hospital Pre-Alert',
  description: 'Not the nearest hospital. The ready one. Real-time ambulance routing for Dombivli, Kalyan & Mumbai.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-[#090D12] text-slate-100 antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

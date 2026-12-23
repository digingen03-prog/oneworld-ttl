import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import '@/styles/globals.css';
import { AppProviders } from '@/components/providers';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'ONE WORLD TOURS AND TRAVEL — Flight Booking & B2B Wallet Platform',
  description:
    'Complete flight search, instant booking, central airline provider deposits, and dedicated B2B financial wallet management.',
  icons: {
    icon: '/favicon.ico',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.className} overflow-x-clip`} data-type="software">
      <head>
        <meta name="page-type" content="software" />
        <meta name="site-kind" content="software" />
      </head>
      <body className="min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-clip max-w-full">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}

import React from 'react';
import { Navbar } from '@/components/navigation/navbar';
import { Footer } from '@/components/navigation/footer';

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col overflow-x-clip max-w-full">
      <Navbar />
      <main className="flex-1 min-w-0 max-w-full">{children}</main>
      <Footer />
    </div>
  );
}

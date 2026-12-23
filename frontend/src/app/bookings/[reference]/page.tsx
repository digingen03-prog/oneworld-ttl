'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { Navbar } from '@/components/navigation/navbar';
import { PostBookingManager } from '@/components/bookings/post-booking-manager';

export default function BookingDetailsManagePage() {
  const params = useParams();
  const reference = decodeURIComponent(String(params?.reference || ''));

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />
      <main className="flex-1">
        <PostBookingManager bookingReference={reference} />
      </main>
    </div>
  );
}

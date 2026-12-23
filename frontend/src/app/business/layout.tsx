'use client';

import React from 'react';
import { AgencySidebarShell } from '@/components/navigation/agency-sidebar-shell';

export default function BusinessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AgencySidebarShell>{children}</AgencySidebarShell>;
}

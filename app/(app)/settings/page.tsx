'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/components/AppProvider';

/* phone: the list in the layout is the page; desktop: jump to the first section */
export default function SettingsIndex() {
  const router = useRouter(); const { mob } = useApp();
  useEffect(() => { if (!mob) router.replace('/settings/profile'); }, [mob]); // eslint-disable-line
  return null;
}

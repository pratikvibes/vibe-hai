import { Suspense } from 'react';
import type { Metadata } from 'next';
import Auth from '@/components/Auth';

export const metadata: Metadata = {
  title: 'Log in · Vibe Hai',
};

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <Auth mode="login" />
    </Suspense>
  );
}

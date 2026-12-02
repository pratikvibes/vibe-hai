import { Suspense } from 'react';
import type { Metadata } from 'next';
import Auth from '@/components/Auth';

export const metadata: Metadata = {
  title: 'Sign up · Vibe Hai',
};

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <Auth mode="signup" />
    </Suspense>
  );
}

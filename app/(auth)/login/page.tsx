import type { Metadata } from 'next';
import AuthForm from '@/components/AuthForm';
export const metadata: Metadata = { title: 'Log in · Vibe Hai' };
export default function Page() { return <AuthForm mode="login" />; }

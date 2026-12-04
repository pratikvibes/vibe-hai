import React from 'react';
import { Redirect } from 'expo-router';
import { useAppStore } from '@/state/appStore';

export default function IndexGate() {
  const authStatus = useAppStore((s) => s.authStatus);
  if (authStatus === 'authed') return <Redirect href="/(app)" />;
  return <Redirect href="/(auth)/login" />;
}

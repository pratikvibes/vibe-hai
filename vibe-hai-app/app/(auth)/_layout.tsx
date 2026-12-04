import React from 'react';
import { Redirect, Stack } from 'expo-router';
import { useAppStore } from '@/state/appStore';
import { C } from '@/theme/tokens';

export default function AuthLayout() {
  const authStatus = useAppStore((s) => s.authStatus);
  if (authStatus === 'authed') return <Redirect href="/(app)" />;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: C.bg0 },
      }}
    />
  );
}

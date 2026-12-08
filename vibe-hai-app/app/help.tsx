import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import HelpContactView from '@/components/HelpContactView';
import { C } from '@/theme/tokens';

export default function PublicHelpScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg0 }}>
      <HelpContactView publicMode />
    </SafeAreaView>
  );
}

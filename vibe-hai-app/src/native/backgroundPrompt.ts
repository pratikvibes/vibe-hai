import { Alert, PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Application from 'expo-application';
import { isBatteryUnrestricted } from '../../modules/vibe-saver';

const BATTERY_PROMPT_KEY = 'vh_battery_prompted';

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (Platform.Version >= 33) {
    try {
      const res = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
      );
      return res === PermissionsAndroid.RESULTS.GRANTED;
    } catch {
      return false;
    }
  }
  return true;
}

export async function openBatterySettings(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const pkg = Application.applicationId || 'com.vibehai.app';
  try {
    await IntentLauncher.startActivityAsync(
      'android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      { data: `package:${pkg}` }
    );
  } catch {
    try {
      await IntentLauncher.startActivityAsync(
        'android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS'
      );
    } catch {}
  }
}

export async function promptKeepMusicPlayingOnce(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (isBatteryUnrestricted()) return; // already allowed, do not nag
  try {
    const done = await AsyncStorage.getItem(BATTERY_PROMPT_KEY);
    if (done === '1') return;
    await AsyncStorage.setItem(BATTERY_PROMPT_KEY, '1');
  } catch {}

  Alert.alert(
    'Keep music playing',
    'To prevent Android from pausing music when the screen is off, allow Vibe Hai to run unrestricted in the background.',
    [
      { text: 'Not now', style: 'cancel' },
      {
        text: 'Allow',
        onPress: () => {
          openBatterySettings().catch(() => {});
        },
      },
    ]
  );
}

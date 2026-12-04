import TrackPlayer from 'react-native-track-player';
import { playbackService } from './src/player/trackPlayerService';

try {
  TrackPlayer.registerPlaybackService(() => playbackService);
} catch {}

import 'expo-router/entry';

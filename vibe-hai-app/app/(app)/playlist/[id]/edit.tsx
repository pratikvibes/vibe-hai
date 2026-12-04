import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import Icon from '@/components/Icon';
import { endpoints } from '@/api/endpoints';
import { useAppStore } from '@/state/appStore';
import { C, FONT, R, u } from '@/theme/tokens';

export default function EditPlaylistScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Number(params.id);

  const openPlaylist = useAppStore((s) => s.openPlaylist);
  const loadLists = useAppStore((s) => s.loadLists);
  const say = useAppStore((s) => s.say);

  const [name, setName] = useState('');
  const [cover, setCover] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    openPlaylist(id).then((pl) => {
      if (pl) {
        setName(pl.name);
        setCover(pl.cover);
      }
    });
  }, [id, openPlaylist]);

  const pickCover = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
      base64: true,
    });
    if (!res.canceled && res.assets[0]?.base64) {
      const mime = res.assets[0].mimeType || 'image/jpeg';
      setCover(`data:${mime};base64,${res.assets[0].base64}`);
    }
  };

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    const d = await endpoints.updatePlaylist(id, { name: name.trim(), cover });
    setSaving(false);
    if (d.error) return say(d.error);
    loadLists();
    openPlaylist(id);
    router.replace(`/(app)/playlist/${id}` as any);
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.bar}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.barLink}>Cancel</Text>
        </Pressable>
        <Text style={styles.barTitle}>Edit details</Text>
        <Pressable onPress={save} disabled={!name.trim() || saving}>
          <Text style={[styles.barSave, (!name.trim() || saving) && { opacity: 0.45 }]}>Save</Text>
        </Pressable>
      </View>

      <Pressable style={styles.dropzone} onPress={pickCover}>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.coverImg} contentFit="cover" />
        ) : (
          <View style={styles.emptyDrop}>
            <Icon n="image" size={u(32)} color={C.text2} />
            <Text style={styles.dropTxt}>Tap to choose a playlist cover</Text>
          </View>
        )}
      </Pressable>

      {cover && (
        <Pressable style={styles.rmBtn} onPress={() => setCover(null)}>
          <Text style={styles.rmTxt}>Remove cover</Text>
        </Pressable>
      )}

      <View style={styles.field}>
        <Text style={styles.label}>Name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          maxLength={60}
          placeholderTextColor={C.text3}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: u(16), gap: u(16) },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  barLink: { color: C.text2, fontFamily: FONT.semi, fontSize: u(14) },
  barTitle: { color: C.text, fontFamily: FONT.bold, fontSize: u(17) },
  barSave: { color: C.accent, fontFamily: FONT.bold, fontSize: u(15) },
  dropzone: {
    width: u(180),
    height: u(180),
    borderRadius: R.card,
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    alignSelf: 'center',
    overflow: 'hidden',
  },
  coverImg: { width: '100%', height: '100%' },
  emptyDrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: u(14), gap: u(8) },
  dropTxt: { color: C.text2, fontFamily: FONT.medium, fontSize: u(12.5), textAlign: 'center' },
  rmBtn: { alignSelf: 'center', paddingVertical: u(4) },
  rmTxt: { color: C.danger, fontFamily: FONT.semi, fontSize: u(13) },
  field: { gap: u(6) },
  label: { color: C.text2, fontFamily: FONT.medium, fontSize: u(13) },
  input: {
    backgroundColor: C.bg2,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R.input,
    color: C.text,
    fontFamily: FONT.regular,
    fontSize: u(15),
    paddingHorizontal: u(14),
    paddingVertical: u(12),
  },
});

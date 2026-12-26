import React from 'react';
import { StyleSheet, type ColorValue } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C, T } from '../../src/theme';

const icon = (name: keyof typeof Ionicons.glyphMap) =>
  ({ color, size }: { color: ColorValue | null; size: number }) => (
    <Ionicons name={name} color={typeof color === 'string' ? color : C.muted} size={size} />
  );

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: C.bg },
        headerTintColor: C.text,
        headerTitleStyle: T.title,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: C.bg },
        tabBarStyle: {
          backgroundColor: C.bg,
          borderTopColor: C.border,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
        tabBarActiveTintColor: C.accent,
        tabBarInactiveTintColor: C.muted,
        tabBarLabelStyle: T.micro,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Colección', tabBarIcon: icon('library-outline') }} />
      <Tabs.Screen name="novedades" options={{ title: 'Novedades', tabBarIcon: icon('calendar-outline') }} />
      <Tabs.Screen name="explorar" options={{ title: 'Explorar', tabBarIcon: icon('search-outline') }} />
      <Tabs.Screen name="deseos" options={{ title: 'Deseos', tabBarIcon: icon('star-outline') }} />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil', tabBarIcon: icon('person-outline') }} />
    </Tabs>
  );
}

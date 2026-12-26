import React from 'react';
import type { ColorValue } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C, T } from '../../src/theme';

const icon = (name: keyof typeof Ionicons.glyphMap) =>
  ({ color, size }: { color: ColorValue | null; size: number }) => (
    <Ionicons name={name} color={typeof color === 'string' ? color : C.dim} size={size} />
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
        tabBarStyle: { backgroundColor: C.card, borderTopColor: C.border, borderTopWidth: 1 },
        tabBarActiveTintColor: C.accent,
        tabBarInactiveTintColor: C.dim,
        tabBarLabelStyle: T.micro,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Mi Colección', tabBarIcon: icon('library') }} />
      <Tabs.Screen name="novedades" options={{ title: 'Novedades', tabBarIcon: icon('sparkles') }} />
      <Tabs.Screen name="explorar" options={{ title: 'Explorar', tabBarIcon: icon('search') }} />
      <Tabs.Screen name="deseos" options={{ title: 'Deseos', tabBarIcon: icon('star') }} />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil', tabBarIcon: icon('person') }} />
    </Tabs>
  );
}

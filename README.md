# Mangas

App Android (Expo + React Native + TypeScript) para gestionar tu colección de manga con datos de [Listado Manga](https://www.listadomanga.es).

- **Offline-first**: SQLite local (`expo-sqlite`, WAL) y portadas en caché de disco (`expo-image`).
- **Scraping bajo demanda**: novedades por mes, series, autores y editoriales al consultarlas. Las fichas no guardadas se purgan automáticamente al salir salvo que estén en tu colección o lista de deseos.
- **Colección y lectura**: buscador propio, carrusel *Seguir leyendo*, filtros avanzados (editorial, autor, formato, demografía, estado, *Al día*, *Completas*, *Con huecos*, *Pendientes de leer*), estado en España y Japón, otras ediciones de la misma obra y marcado rápido.
- **Deseos y presupuesto**: vista por colección y por tomos (*Ya a la venta* / *En preparación*) con compra rápida y desglose de presupuesto.
- **Copia de seguridad**: exportación/importación JSON compatible con backups de v1.2 y v2.0 con vista previa antes de restaurar.

## Desarrollo
```bash
npm install
npm run typecheck
npm test
npx expo start --android
```

## APK
- `releases/Mangas-arm64.apk` (v1.2 anterior)
- `releases/Mangas-v2.0-arm64.apk` (v2.0)`n- `releases/Mangas-v2.1-arm64.apk` (v2.1, compatible con el redise�o de listadomanga.es)

Build local:
```bash
npx expo prebuild -p android --clean
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

# Kroma Vault — Gallery & Face Studio

Offline-capable photo, video, audio, and universal media gallery built with React, TypeScript, Tailwind CSS, IndexedDB Blob storage, PWA support, and an exportable native Android 7.0+ (API 24+) Kotlin module architecture.

## Key Capabilities
- **Universal Media Import & Offline Storage**: Imports photos, RAW/HEIC, all video formats (MP4, MKV, AVI, MOV, WebM), audio tracks (MP3, FLAC, WAV, M4A), and generic files into IndexedDB binary Blobs.
- **Grid, List & Detail Views**: 4-column, 3-column, and card grids grouped by date, plus detailed list rows and single-tap immersive detail viewer with pinch/double-tap zoom and horizontal swipe navigation.
- **AI Face Recognition & 65% Hardness Face-Only Cutouts**: Detects faces and pose angles, collects multi-angle person profiles, exports transparent PNG cutouts with 65% edge hardness, and packages portable ZIP backups.
- **Full Selected-File Actions**: Detail inspector (inline rename, tag editor, album folder switch, EXIF & file specs), native Share (with automatic file/ZIP fallback), Save / Save ZIP, Favorite, Copy, Slideshow with 5 animations, Photo Editor, and PIN-locked Private Vault.
- **Installable PWA + Android 7.0+ Kotlin Export**: Install directly to an Android or iOS home screen, or export `KromaVaultAndroid_API24_Kotlin.zip` from the Vault tab for Android Studio.

## Connecting to GitHub
1. In Google AI Studio, click the **GitHub** button in the top-right toolbar to authorize your account and push this project to a new or existing GitHub repository.
2. GitHub Actions (`.github/workflows/ci.yml`) will automatically verify `npm run lint` and `npm run build` on every push.

## Testing on a Physical Phone
### Option A: Instant Install on Android / iOS (PWA)
1. Open the AI Studio **Shared App URL** directly in Chrome (Android) or Safari (iOS) on your phone.
2. Tap **Install App** (in the Vault tab or footer) or use your browser's **Add to Home screen / Install app** menu.
3. All imported photos, videos, audio, face cutouts, and Vault items persist offline on your phone's IndexedDB storage.

### Option B: Native Android Studio APK (Android 7.0+ / API 24+)
1. Open the **Vault** tab (or click **Android 7+ Kotlin Architecture** in the footer) and click **Download Kotlin Source (.zip)**.
2. Extract `KromaVaultAndroid_API24_Kotlin.zip`, open it in Android Studio, and click **Run** on your physical phone via USB Debugging.

## Local Development
```bash
npm install
npm run dev
```
Set `GEMINI_API_KEY` in `.env` for server-side `/api/analyze-face` AI face scanning.

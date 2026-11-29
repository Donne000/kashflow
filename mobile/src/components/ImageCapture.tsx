import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

/**
 * Photo (appareil photo, ou galerie en secours) renvoyée en data URL base64,
 * compressée pour rester sous ~1 Mo par image.
 */
export async function captureImage(opts: { source: 'camera' | 'library'; front?: boolean }): Promise<string | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 0.5,
    base64: true,
    allowsEditing: false,
    cameraType: opts.front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
  };
  let result: ImagePicker.ImagePickerResult;
  if (opts.source === 'camera' && Platform.OS !== 'web') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error("Autorisez l'accès à l'appareil photo dans les réglages du téléphone.");
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    result = await ImagePicker.launchImageLibraryAsync(options);
  }
  if (result.canceled || !result.assets?.[0]) return null;
  const a = result.assets[0];
  if (a.base64) return `data:${a.mimeType ?? 'image/jpeg'};base64,${a.base64}`;
  if (a.uri.startsWith('data:image/')) return a.uri; // web
  return null;
}

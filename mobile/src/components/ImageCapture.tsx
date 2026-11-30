import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

/** Largeur maximale : assez pour lire une pièce d'identité, assez léger pour l'envoi (~300–600 Ko). */
const MAX_WIDTH = 1600;

/**
 * Photo (appareil photo, ou galerie) renvoyée en data URL JPEG base64.
 * L'image est redimensionnée et recompressée : une photo brute de téléphone (5 à 12 Mo)
 * dépasserait la limite du serveur, et les formats HEIC ne seraient pas acceptés.
 */
export async function captureImage(opts: { source: 'camera' | 'library'; front?: boolean; square?: boolean; maxWidth?: number }): Promise<string | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    // Photo de profil : recadrage carré proposé à l'utilisateur
    allowsEditing: !!opts.square,
    ...(opts.square ? { aspect: [1, 1] as [number, number] } : {}),
    cameraType: opts.front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
  };
  let result: ImagePicker.ImagePickerResult;
  if (opts.source === 'camera' && Platform.OS !== 'web') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error("Autorisez l'accès à l'appareil photo dans les réglages du téléphone.");
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) throw new Error("Autorisez l'accès aux photos dans les réglages du téléphone.");
    }
    result = await ImagePicker.launchImageLibraryAsync(options);
  }
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];

  try {
    const ctx = ImageManipulator.manipulate(asset.uri);
    const max = opts.maxWidth ?? MAX_WIDTH;
    if (asset.width && asset.width > max) ctx.resize({ width: max });
    const ref = await ctx.renderAsync();
    const out = await ref.saveAsync({ compress: 0.7, format: SaveFormat.JPEG, base64: true });
    if (out.base64) return `data:image/jpeg;base64,${out.base64}`;
  } catch {
    // On tente la suite si la retouche échoue (ex. navigateur ancien).
  }
  if (asset.uri.startsWith('data:image/')) return asset.uri;
  throw new Error("Impossible de lire cette photo. Réessayez ou choisissez-en une autre.");
}

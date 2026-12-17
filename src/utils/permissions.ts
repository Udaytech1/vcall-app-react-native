import { Linking, PermissionsAndroid, Platform } from 'react-native';

export type PermissionStatus = 'granted' | 'denied' | 'blocked';

export interface MediaPermissionResult {
  granted: boolean;
  camera: PermissionStatus;
  microphone: PermissionStatus;
}

export async function checkMediaPermissions(): Promise<MediaPermissionResult> {
  if (Platform.OS !== 'android') {
    return { granted: true, camera: 'granted', microphone: 'granted' };
  }

  const cam = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA);
  const mic = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);

  return {
    granted: cam && mic,
    camera: cam ? 'granted' : 'denied',
    microphone: mic ? 'granted' : 'denied',
  };
}

export async function requestMediaPermissions(): Promise<MediaPermissionResult> {
  if (Platform.OS !== 'android') {
    return { granted: true, camera: 'granted', microphone: 'granted' };
  }

  const results = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.CAMERA,
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
  ]);

  const mapResult = (res: string | undefined): PermissionStatus => {
    if (res === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
    if (res === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return 'blocked';
    return 'denied';
  };

  const camera = mapResult(results[PermissionsAndroid.PERMISSIONS.CAMERA]);
  const microphone = mapResult(results[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO]);

  return {
    granted: camera === 'granted' && microphone === 'granted',
    camera,
    microphone,
  };
}

export function openAppSettings(): Promise<void> {
  return Linking.openSettings();
}

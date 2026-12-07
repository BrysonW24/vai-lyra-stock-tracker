/**
 * The profile on this device, for someone with no account (Solo). Storage that is full or blocked
 * reads as no choice made.
 */
import { normaliseProfile, type PreferenceProfile } from './profile';

const KEY = 'lyra.preferences.v1';

export function loadDeviceProfile(): PreferenceProfile {
  try {
    return normaliseProfile(JSON.parse(window.localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return normaliseProfile(null);
  }
}

export function saveDeviceProfile(change: Partial<PreferenceProfile>): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(normaliseProfile({ ...loadDeviceProfile(), ...change })));
  } catch {
    // Nothing to do: the choice is optional.
  }
}

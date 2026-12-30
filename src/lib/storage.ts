import type { UserProfile } from '../types/lifeMap';
import {
  validateBirthDate,
  validateEndDate,
  validateName,
} from './lifeDates';

const STORAGE_KEY = 'life-map:profile:v1';

export function loadProfile(): UserProfile | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    if (
      typeof parsed.name !== 'string' ||
      typeof parsed.birthDate !== 'string' ||
      typeof parsed.endDate !== 'string'
    ) {
      return null;
    }
    const cleanName = parsed.name.trim();
    if (
      validateName(cleanName) !== null ||
      validateBirthDate(parsed.birthDate) !== null ||
      validateEndDate(parsed.endDate, parsed.birthDate) !== null
    ) {
      return null;
    }
    return {
      name: cleanName,
      birthDate: parsed.birthDate,
      endDate: parsed.endDate,
    };
  } catch {
    return null;
  }
}

export function saveProfile(profile: UserProfile): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        name: profile.name.trim(),
        birthDate: profile.birthDate,
        endDate: profile.endDate,
      })
    );
  } catch {
    // Ignore storage quota or privacy-mode failures cleanly.
  }
}

export function clearProfile(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage failures cleanly.
  }
}

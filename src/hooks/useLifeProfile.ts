import { useCallback, useState } from 'react';
import type { UserProfile } from '../types/lifeMap';
import { clearProfile, loadProfile, saveProfile } from '../lib/storage';

export function useLifeProfile() {
  const [profile, setProfileState] = useState<UserProfile | null>(() =>
    loadProfile()
  );

  const save = useCallback((next: UserProfile) => {
    const cleaned: UserProfile = {
      name: next.name.trim(),
      birthDate: next.birthDate,
      endDate: next.endDate,
    };
    saveProfile(cleaned);
    setProfileState(cleaned);
  }, []);

  const reset = useCallback(() => {
    clearProfile();
    setProfileState(null);
  }, []);

  return { profile, save, reset };
}

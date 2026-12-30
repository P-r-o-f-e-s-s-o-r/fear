import { useState } from 'react';
import { DotBackground } from './components/DotBackground';
import { Onboarding } from './components/Onboarding';
import { LifeMapScreen } from './components/LifeMapScreen';
import { useLifeProfile } from './hooks/useLifeProfile';
import { saveNotes } from './lib/notesStorage';
import type { LifeMapBackup } from './lib/backup';
import type { ViewMode } from './types/lifeMap';

export function App() {
  const { profile, save, reset } = useLifeProfile();
  const [importedView, setImportedView] = useState<ViewMode | undefined>(
    undefined
  );

  const handleImportFromOnboarding = (backup: LifeMapBackup) => {
    saveNotes(backup.notes);
    try {
      window.localStorage.setItem('life-map:view:v1', backup.preferences.view);
    } catch {
      // ignore
    }
    setImportedView(backup.preferences.view);
    save(backup.profile);
  };

  return (
    <>
      <DotBackground />
      <div className="app-shell">
        {profile ? (
          <LifeMapScreen
            profile={profile}
            initialView={importedView}
            onUpdateProfile={save}
            onResetProfile={() => {
              setImportedView(undefined);
              reset();
            }}
          />
        ) : (
          <Onboarding
            onComplete={save}
            onImportBackup={handleImportFromOnboarding}
          />
        )}
      </div>
    </>
  );
}

export default App;

'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import Settings from '@/components/Settings';
import { Dialog } from '@/components/Views';
import { useApp } from '@/components/AppProvider';

export default function SettingsProfilePage() {
  const router = useRouter();
  const { user, setUser, say, logout, autoplay, setAutoplay } = useApp();
  const [dirty, setDirty] = useState(false);
  const [askLeave, setAskLeave] = useState(false);

  useEffect(() => {
    document.title = 'Profile · Settings · Vibe Hai';
  }, []);

  const goBack = () => {
    if (dirty) setAskLeave(true);
    else router.push('/settings');
  };

  return (
    <>
      <button type="button" className="back" onClick={goBack} style={{ marginTop: 0, marginBottom: 14 }}>
        <Icon n="back" size={16} />
        Settings
      </button>
      <Settings
        user={user}
        onUser={setUser}
        say={say}
        onLogout={logout}
        autoplay={autoplay}
        setAutoplay={setAutoplay}
        section="profile"
        onDirtyChange={setDirty}
      />
      {askLeave && (
        <Dialog onClose={() => setAskLeave(false)} title="Discard changes?">
          <h3 className="dlg-title">Discard unsaved changes?</h3>
          <p className="mute">Your profile edits have not been saved yet.</p>
          <div className="dlg-actions">
            <button className="btn" onClick={() => setAskLeave(false)} autoFocus>Keep editing</button>
            <button className="btn danger solid" onClick={() => { setAskLeave(false); router.push('/settings'); }}>Discard</button>
          </div>
        </Dialog>
      )}
    </>
  );
}

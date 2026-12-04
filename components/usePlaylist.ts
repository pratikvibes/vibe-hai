'use client';
import { useEffect } from 'react';
import { useApp } from './AppProvider';
import { api } from '@/lib/types';

/* The open playlist lives in the provider (global dialogs need it); a playlist page loads it for its own id. */
export function usePlaylist(id: number) {
  const { open, setOpen, loadLists } = useApp();
  useEffect(() => {
    setOpen(null); let live = true;
    api('/api/playlists/' + id).then((d) => { if (live) { setOpen(d); loadLists(); } }); // loadLists: keeps every small cover in step with this one
    return () => { live = false; setOpen(null); };
  }, [id]); // eslint-disable-line
  const ready = !!open && (!!open.error || open.id === id);
  return { pl: ready && !open.error ? open : null, missing: ready && !!open.error, loading: !ready };
}
'use client';

import { useAuth } from '@clerk/nextjs';
import { useEffect, useRef } from 'react';

export default function ClerkProfileSync() {
  const { isLoaded, isSignedIn } = useAuth();
  const syncedRef = useRef(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || syncedRef.current) return;
    syncedRef.current = true;

    fetch('/api/users/sync', { method: 'POST' })
      .then(async (response) => {
        if (!response.ok) {
          const body = (await response.json()) as { error?: string };
          console.error('Unable to sync Clerk profile:', body.error || response.statusText);
        }
      })
      .catch((error) => {
        console.error('Unable to sync Clerk profile:', error);
      });
  }, [isLoaded, isSignedIn]);

  return null;
}

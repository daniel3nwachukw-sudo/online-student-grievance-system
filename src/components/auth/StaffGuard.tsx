'use client';

import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { useRouter } from 'next/navigation';
import { auth, db } from '@/src/lib/firebase';

export default function StaffGuard({ children }: { children: React.ReactNode }) {
  const [checking, setChecking] = useState(true);
  const router = useRouter();

  useEffect(() => {
    let unsubscribeProfile = () => {};

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeProfile();
      if (!user) {
        router.replace('/signin');
        return;
      }

      unsubscribeProfile = onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (!snap.exists()) {
            router.replace('/signin');
            return;
          }

          const role = snap.data().role;
          if (role !== 'staff' && role !== 'admin') {
            router.replace('/dashboard/student');
            return;
          }

          setChecking(false);
        },
        (error) => {
          console.error('Unable to verify staff access:', error);
          router.replace('/signin');
        }
      );
    });

    return () => {
      unsubscribeAuth();
      unsubscribeProfile();
    };
  }, [router]);

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        Checking access...
      </div>
    );
  }

  return <>{children}</>;
}
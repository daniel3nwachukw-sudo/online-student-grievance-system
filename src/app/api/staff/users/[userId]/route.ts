import { NextResponse } from 'next/server';
import {
  getFirebaseAdminServices,
  type AdminDocumentReference,
  type AdminWriteBatch,
} from '@/src/lib/firebase-admin';

export const runtime = 'nodejs';

type RouteContext = {
  params: { userId: string };
};

function getBearerToken(request: Request) {
  const authorization = request.headers.get('authorization');
  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  return match?.[1];
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const idToken = getBearerToken(request);
  if (!idToken) {
    return NextResponse.json({ error: 'Sign in to delete user accounts.' }, { status: 401 });
  }

  try {
    const { auth, db, bucket, FieldValue } = getFirebaseAdminServices();
    const caller = await auth.verifyIdToken(idToken);
    const callerSnapshot = await db.collection('users').doc(caller.uid).get();
    const callerRole = callerSnapshot.exists ? callerSnapshot.data()?.role : null;

    if (callerRole !== 'staff' && callerRole !== 'admin') {
      return NextResponse.json({ error: 'Staff access is required.' }, { status: 403 });
    }

    const userId = params.userId;
    if (!userId || userId.includes('/')) {
      return NextResponse.json({ error: 'A valid user ID is required.' }, { status: 400 });
    }
    if (userId === caller.uid) {
      return NextResponse.json(
        { error: 'You cannot delete your own account here.' },
        { status: 409 }
      );
    }

    const userRef = db.collection('users').doc(userId);
    const userSnapshot = await userRef.get();
    if (!userSnapshot.exists) {
      return NextResponse.json({ error: 'The user profile was not found.' }, { status: 404 });
    }
    if (userSnapshot.data()?.role === 'admin') {
      return NextResponse.json(
        { error: 'Admin accounts cannot be deleted here.' },
        { status: 409 }
      );
    }

    const [
      byReporterId,
      byStudentId,
      tokensSnapshot,
      notificationsSnapshot,
      trackersSnapshot,
    ] = await Promise.all([
      db.collection('complaints').where('reporterId', '==', userId).get(),
      db.collection('complaints').where('studentId', '==', userId).get(),
      userRef.collection('fcmTokens').get(),
      db.collection('notifications').where('userId', '==', userId).get(),
      db.collection('anonymousTrackers').where('ownerUid', '==', userId).get(),
    ]);

    const complaints = new Map<string, AdminDocumentReference>();
    [...byReporterId.docs, ...byStudentId.docs].forEach((complaint) => {
      complaints.set(complaint.ref.path, complaint.ref);
    });

    const anonymousComplaintSnapshots = await Promise.all(
      trackersSnapshot.docs
        .map((tracker) => tracker.data().complaintId)
        .filter((complaintId): complaintId is string => typeof complaintId === 'string')
        .map((complaintId) => db.collection('complaints').doc(complaintId).get())
    );
    anonymousComplaintSnapshots.forEach((complaint) => {
      if (complaint.exists) complaints.set(complaint.ref.path, complaint.ref);
    });

    await Promise.all(
      Array.from(complaints.values()).map((complaintRef) =>
        bucket.deleteFiles({ prefix: `complaintAttachments/${complaintRef.id}/` })
      )
    );

    try {
      await auth.deleteUser(userId);
    } catch (error) {
      if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
    }

    const operations: Array<(batch: AdminWriteBatch) => void> = Array.from(
      complaints.values(),
      (complaintRef) => (batch) => {
        batch.update(complaintRef, {
          reporterId: null,
          studentId: null,
          reporterName: FieldValue.delete(),
          fullName: FieldValue.delete(),
          name: FieldValue.delete(),
          email: FieldValue.delete(),
          attachments: [],
        });
      }
    );
    [...tokensSnapshot.docs, ...notificationsSnapshot.docs, ...trackersSnapshot.docs].forEach(
      (snapshot) => operations.push((batch) => batch.delete(snapshot.ref))
    );
    operations.push((batch) => batch.delete(userRef));

    for (let start = 0; start < operations.length; start += 400) {
      const batch = db.batch();
      operations.slice(start, start + 400).forEach((operation) => operation(batch));
      await batch.commit();
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (
      code === 'auth/argument-error' ||
      code === 'auth/id-token-expired' ||
      code === 'auth/invalid-id-token'
    ) {
      return NextResponse.json(
        { error: 'Your session has expired. Sign in again.' },
        { status: 401 }
      );
    }

    console.error('Unable to delete managed user:', error);
    return NextResponse.json(
      { error: 'Unable to delete user. Check the server configuration and try again.' },
      { status: 500 }
    );
  }
}

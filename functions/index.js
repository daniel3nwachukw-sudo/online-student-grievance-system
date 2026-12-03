const { setGlobalOptions } = require('firebase-functions/v2');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const {
  onDocumentCreated,
  onDocumentDeleted,
} = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { getStorage } = require('firebase-admin/storage');
const {
  getAnonymousTrackingId,
  normalizeAnonymousTrackingCode,
} = require('./anonymous-tracking');

setGlobalOptions({ region: 'us-central1', maxInstances: 10 });
initializeApp({ storageBucket: 'online-student-grievance.firebasestorage.app' });

const db = getFirestore();

async function getManagedCaller(request) {
  const callerId = request.auth && request.auth.uid;
  if (!callerId) {
    throw new HttpsError('unauthenticated', 'Sign in to manage user accounts.');
  }

  const callerSnapshot = await db.collection('users').doc(callerId).get();
  const role = callerSnapshot.exists ? callerSnapshot.data().role : null;
  if (role !== 'staff' && role !== 'admin') {
    throw new HttpsError('permission-denied', 'Staff access is required.');
  }

  return callerId;
}

async function commitOperations(operations) {
  for (let start = 0; start < operations.length; start += 400) {
    const batch = db.batch();
    operations.slice(start, start + 400).forEach((operation) => operation(batch));
    await batch.commit();
  }
}

exports.deleteManagedUser = onCall(async (request) => {
  const callerId = await getManagedCaller(request);
  const userId = request.data && request.data.userId;

  if (typeof userId !== 'string' || !userId.trim()) {
    throw new HttpsError('invalid-argument', 'A user ID is required.');
  }
  if (userId === callerId) {
    throw new HttpsError('failed-precondition', 'You cannot delete your own account here.');
  }

  const userRef = db.collection('users').doc(userId);
  const userSnapshot = await userRef.get();
  if (!userSnapshot.exists) {
    throw new HttpsError('not-found', 'The user profile was not found.');
  }
  if (userSnapshot.data().role === 'admin') {
    throw new HttpsError('failed-precondition', 'Admin accounts cannot be deleted here.');
  }

  try {
    await getAuth().deleteUser(userId);
  } catch (error) {
    if (error.code !== 'auth/user-not-found') {
      console.error('Failed to delete Firebase Auth user:', error);
      throw new HttpsError('internal', 'The user account could not be deleted.');
    }
  }

  const [
    byReporterId,
    byStudentId,
    tokensSnapshot,
    notificationsSnapshot,
    trackersSnapshot,
  ] =
    await Promise.all([
      db.collection('complaints').where('reporterId', '==', userId).get(),
      db.collection('complaints').where('studentId', '==', userId).get(),
      userRef.collection('fcmTokens').get(),
      db.collection('notifications').where('userId', '==', userId).get(),
      db.collection('anonymousTrackers').where('ownerUid', '==', userId).get(),
    ]);

  const complaints = new Map();
  [...byReporterId.docs, ...byStudentId.docs].forEach((complaint) => {
    complaints.set(complaint.ref.path, complaint.ref);
  });
  const anonymousComplaintSnapshots = await Promise.all(
    trackersSnapshot.docs
      .map((tracker) => tracker.data().complaintId)
      .filter((complaintId) => typeof complaintId === 'string')
      .map((complaintId) => db.collection('complaints').doc(complaintId).get())
  );
  anonymousComplaintSnapshots.forEach((complaint) => {
    if (complaint.exists) complaints.set(complaint.ref.path, complaint.ref);
  });

  const operations = Array.from(complaints.values()).map((complaintRef) => (batch) => {
    batch.update(complaintRef, {
      reporterId: null,
      studentId: null,
      reporterName: FieldValue.delete(),
      fullName: FieldValue.delete(),
      name: FieldValue.delete(),
      email: FieldValue.delete(),
      attachments: [],
    });
  });

  await Promise.all(
    Array.from(complaints.values()).map((complaintRef) =>
      getStorage().bucket().deleteFiles({
        prefix: `complaintAttachments/${complaintRef.id}/`,
      })
    )
  );

  [
    ...tokensSnapshot.docs,
    ...notificationsSnapshot.docs,
    ...trackersSnapshot.docs,
  ].forEach((snapshot) => {
    operations.push((batch) => batch.delete(snapshot.ref));
  });
  operations.push((batch) => batch.delete(userRef));

  await commitOperations(operations);
  return { success: true };
});

exports.getAvailableDepartments = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in to load available departments.');
  }

  const [departmentSnapshot, userSnapshot] = await Promise.all([
    db.collection('departments').get(),
    db.collection('users').select('department', 'role').get(),
  ]);
  const departments = new Map();

  departmentSnapshot.docs.forEach((department) => {
    const name = department.data().name;
    if (typeof name === 'string' && name.trim()) {
      departments.set(name.trim().toLocaleLowerCase(), name.trim());
    }
  });

  userSnapshot.docs.forEach((user) => {
    const data = user.data();
    const name = typeof data.department === 'string' ? data.department.trim() : '';
    if (data.role === 'student' && name) {
      departments.set(name.toLocaleLowerCase(), name);
    }
  });

  return { departments: Array.from(departments.values()).sort((a, b) => a.localeCompare(b)) };
});

exports.lookupAnonymousComplaint = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in to track your anonymous complaint.');
  }

  const code = normalizeAnonymousTrackingCode(request.data && request.data.code);
  if (!code) {
    throw new HttpsError('invalid-argument', 'Enter a valid anonymous tracking code.');
  }

  const trackingId = getAnonymousTrackingId(code);
  const trackingSnapshot = await db
    .collection('anonymousTrackers')
    .doc(trackingId)
    .get();
  if (!trackingSnapshot.exists || trackingSnapshot.data().ownerUid !== request.auth.uid) {
    throw new HttpsError('not-found', 'No anonymous complaint matches this code.');
  }

  const complaintSnapshot = await db
    .collection('complaints')
    .doc(trackingSnapshot.data().complaintId)
    .get();
  if (!complaintSnapshot.exists || complaintSnapshot.data().anonymous !== true) {
    throw new HttpsError('not-found', 'No anonymous complaint matches this code.');
  }

  const complaint = complaintSnapshot.data();
  const attachments = Array.isArray(complaint.attachments)
    ? complaint.attachments
        .filter(
          (attachment) =>
            attachment &&
            typeof attachment.name === 'string' &&
            typeof attachment.url === 'string' &&
            typeof attachment.contentType === 'string'
        )
        .map((attachment) => ({
          name: attachment.name,
          url: attachment.url,
          contentType: attachment.contentType,
        }))
    : [];

  return {
    complaintId: complaintSnapshot.id,
    title: complaint.title || '',
    description: complaint.description || '',
    category: complaint.category || '',
    status: complaint.status || 'Pending',
    response: complaint.response || '',
    rejectionReason: complaint.rejectionReason || '',
    createdAtMs:
      complaint.createdAt && typeof complaint.createdAt.toMillis === 'function'
        ? complaint.createdAt.toMillis()
        : null,
    attachments,
  };
});

exports.getComplaintAttachmentUrl = onCall(async (request) => {
  const userId = request.auth && request.auth.uid;
  const complaintId = request.data && request.data.complaintId;
  const attachmentPath = request.data && request.data.path;

  if (!userId) {
    throw new HttpsError('unauthenticated', 'Sign in to download complaint attachments.');
  }
  if (
    typeof complaintId !== 'string' ||
    typeof attachmentPath !== 'string' ||
    !attachmentPath.startsWith(`complaintAttachments/${complaintId}/`)
  ) {
    throw new HttpsError('invalid-argument', 'Invalid complaint attachment.');
  }

  const [complaintSnapshot, userSnapshot] = await Promise.all([
    db.collection('complaints').doc(complaintId).get(),
    db.collection('users').doc(userId).get(),
  ]);
  if (!complaintSnapshot.exists || !userSnapshot.exists) {
    throw new HttpsError('not-found', 'Complaint attachment not found.');
  }

  const complaint = complaintSnapshot.data();
  const role = userSnapshot.data().role;
  const isStaff = role === 'staff' || role === 'admin';
  const isReporter = complaint.reporterId === userId || complaint.studentId === userId;
  let ownsAnonymousTrackingCode = false;

  if (complaint.anonymous === true && typeof complaint.trackingLookupId === 'string') {
    const tracker = await db
      .collection('anonymousTrackers')
      .doc(complaint.trackingLookupId)
      .get();
    ownsAnonymousTrackingCode = tracker.exists && tracker.data().ownerUid === userId;
  }

  const hasAttachment =
    Array.isArray(complaint.attachments) &&
    complaint.attachments.some(
      (attachment) =>
        attachment &&
        attachment.path === attachmentPath &&
        typeof attachment.name === 'string'
    );

  if (
    !hasAttachment ||
    (!isStaff && !isReporter && !ownsAnonymousTrackingCode)
  ) {
    throw new HttpsError('permission-denied', 'You cannot access this attachment.');
  }

  const attachment = complaint.attachments.find(
    (item) => item.path === attachmentPath
  );
  const safeName = attachment.name.replace(/[\r\n"]/g, '_');
  const [url] = await getStorage()
    .bucket()
    .file(attachmentPath)
    .getSignedUrl({
      action: 'read',
      expires: Date.now() + 5 * 60 * 1000,
      responseDisposition: `attachment; filename="${safeName}"`,
    });

  return { url };
});

async function sendToTokenSnapshots(tokenSnapshots, title, body, url) {
  const tokenDocuments = tokenSnapshots.flatMap((snapshot) =>
    snapshot.docs
      .filter((tokenDocument) => typeof tokenDocument.data().token === 'string')
      .map((tokenDocument) => ({
        token: tokenDocument.data().token,
        ref: tokenDocument.ref,
      }))
  );

  for (let start = 0; start < tokenDocuments.length; start += 500) {
    const group = tokenDocuments.slice(start, start + 500);
    const result = await getMessaging().sendEachForMulticast({
      tokens: group.map((entry) => entry.token),
      notification: { title, body },
      data: { url },
      webpush: {
        notification: { icon: '/icons/icon-192.png' },
      },
    });

    const staleTokenDeletes = [];
    result.responses.forEach((response, index) => {
      const code = response.error && response.error.code;
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        staleTokenDeletes.push(group[index].ref.delete());
      }
    });
    await Promise.all(staleTokenDeletes);
  }
}

async function notifyStaff(title, body, url) {
  const usersSnapshot = await db
    .collection('users')
    .where('role', 'in', ['staff', 'admin'])
    .get();
  const tokenSnapshots = await Promise.all(
    usersSnapshot.docs.map((userDocument) =>
      userDocument.ref.collection('fcmTokens').get()
    )
  );

  await sendToTokenSnapshots(tokenSnapshots, title, body, url);
}

exports.notifyStaffOnNewComplaint = onDocumentCreated(
  'complaints/{complaintId}',
  async (event) => {
    const complaint = event.data && event.data.data();
    if (!complaint) return;

    try {
      await notifyStaff(
        'New student complaint',
        'A new complaint has been submitted. Open the dashboard to review it.',
        `/dashboard/staff/respond/${event.params.complaintId}`
      );
    } catch (error) {
      console.error('Failed to notify staff about a new complaint:', error);
      throw error;
    }
  }
);

exports.removeAnonymousTrackingIndex = onDocumentDeleted(
  'complaints/{complaintId}',
  async (event) => {
    const complaint = event.data && event.data.data();
    const trackingId = complaint && complaint.trackingLookupId;
    if (typeof trackingId !== 'string') return;

    await db.collection('anonymousTrackers').doc(trackingId).delete();
  }
);

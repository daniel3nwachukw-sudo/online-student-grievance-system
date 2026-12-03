import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFunctions } from 'firebase/functions';
import {
  getFirestore,
  collection,
  serverTimestamp,
  doc,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  getStorage,
  ref,
  uploadBytes,
  type StorageReference,
} from 'firebase/storage';

const firebaseConfig = {
  apiKey: 'AIzaSyAmdMEmngOFxbnMeWq8I46CrmCuF1EXn8k',
  authDomain: 'online-student-grievance.firebaseapp.com',
  projectId: 'online-student-grievance',
  storageBucket: 'online-student-grievance.firebasestorage.app',
  messagingSenderId: '729102163263',
  appId: '1:729102163263:web:1094cd8a0d7f640f7e878a',
};

export const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, 'us-central1');

export type SubmitGrievanceInput = {
  title: string;
  description: string;
  category: string;
  department: string;
  issueSemester: string;
  issueSession: string;
  issueLevel: string;
  anonymous: boolean;
  reporterId: string;
  reporterName: string;
  files?: File[];
};

export type ComplaintAttachment = {
  name: string;
  url: string;
  contentType: string;
};

function createAnonymousTrackingCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomBytes = crypto.getRandomValues(new Uint8Array(16));
  const rawCode = Array.from(randomBytes, (byte) => alphabet[byte % alphabet.length]).join('');
  return rawCode.match(/.{1,4}/g)?.join('-') || rawCode;
}

async function hashAnonymousTrackingCode(code: string) {
  const normalized = code.replace(/-/g, '').toUpperCase();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function submitGrievance(data: SubmitGrievanceInput) {
  const complaintRef = doc(collection(db, 'complaints'));
  const uploadedRefs: StorageReference[] = [];
  const trackingCode = data.anonymous ? createAnonymousTrackingCode() : null;
  const trackingLookupId = trackingCode
    ? await hashAnonymousTrackingCode(trackingCode)
    : null;

  try {
    const uploadResults = await Promise.allSettled(
      (data.files || []).map(async (file, index) => {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || `attachment-${index + 1}`;
        const attachmentRef = ref(
          storage,
          `complaintAttachments/${complaintRef.id}/${Date.now()}-${index}-${safeName}`
        );
        uploadedRefs.push(attachmentRef);

        await uploadBytes(attachmentRef, file, {
          contentType: file.type,
          customMetadata: { ownerUid: data.reporterId },
        });

        return {
          name: file.name,
          url: await getDownloadURL(attachmentRef),
          contentType: file.type,
        };
      })
    );

    const failedUpload = uploadResults.find((result) => result.status === 'rejected');
    if (failedUpload?.status === 'rejected') throw failedUpload.reason;

    const attachments = uploadResults.map((result) => {
      if (result.status !== 'fulfilled') {
        throw new Error('An attachment could not be uploaded.');
      }
      return result.value;
    });

    const complaintData = {
      title: data.title || '',
      description: data.description || '',
      category: data.category || '',
      department: data.department || '',
      issueSemester: data.issueSemester || '',
      issueSession: data.issueSession || '',
      issueLevel: data.issueLevel || '',
      anonymous: Boolean(data.anonymous),
      reporterId: data.anonymous ? null : data.reporterId || null,
      reporterName: data.anonymous ? null : data.reporterName || null,
      attachments,
      status: 'Pending',
      response: '',
      createdAt: serverTimestamp(),
      ...(trackingLookupId ? { trackingLookupId } : {}),
    };

    const batch = writeBatch(db);
    batch.set(complaintRef, complaintData);
    if (trackingCode && trackingLookupId) {
      batch.set(doc(db, 'anonymousTrackers', trackingLookupId), {
        complaintId: complaintRef.id,
        ownerUid: data.reporterId,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();

    return { complaintRef, trackingCode };
  } catch (error) {
    const cleanupResults = await Promise.allSettled(uploadedRefs.map(deleteObject));
    cleanupResults.forEach((result) => {
      if (result.status === 'rejected') {
        console.error('Failed to clean up a complaint attachment:', result.reason);
      }
    });
    throw error;
  }
}
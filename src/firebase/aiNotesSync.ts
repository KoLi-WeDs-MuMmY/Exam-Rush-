import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from './config';
import {
  AiNotesSyncPayload,
  mergeAiNotesFromCloud,
} from '../utils/aiChapterNotes';
import { handleFirestoreError, OperationType } from './firestoreErrors';

const MAX_PAYLOAD_CHARS = 900000;

function parsePayload(raw: unknown): Partial<AiNotesSyncPayload> | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<AiNotesSyncPayload>) : null;
  } catch {
    return null;
  }
}

/**
 * Downloads the account's saved AI notes (parts), video weaknesses and timed
 * quizzes, then merges them into local storage without losing local parts.
 */
export async function fetchAiNotesFromCloud(uid: string): Promise<boolean> {
  const path = `users/${uid}/aiNotes/main`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'aiNotes', 'main'));
    if (!snap.exists()) return false;
    const data = snap.data() as { payload?: string };
    const payload = parsePayload(data?.payload);
    if (!payload) return false;
    mergeAiNotesFromCloud(payload);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return false;
  }
}

export async function saveAiNotesToCloud(
  uid: string,
  payloadString: string,
  docExists: boolean
): Promise<void> {
  const path = `users/${uid}/aiNotes/main`;
  const ref = doc(db, 'users', uid, 'aiNotes', 'main');
  if (payloadString.length > MAX_PAYLOAD_CHARS) {
    // Too large for one Firestore document. Keep the last valid cloud copy and local data.
    return;
  }
  const safePayload = payloadString;
  try {
    if (!docExists) {
      await setDoc(ref, {
        uid,
        payload: safePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        payload: safePayload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

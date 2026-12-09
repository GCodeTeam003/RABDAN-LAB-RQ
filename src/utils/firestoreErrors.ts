export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

/**
 * Checks whether a Firestore error represents a transient offline / unavailable network condition
 * rather than a security-rule permission denial or schema failure.
 */
export function isFirestoreOfflineOrUnavailableError(error: unknown): boolean {
  if (!error) return false;

  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';

  if (code === 'unavailable' || code === 'aborted' || code === 'deadline-exceeded') {
    return true;
  }

  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message || '')
      : String(error);

  const msg = rawMessage.toLowerCase();

  // Never treat permission denials as offline network errors
  if (msg.includes('permission-denied') || msg.includes('missing or insufficient permissions')) {
    return false;
  }

  return (
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('code=unavailable') ||
    msg.includes('network error') ||
    msg.includes('failed to fetch') ||
    msg.includes('err_internet_disconnected')
  );
}

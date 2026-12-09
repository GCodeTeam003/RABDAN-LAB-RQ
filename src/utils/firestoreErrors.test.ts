import test from 'node:test';
import assert from 'node:assert/strict';
import { isFirestoreOfflineOrUnavailableError } from './firestoreErrors';

test('isFirestoreOfflineOrUnavailableError detects offline and unavailable Firestore errors', () => {
  assert.equal(
    isFirestoreOfflineOrUnavailableError(new Error('Failed to get document because the client is offline.')),
    true
  );
  assert.equal(
    isFirestoreOfflineOrUnavailableError({
      code: 'unavailable',
      message: 'The operation could not be completed',
    }),
    true
  );
  assert.equal(
    isFirestoreOfflineOrUnavailableError(
      'Could not reach Cloud Firestore backend. Connection failed 1 times. FirebaseError: [code=unavailable]'
    ),
    true
  );
});

test('isFirestoreOfflineOrUnavailableError does not swallow permission denials or schema errors', () => {
  assert.equal(
    isFirestoreOfflineOrUnavailableError({
      code: 'permission-denied',
      message: 'Missing or insufficient permissions.',
    }),
    false
  );
  assert.equal(isFirestoreOfflineOrUnavailableError(new Error('Invalid document payload')), false);
  assert.equal(isFirestoreOfflineOrUnavailableError(null), false);
});

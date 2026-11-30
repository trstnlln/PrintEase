import { MAX_BYTES, MAX_FILE_MB } from '../src/model.mjs';
import { fail } from './http-error.mjs';

export async function boundedPdf(request) {
  const expected = Number(request.headers.get('Content-Length') ?? NaN);
  const tooLarge = () => fail(413, 'document/too-large', `Choose a PDF no larger than ${MAX_FILE_MB} MB.`);
  if (expected > MAX_BYTES) tooLarge();
  if ((request.headers.get('Content-Type') || '').split(';')[0] !== 'application/pdf') {
    fail(415, 'document/not-pdf', 'Choose a PDF document.');
  }
  if (!request.body) fail(400, 'document/empty', 'Choose a PDF document.');

  // Read directly into a bounded buffer when the HTTP body length is known.
  let bytes = Number.isSafeInteger(expected) && expected > 0 ? new Uint8Array(expected) : null;
  const reader = request.body.getReader(), parts = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const end = length + value.byteLength;
      if (end > MAX_BYTES) {
        await reader.cancel();
        tooLarge();
      }
      if (bytes && end > bytes.byteLength) {
        await reader.cancel();
        fail(400, 'document/invalid-length', 'The PDF size changed. Choose it again and retry.');
      }
      if (bytes) bytes.set(value, length);
      else parts.push(value);
      length = end;
    }
  } finally {
    reader.releaseLock();
  }
  if (bytes && length !== bytes.byteLength) {
    fail(400, 'document/invalid-length', 'The PDF upload was incomplete. Try again.');
  }
  if (length < 5) fail(400, 'document/empty', 'Choose a valid PDF document.');
  if (!bytes) {
    bytes = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) {
      bytes.set(part, offset);
      offset += part.byteLength;
    }
  }
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') {
    fail(415, 'document/not-pdf', 'Choose a valid PDF document.');
  }
  return bytes;
}

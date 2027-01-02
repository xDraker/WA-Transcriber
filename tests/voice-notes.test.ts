import { describe, expect, it } from 'vitest';
import { isMessageId } from '../src/lib/voice-notes';

describe('message identity', () => {
  it.each(['ACBA313EAF8FB4BFDE52D27B7CF949A2', '3EB0F04336EAA70631BFDF',
    'false_123456@c.us_3EB0ABCD1234', 'true_123456@g.us_ABC12345'])('accepts opaque ID %s', id => {
    expect(isMessageId(id)).toBe(true);
  });
  it.each([null, '', 'short', 'arbitrary label', '<script>', 'false__x', 'x'.repeat(129)])('rejects invalid identity %s', id => {
    expect(isMessageId(id)).toBe(false);
  });
});

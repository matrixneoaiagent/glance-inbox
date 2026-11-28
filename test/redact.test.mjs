import test from 'node:test';
import assert from 'node:assert/strict';
import { redact, containsSecret, redactDeep } from '../server/redact.mjs';

test('redacts email addresses', () => {
  assert.equal(redact('ping devrel@evenrealities.com today'), 'ping [email] today');
  assert.equal(redact('a.b+c@example.co.uk'), '[email]');
});

test('redacts international and US phone numbers', () => {
  assert.equal(redact('call +1 (415) 555-0132 now'), 'call [phone] now');
  assert.equal(redact('or 415-555-0132'), 'or [phone]');
  assert.equal(redact('EU +40 712 345 678'), 'EU [phone]');
  assert.equal(redact('0044 20 7946 0958'), '[phone]');
});

test('leaves versions, dates and short numbers alone', () => {
  assert.equal(redact('SDK 0.0.16 ships zOrderIndex'), 'SDK 0.0.16 ships zOrderIndex');
  assert.equal(redact('on 2026-11-29 at 23:59'), 'on 2026-11-29 at 23:59');
  assert.equal(redact('message 101 in chat -1001'), 'message 101 in chat -1001');
});

test('redacts bot tokens', () => {
  const token = '123456789:AAH-very_long_fake_token_value_1234567890';
  assert.equal(redact(`bot${token} failed`), 'bot[token] failed');
  assert.equal(containsSecret(token), true);
  assert.equal(containsSecret('hello'), false);
});

test('redactDeep removes secret-shaped keys and nested values', () => {
  const cleaned = redactDeep({
    token: 'abc',
    apiKey: 'def',
    nested: { text: 'mail me@example.com', authorization: 'Bearer x' },
    list: ['+1 415 555 0132'],
  });
  assert.equal(cleaned.token, '[redacted]');
  assert.equal(cleaned.apiKey, '[redacted]');
  assert.equal(cleaned.nested.authorization, '[redacted]');
  assert.equal(cleaned.nested.text, 'mail [email]');
  assert.deepEqual(cleaned.list, ['[phone]']);
});

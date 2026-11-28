import test from 'node:test';
import assert from 'node:assert/strict';
import { ruleDraft, createDraftGenerator, sanitizeDraft, MAX_DRAFT } from '../server/draft.mjs';

const message = text => ({ text, sender: 'Dana', chatLabel: 'WORK' });

test('answers a question with a short commitment', () => {
  const draft = ruleDraft(message('Can you review the Q4 numbers before the 3pm call?'));
  assert.equal(draft.source, 'rule');
  assert.match(draft.text, /^Yes - I'll take a look/);
  assert.ok(draft.text.length <= MAX_DRAFT);
});

test('matches meetings, thanks and plain statements', () => {
  assert.match(ruleDraft(message('Standup at 9?')).text, /look|join|see you/i);
  assert.match(ruleDraft(message('Thanks for the deck')).text, /Anytime/);
  assert.match(ruleDraft(message('The deck is in the shared drive')).text, /Got it/);
});

test('variant 1 is a different, fuller draft', () => {
  const concise = ruleDraft(message('Can you send the deck?'), 0);
  const fuller = ruleDraft(message('Can you send the deck?'), 1);
  assert.notEqual(concise.text, fuller.text);
  assert.ok(fuller.text.length >= concise.text.length);
});

test('sanitizeDraft strips quotes, code fences and newlines', () => {
  assert.equal(sanitizeDraft('```\n"Hello there"\n```'), 'Hello there');
  assert.equal(sanitizeDraft('line one\nline two'), 'line one line two');
  assert.ok(sanitizeDraft('x'.repeat(400)).length <= MAX_DRAFT);
});

test('LLM output is used when valid', async () => {
  const llm = { complete: async () => '  "On it - I will check and reply here."  ' };
  const generate = createDraftGenerator({ llm });
  const draft = await generate(message('Can you check this?'));
  assert.equal(draft.source, 'llm');
  assert.equal(draft.text, 'On it - I will check and reply here.');
});

test('LLM failure falls back to the rule-based draft', async () => {
  const llm = { complete: async () => { throw new Error('timeout'); } };
  const generate = createDraftGenerator({ llm });
  const draft = await generate(message('Can you check this?'));
  assert.equal(draft.source, 'rule');
  assert.ok(draft.text.length > 0);
});

test('empty LLM output falls back to the rule-based draft', async () => {
  const llm = { complete: async () => '   ' };
  const generate = createDraftGenerator({ llm });
  const draft = await generate(message('The deck is ready'));
  assert.equal(draft.source, 'rule');
});

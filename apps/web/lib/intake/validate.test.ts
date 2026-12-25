import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IntakeForm } from '../../types/intake';
import { needsGuardian, validateAbout, validateConsent, validateHealth } from './validate';

const form: IntakeForm = {
  version: 't',
  healthQuestions: [{ key: 'asthma', label: 'Asthma?' }],
  healthConditions: ['Diabetes'],
  dentalConcerns: [],
  consents: [
    { key: 'privacy', required: true, text: '' },
    { key: 'reminders', required: false, text: '' },
  ],
};

test('a child needs a guardian even when nobody picked that option', () => {
  const dateOfBirth = `${new Date().getFullYear() - 8}-01-01`;
  assert.equal(needsGuardian(dateOfBirth), true);
  assert.equal(needsGuardian('1980-01-01'), false);
  assert.equal(needsGuardian(undefined), false);
  assert.ok(validateAbout({ demographics: { dateOfBirth } }).guardianName);
});

test('every health question needs an answer, and "yes" needs a list', () => {
  assert.deepEqual(Object.keys(validateHealth({}, form)).sort(), [
    'allergies',
    'asthma',
    'conditions',
    'medications',
  ]);
  const answers = [{ key: 'asthma', answer: 'unsure' as const }];
  const health = { noConditions: true, takesMedications: 'no' as const, answers };
  assert.deepEqual(validateHealth({ health: { ...health, hasAllergies: 'no' } }, form), {});
  assert.ok(validateHealth({ health: { ...health, hasAllergies: 'yes' } }, form).allergies);
});

test('only the required consents and a name are needed to sign', () => {
  assert.deepEqual(Object.keys(validateConsent({}, form)).sort(), ['privacy', 'signedName']);
  assert.deepEqual(validateConsent({ consent: { privacy: true, signedName: 'Ada' } }, form), {});
});

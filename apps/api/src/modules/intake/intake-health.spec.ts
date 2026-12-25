import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { beforeEach, describe, expect, it } from 'vitest';
import { UpdateDraftDto, type IntakeDraftData } from './dto';
import { ageOn, firstMissingAnswer } from './intake-answers';
import { openIntakeData, sealIntakeData } from './intake-data';
import { HEALTH_QUESTIONS } from './intake-form';

const complete = (): IntakeDraftData => ({
  demographics: {
    firstName: 'Ada',
    lastName: 'Shah',
    dateOfBirth: '1990-02-03',
    phone: '416 555 0142',
    address: { street: '1 King St', city: 'Toronto' },
  },
  emergencyContact: { name: 'Sam Shah', phone: '416 555 0143' },
  health: {
    physician: { none: true },
    takesMedications: 'no',
    hasAllergies: 'yes',
    allergies: [{ allergen: 'Penicillin', emergency: true }],
    noConditions: true,
    answers: HEALTH_QUESTIONS.map(({ key }) => ({ key, answer: 'no' })),
  },
  dental: { reason: 'Check-up' },
  payment: { responsible: 'self' },
  consent: { accurate: true, privacy: true, fees: true, signedName: 'Ada Shah' },
});

describe('what a sign-up form must hold before it is signed', () => {
  it('accepts a complete form, with the optional consents left out', () => {
    expect(firstMissingAnswer(complete())).toBeNull();
  });

  it('refuses a skipped health question, an unticked consent and a missing signature', () => {
    const skipped = complete();
    skipped.health!.answers!.pop();
    expect(firstMissingAnswer(skipped)).toMatch(/every health question/);

    const noPrivacy = complete();
    noPrivacy.consent!.privacy = false;
    expect(firstMissingAnswer(noPrivacy)).toMatch(/required statements/);

    const unsigned = complete();
    unsigned.consent!.signedName = ' ';
    expect(firstMissingAnswer(unsigned)).toMatch(/sign/);
  });

  it('never reads a skipped allergy or condition list as "none"', () => {
    const allergies = complete();
    allergies.health!.allergies = [{ allergen: ' ' }];
    expect(firstMissingAnswer(allergies)).toMatch(/list your allergies/);

    const conditions = complete();
    conditions.health!.noConditions = false;
    expect(firstMissingAnswer(conditions)).toMatch(/None of these/);
  });

  it('needs a parent or guardian for a child', () => {
    const child = complete();
    child.demographics!.dateOfBirth = `${new Date().getFullYear() - 8}-01-01`;
    expect(firstMissingAnswer(child)).toMatch(/parent or guardian/);

    child.demographics!.filledBy = 'other';
    expect(firstMissingAnswer(child)).toMatch(/person filling in/);

    child.demographics!.guardian = { name: 'Sam', relationship: 'Father', phone: '4165550143' };
    expect(firstMissingAnswer(child)).toBeNull();
  });

  it('counts age by birthday', () => {
    expect(ageOn('2010-12-25', new Date(2026, 11, 25))).toBe(16);
    expect(ageOn('2010-12-26', new Date(2026, 11, 25))).toBe(15);
  });

  it('rejects answers to questions the form does not ask', async () => {
    const dto = plainToInstance(UpdateDraftDto, {
      health: { answers: [{ key: 'made_up', answer: 'yes' }], conditions: ['Made up'] },
    });
    const [error] = await validate(dto, { whitelist: true });
    expect(error.children?.map((c) => c.property).sort()).toEqual(['answers', 'conditions']);

    await expect(
      validate(plainToInstance(UpdateDraftDto, complete()), { whitelist: true }),
    ).resolves.toEqual([]);
  });
});

describe('stored sign-up forms', () => {
  beforeEach(() => {
    process.env.ENCRYPTION_KEY = 'test-only-intake-encryption-key';
  });

  it('are unreadable in the database, and open again whole', () => {
    const stored = sealIntakeData(complete());
    expect(Object.keys(stored)).toEqual(['enc']);
    expect(JSON.stringify(stored)).not.toMatch(/Penicillin|Shah/);
    expect(openIntakeData(stored)).toEqual(complete());
  });

  it('still open when saved before encryption was added', () => {
    expect(openIntakeData({ notes: 'plain' })).toEqual({ notes: 'plain' });
    expect(openIntakeData({})).toEqual({});
  });
});

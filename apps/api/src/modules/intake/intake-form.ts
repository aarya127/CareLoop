/**
 * What the new-patient form asks and what the patient agrees to. The web form draws its
 * health questions and consents from here, and a copy is kept with each signed form, so a
 * later change of wording never alters what someone signed.
 *
 * Based on the RCDSO (Ontario dental regulator) sample medical history questionnaire and
 * dental recordkeeping guidelines. The consent wording is a draft: the clinic must have it
 * confirmed before real patients sign it.
 */
export const HEALTH_QUESTIONS = [
  {
    key: 'treatment',
    label: 'Are you being treated by a doctor now, or have you been in the past year?',
    detail: 'What for?',
  },
  {
    key: 'healthChange',
    label: 'Has your health changed in the past year?',
    detail: 'What changed?',
  },
  {
    key: 'reaction',
    label: 'Have you ever had a bad reaction to a medicine, an injection or dental freezing?',
    detail: 'What happened?',
  },
  { key: 'asthma', label: 'Do you have, or have you had, asthma?' },
  {
    key: 'heart',
    label: 'Do you have, or have you had, heart or blood pressure problems?',
    detail: 'Which ones?',
  },
  {
    key: 'heartValve',
    label:
      'Have you had a heart valve replaced or repaired, a heart infection (endocarditis), a heart condition from birth, or a heart transplant?',
    detail: 'Which, and when?',
  },
  {
    key: 'joint',
    label: 'Do you have an artificial joint, such as a hip or knee?',
    detail: 'Which joint, and when?',
  },
  {
    key: 'antibiotics',
    label: 'Have you been told to take antibiotics before dental treatment?',
    detail: 'Why?',
  },
  {
    key: 'immune',
    label:
      'Do you have a condition, or take a treatment such as chemotherapy, radiation or steroids, that affects your immune system?',
    detail:
      'Anything the dentist should know? You can leave this blank and speak to them privately.',
  },
  { key: 'liver', label: 'Have you ever had hepatitis, jaundice or liver disease?' },
  {
    key: 'bleeding',
    label: 'Do you have a bleeding problem, or take blood thinners?',
    detail: 'Please explain',
  },
  {
    key: 'boneMedicine',
    label:
      'Have you ever taken medicine for osteoporosis or bone disease, such as Fosamax, Actonel or Prolia?',
    detail: 'Which one, and when?',
  },
  {
    key: 'hospital',
    label: 'Have you ever been in hospital for a serious illness or an operation?',
    detail: 'What for, and when?',
  },
  {
    key: 'family',
    label:
      'Does a medical condition run in your family, such as diabetes, heart disease or cancer?',
    detail: 'Which ones?',
  },
  { key: 'tobacco', label: 'Do you smoke, vape or chew tobacco?', detail: 'How much?' },
  {
    key: 'substances',
    label: 'Do you use cannabis, alcohol or other drugs in a way that could affect treatment?',
    detail: 'Anything the dentist should know? They can affect freezing, sedation and bleeding.',
  },
  {
    key: 'pregnancy',
    label: 'Are you pregnant or breastfeeding? (Choose No if this does not apply to you.)',
    detail: 'If pregnant, when is the baby due?',
  },
  {
    key: 'nervous',
    label: 'Do you feel nervous about dental treatment?',
    detail: 'What would make it easier?',
  },
  {
    key: 'access',
    label: 'Do you have a disability or other need we should plan for?',
    detail: 'How can we help?',
  },
  {
    key: 'other',
    label: 'Is there any other condition or illness the dentist should know about?',
    detail: 'Please explain',
  },
] as const satisfies ReadonlyArray<{ key: string; label: string; detail?: string }>;

export const HEALTH_CONDITIONS = [
  'Chest pain or angina',
  'Heart attack',
  'Heart murmur',
  'Mitral valve prolapse',
  'Rheumatic fever',
  'Pacemaker',
  'Stroke or TIA',
  'Shortness of breath',
  'Lung disease',
  'Tuberculosis',
  'Diabetes',
  'Thyroid disease',
  'Kidney disease',
  'Stomach ulcers',
  'Cancer',
  'Arthritis',
  'Seizures or epilepsy',
  'Fainting',
] as const;

export const DENTAL_CONCERNS = [
  'Toothache or pain',
  'Sensitive teeth',
  'Bleeding or sore gums',
  'Loose or broken tooth or filling',
  'Clicking or sore jaw',
  'Grinding or clenching',
  'Sores or lumps in the mouth',
  'Dry mouth',
  'How my teeth look',
] as const;

export const CONSENTS = [
  {
    key: 'accurate',
    required: true,
    text: 'The information in this form is correct and complete to the best of my knowledge. I will tell the clinic if anything changes.',
  },
  {
    key: 'privacy',
    required: true,
    text: 'The clinic may collect, use and share the personal and health information in this form to provide dental care, contact me, work with my other health providers, handle billing and meet its legal duties. I can ask to see its privacy policy. I can withdraw this consent at any time by telling the clinic, except where the law requires it to keep or share information.',
  },
  {
    key: 'fees',
    required: true,
    text: 'I understand that fees not paid by insurance must be paid by the person named as responsible for payment.',
  },
  {
    key: 'insurance',
    required: false,
    text: 'The clinic may send claims, and the information needed to process them, to the insurance company named in this form.',
  },
  {
    key: 'reminders',
    required: false,
    text: 'The clinic may send me appointment reminders and invitations to book my next check-up by email or text. I can stop these at any time.',
  },
] as const;

export const INTAKE_FORM = {
  version: '2026-12-25',
  healthQuestions: HEALTH_QUESTIONS,
  healthConditions: HEALTH_CONDITIONS,
  dentalConcerns: DENTAL_CONCERNS,
  consents: CONSENTS,
};

/** Younger patients need a parent or guardian to fill in and sign the form. */
export const GUARDIAN_UNDER_AGE = 16;

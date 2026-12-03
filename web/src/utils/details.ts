// What we ask about a learner and a partner company. DetailsForm and DetailsList draw these;
// the api checks the same fields (api/src/modules/profile/details.routes.ts).
export type Details = Record<string, string | number | null | undefined>;
export interface DetailField {
  key: string;
  label: string;
  type?: 'text' | 'area' | 'select' | 'country' | 'email' | 'phone' | 'year' | 'date';
  options?: Record<string, string>;
  hint?: string;
  max?: number;
  required?: boolean;
  autocomplete?: string;
  /** Takes the whole row. */
  wide?: boolean;
}
export interface DetailSection {
  title: string;
  /** Shown beside the title in the read view. */
  icon: string;
  text?: string;
  fields: DetailField[];
}

const INDUSTRY = {
  MINING: 'Mining',
  OIL_GAS: 'Oil and gas',
  ENERGY: 'Energy and utilities',
  CONSTRUCTION: 'Construction and engineering',
  MANUFACTURING: 'Manufacturing',
  TECHNOLOGY: 'Technology',
  FINANCE: 'Finance and investment',
  EDUCATION: 'Education and research',
  GOVERNMENT: 'Government',
  CONSULTING: 'Consulting',
  OTHER: 'Other',
};

export const LEARNER: DetailSection[] = [
  {
    title: 'Contact',
    icon: 'mdi-phone-outline',
    fields: [
      { key: 'phone', label: 'Phone number', type: 'phone', hint: 'With the country code, e.g. +66 81 234 5678' },
      { key: 'birthYear', label: 'Year of birth', type: 'year' },
      { key: 'country', label: 'Country', type: 'country', required: true },
      { key: 'city', label: 'City or province', max: 100 },
    ],
  },
  {
    title: 'Work',
    icon: 'mdi-account-tie-outline',
    fields: [
      { key: 'occupation', label: 'What do you do now?', type: 'select', required: true, options: { EMPLOYED: 'Employed', SELF_EMPLOYED: 'Self-employed or business owner', STUDENT: 'Student', LOOKING: 'Looking for work', RETIRED: 'Retired', OTHER: 'Other' } },
      { key: 'jobTitle', label: 'Job title', max: 120, autocomplete: 'organization-title' },
      { key: 'company', label: 'Company or school', max: 150, autocomplete: 'organization' },
      { key: 'industry', label: 'Industry', type: 'select', options: INDUSTRY },
      { key: 'experience', label: 'Work experience', type: 'select', options: { NONE: 'None yet', UNDER_2: 'Less than 2 years', FROM_2_TO_5: '2 to 5 years', FROM_6_TO_10: '6 to 10 years', OVER_10: 'More than 10 years' } },
      { key: 'licenseNo', label: 'Professional licence number', max: 60, hint: 'If your work needs one' },
    ],
  },
  {
    title: 'Education and goals',
    icon: 'mdi-school-outline',
    fields: [
      { key: 'education', label: 'Highest education', type: 'select', options: { SECONDARY: 'Secondary school', VOCATIONAL: 'Vocational certificate or diploma', BACHELOR: "Bachelor's degree", MASTER: "Master's degree", DOCTORATE: 'Doctorate', OTHER: 'Other' } },
      { key: 'fieldOfStudy', label: 'Field of study', max: 120 },
      { key: 'goals', label: 'What do you want to learn, and why?', type: 'area', max: 1000, wide: true },
      { key: 'heardFrom', label: 'How did you hear about us?', type: 'select', options: { SEARCH: 'Search engine', SOCIAL: 'Social media', FRIEND: 'Friend or colleague', EMPLOYER: 'My employer', EVENT: 'Event or seminar', OTHER: 'Other' } },
    ],
  },
];

export const COMPANY: DetailSection[] = [
  {
    title: 'Company',
    icon: 'mdi-office-building-outline',
    fields: [
      { key: 'legalName', label: 'Registered company name', max: 200, required: true, hint: 'As on the company registration', autocomplete: 'organization' },
      { key: 'tradingName', label: 'Trading name', max: 200, hint: 'If it is different' },
      { key: 'businessType', label: 'Type of business', type: 'select', options: { LIMITED: 'Private limited company', PUBLIC_LIMITED: 'Public limited company', PARTNERSHIP: 'Partnership', SOLE: 'Sole proprietor', STATE: 'State enterprise or government', NON_PROFIT: 'Foundation or non-profit', OTHER: 'Other' } },
      { key: 'industry', label: 'Industry', type: 'select', options: INDUSTRY },
      { key: 'companySize', label: 'Number of employees', type: 'select', options: { UP_TO_10: '1 to 10', FROM_11_TO_50: '11 to 50', FROM_51_TO_200: '51 to 200', FROM_201_TO_1000: '201 to 1,000', OVER_1000: 'More than 1,000' } },
      { key: 'country', label: 'Country of registration', type: 'country' },
    ],
  },
  {
    title: 'Registration and tax',
    icon: 'mdi-clipboard-text-outline',
    fields: [
      { key: 'registrationNo', label: 'Company registration number', max: 50 },
      { key: 'taxId', label: 'Tax ID / VAT number', max: 30 },
      { key: 'taxBranch', label: 'Tax branch', max: 50, hint: 'Head office, or the branch number' },
      { key: 'registeredAddress', label: 'Registered address', type: 'area', max: 500, wide: true, hint: 'Street, city, postcode, country' },
      { key: 'mailingAddress', label: 'Mailing address', type: 'area', max: 500, wide: true, hint: 'If documents go somewhere else' },
    ],
  },
  {
    title: 'Main contact',
    icon: 'mdi-account-outline',
    fields: [
      { key: 'contactName', label: 'Contact person', max: 120 },
      { key: 'contactPosition', label: 'Position', max: 120 },
      { key: 'contactEmail', label: 'Work email', type: 'email', max: 200 },
      { key: 'contactPhone', label: 'Phone number', type: 'phone' },
    ],
  },
  {
    title: 'Billing contact',
    icon: 'mdi-receipt-text-outline',
    text: 'The person who handles invoices and payouts, if it is someone else.',
    fields: [
      { key: 'billingName', label: 'Contact person', max: 120 },
      { key: 'billingEmail', label: 'Email for invoices', type: 'email', max: 200 },
      { key: 'billingPhone', label: 'Phone number', type: 'phone' },
    ],
  },
  {
    title: 'Authorized signatory',
    icon: 'mdi-file-certificate-outline',
    text: 'The person who may sign contracts for the company.',
    fields: [
      { key: 'signatoryName', label: 'Full name', max: 120 },
      { key: 'signatoryPosition', label: 'Position', max: 120 },
    ],
  },
];

/** Admins only: the api never sends these to the partner. */
export const COMPANY_ADMIN: DetailSection = {
  title: 'Contract (only admins see this)',
  icon: 'mdi-handshake-outline',
  fields: [
    { key: 'contractNo', label: 'Contract number', max: 80 },
    { key: 'contractStart', label: 'Contract start', type: 'date' },
    { key: 'contractEnd', label: 'Contract end', type: 'date' },
    { key: 'internalNote', label: 'Internal note', type: 'area', max: 2000, wide: true },
  ],
};

export function progress(sections: DetailSection[], d: Details | null): { done: number; total: number } {
  const keys = sections.flatMap((s) => s.fields.map((f) => f.key));
  return { done: keys.filter((k) => d?.[k] !== null && d?.[k] !== undefined && d[k] !== '').length, total: keys.length };
}

/**
 * What the contact form asks first. Six pills in a 3-2-1 pyramid, in this order.
 * The value is what the api stores and what the email subject names.
 */
export type ContactChoice = { value: string; row: 1 | 2 | 3; detail: string };

export const contactChoices: ContactChoice[] = [
  {
    value: 'Retail store',
    row: 1,
    detail: 'Custom shop fittings, displays and lighting in aluminium extrusion, 3D print and wood. On site across Europe.',
  },
  {
    value: 'Prototype',
    row: 1,
    detail: 'Physical mockups and test parts from sketch to working object, in 3D print, aluminium or wood.',
  },
  {
    value: '3D Printing',
    row: 1,
    detail: 'Custom parts, displays and small runs printed in house, alone or combined with other materials.',
  },
  {
    value: '3D Render',
    row: 2,
    detail: 'Product and space renders for campaigns, pitches and web.',
  },
  {
    value: 'Website',
    row: 2,
    detail: 'Bespoke websites, campaign pages, shops and web apps, designed and built end to end.',
  },
  {
    value: 'Other',
    row: 3,
    detail: 'Anything outside those boxes, or a mix of physical and digital work.',
  },
];

/** Rows of pill labels, top to bottom. */
export const contactChoiceRows: string[][] = [1, 2, 3].map((row) =>
  contactChoices.filter((choice) => choice.row === row).map((choice) => choice.value),
);

/** The sentence a step 1 tooltip reads for this service. */
export function contactChoiceDetail(value: string) {
  return contactChoices.find((choice) => choice.value === value)?.detail ?? '';
}

/** The service pages jump straight to the description step with these. */
export const contactPresets = ['Physical Build', 'Digital Build'];

/** Every service value the api accepts. */
export const contactServiceValues = [...contactChoices.map((choice) => choice.value), ...contactPresets];

/** An Inquire button names a build. Anything else is not a service, so step 1 asks. */
export function contactService(value: string | null | undefined) {
  return value && contactServiceValues.includes(value) ? value : '';
}

/** A preset already answers step 1, so the form opens on the description. */
export function isContactPreset(value: string) {
  return contactPresets.includes(value);
}

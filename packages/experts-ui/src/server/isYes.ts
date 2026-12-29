// Whole answers only, in the languages the package ships: "yes, but rename it"
// asks for something else, and "yes?" is a question.
const YES = new Set([
  'yes',
  'yes please',
  'yes go ahead',
  'yes do it',
  'yes approve',
  'yes approved',
  'yes confirm',
  'yes confirmed',
  'yes i approve',
  'yes i confirm',
  'go ahead',
  'do it',
  'approve',
  'approved',
  'i approve',
  'confirm',
  'confirmed',
  'i confirm',
  'sim',
  'sim por favor',
  'sim pode',
  'sim pode fazer',
  'sim pode sim',
  'sim aprovo',
  'sim aprovado',
  'sim confirmo',
  'sim confirmado',
  'pode',
  'pode sim',
  'pode fazer',
  'aprovo',
  'aprovado',
  'confirmo',
  'confirmado',
]);

/** Whether `message` is nothing but a clear yes, in English or Portuguese. */
export const isYes = (message: string): boolean =>
  YES.has(
    message
      .toLowerCase()
      .replace(/[.,!\s]+/g, ' ')
      .trim(),
  );

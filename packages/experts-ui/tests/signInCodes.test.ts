import { describe, expect, it } from 'vitest';
import { EN } from '../src/react/components/catalog/en.js';
import { PT_BR } from '../src/react/components/catalog/pt-BR.js';
import { EMAIL_NOT_ALLOWED, PERSON_FACING_SIGN_IN_CODES } from '../src/shared/signInCodes.js';

describe('the sign-in codes a person sees', () => {
  it.each(Object.entries({ en: EN, 'pt-BR': PT_BR }))(
    'each has its own message in the %s catalog',
    (_, catalog) => {
      const messages: Record<string, string> = catalog;
      for (const code of [...PERSON_FACING_SIGN_IN_CODES, EMAIL_NOT_ALLOWED]) {
        expect(messages[`experts.signIn.errors.${code}`], code).toBeTruthy();
      }
    },
  );
});

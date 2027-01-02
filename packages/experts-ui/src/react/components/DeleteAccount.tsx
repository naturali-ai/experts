'use client';

import { useState } from 'react';
import { useExperts } from '../hooks.js';
import type { DeleteAccountMessages } from './messages.js';
import { PageLayout } from './PageLayout.js';
import { useDeleteAccountText } from './strings.js';

export type DeleteAccountProps = {
  messages?: Partial<DeleteAccountMessages>;
  className?: string;
};

/**
 * Confirms deleting the person's account: everything that belongs to them is
 * deleted and they are signed out. Cancelling goes back to the chat.
 */
export const DeleteAccount = (props: DeleteAccountProps) => {
  const { auth, selectSession } = useExperts();
  const text = useDeleteAccountText(props.messages);
  const [failed, setFailed] = useState(false);

  const confirm = async () => {
    setFailed(false);
    if (await auth.deleteAccount()) selectSession(null);
    else setFailed(true);
  };

  return (
    <PageLayout
      className={props.className}
      title={text.title}
      description={text.intro}
      actions={
        <>
          <button
            type="button"
            className="experts-button experts-button--danger"
            disabled={auth.pending}
            onClick={() => void confirm()}
          >
            {auth.pending ? text.deleting : text.confirm}
          </button>
          <button
            type="button"
            className="experts-link"
            disabled={auth.pending}
            onClick={() => selectSession(null)}
          >
            {text.cancel}
          </button>
        </>
      }
    >
      {failed ? (
        <p className="experts-data__error" role="alert">
          {auth.error?.code === 'SUBSCRIPTION_ACTIVE' ? text.cancelPlanFirst : text.failed}
        </p>
      ) : null}
    </PageLayout>
  );
};

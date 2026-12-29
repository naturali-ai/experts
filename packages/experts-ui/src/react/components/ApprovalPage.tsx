'use client';

import type { ComponentType } from 'react';
import { useApproval, useApprovals, useExperts } from '../hooks.js';
import { ApprovalCard, type ApprovalCardProps } from './ApprovalCard.js';
import { ApprovalMode } from './ApprovalMode.js';
import type { ApprovalsMessages } from './messages.js';
import { PageLayout, PageSection } from './PageLayout.js';
import { fillSlots } from './slots.js';
import { errorText, useApprovalsText } from './strings.js';

/** The approvals page's slots; `null` leaves an optional one out. */
export type ApprovalPageComponents = {
  ApprovalCard: ComponentType<ApprovalCardProps>;
  /** Where the person chooses how the assistant asks. */
  ApprovalMode: ComponentType | null;
};

export type ApprovalPageProps = {
  /** The request to show; default the one in the URL, or every one waiting. */
  approvalId?: string;
  components?: Partial<ApprovalPageComponents>;
  messages?: Partial<ApprovalsMessages>;
  className?: string;
};

const DEFAULT_PARTS: ApprovalPageComponents = { ApprovalCard, ApprovalMode };

type PartProps = { text: ApprovalsMessages; Card: ComponentType<ApprovalCardProps> };

const One = (props: PartProps & { approvalId: string }) => {
  const { text, Card } = props;
  const one = useApproval(props.approvalId);
  if (one.status === 'loading') return <p className="experts-data__notice">{text.loading}</p>;
  if (one.error) {
    return (
      <p className="experts-data__error" role="alert">
        {errorText(text.errors, one.error.code)}
      </p>
    );
  }
  if (!one.approval) return <p className="experts-data__notice">{text.notFound}</p>;
  return <Card approval={one.approval} answers={one} />;
};

const Waiting = (props: PartProps) => {
  const { text, Card } = props;
  const waiting = useApprovals();
  if (waiting.status === 'ready' && !waiting.enabled) {
    return <p className="experts-data__notice">{text.off}</p>;
  }
  return (
    <PageSection title={text.waitingTitle}>
      {waiting.status === 'loading' ? (
        <p className="experts-data__notice">{text.loading}</p>
      ) : waiting.error ? (
        <p className="experts-data__error" role="alert">
          {errorText(text.errors, waiting.error.code)}
        </p>
      ) : waiting.approvals.length ? (
        waiting.approvals.map((approval) => (
          <Card key={approval.id} approval={approval} answers={waiting} />
        ))
      ) : (
        <p className="experts-data__notice">{text.none}</p>
      )}
    </PageSection>
  );
};

/**
 * The request a link names (`{paths.approvals}/{id}`), or, without one, how
 * the assistant asks and every request waiting for the person.
 */
export const ApprovalPage = (props: ApprovalPageProps) => {
  const { page, openApprovals } = useExperts();
  const text = useApprovalsText(props.messages);
  const { ApprovalCard: Card, ApprovalMode: Mode } = fillSlots(DEFAULT_PARTS, props.components);
  const approvalId =
    props.approvalId ?? (page.kind === 'approvals' ? page.approvalId : null) ?? null;
  if (approvalId) {
    return (
      <PageLayout
        title={text.requestTitle}
        breadcrumbs={[
          { label: text.title, onSelect: () => openApprovals() },
          { label: text.requestTitle },
        ]}
        className={props.className}
      >
        <One key={approvalId} approvalId={approvalId} text={text} Card={Card} />
      </PageLayout>
    );
  }
  return (
    <PageLayout title={text.title} description={text.intro} className={props.className}>
      {Mode ? <Mode /> : null}
      <Waiting text={text} Card={Card} />
    </PageLayout>
  );
};

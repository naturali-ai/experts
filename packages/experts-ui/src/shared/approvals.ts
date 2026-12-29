/** How a person lets the assistant change things. */
export type ApprovalModeId = 'read' | 'reply' | 'click';

/** From the loosest to the strictest. */
export const APPROVAL_MODES: readonly ApprovalModeId[] = ['reply', 'click', 'read'];

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'closed';

/** An action naturali holds until the person answers. */
export type ApprovalView = {
  id: string;
  status: ApprovalStatus;
  /** The app's text for the action, from `describe`; `null` shows `action` and `arguments`. */
  description: string | null;
  /** The operation held, such as `update-project`. */
  action: string | null;
  arguments: Record<string, unknown>;
  /** Whether it always needs a click. */
  sensitive: boolean;
  /** `false` while the person's mode is `read`: it can only be rejected. */
  can_approve: boolean;
  /** Whether a "yes" in the chat approves it. */
  accepts_reply: boolean;
  expires_at: string | null;
};

export type ApprovalsBody = { approvals: ApprovalView[] };

export type ApprovalModeView = {
  /** The mode in force. */
  mode: ApprovalModeId;
  /** What the person may choose, in the app's order. */
  modes: ApprovalModeId[];
};

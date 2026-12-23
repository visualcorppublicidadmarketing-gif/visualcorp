export type POSCounterStage = 'order' | 'details' | 'payment';

export type POSCounterIssue = {
  code: string;
  stage: POSCounterStage;
  state: 'blocking' | 'checking';
  label?: string;
  focusId?: string;
};

export type POSCounterNextAction =
  | { kind: 'recover'; stage: POSCounterStage; issue?: POSCounterIssue }
  | { kind: 'add-items'; stage: 'order' }
  | { kind: 'wait'; stage: POSCounterStage; issue: POSCounterIssue }
  | { kind: 'resolve'; stage: POSCounterStage; issue: POSCounterIssue }
  | { kind: 'review-payment'; stage: 'payment' };

export function getPOSCounterNextAction(input: {
  hasOrder: boolean;
  unresolvedAttempt: boolean;
  issues: readonly POSCounterIssue[];
}): POSCounterNextAction {
  if (input.unresolvedAttempt) {
    const recoveryIssue = input.issues.find((item) => item.code === 'recovery');
    return { kind: 'recover', stage: recoveryIssue?.stage || 'payment', issue: recoveryIssue };
  }
  if (!input.hasOrder) {
    return { kind: 'add-items', stage: 'order' };
  }
  const checkingIssue = input.issues.find((item) => item.state === 'checking');
  if (checkingIssue) {
    return { kind: 'wait', stage: checkingIssue.stage, issue: checkingIssue };
  }
  const blockingIssue = input.issues.find((item) => item.state === 'blocking');
  if (blockingIssue) {
    return { kind: 'resolve', stage: blockingIssue.stage, issue: blockingIssue };
  }
  return { kind: 'review-payment', stage: 'payment' };
}

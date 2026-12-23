import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveOrderCommandSummary, sortOrdersByPriority } from '../src/pages/operations/orderNextActionModel.ts';

test('prioritizes art approval and checks advisor vs production permissions', () => {
  const base = {
    id: 'j1',
    orderCode: 'PED-1234',
    customerName: 'Comercial Milagro',
    payment: { balanceCents: 4000, adjustedTotalCents: 10000, collectedCents: 6000, canCollect: true },
    design: { status: 'awaiting_review', canApprove: true, canDeliverArt: false },
    production: { status: 'in_progress', currentStageTitle: 'Diseño', completedSteps: 0, totalSteps: 3, canAdvance: false },
    delivery: { fulfillmentStatus: null, dueAt: '2026-12-28T17:00:00Z', canDeliver: true },
  };

  const advisor = resolveOrderCommandSummary(base);
  assert.equal(advisor.nextAction.id, 'approve_art');
  assert.equal(advisor.nextAction.permitted, true);

  const production = resolveOrderCommandSummary({
    ...base,
    design: { status: 'awaiting_review', canApprove: false, canDeliverArt: true },
  });
  assert.equal(production.nextAction.id, 'approve_art');
  assert.equal(production.nextAction.permitted, false);
});

test('handles blocked production, completed ready for delivery, and fully closed orders', () => {
  const blocked = resolveOrderCommandSummary({
    id: 'j2',
    orderCode: 'PED-200',
    payment: { balanceCents: 0, canCollect: true },
    design: { status: 'approved', canApprove: true, canDeliverArt: true },
    production: { status: 'blocked', currentStageTitle: 'Impresión', completedSteps: 1, totalSteps: 3, blocked: true, canAdvance: true },
    delivery: { fulfillmentStatus: null, canDeliver: true },
  });
  assert.equal(blocked.nextAction.id, 'unblock_production');
  assert.equal(blocked.blocks[2].tone, 'danger');

  const readyToDeliver = resolveOrderCommandSummary({
    id: 'j3',
    orderCode: 'PED-201',
    payment: { balanceCents: 2500, canCollect: true },
    design: { status: 'approved', canApprove: true, canDeliverArt: true },
    production: { status: 'completed', completedSteps: 3, totalSteps: 3, canAdvance: true },
    delivery: { fulfillmentStatus: 'ready_for_delivery', canDeliver: true },
  });
  assert.equal(readyToDeliver.nextAction.id, 'register_delivery');
  assert.match(readyToDeliver.nextAction.reason, /saldo pendiente/i);

  const closed = resolveOrderCommandSummary({
    id: 'j4',
    orderCode: 'PED-202',
    payment: { balanceCents: 0, adjustedTotalCents: 8000, collectedCents: 8000, canCollect: true },
    design: { status: 'approved', canApprove: true, canDeliverArt: true },
    production: { status: 'completed', completedSteps: 3, totalSteps: 3, canAdvance: true },
    delivery: { fulfillmentStatus: 'delivered', canDeliver: true },
  });
  assert.equal(closed.nextAction.id, 'none');
  assert.equal(closed.nextAction.priorityScore, 0);
});

test('sorts orders by blocker > overdue > due date', () => {
  const o1 = resolveOrderCommandSummary({
    id: '1', orderCode: 'A', dueAt: '2026-12-20', isOverdue: true,
    payment: { balanceCents: 0, canCollect: true },
    design: { status: 'approved', canApprove: true, canDeliverArt: true },
    production: { status: 'in_progress', currentStageTitle: 'Impresión', completedSteps: 1, totalSteps: 2, canAdvance: true },
    delivery: { fulfillmentStatus: null, isOverdue: true, canDeliver: true },
  });
  const o2 = resolveOrderCommandSummary({
    id: '2', orderCode: 'B', dueAt: '2026-12-30',
    payment: { balanceCents: 0, canCollect: true },
    design: { status: 'approved', canApprove: true, canDeliverArt: true },
    production: { status: 'blocked', currentStageTitle: 'Corte', completedSteps: 1, totalSteps: 2, blocked: true, canAdvance: true },
    delivery: { fulfillmentStatus: null, canDeliver: true },
  });
  const o3 = resolveOrderCommandSummary({
    id: '3', orderCode: 'C', dueAt: '2026-12-25',
    payment: { balanceCents: 1000, canCollect: true },
    design: { status: 'approved', canApprove: true, canDeliverArt: true },
    production: { status: 'completed', completedSteps: 2, totalSteps: 2, canAdvance: true },
    delivery: { fulfillmentStatus: 'delivered', canDeliver: true },
  });

  const sorted = sortOrdersByPriority([o3, o1, o2]);
  assert.deepEqual(sorted.map((item) => item.id), ['2', '1', '3']);
});

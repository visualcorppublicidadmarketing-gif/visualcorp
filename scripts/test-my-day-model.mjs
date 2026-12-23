import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMyDayInbox } from '../src/pages/operations/myDayModel.ts';

const sampleOrders = [
  {
    id: 'o-approve',
    orderCode: 'PED-10',
    customerName: 'Cliente A',
    payment: { balanceCents: 0, canCollect: true },
    design: { status: 'awaiting_review', canApprove: true, canDeliverArt: false },
    production: { status: 'in_progress', currentStageTitle: 'Diseño', completedSteps: 0, totalSteps: 3, canAdvance: false },
    delivery: { fulfillmentStatus: null, dueAt: '2026-12-26', canDeliver: true },
  },
  {
    id: 'o-blocked',
    orderCode: 'PED-11',
    customerName: 'Cliente B',
    payment: { balanceCents: 0, canCollect: true },
    design: { status: 'approved', canApprove: true, canDeliverArt: true },
    production: { status: 'blocked', currentStageTitle: 'Impresión', completedSteps: 1, totalSteps: 3, blocked: true, canAdvance: true },
    delivery: { fulfillmentStatus: null, dueAt: '2026-12-24', canDeliver: true },
  },
  {
    id: 'o-deliver',
    orderCode: 'PED-12',
    customerName: 'Cliente C',
    payment: { balanceCents: 3000, canCollect: true },
    design: { status: 'approved', canApprove: true, canDeliverArt: true },
    production: { status: 'completed', completedSteps: 3, totalSteps: 3, canAdvance: true },
    delivery: { fulfillmentStatus: 'ready_for_delivery', dueAt: '2026-12-23', canDeliver: true },
  },
];

const sampleReceivables = [
  { id: 'r1', saleCode: 'V-500', customerName: 'Empresa X', balanceCents: 8000, agingDays: 35 },
];

test('advisor sees approve, deliver, collect, and blocked orders (without production-only steps)', () => {
  const result = buildMyDayInbox({
    orders: sampleOrders,
    receivables: sampleReceivables,
    profile: { canApprove: true, canDeliver: true, canAdvance: false, canDeliverArt: false, canCollect: true },
  });

  assert.equal(result.counts.blocked, 1);
  assert.equal(result.counts.approve, 1);
  assert.equal(result.counts.deliver, 1);
  assert.equal(result.counts.collect, 1);
  assert.equal(result.counts.produce, 0);
  assert.equal(result.entries[0].bucket, 'blocked');
});

test('production profile skips approvals and collections', () => {
  const result = buildMyDayInbox({
    orders: sampleOrders,
    receivables: sampleReceivables,
    profile: { canApprove: false, canDeliver: false, canAdvance: true, canDeliverArt: true, canCollect: false },
  });

  assert.equal(result.counts.blocked, 1);
  assert.equal(result.counts.approve, 0);
  assert.equal(result.counts.deliver, 0);
  assert.equal(result.counts.collect, 0);
});

test('admin/jefe sees every bucket prioritized blocked > approve > collect aged > deliver', () => {
  const result = buildMyDayInbox({
    orders: sampleOrders,
    receivables: sampleReceivables,
    profile: { canApprove: true, canDeliver: true, canAdvance: true, canDeliverArt: true, canCollect: true },
  });

  assert.equal(result.counts.all, 4);
  assert.equal(result.entries[0].id, 'order:o-blocked');
  assert.equal(result.entries[1].id, 'order:o-approve');
});

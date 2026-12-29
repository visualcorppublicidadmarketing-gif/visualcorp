import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { rolldown } from 'rolldown';

// Execute the real shared sheet with a small hook harness. Network, child
// components and unrelated effects are isolated so this remains an offline test.
const source = readFileSync(new URL('../src/pages/operations/ProductionJobDetailSheet.tsx', import.meta.url), 'utf8');
const virtualId = 'virtual:production-sheet.tsx';
const bundle = await rolldown({
  input: virtualId,
  external: (id) => id !== virtualId,
  plugins: [{
    name: 'production-sheet-test',
    resolveId: (id) => id === virtualId ? id : null,
    load: (id) => id === virtualId ? source : null,
  }],
  transform: { jsx: { runtime: 'automatic' } },
});
const { output } = await bundle.generate({ format: 'cjs', exports: 'named' });
await bundle.close();
const outputText = output[0].code;

function createHarness(storage = new Map()) {
  let identity = { user: { id: 'user-a' }, organizationId: 'org-a' };
  let state = [];
  let effects = [];
  let stateIndex = 0;
  let effectIndex = 0;
  let pending = [];
  let changed = false;
  let storageFails = false;
  const localStorage = {
    getItem(key) {
      if (storageFails) throw new Error('Storage unavailable');
      return storage.get(key) ?? null;
    },
    setItem(key, value) {
      if (storageFails) throw new Error('Storage unavailable');
      storage.set(key, value);
    },
  };
  const hooks = {
    useState(initial) {
      const index = stateIndex++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [state[index], (next) => {
        const value = typeof next === 'function' ? next(state[index]) : next;
        if (!Object.is(value, state[index])) {
          state[index] = value;
          changed = true;
        }
      }];
    },
    useEffect(effect, deps) {
      const index = effectIndex++;
      const previous = effects[index];
      if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous[i]))) {
        effects[index] = deps;
        // Only run the preference effect. Other effects load unrelated job data.
        if (deps?.some(value => typeof value === 'string' && value.startsWith('visualcorp.production-detail-view:'))) {
          pending.push(effect);
        } else if (deps?.length === 1 && deps[0] === null) {
          pending.push(effect);
        }
      }
    },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useRef: (current) => ({ current }),
    useId: () => 'test-id',
  };
  const jsx = (type, props) => ({ type, props });
  const runtime = { jsx, jsxs: jsx, Fragment: 'Fragment' };
  const stubs = {
    useAuth: () => ({ ...identity, designGroups: [], hasPermission: () => false }),
    useConfirm: () => () => {},
    resolveProductionPermissions: () => ({
      canCoordinate: false, canEditSales: false, canEditWorkshop: false,
      canViewSales: false, canViewWorkshop: false, canActInArea: () => false,
    }),
  };
  const imports = new Proxy(stubs, { get: (target, key) => key in target ? target[key] : String(key) });
  const requireStub = (name) => name === 'react' ? hooks : name === 'react/jsx-runtime' ? runtime : imports;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'window', outputText)(
    requireStub, module, module.exports, { localStorage },
  );
  function render() {
    let tree;
    for (let i = 0; i < 10; i++) {
      stateIndex = 0;
      effectIndex = 0;
      pending = [];
      changed = false;
      tree = module.exports.ProductionJobDetailSheet({ open: true, jobId: null, onClose() {} });
      for (const effect of pending) effect();
      if (!changed) return tree;
    }
    throw new Error('Render did not settle');
  }
  return {
    render, storage,
    identify(userId, organizationId) {
      identity = { user: userId ? { id: userId } : null, organizationId };
    },
    failStorage() { storageFails = true; },
  };
}

function descendants(node, predicate, found = []) {
  if (Array.isArray(node)) {
    for (const child of node) descendants(child, predicate, found);
  } else if (node && typeof node === 'object' && node.props) {
    if (predicate(node)) found.push(node);
    descendants(node.props.children, predicate, found);
  }
  return found;
}

function readMode(tree) {
  const [dialog] = descendants(tree, node => node.type === 'Dialog');
  const radios = descendants(tree, node => node.type === 'input' && node.props.type === 'radio');
  return { dialog, radios, selected: radios.filter(radio => radio.props.checked).map(radio => radio.props.value) };
}

function select(harness, value) {
  const { radios } = readMode(harness.render());
  const radio = radios.find(item => item.props.value === value);
  assert.ok(radio, 'Expected a radio for the requested view');
  radio.props.onChange();
  return readMode(harness.render());
}

test('the shared sheet exposes three mutually exclusive views with matching dialog settings', () => {
  const harness = createHarness();
  const initial = readMode(harness.render());
  assert.deepEqual(initial.radios.map(r => r.props.value), ['compact', 'wide', 'side']);
  assert.equal(new Set(initial.radios.map(r => r.props.name)).size, 1);
  assert.deepEqual(initial.selected, ['side']);
  assert.equal(initial.dialog.props.side, 'right');
  assert.equal(initial.dialog.props.size, 'lg');

  const compact = select(harness, 'compact');
  assert.deepEqual(compact.selected, ['compact']);
  assert.equal(compact.dialog.props.side, 'center');
  assert.equal(compact.dialog.props.size, 'lg');

  const wide = select(harness, 'wide');
  assert.deepEqual(wide.selected, ['wide']);
  assert.equal(wide.dialog.props.side, 'center');
  assert.equal(wide.dialog.props.size, 'full');
  assert.match(wide.dialog.props.className, /pjd-dialog--wide/);
});

test('preferences survive remount and remain scoped to organization and user', () => {
  const storage = new Map();
  const first = createHarness(storage);
  select(first, 'wide');
  assert.equal(storage.get('visualcorp.production-detail-view:org-a:user-a'), 'wide');

  const next = createHarness(storage);
  assert.deepEqual(readMode(next.render()).selected, ['wide']);
  next.identify('user-b', 'org-a');
  assert.deepEqual(readMode(next.render()).selected, ['side']);
  select(next, 'compact');
  next.identify('user-a', 'org-b');
  assert.deepEqual(readMode(next.render()).selected, ['side']);
  next.identify('user-a', 'org-a');
  assert.deepEqual(readMode(next.render()).selected, ['wide']);
  next.identify('user-b', 'org-a');
  assert.deepEqual(readMode(next.render()).selected, ['compact']);
});

test('invalid stored values and unavailable storage keep the sheet usable', () => {
  const storage = new Map([['visualcorp.production-detail-view:org-a:user-a', 'unknown']]);
  const harness = createHarness(storage);
  assert.deepEqual(readMode(harness.render()).selected, ['side']);
  harness.failStorage();
  harness.identify('user-b', 'org-a');
  assert.deepEqual(readMode(harness.render()).selected, ['side']);
  assert.deepEqual(select(harness, 'wide').selected, ['wide']);
  assert.equal(storage.get('visualcorp.production-detail-view:org-a:user-b'), undefined);
});

test('an unauthenticated view change does not persist a shared preference', () => {
  const harness = createHarness();
  harness.identify(null, 'org-a');
  assert.deepEqual(select(harness, 'compact').selected, ['compact']);
  assert.equal(harness.storage.size, 0);
});



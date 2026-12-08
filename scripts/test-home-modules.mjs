import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HOME_PROFILE_PRESETS,
  orderHomeModules,
  resolveHomeProfiles,
  resolveHomeWidgets,
} from '../src/app/homeModules.ts';

const ALL_PROFILES = ['impresor', 'disenador_grafico', 'asesoras', 'inventario', 'admin'];

const permFromSet = (allowed) => (module, action) => allowed.has(`${module}:${action}`);

test('HOME_PROFILE_PRESETS defines all 5 canonical home profiles', () => {
  assert.deepEqual(Object.keys(HOME_PROFILE_PRESETS).sort(), [...ALL_PROFILES].sort());
  for (const key of ALL_PROFILES) {
    const preset = HOME_PROFILE_PRESETS[key];
    assert.equal(preset.key, key);
    assert.ok(preset.label.length > 0);
    assert.ok(preset.preferredModuleIds.length > 0);
    assert.ok(preset.preferredGroupIds.length > 0);
    assert.ok(preset.preferredMetricModules.length > 0);
  }
});

test('orderHomeModules filters strictly by canView, respects preferredIds, and keeps relative order for unlisted items', () => {
  const modules = [
    { id: 'alpha', allowed: true },
    { id: 'beta', allowed: false },
    { id: 'gamma', allowed: true },
    { id: 'delta', allowed: true },
    { id: 'epsilon', allowed: true },
    { id: 'zeta', allowed: false },
  ];

  const ordered = orderHomeModules(
    modules,
    ['epsilon', 'beta', 'gamma', 'epsilon'],
    (item) => item.allowed,
  );

  assert.deepEqual(
    ordered.map((item) => item.id),
    ['epsilon', 'gamma', 'alpha', 'delta'],
  );
});

test('resolveHomeProfiles maps all 5 profiles cleanly', () => {
  assert.deepEqual(resolveHomeProfiles([{ key: 'impresor', name: 'Impresor', role: 'production' }], ['production']), ['impresor']);
  assert.deepEqual(resolveHomeProfiles([{ key: 'disenador_grafico', name: 'Diseñador gráfico', role: 'production' }], ['production']), ['disenador_grafico']);
  assert.deepEqual(resolveHomeProfiles([{ key: 'asesoras', name: 'Asesoras', role: 'advisor' }], ['advisor']), ['asesoras']);
  assert.deepEqual(resolveHomeProfiles([{ key: 'inventario', name: 'Inventario', role: 'warehouse' }], ['warehouse']), ['inventario']);
  assert.deepEqual(resolveHomeProfiles([{ key: 'admin', name: 'Admin', role: 'admin' }], ['admin']), ['admin']);
});

test('resolveHomeProfiles maps coordinator and management profile keys to canonical home keys', () => {
  assert.deepEqual(resolveHomeProfiles([{ key: 'owner', name: 'Propietario', role: 'owner' }], ['owner']), ['admin']);
  assert.deepEqual(resolveHomeProfiles([{ key: 'gerencia', name: 'Gerencia', role: 'manager' }], ['manager']), ['admin']);
  assert.deepEqual(resolveHomeProfiles([{ key: 'coordinador_taller', name: 'Coordinador de taller', role: 'manager' }], ['manager']), ['admin']);
  assert.deepEqual(resolveHomeProfiles([{ key: 'encargado_local', name: 'Encargado de local', role: 'manager' }], ['manager']), ['admin']);
  assert.deepEqual(resolveHomeProfiles([{ key: 'coordinador_ventas', name: 'Coordinador de ventas', role: 'advisor' }], ['advisor']), ['asesoras']);
});

test('resolveHomeProfiles falls back to legacy roles and deduplicates multi-profile users', () => {
  assert.deepEqual(resolveHomeProfiles([], ['advisor', 'warehouse', 'owner']), ['asesoras', 'inventario', 'admin']);
  assert.deepEqual(resolveHomeProfiles([], ['production']), ['impresor']);
  assert.deepEqual(resolveHomeProfiles([], []), []);

  const multi = resolveHomeProfiles(
    [
      { key: 'owner', name: 'Propietario', role: 'owner' },
      { key: 'encargado_local', name: 'Encargado', role: 'manager' },
      { key: 'coordinador_ventas', name: 'Coord Ventas', role: 'advisor' },
      { key: 'asesoras', name: 'Asesoras', role: 'advisor' },
      { key: 'disenador_grafico', name: 'Diseño', role: 'production' },
    ],
    ['owner', 'manager', 'advisor', 'production'],
  );

  assert.deepEqual(multi, ['admin', 'asesoras', 'disenador_grafico']);
});

test('resolveHomeWidgets never enables widgets without required permissions', () => {
  const denyAll = () => false;
  for (const profile of ALL_PROFILES) {
    assert.deepEqual(resolveHomeWidgets(profile, denyAll), {
      kpis: false,
      priorities: false,
      leads: false,
      inventoryReplenishment: false,
      advisorJobs: false,
      changelog: false,
    });
  }

  assert.deepEqual(
    resolveHomeWidgets('asesoras', permFromSet(new Set(['dashboard:view', 'crm:view']))),
    {
      kpis: true,
      priorities: true,
      leads: true,
      inventoryReplenishment: false,
      advisorJobs: false,
      changelog: false,
    },
  );

  assert.deepEqual(
    resolveHomeWidgets('asesoras', permFromSet(new Set(['dashboard:view', 'sales:view', 'team:view']))),
    {
      kpis: true,
      priorities: false,
      leads: false,
      inventoryReplenishment: false,
      advisorJobs: true,
      changelog: true,
    },
  );

  assert.deepEqual(
    resolveHomeWidgets('inventario', permFromSet(new Set(['dashboard:view', 'crm:view', 'sales:view']))),
    {
      kpis: true,
      priorities: true,
      leads: false,
      inventoryReplenishment: false,
      advisorJobs: false,
      changelog: false,
    },
  );

  assert.deepEqual(
    resolveHomeWidgets('inventario', permFromSet(new Set(['dashboard:view', 'inventory:view', 'team:view']))),
    {
      kpis: true,
      priorities: true,
      leads: false,
      inventoryReplenishment: true,
      advisorJobs: false,
      changelog: true,
    },
  );
});

test('resolveHomeWidgets scopes embedded widgets to the active profile even when all permissions exist', () => {
  const allowAll = () => true;

  assert.deepEqual(resolveHomeWidgets('impresor', allowAll), {
    kpis: true,
    priorities: true,
    leads: false,
    inventoryReplenishment: false,
    advisorJobs: false,
    changelog: true,
  });

  assert.deepEqual(resolveHomeWidgets('disenador_grafico', allowAll), {
    kpis: true,
    priorities: true,
    leads: false,
    inventoryReplenishment: false,
    advisorJobs: false,
    changelog: true,
  });

  assert.deepEqual(resolveHomeWidgets('asesoras', allowAll), {
    kpis: true,
    priorities: true,
    leads: true,
    inventoryReplenishment: false,
    advisorJobs: true,
    changelog: true,
  });

  assert.deepEqual(resolveHomeWidgets('inventario', allowAll), {
    kpis: true,
    priorities: true,
    leads: false,
    inventoryReplenishment: true,
    advisorJobs: false,
    changelog: true,
  });

  assert.deepEqual(resolveHomeWidgets('admin', allowAll), {
    kpis: true,
    priorities: true,
    leads: true,
    inventoryReplenishment: true,
    advisorJobs: false,
    changelog: true,
  });
});

test('asesoras preset includes Calculadora Exprés route', () => {
  assert.ok(HOME_PROFILE_PRESETS.asesoras.preferredModuleIds.includes('/operaciones/calculadora-expres'));
});

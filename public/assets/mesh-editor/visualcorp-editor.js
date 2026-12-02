(() => {
  const axes = { x: 'X', y: 'Y', z: 'Z' };
  const views = {
    front: [0, 0, -1],
    side: [1, 0, 0],
    top: [0, 1, -0.0001],
  };
  const formatNumber = new Intl.NumberFormat('es', { maximumFractionDigits: 3 });

  function getBounds(meshes) {
    if (!meshes.length) return null;
    const min = { x: Infinity, y: Infinity, z: Infinity };
    const max = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (const mesh of meshes) {
      mesh.computeWorldMatrix(true);
      const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
      for (const axis of Object.keys(axes)) {
        min[axis] = Math.min(min[axis], minimumWorld[axis]);
        max[axis] = Math.max(max[axis], maximumWorld[axis]);
      }
    }
    return { min, max };
  }

  window.mountVisualCorpEditorTools = (editor) => {
    const { service, app } = editor;
    const camera = service.getCamera();
    const scene = service.getScene();
    const canvas = editor.querySelector('#renderCanvas');
    const marked = new Map();
    let view = 'perspective';
    let frameSelection = false;

    document.body.classList.add('vc-modeling');
    service.highlightLayer.isEnabled = false;
    service.setGridLineColor('#747084');
    service.setClearColor('#171720');

    const bar = document.createElement('div');
    bar.className = 'vc-modeling-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Herramientas de modelado Visual Corp');
    bar.innerHTML = `
      <div role="group" aria-label="Cámara">
        <label>Vista <select data-view>
          <option value="perspective">Perspectiva</option>
          <option value="front">Frontal</option>
          <option value="side">Lateral</option>
          <option value="top">Superior</option>
        </select></label>
        <button type="button" data-fit>Encuadrar todo</button>
        <button type="button" data-focus>Encuadrar selección</button>
      </div>
      <div role="group" aria-label="Modelado">
        <button type="button" data-grid>Cuadrícula</button>
        <button type="button" data-wire>Alámbrico</button>
        <label title="Mantén Ctrl o Cmd al arrastrar para ajustar por este paso">
          Paso Ctrl/Cmd <input data-snap type="number" min="0.001" max="1000" step="any">
        </label>
        <label title="Iguala la coordenada al origen de la primera pieza seleccionada">
          Alinear <select data-align aria-label="Alinear orígenes por eje">
            <option value="">Eje</option><option value="x">X</option><option value="y">Y</option><option value="z">Z</option>
          </select>
        </label>
      </div>
      <output data-dimensions aria-label="Dimensiones de la selección" aria-live="polite"></output>
    `;
    editor.before(bar);
    const find = (name) => bar.querySelector(`[data-${name}]`);
    const selectedNodes = () => service.selectedNodes.length
      ? service.selectedNodes
      : [service.selectedMesh].filter(Boolean);
    const validMesh = (mesh) => !mesh.isDisposed() && !service.isEditorHelper(mesh) && mesh.getTotalVertices() > 0;
    const selectedMeshes = () => [...new Set(selectedNodes().flatMap((node) => [
      ...(node.getTotalVertices ? [node] : []),
      ...node.getChildMeshes(),
    ]))].filter(validMesh);
    const topLevelNodes = () => {
      const nodes = selectedNodes();
      return nodes.filter((node) => !nodes.some((other) => other !== node && node.isDescendantOf(other)));
    };

    function refreshTools() {
      const meshes = selectedMeshes();
      for (const [mesh, original] of marked) {
        if (!mesh.isDisposed()) mesh.showBoundingBox = original;
      }
      marked.clear();
      for (const mesh of meshes) {
        marked.set(mesh, mesh.showBoundingBox);
        mesh.showBoundingBox = true;
      }
      find('focus').disabled = !meshes.length;
      find('wire').disabled = !meshes.length;
      find('wire').setAttribute('aria-pressed', String(Boolean(meshes.length && meshes.every((mesh) => service.isMeshWireframe(mesh)))));
      find('grid').setAttribute('aria-pressed', String(service.sceneParams.grid));
      find('align').disabled = topLevelNodes().length < 2;
      const bounds = getBounds(meshes);
      find('dimensions').textContent = bounds
        ? Object.keys(axes).map((axis) => `${axes[axis]} ${formatNumber.format(bounds.max[axis] - bounds.min[axis])}`).join(' · ')
        : '';
    }

    function fit(meshes) {
      const bounds = getBounds(meshes);
      if (!bounds) {
        camera.mode = camera.constructor.PERSPECTIVE_CAMERA;
        return;
      }
      const center = camera.position.clone();
      for (const axis of Object.keys(axes)) center[axis] = (bounds.min[axis] + bounds.max[axis]) / 2;
      const width = bounds.max.x - bounds.min.x;
      const height = bounds.max.y - bounds.min.y;
      const depth = bounds.max.z - bounds.min.z;
      const aspect = Math.max(0.01, canvas.clientWidth / Math.max(1, canvas.clientHeight));
      const radius = Math.max(0.01, Math.hypot(width, height, depth) / 2);
      const halfHeight = Math.max(
        (view === 'top' ? depth : height) / 2,
        (view === 'side' ? depth : width) / (2 * aspect),
        0.01,
      ) * 1.18;
      const distance = view === 'perspective'
        ? radius * 1.18 / Math.sin(Math.min(camera.fov, 2 * Math.atan(Math.tan(camera.fov / 2) * aspect)) / 2)
        : radius * 3;
      const direction = camera.position.subtract(service.touchOrbitTarget);
      if (view !== 'perspective') direction.set(...views[view]);
      if (!direction.lengthSquared()) direction.set(1, 0.8, -1);

      camera.mode = view === 'perspective' ? camera.constructor.PERSPECTIVE_CAMERA : camera.constructor.ORTHOGRAPHIC_CAMERA;
      camera.orthoTop = halfHeight;
      camera.orthoBottom = -halfHeight;
      camera.orthoRight = halfHeight * aspect;
      camera.orthoLeft = -camera.orthoRight;
      camera.minZ = Math.min(0.05, distance / 1000);
      camera.maxZ = Math.max(50000, distance * 30);
      camera.position.copyFrom(center).addInPlace(direction.normalize().scale(distance));
      service.touchOrbitTarget.copyFrom(center);
      camera.setTarget(center);
    }

    function fitAll() {
      fit(scene.meshes.filter((mesh) => validMesh(mesh) && mesh.isVisible && mesh.isEnabled()));
    }

    function align(axis) {
      const nodes = topLevelNodes();
      if (nodes.length < 2 || !Object.hasOwn(axes, axis)) return;
      nodes[0].computeWorldMatrix(true);
      const target = nodes[0].getAbsolutePosition()[axis];
      const changes = nodes.slice(1).map((node) => {
        node.computeWorldMatrix(true);
        const before = node.getAbsolutePosition().clone();
        const after = before.clone();
        after[axis] = target;
        return { node, before, after };
      }).filter(({ before, after }) => Math.abs(before[axis] - after[axis]) > 1e-8);
      if (!changes.length) return;
      const apply = (key) => {
        for (const change of changes) {
          if (!change.node.isDisposed()) {
            change.node.setAbsolutePosition(change[key]);
            change.node.computeWorldMatrix(true);
          }
        }
        service.refreshGizmoAttachment();
      };
      apply('after');
      service.recordAction({ name: `Alinear orígenes en ${axes[axis]}`, undo: () => apply('before'), redo: () => apply('after') });
      service.events.onSceneModified?.();
    }

    find('view').addEventListener('change', (event) => {
      view = event.target.value;
      frameSelection = false;
      fitAll();
    });
    find('fit').addEventListener('click', () => {
      frameSelection = false;
      fitAll();
    });
    find('focus').addEventListener('click', () => {
      frameSelection = true;
      fit(selectedMeshes());
    });
    find('grid').addEventListener('click', () => {
      service.setGridVisible(!service.sceneParams.grid);
      app.updatePanelButtonStates();
      refreshTools();
    });
    find('wire').addEventListener('click', () => {
      service.toggleSelectedWireframe();
      refreshTools();
    });
    find('snap').value = service.sceneParams.translateSnap;
    find('snap').addEventListener('change', (event) => {
      const input = event.target;
      if (input.value && input.validity.valid) service.setTranslateSnap(input.valueAsNumber);
      input.value = service.sceneParams.translateSnap;
    });
    find('align').addEventListener('change', (event) => {
      align(event.target.value);
      event.target.value = '';
    });
    editor.addEventListener('selection-changed', refreshTools);
    editor.addEventListener('scene-modified', () => {
      refreshTools();
      if (view !== 'perspective' && camera.mode === camera.constructor.PERSPECTIVE_CAMERA) fitAll();
    });
    const resizeObserver = new ResizeObserver(() => {
      if (view !== 'perspective') {
        if (frameSelection && selectedMeshes().length) fit(selectedMeshes());
        else fitAll();
      }
    });
    resizeObserver.observe(canvas);
    window.addEventListener('pagehide', (event) => {
      if (!event.persisted) resizeObserver.disconnect();
    });
    refreshTools();
  };
})();

const params = new URLSearchParams(location.hash.slice(1));
const status = document.getElementById('status');

function showStatus(message) {
  document.getElementById('status-message').textContent = message;
  status.hidden = !message;
}

function readModelUrl() {
  const source = params.get('model');
  if (!source) return null;
  const url = new URL(source, location.origin);
  const sameOriginHttp = url.protocol === 'http:' && url.origin === location.origin;
  if ((!sameOriginHttp && url.protocol !== 'https:') || url.username || url.password) {
    throw new Error('La dirección del modelo no es válida.');
  }
  url.hash = '';
  return url;
}

function mountEditor(modelUrl) {
  const editor = document.createElement('mesh-editor');
  if (modelUrl) editor.setAttribute('src', modelUrl.href);
  editor.addEventListener('editor-ready', () => {
    window.customizeVisualCorpEditor(editor);
    showStatus('');
  }, { once: true });
  document.body.append(editor);
  if (!editor.service) showStatus('No se pudo iniciar el editor 3D.');
}

function attachViewerControls(canvas, service) {
  const camera = service.getCamera();
  const center = service.touchOrbitTarget;
  camera.detachControl();
  const pointers = new Map();

  function zoom(factor) {
    const offset = camera.position.subtract(center);
    const length = offset.length();
    if (length > 0) {
      const radius = Math.max(camera.minZ * 4, Math.min(camera.maxZ / 4, length * factor));
      camera.position.copyFrom(center).addInPlace(offset.scale(radius / length));
    }
  }

  function orbit(dx, dy) {
    const { x, y, z } = camera.position.subtract(center);
    const radius = Math.hypot(x, y, z);
    if (!radius) return;
    const yaw = Math.atan2(x, z) - dx * 0.006;
    const pitch = Math.max(-1.5, Math.min(1.5, Math.asin(y / radius) + dy * 0.006));
    camera.position.set(
      center.x + radius * Math.cos(pitch) * Math.sin(yaw),
      center.y + radius * Math.sin(pitch),
      center.z + radius * Math.cos(pitch) * Math.cos(yaw),
    );
    camera.setTarget(center);
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const next = [event.clientX, event.clientY];
    pointers.set(event.pointerId, next);
    if (pointers.size === 1) {
      orbit(next[0] - previous[0], next[1] - previous[1]);
    } else if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
      const distance = Math.hypot(next[0] - other[0], next[1] - other[1]);
      if (distance > 0) zoom(Math.hypot(previous[0] - other[0], previous[1] - other[1]) / distance);
    }
  });
  canvas.addEventListener('lostpointercapture', (event) => pointers.delete(event.pointerId));
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    zoom(Math.exp(Math.max(-1, Math.min(1, event.deltaY * 0.002))));
  }, { passive: false });
  canvas.addEventListener('keydown', (event) => {
    const actions = {
      ArrowLeft: () => orbit(-20, 0), ArrowRight: () => orbit(20, 0),
      ArrowUp: () => orbit(0, -20), ArrowDown: () => orbit(0, 20),
      '+': () => zoom(0.85), '-': () => zoom(1.17),
    };
    if (!Object.hasOwn(actions, event.key)) return;
    event.preventDefault();
    actions[event.key]();
  });
}

function mountViewer(modelUrl) {
  document.title = 'Visor 3D · Visual Corp';
  if (!modelUrl) {
    showStatus('Selecciona un modelo 3D para visualizarlo.');
    return;
  }

  const canvas = document.createElement('canvas');
  canvas.id = 'model-view';
  canvas.setAttribute('aria-label', 'Modelo 3D interactivo. Usa las flechas para girar y los signos más y menos para acercar o alejar.');
  document.body.append(canvas);

  const service = new window.MeshEditor.MeshEditorService(canvas, {
    onModelLoaded: () => showStatus(''),
    onToast: (_message, kind) => {
      if (kind === 'error') showStatus('No se pudo cargar el modelo 3D.');
    },
  });
  service.highlightLayer.isEnabled = false;
  service.setSceneInteractionLocked(true);
  service.setGridVisible(false);
  attachViewerControls(canvas, service);
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) service.dispose();
  });

  showStatus('Cargando modelo 3D…');
  void service.loadFromUrl(modelUrl.href, modelUrl.pathname.split('/').pop());
}

try {
  if (!window.MeshEditor || !customElements.get('mesh-editor')) {
    throw new Error('No se pudo cargar el motor 3D.');
  }
  const modelUrl = readModelUrl();
  if (params.get('mode') === 'viewer') mountViewer(modelUrl);
  else mountEditor(modelUrl);
} catch {
  showStatus('No se pudo iniciar el espacio 3D. Comprueba WebGL y la dirección del modelo.');
}

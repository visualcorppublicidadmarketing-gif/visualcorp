import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type PlaqueItem = { id: string; svg: string; label: string };
import { plaqueLayout, plaqueOutline, type PlaqueShape } from './qrPlaqueLayout';
export type { PlaqueShape } from './qrPlaqueLayout';
export type PlaqueFinish = 'dark' | 'light' | 'clear' | 'mdf' | 'cintra-white' | 'cintra-black' | 'clear-blue' | 'frosted' | 'mirror';
type Props = { items: PlaqueItem[]; title: string; finish: PlaqueFinish; base: 'black' | 'gold' | 'wood'; shape: PlaqueShape; widthMm: number; heightMm: number; baseWidthMm: number; baseDepthMm: number; surfaceColor: string; textStyle: 'printed' | 'engraved'; sceneColor: string };
type SceneState = { plate: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshPhysicalMaterial>; stand: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>; foot: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>; surface: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; texture: THREE.CanvasTexture; woodTexture: THREE.CanvasTexture; canvas: HTMLCanvasElement; render: () => void; fit: (span: number) => void; rotate: (direction: number) => void; reset: () => void };

/** Normalized, editable visual geometry; not a dimensioned manufacturing model. */
function makePlaqueGeometry(shapeType: PlaqueShape) {
  const w = 2.15, h = 2.9, r = 0.17;
  const x = -w / 2, y = -h / 2;
  const shape = new THREE.Shape();
  if (shapeType === 'oval') {
    shape.absellipse(0, 0, w / 2, h / 2, 0, Math.PI * 2, false, 0); shape.closePath();
  } else if (shapeType === 'shield') {
    shape.moveTo(x, y + h); shape.lineTo(x + w, y + h); shape.lineTo(x + w, y + h * .2826); shape.lineTo(0, y); shape.lineTo(x, y + h * .2826); shape.closePath();
  } else if (shapeType === 'peak') {
    shape.moveTo(x, y); shape.lineTo(x + w, y); shape.lineTo(x + w, y + h * .7754); shape.lineTo(0, y + h); shape.lineTo(x, y + h * .7754); shape.closePath();
  } else if (shapeType === 'straight' || shapeType === 'cut') {
    const c = shapeType === 'cut' ? 0.23 : 0;
    shape.moveTo(x + c, y); shape.lineTo(x + w - c, y); shape.lineTo(x + w, y + c);
    shape.lineTo(x + w, y + h - c); shape.lineTo(x + w - c, y + h);
    shape.lineTo(x + c, y + h); shape.lineTo(x, y + h - c); shape.lineTo(x, y + c); shape.closePath();
  } else if (shapeType === 'hexagonal') {
    shape.moveTo(x + 0.28, y); shape.lineTo(x + w - 0.28, y);
    shape.lineTo(x + w, y + h * 0.22); shape.lineTo(x + w, y + h * 0.78);
    shape.lineTo(x + w - 0.28, y + h); shape.lineTo(x + 0.28, y + h);
    shape.lineTo(x, y + h * 0.78); shape.lineTo(x, y + h * 0.22); shape.closePath();
  } else {
    shape.moveTo(x + r, y); shape.lineTo(x + w - r, y);
    shape.quadraticCurveTo(x + w, y, x + w, y + r);
    if (shapeType === 'asymmetric') {
      shape.lineTo(x + w, y + h - 0.12); shape.quadraticCurveTo(x + w, y + h, x + w - 0.32, y + h - 0.03);
      shape.lineTo(x + 0.16, y + h - 0.38); shape.quadraticCurveTo(x, y + h - 0.42, x, y + h - 0.6);
    } else if (shapeType === 'arched') {
      shape.lineTo(x + w, y + h - w / 2); shape.quadraticCurveTo(x + w, y + h, 0, y + h);
      shape.quadraticCurveTo(x, y + h, x, y + h - w / 2);
    } else {
      shape.lineTo(x + w, y + h - r); shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      shape.lineTo(x + r, y + h); shape.quadraticCurveTo(x, y + h, x, y + h - r);
    }
    shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y); shape.closePath();
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 2, curveSegments: 32 });
  geometry.translate(0, 0, -0.035);
  return geometry;
}

export default function QrPlaque3D({ items, title, finish, base, shape, widthMm, heightMm, baseWidthMm, baseDepthMm, surfaceColor, textStyle, sceneColor }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneState | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch { setFailed(true); return; }
    setFailed(false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
    node.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    camera.position.set(3.1, 2.5, 5.8);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.45, 0); controls.enablePan = false; controls.enableZoom = false;
    controls.enableDamping = true; controls.dampingFactor = 0.12;
    controls.minPolarAngle = 0.5; controls.maxPolarAngle = Math.PI / 2 + 0.1;
    controls.update();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6c6475, 1.8));
    const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(3, 6, 5); scene.add(key);
    const rim = new THREE.DirectionalLight(0xc3ddff, 1.4); rim.position.set(-4, 3, -3); scene.add(rim);
    const group = new THREE.Group(); scene.add(group);
    // A subtle procedural visual suggestion; no external texture or fabrication specification.
    const woodCanvas = document.createElement('canvas'); woodCanvas.width = woodCanvas.height = 512;
    const woodContext = woodCanvas.getContext('2d');
    if (woodContext) {
      woodContext.fillStyle = '#bd9063'; woodContext.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 160; i++) {
        const x = (i * 193) % 512, width = 0.4 + ((i * 17) % 19) / 10;
        woodContext.strokeStyle = i % 3 ? 'rgba(92,55,29,.07)' : 'rgba(255,228,180,.10)';
        woodContext.lineWidth = width; woodContext.beginPath(); woodContext.moveTo(x, 0);
        woodContext.bezierCurveTo(x - 7, 150, x + 9, 340, x + 2, 512); woodContext.stroke();
      }
    }
    const woodTexture = new THREE.CanvasTexture(woodCanvas); woodTexture.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(makePlaqueGeometry('rounded'), new THREE.MeshPhysicalMaterial({ color: '#111722', roughness: 0.27, metalness: 0.12, clearcoat: 0.85, clearcoatRoughness: 0.18 }));
    plate.position.y = 1.72; group.add(plate);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.16, 0.82), new THREE.MeshStandardMaterial({ color: '#bd9a50', metalness: 0.72, roughness: 0.28 }));
    stand.position.y = 0.18; group.add(stand);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.045, 0.7), new THREE.MeshStandardMaterial({ color: '#25232a', roughness: 0.55 })); foot.position.y = 0.075; group.add(foot);
    const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 1380;
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 2.9), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false })); surface.position.set(0, 1.72, 0.057); group.add(surface);
    let frame = 0, disposed = false;
    const draw = () => { frame = 0; if (disposed) return; controls.update(); renderer.render(scene, camera); };
    const render = () => { if (!disposed && !frame) frame = requestAnimationFrame(draw); };
    controls.addEventListener('change', render);
    const resize = () => { const width = Math.max(1, node.clientWidth), height = Math.max(1, node.clientHeight); renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); render(); };
    const observer = new ResizeObserver(resize); observer.observe(node); resize();
    const lost = (event: Event) => { event.preventDefault(); setFailed(true); };
    renderer.domElement.addEventListener('webglcontextlost', lost);
    const rotate = (direction: number) => { const offset = camera.position.clone().sub(controls.target); offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), direction * Math.PI / 6); camera.position.copy(controls.target).add(offset); controls.update(); render(); };
    let fitSpan = 3;
    const fit = (span: number) => { fitSpan = span; const distance = Math.max(6.8, span / (2 * Math.tan(THREE.MathUtils.degToRad(18)) * Math.min(camera.aspect, 1)) * 1.35); const offset = camera.position.clone().sub(controls.target).normalize().multiplyScalar(distance); camera.position.copy(controls.target).add(offset); camera.far = Math.max(50, distance * 4); camera.updateProjectionMatrix(); controls.update(); render(); };
    const reset = () => { camera.position.set(3.1, 2.5, 5.8); controls.target.set(0, 1.45, 0); fit(fitSpan); };
    sceneRef.current = { plate, stand, foot, surface, texture, woodTexture, canvas, render, fit, rotate, reset };
    return () => { disposed = true; sceneRef.current = null; cancelAnimationFrame(frame); observer.disconnect(); controls.removeEventListener('change', render); controls.dispose(); renderer.domElement.removeEventListener('webglcontextlost', lost); group.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); const materials = Array.isArray(object.material) ? object.material : [object.material]; materials.forEach(material => material.dispose()); } }); texture.dispose(); woodTexture.dispose(); renderer.dispose(); renderer.domElement.remove(); };
  }, []);
  useEffect(() => {
    const state = sceneRef.current; if (!state) return;
    const previous = state.plate.geometry; state.plate.geometry = makePlaqueGeometry(shape); previous.dispose();
    const horizontalScale = (widthMm / heightMm) / (2.15 / 2.9);
    state.plate.scale.x = horizontalScale; state.surface.scale.x = horizontalScale;
    state.stand.scale.set((baseWidthMm * 2.9 / heightMm) / 2.55, 1, (baseDepthMm * 2.9 / heightMm) / 0.82);
    state.foot.scale.set(state.stand.scale.x, 1, state.stand.scale.z);
    state.fit(Math.max(3.1, widthMm * 2.9 / heightMm, baseWidthMm * 2.9 / heightMm, baseDepthMm * 2.9 / heightMm));
    const material = state.plate.material;
    material.color.set(finish === 'mirror' ? '#d4caa7' : finish === 'clear-blue' ? '#72c8e7' : finish === 'frosted' ? '#e8f5f3' : finish === 'dark' || finish === 'cintra-black' ? '#111722' : finish === 'mdf' ? '#ffffff' : finish === 'clear' ? '#c7e9f4' : '#f4f0e8');
    material.metalness = finish === 'dark' ? 0.1 : 0; material.roughness = finish === 'clear' ? 0.13 : finish === 'mdf' ? 0.85 : finish.startsWith('cintra') ? 0.75 : 0.3;
    material.clearcoat = finish === 'mdf' || finish.startsWith('cintra') ? 0.03 : 0.85;
    material.map = finish === 'mdf' ? state.woodTexture : null;
    material.transparent = ['clear','clear-blue','frosted'].includes(finish); material.opacity = finish === 'frosted' ? 0.7 : ['clear','clear-blue'].includes(finish) ? 0.4 : 1; material.metalness = finish === 'mirror' ? 0.85 : material.metalness; material.roughness = finish === 'frosted' ? 0.65 : finish === 'mirror' ? 0.18 : material.roughness; material.needsUpdate = true;
    state.stand.material.color.set(base === 'gold' ? '#bd9a50' : base === 'wood' ? '#a8794e' : '#222127');
    state.stand.material.metalness = base === 'gold' ? 0.72 : 0.1; state.stand.material.roughness = base === 'gold' ? 0.28 : 0.5; state.render();
  }, [finish, base, shape, widthMm, heightMm, baseWidthMm, baseDepthMm]);
  useEffect(() => {
    const state = sceneRef.current; if (!state) return;
    const ctx = state.canvas.getContext('2d'); if (!ctx) return;
    let cancelled = false;
    const images = items.map(item => new Promise<HTMLImageElement | null>(resolve => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => resolve(null); image.src = item.svg; }));
    Promise.all(images).then(loaded => {
      if (cancelled) return;
      ctx.clearRect(0, 0, state.canvas.width, state.canvas.height);
      if (surfaceColor) { ctx.fillStyle = surfaceColor; ctx.fill(new Path2D(plaqueOutline(shape))); }
      ctx.fillStyle = textStyle === 'engraved' ? '#788991' : finish === 'dark' || finish === 'cintra-black' ? '#ffffff' : '#17202b'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 64px sans-serif'; ctx.fillText(title || 'ESCANEA AQUÍ', 512, shape === 'oval' ? 260 : shape === 'arched' || shape === 'asymmetric' ? 210 : 120, shape === 'oval' ? 600 : 760);
      if (!items.length) { ctx.font = '42px sans-serif'; ctx.fillText('Agrega un QR a tu placa', 512, 680, 720); }
      const positions = plaqueLayout(shape, items.length, widthMm, heightMm);
      items.forEach((item, i) => {
        const position = positions[i];
        if (loaded[i]) ctx.drawImage(loaded[i]!, position.x, position.y, position.width, position.height);
        ctx.font = 'bold 38px sans-serif'; ctx.fillText(item.label, position.labelX, position.labelY, items.length === 1 ? 700 : 390);
      });
      state.texture.needsUpdate = true; state.render();
    });
    return () => { cancelled = true; };
  }, [items, title, finish, shape, widthMm, heightMm, surfaceColor, textStyle]);
  return <div className="vc-qr-3d-viewer"><div ref={host} className="vc-qr-3d-canvas" style={{ background: sceneColor }} role="img" aria-label="Vista tridimensional interactiva de la placa; arrastra para girar">{failed && <p role="alert">No se pudo mostrar la vista 3D en este dispositivo. Puedes seguir usando el archivo de impresión.</p>}</div><div className="vc-qr-3d-view-buttons" aria-label="Controles de vista 3D"><button type="button" onClick={() => sceneRef.current?.rotate(-1)}>Girar a la izquierda</button><button type="button" onClick={() => sceneRef.current?.reset()}>Restablecer vista</button><button type="button" onClick={() => sceneRef.current?.rotate(1)}>Girar a la derecha</button></div></div>;
}

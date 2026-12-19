import * as THREE from 'three';

type Landmark = {
  mesh: THREE.InstancedMesh;
  count: number;
  spacing: number;
  x: number;
  y: number;
  scale: [number, number, number];
  rotation: [number, number, number];
  spread: number;
};

export function createLandscapes(scene: THREE.Scene) {
  const worlds = Array.from({ length: 9 }, () => new THREE.Group());
  const landmarks: Landmark[][] = worlds.map(() => []);
  const transform = new THREE.Object3D();
  const twoSided = new THREE.MeshBasicMaterial({
    color: 0x3adcfb,
    transparent: true,
    opacity: 0.33,
    side: THREE.DoubleSide,
  });
  const luminous = (color: number) => new THREE.MeshBasicMaterial({ color });
  const rock = (color: number, emissive: number) =>
    new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: 0.54,
      flatShading: true,
      metalness: 0.35,
      roughness: 0.46,
    });

  function pair(
    world: number,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    spacing: number,
    x: number,
    y: number,
    scale: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0],
    spread = 0,
  ) {
    const count = Math.floor(245 / spacing) * 2;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    worlds[world].add(mesh);
    landmarks[world].push({
      mesh,
      count,
      spacing,
      x,
      y,
      scale,
      rotation,
      spread,
    });
  }

  // Horizonte: art deco pylons define the neon avenue.
  pair(
    0,
    new THREE.BoxGeometry(),
    rock(0x27174b, 0x701879),
    15,
    7.5,
    3,
    [0.7, 6, 0.8],
    [0, 0, 0],
    1,
  );
  pair(
    0,
    new THREE.OctahedronGeometry(),
    luminous(0xff58b8),
    15,
    7.5,
    6.8,
    [0.66, 1.1, 0.66],
    [0, 0, 0],
    1,
  );
  // Frecuencia: repeating waveforms and luminous antenna dishes.
  for (let i = 0; i < 4; i++) {
    const h = 2.2 + Math.sin(i * 1.3) * 1.6;
    pair(
      1,
      new THREE.BoxGeometry(),
      luminous(0x28c8ff),
      18,
      7 + i * 1.14,
      h / 2,
      [0.21, h, 0.21],
    );
  }
  pair(
    1,
    new THREE.TorusGeometry(1, 0.06, 5, 24),
    luminous(0x63ffff),
    18,
    10.4,
    5,
    [2.1, 2.1, 2.1],
    [0.36, 0.46, 0.2],
  );
  // Eclipse: dark floating monoliths nested in violet rings.
  pair(
    2,
    new THREE.OctahedronGeometry(),
    rock(0x17122d, 0x6c17a8),
    25,
    8,
    5.8,
    [2.8, 5.1, 2],
    [0, 0.3, 0.18],
  );
  pair(
    2,
    new THREE.TorusGeometry(1, 0.035, 6, 36),
    luminous(0xda68ff),
    25,
    8,
    5.8,
    [4.3, 4.3, 4.3],
    [0.68, 0.1, 0],
  );
  // Glaciar: tightly packed crystalline peaks, including transparent icy facets.
  pair(
    3,
    new THREE.ConeGeometry(1, 3, 5),
    rock(0x4884aa, 0x167eb0),
    13,
    7.7,
    3,
    [2.25, 2.1, 1.7],
    [0, 0.7, -0.24],
    1.6,
  );
  pair(
    3,
    new THREE.OctahedronGeometry(),
    twoSided,
    13,
    10.7,
    5,
    [2.1, 5, 2.3],
    [0, 0.1, 0.26],
    1.6,
  );
  // Magma: fractured basalt spires and incandescent fissures.
  pair(
    4,
    new THREE.DodecahedronGeometry(),
    rock(0x3c1e30, 0x993112),
    17,
    8.3,
    2.7,
    [3.1, 4.6, 3],
    [0.17, 0.7, 0.3],
    1,
  );
  pair(
    4,
    new THREE.CylinderGeometry(0.3, 1, 3, 7),
    luminous(0xff692c),
    17,
    8.3,
    4.7,
    [0.7, 1.6, 0.7],
    [0, 0, 0.3],
    1,
  );
  pair(
    4,
    new THREE.TorusGeometry(1, 0.085, 6, 24),
    luminous(0xff2e1d),
    17,
    8.3,
    0.22,
    [2.9, 2.9, 1],
    [Math.PI / 2, 0, 0],
    1,
  );
  // Selva eléctrica: towering branching trunks and bioluminescent geometric crowns.
  pair(
    5,
    new THREE.CylinderGeometry(0.35, 0.7, 1, 6),
    rock(0x174a35, 0x14542b),
    11.5,
    8.1,
    3.5,
    [1.1, 7, 1.1],
    [0.08, 0, 0.12],
    1,
  );
  pair(
    5,
    new THREE.IcosahedronGeometry(),
    rock(0x32bc67, 0x02d99c),
    11.5,
    8.6,
    7.4,
    [3.5, 1.5, 3],
    [0.1, 0.7, 0],
    1,
  );
  pair(
    5,
    new THREE.ConeGeometry(1, 1, 5),
    luminous(0xb9fa65),
    11.5,
    7.2,
    7.5,
    [0.28, 2, 0.28],
    [0.4, 0, 0.32],
    1,
  );
  // Órbita: orbital debris and sparse ringed satellites, suspended over a void.
  pair(
    6,
    new THREE.IcosahedronGeometry(),
    rock(0x385685, 0x355c98),
    19,
    11,
    8.4,
    [3.3, 3.3, 3.3],
    [0.4, 0.9, 0.2],
    3,
  );
  pair(
    6,
    new THREE.TorusGeometry(1, 0.045, 5, 36),
    luminous(0x88caff),
    19,
    11,
    8.4,
    [5.8, 5.8, 5.8],
    [0.7, 0.35, 0.2],
    3,
  );
  // Tormenta: skeletal conductors linked by zigzag lightning.
  pair(
    7,
    new THREE.CylinderGeometry(0.24, 0.55, 1, 6),
    rock(0x353f5a, 0x344980),
    21,
    8.2,
    5,
    [1, 10, 1],
    [0, 0, 0.06],
  );
  pair(
    7,
    new THREE.OctahedronGeometry(),
    luminous(0xcae7ff),
    21,
    8.2,
    10.4,
    [1, 1.4, 1],
  );
  for (let i = 0; i < 4; i++) {
    pair(
      7,
      new THREE.BoxGeometry(),
      luminous(i % 2 ? 0xb9caff : 0xffffff),
      21,
      8.2 + (i % 2) * 0.9,
      8.8 - i * 1.6,
      [0.1, 1.9, 0.1],
      [0, 0, i % 2 ? 0.6 : -0.6],
    );
  }
  // Supernova: molten solar fragments and enormous concentric shock rings.
  pair(
    8,
    new THREE.IcosahedronGeometry(),
    rock(0xff812e, 0xff5425),
    28,
    9.3,
    5.2,
    [3.7, 3.7, 3.7],
    [0.4, 0.5, 0.35],
    1.3,
  );
  pair(
    8,
    new THREE.TorusGeometry(1, 0.045, 6, 40),
    luminous(0xffce72),
    28,
    9.3,
    5.2,
    [5, 5, 5],
    [0.2, 0.6, 0.3],
    1.3,
  );
  pair(
    8,
    new THREE.TorusGeometry(1, 0.025, 6, 40),
    luminous(0xffa85c),
    28,
    9.3,
    5.2,
    [6.7, 6.7, 6.7],
    [0.5, 0.1, 0.8],
    1.3,
  );

  // Distant silhouettes and near landmarks use the same looping motion.
  worlds.forEach((group, i) => {
    group.visible = i === 0;
    scene.add(group);
  });
  return function renderLandscape(
    sector: number,
    travel: number,
    time: number,
  ) {
    const index = THREE.MathUtils.clamp(sector - 1, 0, 8);
    worlds.forEach((world, i) => {
      world.visible = index === i;
    });
    for (const item of landmarks[index]) {
      const { count, mesh, spacing, x, y, scale, rotation, spread } = item;
      const loop = (count / 2) * spacing;
      for (let i = 0; i < count; i++) {
        const sign = i % 2 ? 1 : -1;
        const row = Math.floor(i / 2);
        const z = 9 - ((row * spacing - (travel % loop) + loop) % loop);
        const floating = index === 6 || index === 2 || index === 8;
        transform.position.set(
          sign * (x + Math.sin(row * 3.18) * spread),
          y + (floating ? Math.sin(row + time * 0.9) * 0.6 : 0),
          z,
        );
        transform.rotation.set(
          rotation[0],
          sign * rotation[1] + (floating ? time * 0.08 : 0),
          sign * rotation[2],
        );
        transform.scale.set(...scale);
        transform.updateMatrix();
        mesh.setMatrixAt(i, transform.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}

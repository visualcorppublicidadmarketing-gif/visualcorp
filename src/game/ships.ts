import * as THREE from 'three';

export const shipColors = [0x71fbff, 0xffa138, 0x32ffd5, 0xde7cff, 0xffe16d];

export function createAlternativeShips(parent: THREE.Group) {
  const wings = [
    [
      [0.2, -1.35],
      [0.65, -1.2],
      [1.15, 1.32],
      [0.69, 1.45],
      [0.38, 0.1],
    ],
    [
      [0.2, -0.85],
      [1.57, -0.3],
      [1.45, 0.26],
      [0.82, 0.98],
      [0.32, 0.45],
    ],
    [
      [0.23, -1.04],
      [1.24, -1.34],
      [1.39, -0.45],
      [0.76, 0.64],
      [1.38, 1.25],
      [0.37, 0.88],
    ],
    [
      [0.24, -1.26],
      [0.85, -0.22],
      [1.55, -0.91],
      [1.38, 0.39],
      [0.95, 1.36],
      [0.36, 0.72],
    ],
  ];
  return wings.map((outline, i) => {
    const group = new THREE.Group();
    const accent = shipColors[i + 1];
    const metal = new THREE.MeshStandardMaterial({
      color: [0xe55d20, 0x207e89, 0x432482, 0xc88a20][i],
      emissive: accent,
      emissiveIntensity: 0.19,
      metalness: 0.65,
      roughness: 0.3,
      flatShading: true,
    });
    const light = new THREE.MeshBasicMaterial({ color: accent });
    const dark = new THREE.MeshStandardMaterial({
      color: 0x181b33,
      metalness: 0.75,
      roughness: 0.24,
    });
    const glass = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.73,
      metalness: 0.45,
      roughness: 0.16,
    });
    function part(
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
      sx = 1,
      sy = 1,
      sz = 1,
    ) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      group.add(mesh);
      return mesh;
    }
    part(
      new THREE.OctahedronGeometry(),
      metal,
      0,
      0.05,
      -0.17,
      [0.42, 0.54, 0.35, 0.44][i],
      0.33,
      [1.52, 1.3, 1.42, 1.62][i],
    );
    part(
      new THREE.OctahedronGeometry(),
      glass,
      0,
      0.32,
      -0.48,
      0.23,
      0.18,
      0.59,
    );
    for (const sign of [-1, 1]) {
      const wing = new THREE.Shape();
      outline.forEach(([x, z], j) => {
        if (j === 0) wing.moveTo(sign * x, z);
        else wing.lineTo(sign * x, z);
      });
      wing.closePath();
      const mesh = part(
        new THREE.ExtrudeGeometry(wing, { depth: 0.1, bevelEnabled: false }),
        metal,
        0,
        0.14,
        0,
      );
      mesh.rotation.x = Math.PI / 2;
      // Emissive leading edges trace the distinct outline.
      const line = outline.slice(0, 3);
      for (let j = 0; j < 2; j++) {
        const a = line[j],
          b = line[j + 1];
        const dx = sign * (b[0] - a[0]),
          dz = b[1] - a[1];
        const strip = part(
          new THREE.BoxGeometry(0.045, 0.04, Math.hypot(dx, dz)),
          light,
          (sign * (a[0] + b[0])) / 2,
          0.162,
          (a[1] + b[1]) / 2,
        );
        strip.rotation.y = Math.atan2(dx, dz);
      }
      const pod = part(
        new THREE.CylinderGeometry(0.17, 0.23, [1.66, 0.91, 1.32, 1.12][i], 7),
        dark,
        sign * 0.66,
        -0.02,
        0.36,
      );
      pod.rotation.x = Math.PI / 2;
      part(
        new THREE.TorusGeometry(0.21, 0.04, 5, 14),
        light,
        sign * 0.66,
        -0.02,
        1.03,
      );
      if (i === 0 || i === 3) {
        const fin = part(
          new THREE.ConeGeometry(0.35, 0.8, 3),
          metal,
          sign * 0.68,
          0.31,
          0.65,
          0.6,
          1,
          1,
        );
        fin.rotation.z = sign * -0.3;
      }
      if (i === 1)
        part(
          new THREE.SphereGeometry(0.32, 12, 8),
          glass,
          sign * 1.17,
          0.16,
          0.02,
          1,
          0.4,
          1,
        );
      if (i === 2)
        part(
          new THREE.BoxGeometry(0.13, 0.36, 0.7),
          dark,
          sign * 1.17,
          0.17,
          -0.68,
        );
    }
    group.visible = false;
    parent.add(group);
    return group;
  });
}

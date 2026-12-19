import * as THREE from 'three';
import type { Frame } from './engine';
import { createLandscapes } from './landscapes';
import { createAlternativeShips, shipColors } from './ships';

const TRACK_WIDTH = 8.8;
const LANE = 2.65;
const WORLD_DEPTH = 245;
const palette = [
  {
    sky: 0xc938b8,
    sun: 0xff8d49,
    line: 0xfc3ab7,
    ground: 0x120c2b,
    fog: 0x281044,
  },
  {
    sky: 0x2c8df8,
    sun: 0x50e8ff,
    line: 0x00ddff,
    ground: 0x080e2a,
    fog: 0x10274b,
  },
  {
    sky: 0x963dfc,
    sun: 0xff4f99,
    line: 0xca58ff,
    ground: 0x170b2a,
    fog: 0x2a1047,
  },
  {
    sky: 0x369dce,
    sun: 0xc4f7ff,
    line: 0x83eaff,
    ground: 0x0a263e,
    fog: 0x173b55,
  },
  {
    sky: 0xc72715,
    sun: 0xffba35,
    line: 0xff6a2e,
    ground: 0x2b1017,
    fog: 0x4d1b1c,
  },
  {
    sky: 0x27a454,
    sun: 0xa9fb83,
    line: 0x41eca2,
    ground: 0x092721,
    fog: 0x0d422f,
  },
  {
    sky: 0x273f8c,
    sun: 0x8fc7ff,
    line: 0x8ebfff,
    ground: 0x070d21,
    fog: 0x151e45,
  },
  {
    sky: 0x5361c9,
    sun: 0xcbe2ff,
    line: 0x95b9ff,
    ground: 0x11182c,
    fog: 0x252b52,
  },
  {
    sky: 0xe35b23,
    sun: 0xffe49e,
    line: 0xffce71,
    ground: 0x331323,
    fog: 0x57253a,
  },
];

function rng(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.15, 'rgba(255,255,255,.65)');
  gradient.addColorStop(0.42, 'rgba(255,255,255,.15)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function material(color: number, emissive = 0x000000, intensity = 0) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: intensity,
    metalness: 0.6,
    roughness: 0.32,
    flatShading: true,
  });
}

function hullGeometry() {
  const p = [
    0, 0.24, -1.65, -0.64, -0.18, 0.85, 0.64, -0.18, 0.85, 0, 0.52, 0.46, -0.48,
    0.2, 0.88, 0.48, 0.2, 0.88, 0, -0.32, 0.32,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex([
    0, 1, 4, 0, 4, 3, 0, 3, 5, 0, 5, 2, 0, 2, 6, 0, 6, 1, 1, 6, 2, 1, 2, 5, 1,
    5, 4, 4, 5, 3,
  ]);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  g.dispose();
  return flat;
}

export function createScene(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x281044, 0.0085);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 310);
  const random = rng(2818);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const glowMap = glowTexture();
  // Full-screen procedural sky, with aspect-correct sun and layered mountain silhouettes.
  const skyUniforms = {
    aspect: { value: 1 },
    time: { value: 0 },
    sky: { value: new THREE.Color(palette[0].sky) },
    sun: { value: new THREE.Color(palette[0].sun) },
    hit: { value: 0 },
    sector: { value: 1 },
  };
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader:
        'varying vec2 uvp; void main(){ uvp=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `
      varying vec2 uvp;
      uniform float aspect,time,hit,sector;
      uniform vec3 sky,sun;
      float hash(vec2 v){return fract(sin(dot(v,vec2(127.1,311.7)))*43758.5453);}
      float mountain(float x,float phase){return abs(sin(x*6.1+phase)*.56+sin(x*12.4+phase*2.3)*.27+sin(x*27.1+phase)*.12);}
      void main(){
        vec2 uv=uvp; vec2 p=vec2((uv.x-.5)*aspect,uv.y-.74);
        float nx=(uv.x-.5)*aspect; float h=uv.y; vec3 col=mix(vec3(.054,.014,.13), vec3(.005,.006,.055), smoothstep(.62,1.,h));
        col += sky*.39*exp(-abs(h-.65)*9.0);
        float halo=exp(-length(p)*7.2);
        col += sun*halo*.33;
        vec2 cell=floor(vec2(uv.x*aspect,uv.y)*180.);
        vec2 local=fract(vec2(uv.x*aspect,uv.y)*180.)-.5;
        float star=step(.986,hash(cell))*(1.-smoothstep(0.,.14,length(local)))*smoothstep(.69,.95,h);
        col += vec3(.74,.85,1.)*star*(.64+.36*sin(time*.7+hash(cell)*30.));
        float disk=1.-smoothstep(.182,.185,length(p));
        float stripe=step(.24,fract((p.y+.18)*59.));
        float bars=mix(stripe,1.,smoothstep(-.035,.035,p.y));
        vec3 sunColor=mix(sky*.9,sun,smoothstep(-.18,.18,p.y));
        float r=length(p);
        if(sector==3.) {
          col+=sun*(1.-smoothstep(.008,.027,abs(r-.154)))*.8;
          col=mix(col,vec3(.013,.009,.044),1.-smoothstep(.145,.148,r));
        } else if(sector==7.) {
          vec2 q=p-vec2(.1,-.005); q=mat2(.94,.342,-.342,.94)*q;
          float ring=1.-smoothstep(.008,.018,abs(length(vec2(q.x,q.y*2.8))-.25));
          col=mix(col,sun*.65,ring*.7);
          col=mix(col,mix(sky*.6,sun,.35+.3*sin(p.y*80.)),disk);
        } else if(sector==9.) {
          float ray=.45+.55*sin(atan(p.y,p.x)*21.+time*.36);
          col+=sun*exp(-r*3.4)*ray*.32;
          col=mix(col,sun,disk*.9);
          col+=sun*(1.-smoothstep(.003,.013,abs(r-.225)))*.38;
        } else {
          col=mix(col,sunColor,disk*mix(bars,1.,step(3.,sector)));
        }
        if(sector==4. || sector==6. || sector==8.) {
          float ribbon=abs(h-.79-sin(nx*6.+time*.12)*.025-sin(nx*12.)*.018);
          col+=sky*exp(-ribbon*25.)*.40*step(.2,sin(nx*8.+time*.23));
        }

        float farPeak=.635+mountain(nx+0.19,2.1)*.087;
        float nearPeak=.612+mountain(nx-0.14,4.2)*.07;
        col=mix(col,mix(vec3(.045,.012,.10),sky*.28,.24),1.-smoothstep(farPeak-.002,farPeak+.002,h));
        col=mix(col,sky*.46,(1.-smoothstep(.001,.003,abs(h-farPeak)))*.7);
        col=mix(col,vec3(.022,.01,.07),1.-smoothstep(nearPeak-.002,nearPeak+.002,h));
        col=mix(col,sky*.57,(1.-smoothstep(.001,.003,abs(h-nearPeak)))*.8);
        col=mix(col,vec3(.35,.008,.02),hit*.15);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  scene.add(sky);
  scene.add(new THREE.HemisphereLight(0xb9ddff, 0x672a85, 2.5));
  const key = new THREE.DirectionalLight(0xcaccff, 2.1);
  key.position.set(-4, 8, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff1ec6, 2.6);
  rim.position.set(8, 4, -10);
  scene.add(rim);

  const trackMat = new THREE.ShaderMaterial({
    uniforms: {
      travel: { value: 0 },
      tint: skyUniforms.sky,
      boost: { value: 0 },
    },
    vertexShader: `varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: `varying vec3 wp;uniform float travel,boost;uniform vec3 tint;
    void main(){
      float x=abs(wp.x),d=max(0.,-wp.z);
      float shoulder=exp(-abs(4.4-x)*2.8);
      float lane=exp(-abs(1.325-x)*5.);
      float grid=abs(fract((wp.z-travel)*.2)-.5);
      float dash=1.-smoothstep(0.,.016+fwidth(grid),grid);
      vec3 floorColor=vec3(.055,.05,.14)+tint*(.035+.49*shoulder+.07*dash)+vec3(.09,.48,.87)*(lane*.26+boost*.25);
      gl_FragColor=vec4(mix(floorColor,tint*.28+vec3(.035,.019,.055),smoothstep(28.,145.,d)),1.);
    }`,
  });
  const groundMat = new THREE.MeshBasicMaterial({ color: palette[0].ground });
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_WIDTH, WORLD_DEPTH + 22),
    trackMat,
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.025, -WORLD_DEPTH / 2 + 6);
  scene.add(road);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(480, WORLD_DEPTH + 28),
    groundMat,
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.045, -WORLD_DEPTH / 2 + 6);
  scene.add(ground);

  const railMaterial = new THREE.MeshBasicMaterial({ color: palette[0].line });
  const railGlow = new THREE.MeshBasicMaterial({
    color: palette[0].line,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  });
  const laneMaterial = new THREE.MeshBasicMaterial({ color: 0x9bcbff });
  const shoulderMat = new THREE.MeshBasicMaterial({ color: 0x353363 });
  function box(
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = scene,
  ) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  for (const sign of [-1, 1]) {
    box(
      0.065,
      0.08,
      WORLD_DEPTH + 10,
      railMaterial,
      sign * (TRACK_WIDTH / 2),
      0.07,
      -WORLD_DEPTH / 2 + 5,
    );
    box(
      0.32,
      0.015,
      WORLD_DEPTH + 10,
      railGlow,
      sign * (TRACK_WIDTH / 2),
      0.08,
      -WORLD_DEPTH / 2 + 5,
    );
    box(
      0.04,
      0.05,
      WORLD_DEPTH + 10,
      shoulderMat,
      sign * (TRACK_WIDTH / 2 + 0.65),
      0.03,
      -WORLD_DEPTH / 2 + 5,
    );
  }
  const dashCount = 88;
  const dashes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.045, 0.025, 1.55),
    laneMaterial,
    dashCount,
  );
  const crossLines = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.025, 0.035),
    railGlow,
    240,
  );
  const pylons = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.09, 1.2, 0.12),
    railMaterial,
    84,
  );
  scene.add(dashes, crossLines, pylons);
  for (let ix = 0; ix < 24; ix++) {
    const x = (ix % 12) * 3.1 + TRACK_WIDTH / 2 + 1.2;
    box(
      0.016,
      0.012,
      WORLD_DEPTH + 12,
      railGlow,
      (ix < 12 ? -1 : 1) * x,
      0.012,
      -WORLD_DEPTH / 2 + 6,
    );
  }
  const buildings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    material(0x0a1025),
    120,
  );
  const windows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
    2800,
  );
  const roofLights = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.08, 1),
    railMaterial,
    120,
  );
  let windowCount = 0;
  for (let i = 0; i < 120; i++) {
    const side = i % 2 ? 1 : -1;
    let x = side * (14 + random() * 70);
    const z = -48 - random() * 171;
    const w = 2.7 + random() * 5,
      d = 2 + random() * 5,
      h = 3 + random() * 20;
    dummy.position.set(x, h / 2, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    buildings.setMatrixAt(i, dummy.matrix);
    buildings.setColorAt(
      i,
      tint.setHSL(0.66 + random() * 0.08, 0.5, 0.2 + random() * 0.18),
    );
    dummy.position.set(x, h, z);
    dummy.scale.set(w, 0.9, d);
    dummy.updateMatrix();
    roofLights.setMatrixAt(i, dummy.matrix);
    for (let y = 1.25; y < h - 0.5; y += 1.25) {
      for (let xx = -w / 2 + 0.45; xx < w / 2 - 0.3; xx += 0.77) {
        if (random() > 0.53 || windowCount >= 2800) continue;
        dummy.position.set(x + xx, y, z + d / 2 + 0.011);
        dummy.scale.set(0.31, 0.52, 1);
        dummy.updateMatrix();
        windows.setMatrixAt(windowCount, dummy.matrix);
        windows.setColorAt(
          windowCount++,
          tint.set(
            random() > 0.68 ? 0xff81c8 : random() > 0.45 ? 0x53baf9 : 0xf8ca88,
          ),
        );
      }
    }
  }
  windows.count = windowCount;
  scene.add(buildings, windows, roofLights);
  const renderLandscape = createLandscapes(scene);

  const ship = new THREE.Group();
  scene.add(ship);
  const shipBody = material(0x8998b5, 0x152e70, 0.7);
  const shipDark = material(0x202c57, 0x09133a, 0.4);
  const cyan = new THREE.MeshBasicMaterial({ color: 0x71fbff });
  const pink = new THREE.MeshBasicMaterial({ color: 0xf42fda });
  const hull = new THREE.Mesh(hullGeometry(), shipBody);
  ship.add(hull);
  const rib = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), shipDark);
  rib.scale.set(0.38, 0.29, 0.73);
  rib.position.set(0, 0.27, -0.45);
  ship.add(rib);
  const canopy = new THREE.Mesh(
    new THREE.OctahedronGeometry(1, 0),
    material(0x34a4e2, 0x147dff, 1.1),
  );
  canopy.scale.set(0.28, 0.14, 0.49);
  canopy.position.set(0, 0.39, -0.37);
  ship.add(canopy);
  for (const sign of [-1, 1]) {
    const wing = new THREE.Shape();
    wing.moveTo(sign * 0.3, -0.57);
    wing.lineTo(sign * 1.24, 0.39);
    wing.lineTo(sign * 1.44, 1.04);
    wing.lineTo(sign * 0.42, 0.65);
    wing.closePath();
    const g = new THREE.ExtrudeGeometry(wing, {
      depth: 0.075,
      bevelEnabled: false,
    });
    const mesh = new THREE.Mesh(g, shipBody);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = 0.04;
    ship.add(mesh);
    const accent = box(0.045, 0.024, 0.82, cyan, sign * 1.07, 0.06, 0.62, ship);
    accent.rotation.y = sign * 0.72;
    const pod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.31, 1.3, 6),
      shipDark,
    );
    pod.rotation.x = Math.PI / 2;
    pod.position.set(sign * 0.66, -0.03, 0.36);
    ship.add(pod);
    const exhaust = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.19, 0.06, 12),
      cyan,
    );
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(sign * 0.66, -0.03, 1.04);
    ship.add(exhaust);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.045, 5, 12),
      pink,
    );
    ring.position.set(sign * 0.66, -0.03, 1.09);
    ship.add(ring);
    box(0.085, 0.075, 0.46, pink, sign * 0.48, 0.23, 0.51, ship);
  }
  const originalShipParts = [...ship.children];
  const alternateShips = createAlternativeShips(ship);
  const thrusters: THREE.Sprite[] = [];
  for (const sign of [-1, 1]) {
    const spr = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowMap,
        color: 0x3bcbff,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );
    spr.position.set(sign * 0.66, -0.04, 1.27);
    spr.scale.set(1.3, 1.3, 1);
    ship.add(spr);
    thrusters.push(spr);
  }
  const jets = [-1, 1].map((side) => {
    const jet = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 1, 12),
      new THREE.MeshBasicMaterial({
        color: 0x79faff,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      }),
    );
    jet.rotation.x = Math.PI / 2;
    jet.position.set(side * 0.66, -0.03, 1.5);
    ship.add(jet);
    return jet;
  });
  const shadow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowMap,
      color: 0x7b2aff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    }),
  );
  shadow.scale.set(4.4, 2.7, 1);
  shadow.position.set(0, 0.18, 0.45);
  scene.add(shadow);
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.58, 20, 12),
    new THREE.MeshBasicMaterial({
      color: 0x53f9ff,
      wireframe: true,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    }),
  );
  shieldBubble.scale.set(1, 0.72, 1.32);
  ship.add(shieldBubble);
  const shieldHalo = new THREE.Mesh(
    new THREE.TorusGeometry(1.55, 0.025, 6, 40),
    cyan,
  );
  shieldHalo.rotation.x = Math.PI / 2;
  shieldHalo.position.y = -0.14;
  ship.add(shieldHalo);

  const magnetField = new THREE.Mesh(
    new THREE.TorusGeometry(2.1, 0.045, 5, 42),
    new THREE.MeshBasicMaterial({
      color: 0xffb14e,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    }),
  );
  magnetField.rotation.x = Math.PI / 2;
  ship.add(magnetField);
  const phaseField = new THREE.Mesh(
    new THREE.SphereGeometry(1.85, 16, 9),
    new THREE.MeshBasicMaterial({
      color: 0xd19aff,
      wireframe: true,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    }),
  );
  phaseField.scale.set(1, 0.58, 1.22);
  ship.add(phaseField);

  const MAX_OBJECTS = 96;
  const wallMat = material(0xf40c20, 0xff0624, 1.45);
  const wallGeo = new THREE.BoxGeometry(1.9, 2.5, 0.83);
  const walls = new THREE.InstancedMesh(wallGeo, wallMat, MAX_OBJECTS);
  const wallGlows = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.02, 0.08, 0.91),
    new THREE.MeshBasicMaterial({ color: 0xffe9d7 }),
    MAX_OBJECTS * 2,
  );
  const wallX = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.175, 2.18, 0.055),
    new THREE.MeshBasicMaterial({ color: 0xffffe8 }),
    MAX_OBJECTS * 2,
  );
  const gems = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.73, 0),
    material(0x13e7dd, 0x00eabb, 1.65),
    MAX_OBJECTS,
  );
  const gemEdges = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.65, 0),
    new THREE.MeshBasicMaterial({ color: 0xacfffc, wireframe: true }),
    MAX_OBJECTS,
  );
  const shields = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.64, 0),
    material(0x376aff, 0x2b7fff, 1.8),
    MAX_OBJECTS,
  );
  const shieldEdges = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.82, 0.045, 6, 24),
    cyan,
    MAX_OBJECTS,
  );
  const magnetItems = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.6, 0.18, 6, 24, Math.PI * 1.5),
    material(0xff9b36, 0xff851f, 1.75),
    MAX_OBJECTS,
  );
  const phaseItems = new THREE.InstancedMesh(
    new THREE.TetrahedronGeometry(0.9),
    material(0xc58aff, 0x9446ff, 1.7),
    MAX_OBJECTS,
  );
  const phaseRings = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.76, 0.045, 5, 24),
    new THREE.MeshBasicMaterial({ color: 0xeac9ff }),
    MAX_OBJECTS,
  );
  const repairItems = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.15, 0.37, 0.32),
    material(0x8afaa4, 0x37fa73, 1.7),
    MAX_OBJECTS * 2,
  );
  const objects = [
    magnetItems,
    phaseItems,
    phaseRings,
    repairItems,
    walls,
    wallGlows,
    wallX,
    gems,
    gemEdges,
    shields,
    shieldEdges,
  ];
  for (const mesh of objects) {
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
  }

  const streakCount = 128;
  const streakGeo = new THREE.BufferGeometry();
  const streakPosition = new Float32Array(streakCount * 6);
  const seeds = Array.from({ length: streakCount }, () => ({
    x: (random() - 0.5) * 42,
    y: 0.1 + random() * 7,
    z: random() * 125,
    length: 0.6 + random() * 2.8,
  }));
  streakGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(streakPosition, 3).setUsage(
      THREE.DynamicDrawUsage,
    ),
  );
  const streakMat = new THREE.LineBasicMaterial({
    color: 0xbd86ff,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const streaks = new THREE.LineSegments(streakGeo, streakMat);
  streaks.frustumCulled = false;
  scene.add(streaks);
  // Distinct airborne snow, drifting embers, fireflies and sparks share one draw call.
  const dustCount = 112;
  const dustGeometry = new THREE.BufferGeometry();
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSeeds = Array.from({ length: dustCount }, () => ({
    x: (random() - 0.5) * 36,
    y: 0.3 + random() * 8.4,
    z: random() * 120,
    phase: random() * Math.PI * 2,
  }));
  dustGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(dustPositions, 3).setUsage(
      THREE.DynamicDrawUsage,
    ),
  );
  const dustMaterial = new THREE.PointsMaterial({
    map: glowMap,
    color: palette[0].line,
    size: 0.25,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  dust.frustumCulled = false;
  scene.add(dust);

  let previousTime = 0,
    shownSector = 0,
    shownShip = -1,
    lastW = 0,
    lastH = 0,
    lastDistance = 0,
    travel = 0,
    lastX = 0;
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w < 1 || h < 1 || (w === lastW && h === lastH)) return;
    lastW = w;
    lastH = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    skyUniforms.aspect.value = w / h;
    camera.fov = w / h < 0.8 ? Math.min(76, 58 + (1 - w / h) * 24) : 55;
    const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const tilt = Math.atan(0.3 * tangent);
    const cameraDistance = Math.max(10.3, 4.6 / (camera.aspect * tangent));
    camera.position.set(
      0,
      0.92 + (0.56 * tangent + Math.tan(tilt)) * cameraDistance,
      cameraDistance,
    );
    camera.lookAt(
      0,
      camera.position.y - Math.tan(tilt) * 20,
      cameraDistance - 20,
    );
    camera.updateProjectionMatrix();
  }
  function instance(
    mesh: THREE.InstancedMesh,
    index: number,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set(rx, ry, rz);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }
  function render(s: Frame, time: number) {
    resize();
    const dt = Math.min(Math.max(time - previousTime, 0), 0.05);
    previousTime = time;
    if (s.distance + 1 < lastDistance) {
      travel = 0;
      lastX = 0;
    }
    travel +=
      Math.max(0, s.distance - lastDistance) +
      (s.phase === 'menu' ? dt * 7 : 0);
    lastDistance = s.distance;
    trackMat.uniforms.travel.value = travel;
    trackMat.uniforms.boost.value = s.boost;
    if (s.sector !== shownSector) {
      shownSector = s.sector;
      skyUniforms.sector.value = s.sector;
      buildings.visible = windows.visible = roofLights.visible = s.sector <= 3;
      crossLines.visible = s.sector !== 7;
      ground.visible = s.sector !== 7;
      const p =
        palette[Math.max(0, Math.min(palette.length - 1, s.sector - 1))];
      skyUniforms.sky.value.set(p.sky);
      skyUniforms.sun.value.set(p.sun);
      railMaterial.color.set(p.line);
      railGlow.color.set(p.line);
      groundMat.color.set(p.ground);
      (scene.fog as THREE.FogExp2).color.set(p.fog);
      rim.color.set(p.line);
      streakMat.color.set(p.line);
      dustMaterial.color.set(s.sector === 4 ? 0xe4faff : p.sun);
      dustMaterial.size = s.sector === 4 ? 0.34 : s.sector === 9 ? 0.55 : 0.24;
      dust.visible = s.sector >= 4;
    }
    renderLandscape(s.sector, travel, time);
    skyUniforms.time.value = time;
    skyUniforms.hit.value = s.hit;
    lastX = THREE.MathUtils.lerp(lastX, s.x * LANE, 1 - Math.exp(-dt * 15));
    const bank = THREE.MathUtils.clamp((s.x * LANE - lastX) * -0.31, -0.4, 0.4);
    ship.position.set(lastX, 0.88 + Math.sin(time * 4.3) * 0.055, 0);
    ship.rotation.z = bank;
    ship.rotation.x = Math.sin(time * 2.6) * 0.025;
    shadow.position.x = lastX;
    const shipIndex = THREE.MathUtils.clamp(s.ship ?? 0, 0, 4);
    if (shipIndex !== shownShip) {
      shownShip = shipIndex;
      originalShipParts.forEach((part) => {
        part.visible = shipIndex === 0;
      });
      alternateShips.forEach((part, i) => {
        part.visible = shipIndex === i + 1;
      });
      for (const jet of jets) jet.material.color.set(shipColors[shipIndex]);
      for (const thruster of thrusters)
        thruster.material.color.set(shipColors[shipIndex]);
    }
    magnetField.visible = s.magnet > 0;
    const magnetPulse = 1 + Math.sin(time * 7) * 0.17;
    magnetField.scale.setScalar(magnetPulse);
    phaseField.visible = s.ghost > 0;
    phaseField.rotation.y = time * 1.2;
    phaseField.material.opacity = 0.24 + Math.sin(time * 8) * 0.08;
    shieldBubble.visible = shieldHalo.visible = s.shield;
    shieldBubble.rotation.y = time * 0.8;
    shieldHalo.rotation.z = time * 1.4;
    shipBody.emissive.set(s.hit > 0.04 ? 0xff3049 : 0x152e70);
    shipBody.emissiveIntensity = 0.65 + s.hit * 2;
    for (const jet of jets) {
      jet.scale.y = 0.78 + 0.17 * Math.sin(time * 29) + s.boost * 1.6;
      jet.position.z = 1.1 + jet.scale.y * 0.5;
    }
    for (const c of thrusters) {
      c.scale.set(
        1.7 + s.boost * 0.8 + Math.sin(time * 21) * 0.1,
        1.18 + s.boost * 1.4,
        1,
      );
      c.material.opacity = 0.7 + s.boost * 0.3;
    }
    for (let i = 0; i < dashCount; i++) {
      const z = 11 - ((Math.floor(i / 2) * 5.5 + 249 - (travel % 5.5)) % 249);
      instance(dashes, i, ((i % 2 ? 1 : -1) * LANE) / 2, 0.052, z);
    }
    dashes.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 240; i++) {
      const side = i % 2 ? 1 : -1,
        z = 12 - ((Math.floor(i / 2) * 2 + 240 - (travel % 2)) % 240);
      instance(crossLines, i, side * (TRACK_WIDTH / 2 + 34), 0.02, z, 66, 1, 1);
    }
    crossLines.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 84; i++) {
      const z = 12 - ((Math.floor(i / 2) * 6 + 252 - (travel % 6)) % 252);
      instance(pylons, i, (i % 2 ? 1 : -1) * (TRACK_WIDTH / 2 + 0.37), 0.58, z);
    }
    pylons.instanceMatrix.needsUpdate = true;
    let wc = 0,
      gc = 0,
      sc = 0,
      mc = 0,
      pc = 0,
      rc = 0;
    for (const obj of s.objects) {
      if (obj.z < -4 || obj.z > WORLD_DEPTH) continue;
      const z = -obj.z,
        x = obj.lane * LANE;
      if (obj.kind === 'wall' && wc < MAX_OBJECTS) {
        instance(walls, wc, x, 1.28, z);
        instance(wallGlows, wc * 2, x, 0.09, z);
        instance(wallGlows, wc * 2 + 1, x, 2.52, z);
        instance(wallX, wc * 2, x, 1.28, z + 0.47, 1, 1, 1, 0, 0, 0.7);
        instance(wallX, wc * 2 + 1, x, 1.28, z + 0.47, 1, 1, 1, 0, 0, -0.7);
        wc++;
      } else if (obj.kind === 'gem' && gc < MAX_OBJECTS) {
        const y = 0.98 + Math.sin(time * 4 + obj.id) * 0.14;
        instance(gems, gc, x, y, z, 0.78, 1.23, 0.78, 0, time * 2 + obj.id);
        instance(gemEdges, gc, x, y, z, 0.78, 1.23, 0.78, 0, time * 2 + obj.id);
        gc++;
      } else if (obj.kind === 'shield' && sc < MAX_OBJECTS) {
        const y = 1.04 + Math.sin(time * 3 + obj.id) * 0.13;
        instance(shields, sc, x, y, z, 1, 1, 1, 0, time * 1.7);
        instance(shieldEdges, sc, x, y, z, 1, 1, 1, 0, time * 0.8);
        sc++;
      } else if (obj.kind === 'magnet' && mc < MAX_OBJECTS) {
        instance(
          magnetItems,
          mc++,
          x,
          1.06 + Math.sin(time * 4 + obj.id) * 0.14,
          z,
          1,
          1,
          1,
          0,
          time * 1.8,
          Math.PI * 0.25,
        );
      } else if (obj.kind === 'phase' && pc < MAX_OBJECTS) {
        const y = 1.04 + Math.sin(time * 3 + obj.id) * 0.15;
        instance(phaseItems, pc, x, y, z, 1, 1, 1, time * 0.6, time * 1.5);
        instance(phaseRings, pc++, x, y, z, 1, 1, 1, time * 0.9, time * 1.2);
      } else if (obj.kind === 'repair' && rc < MAX_OBJECTS) {
        const y = 1.05 + Math.sin(time * 3 + obj.id) * 0.15;
        instance(repairItems, rc * 2, x, y, z, 1, 1, 1, 0, time * 1.5);
        instance(
          repairItems,
          rc * 2 + 1,
          x,
          y,
          z,
          1,
          1,
          1,
          0,
          time * 1.5,
          Math.PI / 2,
        );
        rc++;
      }
    }
    walls.count = wc;
    wallGlows.count = wallX.count = wc * 2;
    gems.count = gemEdges.count = gc;
    shields.count = shieldEdges.count = sc;
    magnetItems.count = mc;
    phaseItems.count = phaseRings.count = pc;
    repairItems.count = rc * 2;
    for (const mesh of objects) mesh.instanceMatrix.needsUpdate = true;
    seeds.forEach((p, i) => {
      const z = 10 - ((p.z + 125 - (travel % 125)) % 125);
      const offset = i * 6;
      streakPosition.set(
        [
          p.x,
          p.y,
          z,
          p.x,
          p.y +
            (s.sector === 5
              ? p.length * 0.75
              : s.sector === 8
                ? -p.length * 0.68
                : 0),
          z -
            p.length *
              (0.45 + s.speed / 30 + s.boost * 2) *
              (s.sector === 4 ? 0.28 : 1),
        ],
        offset,
      );
    });
    streakGeo.attributes.position.needsUpdate = true;
    streakMat.opacity =
      0.29 + s.boost * 0.45 + Math.max(0, s.speed - 18) * 0.006;
    if (dust.visible) {
      dustSeeds.forEach((p, i) => {
        const z = 9 - ((p.z + 120 - (travel % 120)) % 120);
        const drift = Math.sin(time * 0.8 + p.phase);
        const rise =
          s.sector === 5 || s.sector === 9
            ? time * 1.15
            : s.sector === 4
              ? -time * 0.7
              : 0;
        dustPositions.set(
          [
            p.x + drift * (s.sector === 8 ? 2.1 : 0.5),
            (((p.y + rise) % 9) + 9) % 9,
            z,
          ],
          i * 3,
        );
      });
      dustGeometry.attributes.position.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }
  function dispose() {
    const seenGeometries = new Set<THREE.BufferGeometry>();
    const seenMaterials = new Set<THREE.Material>();
    scene.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.LineSegments ||
        obj instanceof THREE.Points ||
        obj instanceof THREE.Sprite
      ) {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
        if (obj.geometry && !seenGeometries.has(obj.geometry)) {
          seenGeometries.add(obj.geometry);
          obj.geometry.dispose();
        }
        const list = Array.isArray(obj.material)
          ? obj.material
          : [obj.material];
        for (const mat of list)
          if (!seenMaterials.has(mat)) {
            seenMaterials.add(mat);
            mat.dispose();
          }
      }
    });
    glowMap.dispose();
    renderer.dispose();
  }
  resize();
  return { render, dispose };
}

import * as THREE from 'three';

type FaceTriangle = {
  index: number;
  vertices: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  vertexKeys: [string, string, string];
  center: THREE.Vector3;
  normal: THREE.Vector3;
  area: number;
  edges: string[];
};

export interface SurfacePatch {
  triangles: FaceTriangle[];
  center: THREE.Vector3;
  normal: THREE.Vector3;
  tangent: THREE.Vector3;
  bitangent: THREE.Vector3;
  /** Boundary loops in the patch's local tangent plane, centered on `center`. */
  contours: THREE.Vector2[][];
  /** Three dimensional boundary loops in geometry-local coordinates. */
  boundaryLoops: THREE.Vector3[][];
  areaMm2: number;
  projectedAreaMm2: number;
  widthMm: number;
  heightMm: number;
  coverageRatio: number;
  maxDepthMm: number;
  curved: boolean;
  /** Coarse, scale-independent identity for reattaching a face after dimension edits. */
  signature: string;
}

export interface SurfacePatchImageFitOptions {
  /** Optional mesh world matrix. Required when non-uniform object scaling affects the fit. */
  matrixWorld?: THREE.Matrix4;
  /** Rotate the local artwork frame before measuring the available contour. */
  rotationDeg?: number;
  /** Desired center offset in normalized patch bounds (-1..1). Defaults to the patch center. */
  offsetU?: number;
  offsetV?: number;
  /** Leave this proportion of the available face bounds around the artwork. Defaults to 0.9. */
  marginRatio?: number;
  /** Search nearby face positions if the requested offset is outside an irregular contour. */
  searchForFit?: boolean;
}

export interface SurfacePatchImageFit {
  center: THREE.Vector3;
  normal: THREE.Vector3;
  tangent: THREE.Vector3;
  bitangent: THREE.Vector3;
  widthMm: number;
  heightMm: number;
  surfaceAreaMm2: number;
  projectedAreaMm2: number;
  coverageRatio: number;
  relativeScale: number;
  offsetU: number;
  offsetV: number;
}

function makeTriangles(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position');
  if (!position) return [];
  const index = geometry.getIndex();
  const triangleCount = Math.floor((index?.count ?? position.count) / 3);
  const bounds = geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute);
  const tolerance = Math.max(1e-5, bounds.getSize(new THREE.Vector3()).length() * 1e-6);
  const pointKey = (point: THREE.Vector3) => `${Math.round(point.x / tolerance)},${Math.round(point.y / tolerance)},${Math.round(point.z / tolerance)}`;
  const triangles: FaceTriangle[] = [];
  const geometryIndex = geometry.getIndex();

  for (let triangleIndex = 0; triangleIndex < triangleCount; triangleIndex += 1) {
    const vertices = [0, 1, 2].map((corner) => {
      const vertexIndex = geometryIndex ? geometryIndex.getX(triangleIndex * 3 + corner) : triangleIndex * 3 + corner;
      return new THREE.Vector3().fromBufferAttribute(position as THREE.BufferAttribute, vertexIndex);
    }) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const cross = vertices[1].clone().sub(vertices[0]).cross(vertices[2].clone().sub(vertices[0]));
    const area = cross.length() * 0.5;
    if (area < 1e-8) continue;
    const normal = cross.normalize();
    const center = vertices[0].clone().add(vertices[1]).add(vertices[2]).multiplyScalar(1 / 3);
    const vertexKeys = vertices.map(pointKey) as [string, string, string];
    const edges = [
      [vertices[0], vertices[1]], [vertices[1], vertices[2]], [vertices[2], vertices[0]],
    ].map(([a, b]) => [pointKey(a), pointKey(b)].sort().join('|'));
    triangles.push({ index: triangleIndex, vertices, vertexKeys, center, normal, area, edges });
  }
  return triangles;
}

function boundaryLoopsFor(triangles: FaceTriangle[]) {
  type BoundaryEdge = { key: string; start: string; end: string; startPoint: THREE.Vector3; endPoint: THREE.Vector3; count: number };
  const edges = new Map<string, BoundaryEdge>();
  triangles.forEach((triangle) => {
    [[0, 1], [1, 2], [2, 0]].forEach(([aIndex, bIndex]) => {
      const start = triangle.vertexKeys[aIndex];
      const end = triangle.vertexKeys[bIndex];
      const key = [start, end].sort().join('|');
      const existing = edges.get(key);
      if (existing) existing.count += 1;
      else edges.set(key, {
        key, start, end,
        startPoint: triangle.vertices[aIndex],
        endPoint: triangle.vertices[bIndex],
        count: 1,
      });
    });
  });

  const boundary = [...edges.values()].filter((edge) => edge.count === 1);
  const edgeByKey = new Map(boundary.map((edge) => [edge.key, edge]));
  const incidentEdges = new Map<string, string[]>();
  const points = new Map<string, THREE.Vector3>();
  boundary.forEach((edge) => {
    points.set(edge.start, edge.startPoint);
    points.set(edge.end, edge.endPoint);
    incidentEdges.set(edge.start, [...(incidentEdges.get(edge.start) ?? []), edge.key]);
    incidentEdges.set(edge.end, [...(incidentEdges.get(edge.end) ?? []), edge.key]);
  });

  const remaining = new Set(boundary.map((edge) => edge.key));
  const loops: THREE.Vector3[][] = [];
  while (remaining.size) {
    const firstKey = remaining.values().next().value as string;
    const first = edgeByKey.get(firstKey);
    if (!first) break;
    const startKey = first.start;
    const line = [first.startPoint, first.endPoint];
    remaining.delete(first.key);
    let currentKey = first.end;
    let closed = false;
    let guard = boundary.length + 1;

    while (guard > 0) {
      guard -= 1;
      if (currentKey === startKey) {
        closed = true;
        break;
      }
      const nextKey = (incidentEdges.get(currentKey) ?? []).find((candidate) => remaining.has(candidate));
      if (!nextKey) break;
      const edge = edgeByKey.get(nextKey);
      if (!edge) break;
      remaining.delete(nextKey);
      currentKey = edge.start === currentKey ? edge.end : edge.start;
      if (currentKey !== startKey) {
        const point = points.get(currentKey);
        if (point) line.push(point);
      }
    }

    if (closed && line.length >= 3) loops.push(line.map((point) => point.clone()));
  }
  return loops;
}

function quantize(value: number, step: number) {
  return Math.round(value / step) * step;
}

function patchSignature(
  patch: Pick<SurfacePatch, 'center' | 'normal' | 'curved' | 'contours'>,
  bounds: THREE.Box3,
) {
  const size = bounds.getSize(new THREE.Vector3());
  const sizeComponents = size.toArray();
  const normalizedCenter = patch.center.clone().sub(bounds.getCenter(new THREE.Vector3())).toArray()
    .map((value, axis) => quantize(value / Math.max(sizeComponents[axis], 1e-6), 0.1));
  const normal = patch.normal.toArray().map((value) => quantize(value, 0.1));
  return `face-v1:${patch.curved ? 'curve' : 'plane'}:${normal.join(',')}:${normalizedCenter.join(',')}:${patch.contours.length}`;
}

function triangleNeighbors(triangles: FaceTriangle[]) {
  const edgeOwners = new Map<string, number[]>();
  triangles.forEach((triangle, triangleArrayIndex) => triangle.edges.forEach((edge) => {
    const owners = edgeOwners.get(edge) ?? [];
    owners.push(triangleArrayIndex);
    edgeOwners.set(edge, owners);
  }));
  const neighbors = triangles.map(() => new Set<number>());
  edgeOwners.forEach((owners) => {
    for (let index = 0; index < owners.length; index += 1) {
      for (let next = index + 1; next < owners.length; next += 1) {
        neighbors[owners[index]].add(owners[next]);
        neighbors[owners[next]].add(owners[index]);
      }
    }
  });
  return neighbors;
}

function connectedPatch(
  triangles: FaceTriangle[],
  neighbors: Set<number>[],
  seedArrayIndex: number,
  canJoin: (candidate: FaceTriangle) => boolean,
) {
  const included = new Set([seedArrayIndex]);
  const pending = [seedArrayIndex];
  while (pending.length) {
    const current = pending.pop()!;
    neighbors[current].forEach((neighborIndex) => {
      if (included.has(neighborIndex) || !canJoin(triangles[neighborIndex])) return;
      included.add(neighborIndex);
      pending.push(neighborIndex);
    });
  }
  return [...included].map((index) => triangles[index]);
}

function buildPatch(triangles: FaceTriangle[], curved: boolean, preferredTangent?: THREE.Vector3, identityBounds?: THREE.Box3): SurfacePatch | null {
  if (!triangles.length) return null;
  const seed = triangles[0];
  const areaMm2 = triangles.reduce((sum, triangle) => sum + triangle.area, 0);
  const center = new THREE.Vector3();
  const normal = new THREE.Vector3();
  triangles.forEach((triangle) => {
    center.addScaledVector(triangle.center, triangle.area);
    normal.addScaledVector(triangle.normal, triangle.area);
  });
  center.multiplyScalar(1 / Math.max(areaMm2, 1e-8));
  if (normal.lengthSq() < 1e-10) normal.copy(seed.normal);
  normal.normalize();
  if (normal.dot(seed.normal) < 0) normal.negate();
  const boundaryLoops = boundaryLoopsFor(triangles);

  // The weighted centroid of a curved patch can sit below the surface; snap it back to the mesh.
  let closestPoint: THREE.Vector3 | null = null;
  let closestDistance = Infinity;
  triangles.forEach((triangle) => {
    const candidate = new THREE.Triangle(...triangle.vertices).closestPointToPoint(center, new THREE.Vector3());
    const distance = candidate.distanceToSquared(center);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestPoint = candidate;
    }
  });
  if (closestPoint) center.copy(closestPoint);

  let tangent = preferredTangent?.clone().projectOnPlane(normal);
  if (!tangent || tangent.lengthSq() < 1e-8) {
    let longestEdge: THREE.Vector3 | null = null;
    let longestLength = 0;
    const boundaryEdges = boundaryLoops.flatMap((loop) => loop.map((point, index) => [point, loop[(index + 1) % loop.length]] as const));
    const tangentEdges = boundaryEdges.length ? boundaryEdges : triangles.flatMap((triangle) => [
      [triangle.vertices[0], triangle.vertices[1]],
      [triangle.vertices[1], triangle.vertices[2]],
      [triangle.vertices[2], triangle.vertices[0]],
    ] as const);
    tangentEdges.forEach(([start, end]) => {
      const edge = end.clone().sub(start).projectOnPlane(normal);
      if (edge.lengthSq() > longestLength) {
        longestLength = edge.lengthSq();
        longestEdge = edge;
      }
    });
    if (longestEdge) tangent = longestEdge;
  }
  const resolvedTangent = tangent && tangent.lengthSq() > 1e-8
    ? tangent.normalize()
    : new THREE.Vector3(1, 0, 0).projectOnPlane(normal).normalize();
  if (resolvedTangent.lengthSq() < 1e-8) resolvedTangent.set(0, 0, 1).projectOnPlane(normal).normalize();
  const bitangent = normal.clone().cross(resolvedTangent).normalize();

  let minU = Infinity; let maxU = -Infinity; let minV = Infinity; let maxV = -Infinity; let maxDepthMm = 0;
  let projectedAreaMm2 = 0;
  triangles.forEach((triangle) => triangle.vertices.forEach((vertex) => {
    const relative = vertex.clone().sub(center);
    const u = relative.dot(resolvedTangent);
    const v = relative.dot(bitangent);
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    maxDepthMm = Math.max(maxDepthMm, Math.abs(relative.dot(normal)));
  }));

  triangles.forEach((triangle) => {
    const projected = triangle.vertices.map((vertex) => {
      const relative = vertex.clone().sub(center);
      return new THREE.Vector2(relative.dot(resolvedTangent), relative.dot(bitangent));
    });
    projectedAreaMm2 += Math.abs(projected[1].clone().sub(projected[0]).cross(projected[2].clone().sub(projected[0]))) * 0.5;
  });

  const contours = boundaryLoops.map((loop) => loop.map((vertex) => {
    const relative = vertex.clone().sub(center);
    return new THREE.Vector2(relative.dot(resolvedTangent), relative.dot(bitangent));
  }));
  const widthMm = Math.max(0.01, maxU - minU);
  const heightMm = Math.max(0.01, maxV - minV);
  const bounds = identityBounds ?? new THREE.Box3().setFromPoints(triangles.flatMap((triangle) => triangle.vertices));
  const partial = { center, normal, curved, contours };

  return {
    triangles,
    center,
    normal,
    tangent: resolvedTangent,
    bitangent,
    contours,
    boundaryLoops,
    areaMm2,
    projectedAreaMm2,
    widthMm,
    heightMm,
    coverageRatio: THREE.MathUtils.clamp(projectedAreaMm2 / Math.max(widthMm * heightMm, 1e-8), 0, 1),
    maxDepthMm,
    curved,
    signature: patchSignature(partial, bounds),
  };
}

function selectPatch(
  geometry: THREE.BufferGeometry,
  seedArrayIndex: number,
  triangles: FaceTriangle[],
  neighbors: Set<number>[],
  preferredTangent?: THREE.Vector3,
) {
  const seed = triangles[seedArrayIndex];
  if (!seed) return null;
  const bounds = geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
  const planeTolerance = Math.max(0.0001, bounds.getSize(new THREE.Vector3()).length() * 1e-5);
  const planar = connectedPatch(triangles, neighbors, seedArrayIndex, (candidate) =>
    candidate.normal.dot(seed.normal) >= 0.99995
    && candidate.vertices.every((vertex) => Math.abs(vertex.clone().sub(seed.vertices[0]).dot(seed.normal)) <= planeTolerance));
  if (planar.length > 1) return buildPatch(planar, false, preferredTangent, bounds);

  // Curved meshes have no mathematical planar face. Use the connected local patch
  // bounded by a 35 degree normal change and report its triangulated surface area.
  const curved = connectedPatch(triangles, neighbors, seedArrayIndex, (candidate) => candidate.normal.dot(seed.normal) >= Math.cos(THREE.MathUtils.degToRad(35)));
  return buildPatch(curved, curved.length > 1, preferredTangent, bounds);
}

export function createSurfacePatchResolver(geometry: THREE.BufferGeometry) {
  const triangles = makeTriangles(geometry);
  const neighbors = triangleNeighbors(triangles);
  return {
    detect: (faceIndex: number) => {
      const seedArrayIndex = triangles.findIndex((triangle) => triangle.index === faceIndex);
      if (seedArrayIndex < 0) return null;
      return selectPatch(geometry, seedArrayIndex, triangles, neighbors);
    },
    restore: (
      anchor: [number, number, number],
      normal: [number, number, number],
      tangent: [number, number, number],
      expectedSignature?: string,
    ) => {
      if (!triangles.length) return null;
      const anchorPoint = new THREE.Vector3(...anchor);
      const targetNormal = new THREE.Vector3(...normal).normalize();
      const bounds = geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
      const diagonal = Math.max(bounds.getSize(new THREE.Vector3()).length(), 1e-6);
      const maxAnchorDistance = diagonal * 0.55;
      const candidates: Array<{ index: number; score: number }> = [];
      triangles.forEach((triangle, index) => {
        const normalFit = triangle.normal.dot(targetNormal);
        // Reject neighboring faces with materially different normals before scoring distance.
        // This keeps a design on its original side when dimensions or tessellation change.
        if (normalFit < 0.8) return;
        const closest = new THREE.Triangle(...triangle.vertices).closestPointToPoint(anchorPoint, new THREE.Vector3());
        const distance = closest.distanceTo(anchorPoint);
        if (!Number.isFinite(distance) || distance > maxAnchorDistance) return;
        const normalizedDistance = distance / diagonal;
        // Dimensionless terms keep distance and orientation comparable regardless of model scale.
        const score = normalizedDistance * normalizedDistance + (1 - normalFit) * 0.025;
        candidates.push({ index, score });
      });
      candidates.sort((a, b) => a.score - b.score || triangles[a.index].index - triangles[b.index].index);
      const preferredTangent = new THREE.Vector3(...tangent);
      // Without a stored signature, the best candidate is sufficient. When one is present,
      // inspect only a small bounded set of near anchors so a stale signature cannot trigger
      // repeated whole-mesh flood fills (quadratic work on large meshes).
      const candidateLimit = expectedSignature ? Math.min(candidates.length, 12) : Math.min(candidates.length, 1);
      for (const candidate of candidates.slice(0, candidateLimit)) {
        const patch = selectPatch(geometry, candidate.index, triangles, neighbors, preferredTangent);
        if (patch && (!expectedSignature || patch.signature === expectedSignature)) return patch;
      }
      return null;
    },
  };
}

export function detectSurfacePatch(geometry: THREE.BufferGeometry, faceIndex: number) {
  return createSurfacePatchResolver(geometry).detect(faceIndex);
}

type ProjectedSurfacePatch = {
  center: THREE.Vector3;
  normal: THREE.Vector3;
  tangent: THREE.Vector3;
  bitangent: THREE.Vector3;
  contours: THREE.Vector2[][];
  triangles: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]>;
  triangle2D: Array<[THREE.Vector2, THREE.Vector2, THREE.Vector2]>;
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
  surfaceAreaMm2: number;
  projectedAreaMm2: number;
};

function projectPatch(patch: SurfacePatch, matrixWorld?: THREE.Matrix4, rotationDeg = 0): ProjectedSurfacePatch {
  const matrix = matrixWorld ?? new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
  const linearMatrix = new THREE.Matrix3().setFromMatrix4(matrix);
  const center = patch.center.clone().applyMatrix4(matrix);
  const normal = patch.normal.clone().applyMatrix3(normalMatrix).normalize();
  let tangent = patch.tangent.clone().applyMatrix3(linearMatrix).projectOnPlane(normal).normalize();
  if (tangent.lengthSq() < 1e-8) {
    tangent = patch.bitangent.clone().applyMatrix3(linearMatrix).projectOnPlane(normal).normalize();
  }
  if (tangent.lengthSq() < 1e-8) {
    tangent = new THREE.Vector3(1, 0, 0).projectOnPlane(normal).normalize();
    if (tangent.lengthSq() < 1e-8) tangent.set(0, 0, 1).projectOnPlane(normal).normalize();
  }
  tangent.applyAxisAngle(normal, THREE.MathUtils.degToRad(rotationDeg)).normalize();
  const bitangent = normal.clone().cross(tangent).normalize();
  const projectPoint = (point: THREE.Vector3) => {
    const relative = point.clone().sub(center);
    return new THREE.Vector2(relative.dot(tangent), relative.dot(bitangent));
  };
  const triangles = patch.triangles.map((triangle) => triangle.vertices.map((vertex) => vertex.clone().applyMatrix4(matrix)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]);
  const triangle2D = triangles.map((triangle) => triangle.map(projectPoint) as [THREE.Vector2, THREE.Vector2, THREE.Vector2]);
  const contours = patch.boundaryLoops.map((loop) => loop.map((point) => projectPoint(point.clone().applyMatrix4(matrix))));
  const projectedPoints = contours.length ? contours.flat() : triangle2D.flat();
  let minU = Infinity; let maxU = -Infinity; let minV = Infinity; let maxV = -Infinity;
  projectedPoints.forEach((point) => {
    minU = Math.min(minU, point.x); maxU = Math.max(maxU, point.x);
    minV = Math.min(minV, point.y); maxV = Math.max(maxV, point.y);
  });
  const areaMm2 = triangles.reduce((sum, triangle) => sum + triangle[1].clone().sub(triangle[0]).cross(triangle[2].clone().sub(triangle[0])).length() * 0.5, 0);
  const projectedAreaMm2 = triangle2D.reduce((sum, triangle) => sum + Math.abs(triangle[1].clone().sub(triangle[0]).cross(triangle[2].clone().sub(triangle[0]))) * 0.5, 0);
  return { center, normal, tangent, bitangent, contours, triangles, triangle2D, minU, maxU, minV, maxV, surfaceAreaMm2: areaMm2, projectedAreaMm2 };
}

function pointOnSegment(point: THREE.Vector2, start: THREE.Vector2, end: THREE.Vector2, epsilon = 1e-7) {
  const edge = end.clone().sub(start);
  const relative = point.clone().sub(start);
  if (Math.abs(edge.cross(relative)) > epsilon * Math.max(1, edge.length())) return false;
  const projection = relative.dot(edge);
  return projection >= -epsilon && projection <= edge.lengthSq() + epsilon;
}

function pointInsideContours(point: THREE.Vector2, contours: THREE.Vector2[][]) {
  if (!contours.length) return false;
  let inside = false;
  let boundary = false;
  contours.forEach((contour) => {
    for (let index = 0, previous = contour.length - 1; index < contour.length; previous = index, index += 1) {
      const start = contour[previous];
      const end = contour[index];
      if (pointOnSegment(point, start, end)) {
        boundary = true;
        continue;
      }
      const crosses = (start.y > point.y) !== (end.y > point.y)
        && point.x < ((end.x - start.x) * (point.y - start.y)) / (end.y - start.y) + start.x;
      if (crosses) inside = !inside;
    }
  });
  return boundary || inside;
}

function orientation2D(a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2) {
  return b.clone().sub(a).cross(c.clone().sub(a));
}

function segmentsIntersect(a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2, d: THREE.Vector2) {
  const epsilon = 1e-7;
  const abC = orientation2D(a, b, c);
  const abD = orientation2D(a, b, d);
  const cdA = orientation2D(c, d, a);
  const cdB = orientation2D(c, d, b);
  if (Math.abs(abC) <= epsilon && pointOnSegment(c, a, b, epsilon)) return true;
  if (Math.abs(abD) <= epsilon && pointOnSegment(d, a, b, epsilon)) return true;
  if (Math.abs(cdA) <= epsilon && pointOnSegment(a, c, d, epsilon)) return true;
  if (Math.abs(cdB) <= epsilon && pointOnSegment(b, c, d, epsilon)) return true;
  return (abC > 0) !== (abD > 0) && (cdA > 0) !== (cdB > 0);
}

function rectangleInsidePatch(center: THREE.Vector2, width: number, height: number, contours: THREE.Vector2[][]) {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const corners = [
    new THREE.Vector2(center.x - halfWidth, center.y - halfHeight),
    new THREE.Vector2(center.x + halfWidth, center.y - halfHeight),
    new THREE.Vector2(center.x + halfWidth, center.y + halfHeight),
    new THREE.Vector2(center.x - halfWidth, center.y + halfHeight),
  ];
  const pointInside = (point: THREE.Vector2) => pointInsideContours(point, contours);
  if (!corners.every(pointInside) || !pointInside(center)) return false;

  // Check each edge at multiple points, then reject boundary crossings and enclosed holes.
  for (let edgeIndex = 0; edgeIndex < 4; edgeIndex += 1) {
    const start = corners[edgeIndex];
    const end = corners[(edgeIndex + 1) % 4];
    for (let step = 1; step < 8; step += 1) {
      if (!pointInside(start.clone().lerp(end, step / 8))) return false;
    }
  }
  const boundaryEdges = contours.flatMap((contour) => contour.map((start, index) => [start, contour[(index + 1) % contour.length]] as const));
  for (const [start, end] of boundaryEdges) {
    const strictlyInside = start.x > center.x - halfWidth + 1e-7 && start.x < center.x + halfWidth - 1e-7
      && start.y > center.y - halfHeight + 1e-7 && start.y < center.y + halfHeight - 1e-7;
    if (strictlyInside) return false;
    for (let edgeIndex = 0; edgeIndex < 4; edgeIndex += 1) {
      if (segmentsIntersect(start, end, corners[edgeIndex], corners[(edgeIndex + 1) % 4])) return false;
    }
  }
  return true;
}

/**
 * Finds the largest aspect-preserving rectangle that stays inside the actual face contour.
 * The optional matrix keeps measurements in world millimeters under non-uniform mesh scaling.
 */
export function fitSurfacePatchImage(
  patch: SurfacePatch,
  aspectRatio: number,
  options: SurfacePatchImageFitOptions = {},
): SurfacePatchImageFit | null {
  if (!Number.isFinite(aspectRatio) || aspectRatio < 0.05 || aspectRatio > 20 || !patch.contours.length) return null;
  const projected = projectPatch(patch, options.matrixWorld, options.rotationDeg);
  const boundsWidth = projected.maxU - projected.minU;
  const boundsHeight = projected.maxV - projected.minV;
  if (!Number.isFinite(boundsWidth) || !Number.isFinite(boundsHeight) || boundsWidth < 0.05 || boundsHeight < 0.05) return null;

  const marginRatio = THREE.MathUtils.clamp(options.marginRatio ?? 0.9, 0.1, 1);
  const maxHeight = Math.min(boundsHeight * marginRatio, boundsWidth * marginRatio / aspectRatio);
  const maxWidth = maxHeight * aspectRatio;
  if (maxWidth < 0.05 || maxHeight < 0.05) return null;

  const target = new THREE.Vector2(
    ((projected.minU + projected.maxU) / 2) + THREE.MathUtils.clamp(options.offsetU ?? 0, -1, 1) * boundsWidth / 2,
    ((projected.minV + projected.maxV) / 2) + THREE.MathUtils.clamp(options.offsetV ?? 0, -1, 1) * boundsHeight / 2,
  );
  const centers = [target];
  if (options.searchForFit !== false) {
    const divisions = 8;
    for (let y = 0; y <= divisions; y += 1) for (let x = 0; x <= divisions; x += 1) {
      centers.push(new THREE.Vector2(
        THREE.MathUtils.lerp(projected.minU, projected.maxU, x / divisions),
        THREE.MathUtils.lerp(projected.minV, projected.maxV, y / divisions),
      ));
    }
    projected.triangle2D.forEach((triangle) => centers.push(triangle[0].clone().add(triangle[1]).add(triangle[2]).multiplyScalar(1 / 3)));
  }

  let best: { center: THREE.Vector2; scale: number; targetDistance: number } | null = null;
  const seen = new Set<string>();
  centers.forEach((center) => {
    const key = `${center.x.toFixed(4)},${center.y.toFixed(4)}`;
    if (seen.has(key) || !pointInsideContours(center, projected.contours)) return;
    seen.add(key);
    let low = 0;
    let high = 1;
    for (let iteration = 0; iteration < 18; iteration += 1) {
      const mid = (low + high) / 2;
      if (rectangleInsidePatch(center, maxWidth * mid, maxHeight * mid, projected.contours)) low = mid;
      else high = mid;
    }
    const targetDistance = center.distanceToSquared(target);
    if (low > 0.01 && (!best || low > best.scale + 1e-5 || (Math.abs(low - best.scale) <= 1e-5 && targetDistance < best.targetDistance))) {
      best = { center, scale: low, targetDistance };
    }
  });
  if (!best) return null;

  const fit = best as { center: THREE.Vector2; scale: number; targetDistance: number };
  const widthMm = maxWidth * fit.scale;
  const heightMm = maxHeight * fit.scale;
  const projectedCenter = projected.center.clone()
    .addScaledVector(projected.tangent, fit.center.x)
    .addScaledVector(projected.bitangent, fit.center.y);
  let center = projectedCenter;
  let nearestDistance = Infinity;
  projected.triangles.forEach((triangle) => {
    const point = new THREE.Triangle(...triangle).closestPointToPoint(projectedCenter, new THREE.Vector3());
    const distance = point.distanceToSquared(projectedCenter);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      center = point;
    }
  });
  const boundsCenterU = (projected.minU + projected.maxU) / 2;
  const boundsCenterV = (projected.minV + projected.maxV) / 2;
  return {
    center,
    normal: projected.normal,
    tangent: projected.tangent,
    bitangent: projected.bitangent,
    widthMm,
    heightMm,
    surfaceAreaMm2: projected.surfaceAreaMm2,
    projectedAreaMm2: projected.projectedAreaMm2,
    coverageRatio: THREE.MathUtils.clamp(projected.projectedAreaMm2 / Math.max(boundsWidth * boundsHeight, 1e-8), 0, 1),
    relativeScale: fit.scale,
    offsetU: boundsWidth > 0 ? (fit.center.x - boundsCenterU) / (boundsWidth / 2) : 0,
    offsetV: boundsHeight > 0 ? (fit.center.y - boundsCenterV) / (boundsHeight / 2) : 0,
  };
}

export function geometryForSurfacePatch(patch: SurfacePatch) {
  const positions = new Float32Array(patch.triangles.length * 9);
  let offset = 0;
  patch.triangles.forEach((triangle) => triangle.vertices.forEach((vertex) => {
    positions[offset++] = vertex.x;
    positions[offset++] = vertex.y;
    positions[offset++] = vertex.z;
  }));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

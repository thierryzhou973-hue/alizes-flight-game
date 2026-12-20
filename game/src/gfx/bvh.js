// CPU BVH over the static scene proxy — median split on the longest axis.
// Built once per sector slab recycle; the flattened arrays are uploaded to a
// data texture (WebGL2) or a storage buffer (WebGPU) and traversed in the
// shaders for ray-traced reflections and shadow rays.
//
// Triangle layout (stride 18 floats): v0.xyz v1.xyz v2.xyz c0.rgb c1.rgb c2.rgb
//   CPU-side this is what pushTri writes; packForGL() pads it to 20 floats
//   (5 RGBA32F texels) so shaders can texelFetch without sub-texel arithmetic.
// Node layout  (stride 8 floats = 2 texels): min.xyz a  max.xyz b
//   interior : a = left child index,  b = right child index   (a ≥ 1)
//   leaf     : a = -count (≤ 0, includes -0 for empty), b = first triangle index

export const TRI_STRIDE = 18;
export const TRI_STRIDE_GL = 24; // 6 RGBA32F texels: v0,v1,v2,c0,c1,c2 (w unused)
export const NODE_STRIDE = 8;

export function createScene() {
  return { tris: [], trisLen: 0 };
}

/** Push one triangle with per-vertex colours (arrays of 9 and 9 numbers). */
export function pushTri(scene, v0, v1, v2, c0, c1, c2) {
  const t = scene.tris;
  for (let i = 0; i < 3; i += 1) t.push(v0[i]);
  for (let i = 0; i < 3; i += 1) t.push(v1[i]);
  for (let i = 0; i < 3; i += 1) t.push(v2[i]);
  for (let i = 0; i < 3; i += 1) t.push(c0[i]);
  for (let i = 0; i < 3; i += 1) t.push(c1[i]);
  for (let i = 0; i < 3; i += 1) t.push(c2[i]);
  scene.trisLen += 1;
}

/** Axis-aligned box with uniform (or per-corner) colour. */
export function pushBox(scene, min, max, color) {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  const c = color;
  const p = (x, y, z) => [x, y, z];
  // 6 faces, 2 tris each, CCW outward-ish (double-sided shading in shader anyway)
  const quads = [
    [p(x0, y0, z0), p(x1, y0, z0), p(x1, y1, z0), p(x0, y1, z0)], // -z
    [p(x1, y0, z1), p(x0, y0, z1), p(x0, y1, z1), p(x1, y1, z1)], // +z
    [p(x0, y0, z1), p(x0, y0, z0), p(x0, y1, z0), p(x0, y1, z1)], // -x
    [p(x1, y0, z0), p(x1, y0, z1), p(x1, y1, z1), p(x1, y1, z0)], // +x
    [p(x0, y1, z0), p(x1, y1, z0), p(x1, y1, z1), p(x0, y1, z1)], // +y
    [p(x0, y0, z1), p(x1, y0, z1), p(x1, y0, z0), p(x0, y0, z0)], // -y
  ];
  for (const [a, b, cc, d] of quads) {
    pushTri(scene, a, b, cc, c, c, c);
    pushTri(scene, a, cc, d, c, c, c);
  }
}

/** Build the flattened BVH. Returns { nodes: Float32Array, nodeCount, triOrder }.
 *  `triOrder` maps leaf slots back to original triangle indices. */
export function buildBVH(scene) {
  const n = scene.trisLen;
  if (n === 0) {
    return { nodes: new Float32Array(NODE_STRIDE), nodeCount: 1, triOrder: new Int32Array(0) };
  }
  const centroids = new Float32Array(n * 3);
  const bmin = new Float32Array(n * 3);
  const bmax = new Float32Array(n * 3);
  const T = scene.tris;
  for (let i = 0; i < n; i += 1) {
    const o = i * TRI_STRIDE;
    for (let a = 0; a < 3; a += 1) {
      const v0 = T[o + a], v1 = T[o + 3 + a], v2 = T[o + 6 + a];
      const lo = Math.min(v0, v1, v2);
      const hi = Math.max(v0, v1, v2);
      bmin[i * 3 + a] = lo;
      bmax[i * 3 + a] = hi;
      centroids[i * 3 + a] = (v0 + v1 + v2) / 3;
    }
  }

  const order = new Int32Array(n);
  for (let i = 0; i < n; i += 1) order[i] = i;

  const maxLeaf = 4;
  const nodes = []; // flat list of [minx,miny,minz,a,maxx,maxy,maxz,b]
  const stack = [{ start: 0, count: n, parent: -1, side: 0 }];
  // NOTE: a node is a leaf iff a <= 0 (count = -a). Interior left children are
  // always ≥ 1 because a child's index is assigned after its parent's.

  const boundsOf = (start, count, outMin, outMax) => {
    outMin[0] = outMin[1] = outMin[2] = Infinity;
    outMax[0] = outMax[1] = outMax[2] = -Infinity;
    for (let i = start; i < start + count; i += 1) {
      const t = order[i];
      for (let a = 0; a < 3; a += 1) {
        if (bmin[t * 3 + a] < outMin[a]) outMin[a] = bmin[t * 3 + a];
        if (bmax[t * 3 + a] > outMax[a]) outMax[a] = bmax[t * 3 + a];
      }
    }
  };

  const tmpMin = new Float32Array(3);
  const tmpMax = new Float32Array(3);
  while (stack.length) {
    const { start, count, parent, side } = stack.pop();
    const idx = nodes.length / 8;
    if (parent >= 0) {
      const p = parent * 8;
      if (side === 0) nodes[p + 3] = idx;
      else nodes[p + 7] = idx;
    }
    boundsOf(start, count, tmpMin, tmpMax);
    const node = [tmpMin[0], tmpMin[1], tmpMin[2], 0, tmpMax[0], tmpMax[1], tmpMax[2], 0];

    if (count <= maxLeaf) {
      node[3] = -count; // leaf: a = -count
      node[7] = start;  // b = first slot in `order`
      for (let i = 0; i < count * 8; i += 1) nodes.push(0);
      // fill directly (nodes was just extended by a full zero node? no — push later)
      // Simpler: we pushed nothing yet; write into nodes after extending.
      nodes.length = (idx + 1) * 8;
      for (let i = 0; i < 8; i += 1) nodes[idx * 8 + i] = node[i];
      continue;
    }

    // split longest axis at centroid median
    let axis = 0;
    let ext = -1;
    for (let a = 0; a < 3; a += 1) {
      const e = tmpMax[a] - tmpMin[a];
      if (e > ext) { ext = e; axis = a; }
    }
    const slice = Array.from(order.subarray(start, start + count));
    slice.sort((ia, ib) => centroids[ia * 3 + axis] - centroids[ib * 3 + axis]);
    const mid = count >> 1;
    for (let i = 0; i < count; i += 1) order[start + i] = slice[i];

    node[3] = 0; // interior placeholder, patched by children
    node[7] = 0;
    for (let i = 0; i < 8; i += 1) nodes.push(node[i]);

    stack.push({ start: start + mid, count: count - mid, parent: idx, side: 1 });
    stack.push({ start, count: mid, parent: idx, side: 0 });
  }

  // Pack triangles in leaf-slot order so a leaf's [b, b+count) range indexes the
  // packed array directly — no indirection on CPU (rayBVH) or GPU (texelFetch).
  const packed = new Float32Array(n * TRI_STRIDE);
  for (let slot = 0; slot < n; slot += 1) {
    const src = order[slot] * TRI_STRIDE;
    const dst = slot * TRI_STRIDE;
    for (let i = 0; i < TRI_STRIDE; i += 1) packed[dst + i] = T[src + i];
  }

  return {
    nodes: new Float32Array(nodes),
    nodeCount: nodes.length / 8,
    triOrder: order,
    tris: packed,
  };
}

/** Pack nodes + triangles for GPU storage buffers:
 *  nodes → 2 vec4 per node: (min.xyz, a), (max.xyz, b);
 *  tris  → 6 vec4 per triangle: v0, v1, v2, c0, c1, c2 (w = 0). */
export function packForGL(bvh) {
  const nodeTex = new Float32Array(bvh.nodeCount * 8);
  nodeTex.set(bvh.nodes.subarray(0, bvh.nodeCount * 8));
  const triCount = bvh.tris.length / TRI_STRIDE;
  const triTex = new Float32Array(triCount * TRI_STRIDE_GL);
  for (let i = 0; i < triCount; i += 1) {
    const s = i * TRI_STRIDE;
    const d = i * TRI_STRIDE_GL;
    const t = bvh.tris;
    triTex[d] = t[s]; triTex[d + 1] = t[s + 1]; triTex[d + 2] = t[s + 2];
    triTex[d + 4] = t[s + 3]; triTex[d + 5] = t[s + 4]; triTex[d + 6] = t[s + 5];
    triTex[d + 8] = t[s + 6]; triTex[d + 9] = t[s + 7]; triTex[d + 10] = t[s + 8];
    triTex[d + 12] = t[s + 9]; triTex[d + 13] = t[s + 10]; triTex[d + 14] = t[s + 11];
    triTex[d + 16] = t[s + 12]; triTex[d + 17] = t[s + 13]; triTex[d + 18] = t[s + 14];
    triTex[d + 20] = t[s + 15]; triTex[d + 21] = t[s + 16]; triTex[d + 22] = t[s + 17];
  }
  return { nodeTex, triTex, triCount, nodeCount: bvh.nodeCount };
}

/** CPU reference traversal — used by tests to validate the flattened data.
 *  Leaf test is `a <= 0`: interior left children are always > their parent (nodes
 *  are appended in post-order children-first… in fact parent-first, children
 *  after), so a is ≥ 1 for interiors — and -0 (empty scene) must not read as an
 *  interior pointing at node 0, which would loop forever. */
export function rayBVH(nodes, tris, ro, rd, tMax = 1e30) {
  const inv = [1 / (rd[0] || 1e-20), 1 / (rd[1] || 1e-20), 1 / (rd[2] || 1e-20)];
  let bestT = tMax;
  let bestTri = -1;
  const stack = [0];
  while (stack.length) {
    const ni = stack.pop();
    const o = ni * 8;
    // slab test
    let t0 = 0, t1 = bestT;
    let hit = true;
    for (let a = 0; a < 3; a += 1) {
      const lo = (nodes[o + a] - ro[a]) * inv[a];
      const hi = (nodes[o + 4 + a] - ro[a]) * inv[a];
      const near = Math.min(lo, hi);
      const far = Math.max(lo, hi);
      t0 = Math.max(t0, near);
      t1 = Math.min(t1, far);
      if (t0 > t1) { hit = false; break; }
    }
    if (!hit) continue;
    const a = nodes[o + 3];
    const b = nodes[o + 7];
    if (a <= 0) {
      const count = -a;
      for (let i = 0; i < count; i += 1) {
        const ti = (b | 0) + i;
        const t = rayTri(tris, ti, ro, rd, bestT);
        if (t >= 0 && t < bestT) { bestT = t; bestTri = ti; }
      }
    } else {
      stack.push(b | 0, a | 0);
    }
  }
  return bestTri >= 0 ? { t: bestT, tri: bestTri } : null;
}

/** Möller–Trumbore against original triangle index. */
export function rayTri(tris, ti, ro, rd, tMax) {
  const o = ti * TRI_STRIDE;
  // layout: v0.xyz(0..2) v1.xyz(3..5) v2.xyz(6..8) c0.rgb(9..11) c1.rgb(12..14) c2.rgb(15..17)
  const ax = tris[o], ay = tris[o + 1], az = tris[o + 2];
  const e1x = tris[o + 3] - ax, e1y = tris[o + 4] - ay, e1z = tris[o + 5] - az;
  const e2x = tris[o + 6] - ax, e2y = tris[o + 7] - ay, e2z = tris[o + 8] - az;
  const px = rd[1] * e2z - rd[2] * e2y;
  const py = rd[2] * e2x - rd[0] * e2z;
  const pz = rd[0] * e2y - rd[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return -1;
  const invDet = 1 / det;
  const tx = ro[0] - ax, ty = ro[1] - ay, tz = ro[2] - az;
  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < 0 || u > 1) return -1;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (rd[0] * qx + rd[1] * qy + rd[2] * qz) * invDet;
  if (v < 0 || u + v > 1) return -1;
  const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return t > 1e-4 && t < tMax ? t : -1;
}

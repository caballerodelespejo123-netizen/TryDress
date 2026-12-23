import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Download,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { FramingMode, Garment, ModelProfile } from '../../types';
import { api } from '../../api/client';

interface GaussianSplatViewerProps {
  profile: ModelProfile;
  garments: Garment[];
  lightingPreset: string;
  framing: FramingMode;
  splatUrl?: string | null;
  sourceImageUrl?: string | null;
  sideImageUrl?: string | null;
  gaussianCount?: number;
  multiviewFused?: boolean;
  onSplatReady?: (meta: { splat_url: string; gaussian_count: number; file_size_kb?: number; multiview_fused?: boolean }) => void;
}

interface ParsedSplats {
  count: number;
  positions: Float32Array; // N * 3
  scales: Float32Array; // N * 3
  colors: Float32Array; // N * 4 (0..1)
  quats: Float32Array; // N * 4 (w, x, y, z)
  center: THREE.Vector3;
  height: number;
}

const BG_THEMES: Record<string, number> = {
  gallery_soft: 0xf3f0ea,
  high_key_vogue: 0xf8f7f4,
  warm_champagne: 0xefe7da,
  sculpted_chiaroscuro: 0xd8d4cd,
};

/**
 * Parse standard Antimatter15 binary `.splat` buffer (32 bytes / Gaussian):
 *   0..11  : float32[3] position (x, y, z)
 *   12..23 : float32[3] scale    (sx, sy, sz)
 *   24..27 : uint8[4]   rgba     (0..255)
 *   28..31 : uint8[4]   quat     ((q - 128) / 128)
 */
function parseSplatBuffer(buffer: ArrayBuffer): ParsedSplats {
  const rowBytes = 32;
  const count = Math.floor(buffer.byteLength / rowBytes);
  const fView = new Float32Array(buffer);
  const uView = new Uint8Array(buffer);

  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count * 3);
  const colors = new Float32Array(count * 4);
  const quats = new Float32Array(count * 4);

  let minY = Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumZ = 0;

  for (let i = 0; i < count; i++) {
    const fOff = i * 8;
    const bOff = i * 32;

    const x = fView[fOff];
    const y = fView[fOff + 1];
    const z = fView[fOff + 2];
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    sumX += x;
    sumZ += z;

    scales[i * 3] = Math.max(0.0006, fView[fOff + 3]);
    scales[i * 3 + 1] = Math.max(0.0006, fView[fOff + 4]);
    scales[i * 3 + 2] = Math.max(0.0006, fView[fOff + 5]);

    colors[i * 4] = uView[bOff + 24] / 255;
    colors[i * 4 + 1] = uView[bOff + 25] / 255;
    colors[i * 4 + 2] = uView[bOff + 26] / 255;
    colors[i * 4 + 3] = uView[bOff + 27] / 255;

    let qw = (uView[bOff + 28] - 128) / 128;
    let qx = (uView[bOff + 29] - 128) / 128;
    let qy = (uView[bOff + 30] - 128) / 128;
    let qz = (uView[bOff + 31] - 128) / 128;
    const ql = Math.hypot(qw, qx, qy, qz) || 1;
    quats[i * 4] = qw / ql;
    quats[i * 4 + 1] = qx / ql;
    quats[i * 4 + 2] = qy / ql;
    quats[i * 4 + 3] = qz / ql;
  }

  const height = Math.max(0.5, maxY - minY);
  const center = new THREE.Vector3(
    count > 0 ? sumX / count : 0,
    minY + height * 0.5,
    count > 0 ? sumZ / count : 0
  );

  return { count, positions, scales, colors, quats, center, height };
}

/**
 * True Anisotropic 3D Gaussian Splatting GLSL Shaders:
 * Projects each 3D Gaussian ellipsoid covariance Σ = R·S·Sᵀ·Rᵀ into 2D screen space via perspective
 * Jacobian J, solves exact 2x2 eigenvectors/eigenvalues, and evaluates exp(-0.5 * r²) per fragment.
 */
const GS_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aCenter;
  attribute vec3 aScale;
  attribute vec4 aColor;
  attribute vec4 aQuat;

  uniform vec2 uViewport;
  uniform vec2 uFocal;
  uniform float uSplatScale;

  varying vec4 vColor;
  varying vec2 vLocalPos;

  mat3 transposeMat3(mat3 m) {
    return mat3(
      m[0][0], m[1][0], m[2][0],
      m[0][1], m[1][1], m[2][1],
      m[0][2], m[1][2], m[2][2]
    );
  }

  mat3 quatToMat3(vec4 q) {
    float w = q.x, x = q.y, y = q.z, z = q.w;
    return mat3(
      1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y + w * z),       2.0 * (x * z - w * y),
      2.0 * (x * y - w * z),       1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z + w * x),
      2.0 * (x * z + w * y),       2.0 * (y * z - w * x),       1.0 - 2.0 * (x * x + y * y)
    );
  }

  void main() {
    vec4 camPos = modelViewMatrix * vec4(aCenter, 1.0);
    if (camPos.z > -0.12) {
      gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      vColor = vec4(0.0);
      vLocalPos = vec2(0.0);
      return;
    }

    vec4 clipCenter = projectionMatrix * camPos;
    vec3 ndcCenter = clipCenter.xyz / clipCenter.w;

    // 3D Covariance in world space: Sigma = R * diag(s^2) * R^T
    mat3 R = quatToMat3(aQuat);
    vec3 sc = aScale * uSplatScale;
    mat3 S = mat3(
      sc.x, 0.0, 0.0,
      0.0, sc.y, 0.0,
      0.0, 0.0, sc.z
    );
    mat3 M = R * S;
    mat3 SigmaW = M * transposeMat3(M);

    // Transform covariance into view space
    mat3 Wview = mat3(modelViewMatrix);
    float invZ = 1.0 / (-camPos.z);
    float invZ2 = invZ * invZ;

    // Perspective projection Jacobian J
    mat3 J = mat3(
      uFocal.x * invZ, 0.0,             -uFocal.x * camPos.x * invZ2,
      0.0,             uFocal.y * invZ, -uFocal.y * camPos.y * invZ2,
      0.0,             0.0,              0.0
    );

    mat3 T = J * Wview;
    mat3 cov2dMat = T * SigmaW * transposeMat3(T);

    // Low-pass anti-aliasing filter (+0.32 px²) for crisp sub-pixel splats
    float a = cov2dMat[0][0] + 0.32;
    float b = cov2dMat[0][1];
    float c = cov2dMat[1][1] + 0.32;

    float mid = 0.5 * (a + c);
    float disc = sqrt(max(0.01, (0.5 * (a - c)) * (0.5 * (a - c)) + b * b));
    float lambda1 = max(0.25, mid + disc);
    float lambda2 = max(0.25, mid - disc);

    vec2 diagVec = normalize(vec2(b, lambda1 - a) + vec2(1e-6, 0.0));
    vec2 majorAxis = min(sqrt(2.0 * lambda1), 96.0) * diagVec;
    vec2 minorAxis = min(sqrt(2.0 * lambda2), 96.0) * vec2(-diagVec.y, diagVec.x);

    // Quad corner position.xy is in [-2, 2] standard deviations
    vec2 screenOffset = (position.x * majorAxis + position.y * minorAxis) * 1.18;
    vec2 ndcOffset = (screenOffset / uViewport) * 2.0;

    gl_Position = vec4(ndcCenter.xy + ndcOffset, ndcCenter.z, 1.0);
    vLocalPos = position.xy;
    vColor = aColor;
  }
`;

const GS_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec4 vColor;
  varying vec2 vLocalPos;

  void main() {
    float r2 = dot(vLocalPos, vLocalPos);
    if (r2 > 4.0) discard;
    float gauss = exp(-0.5 * r2);
    float alpha = min(0.99, vColor.a * gauss);
    if (alpha < 0.015) discard;
    gl_FragColor = vec4(vColor.rgb, alpha);
  }
`;

export const GaussianSplatViewer: React.FC<GaussianSplatViewerProps> = ({
  profile,
  garments,
  lightingPreset,
  framing,
  splatUrl,
  sourceImageUrl,
  sideImageUrl,
  gaussianCount,
  multiviewFused,
  onSplatReady,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(splatUrl || null);
  const [splatStats, setSplatStats] = useState<{ count: number; kb?: number; fused?: boolean }>({
    count: gaussianCount || 0,
    fused: multiviewFused,
  });
  const [reconstructing, setReconstructing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [autoRotate, setAutoRotate] = useState(true);
  const [inspectMode, setInspectMode] = useState<'fusion' | 'gaussians'>('fusion');

  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const inspectRef = useRef(inspectMode);
  inspectRef.current = inspectMode;

  const orbitRef = useRef({ yaw: 0.24, pitch: 0.05, dist: framing === 'half' ? 1.38 : 2.38 });
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);

  useEffect(() => {
    orbitRef.current.dist = framing === 'half' ? 1.38 : 2.38;
  }, [framing]);

  useEffect(() => {
    if (splatUrl) {
      setResolvedUrl(splatUrl);
      if (gaussianCount) setSplatStats((prev) => ({ ...prev, count: gaussianCount }));
    }
  }, [splatUrl, gaussianCount]);

  // Trigger on-demand 3DGS reconstruction when entering 3D tab without an active .splat yet
  const triggerReconstruct = async () => {
    setReconstructing(true);
    setErrorMsg(null);
    try {
      const res = await api.reconstruct3dgs({
        profile_id: profile.id,
        image_url: sourceImageUrl || undefined,
        side_image_url: sideImageUrl || undefined,
        garment_ids: garments.map((g) => g.id),
      });
      setResolvedUrl(res.splat_url);
      setSplatStats({ count: res.gaussian_count, kb: res.file_size_kb, fused: res.multiview_fused });
      onSplatReady?.(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '3D 高斯泼溅重建失败');
    } finally {
      setReconstructing(false);
    }
  };

  useEffect(() => {
    if (!splatUrl && !resolvedUrl && !reconstructing) {
      triggerReconstruct();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [splatUrl, profile.id]);

  // Update splat scale live when toggling Photorealistic Fusion vs Gaussian Ellipsoid Inspect
  useEffect(() => {
    if (materialRef.current) {
      materialRef.current.uniforms.uSplatScale.value = inspectMode === 'gaussians' ? 0.52 : 1.28;
    }
  }, [inspectMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !resolvedUrl) return;

    let disposed = false;
    let rafId = 0;

    const width = container.clientWidth || 520;
    const height = container.clientHeight || 680;
    const bgHex = BG_THEMES[lightingPreset] ?? BG_THEMES.gallery_soft;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bgHex);

    const fov = 34;
    const camera = new THREE.PerspectiveCamera(fov, width / height, 0.08, 40);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Subtle luxury architectural studio turntable ring
    const floorGroup = new THREE.Group();
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.59, 0.018, 64),
      new THREE.MeshBasicMaterial({ color: 0xe6e0d6 })
    );
    plinth.position.y = -0.01;
    floorGroup.add(plinth);

    const goldRing = new THREE.Mesh(
      new THREE.RingGeometry(0.51, 0.522, 64),
      new THREE.MeshBasicMaterial({ color: 0xc2a882, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
    );
    goldRing.rotation.x = -Math.PI / 2;
    goldRing.position.y = 0.002;
    floorGroup.add(goldRing);
    scene.add(floorGroup);

    // Subtle floor contact shadow disc beneath feet
    const shadowTexCanvas = document.createElement('canvas');
    shadowTexCanvas.width = 128;
    shadowTexCanvas.height = 128;
    const sctx = shadowTexCanvas.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(64, 64, 6, 64, 64, 60);
      grad.addColorStop(0, 'rgba(20,18,16,0.28)');
      grad.addColorStop(0.6, 'rgba(20,18,16,0.09)');
      grad.addColorStop(1, 'rgba(20,18,16,0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 128, 128);
    }
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.72),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(shadowTexCanvas),
        transparent: true,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.003;
    scene.add(shadowPlane);

    let splatMesh: THREE.Mesh | null = null;
    let parsedData: ParsedSplats | null = null;
    let sortedCenters: Float32Array | null = null;
    let sortedScales: Float32Array | null = null;
    let sortedColors: Float32Array | null = null;
    let sortedQuats: Float32Array | null = null;
    let depthKeys: Float32Array | null = null;
    let indices: Uint32Array | null = null;
    const buckets = new Uint32Array(65536);

    let centerAttr: THREE.InstancedBufferAttribute | null = null;
    let scaleAttr: THREE.InstancedBufferAttribute | null = null;
    let colorAttr: THREE.InstancedBufferAttribute | null = null;
    let quatAttr: THREE.InstancedBufferAttribute | null = null;

    let lastSortDir = new THREE.Vector3(99, 99, 99);

    const sortSplatsBackToFront = (viewDir: THREE.Vector3) => {
      if (!parsedData || !sortedCenters || !sortedScales || !sortedColors || !sortedQuats || !depthKeys || !indices) {
        return;
      }
      const { count, positions, scales, colors, quats } = parsedData;
      const vx = viewDir.x;
      const vy = viewDir.y;
      const vz = viewDir.z;

      let minD = Infinity;
      let maxD = -Infinity;
      for (let i = 0; i < count; i++) {
        const d = positions[i * 3] * vx + positions[i * 3 + 1] * vy + positions[i * 3 + 2] * vz;
        depthKeys[i] = d;
        if (d < minD) minD = d;
        if (d > maxD) maxD = d;
      }

      // Fast 16-bit counting sort (O(N), ~2.5ms for 60,000 Gaussians!)
      const invSpan = 65535 / Math.max(1e-5, maxD - minD);
      buckets.fill(0);
      for (let i = 0; i < count; i++) {
        // Back-to-front: farthest (smallest dot along camera-to-origin or largest depth) drawn first
        const b = Math.min(65535, Math.max(0, ((depthKeys[i] - minD) * invSpan) | 0));
        buckets[b]++;
      }
      let acc = 0;
      for (let b = 0; b < 65536; b++) {
        const c = buckets[b];
        buckets[b] = acc;
        acc += c;
      }
      for (let i = 0; i < count; i++) {
        const b = Math.min(65535, Math.max(0, ((depthKeys[i] - minD) * invSpan) | 0));
        indices[buckets[b]++] = i;
      }

      for (let outIdx = 0; outIdx < count; outIdx++) {
        const src = indices[outIdx];
        const o3 = outIdx * 3;
        const s3 = src * 3;
        sortedCenters[o3] = positions[s3];
        sortedCenters[o3 + 1] = positions[s3 + 1];
        sortedCenters[o3 + 2] = positions[s3 + 2];

        sortedScales[o3] = scales[s3];
        sortedScales[o3 + 1] = scales[s3 + 1];
        sortedScales[o3 + 2] = scales[s3 + 2];

        const o4 = outIdx * 4;
        const s4 = src * 4;
        sortedColors[o4] = colors[s4];
        sortedColors[o4 + 1] = colors[s4 + 1];
        sortedColors[o4 + 2] = colors[s4 + 2];
        sortedColors[o4 + 3] = colors[s4 + 3];

        sortedQuats[o4] = quats[s4];
        sortedQuats[o4 + 1] = quats[s4 + 1];
        sortedQuats[o4 + 2] = quats[s4 + 2];
        sortedQuats[o4 + 3] = quats[s4 + 3];
      }

      if (centerAttr) centerAttr.needsUpdate = true;
      if (scaleAttr) scaleAttr.needsUpdate = true;
      if (colorAttr) colorAttr.needsUpdate = true;
      if (quatAttr) quatAttr.needsUpdate = true;
    };

    const updateFocal = (w: number, h: number) => {
      if (!materialRef.current) return;
      const fy = h / (2 * Math.tan(THREE.MathUtils.degToRad(fov * 0.5)));
      materialRef.current.uniforms.uViewport.value.set(w, h);
      materialRef.current.uniforms.uFocal.value.set(fy, fy);
    };

    // Fetch & mount binary 3DGS .splat file
    fetch(resolvedUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`3DGS 数据加载失败 (${res.status})`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (disposed) return;
        parsedData = parseSplatBuffer(buf);
        setSplatStats({ count: parsedData.count, kb: Math.round(buf.byteLength / 102.4) / 10 });

        const { count } = parsedData;
        sortedCenters = new Float32Array(count * 3);
        sortedScales = new Float32Array(count * 3);
        sortedColors = new Float32Array(count * 4);
        sortedQuats = new Float32Array(count * 4);
        depthKeys = new Float32Array(count);
        indices = new Uint32Array(count);

        const baseQuad = new THREE.PlaneGeometry(4, 4); // [-2, 2] x [-2, 2] sigma
        const instGeo = new THREE.InstancedBufferGeometry();
        instGeo.index = baseQuad.index;
        instGeo.attributes.position = baseQuad.attributes.position;
        instGeo.instanceCount = count;

        centerAttr = new THREE.InstancedBufferAttribute(sortedCenters, 3);
        scaleAttr = new THREE.InstancedBufferAttribute(sortedScales, 3);
        colorAttr = new THREE.InstancedBufferAttribute(sortedColors, 4);
        quatAttr = new THREE.InstancedBufferAttribute(sortedQuats, 4);
        centerAttr.setUsage(THREE.DynamicDrawUsage);
        scaleAttr.setUsage(THREE.DynamicDrawUsage);
        colorAttr.setUsage(THREE.DynamicDrawUsage);
        quatAttr.setUsage(THREE.DynamicDrawUsage);

        instGeo.setAttribute('aCenter', centerAttr);
        instGeo.setAttribute('aScale', scaleAttr);
        instGeo.setAttribute('aColor', colorAttr);
        instGeo.setAttribute('aQuat', quatAttr);

        const fy = height / (2 * Math.tan(THREE.MathUtils.degToRad(fov * 0.5)));
        const mat = new THREE.ShaderMaterial({
          vertexShader: GS_VERTEX_SHADER,
          fragmentShader: GS_FRAGMENT_SHADER,
          uniforms: {
            uViewport: { value: new THREE.Vector2(width, height) },
            uFocal: { value: new THREE.Vector2(fy, fy) },
            uSplatScale: { value: inspectRef.current === 'gaussians' ? 0.52 : 1.28 },
          },
          transparent: true,
          depthTest: true,
          depthWrite: false,
          blending: THREE.NormalBlending,
        });
        materialRef.current = mat;

        splatMesh = new THREE.Mesh(instGeo, mat);
        splatMesh.frustumCulled = false;
        scene.add(splatMesh);

        lastSortDir.set(99, 99, 99);
      })
      .catch((err) => {
        if (!disposed) setErrorMsg(err instanceof Error ? err.message : '3DGS 渲染失败');
      });

    // Pointer orbit & wheel zoom
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      orbitRef.current.yaw -= dx * 0.009;
      orbitRef.current.pitch = Math.max(-0.42, Math.min(0.48, orbitRef.current.pitch + dy * 0.006));
    };
    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitRef.current.dist = Math.max(0.85, Math.min(3.8, orbitRef.current.dist + e.deltaY * 0.0018));
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const resizeObs = new ResizeObserver(() => {
      const nw = container.clientWidth || 520;
      const nh = container.clientHeight || 680;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      updateFocal(nw, nh);
    });
    resizeObs.observe(container);

    const curOrbit = { yaw: orbitRef.current.yaw, pitch: orbitRef.current.pitch, dist: orbitRef.current.dist };
    const camForward = new THREE.Vector3();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (autoRotateRef.current && !dragging) {
        orbitRef.current.yaw += 0.0042;
      }

      curOrbit.yaw += (orbitRef.current.yaw - curOrbit.yaw) * 0.12;
      curOrbit.pitch += (orbitRef.current.pitch - curOrbit.pitch) * 0.12;
      curOrbit.dist += (orbitRef.current.dist - curOrbit.dist) * 0.1;

      const targetY = parsedData
        ? framing === 'half'
          ? parsedData.height * 0.74
          : parsedData.height * 0.51
        : framing === 'half'
          ? 1.28
          : 0.88;

      const cosP = Math.cos(curOrbit.pitch);
      camera.position.set(
        Math.sin(curOrbit.yaw) * cosP * curOrbit.dist,
        targetY + Math.sin(curOrbit.pitch) * curOrbit.dist,
        Math.cos(curOrbit.yaw) * cosP * curOrbit.dist
      );
      camera.lookAt(0, targetY, 0);

      // Re-sort Gaussians back-to-front whenever camera viewing direction shifts meaningfully
      if (parsedData) {
        camera.getWorldDirection(camForward);
        // Back-to-front along camera forward: farthest points have LARGEST dot(pos, camForward) -> sort ascending by -dot!
        const sortDir = camForward.clone().negate();
        if (sortDir.distanceToSquared(lastSortDir) > 0.0004) {
          sortSplatsBackToFront(sortDir);
          lastSortDir.copy(sortDir);
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      if (splatMesh) {
        splatMesh.geometry.dispose();
      }
      materialRef.current?.dispose();
      materialRef.current = null;
      renderer.dispose();
    };
  }, [resolvedUrl, lightingPreset, framing]);

  return (
    <div className="relative w-full h-full select-none bg-[#F3F0EA]">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top-left 3D Gaussian Splatting telemetry badge */}
      <div className="absolute top-3 left-3 glass-pill px-3 py-1.5 rounded-full flex items-center gap-2 text-[10px] tracking-[0.13em] uppercase text-stone-700 pointer-events-none">
        <Sparkles className="w-3.5 h-3.5 text-champagne-dark" strokeWidth={1.45} />
        <span>{splatStats.fused ? 'DUAL-VIEW 3DGS' : '3D GAUSSIAN SPLATTING'}</span>
        {splatStats.count > 0 && (
          <>
            <span className="text-stone-400">·</span>
            <span className="font-mono text-stone-900">{splatStats.count.toLocaleString()} SPLATS</span>
          </>
        )}
      </div>

      {/* Top-right Download .splat & Re-reconstruct */}
      <div className="absolute top-3 right-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={triggerReconstruct}
          disabled={reconstructing}
          title="基于当前照片与所选单品重新构建 3DGS"
          className="glass-pill px-2.5 py-1.5 rounded-full text-[11px] text-stone-700 hover:text-stone-900 inline-flex items-center gap-1 transition-all"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${reconstructing ? 'animate-spin' : ''}`} strokeWidth={1.45} />
          <span className="hidden sm:inline">重建 3DGS</span>
        </button>
        {resolvedUrl && (
          <a
            href={resolvedUrl}
            download={`atelier-3dgs-${profile.id}.splat`}
            title="导出标准 .splat 高斯泼溅文件"
            className="glass-pill px-2.5 py-1.5 rounded-full text-[11px] text-stone-700 hover:text-stone-900 inline-flex items-center gap-1 transition-all"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.45} />
            <span className="hidden sm:inline">.splat</span>
          </a>
        )}
      </div>

      {/* Bottom floating frosted glass 3DGS controls */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 glass-pill px-2 py-1.5 rounded-full flex items-center gap-1 max-w-[95%]">
        <button
          type="button"
          onClick={() => setAutoRotate((v) => !v)}
          className="px-2.5 py-1 rounded-full text-[11px] text-stone-700 hover:bg-white/80 inline-flex items-center gap-1 transition-colors shrink-0"
        >
          {autoRotate ? <Pause className="w-3 h-3" strokeWidth={1.5} /> : <Play className="w-3 h-3" strokeWidth={1.5} />}
          {autoRotate ? '暂停' : '旋转'}
        </button>
        <span className="w-px h-3.5 bg-stone-900/12" />
        <button
          type="button"
          onClick={() => setInspectMode((m) => (m === 'fusion' ? 'gaussians' : 'fusion'))}
          className={`px-2.5 py-1 rounded-full text-[11px] transition-colors shrink-0 ${
            inspectMode === 'gaussians'
              ? 'bg-stone-900 text-ivory'
              : 'text-stone-700 hover:bg-white/80'
          }`}
        >
          {inspectMode === 'gaussians' ? '高斯核检视' : '写实融合'}
        </button>
        <span className="w-px h-3.5 bg-stone-900/12" />
        <button
          type="button"
          onClick={() => {
            orbitRef.current = { yaw: 0.24, pitch: 0.05, dist: framing === 'half' ? 1.38 : 2.38 };
          }}
          className="px-2.5 py-1 rounded-full text-[11px] text-stone-700 hover:bg-white/80 inline-flex items-center gap-1 transition-colors shrink-0"
        >
          <RotateCcw className="w-3 h-3" strokeWidth={1.5} /> 复位
        </button>
      </div>

      {/* Reconstructing veil */}
      {reconstructing && (
        <div className="absolute inset-0 z-10 bg-ivory/75 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center">
          <Loader2 className="w-6 h-6 text-stone-800 animate-spin mb-3" strokeWidth={1.4} />
          <div className="editorial-kicker mb-1">3D GAUSSIAN SPLATTING</div>
          <div className="editorial-title text-xl text-stone-900">正在从人像与服装重建 60,000+ 写实 3D 高斯核…</div>
          <p className="text-[11px] text-stone-500 mt-1">结合深度估计、表面法向协方差与背面体积补全</p>
        </div>
      )}

      {errorMsg && !reconstructing && (
        <div className="absolute inset-0 z-10 bg-ivory/85 flex flex-col items-center justify-center p-6 text-center">
          <p className="text-xs text-stone-700 mb-3">{errorMsg}</p>
          <button
            type="button"
            onClick={triggerReconstruct}
            className="glass-dark text-ivory px-4 py-2 rounded-full text-xs"
          >
            重试 3DGS 重建
          </button>
        </div>
      )}
    </div>
  );
};

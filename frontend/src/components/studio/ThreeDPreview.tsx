import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Box, Eye, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import type { FramingMode, Garment, ModelProfile } from '../../types';
import { SKIN_TONES } from '../../data/categories';

interface ThreeDPreviewProps {
  profile: ModelProfile;
  garments: Garment[];
  lightingPreset: string;
  framing: FramingMode;
  model3dUrl?: string | null;
}

const STUDIO_LIGHT_THEMES: Record<
  string,
  { bg: number; keyColor: number; keyInt: number; rimColor: number; rimInt: number; ambInt: number }
> = {
  gallery_soft: { bg: 0xf4f1ec, keyColor: 0xfffaf2, keyInt: 2.0, rimColor: 0xdce3ec, rimInt: 1.0, ambInt: 1.15 },
  high_key_vogue: { bg: 0xf9f8f5, keyColor: 0xffffff, keyInt: 2.35, rimColor: 0xeef2f7, rimInt: 1.2, ambInt: 1.4 },
  warm_champagne: { bg: 0xf1e9dc, keyColor: 0xffe4bc, keyInt: 2.25, rimColor: 0xe6d2b5, rimInt: 1.05, ambInt: 1.05 },
  sculpted_chiaroscuro: { bg: 0xd7d3cc, keyColor: 0xf6f3ee, keyInt: 2.5, rimColor: 0xbac3d0, rimInt: 1.35, ambInt: 0.72 },
};

function buildParametricAvatar(
  profile: ModelProfile,
  garments: Garment[],
  wireframe: boolean
): THREE.Group {
  const root = new THREE.Group();

  const skinHex = SKIN_TONES.find((s) => s.id === profile.skin_tone)?.hex || '#EBD3C1';
  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(skinHex),
    roughness: 0.56,
    metalness: 0.04,
    wireframe,
  });

  const baseUnderMat = new THREE.MeshStandardMaterial({
    color: 0xe6e0d6,
    roughness: 0.78,
    metalness: 0.02,
    wireframe,
  });

  // Parametric scaling from user's real measurements
  const hScale = Math.max(0.88, Math.min(1.14, profile.height_cm / 170));
  const bmi = profile.weight_kg / Math.max(1.2, (profile.height_cm / 100) ** 2);
  const bmiFactor = Math.max(0.86, Math.min(1.22, 1 + (bmi - 19.5) * 0.024));

  const shoulderR = Math.max(0.16, Math.min(0.28, (profile.shoulder_cm / 40) * 0.195 * (profile.gender === 'male' ? 1.06 : 0.96)));
  const bustR = Math.max(0.12, Math.min(0.24, (profile.bust_cm / 86) * 0.155 * bmiFactor));
  const waistR = Math.max(0.095, Math.min(0.22, (profile.waist_cm / 66) * 0.118 * bmiFactor));
  const hipR = Math.max(0.13, Math.min(0.25, (profile.hip_cm / 92) * 0.165 * bmiFactor));

  // Sculptural lathe torso (pelvis -> waist -> bust -> shoulders -> neck base)
  const torsoPts = [
    new THREE.Vector2(0.01, 0.84),
    new THREE.Vector2(hipR * 0.88, 0.86),
    new THREE.Vector2(hipR, 0.96),
    new THREE.Vector2(hipR * 0.86, 1.06),
    new THREE.Vector2(waistR, 1.15),
    new THREE.Vector2(bustR * 0.95, 1.26),
    new THREE.Vector2(bustR, 1.34),
    new THREE.Vector2(shoulderR * 0.86, 1.44),
    new THREE.Vector2(0.062, 1.48),
    new THREE.Vector2(0.052, 1.56),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 48);
  torsoGeo.scale(1.0, 1.0, 0.72); // subtle anatomical front-back depth
  const torsoMesh = new THREE.Mesh(torsoGeo, baseUnderMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  root.add(torsoMesh);

  // Neck + Sculptural Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.055, 0.12, 28), skinMat);
  neck.position.set(0, 1.54, 0);
  neck.castShadow = true;
  root.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.108, 36, 36), skinMat);
  head.scale.set(0.88, 1.12, 0.95);
  head.position.set(0, 1.69, 0.005);
  head.castShadow = true;
  root.add(head);

  // Arms
  [-1, 1].forEach((side) => {
    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.039 * bmiFactor, 0.25, 12, 20), skinMat);
    upperArm.position.set(side * (shoulderR + 0.025), 1.30, 0);
    upperArm.rotation.z = side * 0.11;
    upperArm.castShadow = true;
    root.add(upperArm);

    const foreArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.032 * bmiFactor, 0.25, 12, 20), skinMat);
    foreArm.position.set(side * (shoulderR + 0.058), 1.02, 0.015);
    foreArm.rotation.z = side * 0.06;
    foreArm.castShadow = true;
    root.add(foreArm);
  });

  // Legs
  const legOffset = hipR * 0.45;
  [-1, 1].forEach((side) => {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.066 * bmiFactor, 0.36, 12, 24), baseUnderMat);
    thigh.position.set(side * legOffset, 0.68, 0);
    thigh.castShadow = true;
    root.add(thigh);

    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.044 * bmiFactor, 0.36, 12, 24), skinMat);
    calf.position.set(side * (legOffset * 0.94), 0.27, -0.005);
    calf.castShadow = true;
    root.add(calf);

    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.10, 10, 16), skinMat);
    foot.rotation.x = Math.PI / 2;
    foot.position.set(side * (legOffset * 0.94), 0.04, 0.045);
    foot.castShadow = true;
    root.add(foot);
  });

  // --- Sculptural 3D Garment Layers from selected outfit ---
  const findCat = (cat: string) => garments.filter((g) => g.category === cat);

  const makeFabricMat = (hex: string, materialDesc = '') => {
    const isSilk = /丝|缎|silk|satin/i.test(materialDesc);
    const isMetal = /金|银|钛|metal|gold|silver/i.test(materialDesc);
    const isLeather = /皮|leather|calf/i.test(materialDesc);
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex || '#8C857B'),
      roughness: isMetal ? 0.26 : isSilk ? 0.34 : isLeather ? 0.42 : 0.78,
      metalness: isMetal ? 0.86 : isSilk ? 0.08 : 0.04,
      clearcoat: isSilk || isLeather ? 0.35 : 0.05,
      sheen: isSilk ? 0.8 : 0.35,
      sheenRoughness: 0.6,
      wireframe,
    });
  };

  // 1. Bottom Trousers
  const bottoms = findCat('bottom');
  if (bottoms.length > 0) {
    const g = bottoms[0];
    const mat = makeFabricMat(g.color_hex, g.material);
    const wide = /阔腿|wide/i.test(g.name + g.sub_category);
    const rTop = 0.078 * bmiFactor;
    const rBot = (wide ? 0.095 : 0.058) * bmiFactor;

    const waistBand = new THREE.Mesh(
      new THREE.CylinderGeometry(waistR * 1.06, hipR * 1.07, 0.24, 40),
      mat
    );
    waistBand.scale.set(1, 1, 0.76);
    waistBand.position.set(0, 1.02, 0);
    waistBand.castShadow = true;
    root.add(waistBand);

    [-1, 1].forEach((side) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 0.86, 32), mat);
      leg.position.set(side * (legOffset * 0.98), 0.50, 0);
      leg.castShadow = true;
      root.add(leg);
    });
  }

  // 2. Dress / Skirt
  const dresses = findCat('dress');
  if (dresses.length > 0) {
    const g = dresses[0];
    const mat = makeFabricMat(g.color_hex, g.material);
    const isSkirt = /半身|skirt/i.test(g.name + g.sub_category);
    const pts = isSkirt
      ? [
          new THREE.Vector2(hipR * 1.36, 0.34),
          new THREE.Vector2(hipR * 1.22, 0.58),
          new THREE.Vector2(hipR * 1.08, 0.92),
          new THREE.Vector2(waistR * 1.06, 1.14),
        ]
      : [
          new THREE.Vector2(hipR * 1.30, 0.36),
          new THREE.Vector2(hipR * 1.14, 0.72),
          new THREE.Vector2(hipR * 1.06, 0.96),
          new THREE.Vector2(waistR * 1.06, 1.15),
          new THREE.Vector2(bustR * 1.06, 1.35),
          new THREE.Vector2(shoulderR * 0.76, 1.43),
        ];
    const dressGeo = new THREE.LatheGeometry(pts, 48);
    dressGeo.scale(1, 1, 0.78);
    const dressMesh = new THREE.Mesh(dressGeo, mat);
    dressMesh.castShadow = true;
    root.add(dressMesh);
  }

  // 3. One-Piece Jumpsuit
  const onepieces = findCat('onepiece');
  if (onepieces.length > 0) {
    const g = onepieces[0];
    const mat = makeFabricMat(g.color_hex, g.material);
    const bodyPts = [
      new THREE.Vector2(hipR * 1.07, 0.90),
      new THREE.Vector2(waistR * 1.05, 1.14),
      new THREE.Vector2(bustR * 1.08, 1.34),
      new THREE.Vector2(shoulderR * 0.95, 1.45),
    ];
    const bodyGeo = new THREE.LatheGeometry(bodyPts, 44);
    bodyGeo.scale(1, 1, 0.78);
    const bodyMesh = new THREE.Mesh(bodyGeo, mat);
    bodyMesh.castShadow = true;
    root.add(bodyMesh);

    // Waist belt
    const belt = new THREE.Mesh(new THREE.TorusGeometry(waistR * 1.07, 0.015, 12, 36), mat);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1, 0.78, 1);
    belt.position.set(0, 1.14, 0);
    root.add(belt);

    [-1, 1].forEach((side) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * bmiFactor, 0.085 * bmiFactor, 0.85, 30), mat);
      leg.position.set(side * legOffset, 0.50, 0);
      leg.castShadow = true;
      root.add(leg);
    });
  }

  // 4. Top / Coat / Blazer
  const tops = findCat('top');
  if (tops.length > 0) {
    const g = tops[0];
    const mat = makeFabricMat(g.color_hex, g.material);
    const isLongCoat = /大衣|风衣|coat/i.test(g.name + g.sub_category);
    const isBlazer = /西装|外套|blazer/i.test(g.name + g.sub_category);
    const hemY = isLongCoat ? 0.44 : isBlazer ? 0.86 : 1.02;
    const pad = isLongCoat ? 1.16 : isBlazer ? 1.12 : 1.08;

    const topPts = [
      new THREE.Vector2((isLongCoat ? hipR * 1.24 : hipR * 1.05) * pad, hemY),
      new THREE.Vector2(waistR * 1.14 * pad, 1.14),
      new THREE.Vector2(bustR * 1.12 * pad, 1.34),
      new THREE.Vector2(shoulderR * 1.08, 1.46),
      new THREE.Vector2(0.072, 1.50),
    ];
    const topGeo = new THREE.LatheGeometry(topPts, 48);
    topGeo.scale(1, 1, 0.80);
    const topMesh = new THREE.Mesh(topGeo, mat);
    topMesh.castShadow = true;
    root.add(topMesh);

    // Sculpted sleeves
    [-1, 1].forEach((side) => {
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.052 * bmiFactor, 0.044 * bmiFactor, 0.52, 24),
        mat
      );
      sleeve.position.set(side * (shoulderR + 0.042), 1.20, 0.008);
      sleeve.rotation.z = side * 0.095;
      sleeve.castShadow = true;
      root.add(sleeve);
    });

    // Subtle tailored lapel accent
    if (isLongCoat || isBlazer) {
      [-1, 1].forEach((side) => {
        const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.22, 0.014), mat);
        lapel.position.set(side * 0.045, 1.35, bustR * 0.72);
        lapel.rotation.z = side * -0.22;
        root.add(lapel);
      });
    }
  }

  // 5. Shoes
  const shoes = findCat('shoes');
  if (shoes.length > 0) {
    const g = shoes[0];
    const mat = makeFabricMat(g.color_hex, g.material);
    const isHeel = /高跟|heel|跟/i.test(g.name + g.sub_category);
    [-1, 1].forEach((side) => {
      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.039, 0.115, 10, 18), mat);
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(side * (legOffset * 0.94), 0.045, 0.05);
      shoe.castShadow = true;
      root.add(shoe);

      if (isHeel) {
        const heel = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, 0.065, 12), mat);
        heel.position.set(side * (legOffset * 0.94), 0.032, -0.02);
        root.add(heel);
      }
    });
  }

  // 6. Hair
  const hairs = findCat('hair');
  if (hairs.length > 0) {
    const g = hairs[0];
    const hairMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(g.color_hex || '#2A221E'),
      roughness: 0.32,
      metalness: 0.05,
      clearcoat: 0.45,
      wireframe,
    });
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.118, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.65),
      hairMat
    );
    cap.scale.set(0.92, 1.15, 1.02);
    cap.position.set(0, 1.70, -0.006);
    root.add(cap);

    const bobShell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.125, 0.18, 28, 1, true, Math.PI * 0.25, Math.PI * 1.5),
      hairMat
    );
    bobShell.position.set(0, 1.62, -0.015);
    root.add(bobShell);
  }

  // 7. Hat
  const hats = findCat('hat');
  if (hats.length > 0) {
    const g = hats[0];
    const mat = makeFabricMat(g.color_hex, g.material);
    const isFedora = /礼帽|宽檐|fedora/i.test(g.name + g.sub_category);
    if (isFedora) {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.22, 0.012, 40), mat);
      brim.position.set(0, 1.79, 0.005);
      brim.rotation.x = -0.08;
      brim.castShadow = true;
      root.add(brim);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.112, 0.095, 32), mat);
      crown.position.set(0, 1.84, 0.0);
      crown.rotation.x = -0.08;
      root.add(crown);
    } else {
      const beret = new THREE.Mesh(new THREE.SphereGeometry(0.135, 32, 20), mat);
      beret.scale.set(1.06, 0.44, 1.06);
      beret.position.set(0.025, 1.80, -0.01);
      beret.rotation.z = -0.22;
      beret.castShadow = true;
      root.add(beret);
    }
  }

  // 8. Eyewear
  const eyewear = findCat('eyewear');
  if (eyewear.length > 0) {
    const g = eyewear[0];
    const isSun = /墨镜|太阳/i.test(g.name + g.sub_category);
    const frameMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(g.color_hex || '#1C1B1A'),
      metalness: isSun ? 0.3 : 0.85,
      roughness: 0.25,
      wireframe,
    });
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: isSun ? 0x161616 : 0xdde5ef,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: isSun ? 0.82 : 0.28,
      clearcoat: 1.0,
    });

    [-1, 1].forEach((side) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0038, 10, 24), frameMat);
      ring.position.set(side * 0.036, 1.70, 0.102);
      root.add(ring);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 24), lensMat);
      lens.position.set(side * 0.036, 1.70, 0.102);
      root.add(lens);
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.004, 0.004), frameMat);
    bridge.position.set(0, 1.703, 0.103);
    root.add(bridge);
  }

  // 9. Accessories (Gold Collar / Handbag)
  const accessories = findCat('accessory');
  accessories.forEach((g) => {
    const isBag = /包|tote|bag|手提/i.test(g.name + g.sub_category);
    const mat = makeFabricMat(g.color_hex, g.material);
    if (isBag) {
      const bagGroup = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.075), mat);
      body.castShadow = true;
      bagGroup.add(body);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.007, 10, 24, Math.PI), mat);
      handle.position.set(0, 0.075, 0);
      bagGroup.add(handle);
      bagGroup.position.set(shoulderR + 0.14, 0.78, 0.04);
      bagGroup.rotation.y = -0.25;
      root.add(bagGroup);
    } else {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.0085, 14, 36), mat);
      collar.rotation.x = Math.PI / 2 + 0.18;
      collar.position.set(0, 1.485, 0.01);
      root.add(collar);
    }
  });

  root.scale.set(1, hScale, 1);
  return root;
}

export const ThreeDPreview: React.FC<ThreeDPreviewProps> = ({
  profile,
  garments,
  lightingPreset,
  framing,
  model3dUrl,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [loadingGlb, setLoadingGlb] = useState(false);

  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  const rotTargetRef = useRef({ y: 0.35, x: 0.08, zoom: framing === 'half' ? 1.55 : 2.65 });

  useEffect(() => {
    rotTargetRef.current.zoom = framing === 'half' ? 1.55 : 2.65;
  }, [framing]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 480;
    const height = container.clientHeight || 640;

    const theme = STUDIO_LIGHT_THEMES[lightingPreset] || STUDIO_LIGHT_THEMES.gallery_soft;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme.bg);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0, framing === 'half' ? 1.38 : 1.02, rotTargetRef.current.zoom);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 3-Point Luxury Fashion Studio Lighting
    const hemi = new THREE.HemisphereLight(0xfffdf9, 0xd8d2c9, theme.ambInt);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(theme.keyColor, theme.keyInt);
    keyLight.position.set(2.4, 3.8, 3.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(theme.rimColor, theme.rimInt);
    rimLight.position.set(-2.6, 2.4, -2.2);
    scene.add(rimLight);

    // Architectural Studio Turntable Plinth
    const floorGeo = new THREE.CylinderGeometry(0.68, 0.72, 0.024, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xeae5dc,
      roughness: 0.62,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -0.012, 0);
    floor.receiveShadow = true;
    scene.add(floor);

    const ringGeo = new THREE.RingGeometry(0.62, 0.632, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xc2a882,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    scene.add(ring);

    const turntable = new THREE.Group();
    scene.add(turntable);

    // Build parametric mannequin or load real cloud GLB
    if (model3dUrl) {
      setLoadingGlb(true);
      const loader = new GLTFLoader();
      loader.load(
        model3dUrl,
        (gltf) => {
          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          box.getSize(size);
          const scale = 1.75 / Math.max(0.01, size.y);
          model.scale.setScalar(scale);
          const newBox = new THREE.Box3().setFromObject(model);
          const center = new THREE.Vector3();
          newBox.getCenter(center);
          model.position.x -= center.x;
          model.position.z -= center.z;
          model.position.y -= newBox.min.y;
          turntable.add(model);
          setLoadingGlb(false);
        },
        undefined,
        () => {
          setLoadingGlb(false);
          turntable.add(buildParametricAvatar(profile, garments, wireframe));
        }
      );
    } else {
      turntable.add(buildParametricAvatar(profile, garments, wireframe));
    }

    // Smooth pointer orbit + wheel zoom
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
      rotTargetRef.current.y += dx * 0.01;
      rotTargetRef.current.x = Math.max(-0.35, Math.min(0.45, rotTargetRef.current.x + dy * 0.006));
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
      rotTargetRef.current.zoom = Math.max(1.2, Math.min(3.8, rotTargetRef.current.zoom + e.deltaY * 0.002));
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const resizeObs = new ResizeObserver(() => {
      const nw = container.clientWidth || 480;
      const nh = container.clientHeight || 640;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    resizeObs.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (autoRotateRef.current && !dragging) {
        rotTargetRef.current.y += 0.0045;
      }
      turntable.rotation.y += (rotTargetRef.current.y - turntable.rotation.y) * 0.1;
      const targetCamY = framing === 'half' ? 1.38 : 1.02;
      const lookY = framing === 'half' ? 1.34 : 0.94;
      camera.position.y += (targetCamY + rotTargetRef.current.x * 0.6 - camera.position.y) * 0.08;
      camera.position.z += (rotTargetRef.current.zoom - camera.position.z) * 0.08;
      camera.lookAt(0, lookY, 0);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.dispose();
    };
  }, [profile, garments, lightingPreset, framing, wireframe, model3dUrl]);

  return (
    <div className="relative w-full h-full select-none">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top-left subtle 3D telemetry badge */}
      <div className="absolute top-3 left-3 glass-pill px-3 py-1.5 rounded-full flex items-center gap-2 text-[10px] tracking-[0.14em] uppercase text-stone-700 pointer-events-none">
        <Box className="w-3.5 h-3.5 text-champagne-dark" strokeWidth={1.4} />
        <span>{model3dUrl ? 'CLOUD GLB 3D' : 'ATELIER 3D TURNTABLES'}</span>
        <span className="text-stone-400">·</span>
        <span className="font-mono text-stone-900">
          {Math.round(profile.height_cm)}cm / {Math.round(profile.weight_kg)}kg
        </span>
      </div>

      {/* Bottom floating frosted glass 3D control bar */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 glass-pill px-2 py-1.5 rounded-full flex items-center gap-1">
        <button
          type="button"
          onClick={() => setAutoRotate((v) => !v)}
          className="px-2.5 py-1 rounded-full text-[11px] text-stone-700 hover:bg-white/80 inline-flex items-center gap-1 transition-colors"
        >
          {autoRotate ? <Pause className="w-3 h-3" strokeWidth={1.5} /> : <Play className="w-3 h-3" strokeWidth={1.5} />}
          {autoRotate ? '暂停旋转' : '自动展示'}
        </button>
        <span className="w-px h-3.5 bg-stone-900/12" />
        <button
          type="button"
          onClick={() => setWireframe((v) => !v)}
          className={`px-2.5 py-1 rounded-full text-[11px] inline-flex items-center gap-1 transition-colors ${
            wireframe ? 'bg-stone-900 text-ivory' : 'text-stone-700 hover:bg-white/80'
          }`}
        >
          <Eye className="w-3 h-3" strokeWidth={1.5} /> 线框结构
        </button>
        <span className="w-px h-3.5 bg-stone-900/12" />
        <button
          type="button"
          onClick={() => {
            rotTargetRef.current = { y: 0.35, x: 0.08, zoom: framing === 'half' ? 1.55 : 2.65 };
          }}
          className="px-2.5 py-1 rounded-full text-[11px] text-stone-700 hover:bg-white/80 inline-flex items-center gap-1 transition-colors"
        >
          <RotateCcw className="w-3 h-3" strokeWidth={1.5} /> 复位
        </button>
      </div>

      {loadingGlb && (
        <div className="absolute inset-0 bg-ivory/70 backdrop-blur-sm flex flex-col items-center justify-center gap-2">
          <Sparkles className="w-5 h-5 text-champagne-dark animate-pulse" strokeWidth={1.4} />
          <span className="text-xs text-stone-700">加载云端 3D 网格模型…</span>
        </div>
      )}
    </div>
  );
};

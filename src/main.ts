import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { renderCreditsHtml } from './credits';
import './styles.css';

export type PartId = 'wheel_fl' | 'wheel_fr' | 'wheel_rl' | 'wheel_rr' | 'nose_frontwing';
export type PartState = 'installed' | 'removed' | 'animating';

interface PartConfig {
  id: PartId;
  keyHint: string;
  label: string;
  mountName: string;
  way1Name: string;
  parkName: string;
}

interface PartAnim {
  waypoints: THREE.Vector3[];
  fromQuat: THREE.Quaternion;
  toQuat: THREE.Quaternion;
  targetState: 'installed' | 'removed';
  startTime: number;
  durationMs: number;
}

interface PartRecord {
  config: PartConfig;
  mount: THREE.Object3D;
  meshes: THREE.Mesh[];
  state: PartState;
  installedMatrix: THREE.Matrix4;
  installedPos: THREE.Vector3;
  installedQuat: THREE.Quaternion;
  way1Pos: THREE.Vector3;
  parkedPos: THREE.Vector3;
  parkedQuat: THREE.Quaternion;
  anim: PartAnim | null;
}

const PART_CONFIGS: PartConfig[] = [
  { id: 'wheel_fl', keyHint: '1', label: '左前轮（车手视角）', mountName: 'mount_wheel_fl', way1Name: 'way1_wheel_fl', parkName: 'park_wheel_fl' },
  { id: 'wheel_fr', keyHint: '2', label: '右前轮（车手视角）', mountName: 'mount_wheel_fr', way1Name: 'way1_wheel_fr', parkName: 'park_wheel_fr' },
  { id: 'wheel_rl', keyHint: '3', label: '左后轮（车手视角）', mountName: 'mount_wheel_rl', way1Name: 'way1_wheel_rl', parkName: 'park_wheel_rl' },
  { id: 'wheel_rr', keyHint: '4', label: '右后轮（车手视角）', mountName: 'mount_wheel_rr', way1Name: 'way1_wheel_rr', parkName: 'park_wheel_rr' },
  { id: 'nose_frontwing', keyHint: '5', label: '鼻锥与前翼总成', mountName: 'mount_nose_frontwing', way1Name: 'way1_nose_frontwing', parkName: 'park_nose_frontwing' },
];

// Three.js Y-up coords converted from Blender Z-up: (x = Bx, y = Bz, z = -By)
// Car nose faces +Z; driver's left is +X, driver's right (workbench side) is -X
interface CameraViewDef {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
}

function getCameraViewDef(viewKey: string): CameraViewDef {
  const mobile = window.innerWidth <= 768;
  const views: Record<string, CameraViewDef> = {
    // Derived from P05 Cam_Hero (8.9, 8.63, 14.24, fov 27°), shifted gently so desktop right HUD never clips plinth
    hero: mobile
      ? { pos: [9.8, 8.9, 14.8], target: [-0.35, -1.55, -0.15], fov: 44 }
      : { pos: [9.2, 8.75, 14.55], target: [0.65, 0.78, -0.45], fov: 28.5 },
    // Exact P05 Cam_Hero (for unobstructed comparison / clean showcase when HUD is collapsed)
    hero_exact: { pos: [8.9, 8.634, 14.241], target: [-0.43, 1.01, -0.70], fov: 27.0 },
    // Derived from P05 Cam_Entrance
    entrance: { pos: [0.56, 1.14, 6.12], target: [-0.20, 0.75, -0.50], fov: mobile ? 56 : 48 },
    // Derived from P05 Cam_Equipment
    equipment: { pos: [-1.05, 1.12, 4.35], target: [-3.45, 0.78, -0.05], fov: mobile ? 44 : 35 },
    // Orthographic-like overhead plan view
    top: { pos: [0.0, 14.5, 0.01], target: [0.45, 0.35, 0.0], fov: mobile ? 48 : 34 },
  };
  return views[viewKey] || views.hero;
}

const CORE_GLB_URL = './assets/rb22_garage_core.glb.gzipdata';
const CREW_GLB_URL = './assets/rb22_crew.glb';

// DOM Elements
const viewport = document.getElementById('viewport')!;
const statusPill = document.getElementById('status-pill')!;
const perfPill = document.getElementById('perf-pill')!;
const hudEl = document.getElementById('hud')!;
const hudToggleBtn = document.getElementById('hud-toggle') as HTMLButtonElement;
const partButtonsEl = document.getElementById('part-buttons')!;
const selNameEl = document.getElementById('sel-name')!;
const selStatusEl = document.getElementById('sel-status')!;
const btnToggle = document.getElementById('btn-toggle') as HTMLButtonElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
const btnRemoveAll = document.getElementById('btn-remove-all') as HTMLButtonElement;
const btnCrew = document.getElementById('btn-crew') as HTMLButtonElement;
const btnCredits = document.getElementById('btn-credits') as HTMLButtonElement;
const btnFallbackCredits = document.getElementById('btn-fallback-credits') as HTMLButtonElement;
const btnCreditsClose = document.getElementById('btn-credits-close') as HTMLButtonElement;
const creditsModal = document.getElementById('credits-modal')!;
const creditsBody = document.getElementById('credits-body')!;
const loadingOverlay = document.getElementById('loading-overlay')!;
const loaderTitle = document.getElementById('loader-title')!;
const loaderFill = document.getElementById('loader-fill')!;
const loaderText = document.getElementById('loader-text')!;
const btnRetry = document.getElementById('btn-retry') as HTMLButtonElement;
const fallbackView = document.getElementById('fallback-view')!;

// Populate Credits & Attribution page immediately (accessible in both 3D and fallback modes!)
creditsBody.innerHTML = renderCreditsHtml();

function openCredits(): void {
  creditsModal.hidden = false;
  btnCreditsClose.focus();
}

function closeCredits(): void {
  creditsModal.hidden = true;
}

btnCredits.addEventListener('click', openCredits);
btnFallbackCredits.addEventListener('click', openCredits);
btnCreditsClose.addEventListener('click', closeCredits);
creditsModal.addEventListener('click', (e) => {
  if (e.target === creditsModal) closeCredits();
});

function detectWebGLSupport(): boolean {
  const params = new URLSearchParams(window.location.search);
  if (params.get('fallback') === '1') return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

function showFallback(): void {
  loadingOverlay.classList.add('hidden');
  fallbackView.hidden = false;
  hudEl.style.display = 'none';
  hudToggleBtn.style.display = 'none';
  document.getElementById('top-bar')!.style.display = 'none';
  document.getElementById('top-actions')!.style.display = 'none';
}

if (!detectWebGLSupport()) {
  showFallback();
} else {
  boot3DExperience();
}

function boot3DExperience(): void {
  const tBoot = performance.now();
  const isMobile = window.matchMedia('(max-width: 768px)').matches;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
  } catch {
    showFallback();
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  viewport.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#b4b2ad');

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.68;

  const initView = getCameraViewDef('hero');
  const camera = new THREE.PerspectiveCamera(initView.fov, viewport.clientWidth / viewport.clientHeight, 0.05, 100);
  camera.position.set(...initView.pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 0.7;
  controls.maxDistance = 24;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.target.set(...initView.target);
  controls.update();

  // Balanced P05-matched studio lighting
  const hemi = new THREE.HemisphereLight(0xf3f6fc, 0x626975, 0.74);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.22);
  keyLight.position.set(4.8, 7.2, 4.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 26;
  keyLight.shadow.camera.left = -6.8;
  keyLight.shadow.camera.right = 6.8;
  keyLight.shadow.camera.top = 6.8;
  keyLight.shadow.camera.bottom = -6.8;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xd9e6ff, 0.56);
  fillLight.position.set(-4.6, 2.9, 3.8);
  scene.add(fillLight);

  const parts = new Map<PartId, PartRecord>();
  let coreRoot: THREE.Object3D | null = null;
  let crewRoot: THREE.Object3D | null = null;
  let crewHidden = false;
  let selectedPartId: PartId | null = null;
  let selectionBox: THREE.BoxHelper | null = null;
  const highlightedMaterials = new Map<THREE.MeshStandardMaterial, { color: THREE.Color; intensity: number }>();

  let camLerp: {
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    fromFov: number;
    toFov: number;
    startTime: number;
    durationMs: number;
  } | null = null;

  // Performance metrics
  const metrics = {
    coreBytes: 0,
    crewBytes: 0,
    coreTtiMs: 0,
    totalLoadMs: 0,
    fps: 0,
    drawCalls: 0,
    triangles: 0,
    textures: 0,
  };

  let downX = 0;
  let downY = 0;
  let pointerActive = false;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function isCrewNode(obj: THREE.Object3D | null): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur === crewRoot || cur.userData?.is_crew || cur.name === 'Crew_Root') return true;
      cur = cur.parent;
    }
    return false;
  }

  function resolvePartFromObject(obj: THREE.Object3D | null): PartId | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      const pid = cur.userData?.part_id as PartId | undefined;
      if (pid && parts.has(pid)) return pid;
      for (const [id, rec] of parts) {
        if (cur === rec.mount || cur.name === rec.config.mountName || cur.name === id) {
          return id;
        }
      }
      cur = cur.parent;
    }
    return null;
  }

  function clearSelectionVisual(): void {
    if (selectionBox) {
      scene.remove(selectionBox);
      selectionBox.dispose();
      selectionBox = null;
    }
    for (const [mat, orig] of highlightedMaterials) {
      mat.emissive.copy(orig.color);
      mat.emissiveIntensity = orig.intensity;
    }
    highlightedMaterials.clear();
  }

  function updateSelectionVisual(): void {
    clearSelectionVisual();
    if (!selectedPartId) return;
    const rec = parts.get(selectedPartId);
    if (!rec) return;

    selectionBox = new THREE.BoxHelper(rec.mount, 0xfbbf24);
    scene.add(selectionBox);

    for (const mesh of rec.meshes) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat instanceof THREE.MeshStandardMaterial && !highlightedMaterials.has(mat)) {
          highlightedMaterials.set(mat, {
            color: mat.emissive.clone(),
            intensity: mat.emissiveIntensity,
          });
          mat.emissive.setHex(0x523c08);
          mat.emissiveIntensity = 0.55;
        }
      }
    }
  }

  function stateLabel(st: PartState): string {
    if (st === 'installed') return '已安装';
    if (st === 'removed') return '已拆下';
    return '拆装中…';
  }

  function renderHud(): void {
    partButtonsEl.innerHTML = '';
    for (const cfg of PART_CONFIGS) {
      const rec = parts.get(cfg.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `part-item${selectedPartId === cfg.id ? ' selected' : ''}`;
      btn.dataset.partId = cfg.id;
      const st = rec?.state ?? 'installed';
      btn.innerHTML = `<span class="part-name-wrap"><span class="part-kbd">${cfg.keyHint}</span>${cfg.label}</span><span class="part-pill ${st}">${stateLabel(st)}</span>`;
      btn.addEventListener('click', () => selectPart(cfg.id));
      partButtonsEl.appendChild(btn);
    }

    if (!selectedPartId) {
      selNameEl.textContent = '未选中零件';
      selStatusEl.textContent = '点击四轮或鼻锥前翼，或按 1–5 选中';
      btnToggle.textContent = '拆下 / 装回';
      btnToggle.disabled = true;
      return;
    }

    const rec = parts.get(selectedPartId)!;
    selNameEl.textContent = rec.config.label;
    selStatusEl.textContent = `ID: ${rec.config.id} · 状态：${stateLabel(rec.state)}`;
    if (rec.state === 'animating') {
      btnToggle.textContent = '拆装中…';
      btnToggle.disabled = true;
    } else {
      btnToggle.textContent = rec.state === 'installed' ? '拆下' : '装回';
      btnToggle.disabled = false;
    }
  }

  function selectPart(id: PartId | null): void {
    selectedPartId = id;
    updateSelectionVisual();
    renderHud();
  }

  function easeInOutCubic(t: number): number {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function evalPolyline(points: THREE.Vector3[], t: number, out: THREE.Vector3): THREE.Vector3 {
    if (points.length === 2) return out.lerpVectors(points[0], points[1], t);
    const segLens: number[] = [];
    let total = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const len = points[i].distanceTo(points[i + 1]);
      segLens.push(len);
      total += len;
    }
    if (total < 1e-6) return out.copy(points[points.length - 1]);
    let d = t * total;
    for (let i = 0; i < segLens.length; i++) {
      if (d <= segLens[i] || i === segLens.length - 1) {
        const lt = segLens[i] > 1e-6 ? Math.min(1, d / segLens[i]) : 1;
        return out.lerpVectors(points[i], points[i + 1], lt);
      }
      d -= segLens[i];
    }
    return out.copy(points[points.length - 1]);
  }

  function triggerPartToggle(id: PartId, durationMs?: number): boolean {
    const rec = parts.get(id);
    if (!rec || rec.state === 'animating') return false;
    const targetState: 'installed' | 'removed' = rec.state === 'installed' ? 'removed' : 'installed';
    const waypoints =
      targetState === 'removed'
        ? [rec.installedPos.clone(), rec.way1Pos.clone(), rec.parkedPos.clone()]
        : [rec.parkedPos.clone(), rec.way1Pos.clone(), rec.installedPos.clone()];
    rec.anim = {
      waypoints,
      fromQuat: rec.mount.quaternion.clone(),
      toQuat: targetState === 'removed' ? rec.parkedQuat.clone() : rec.installedQuat.clone(),
      targetState,
      startTime: performance.now(),
      durationMs: durationMs ?? (id === 'nose_frontwing' ? 920 : 720),
    };
    rec.state = 'animating';
    renderHud();
    return true;
  }

  function snapPartToInstalled(rec: PartRecord): void {
    rec.anim = null;
    rec.mount.matrix.copy(rec.installedMatrix);
    rec.mount.matrix.decompose(rec.mount.position, rec.mount.quaternion, rec.mount.scale);
    rec.mount.updateMatrixWorld(true);
    rec.state = 'installed';
  }

  function resetAllParts(): void {
    for (const rec of parts.values()) snapPartToInstalled(rec);
    updateSelectionVisual();
    renderHud();
  }

  function removeAllParts(): void {
    for (const cfg of PART_CONFIGS) {
      const rec = parts.get(cfg.id);
      if (rec && rec.state === 'installed') triggerPartToggle(cfg.id);
    }
  }

  function setCrewVisible(visible: boolean): void {
    crewHidden = !visible;
    if (crewRoot) crewRoot.visible = visible;
    btnCrew.textContent = crewHidden ? '显示工位人员' : '隐藏人员查看结构';
    btnCrew.setAttribute('aria-pressed', String(crewHidden));
  }

  function setCameraView(viewKey: string, smooth = true): void {
    const v = getCameraViewDef(viewKey);
    const toPos = new THREE.Vector3(...v.pos);
    const toTarget = new THREE.Vector3(...v.target);
    if (!smooth) {
      camLerp = null;
      camera.fov = v.fov;
      camera.updateProjectionMatrix();
      camera.position.copy(toPos);
      controls.target.copy(toTarget);
      controls.update();
      return;
    }
    camLerp = {
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: controls.target.clone(),
      toTarget,
      fromFov: camera.fov,
      toFov: v.fov,
      startTime: performance.now(),
      durationMs: 420,
    };
  }

  // Cancel smooth camera lerp if user starts orbiting manually
  controls.addEventListener('start', () => {
    camLerp = null;
  });

  // Pointer click picking (drag > 8px => orbit only, never triggers part selection/disassembly)
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    downX = e.clientX;
    downY = e.clientY;
    pointerActive = true;
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!pointerActive || !coreRoot) return;
    pointerActive = false;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) return;

    const rect = renderer.domElement.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    // Intersect core garage + RB22 (crew excluded from selection, solid car/walls occlude parts behind)
    const hits = raycaster.intersectObject(coreRoot, true).filter((h) => h.object.visible && !isCrewNode(h.object));
    if (hits.length === 0) {
      selectPart(null);
      return;
    }
    selectPart(resolvePartFromObject(hits[0].object));
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (!creditsModal.hidden) {
      if (e.key === 'Escape') closeCredits();
      return;
    }
    const idx = Number(e.key) - 1;
    if (idx >= 0 && idx < PART_CONFIGS.length) {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      selectPart(PART_CONFIGS[idx].id);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      if (selectedPartId && !(document.activeElement instanceof HTMLButtonElement)) {
        e.preventDefault();
        triggerPartToggle(selectedPartId);
      }
      return;
    }
    if (e.key === 'r' || e.key === 'R') {
      resetAllParts();
      return;
    }
    if (e.key === 'v' || e.key === 'V') {
      setCameraView('hero');
      return;
    }
    if (e.key === 'h' || e.key === 'H') {
      setCrewVisible(crewHidden);
      return;
    }
    if (e.key === 'Escape') {
      selectPart(null);
    }
  });

  hudToggleBtn.addEventListener('click', () => {
    const collapsed = hudEl.classList.toggle('collapsed');
    hudToggleBtn.textContent = collapsed ? '展开面板' : '收起面板';
    hudToggleBtn.setAttribute('aria-expanded', String(!collapsed));
  });

  btnToggle.addEventListener('click', () => {
    if (selectedPartId) triggerPartToggle(selectedPartId);
  });
  btnReset.addEventListener('click', () => resetAllParts());
  btnRemoveAll.addEventListener('click', () => removeAllParts());
  btnCrew.addEventListener('click', () => setCrewVisible(crewHidden));

  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => {
    b.addEventListener('click', () => {
      const v = b.dataset.view;
      if (v) setCameraView(v);
    });
  });

  window.addEventListener('resize', () => {
    camera.aspect = viewport.clientWidth / viewport.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(viewport.clientWidth, viewport.clientHeight);
  });

  // Expose lightweight runtime controller for automated QA & U05 demo recording
  (window as unknown as Record<string, unknown>).__rb22 = {
    selectPart,
    triggerPartToggle,
    resetAllParts,
    removeAllParts,
    setCrewVisible,
    setCameraView,
    setCameraPose: (pos: [number, number, number], target: [number, number, number], fov?: number) => {
      camLerp = null;
      if (typeof fov === 'number') {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      camera.position.set(...pos);
      controls.target.set(...target);
      controls.update();
    },
    setUiVisible: (visible: boolean) => {
      const disp = visible ? '' : 'none';
      hudEl.style.display = disp;
      document.getElementById('top-bar')!.style.display = disp;
      document.getElementById('top-actions')!.style.display = disp;
    },
    getMetrics: () => ({ ...metrics }),
    getPartStates: () =>
      Object.fromEntries(Array.from(parts.entries()).map(([k, v]) => [k, v.state])),
    isReady: () => Boolean(coreRoot && crewRoot),
  };

  function tuneLoadedMaterials(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (!mat) continue;
        if ('transparent' in mat && mat.transparent) {
          mat.depthWrite = false;
          mat.polygonOffset = true;
          mat.polygonOffsetFactor = -1;
        }
        if (mat instanceof THREE.MeshStandardMaterial) {
          // Restore Blender procedural PBR shaders that glTF exports without procedural nodes
          if (mat.name.includes('Mat_P04_Floor_EpoxyConcrete')) {
            mat.color.set('#b4b8be');
            mat.roughness = 0.44;
            mat.metalness = 0.04;
            mat.envMapIntensity = 0.48;
          } else if (mat.name.includes('Mat_P04_Plinth_Concrete')) {
            mat.roughness = 0.72;
            mat.envMapIntensity = 0.40;
          } else if (mat.name.includes('Mat_P04_Wall_Navy')) {
            mat.color.set('#223552');
            mat.roughness = 0.54;
            mat.metalness = 0.10;
            mat.envMapIntensity = 0.72;
          } else if (mat.name.includes('Mat_P04_Door_Navy')) {
            mat.color.set('#1c2d46');
            mat.roughness = 0.46;
            mat.envMapIntensity = 0.65;
          } else if (mat.name.includes('Mat_P02_Countertop_Metal')) {
            mat.roughness = 0.24;
            mat.metalness = 0.88;
            mat.envMapIntensity = 1.0;
          } else if (mat.name.includes('redbull_paint')) {
            mat.roughness = 0.19;
            mat.metalness = 0.28;
            mat.envMapIntensity = 1.2;
          } else if (mat.name.includes('redbull_carbon')) {
            mat.roughness = 0.48;
            mat.envMapIntensity = 0.85;
          }
        }
      }
    });
  }

  const loader = new GLTFLoader();
  let failOnceUsed = false;

  async function fetchGunzippedGlb(
    url: string,
    onProgress: (loaded: number, total: number) => void
  ): Promise<ArrayBuffer> {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('DecompressionStream is not supported in this browser');
    }
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    const total = Number(res.headers.get('content-length') || 0);
    if (!res.body) {
      const raw = await res.arrayBuffer();
      onProgress(raw.byteLength, total || raw.byteLength);
      const decompressed = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Response(decompressed).arrayBuffer();
    }
    const reader = res.body.getReader();
    let loaded = 0;
    const trackedStream = new ReadableStream({
      async pull(controller) {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        loaded += value.byteLength;
        onProgress(loaded, total);
        controller.enqueue(value);
      },
      cancel(reason) {
        return reader.cancel(reason);
      },
    });
    const decompressed = trackedStream.pipeThrough(new DecompressionStream('gzip'));
    return new Response(decompressed).arrayBuffer();
  }

  function startLoad(): void {
    btnRetry.hidden = true;
    loadingOverlay.classList.remove('hidden');
    loaderTitle.textContent = '正在加载车房与 RB22 主体…';
    loaderFill.style.width = '0%';
    loaderText.textContent = '0%';
    statusPill.textContent = '加载核心场景中…';

    const params = new URLSearchParams(window.location.search);
    const shouldSimulateFail = params.get('failonce') === '1' && !failOnceUsed;
    const targetUrl = shouldSimulateFail ? './assets/__missing_retry_test__.glb.gzipdata' : CORE_GLB_URL;
    if (shouldSimulateFail) failOnceUsed = true;

    const handleCoreError = (err: unknown): void => {
      console.error('Core GLB load error:', err);
      loaderTitle.textContent = '模型加载失败';
      loaderText.textContent = '网络中断或资源读取异常，请点击下方按钮重试。';
      statusPill.textContent = '加载失败';
      btnRetry.hidden = false;
    };

    void fetchGunzippedGlb(targetUrl, (loaded, total) => {
      if (total > 0) {
        metrics.coreBytes = total;
        const pct = Math.min(100, Math.round((loaded / total) * 100));
        loaderFill.style.width = `${pct}%`;
        loaderText.textContent = `${pct}% · ${(loaded / (1024 * 1024)).toFixed(1)} / ${(total / (1024 * 1024)).toFixed(1)} MB`;
      } else if (loaded > 0) {
        metrics.coreBytes = loaded;
        loaderText.textContent = `${(loaded / (1024 * 1024)).toFixed(1)} MB`;
      }
    })
      .then((arrayBuffer) => {
        loader.parse(
          arrayBuffer,
          './assets/',
          (gltf) => {
            coreRoot = gltf.scene;
            tuneLoadedMaterials(coreRoot);
            scene.add(coreRoot);
            coreRoot.updateMatrixWorld(true);

            parts.clear();
            for (const cfg of PART_CONFIGS) {
              const mount = coreRoot.getObjectByName(cfg.mountName);
              const way1 = coreRoot.getObjectByName(cfg.way1Name);
              const park = coreRoot.getObjectByName(cfg.parkName);
              if (!mount || !way1 || !park) {
                console.error(`Missing mount/way1/park for ${cfg.id}`);
                continue;
              }
              mount.updateMatrix();
              const meshes: THREE.Mesh[] = [];
              mount.traverse((child) => {
                if ((child as THREE.Mesh).isMesh) {
                  const m = child as THREE.Mesh;
                  if (Array.isArray(m.material)) {
                    m.material = m.material.map((mm) => mm.clone());
                  } else if (m.material) {
                    m.material = m.material.clone();
                  }
                  meshes.push(m);
                }
              });
              parts.set(cfg.id, {
                config: cfg,
                mount,
                meshes,
                state: 'installed',
                installedMatrix: mount.matrix.clone(),
                installedPos: mount.position.clone(),
                installedQuat: mount.quaternion.clone(),
                way1Pos: way1.position.clone(),
                parkedPos: park.position.clone(),
                parkedQuat: park.quaternion.clone(),
                anim: null,
              });
            }

            metrics.coreTtiMs = Math.round(performance.now() - tBoot);
            renderHud();
            loadingOverlay.classList.add('hidden');
            statusPill.textContent = '车体可交互 · 正在载入工位人员…';

            // Stage 2 progressive load: crew + held wheel gun (non-blocking!)
            loader.load(
              CREW_GLB_URL,
              (crewGltf) => {
                crewRoot = crewGltf.scene.getObjectByName('Crew_Root') || crewGltf.scene;
                tuneLoadedMaterials(crewGltf.scene);
                crewRoot.visible = !crewHidden;
                scene.add(crewGltf.scene);
                metrics.totalLoadMs = Math.round(performance.now() - tBoot);
                statusPill.textContent = '整备就绪 · 5 零件 + 3 人员';
              },
              (evt) => {
                if (evt.total > 0) metrics.crewBytes = evt.total;
              },
              (err) => {
                console.warn('Crew progressive GLB failed:', err);
                statusPill.textContent = '车体就绪（人员加载失败）';
              }
            );
          },
          handleCoreError
        );
      })
      .catch(handleCoreError);
  }

  btnRetry.addEventListener('click', () => startLoad());
  startLoad();

  // Rolling FPS & renderer.info telemetry
  let fpsFrames = 0;
  let fpsLast = performance.now();
  const _tmpPos = new THREE.Vector3();

  function animate(now: number): void {
    requestAnimationFrame(animate);

    let dirty = false;
    for (const rec of parts.values()) {
      if (!rec.anim) continue;
      const raw = Math.min(1, (now - rec.anim.startTime) / rec.anim.durationMs);
      const k = easeInOutCubic(raw);
      evalPolyline(rec.anim.waypoints, k, _tmpPos);
      rec.mount.position.copy(_tmpPos);
      rec.mount.quaternion.slerpQuaternions(rec.anim.fromQuat, rec.anim.toQuat, k);
      rec.mount.updateMatrixWorld(true);
      dirty = true;
      if (raw >= 1) {
        const doneState = rec.anim.targetState;
        rec.anim = null;
        if (doneState === 'installed') {
          snapPartToInstalled(rec);
        } else {
          rec.mount.position.copy(rec.parkedPos);
          rec.mount.quaternion.copy(rec.parkedQuat);
          rec.mount.updateMatrixWorld(true);
          rec.state = 'removed';
        }
        renderHud();
      }
    }

    if (camLerp) {
      const raw = Math.min(1, (now - camLerp.startTime) / camLerp.durationMs);
      const k = easeInOutCubic(raw);
      camera.position.lerpVectors(camLerp.fromPos, camLerp.toPos, k);
      controls.target.lerpVectors(camLerp.fromTarget, camLerp.toTarget, k);
      camera.fov = THREE.MathUtils.lerp(camLerp.fromFov, camLerp.toFov, k);
      camera.updateProjectionMatrix();
      if (raw >= 1) camLerp = null;
    }

    if (dirty && selectionBox) selectionBox.update();
    controls.update();
    renderer.render(scene, camera);

    fpsFrames++;
    if (now - fpsLast >= 600) {
      metrics.fps = Math.round((fpsFrames * 1000) / (now - fpsLast));
      metrics.drawCalls = renderer.info.render.calls;
      metrics.triangles = renderer.info.render.triangles;
      metrics.textures = renderer.info.memory.textures;
      fpsFrames = 0;
      fpsLast = now;
      perfPill.hidden = false;
      perfPill.textContent = `${metrics.fps} FPS · ${metrics.drawCalls} DC · ${Math.round(metrics.triangles / 1000)}k tri · TTI ${metrics.coreTtiMs}ms`;
    }
  }
  requestAnimationFrame(animate);
}

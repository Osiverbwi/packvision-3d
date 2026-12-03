import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FoldingAnimationController } from '../../engines/reconstruction/FoldingAnimation';
import {
  buildPackagingBlueprint,
  type PackagingBlueprint,
} from '../../engines/reconstruction/GeometryBuilder';
import {
  applyHingeSystemProgress,
  createHingeSystem,
  type HingeSystemGraph,
} from '../../engines/reconstruction/HingeSystem';
import { createPackagingMaterialSet } from '../../engines/reconstruction/PackagingMaterial';
import type {
  ArtworkState,
  CameraPreset,
  DielineGeometry,
  PackagingConfig,
  PanelMappingResult,
  PanelSurfaceSide,
  StudioBackgroundPreset,
  StudioEnvironmentConfig,
  StudioLightingPreset,
} from '../../types/packaging';
import { PanelMesh } from './PanelMesh';

export type InspectionViewMode = 'exterior' | 'interior' | 'open' | 'closed';

export interface ThreeDSceneHandle {
  captureRender: (format: 'png' | 'jpg', scale?: number) => Promise<HTMLCanvasElement>;
  getModelRoot: () => THREE.Object3D | null;
  resetCamera: () => void;
  openPackaging: () => void;
  closePackaging: () => void;
  setInspectionView: (view: InspectionViewMode) => void;
}

interface ThreeDSceneProps {
  config: PackagingConfig;
  geometry: DielineGeometry;
  mappingResult?: PanelMappingResult | null;
  artwork?: ArtworkState | null;
  studio: StudioEnvironmentConfig;
  selectedPanelId?: string | null;
  selectedSurface?: PanelSurfaceSide;
  showInternalComponents?: boolean;
  isAnimatingFold?: boolean;
  onSelectPanel?: (panelId: string) => void;
  onAnimationProgress?: (progress: number) => void;
}

export const isSoftwareGl = (() => {
  if (typeof document === 'undefined') return true;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
})();

const BACKGROUND_HEX: Record<StudioBackgroundPreset, string> = {
  light_gray: '#E9EDF3',
  pure_white: '#FFFFFF',
  warm_ivory: '#F4F0E8',
  slate_dark: '#1E293B',
};

const LIGHTING_PRESETS: Record<
  StudioLightingPreset,
  {
    ambientRatio: number;
    hemiSky: string;
    hemiGround: string;
    hemiRatio: number;
    keyColor: string;
    keyPos: [number, number, number];
    keyRatio: number;
    rimColor: string;
    rimPos: [number, number, number];
    rimRatio: number;
  }
> = {
  studio_soft: {
    ambientRatio: 0.24,
    hemiSky: '#F8FAFC',
    hemiGround: '#CBD5E1',
    hemiRatio: 0.72,
    keyColor: '#FFF7ED',
    keyPos: [4.2, 6.5, 4.8],
    keyRatio: 1.45,
    rimColor: '#E0F2FE',
    rimPos: [-4.5, 3.8, -4.0],
    rimRatio: 0.65,
  },
  studio_crisp: {
    ambientRatio: 0.22,
    hemiSky: '#FFFFFF',
    hemiGround: '#DBEAFE',
    hemiRatio: 0.65,
    keyColor: '#FFFFFF',
    keyPos: [5.0, 7.2, 3.5],
    keyRatio: 1.72,
    rimColor: '#F1F5F9',
    rimPos: [-5.0, 4.2, -3.5],
    rimRatio: 0.85,
  },
  warm_editorial: {
    ambientRatio: 0.22,
    hemiSky: '#FEF3C7',
    hemiGround: '#D6D3D1',
    hemiRatio: 0.68,
    keyColor: '#FFEDD5',
    keyPos: [3.6, 5.5, 5.2],
    keyRatio: 1.55,
    rimColor: '#FEF9C3',
    rimPos: [-4.0, 3.5, -4.2],
    rimRatio: 0.55,
  },
  overhead_packshot: {
    ambientRatio: 0.3,
    hemiSky: '#FFFFFF',
    hemiGround: '#E2E8F0',
    hemiRatio: 0.82,
    keyColor: '#FFFFFF',
    keyPos: [0.8, 8.5, 1.4],
    keyRatio: 1.5,
    rimColor: '#E0F2FE',
    rimPos: [-2.5, 4.5, 4.0],
    rimRatio: 0.65,
  },
};

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.48
    );
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.34)');
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.12)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function positionCameraForPreset(
  preset: CameraPreset,
  camera: THREE.Camera,
  controls: OrbitControlsImpl,
  blueprint: PackagingBlueprint
) {
  controls.target.set(0, blueprint.centerY, 0);
  const dist = blueprint.boundingRadius * 2.15;
  if (preset === 'front') {
    camera.position.set(0, blueprint.centerY + dist * 0.12, dist * 1.18);
  } else if (preset === 'top') {
    camera.position.set(0.01, dist * 1.32, 0.08);
  } else if (preset === 'side_45') {
    camera.position.set(-dist * 0.92, dist * 0.48, dist * 0.85);
  } else {
    camera.position.set(dist * 0.78, dist * 0.62, dist * 0.95);
  }
  controls.update();
}

function positionCameraForInspectionView(
  view: InspectionViewMode,
  camera: THREE.Camera,
  controls: OrbitControlsImpl,
  blueprint: PackagingBlueprint
) {
  const dist = blueprint.boundingRadius * 2.15;
  if (view === 'interior') {
    controls.target.set(0, blueprint.centerY * 0.85, 0);
    camera.position.set(dist * 0.58, dist * 0.96, dist * 0.72);
  } else if (view === 'open') {
    controls.target.set(0, blueprint.centerY * 0.35, 0);
    camera.position.set(dist * 0.72, dist * 1.15, dist * 0.92);
  } else {
    controls.target.set(0, blueprint.centerY, 0);
    camera.position.set(dist * 0.78, dist * 0.62, dist * 0.95);
  }
  controls.update();
}

interface SceneContentProps {
  config: PackagingConfig;
  blueprint: PackagingBlueprint;
  hingeSystem: HingeSystemGraph;
  artwork?: ArtworkState | null;
  studio: StudioEnvironmentConfig;
  selectedPanelId?: string | null;
  selectedSurface?: PanelSurfaceSide;
  showInternalComponents?: boolean;
  isAnimatingFold?: boolean;
  onSelectPanel?: (panelId: string) => void;
  onAnimationProgress?: (progress: number) => void;
  animationController: FoldingAnimationController;
  bridgeRef: React.MutableRefObject<{
    captureRender: (format: 'png' | 'jpg', scale?: number) => Promise<HTMLCanvasElement>;
    getModelRoot: () => THREE.Object3D | null;
    resetCamera: () => void;
    setInspectionView: (view: InspectionViewMode) => void;
  } | null>;
}

function SceneContent({
  config,
  blueprint,
  hingeSystem,
  artwork,
  studio,
  selectedPanelId,
  selectedSurface = 'outside',
  showInternalComponents = true,
  isAnimatingFold = false,
  onSelectPanel,
  onAnimationProgress,
  animationController,
  bridgeRef,
}: SceneContentProps) {
  const { gl, scene, camera, invalidate } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const modelRootRef = useRef<THREE.Group | null>(null);
  const pivotMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const loopDirectionRef = useRef<-1 | 1>(1);
  const loopDwellRef = useRef<number>(0);
  const lastReportedAnimRef = useRef<number>(config.foldProgress);

  const registerPivot = useCallback((panelId: string, obj: THREE.Object3D | null) => {
    if (obj) {
      pivotMapRef.current.set(panelId, obj);
    } else {
      pivotMapRef.current.delete(panelId);
    }
  }, []);

  // Procedural RoomEnvironment reflections for realistic PBR finish differentiation
  useEffect(() => {
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmremGenerator.dispose();
    invalidate();
    return () => {
      if (scene.environment === envTex) {
        scene.environment = null;
      }
      envTex.dispose();
    };
  }, [gl, scene, invalidate]);

  const maxAnisotropy = useMemo(() => {
    try {
      return gl.capabilities.getMaxAnisotropy();
    } catch {
      return 1;
    }
  }, [gl]);

  const materialSet = useMemo(() => {
    return createPackagingMaterialSet({
      materialId: config.materialId,
      paperFinish: artwork?.paperFinish,
      insideColor: artwork?.insideColor,
      thicknessMm: config.thicknessMm,
      maxAnisotropy,
    });
  }, [
    config.materialId,
    config.thicknessMm,
    artwork?.paperFinish,
    artwork?.insideColor,
    maxAnisotropy,
  ]);

  useEffect(() => {
    invalidate();
    return () => {
      materialSet.dispose();
    };
  }, [materialSet, invalidate]);

  const contactShadowTex = useMemo(() => createContactShadowTexture(), []);
  useEffect(() => {
    return () => contactShadowTex.dispose();
  }, [contactShadowTex]);

  // Trigger smooth fold transition whenever config.foldProgress changes (unless ping-pong loop owns playback)
  useEffect(() => {
    if (isAnimatingFold) return;
    animationController.setTarget(config.foldProgress);
    invalidate();
  }, [config.foldProgress, isAnimatingFold, animationController, invalidate]);

  // Kick off ping-pong loop when isAnimatingFold is toggled on, and sync on stop
  useEffect(() => {
    if (isAnimatingFold) {
      const cur = animationController.getCurrentProgress();
      loopDirectionRef.current = cur >= 0.5 ? -1 : 1;
      loopDwellRef.current = 0;
      lastReportedAnimRef.current = cur;
      invalidate();
    } else {
      const cur = Number(animationController.getCurrentProgress().toFixed(2));
      if (Math.abs(cur - config.foldProgress) > 0.01) {
        onAnimationProgress?.(cur);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAnimatingFold]);

  // Apply initial/rebuilt blueprint hinge rotations immediately
  useEffect(() => {
    applyHingeSystemProgress(
      hingeSystem,
      pivotMapRef.current,
      animationController.getCurrentProgress()
    );
    if (!isSoftwareGl) {
      gl.compile(scene, camera);
    }
    invalidate();
  }, [blueprint, hingeSystem, camera, gl, scene, animationController, invalidate]);

  // Fit/reposition camera only when template, bounding dimensions, camera instance, or camera preset change
  const cameraFitKey = `${blueprint.templateId}:${blueprint.boundingRadius.toFixed(3)}:${blueprint.centerY.toFixed(3)}:${studio.cameraPreset}`;
  useEffect(() => {
    if (controlsRef.current) {
      positionCameraForPreset(studio.cameraPreset, camera, controlsRef.current, blueprint);
      invalidate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraFitKey, camera]);

  useEffect(() => {
    invalidate();
  }, [
    studio.backgroundPreset,
    studio.lightingPreset,
    studio.lightIntensity,
    studio.shadowOpacity,
    selectedPanelId,
    selectedSurface,
    showInternalComponents,
    artwork,
    invalidate,
  ]);

  // Frame-rate independent smooth fold animation loop (supports continuous open-close cycle)
  useFrame((_, delta) => {
    if (isAnimatingFold) {
      const clampedDelta = Math.min(0.05, Math.max(0.001, delta));
      if (loopDwellRef.current > 0) {
        loopDwellRef.current = Math.max(0, loopDwellRef.current - clampedDelta);
      } else {
        const speed = 0.42;
        let next =
          animationController.getCurrentProgress() +
          loopDirectionRef.current * speed * clampedDelta;
        if (next >= 1) {
          next = 1;
          loopDirectionRef.current = -1;
          loopDwellRef.current = 0.55;
        } else if (next <= 0) {
          next = 0;
          loopDirectionRef.current = 1;
          loopDwellRef.current = 0.55;
        }
        animationController.snapTo(next);
      }
      const cur = animationController.getCurrentProgress();
      applyHingeSystemProgress(hingeSystem, pivotMapRef.current, cur);
      if (onAnimationProgress && Math.abs(cur - lastReportedAnimRef.current) >= 0.02) {
        lastReportedAnimRef.current = cur;
        onAnimationProgress(Number(cur.toFixed(2)));
      }
      invalidate();
      return;
    }

    const res = animationController.step(delta);
    applyHingeSystemProgress(hingeSystem, pivotMapRef.current, res.progress);
    if (!res.settled) {
      invalidate();
    }
  });

  // Expose captureRender, getModelRoot, and resetCamera to parent ref
  useEffect(() => {
    bridgeRef.current = {
      captureRender: async (format, scale = 1) => {
        const size = new THREE.Vector2();
        gl.getSize(size);
        const origPixelRatio = gl.getPixelRatio();
        const targetW = Math.max(320, Math.round(size.x * scale));
        const targetH = Math.max(240, Math.round(size.y * scale));

        gl.setPixelRatio(1);
        gl.setSize(targetW, targetH, false);
        if (camera instanceof THREE.PerspectiveCamera) {
          camera.aspect = targetW / targetH;
          camera.updateProjectionMatrix();
        }
        gl.render(scene, camera);

        const outCanvas = document.createElement('canvas');
        outCanvas.width = targetW;
        outCanvas.height = targetH;
        const ctx = outCanvas.getContext('2d');
        if (ctx) {
          if (format === 'jpg') {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, targetW, targetH);
          }
          ctx.drawImage(gl.domElement, 0, 0, targetW, targetH);
        }

        gl.setPixelRatio(origPixelRatio);
        gl.setSize(size.x, size.y, false);
        if (camera instanceof THREE.PerspectiveCamera) {
          camera.aspect = size.x / Math.max(1, size.y);
          camera.updateProjectionMatrix();
        }
        invalidate();
        return outCanvas;
      },
      getModelRoot: () => modelRootRef.current,
      resetCamera: () => {
        if (controlsRef.current) {
          positionCameraForPreset(studio.cameraPreset, camera, controlsRef.current, blueprint);
          invalidate();
        }
      },
      setInspectionView: (view) => {
        if (controlsRef.current) {
          positionCameraForInspectionView(view, camera, controlsRef.current, blueprint);
          invalidate();
        }
      },
    };
  }, [bridgeRef, gl, scene, camera, studio.cameraPreset, blueprint, invalidate]);

  const bgHex = BACKGROUND_HEX[studio.backgroundPreset] ?? BACKGROUND_HEX.light_gray;
  const fogDensity = studio.backgroundPreset === 'pure_white' ? 0.015 : 0.03;
  const lightPreset = LIGHTING_PRESETS[studio.lightingPreset] ?? LIGHTING_PRESETS.studio_soft;
  const mul = Math.max(0.4, Math.min(2, studio.lightIntensity));
  const shadowScale = Math.max(0.8, blueprint.boundingRadius * 0.9) * 5.5;

  return (
    <>
      <color attach="background" args={[bgHex]} />
      <fogExp2 attach="fog" args={[bgHex, fogDensity]} />

      <OrbitControls
        ref={(inst) => {
          const prev = controlsRef.current;
          controlsRef.current = inst;
          if (inst && inst !== prev) {
            positionCameraForPreset(studio.cameraPreset, camera, inst, blueprint);
            invalidate();
          }
        }}
        makeDefault
        enableZoom
        enablePan
        enableRotate
        enableDamping={!isSoftwareGl}
        dampingFactor={0.08}
        minAzimuthAngle={-Infinity}
        maxAzimuthAngle={Infinity}
        minPolarAngle={0.05}
        maxPolarAngle={Math.PI * 0.92}
        minDistance={0.8}
        maxDistance={16}
      />

      {/* Studio 3-Point + Ambient Lighting Rig */}
      <ambientLight intensity={lightPreset.ambientRatio * mul} color="#FFFFFF" />
      <hemisphereLight
        args={[lightPreset.hemiSky, lightPreset.hemiGround, lightPreset.hemiRatio * mul]}
      />
      <directionalLight
        position={lightPreset.keyPos}
        color={lightPreset.keyColor}
        intensity={lightPreset.keyRatio * mul}
        castShadow={!isSoftwareGl}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
        shadow-camera-near={0.5}
        shadow-camera-far={20}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
      />
      <directionalLight
        position={lightPreset.rimPos}
        color={lightPreset.rimColor}
        intensity={lightPreset.rimRatio * mul}
      />

      {/* Ground Shadow Catcher & Soft Contact Shadow */}
      {!isSoftwareGl && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} receiveShadow>
          <planeGeometry args={[16, 16]} />
          <shadowMaterial transparent opacity={0.18 * Math.max(0, Math.min(1, studio.shadowOpacity))} />
        </mesh>
      )}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.004, 0]}>
        <planeGeometry args={[shadowScale, shadowScale]} />
        <meshBasicMaterial
          map={contactShadowTex}
          transparent
          depthWrite={false}
          opacity={Math.max(0, Math.min(1, studio.shadowOpacity))}
        />
      </mesh>

      {/* Hierarchical Packaging Model */}
      <group ref={modelRootRef} name="packvision-model-root">
        <PanelMesh
          node={blueprint.rootPanel}
          thicknessUnits={blueprint.thicknessUnits}
          materialId={config.materialId}
          materialSet={materialSet}
          artwork={artwork}
          cords={blueprint.cords}
          maxAnisotropy={maxAnisotropy}
          registerPivot={registerPivot}
          onTextureUpdated={() => invalidate()}
          selectedPanelId={selectedPanelId}
          selectedSurface={selectedSurface}
          showInternalComponents={showInternalComponents}
          onSelectPanel={onSelectPanel}
        />
      </group>
    </>
  );
}

/**
 * ThreeDScene: React Three Fiber 3D viewer integrating GeometryBuilder,
 * HingeSystem, FoldingAnimation, PackagingMaterial, and PanelMesh.
 */
export const ThreeDScene = forwardRef<ThreeDSceneHandle, ThreeDSceneProps>(function ThreeDScene(
  {
    config,
    geometry,
    mappingResult = null,
    artwork = null,
    studio,
    selectedPanelId = null,
    selectedSurface = 'outside',
    showInternalComponents = true,
    isAnimatingFold = false,
    onSelectPanel,
    onAnimationProgress,
  },
  ref
) {
  const animationController = useMemo(
    () => new FoldingAnimationController(config.foldProgress, 7.5),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const blueprint = useMemo(
    () => buildPackagingBlueprint(config, geometry, mappingResult),
    [
      config.sourceMode,
      config.templateId,
      config.materialId,
      config.thicknessMm,
      geometry,
      mappingResult,
    ]
  );

  const hingeSystem = useMemo(() => createHingeSystem(blueprint), [blueprint]);

  const bridgeRef = useRef<{
    captureRender: (format: 'png' | 'jpg', scale?: number) => Promise<HTMLCanvasElement>;
    getModelRoot: () => THREE.Object3D | null;
    resetCamera: () => void;
    setInspectionView: (view: InspectionViewMode) => void;
  } | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      captureRender: async (format, scale = 1) => {
        if (!bridgeRef.current) {
          throw new Error('Viewport 3D belum siap untuk dirender.');
        }
        return bridgeRef.current.captureRender(format, scale);
      },
      getModelRoot: () => bridgeRef.current?.getModelRoot() ?? null,
      resetCamera: () => bridgeRef.current?.resetCamera(),
      openPackaging: () => animationController.open(),
      closePackaging: () => animationController.close(),
      setInspectionView: (view) => bridgeRef.current?.setInspectionView(view),
    }),
    [animationController]
  );

  return (
    <Canvas
      shadows={!isSoftwareGl ? 'soft' : false}
      dpr={isSoftwareGl ? 1 : [1, 2]}
      frameloop="demand"
      camera={{ fov: 36, near: 0.05, far: 60, position: [4.2, 3.1, 4.8] }}
      gl={{
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.08,
      }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        canvas.addEventListener('webglcontextlost', (event) => {
          event.preventDefault();
        });
        canvas.addEventListener('webglcontextrestored', () => {
          gl.renderLists.dispose();
        });
      }}
      className="w-full h-full"
    >
      <SceneContent
        config={config}
        blueprint={blueprint}
        hingeSystem={hingeSystem}
        artwork={artwork}
        studio={studio}
        selectedPanelId={selectedPanelId}
        selectedSurface={selectedSurface}
        showInternalComponents={showInternalComponents}
        isAnimatingFold={isAnimatingFold}
        onSelectPanel={onSelectPanel}
        onAnimationProgress={onAnimationProgress}
        animationController={animationController}
        bridgeRef={bridgeRef}
      />
    </Canvas>
  );
});

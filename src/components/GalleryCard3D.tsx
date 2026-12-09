import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface GalleryCard3DProps {
  enabled: boolean;
  children: React.ReactNode;
  className?: string;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  varying vec2 vUv;

  uniform vec2 uPointer;     // Normalized pointer [0..1]
  uniform vec2 uTilt;        // Normalized tilt [-1..1]
  uniform float uIntensity;  // 0..1 hover envelope
  uniform float uAspect;     // width / height

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    if (uIntensity <= 0.002) {
      gl_FragColor = vec4(0.0);
      return;
    }

    vec2 uv = vUv;
    vec2 aspectDelta = (uv - uPointer) * vec2(uAspect, 1.0);
    float dist = length(aspectDelta);

    // 1. Overhead studio key spotlight tracking cursor
    float keySpot = exp(-dist * dist * 4.8) * 0.14;
    float tightCore = exp(-dist * dist * 16.0) * 0.08;

    // 2. Anisotropic brushed clearcoat sheen band sweeping smoothly with tilt
    vec2 centered = uv - 0.5;
    float sweepCoord = dot(centered, normalize(vec2(0.76, -0.65)))
      - (uTilt.x * 0.36 - uTilt.y * 0.28);
    float primarySheen = exp(-pow(sweepCoord * 6.2, 2.0)) * 0.085;
    float secondarySheen = exp(-pow((sweepCoord - 0.26) * 11.5, 2.0)) * 0.032;

    // 3. Subtle Fresnel edge catchlight biased toward the raised edge
    float edgeX = min(uv.x, 1.0 - uv.x);
    float edgeY = min(uv.y, 1.0 - uv.y);
    float edgeMask = 1.0 - smoothstep(0.0, 0.055, min(edgeX, edgeY));
    vec2 edgeNormal = normalize(vec2(uv.x - 0.5, uv.y - 0.5) + vec2(0.0001));
    vec2 lightDir = normalize(vec2(uTilt.x, -uTilt.y) + vec2(0.0001));
    float edgeFacing = clamp(dot(edgeNormal, lightDir) * 0.5 + 0.5, 0.0, 1.0);
    float rimGlow = edgeMask * (0.09 + 0.16 * edgeFacing) * (0.35 + 0.65 * clamp(length(uTilt), 0.0, 1.0));

    // 4. Micro-grain anodized sheen texture
    float grain = (hash12(floor(uv * 240.0) + floor(uTilt * 24.0)) - 0.5) * 0.014;

    float luminance = (keySpot + tightCore + primarySheen + secondarySheen + rimGlow + grain) * uIntensity;
    luminance = clamp(luminance, 0.0, 0.42);

    // Cool-neutral museum gallery studio white with subtle platinum tint
    vec3 studioColor = mix(vec3(0.95, 0.96, 1.0), vec3(1.0, 0.99, 0.98), clamp(keySpot * 4.0, 0.0, 1.0));
    gl_FragColor = vec4(studioColor, luminance);
  }
`;

function detectReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface WebGlLayerHandle {
  render: (px: number, py: number, tx: number, ty: number, intensity: number) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
  isSoftwareGl: boolean;
}

function createWebGlSheenLayer(
  canvas: HTMLCanvasElement,
  width: number,
  height: number
): WebGlLayerHandle | null {
  try {
    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: 'default',
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });

    const gl = renderer.getContext();
    let isSoftwareGl = false;
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const unmasked = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : '';
      const vendor = String(gl.getParameter(gl.RENDERER) ?? '');
      isSoftwareGl = /swiftshader|llvmpipe|software|microsoft basic render|warp/i.test(
        `${unmasked} ${vendor}`
      );
    } catch {
      isSoftwareGl = false;
    }

    const safeW = Math.max(1, Math.round(width));
    const safeH = Math.max(1, Math.round(height));
    const maxDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(maxDpr);
    renderer.setSize(safeW, safeH, false);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geometry = new THREE.PlaneGeometry(2, 2);
    const uniforms = {
      uPointer: { value: new THREE.Vector2(0.5, 0.5) },
      uTilt: { value: new THREE.Vector2(0, 0) },
      uIntensity: { value: 0 },
      uAspect: { value: safeW / safeH },
    };
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });

    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    let contextLost = false;
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
    };
    const handleContextRestored = () => {
      contextLost = false;
      renderer.render(scene, camera);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    return {
      isSoftwareGl,
      render(px: number, py: number, tx: number, ty: number, intensity: number) {
        if (contextLost) return;
        uniforms.uPointer.value.set(px, 1 - py);
        uniforms.uTilt.value.set(tx, ty);
        uniforms.uIntensity.value = intensity;
        renderer.render(scene, camera);
      },
      resize(nextW: number, nextH: number) {
        if (contextLost) return;
        const w = Math.max(1, Math.round(nextW));
        const h = Math.max(1, Math.round(nextH));
        renderer.setSize(w, h, false);
        uniforms.uAspect.value = w / h;
      },
      dispose() {
        canvas.removeEventListener('webglcontextlost', handleContextLost);
        canvas.removeEventListener('webglcontextrestored', handleContextRestored);
        scene.remove(mesh);
        geometry.dispose();
        material.dispose();
        renderer.dispose();
      },
    };
  } catch {
    return null;
  }
}

export const GalleryCard3D: React.FC<GalleryCard3DProps> = ({
  enabled,
  children,
  className = '',
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const tiltRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackSheenRef = useRef<HTMLDivElement | null>(null);
  const webglRef = useRef<WebGlLayerHandle | null>(null);

  // Mount WebGL canvas lazily only while hovered or settling back to rest
  // so multi-device collections never hit browser WebGL context limits.
  const [canvasActive, setCanvasActive] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);

  const animRef = useRef<{
    rafId: number | null;
    lastTime: number;
    hovered: boolean;
    targetX: number; // -1..1
    targetY: number; // -1..1
    currentX: number;
    currentY: number;
    currentIntensity: number;
    targetIntensity: number;
    lastDrawAt: number;
  }>({
    rafId: null,
    lastTime: 0,
    hovered: false,
    targetX: 0,
    targetY: 0,
    currentX: 0,
    currentY: 0,
    currentIntensity: 0,
    targetIntensity: 0,
    lastDrawAt: 0,
  });

  // Reset cleanly whenever Gallery Mode turns off
  useEffect(() => {
    if (enabled) return;
    const state = animRef.current;
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    state.hovered = false;
    state.targetX = 0;
    state.targetY = 0;
    state.currentX = 0;
    state.currentY = 0;
    state.currentIntensity = 0;
    state.targetIntensity = 0;
    if (tiltRef.current) {
      tiltRef.current.style.transform = '';
      tiltRef.current.style.removeProperty('--gallery-px');
      tiltRef.current.style.removeProperty('--gallery-py');
    }
    setCanvasActive(false);
  }, [enabled]);

  // Lazily create & strictly dispose Three.js WebGL sheen layer
  useEffect(() => {
    if (!enabled || !canvasActive || webglFallback) return;
    const canvas = canvasRef.current;
    const outer = outerRef.current;
    if (!canvas || !outer) return;

    const rect = outer.getBoundingClientRect();
    const handle = createWebGlSheenLayer(canvas, rect.width || 320, rect.height || 400);
    if (!handle) {
      setWebglFallback(true);
      return;
    }
    webglRef.current = handle;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry || !webglRef.current) return;
            webglRef.current.resize(entry.contentRect.width, entry.contentRect.height);
          })
        : null;
    resizeObserver?.observe(outer);

    return () => {
      resizeObserver?.disconnect();
      handle.dispose();
      if (webglRef.current === handle) {
        webglRef.current = null;
      }
    };
  }, [enabled, canvasActive, webglFallback]);

  // Ensure RAF is canceled on unmount
  useEffect(() => {
    return () => {
      const state = animRef.current;
      if (state.rafId !== null) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
    };
  }, []);

  if (!enabled) {
    return <>{children}</>;
  }

  const startLoop = () => {
    const state = animRef.current;
    if (state.rafId !== null) return;
    state.lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min((now - state.lastTime) / 1000, 0.05);
      state.lastTime = now;

      const reduced = detectReducedMotion();
      const lambda = state.hovered ? 10.5 : 7.5;
      state.currentX = THREE.MathUtils.damp(state.currentX, state.targetX, lambda, dt);
      state.currentY = THREE.MathUtils.damp(state.currentY, state.targetY, lambda, dt);
      state.currentIntensity = THREE.MathUtils.damp(
        state.currentIntensity,
        state.targetIntensity,
        state.hovered ? 11.0 : 6.5,
        dt
      );

      const tiltEl = tiltRef.current;
      if (tiltEl) {
        if (reduced) {
          tiltEl.style.transform = '';
          tiltEl.style.setProperty('--gallery-px', '0px');
          tiltEl.style.setProperty('--gallery-py', '0px');
        } else {
          const maxTiltDeg = 9.5;
          const rotateY = state.currentX * maxTiltDeg;
          const rotateX = -state.currentY * maxTiltDeg;
          const scale = 1 + 0.018 * state.currentIntensity;
          tiltEl.style.transform = `perspective(960px) rotateX(${rotateX.toFixed(3)}deg) rotateY(${rotateY.toFixed(3)}deg) scale3d(${scale.toFixed(4)}, ${scale.toFixed(4)}, 1)`;
          // Subtle 3D parallax translation for inner mouse photo stage
          const parallaxX = (state.currentX * 8.5 * state.currentIntensity).toFixed(2);
          const parallaxY = (state.currentY * 8.5 * state.currentIntensity).toFixed(2);
          tiltEl.style.setProperty('--gallery-px', `${parallaxX}px`);
          tiltEl.style.setProperty('--gallery-py', `${parallaxY}px`);
        }
      }

      const px = THREE.MathUtils.clamp((state.currentX + 1) * 0.5, 0, 1);
      const py = THREE.MathUtils.clamp((state.currentY + 1) * 0.5, 0, 1);

      const webgl = webglRef.current;
      if (webgl) {
        const minIntervalMs = webgl.isSoftwareGl ? 33 : 0;
        if (now - state.lastDrawAt >= minIntervalMs) {
          webgl.render(px, py, state.currentX, state.currentY, state.currentIntensity);
          state.lastDrawAt = now;
        }
      } else if (fallbackSheenRef.current) {
        const op = Math.max(0, Math.min(1, state.currentIntensity));
        fallbackSheenRef.current.style.opacity = op.toFixed(3);
        fallbackSheenRef.current.style.background = `radial-gradient(circle at ${(px * 100).toFixed(1)}% ${(py * 100).toFixed(1)}%, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.04) 36%, transparent 68%)`;
      }

      const settled =
        !state.hovered &&
        Math.abs(state.currentX) < 0.002 &&
        Math.abs(state.currentY) < 0.002 &&
        state.currentIntensity < 0.004;

      if (settled) {
        state.currentX = 0;
        state.currentY = 0;
        state.currentIntensity = 0;
        state.rafId = null;
        if (tiltEl) {
          tiltEl.style.transform = '';
          tiltEl.style.setProperty('--gallery-px', '0px');
          tiltEl.style.setProperty('--gallery-py', '0px');
        }
        setCanvasActive(false);
        return;
      }

      state.rafId = requestAnimationFrame(step);
    };

    state.rafId = requestAnimationFrame(step);
  };

  const updatePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const outer = outerRef.current;
    if (!outer) return;
    const rect = outer.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    const ny = THREE.MathUtils.clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    animRef.current.targetX = nx;
    animRef.current.targetY = ny;
    animRef.current.targetIntensity = 1;
    animRef.current.hovered = true;
    if (!canvasActive) setCanvasActive(true);
    startLoop();
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    updatePointer(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    updatePointer(e);
  };

  const handlePointerLeave = () => {
    animRef.current.hovered = false;
    animRef.current.targetX = 0;
    animRef.current.targetY = 0;
    animRef.current.targetIntensity = 0;
    startLoop();
  };

  return (
    <div
      ref={outerRef}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative h-full ${className}`}
    >
      <div
        ref={tiltRef}
        className="relative h-full will-change-transform"
        style={{ transformStyle: 'preserve-3d' }}
      >
        {children}

        {/* Three.js WebGL Studio Specular & Rim Lighting Layer */}
        {canvasActive && !webglFallback && (
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-[1px] z-20 w-[calc(100%-2px)] h-[calc(100%-2px)]"
          />
        )}

        {/* Graceful Non-WebGL CSS Specular Fallback */}
        {webglFallback && (
          <div
            ref={fallbackSheenRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-[1px] z-20 opacity-0 transition-opacity duration-150"
          />
        )}
      </div>
    </div>
  );
};

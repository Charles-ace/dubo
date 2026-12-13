"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";

interface LiquidityField3DProps {
  className?: string;
}

export function LiquidityField3D({ className = "" }: LiquidityField3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglReady, setWebglReady] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer | null = null;
    let rafId = 0;

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    try {
      const width = Math.max(container.clientWidth, 320);
      const height = Math.max(container.clientHeight, 320);

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.setClearColor(0x000000, 0);

      container.innerHTML = "";
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.display = "block";
      renderer.domElement.setAttribute("aria-hidden", "true");
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
      camera.position.set(0, 0.25, 6.2);

      // Studio-grade 3-point lighting for Apple-like physical glass feel
      const ambient = new THREE.AmbientLight(0xffffff, 1.35);
      scene.add(ambient);

      const keyLight = new THREE.DirectionalLight(0xe6fff5, 2.2);
      keyLight.position.set(4, 5, 5);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.4);
      rimLight.position.set(-5, -2, 3);
      scene.add(rimLight);

      const accentLight = new THREE.PointLight(0x059669, 2.6, 14);
      accentLight.position.set(0, 1.2, 2.5);
      scene.add(accentLight);

      const root = new THREE.Group();
      scene.add(root);

      // Helper to build a frosted glass prism + crisp hairline wireframe
      const createPrism = (
        geo: THREE.BufferGeometry,
        color: number,
        wireColor: number,
        pos: [number, number, number]
      ) => {
        geometries.push(geo);
        const mat = new THREE.MeshPhysicalMaterial({
          color,
          roughness: 0.14,
          metalness: 0.08,
          transmission: 0.55,
          transparent: true,
          opacity: 0.86,
          clearcoat: 1.0,
          clearcoatRoughness: 0.1,
          ior: 1.45,
        });
        materials.push(mat);

        const mesh = new THREE.Mesh(geo, mat);

        const edgesGeo = new THREE.EdgesGeometry(geo);
        geometries.push(edgesGeo);
        const edgesMat = new THREE.LineBasicMaterial({
          color: wireColor,
          transparent: true,
          opacity: 0.45,
        });
        materials.push(edgesMat);
        const wire = new THREE.LineSegments(edgesGeo, edgesMat);
        mesh.add(wire);

        mesh.position.set(pos[0], pos[1], pos[2]);
        return mesh;
      };

      // Central Emerald Liquidity Prism (primary DUBO vault / USDC buffer)
      const centerGeo = new THREE.OctahedronGeometry(1.12, 0);
      const centerPrism = createPrism(centerGeo, 0x10b981, 0x047857, [0, 0.15, 0]);
      root.add(centerPrism);

      // Left Slate-Teal Prism (Equities / NVDA + TSLA)
      const leftGeo = new THREE.IcosahedronGeometry(0.62, 0);
      const leftPrism = createPrism(leftGeo, 0x0f766e, 0x14b8a6, [-1.85, 0.55, -0.5]);
      root.add(leftPrism);

      // Right Warm-Gold Prism (Tokenized Gold)
      const rightGeo = new THREE.DodecahedronGeometry(0.58, 0);
      const rightPrism = createPrism(rightGeo, 0xd97706, 0xf59e0b, [1.85, -0.35, -0.3]);
      root.add(rightPrism);

      // Two concentric orbital depth rings
      const ring1Geo = new THREE.TorusGeometry(2.15, 0.012, 16, 120);
      geometries.push(ring1Geo);
      const ring1Mat = new THREE.MeshBasicMaterial({
        color: 0x059669,
        transparent: true,
        opacity: 0.28,
      });
      materials.push(ring1Mat);
      const ring1 = new THREE.Mesh(ring1Geo, ring1Mat);
      ring1.rotation.set(Math.PI * 0.42, 0.2, 0);
      root.add(ring1);

      const ring2Geo = new THREE.TorusGeometry(2.65, 0.008, 12, 120);
      geometries.push(ring2Geo);
      const ring2Mat = new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0.12,
      });
      materials.push(ring2Mat);
      const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
      ring2.rotation.set(-Math.PI * 0.36, -0.25, 0.3);
      root.add(ring2);

      // Subtle floating liquidity particles
      const particleCount = 48;
      const positions = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount; i++) {
        const angle = (i / particleCount) * Math.PI * 2;
        const radius = 1.6 + (i % 5) * 0.32;
        positions[i * 3] = Math.cos(angle) * radius;
        positions[i * 3 + 1] = ((i % 7) - 3) * 0.38;
        positions[i * 3 + 2] = Math.sin(angle) * radius * 0.65;
      }
      const ptsGeo = new THREE.BufferGeometry();
      ptsGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geometries.push(ptsGeo);
      const ptsMat = new THREE.PointsMaterial({
        color: 0x059669,
        size: 0.045,
        transparent: true,
        opacity: 0.55,
      });
      materials.push(ptsMat);
      const points = new THREE.Points(ptsGeo, ptsMat);
      root.add(points);

      let targetX = 0;
      let targetY = 0;
      const onPointerMove = (e: PointerEvent) => {
        const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
        const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
        targetX = nx * 0.28;
        targetY = ny * 0.18;
      };
      window.addEventListener("pointermove", onPointerMove, { passive: true });

      const resizeObserver = new ResizeObserver((entries) => {
        if (!renderer) return;
        for (const entry of entries) {
          const w = Math.max(entry.contentRect.width, 280);
          const h = Math.max(entry.contentRect.height, 280);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      });
      resizeObserver.observe(container);

      const clock = new THREE.Clock();

      const renderFrame = () => {
        const t = clock.getElapsedTime();
        if (!reducedMotion) {
          centerPrism.rotation.y = t * 0.32;
          centerPrism.rotation.x = Math.sin(t * 0.45) * 0.18;
          centerPrism.position.y = 0.15 + Math.sin(t * 0.9) * 0.08;

          leftPrism.rotation.y = -t * 0.42;
          leftPrism.rotation.z = t * 0.22;
          leftPrism.position.y = 0.55 + Math.cos(t * 0.85) * 0.09;

          rightPrism.rotation.y = t * 0.36;
          rightPrism.rotation.x = -t * 0.25;
          rightPrism.position.y = -0.35 + Math.sin(t * 0.75 + 1.2) * 0.09;

          ring1.rotation.z = t * 0.08;
          ring2.rotation.z = -t * 0.06;
          points.rotation.y = t * 0.05;

          root.rotation.y += (targetX - root.rotation.y) * 0.05;
          root.rotation.x += (targetY - root.rotation.x) * 0.05;
        }
        renderer?.render(scene, camera);
        if (!reducedMotion) {
          rafId = window.requestAnimationFrame(renderFrame);
        }
      };

      renderFrame();

      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
        window.removeEventListener("pointermove", onPointerMove);
        resizeObserver.disconnect();
        geometries.forEach((g) => g.dispose());
        materials.forEach((m) => m.dispose());
        if (renderer) {
          renderer.dispose();
          if (renderer.domElement.parentNode === container) {
            container.removeChild(renderer.domElement);
          }
        }
      };
    } catch {
      setWebglReady(false);
    }
  }, []);

  return (
    <div
      ref={containerRef}
      className={className}
      aria-hidden="true"
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: 300,
        background: webglReady
          ? "transparent"
          : "radial-gradient(circle at 50% 45%, rgba(5, 150, 105, 0.16), transparent 65%)",
      }}
    />
  );
}

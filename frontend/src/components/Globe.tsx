import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Line, OrbitControls, Stars } from '@react-three/drei';
import { Suspense, useMemo, useRef } from 'react';
import * as THREE from 'three';

function spherePoint(lat: number, lon: number, radius: number) {
  const phi = (90 - lat) * Math.PI / 180;
  const theta = (lon + 180) * Math.PI / 180;
  return new THREE.Vector3(-radius * Math.sin(phi) * Math.cos(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.sin(theta));
}

function GlobeModel({ compact = false }: { compact?: boolean }) {
  const group = useRef<THREE.Group>(null);
  const pointsRef = useRef<THREE.Points>(null);
  const routePairs = useMemo(() => {
    const locations = [[51.17, 71.43], [43.24, 76.91], [51.50, -0.12], [40.71, -74.0], [35.68, 139.69], [25.20, 55.27], [48.86, 2.35], [55.75, 37.61]];
    return locations.map(([lat, lon]) => spherePoint(lat, lon, 1.52));
  }, []);
  const particlePositions = useMemo(() => {
    const values = new Float32Array(620 * 3);
    for (let i = 0; i < 620; i++) {
      const y = 1 - (i / 619) * 2;
      const radius = Math.sqrt(1 - y * y);
      const angle = Math.PI * (3 - Math.sqrt(5)) * i;
      values[i * 3] = Math.cos(angle) * radius * 1.505;
      values[i * 3 + 1] = y * 1.505;
      values[i * 3 + 2] = Math.sin(angle) * radius * 1.505;
    }
    return values;
  }, []);
  useFrame((_, delta) => {
    if (group.current) group.current.rotation.y += delta * (compact ? 0.055 : 0.075);
    if (pointsRef.current) pointsRef.current.rotation.y += delta * 0.075;
  });
  return <group ref={group}>
    <mesh>
      <sphereGeometry args={[1.48, 64, 64]} />
      <meshPhysicalMaterial color="#0a2341" roughness={0.42} metalness={0.24} transparent opacity={0.96} />
    </mesh>
    <mesh scale={1.012}>
      <sphereGeometry args={[1.48, 40, 40]} />
      <meshBasicMaterial color="#1c8cff" wireframe transparent opacity={0.075} />
    </mesh>
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[particlePositions, 3]} count={particlePositions.length / 3} />
      </bufferGeometry>
      <pointsMaterial color="#40d9ff" size={0.012} transparent opacity={0.68} sizeAttenuation />
    </points>
    {routePairs.map((point, i) => <mesh key={i} position={point.toArray()}>
      <sphereGeometry args={[0.035, 16, 16]} />
      <meshBasicMaterial color={i === 0 ? '#83f4ff' : '#268cff'} />
    </mesh>)}
    {[[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [0, 7], [1, 2], [2, 6], [3, 6], [4, 5]].map(([a, b], i) => {
      const mid = routePairs[a].clone().add(routePairs[b]).multiplyScalar(0.5).normalize().multiplyScalar(1.82);
      const curve = new THREE.QuadraticBezierCurve3(routePairs[a], mid, routePairs[b]);
      return <Line key={i} points={curve.getPoints(40)} color="#2eaeff" transparent opacity={0.52} lineWidth={1} />;
    })}
    <mesh>
      <sphereGeometry args={[1.54, 48, 48]} />
      <meshBasicMaterial color="#1e8bff" transparent opacity={0.045} side={THREE.BackSide} />
    </mesh>
  </group>;
}

export default function Globe({ compact = false }: { compact?: boolean }) {
  return <div className={`globe-canvas ${compact ? 'globe-compact' : ''}`}>
    <Canvas camera={{ position: [0, 0, compact ? 5.4 : 4.8], fov: 42 }} dpr={[1, 1.6]}>
      <color attach="background" args={['#08101f']} />
      <ambientLight intensity={1.1} />
      <pointLight position={[3, 2, 4]} intensity={2.4} color="#4acbff" />
      <pointLight position={[-3, -2, 2]} intensity={1.5} color="#2458ff" />
      <Suspense fallback={null}>
        <Stars radius={60} depth={35} count={compact ? 450 : 900} factor={2} fade speed={0.4} />
        <Float speed={0.8} rotationIntensity={0.06} floatIntensity={0.08}>
          <GlobeModel compact={compact} />
        </Float>
      </Suspense>
      <OrbitControls enablePan={false} enableZoom={false} autoRotate={false} minPolarAngle={Math.PI / 2.6} maxPolarAngle={Math.PI / 1.7} />
    </Canvas>
  </div>;
}

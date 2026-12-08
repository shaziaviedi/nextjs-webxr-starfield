"use client";

import { Canvas } from "@react-three/fiber";
import { createXRStore, XR } from "@react-three/xr";
import { FieldMotionProvider } from "./components/field/FieldMotionProvider";
import { FieldSystem } from "./components/field/FieldSystem";
import { GravitationalField } from "./components/field/GravitationalField";
import { FieldQualityProvider } from "./components/field/quality/FieldQualityProvider";
import { RepulsionTestControls } from "./components/field/RepulsionTestControls";
import { ExperienceProvider } from "./components/experience/ExperienceProvider";
import { ExperienceEntry } from "./components/experience/ExperienceEntry";
import { XRExperienceMenu } from "./components/experience/XRExperienceMenu";
import styles from "./components/experience/experience.module.css";
import { PlayerExperience } from "./components/player/PlayerExperience";
import { PlayerProvider } from "./components/player/PlayerProvider";
import { XRInteractionRuntime } from "./components/xr/XRInteractionRuntime";
import { MOTION_NODES } from "./data/fieldBodies";
import { XR_SESSION_OPTIONS } from "./data/xrSession";
import { installRenderDiagnostics } from "./simulation/renderDiagnostics";
import { SKYBOX } from "./data/skybox";
import { SpaceBackground } from "./components/environment/SpaceBackground";
import { DistantEnvironment } from "./components/environment/DistantEnvironment";

const emulate = process.env.NODE_ENV === 'development' && typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).get('xrEmulate') === '1';
const store = createXRStore({ ...XR_SESSION_OPTIONS, emulate: emulate ? { type: 'metaQuest3', inject: true, syntheticEnvironment: false } : false });

export default function Home() {
  return (
    <FieldQualityProvider>
      <PlayerProvider>
        <ExperienceProvider store={store}>
          <div className={styles.world}>
            <Canvas camera={{ position: [0, 1.6, 4] }} gl={{ antialias: true, powerPreference: 'high-performance' }}
              onCreated={({ gl }) => { if (process.env.NODE_ENV === 'development') installRenderDiagnostics(gl); }}
              fallback={<p>StarField requires WebGL 2. Try a browser with hardware graphics enabled.</p>}>
              <XR store={store}>
                <color attach="background" args={[SKYBOX.baseColor]} />
                <fog attach="fog" args={[SKYBOX.fogColor, SKYBOX.fogNear, SKYBOX.fogFar]} />
                <SpaceBackground />
                <DistantEnvironment />

                {/* dim on purpose, the bodies do most of the glowing. no shadows (too heavy for xr) */}
                <hemisphereLight args={["#5a6a9a", "#000000", 0.25]} />
                <directionalLight position={[-6, 10, 4]} intensity={0.35} color="#c8d4ff" />

                <FieldMotionProvider nodes={MOTION_NODES}>
                  <GravitationalField />
                  <FieldSystem />
                  <PlayerExperience />
                  <XRInteractionRuntime />
                  <XRExperienceMenu />
                </FieldMotionProvider>
              </XR>
            </Canvas>
            <RepulsionTestControls />
            <ExperienceEntry />
          </div>
        </ExperienceProvider>
      </PlayerProvider>
    </FieldQualityProvider>
  );
}

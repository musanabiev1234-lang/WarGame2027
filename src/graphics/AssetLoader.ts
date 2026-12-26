import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type ProceduralBuilder = () => THREE.Group;

/**
 * Единая точка загрузки моделей.
 * Позволяет в одну строчку подменить процедурный прототип на .glb через registerGLB().
 */
export class AssetLoader {
  private readonly gltfLoader = new GLTFLoader();
  private readonly glbRegistry = new Map<string, string>();
  private readonly cache = new Map<string, THREE.Group>();

  public registerGLB(assetId: string, url: string): void {
    this.glbRegistry.set(assetId, url);
  }

  public async loadModel(
    assetId: string,
    proceduralFallback: ProceduralBuilder
  ): Promise<THREE.Group> {
    const cached = this.cache.get(assetId);
    if (cached) {
      return cached.clone(true);
    }

    const glbUrl = this.glbRegistry.get(assetId);
    if (glbUrl) {
      try {
        const gltf = await this.gltfLoader.loadAsync(glbUrl);
        const root = new THREE.Group();
        root.add(gltf.scene);
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        this.cache.set(assetId, root);
        return root.clone(true);
      } catch {
        // Откатываемся на процедурную модель без падения сцены
      }
    }

    const built = proceduralFallback();
    this.cache.set(assetId, built);
    return built.clone(true);
  }

  public dispose(): void {
    this.cache.clear();
  }
}

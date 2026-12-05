// Dresses the ball in its panelled textures (made by assets-src/ball/make_ball.py).
import * as THREE from 'three';

export async function dressBall(ball: THREE.Mesh, renderer: THREE.WebGLRenderer): Promise<void> {
  const loader = new THREE.TextureLoader();
  const [map, normal, rough] = await Promise.all([
    loader.loadAsync('./ball/ball_albedo.jpg'),
    loader.loadAsync('./ball/ball_normal.webp'),
    loader.loadAsync('./ball/ball_rough.jpg'),
  ]);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, normal, rough]) {
    t.anisotropy = aniso;
    t.wrapS = THREE.RepeatWrapping;
  }
  const m = ball.material as THREE.MeshStandardMaterial;
  m.map = map;
  m.normalMap = normal;
  m.normalScale.set(1, 1);
  m.roughnessMap = rough;
  m.roughness = 1;
  m.metalness = 0;
  m.color.set('#ffffff');
  m.needsUpdate = true;
  // a finer sphere, so the silhouette stays round when the ball fills the screen
  const r = (ball.geometry as THREE.SphereGeometry).parameters?.radius;
  if (r) {
    ball.geometry.dispose();
    ball.geometry = new THREE.SphereGeometry(r, 64, 40);
  }
}

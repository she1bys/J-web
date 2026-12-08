import * as THREE from "three";

/**
 * A shaft of light in the dim air of the room, like evening light through a tall window: a wide,
 * soft tube with no hard edge (it thins out towards its sides), so faint it is only noticed where
 * it crosses the dark, brighter low down where it meets the table, and full of slowly drifting
 * dust (soft noise moving through it). Drawn added onto the picture, so it only ever brightens.
 */
export interface BeamShape {
  /** How much wider it is where it lands than where it starts (a lamp's cone spreads). */
  spread?: number;
  /** Heights (cm) where it fades in from nothing above (`fadeTop` → `fullTop`) and out again low down (`fullLow` → `fadeLow`). */
  fadeTop?: number; fullTop?: number; fullLow?: number; fadeLow?: number;
}

export function lightBeam(from: THREE.Vector3, to: THREE.Vector3, width: number, color = "#ffdcaa", strength = 0.065, shape: BeamShape = {}): THREE.Mesh {
  const { spread = 1.15, fadeTop = 330, fullTop = 160, fullLow = 70, fadeLow = 8 } = shape;
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(width, width * spread, len, 48, 1, true);
  geo.translate(0, -len / 2, 0); // starts at the origin and runs down -y
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) }, uStrength: { value: strength }, uLen: { value: len }, uTime: { value: 0 },
      uBand: { value: new THREE.Vector4(fadeTop, fullTop, fullLow, fadeLow) },
    },
    vertexShader: /* glsl */ `
      uniform float uLen;
      varying float vAlong;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vWorld;
      varying float vDist;
      void main() {
        vAlong = -position.y / uLen;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 mv = viewMatrix * world;
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uTime;
      uniform vec4 uBand;
      varying float vAlong;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vWorld;
      varying float vDist;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float noise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      void main() {
        // seen through its middle there is a lot of lit air, at its sides very little: no edge
        float face = pow(abs(dot(normalize(vN), normalize(vV))), 3.0);
        // nothing high up, growing lower down, then thinning away above the table so it never
        // shows an edge where it meets anything
        float along = smoothstep(uBand.x, uBand.y, vWorld.y) * smoothstep(uBand.w, uBand.z, vWorld.y);
        // drifting dust and haze
        vec3 q = vWorld * 0.035 + vec3(0.0, uTime * 0.05, uTime * 0.02);
        float haze = 0.55 + 0.65 * noise(q) + 0.3 * noise(q * 3.1 + 7.0);
        // close to the eye a shaft would fill the view: it fades out there
        float far = smoothstep(60.0, 190.0, vDist);
        float a = uStrength * face * along * haze * far;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(geo, mat);
  beam.position.copy(from);
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
  beam.renderOrder = 5;
  beam.name = "lightBeam";
  return beam;
}

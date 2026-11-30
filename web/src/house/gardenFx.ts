// Grass and pebbles for house models. A model asks for them by naming a surface: a mesh named "fx_grass…" grows grass
// blades, "fx_pebbles…" is strewn with stones. They cover only the upward-facing parts of that mesh, and keep clear of
// anything else lying or standing on it. The surface keeps its own material underneath.

import * as THREE from 'three'

export type GardenKind = 'grass' | 'pebbles'

const PREFIX: Record<GardenKind, string> = { grass: 'fx_grass', pebbles: 'fx_pebbles' }
/** Per square metre, and the most for a whole model, on a computer and on a phone. */
const AMOUNT = {
  grass: { desktop: { density: 900, max: 150_000 }, phone: { density: 250, max: 30_000 } },
  pebbles: { desktop: { density: 500, max: 40_000 }, phone: { density: 170, max: 10_000 } },
}
/** Something this far above a surface (metres) still counts as standing on it. */
const ABOVE = 0.25
const CELL = 0.5
const CHUNK = 3

type Triangle = [THREE.Vector3, THREE.Vector3, THREE.Vector3]
/** A face of something that is not the surface, with the height its whole object reaches. */
type Blocker = Triangle & { top?: number }

function kindOf(object: THREE.Object3D): GardenKind | null {
  // A mesh with several materials loads as a named group of meshes, so the parents' names count too.
  for (let o: THREE.Object3D | null = object; o; o = o.parent) {
    if (o.name.startsWith(PREFIX.grass)) return 'grass'
    if (o.name.startsWith(PREFIX.pebbles)) return 'pebbles'
  }
  return null
}

function eachTriangle(mesh: THREE.Mesh, visit: (t: Triangle) => void) {
  const position = mesh.geometry.getAttribute('position')
  if (!position) return
  const index = mesh.geometry.getIndex()
  const count = index ? index.count : position.count
  for (let i = 0; i + 2 < count; i += 3) {
    const t = [0, 1, 2].map((k) =>
      new THREE.Vector3().fromBufferAttribute(position as THREE.BufferAttribute, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld),
    ) as Triangle
    visit(t)
  }
}

/** The height of [t] straight above or below (x, z), or null when it does not cover that spot. */
function heightAt([a, b, c]: Triangle, x: number, z: number): number | null {
  const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z)
  if (Math.abs(d) < 1e-9) return null
  const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / d
  const v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / d
  if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) return null
  return u * a.y + v * b.y + (1 - u - v) * c.y
}

/** Triangles filed by the ground squares they cover. */
class Ground {
  private cells = new Map<string, Triangle[]>()

  add(t: Triangle) {
    const xs = t.map((p) => p.x)
    const zs = t.map((p) => p.z)
    for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++) {
      for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++) {
        const key = `${i},${j}`
        const list = this.cells.get(key)
        if (list) list.push(t)
        else this.cells.set(key, [t])
      }
    }
  }

  at(x: number, z: number): Triangle[] {
    return this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []
  }
}

function random(seed: number) {
  let s = seed >>> 0 || 1
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

interface Surface { triangles: Triangle[]; areas: number[]; ground: Ground; bounds: THREE.Box3 }

/** The upward-facing parts of every mesh asking for [kind]. */
function surfaceFor(meshes: THREE.Mesh[]): Surface {
  const surface: Surface = { triangles: [], areas: [], ground: new Ground(), bounds: new THREE.Box3() }
  const normal = new THREE.Vector3()
  const edge = new THREE.Vector3()
  for (const mesh of meshes) {
    eachTriangle(mesh, (t) => {
      normal.subVectors(t[1], t[0]).cross(edge.subVectors(t[2], t[0]))
      const doubled = normal.length()
      if (doubled < 1e-8 || normal.y / doubled < 0.7) return
      surface.triangles.push(t)
      surface.areas.push(doubled / 2)
      surface.ground.add(t)
      t.forEach((p) => surface.bounds.expandByPoint(p))
    })
  }
  return surface
}

/** Everything near [surface] that is not itself asking for effects. */
function obstacles(others: THREE.Mesh[], surface: Surface): Ground {
  const ground = new Ground()
  const reach = surface.bounds.clone()
  reach.min.y -= 0.005 // a base resting on the surface may round to just under it
  reach.max.y += ABOVE
  const box = new THREE.Box3()
  for (const mesh of others) {
    if (!box.setFromObject(mesh).intersectsBox(reach)) continue
    const top = box.max.y
    eachTriangle(mesh, (t: Blocker) => {
      box.setFromPoints(t)
      if (!box.intersectsBox(reach)) return
      t.top = top
      ground.add(t)
    })
  }
  return ground
}

/**
 * Does anything lie or stand on this spot of the surface? It must rise above the surface and have a face over the spot
 * that is level with it or just above: the underside of a shed counts, ground below and a roof overhead do not.
 */
function covered(blockers: Ground, x: number, y: number, z: number) {
  return blockers.at(x, z).some((t: Blocker) => {
    if (t.top! <= y + 0.002 || heightAt(t, x, z) == null) return false
    return Math.max(t[0].y, t[1].y, t[2].y) > y - 0.005 && Math.min(t[0].y, t[1].y, t[2].y) < y + ABOVE
  })
}

/** Random free spots on the surface, evenly by area. */
function* spots(surface: Surface, blockers: Ground, density: number, max: number, rnd: () => number) {
  const total = surface.areas.reduce((a, b) => a + b, 0)
  const per = Math.min(density, max / Math.max(total, 1e-6))
  for (let i = 0; i < surface.triangles.length; i++) {
    const [a, b, c] = surface.triangles[i]
    const want = Math.floor(surface.areas[i] * per + rnd())
    for (let n = 0; n < want; n++) {
      let u = rnd()
      let v = rnd()
      if (u + v > 1) [u, v] = [1 - u, 1 - v]
      const p = new THREE.Vector3().copy(a)
      p.x += (b.x - a.x) * u + (c.x - a.x) * v
      p.y += (b.y - a.y) * u + (c.y - a.y) * v
      p.z += (b.z - a.z) * u + (c.z - a.z) * v
      if (!covered(blockers, p.x, p.y, p.z)) yield p
    }
  }
}

/** The height of the surface at (x, z) near height [y], or null off its edge. */
function onSurface(surface: Surface, x: number, y: number, z: number): number | null {
  for (const t of surface.ground.at(x, z)) {
    const h = heightAt(t, x, z)
    if (h != null && Math.abs(h - y) < 0.1) return h
  }
  return null
}

interface Instance { matrix: THREE.Matrix4; at: THREE.Vector3; colour?: THREE.Color; blade?: number[] }

/** Instanced meshes in squares of [CHUNK] metres, each with its own bounds so those out of view are skipped. */
function chunked(group: THREE.Group, kind: GardenKind, base: THREE.BufferGeometry, material: THREE.Material, instances: Instance[]) {
  const chunks = new Map<string, Instance[]>()
  for (const i of instances) {
    const key = `${Math.floor(i.at.x / CHUNK)},${Math.floor(i.at.z / CHUNK)}`
    const list = chunks.get(key)
    if (list) list.push(i)
    else chunks.set(key, [i])
  }
  for (const list of chunks.values()) {
    const geometry = base.clone()
    if (list[0].blade) {
      geometry.setAttribute('aBlade', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((i) => i.blade!)), 4))
    }
    const mesh = new THREE.InstancedMesh(geometry, material, list.length)
    list.forEach((instance, n) => {
      mesh.setMatrixAt(n, instance.matrix)
      if (instance.colour) mesh.setColorAt(n, instance.colour)
    })
    // three culls an instanced mesh by its geometry's bounds, so these must cover every instance.
    const sphere = new THREE.Box3().setFromPoints(list.map((i) => i.at)).getBoundingSphere(new THREE.Sphere())
    sphere.radius += 0.3
    geometry.boundingSphere = sphere
    mesh.receiveShadow = true
    mesh.userData.kind = kind
    group.add(mesh)
  }
}

/** A blade of three segments tapering to a point: height 1, width 1 at the base, normals up for soft lawn shading. */
function bladeGeometry() {
  const position = [-0.5, 0, 0, 0.5, 0, 0, -0.35, 1 / 3, 0, 0.35, 1 / 3, 0, -0.19, 2 / 3, 0, 0.19, 2 / 3, 0, 0, 1, 0]
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 7 }, () => [0, 1, 0]).flat(), 3))
  geometry.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6])
  return geometry
}

/** Each blade leans its own way and sways in a gentle wind; dark at the root, light at the tip. */
function bladeMaterial(time: { value: number }) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader =
      'attribute vec4 aBlade; uniform float uTime; varying float vT; varying vec4 vBlade;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `vT = position.y; vBlade = aBlade;
        vec4 ip = instanceMatrix * vec4(transformed, 1.0);
        vec4 root = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float h = ip.y - root.y;
        float t2 = vT * vT;
        vec2 lean = aBlade.zw * h;
        float phase = dot(root.xz, vec2(0.83, 0.47));
        float gust = sin(uTime * 0.55 + root.x * 0.21 + root.z * 0.13) * 0.5 + 0.5;
        float wind = (sin(uTime * 2.1 + phase + aBlade.x * 6.283) * 0.55 + 0.45) * (0.35 + 0.65 * gust);
        ip.xz += (lean + vec2(0.9, 0.35) * wind * 0.28 * h) * t2;
        ip.y -= (dot(lean, lean) + wind * wind * 0.04 * h * h) * t2 / max(h, 1e-3) * 0.5;
        vec4 mvPosition = modelViewMatrix * ip;
        gl_Position = projectionMatrix * mvPosition;`,
      )
    shader.fragmentShader =
      'varying float vT; varying vec4 vBlade;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 deep = vec3(0.10, 0.22, 0.045), fresh = vec3(0.30, 0.50, 0.11), dry = vec3(0.50, 0.46, 0.20);
        vec3 blade = mix(deep, fresh, vBlade.y);
        blade = mix(blade, dry, step(0.975, vBlade.x) * 0.8);
        diffuseColor.rgb = blade * mix(0.38, 1.12, vT);`,
      )
  }
  material.customProgramCacheKey = () => 'garden-grass'
  return material
}

/** Blades in small clumps around free spots, none off the surface or under anything. */
function grassInstances(surface: Surface, blockers: Ground, density: number, max: number, rnd: () => number) {
  const out: Instance[] = []
  const up = new THREE.Vector3(0, 1, 0)
  const turn = new THREE.Quaternion()
  const CLUMP = 8
  for (const centre of spots(surface, blockers, density / CLUMP, max / CLUMP, rnd)) {
    const radius = 0.012 + rnd() * 0.03
    const tone = rnd()
    const height = 0.05 + rnd() * 0.06
    for (let n = 0; n < CLUMP; n++) {
      const angle = rnd() * 6.283
      const r = radius * Math.sqrt(rnd())
      const x = centre.x + Math.cos(angle) * r
      const z = centre.z + Math.sin(angle) * r
      const y = onSurface(surface, x, centre.y, z)
      if (y == null || covered(blockers, x, y, z)) continue
      const at = new THREE.Vector3(x, y, z)
      turn.setFromAxisAngle(up, rnd() * 6.283)
      const lean = rnd() * 6.283
      const much = 0.15 + rnd() * 0.45
      out.push({
        at,
        matrix: new THREE.Matrix4().compose(at, turn, new THREE.Vector3(0.004 + rnd() * 0.004, height * (0.7 + rnd() * 0.6), 1)),
        blade: [rnd(), Math.min(1, Math.max(0, tone * 0.6 + rnd() * 0.5)), Math.cos(lean) * much, Math.sin(lean) * much],
      })
    }
  }
  return out
}

/** Weight, hue, saturation, lightness: a mix of grey-brown, plum, slate, tan, charcoal, rust, pink and cream stones. */
const STONES = [
  [0.24, 0.07, 0.17, 0.36], [0.17, 0.97, 0.14, 0.34], [0.15, 0.07, 0.05, 0.3], [0.12, 0.08, 0.26, 0.45],
  [0.1, 0.08, 0.06, 0.18], [0.08, 0.04, 0.42, 0.42], [0.08, 0.05, 0.12, 0.5], [0.06, 0.11, 0.07, 0.72],
]

/** Rounded stones 20-40 mm across, flattened, tilted at random and half sunk, each its own colour. */
function pebbleInstances(surface: Surface, blockers: Ground, density: number, max: number, rnd: () => number) {
  const out: Instance[] = []
  const turn = new THREE.Quaternion()
  for (const spot of spots(surface, blockers, density, max, rnd)) {
    const r = 0.009 + rnd() * rnd() * 0.012 + rnd() * 0.004
    const size = new THREE.Vector3(r * (1.05 + rnd() * 0.35), r * (0.45 + rnd() * 0.25), r * (0.85 + rnd() * 0.2))
    turn.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.5, rnd() * 6.283, (rnd() - 0.5) * 0.5))
    const at = spot.clone()
    at.y += size.y * (0.1 + rnd() * 0.35)
    let pick = rnd()
    const stone = STONES.find((s) => (pick -= s[0]) <= 0) ?? STONES[0]
    const colour = new THREE.Color().setHSL(stone[1] + (rnd() - 0.5) * 0.02, stone[2] * (0.8 + rnd() * 0.4), stone[3] * (0.8 + rnd() * 0.35)).convertSRGBToLinear()
    out.push({ at, colour, matrix: new THREE.Matrix4().compose(at, turn, size) })
  }
  return out
}

/**
 * Grass and pebbles for [model], as a group to add to the scene beside it. `userData` has how many blades (`grass`) and
 * stones (`pebbles`) there are, and `time`, the wind's clock in seconds.
 */
export function addGardenEffects(model: THREE.Object3D, { phone }: { phone: boolean }): THREE.Group {
  model.updateMatrixWorld(true)
  const asking: Record<GardenKind, THREE.Mesh[]> = { grass: [], pebbles: [] }
  const others: THREE.Mesh[] = []
  model.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return
    const kind = kindOf(o)
    if (kind) asking[kind].push(o as THREE.Mesh)
    // Copies of small parts (leaves, soil crumbs) are left out: their shared shape says nothing about where they are.
    else if (!(o as THREE.InstancedMesh).isInstancedMesh) others.push(o as THREE.Mesh)
  })
  const group = new THREE.Group()
  group.name = 'garden_effects'
  const time = { value: 0 }
  const amount = (kind: GardenKind) => AMOUNT[kind][phone ? 'phone' : 'desktop']
  let grass: Instance[] = []
  let pebbles: Instance[] = []
  if (asking.grass.length) {
    const surface = surfaceFor(asking.grass)
    grass = grassInstances(surface, obstacles(others, surface), amount('grass').density, amount('grass').max, random(7))
    if (grass.length) chunked(group, 'grass', bladeGeometry(), bladeMaterial(time), grass)
  }
  if (asking.pebbles.length) {
    const surface = surfaceFor(asking.pebbles)
    pebbles = pebbleInstances(surface, obstacles(others, surface), amount('pebbles').density, amount('pebbles').max, random(9))
    const stone = new THREE.IcosahedronGeometry(1, phone ? 0 : 1)
    if (pebbles.length) chunked(group, 'pebbles', stone, new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0 }), pebbles)
  }
  group.userData = { grass: grass.length, pebbles: pebbles.length, time }
  return group
}

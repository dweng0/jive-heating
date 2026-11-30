// Draws a house model with its garden effects. Drag to turn, pinch or scroll to zoom.

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { addGardenEffects } from './gardenFx'

/** What this browser says about its 3D support, for error messages and reports. */
export function webglSupport(): string {
  try {
    const canvas = document.createElement('canvas')
    const version = canvas.getContext('webgl2') ? 'WebGL2' : 'WebGL1'
    const gl = (version === 'WebGL2' ? canvas.getContext('webgl2') : canvas.getContext('webgl')) as WebGLRenderingContext | null
    if (!gl) return 'no WebGL'
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    const facts = `${version}, max texture ${gl.getParameter(gl.MAX_TEXTURE_SIZE)}, ${renderer}`
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return facts
  } catch {
    return 'no WebGL'
  }
}

const INSTANCING = 'EXT_mesh_gpu_instancing'

interface Parser {
  json: { nodes?: { extensions?: Record<string, { attributes: Record<string, number> }> }[] }
  getDependency(type: 'node' | 'accessor', index: number): Promise<unknown>
}

/**
 * Exporters save a part repeated many times, such as leaves, once with a list of places (EXT_mesh_gpu_instancing). This
 * three.js version's loader ignores the list and would draw one copy, so the copies are made here.
 */
async function drawCopies(parser: Parser) {
  for (const [index, node] of (parser.json.nodes ?? []).entries()) {
    const attributes = node.extensions?.[INSTANCING]?.attributes
    if (!attributes) continue
    const object = (await parser.getDependency('node', index)) as THREE.Object3D
    const read = async (name: string) =>
      name in attributes ? ((await parser.getDependency('accessor', attributes[name])) as THREE.BufferAttribute) : null
    const [moves, turns, sizes, colours] = await Promise.all(['TRANSLATION', 'ROTATION', 'SCALE', '_COLOR_0'].map(read))
    const count = (moves ?? turns ?? sizes)?.count ?? 0
    // A part with several materials loads as a group with a mesh for each.
    const meshes = ((object as THREE.Mesh).isMesh ? [object] : object.children.filter((c) => (c as THREE.Mesh).isMesh)) as THREE.Mesh[]
    for (const mesh of meshes) {
      const copies = new THREE.InstancedMesh(mesh.geometry, mesh.material, count)
      const matrix = new THREE.Matrix4()
      const at = new THREE.Vector3()
      const turn = new THREE.Quaternion()
      const size = new THREE.Vector3()
      for (let i = 0; i < count; i++) {
        at.set(0, 0, 0)
        turn.identity()
        size.set(1, 1, 1)
        if (moves) at.fromBufferAttribute(moves, i)
        if (turns) turn.set(turns.getX(i), turns.getY(i), turns.getZ(i), turns.getW(i))
        if (sizes) size.fromBufferAttribute(sizes, i)
        copies.setMatrixAt(i, matrix.compose(at, turn, size))
        if (colours) copies.setColorAt(i, new THREE.Color(colours.getX(i), colours.getY(i), colours.getZ(i)))
      }
      copies.name = mesh.name
      copies.position.copy(mesh.position)
      copies.quaternion.copy(mesh.quaternion)
      copies.scale.copy(mesh.scale)
      // three culls by one copy's bounds, which would hide the rest.
      copies.frustumCulled = false
      if (mesh.children.length) copies.add(...mesh.children)
      mesh.parent!.add(copies)
      mesh.parent!.remove(mesh)
    }
  }
}

export function parseGlb(data: ArrayBuffer): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    new GLTFLoader().parse(
      data,
      '',
      (gltf) => {
        const parser = (gltf as unknown as { parser: Parser }).parser
        drawCopies(parser).then(() => resolve(gltf.scene as unknown as THREE.Group), reject)
      },
      reject,
    )
  })
}

export interface Shown {
  grass: number
  pebbles: number
  /** Meshes drawn with a picture that loaded */
  textures: number
}

export interface Viewer {
  show(model: THREE.Object3D, phone: boolean): Shown
  setEffects(on: boolean): void
  dispose(): void
}

function release(object: THREE.Object3D) {
  object.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.geometry.dispose()
    for (const material of ([] as THREE.Material[]).concat(mesh.material)) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose()
      material.dispose()
    }
  })
}

/** Throws when this browser cannot draw 3D. [onLost] is called if the 3D picture is lost later. */
export function createViewer(host: HTMLElement, onLost: () => void): Viewer {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputEncoding = THREE.sRGBEncoding
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.touchAction = 'none'
  renderer.domElement.addEventListener('webglcontextlost', onLost)
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xbfd7ea)
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.maxPolarAngle = Math.PI / 2 - 0.02

  scene.add(new THREE.HemisphereLight(0xdfe8f2, 0x6b6052, 0.7))
  const sun = new THREE.DirectionalLight(0xfff2dd, 0.9)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0005
  scene.add(sun, sun.target)

  let model: THREE.Object3D | null = null
  let effects: THREE.Group | null = null
  let effectsOn = true

  const fit = () => {
    const width = host.clientWidth || 1
    const height = host.clientHeight || 1
    renderer.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  const watch = new ResizeObserver(fit)
  watch.observe(host)
  fit()

  const started = performance.now()
  renderer.setAnimationLoop(() => {
    if (effects) effects.userData.time.value = (performance.now() - started) / 1000
    controls.update()
    renderer.render(scene, camera)
  })

  return {
    show(next, phone) {
      for (const old of [model, effects]) {
        if (!old) continue
        scene.remove(old)
        release(old)
      }
      model = effects = null
      next.updateMatrixWorld(true)
      const bounds = new THREE.Box3().setFromObject(next)
      if (bounds.isEmpty()) throw new Error('the model has nothing in it to draw')
      let textures = 0
      next.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.castShadow = mesh.receiveShadow = true
        const materials = ([] as THREE.Material[]).concat(mesh.material) as THREE.MeshStandardMaterial[]
        if (materials.some((m) => (m.map?.image?.width ?? 0) > 0)) textures++
      })
      effects = addGardenEffects(next, { phone })
      effects.visible = effectsOn
      model = next
      scene.add(model, effects)

      const sphere = bounds.getBoundingSphere(new THREE.Sphere())
      const radius = Math.max(sphere.radius, 0.5)
      // Far enough back to hold the whole model, whichever way the screen is turned.
      const distance = (radius / Math.sin((camera.fov * Math.PI) / 360)) * Math.max(1, 1 / camera.aspect) * 0.82
      controls.target.copy(sphere.center)
      camera.position.copy(sphere.center).add(new THREE.Vector3(0.7, 0.75, 1).normalize().multiplyScalar(distance))
      camera.near = distance / 100
      camera.far = distance * 20
      camera.updateProjectionMatrix()
      controls.maxDistance = distance * 3
      sun.position.copy(sphere.center).add(new THREE.Vector3(0.6, 1, 0.5).multiplyScalar(radius * 2))
      sun.target.position.copy(sphere.center)
      Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 0.1, far: radius * 6 })
      sun.shadow.camera.updateProjectionMatrix()
      renderer.render(scene, camera)
      return { grass: effects.userData.grass, pebbles: effects.userData.pebbles, textures }
    },
    setEffects(on) {
      effectsOn = on
      if (effects) effects.visible = on
    },
    dispose() {
      renderer.domElement.removeEventListener('webglcontextlost', onLost)
      renderer.setAnimationLoop(null)
      watch.disconnect()
      controls.dispose()
      for (const old of [model, effects]) if (old) release(old)
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}

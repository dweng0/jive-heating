import { expect, test, type Page } from '@playwright/test'
import * as THREE from 'three'
import { addGardenEffects } from '../src/house/gardenFx'
import { genericHouse } from '../src/house/genericHouse'
import { parseGlb } from '../src/house/viewer'

// The House page. Placement of grass and pebbles is checked directly; the page runs against the real service, signed
// in with the service token, so uploads and the security policy are the real ones. It renders in software, so waits
// are long.

test.describe.configure({ timeout: 240_000, mode: 'serial' })
const slowExpect = expect.configure({ timeout: 90_000 })

const TOKEN = 'e2e-service-token'

/** A flat surface at height [y] covering the given rectangles [x0, z0, x1, z1]. */
function flat(name: string, rects: number[][], y = 0) {
  const pos: number[] = []
  for (const [x0, z0, x1, z1] of rects) pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial())
  mesh.name = name
  return mesh
}

function box(name: string, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), new THREE.MeshStandardMaterial())
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  mesh.name = name
  return mesh
}

/** Where each blade or stone sits. */
function places(effects: THREE.Group, kind: 'grass' | 'pebbles') {
  const out: THREE.Vector3[] = []
  const matrix = new THREE.Matrix4()
  for (const child of effects.children as THREE.InstancedMesh[]) {
    if (child.userData.kind !== kind) continue
    for (let i = 0; i < child.count; i++) {
      child.getMatrixAt(i, matrix)
      out.push(new THREE.Vector3().setFromMatrixPosition(matrix))
    }
  }
  return out
}

const within = (p: THREE.Vector3, [x0, z0, x1, z1]: number[], slack = 0.001) =>
  p.x >= x0 - slack && p.x <= x1 + slack && p.z >= z0 - slack && p.z <= z1 + slack

const L_SHAPE = [[0, 0, 4, 2], [0, 2, 2, 4]]

// BDD: A surface named for grass grows blades
test('grass covers an L-shaped surface and nothing outside it', () => {
  const root = new THREE.Group().add(flat('fx_grass_lawn', L_SHAPE, 0.3))
  const blades = places(addGardenEffects(root, { phone: false }), 'grass')
  expect(blades.length).toBeGreaterThan(5000)
  expect(blades.every((p) => L_SHAPE.some((r) => within(p, r)))).toBe(true)
  expect(blades.every((p) => Math.abs(p.y - 0.3) < 0.001)).toBe(true)
  for (const r of L_SHAPE) expect(blades.some((p) => within(p, r))).toBe(true)
})

// BDD: Nothing grows through things standing on a surface
test('nothing pokes through a path or a shed', () => {
  const path = [0, 0.9, 4, 1.3]
  const shed = [2.5, 0.1, 3.5, 0.7]
  const root = new THREE.Group().add(
    flat('fx_grass_lawn', [[0, 0, 4, 2]]),
    flat('fx_pebbles_bed', [[5, 0, 7, 2]]),
    box('path', path[0], path[1], path[2], path[3], 0, 0.03),
    box('shed', shed[0], shed[1], shed[2], shed[3], 0, 2),
    box('pot', 5.5, 0.5, 6.0, 1.0, 0, 0.4),
    box('ground_below', -1, -1, 8, 3, -0.3, -0.01),
    box('roof_above', -1, -1, 8, 3, 3, 3.2),
  )
  const effects = addGardenEffects(root, { phone: false })
  const blades = places(effects, 'grass')
  expect(blades.length).toBeGreaterThan(3000)
  expect(blades.some((p) => within(p, path, -0.001) || within(p, shed, -0.001))).toBe(false)
  const stones = places(effects, 'pebbles')
  expect(stones.length).toBeGreaterThan(500)
  expect(stones.some((p) => within(p, [5.5, 0.5, 6.0, 1.0], -0.001))).toBe(false)
})

// BDD: A surface named for pebbles is strewn with stones
test('pebbles in mixed colours lie only on their surface', () => {
  const effects = addGardenEffects(new THREE.Group().add(flat('fx_pebbles_drive', [[1, 1, 3, 4]])), { phone: false })
  const stones = places(effects, 'pebbles')
  expect(stones.length).toBeGreaterThan(1000)
  expect(stones.every((p) => within(p, [1, 1, 3, 4]) && p.y >= 0 && p.y < 0.03)).toBe(true)
  const colours = new Set<string>()
  for (const child of effects.children as THREE.InstancedMesh[]) {
    const c = child.instanceColor!.array as Float32Array
    for (let i = 0; i < c.length; i += 3) colours.add(`${c[i].toFixed(2)},${c[i + 1].toFixed(2)},${c[i + 2].toFixed(2)}`)
  }
  expect(colours.size).toBeGreaterThan(4)
})

// BDD: A model without named surfaces gets no garden effects
test('a model with no named surfaces is left alone', () => {
  const effects = addGardenEffects(new THREE.Group().add(flat('lawn', L_SHAPE)), { phone: false })
  expect(effects.children).toHaveLength(0)
  expect(effects.userData).toMatchObject({ grass: 0, pebbles: 0 })
})

test('the generic house asks for grass and pebbles, and phones get fewer', () => {
  const desktop = addGardenEffects(genericHouse(), { phone: false }).userData
  const phone = addGardenEffects(genericHouse(), { phone: true }).userData
  expect(desktop.grass).toBeGreaterThan(0)
  expect(desktop.pebbles).toBeGreaterThan(0)
  expect(phone.grass).toBeLessThan(desktop.grass / 2)
  expect(phone.pebbles).toBeLessThan(desktop.pebbles / 2)
})

/** A GLB with a textured grass square and a pebble square, as an export of a real model would have them. */
function sampleGlb(): Buffer {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const positions = new Float32Array([0, 0, 0, 0, 0, 3, 3, 0, 3, 0, 0, 0, 3, 0, 3, 3, 0, 0])
  const uv = new Float32Array([0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0])
  const parts = [Buffer.from(positions.buffer), Buffer.from(uv.buffer), png]
  const bin = Buffer.concat([...parts, Buffer.alloc((4 - (png.length % 4)) % 4)])
  const doc = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: parts[0].length },
      { buffer: 0, byteOffset: parts[0].length, byteLength: parts[1].length },
      { buffer: 0, byteOffset: parts[0].length + parts[1].length, byteLength: png.length },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 6, type: 'VEC3', min: [0, 0, 0], max: [3, 0, 3] },
      { bufferView: 1, componentType: 5126, count: 6, type: 'VEC2' },
    ],
    images: [{ bufferView: 2, mimeType: 'image/png' }],
    textures: [{ source: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }] }],
    nodes: [{ name: 'fx_grass_back', mesh: 0 }, { name: 'fx_pebbles_front', mesh: 0, translation: [4, 0, 0] }],
    scenes: [{ nodes: [0, 1] }],
    scene: 0,
  }
  let json = Buffer.from(JSON.stringify(doc))
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, ' ')])
  const head = (values: number[]) => Buffer.from(new Uint32Array(values).buffer)
  return Buffer.concat([head([0x46546c67, 2, 28 + json.length + bin.length, json.length, 0x4e4f534a]), json, head([bin.length, 0x004e4942]), bin])
}

// Part of "An admin uploads a GLB house model": exporters save repeated parts, such as leaves, once with a list of places.
test('every copy of a repeated part is drawn', async () => {
  const positions = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer)
  const places = Buffer.from(new Float32Array([0, 0, 0, 5, 0, 0, 0, 0, 7]).buffer)
  const bin = Buffer.concat([positions, places])
  let json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' },
    extensionsUsed: ['EXT_mesh_gpu_instancing'],
    extensionsRequired: ['EXT_mesh_gpu_instancing'],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 36 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ name: 'leaves', mesh: 0, translation: [0, 2, 0], extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 1 } } } }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  }))
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, ' ')])
  const head = (values: number[]) => Buffer.from(new Uint32Array(values).buffer)
  const glb = Buffer.concat([head([0x46546c67, 2, 28 + json.length + bin.length, json.length, 0x4e4f534a]), json, head([bin.length, 0x004e4942]), bin])
  const model = await parseGlb(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length) as ArrayBuffer)
  const found: THREE.InstancedMesh[] = []
  model.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh) found.push(o as THREE.InstancedMesh)
  })
  expect(found).toHaveLength(1)
  expect(found[0].count).toBe(3)
  expect(found[0].name).toBe('leaves')
  expect(found[0].position.y).toBe(2)
  const matrix = new THREE.Matrix4()
  found[0].getMatrixAt(2, matrix)
  expect(new THREE.Vector3().setFromMatrixPosition(matrix).toArray()).toEqual([0, 0, 7])
})

async function asAdmin(page: Page) {
  await page.setExtraHTTPHeaders({ Authorization: `Bearer ${TOKEN}` })
}

const stage = (page: Page) => page.getByTestId('house-stage')
const count = async (page: Page, name: string) => Number(await stage(page).getAttribute(name))
const choose = (page: Page, buffer: Buffer, name = 'home.glb') =>
  page.getByTestId('house-file').setInputFiles({ name, mimeType: 'model/gltf-binary', buffer })

// BDD: The House page shows the generic house until a model is uploaded
// BDD: An admin uploads a GLB house model
// BDD: An uploaded model gets the same garden effects as the generic house
// BDD: Removing the house model brings back the generic house
test('generic house, then an upload with its textures and garden effects, then removed', async ({ page, request }) => {
  await request.delete('/api/house-model', { headers: { Authorization: `Bearer ${TOKEN}` } })
  await asAdmin(page)
  const blocked: string[] = []
  page.on('console', (m) => {
    if (/Content Security Policy|Couldn't load texture/i.test(m.text())) blocked.push(m.text())
  })
  await page.goto('/')
  await page.getByRole('link', { name: 'House', exact: true }).first().click()
  await slowExpect(stage(page)).toHaveAttribute('data-model', 'generic')
  expect(await count(page, 'data-grass')).toBeGreaterThan(0)
  await slowExpect(page.getByText('Drag to turn · pinch or scroll to zoom')).toBeVisible()

  await choose(page, sampleGlb())
  await slowExpect(stage(page)).toHaveAttribute('data-model', 'uploaded')
  expect(await count(page, 'data-grass')).toBeGreaterThan(0)
  expect(await count(page, 'data-pebbles')).toBeGreaterThan(0)
  await slowExpect(stage(page)).toHaveAttribute('data-textures', '2') // CSP lets the packed picture load
  expect(blocked).toEqual([])

  await page.getByRole('button', { name: 'Remove model' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
  await slowExpect(stage(page)).toHaveAttribute('data-model', 'generic')
})

// BDD: Grass and pebbles are lighter on phones and can be turned off
test('the garden switch is remembered', async ({ page }) => {
  await asAdmin(page)
  await page.goto('/house')
  await slowExpect(stage(page)).toHaveAttribute('data-effects', 'on')
  await page.getByRole('switch', { name: 'Grass and pebbles' }).click()
  await slowExpect(stage(page)).toHaveAttribute('data-effects', 'off')
  await page.reload()
  await slowExpect(stage(page)).toHaveAttribute('data-effects', 'off')
})

// BDD: An uploaded model that cannot be drawn can be undone
// BDD: House faults name the stage reached
test('a model that cannot be drawn is reported and can be undone', async ({ page, request }) => {
  // Passes the service's checks, but needs a glTF extension the app does not have.
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, extensionsUsed: ['KHR_draco_mesh_compression'], extensionsRequired: ['KHR_draco_mesh_compression'] }).padEnd(160))
  const head = (values: number[]) => Buffer.from(new Uint32Array(values).buffer)
  const undrawable = Buffer.concat([head([0x46546c67, 2, 20 + json.length, json.length, 0x4e4f534a]), json])
  await asAdmin(page)
  const reports: Record<string, unknown>[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('/api/client-errors')) reports.push(r.postDataJSON())
  })
  await page.goto('/house')
  await slowExpect(stage(page)).toHaveAttribute('data-model', 'generic')
  await choose(page, undrawable)
  await slowExpect(page.getByRole('alert')).toContainText('cannot be shown')
  await slowExpect.poll(() => reports.some((r) => r.stage === 'reading' && r.fileSize === undrawable.length && !!r.uploadId && !!r.webgl)).toBe(true)
  await page.getByRole('button', { name: 'Use the generic house' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
  await slowExpect(stage(page)).toHaveAttribute('data-model', 'generic')
  const info = await (await request.get('/api/house-model', { headers: { Authorization: `Bearer ${TOKEN}` } })).json()
  expect(info.uploaded).toBe(false)
})

test('a refused upload shows the reason and the upload id', async ({ page }) => {
  await asAdmin(page)
  await page.goto('/house')
  await choose(page, Buffer.from('v 0 0 0\nv 1 0 0\nv 1 1 0\nf 1 2 3\n'), 'home.obj')
  await slowExpect(page.getByRole('alert')).toContainText('OBJ and other formats are not accepted')
  await slowExpect(page.getByRole('alert')).toContainText(/Upload id [a-z0-9]{8}/)
})

// BDD: Missing WebGL shows an explanation on House
test('without WebGL the page says why and the app still works', async ({ page }) => {
  await asAdmin(page)
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.includes('webgl') ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest)
    } as typeof real
  })
  await page.goto('/house')
  await slowExpect(page.getByRole('alert')).toContainText('cannot be shown')
  await slowExpect(page.getByRole('alert')).toContainText('WebGL')
  await page.getByRole('link', { name: 'Rooms' }).first().click()
  await slowExpect(page).toHaveURL(/\/$/)
})

// BDD: Uncaught browser faults land in the service log
// BDD: Undeliverable fault reports are dropped silently
test('uncaught errors are reported once, and an unreachable service is ignored', async ({ page }) => {
  await asAdmin(page)
  let sent = 0
  await page.route('**/api/client-errors', (route) => {
    sent++
    return route.abort()
  })
  await page.goto('/')
  await slowExpect(page.getByRole('link', { name: 'Rooms' }).first()).toBeVisible()
  const throwTwice = () => {
    for (let i = 0; i < 2; i++) setTimeout(() => { throw new Error('e2e boom') })
    void Promise.reject(new Error('e2e rejected'))
  }
  await page.evaluate(throwTwice)
  await slowExpect.poll(() => sent).toBe(2)
  await page.waitForTimeout(1500)
  expect(sent).toBe(2)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

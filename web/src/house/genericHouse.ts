// The house shown until someone uploads their own: a made-up home, in metres with y up. It is not a copy of anyone's
// house. Its lawn and drive ask for grass and pebbles the same way an uploaded model does.

import * as THREE from 'three'

// Colours are written as seen on screen; the renderer works in linear light.
const paint = (color: number, roughness = 0.85) =>
  new THREE.MeshStandardMaterial({ color: new THREE.Color(color).convertSRGBToLinear(), roughness, metalness: 0 })

export function genericHouse(): THREE.Group {
  const house = new THREE.Group()
  house.name = 'generic_house'
  const wall = paint(0xe8e2d4)
  const brick = paint(0xa4614a)
  const wood = paint(0x7a5a3c)
  const glass = paint(0x6f93ad, 0.15)
  const roofing = paint(0x555a63)

  function box(name: string, material: THREE.Material, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), material)
    mesh.name = name
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    house.add(mesh)
    return mesh
  }

  /** A flat piece of ground with the outline [corners] as [x, z] pairs. */
  function flat(name: string, material: THREE.Material, corners: [number, number][], y: number) {
    // The shape is drawn in x,-z and laid down, so it faces up.
    const shape = new THREE.Shape(corners.map(([x, z]) => new THREE.Vector2(x, -z)))
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material)
    mesh.name = name
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = y
    house.add(mesh)
  }

  box('ground', paint(0x9a958a, 1), -8, -7, 10, 8, -0.2, -0.02)
  flat('fx_grass_lawn', paint(0x486b2a, 1), [[-7, -6], [3, -6], [3, -3], [-3, -3], [-3, 7], [-7, 7]], 0)
  flat('fx_pebbles_drive', paint(0x8a7f74, 1), [[4.5, -1], [9, -1], [9, 7], [4.5, 7]], 0)
  box('path', paint(0x6b6a68), -7, 1.2, -2.5, 2, 0, 0.04)
  box('shed', wood, -6.2, -5.2, -4.4, -3.8, 0, 1.9)
  box('shed_roof', roofing, -6.35, -5.35, -4.25, -3.65, 1.9, 2.02)

  // Four rooms under one roof, with low inside walls so they can be seen from above.
  box('floor', paint(0xb9a183), -2.5, -2.5, 4.5, 3.5, 0, 0.05)
  box('wall_back', wall, -2.5, -2.5, 4.5, -2.3, 0.05, 2.45)
  box('wall_left', wall, -2.5, -2.3, -2.3, 3.5, 0.05, 2.45)
  box('wall_right', wall, 4.3, -2.3, 4.5, 3.5, 0.05, 2.45)
  box('wall_front_low', brick, -2.3, 3.3, 4.3, 3.5, 0.05, 0.9)
  box('wall_inside_long', wall, -2.3, 0.4, 4.3, 0.52, 0.05, 1.3)
  box('wall_inside_back', wall, 0.9, -2.3, 1.02, 0.4, 0.05, 1.3)
  box('wall_inside_front', wall, 1.7, 0.52, 1.82, 3.3, 0.05, 1.3)
  box('door_front', wood, 2.3, 3.5, 3.2, 3.56, 0.05, 0.9)
  for (const [x0, x1] of [[-1.7, -0.3], [2.2, 3.6]]) box('window_back', glass, x0, -2.54, x1, -2.5, 1, 1.9)
  for (const z of [-1.6, 1.4]) box('window_side', glass, -2.54, z, -2.5, z + 1.2, 1, 1.9)

  // The back half of the roof only, so the front rooms stay open to view.
  const slope = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.12, 3.5), roofing)
  slope.name = 'roof_back'
  slope.position.set(1, 3.1, -1.2)
  slope.rotation.x = -0.42
  house.add(slope)
  box('chimney', brick, 3.2, -1.9, 3.7, -1.4, 2.4, 3.9)

  house.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true
  })
  return house
}

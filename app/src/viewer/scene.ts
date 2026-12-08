import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Part } from '../lib/catalog'

// Kolory mają stałe znaczenie (DESIGN.md): pomarańczowy „do wymiany”, bursztynowy „komplet”.
const SELECTED = new THREE.Color('#FF4A1C')
const KIT = new THREE.Color('#E8A317')
const HOVER = new THREE.Color('#FFD24A')

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

type PartGroup = THREE.Group & { userData: { partId: string; spare: boolean; ex: THREE.Vector3; t: number } }

export type Paint = { selected: Set<string>; kit: Set<string>; hover: string | null }

export type SceneEvents = {
  /** Kliknięcie albo dotknięcie części zamiennej. */
  onPick: (partId: string) => void
  /** Wskaźnik myszy nad częścią zamienną albo poza nią. Współrzędne względem kontenera. */
  onHover: (partId: string | null, x: number, y: number) => void
}

/** Siatka z importu STEP: rozpakowuje wierzchołki i trójkąty zapisane w base64. */
function meshGeometry(s: Part['geometry'][number]): THREE.BufferGeometry {
  const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
  const quantized = new Uint16Array(bytes(s.v ?? '').buffer)
  const position = new Float32Array(quantized.length)
  for (let i = 0; i < quantized.length; i++) position[i] = (quantized[i] / 65535) * s.a[i % 3]
  const raw = bytes(s.i ?? '').buffer
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setIndex(new THREE.BufferAttribute(s.a[3] === 4 ? new Uint32Array(raw) : new Uint16Array(raw), 1))
  geometry.computeVertexNormals()
  return geometry
}

/** Bryły jednej części. Wspólne dla viewera i miniatury w katalogu. */
export function buildPart(part: Pick<Part, 'id' | 'spare' | 'explode' | 'geometry'>): PartGroup {
  const group = new THREE.Group() as PartGroup
  group.userData = { partId: part.id, spare: part.spare, ex: new THREE.Vector3(...part.explode), t: 0 }
  for (const s of part.geometry) {
    const geometry =
      s.t === 'box'
        ? new THREE.BoxGeometry(s.a[0], s.a[1], s.a[2])
        : s.t === 'cyl'
          ? new THREE.CylinderGeometry(s.a[0], s.a[1], s.a[2], s.a[3] ?? 28)
          : s.t === 'tor'
            ? new THREE.TorusGeometry(s.a[0], s.a[1], s.a[2] ?? 10, s.a[3] ?? 40)
            : s.t === 'mesh'
              ? meshGeometry(s)
              : new THREE.SphereGeometry(s.a[0], s.a[1] ?? 14, s.a[2] ?? 10)
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: s.c, roughness: 0.55, metalness: 0.12 }))
    mesh.position.set(s.p[0], s.p[1], s.p[2])
    if (s.q) mesh.quaternion.set(s.q[0], s.q[1], s.q[2], s.q[3])
    mesh.castShadow = mesh.receiveShadow = true
    mesh.userData = { partId: part.id, base: new THREE.Color(s.c) }
    group.add(mesh)
  }
  return group
}

/** Światło sceny: to samo w viewerze i na miniaturze. */
export function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9a8c, 2.4))
  const sun = new THREE.DirectionalLight(0xffffff, 2.8)
  sun.position.set(3, 6, 4)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 })
  sun.shadow.bias = -0.0005
  scene.add(sun)
  const fill = new THREE.DirectionalLight(0xffffff, 0.95)
  fill.position.set(-4, 2, -3)
  scene.add(fill)
}

/** Kadr kamery: model w ramce, patrzymy z przodu, z prawej i z góry. */
export function framing(box: THREE.Box3, camera: THREE.PerspectiveCamera) {
  const center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3()).length()
  const th = Math.tan((camera.fov * Math.PI) / 360)
  const dist = ((size * 1.35) / th) * 0.55 * Math.max(1, 1.05 / camera.aspect)
  return { center, position: center.clone().add(new THREE.Vector3(1, 0.62, 1.15).normalize().multiplyScalar(dist)) }
}

/** Scena modelu serwisowego: obrót, przybliżenie, rozsunięcie i wskazywanie części. */
export class ModelScene {
  private container: HTMLElement
  private events: SceneEvents
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(38, 1, 0.02, 100)
  private controls: OrbitControls
  private raycaster = new THREE.Raycaster()
  private root = new THREE.Group()
  private groups = new Map<string, PartGroup>()
  private ground: THREE.Mesh
  private grid: THREE.PolarGridHelper
  private exploded = false
  private paintState: Paint = { selected: new Set(), kit: new Set(), hover: null }
  private tween: { t0: number; ft: THREE.Vector3; fp: THREE.Vector3; tt: THREE.Vector3; tp: THREE.Vector3 } | null = null
  private frame = 0
  private observer: ResizeObserver
  private pendingFit = false
  private cleanup: (() => void)[] = []

  constructor(container: HTMLElement, events: SceneEvents) {
    this.container = container
    this.events = events
    // Rzuca wyjątek, gdy przeglądarka nie ma WebGL. Ekran pokazuje wtedy samą listę części.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    container.prepend(this.renderer.domElement)

    addLights(this.scene)

    this.ground = new THREE.Mesh(
      new THREE.CircleGeometry(3.6, 64),
      new THREE.MeshStandardMaterial({ color: '#7FA68A', transparent: true, opacity: 0.42, depthWrite: false, roughness: 1 }),
    )
    this.ground.rotation.x = -Math.PI / 2
    this.ground.receiveShadow = true
    this.scene.add(this.ground)
    this.grid = new THREE.PolarGridHelper(3.6, 16, 6, 64, 0x5b7a66, 0x5b7a66)
    const gridMaterial = this.grid.material as THREE.Material
    gridMaterial.transparent = true
    gridMaterial.opacity = 0.18
    this.grid.position.y = 0.002
    this.scene.add(this.grid)
    this.scene.add(this.root)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.09,
      minPolarAngle: 0,
      maxPolarAngle: Math.PI,
      screenSpacePanning: true,
    })

    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(container)
    this.resize()
    this.bindPointer()

    const loop = () => {
      this.frame = requestAnimationFrame(loop)
      this.step()
      this.controls.update()
      this.renderer.render(this.scene, this.camera)
    }
    loop()
  }

  /** Buduje model z brył zapisanych w bazie. */
  setModel(parts: Part[]) {
    for (const g of this.groups.values()) {
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose()
          ;(o.material as THREE.Material).dispose()
        }
      })
    }
    this.root.clear()
    this.groups.clear()
    this.exploded = false

    for (const part of parts) {
      const group = buildPart(part)
      this.root.add(group)
      this.groups.set(part.id, group)
    }

    this.root.updateMatrixWorld(true)
    const size = new THREE.Box3().setFromObject(this.root).getSize(new THREE.Vector3()).length()
    const k = Math.max(0.15, (size * 0.85) / 3.6)
    this.ground.scale.setScalar(k)
    this.grid.scale.setScalar(k)
    this.controls.minDistance = size * 0.15
    this.controls.maxDistance = size * 6
    this.fit(true)
    this.pendingFit = !this.container.clientWidth || !this.container.clientHeight
    this.paint(this.paintState)
  }

  setExplode(on: boolean) {
    if (this.exploded === on) return
    this.exploded = on
    this.fit(false)
  }

  /** Nadaje elementom kolory według zaznaczenia. */
  paint(state: Paint) {
    this.paintState = state
    for (const [id, group] of this.groups) {
      const selected = state.selected.has(id)
      const kit = !selected && state.kit.has(id)
      const hover = state.hover === id
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        const m = o.material as THREE.MeshStandardMaterial
        const base = o.userData.base as THREE.Color
        if (selected) {
          m.color.copy(SELECTED)
          m.emissive.copy(SELECTED).multiplyScalar(hover ? 0.55 : 0.3)
        } else if (kit) {
          m.color.copy(KIT)
          m.emissive.copy(KIT).multiplyScalar(0.22)
        } else if (hover) {
          m.color.copy(base).lerp(HOVER, 0.6)
          m.emissive.copy(HOVER).multiplyScalar(0.25)
        } else {
          m.color.copy(base)
          m.emissive.setRGB(0, 0, 0)
        }
      })
    }
  }

  /** Punkt na ekranie, w którym widać środek części. Służy testom ekranów. */
  screenPoint(partId: string): { x: number; y: number } | null {
    const group = this.groups.get(partId)
    if (!group) return null
    this.root.updateMatrixWorld(true)
    const c = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3()).project(this.camera)
    const r = this.renderer.domElement.getBoundingClientRect()
    return { x: r.left + ((c.x + 1) / 2) * r.width, y: r.top + ((1 - c.y) / 2) * r.height }
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
    for (const off of this.cleanup) off()
    this.controls.dispose()
    this.setModel([])
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private resize() {
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    if (this.pendingFit) {
      this.pendingFit = false
      this.fit(true)
    }
  }

  /** Ramka modelu w stanie złożonym albo rozsuniętym, bez czekania na animację. */
  private boundsAt(t: number) {
    for (const g of this.groups.values()) g.position.copy(g.userData.ex).multiplyScalar(t)
    this.root.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(this.root)
    for (const g of this.groups.values()) g.position.copy(g.userData.ex).multiplyScalar(g.userData.t)
    this.root.updateMatrixWorld(true)
    return box
  }

  private fit(instant: boolean) {
    if (!this.groups.size) return
    const { center, position: pos } = framing(this.boundsAt(this.exploded ? 1 : 0), this.camera)
    if (instant || reduceMotion()) {
      this.tween = null
      this.controls.target.copy(center)
      this.camera.position.copy(pos)
      this.controls.update()
      return
    }
    this.tween = {
      t0: performance.now(),
      ft: this.controls.target.clone(),
      fp: this.camera.position.clone(),
      tt: center,
      tp: pos,
    }
  }

  private step() {
    if (this.tween) {
      const k = Math.min(1, (performance.now() - this.tween.t0) / 550)
      const e = 1 - Math.pow(1 - k, 3)
      this.controls.target.lerpVectors(this.tween.ft, this.tween.tt, e)
      this.camera.position.lerpVectors(this.tween.fp, this.tween.tp, e)
      if (k >= 1) this.tween = null
    }
    const target = this.exploded ? 1 : 0
    const rate = reduceMotion() ? 1 : 0.12
    for (const g of this.groups.values()) {
      g.userData.t += (target - g.userData.t) * rate
      g.position.copy(g.userData.ex).multiplyScalar(g.userData.t)
    }
  }

  /** Część zamienna pod wskazanym punktem. Element, który nie jest częścią zamienną, zasłania to, co za nim. */
  private pick(clientX: number, clientY: number): string | null {
    const r = this.renderer.domElement.getBoundingClientRect()
    const point = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
    this.raycaster.setFromCamera(point, this.camera)
    const hit = this.raycaster.intersectObject(this.root, true).find((h) => h.object instanceof THREE.Mesh)
    if (!hit) return null
    const id = hit.object.userData.partId as string
    return this.groups.get(id)?.userData.spare ? id : null
  }

  private bindPointer() {
    const el = this.renderer.domElement
    let down: { x: number; y: number; button: number; touch: boolean } | null = null
    let raf = 0
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(type, fn)
      this.cleanup.push(() => el.removeEventListener(type, fn))
    }
    on('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, button: e.button, touch: e.pointerType !== 'mouse' }
    })
    on('pointerup', (e) => {
      if (!down) return
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
      // Palec przesuwa się bardziej niż mysz: dotyk, który kończy się do 14 px od początku, nadal jest wskazaniem.
      if (moved < (down.touch ? 14 : 6) && down.button === 0) {
        const id = this.pick(down.x, down.y)
        if (id) this.events.onPick(id)
      }
      down = null
    })
    on('pointercancel', () => {
      down = null
    })
    on('pointermove', (e) => {
      if (e.pointerType === 'touch' || raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        const id = down ? null : this.pick(e.clientX, e.clientY)
        const r = this.container.getBoundingClientRect()
        el.style.cursor = id ? 'pointer' : 'grab'
        this.events.onHover(id, e.clientX - r.left, e.clientY - r.top)
      })
    })
    on('pointerleave', () => this.events.onHover(null, 0, 0))
  }
}

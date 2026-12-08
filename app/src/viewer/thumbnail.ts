import * as THREE from 'three'
import type { Part } from '../lib/catalog'
import { addLights, buildPart, framing } from './scene'

/** Napis na grafikach z modeli (decyzja właściciela PartPark z 2026-12-08, EU AI Act). */
export const AI_LABEL = 'Wygenerowano przy pomocy AI'

/**
 * Miniatura produktu do katalogu: złożony model w tym samym kadrze co w viewerze, na jasnym tle sceny,
 * z napisem „Wygenerowano przy pomocy AI” w prawym dolnym rogu. Wynik: obraz WebP (albo JPEG) w adresie data:.
 */
export function renderThumbnail(parts: Pick<Part, 'id' | 'spare' | 'explode' | 'geometry'>[], width = 600, height = 400): string {
  const gl = document.createElement('canvas')
  gl.width = width
  gl.height = height
  const renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: true, alpha: true, preserveDrawingBuffer: true })
  const scene = new THREE.Scene()
  try {
    renderer.setPixelRatio(1)
    renderer.setSize(width, height, false)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    addLights(scene)
    const root = new THREE.Group()
    for (const part of parts) root.add(buildPart(part))
    scene.add(root)
    root.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(root)
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(3.6, 64),
      new THREE.MeshStandardMaterial({ color: '#7FA68A', transparent: true, opacity: 0.42, depthWrite: false, roughness: 1 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    ground.scale.setScalar(Math.max(0.15, (box.getSize(new THREE.Vector3()).length() * 0.85) / 3.6))
    scene.add(ground)
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.02, 100)
    const { center, position } = framing(box, camera)
    // Kadr viewera zostawia miejsce na rozsunięcie części; miniatura pokazuje model złożony, więc bliżej.
    camera.position.copy(center).add(position.sub(center).multiplyScalar(0.78))
    camera.lookAt(center)
    renderer.render(scene, camera)

    const out = document.createElement('canvas')
    out.width = width
    out.height = height
    const ctx = out.getContext('2d')
    if (!ctx) throw new Error('Brak kontekstu 2D.')
    const bg = ctx.createRadialGradient(width / 2, height * 0.35, 0, width / 2, height * 0.35, width * 0.75)
    bg.addColorStop(0, '#F7F9F5')
    bg.addColorStop(1, '#DCE3DA')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(gl, 0, 0)
    label(ctx, width, height)
    const webp = out.toDataURL('image/webp', 0.82)
    return webp.startsWith('data:image/webp') ? webp : out.toDataURL('image/jpeg', 0.85)
  } finally {
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      }
    })
    renderer.dispose()
    renderer.forceContextLoss()
  }
}

/** Napis o AI w prawym dolnym rogu: ciemny tekst na jasnej pigułce, czytelny także na ciemnym modelu. */
function label(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const size = Math.round(height * 0.055)
  ctx.font = `600 ${size}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`
  const pad = Math.round(size * 0.5)
  const w = ctx.measureText(AI_LABEL).width + pad * 2
  const h = size + pad * 1.2
  const x = width - w - Math.round(size * 0.6)
  const y = height - h - Math.round(size * 0.6)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.86)'
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, h / 2)
  ctx.fill()
  ctx.fillStyle = '#16211C'
  ctx.textBaseline = 'middle'
  ctx.fillText(AI_LABEL, x + pad, y + h / 2 + 1)
}

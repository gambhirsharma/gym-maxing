import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

// Demo splits, precomputed from data/exercises.json using the app's starter plan
// (src/plan.ts). 2 = primary mover, 1 = assisting.
const SPLITS = {
  Push: {
    regions: { chestUpper: 2, chestLower: 2, frontDelt: 2, sideDelt: 2, triceps: 2 },
    exercises: ['Incline Dumbbell Press', 'Flat Dumbbell Press', 'Pec Deck', 'Machine Shoulder Press', 'Lateral Raise', 'Triceps Extension Machine', 'Overhead Triceps Extension'],
  },
  Pull: {
    regions: { lats: 2, rhomboids: 2, traps: 2, rearDelt: 2, biceps: 2 },
    exercises: ['Lat Pulldown', 'Seated Row', 'One-arm Dumbbell Row', 'Reverse Pec Deck', 'Dumbbell Curl', 'EZ-bar Preacher Curl'],
  },
  Legs: {
    regions: { quads: 2, glutes: 2, hamstrings: 2, calves: 2, abs: 2, hipFlexors: 1 },
    exercises: ['45° Leg Press', 'Leg Extension', 'Lying Leg Curl', 'Seated Calf Raise', "Captain's Chair Leg Raise"],
  },
  Upper: {
    regions: { chestUpper: 2, chestLower: 2, lats: 2, traps: 2, rhomboids: 2, sideDelt: 2, biceps: 2, triceps: 2, frontDelt: 1 },
    exercises: ['Vertical Chest Press', 'Dual High Row', 'Cable Crossover', 'Chest-supported T-bar Row', 'Lateral Raise Machine', 'Incline Dumbbell Curl', 'Supported Triceps Machine'],
  },
  'Lower + Core': {
    regions: { quads: 2, glutes: 2, hamstrings: 2, calves: 2, abs: 2, obliques: 2 },
    exercises: ['Hack Squat', 'Seated Leg Press', 'Lying Leg Curl', 'Calf Press', 'Decline Crunch', 'Decline Oblique Crunch'],
  },
}

const LABEL = {
  chestUpper: 'Upper chest', chestLower: 'Mid/lower chest', frontDelt: 'Front delts', sideDelt: 'Side delts',
  rearDelt: 'Rear delts', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', traps: 'Traps',
  rhomboids: 'Mid back', lats: 'Lats', lowerBack: 'Lower back', rotatorCuff: 'Rotator cuff', abs: 'Abs',
  obliques: 'Obliques', hipFlexors: 'Hip flexors', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings',
  calves: 'Calves', serratus: 'Serratus', adductors: 'Adductors', shins: 'Shins', neck: 'Neck',
}

const C = {
  idle: new THREE.Color('#7b859c'), other: '#69728a', tendon: '#cfcabd', bone: '#e4decd',
  primary: new THREE.Color('#ef4444'), secondary: new THREE.Color('#f5a524'),
}

const canvas = document.getElementById('body')
const stage = canvas.parentElement
const tooltip = document.getElementById('tooltip')
const loader = document.getElementById('loader')
const daysEl = document.querySelector('.days')
const exList = document.getElementById('ex-list')
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

// --- scene ---------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.outputColorSpace = THREE.SRGBColorSpace

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50)
camera.position.set(0, 0.95, 2.75)

scene.add(new THREE.HemisphereLight('#dfe7ff', '#1a1d24', 1.1))
const key = new THREE.DirectionalLight('#ffffff', 1.7); key.position.set(2, 4, 3); scene.add(key)
const back = new THREE.DirectionalLight('#ffffff', 1.4); back.position.set(-2, 3, -3); scene.add(back)
const rim = new THREE.DirectionalLight('#9db4ff', 0.4); rim.position.set(-3, 1, 1); scene.add(rim)

// soft floor glow under the feet
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(0.4, 48),
  new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.08 }),
)
floor.rotation.x = -Math.PI / 2
scene.add(floor)

const controls = new OrbitControls(camera, canvas)
controls.target.set(0, 0.88, 0)
controls.enablePan = false
controls.enableZoom = false // keep page scroll working over the canvas
controls.enableDamping = true
controls.minPolarAngle = 0.5
controls.maxPolarAngle = Math.PI / 1.85
controls.autoRotate = !reduceMotion
controls.autoRotateSpeed = 1.4
controls.addEventListener('start', () => (controls.autoRotate = false))
controls.update()

function resize() {
  const { clientWidth: w, clientHeight: h } = stage
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}
new ResizeObserver(resize).observe(stage)
resize()

// --- model ---------------------------------------------------------------
const regionMats = new Map() // name -> material
const targets = new Map() // name -> { color, emissive, intensity }
const meshes = []

new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(
  'assets/model/body.glb',
  (gltf) => {
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return
      const name = o.name || o.parent?.name || 'other'
      o.name = name
      let mat = regionMats.get(name)
      if (!mat) {
        const base = name === 'bone' ? C.bone : name === 'tendon' ? C.tendon : name in LABEL ? C.idle : C.other
        mat = new THREE.MeshStandardMaterial({ color: base, roughness: name === 'bone' ? 0.75 : 0.6, metalness: 0.02 })
        regionMats.set(name, mat)
      }
      o.material = mat
      meshes.push(o)
    })
    scene.add(gltf.scene)
    loader.classList.add('done')
    select('Push')
  },
  undefined,
  () => {
    loader.firstChild.remove()
    loader.lastChild.textContent = 'Could not load the 3D model.'
  },
)

let current = 'Push'
let hovered = null

function select(day) {
  current = day
  for (const b of daysEl.children) b.setAttribute('aria-selected', String(b.dataset.day === day))
  const { regions, exercises } = SPLITS[day]
  for (const name of Object.keys(LABEL)) {
    const lvl = regions[name]
    const color = lvl === 2 ? C.primary : lvl === 1 ? C.secondary : C.idle
    targets.set(name, { color, intensity: lvl === 2 ? 0.3 : lvl === 1 ? 0.15 : 0 })
  }
  exList.replaceChildren(
    ...exercises.map((e, i) => {
      const li = document.createElement('li')
      li.textContent = e
      li.style.animationDelay = `${i * 40}ms`
      return li
    }),
  )
}

for (const day of Object.keys(SPLITS)) {
  const b = document.createElement('button')
  b.type = 'button'
  b.role = 'tab'
  b.dataset.day = day
  b.textContent = day
  b.addEventListener('click', () => select(day))
  daysEl.append(b)
}

// --- hover ---------------------------------------------------------------
const ray = new THREE.Raycaster()
const ptr = new THREE.Vector2()
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || e.buttons) return hideTip()
  const r = canvas.getBoundingClientRect()
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  ray.setFromCamera(ptr, camera)
  const hit = ray.intersectObjects(meshes, false)[0]
  const name = hit?.object.name
  if (!name || !(name in LABEL)) return hideTip()
  hovered = name
  const lvl = SPLITS[current].regions[name]
  tooltip.innerHTML = `${LABEL[name]}<small style="color:${lvl === 2 ? '#fca5a5' : lvl === 1 ? '#fcd34d' : '#9aa3b5'}">${
    lvl === 2 ? 'Primary today' : lvl === 1 ? 'Assisting today' : 'Not trained today'
  }</small>`
  tooltip.style.left = `${e.clientX - r.left}px`
  tooltip.style.top = `${e.clientY - r.top}px`
  tooltip.hidden = false
})
canvas.addEventListener('pointerleave', hideTip)
function hideTip() {
  hovered = null
  tooltip.hidden = true
}

// --- loop (only renders while the hero is on screen) ----------------------
let visible = true
new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(stage)

const tmp = new THREE.Color()
renderer.setAnimationLoop(() => {
  if (!visible) return
  for (const [name, t] of targets) {
    const m = regionMats.get(name)
    if (!m) continue
    tmp.copy(t.color)
    if (hovered === name) tmp.offsetHSL(0, 0, 0.12)
    m.color.lerp(tmp, 0.12)
    m.emissive.lerp(t.intensity ? t.color : tmp.setRGB(0, 0, 0), 0.12)
    m.emissiveIntensity += (t.intensity - m.emissiveIntensity) * 0.12
  }
  controls.update()
  renderer.render(scene, camera)
})

// --- copy button ----------------------------------------------------------
for (const btn of document.querySelectorAll('[data-copy]')) {
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.copy)
      btn.textContent = 'Copied!'
    } catch {
      btn.textContent = 'Copy failed'
    }
    setTimeout(() => (btn.textContent = 'Copy'), 1500)
  })
}

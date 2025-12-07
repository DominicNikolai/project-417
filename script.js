import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {GUI} from 'https://cdn.skypack.dev/lil-gui@0.16.1';

const containerEl = document.querySelector('.container');
const canvasEl = document.querySelector('#canvas');

let renderer, scene, mainCamera, mainOrbit, lightHolder;
let importedScene, instancedMesh, voxelGeometry, voxelMaterial;
let dummy, rayCaster, rayCasterIntersects = [];

let voxels = [];

const modelURLs = [
    "Cherry.glb",
    "Bonsai.glb",
    "Duck.glb"
];

const params = {
    modelSize: 8,
    gridSize: .2,
    boxSize: .2,
    boxRoundness: .05,
    model: modelURLs[0],
    showOriginal: false
}

createMainScene();
loadModel();
createControls();

window.addEventListener('resize', updateSceneSize);

function createMainScene() {

    // ------------------------------------
    // The scene

    renderer = new THREE.WebGLRenderer({
        canvas: canvasEl,
        alpha: true,
        antialias: true
    });
    renderer.shadowMap.enabled = true;
    renderer.shadowMapSoft = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    scene = new THREE.Scene();

    mainCamera = new THREE.PerspectiveCamera(45, containerEl.clientWidth / containerEl.clientHeight, .01, 1000);
    mainCamera.position.set(0, .5, 2).multiplyScalar(8);

    rayCaster = new THREE.Raycaster();
    dummy = new THREE.Object3D();

    const ambientLight = new THREE.AmbientLight(0xffffff, .7);
    scene.add(ambientLight);

    lightHolder = new THREE.Group();
    const topLight = new THREE.SpotLight(0xffffff, .2);
    topLight.position.set(0, 15, 2);
    topLight.castShadow = true;
    topLight.shadow.camera.near = 10;
    topLight.shadow.camera.far = 30;
    topLight.shadow.mapSize = new THREE.Vector2(2048, 2048);
    lightHolder.add(topLight);
    const sideLight = new THREE.SpotLight(0xffffff, .4);
    sideLight.position.set(0, -4, 5);
    lightHolder.add(sideLight);
    scene.add(lightHolder);

    mainOrbit = new OrbitControls(mainCamera, containerEl);
    mainOrbit.enablePan = false;
    mainOrbit.autoRotate = true;
    mainOrbit.minDistance = 5;
    mainOrbit.maxDistance = 40;
    mainOrbit.autoRotateSpeed *= .5;
    mainOrbit.enableDamping = true;

    voxelGeometry = new RoundedBoxGeometry(params.boxSize, params.boxSize, params.boxSize, 1, params.boxRoundness);
    voxelMaterial = new THREE.MeshLambertMaterial({});

    const planeGeometry = new THREE.PlaneGeometry(100, 100);
    const shadowPlaneMaterial = new THREE.ShadowMaterial({
        opacity: .1
    });
    const shadowPlaneMesh = new THREE.Mesh(planeGeometry, shadowPlaneMaterial);
    shadowPlaneMesh.position.y = -4;
    shadowPlaneMesh.rotation.x = -.5 * Math.PI;
    shadowPlaneMesh.receiveShadow = true;
    lightHolder.add(shadowPlaneMesh);
}

function loadModel() {
    const loader = new GLTFLoader();
    loader.load('https://ksenia-k.com/models/' + params.model, (gltf) => {
        voxelizeModel(gltf.scene);

        createInstancedMesh(voxels.length);
        recreateVoxels();

        updateSceneSize();
        render();

        importedScene.visible = params.showOriginal;
        instancedMesh.visible = !params.showOriginal;
    }, undefined, (error) => {
        console.error(error);
    });
}

function voxelizeModel(loadedModel) {

    importedScene = loadedModel;

    const importedMeshes = [];
    importedScene.traverse((child) => {
        if (child instanceof THREE.Mesh) {
            child.material.side = THREE.DoubleSide;
            importedMeshes.push(child);
        }
    });

    let boundingBox = new THREE.Box3().setFromObject(importedScene);
    const size = boundingBox.getSize(new THREE.Vector3());
    const scaleFactor = params.modelSize / size.length();
    const center = boundingBox.getCenter(new THREE.Vector3()).multiplyScalar(-scaleFactor);

    importedScene.scale.multiplyScalar(scaleFactor);
    importedScene.position.copy(center);

    scene.add(importedScene);
    importedScene.visible = params.showOriginal;

    boundingBox = new THREE.Box3().setFromObject(importedScene);
    boundingBox.min.z -= .5 * params.gridSize;

    for (let i = boundingBox.min.x; i < boundingBox.max.x; i += params.gridSize) {
        for (let j = boundingBox.min.y; j < boundingBox.max.y; j += params.gridSize) {
            for (let k = boundingBox.min.z; k < boundingBox.max.z; k += params.gridSize) {
                for (let meshCnt = 0; meshCnt < importedMeshes.length; meshCnt++) {

                    const mesh = importedMeshes[meshCnt];
                    const pos = new THREE.Vector3(i, j, k);
                    const color = new THREE.Color();
                    const {h, s, l} = mesh.material.color.getHSL(color);
                    color.setHSL(h, s * .8, l * .7 + .3);

                    if (isInsideMesh(pos, {x: 0, y: 0, z: 1}, mesh)) {
                        voxels.push({color: color, position: pos});
                        break;
                    }
                }
            }
        }
    }
}

function isInsideMesh(pos, dir, mesh) {
    rayCaster.set(pos, dir);
    rayCasterIntersects = rayCaster.intersectObject(mesh, false);
    return rayCasterIntersects.length % 2 === 1;
}

function createInstancedMesh(cnt) {
    instancedMesh = new THREE.InstancedMesh(voxelGeometry, voxelMaterial, cnt);
    instancedMesh.castShadow = true;
    instancedMesh.receiveShadow = true;
    scene.add(instancedMesh);
}

function recreateVoxels() {
    for (let i = 0; i < voxels.length; i++) {
        instancedMesh.setColorAt(i, voxels[i].color);
        dummy.position.copy(voxels[i].position);
        dummy.updateMatrix();
        instancedMesh.setMatrixAt(i, dummy.matrix);
    }
    instancedMesh.instanceColor.needsUpdate = true;
    instancedMesh.instanceMatrix.needsUpdate = true;
}

function render() {
    mainOrbit.update();
    lightHolder.quaternion.copy(mainCamera.quaternion);
    renderer.render(scene, mainCamera);
    requestAnimationFrame(render);
}

function updateSceneSize() {
    mainCamera.aspect = containerEl.clientWidth / containerEl.clientHeight;
    mainCamera.updateProjectionMatrix();
    renderer.setSize(containerEl.clientWidth, containerEl.clientHeight);
}

function createControls() {
    const gui = new GUI();
    gui.add(params, "model", modelURLs).onChange(() => {
        voxels = [];
        scene.remove(instancedMesh, importedScene);
        loadModel();
    }).name("model name");
    gui.add(params, "showOriginal").onChange(v => {
        importedScene.visible = v;
        instancedMesh.visible = !v;
    }).name("show original scene");
}
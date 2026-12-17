/**
 * COMPARISON BUILD ONLY (branch task/viewer-update-jewelry, never for production).
 *
 * 1. Every viewport gets the jewelry rendering settings through the viewer API
 *    (the "Reference matching" values of the Viewer's examples/jewelry-ring).
 *    They are applied again after each settings load, because loading settings
 *    resets the rendering options that settings don't store.
 * 2. Materials whose name is in the iJewel material database (the model's
 *    "MaterialDatabase" output first, then the static database of
 *    AppBuilderIJewel3D) are replaced by converted ShapeDiver materials:
 *    webgi DiamondMaterial -> MaterialGemData,
 *    webgi MeshStandardMaterial2 -> MaterialStandardData.
 */
import {
	addListener,
	EVENTTYPE_SESSION,
	GeometryData,
	ISessionApi,
	ISessionEvent,
	ITreeNode,
	MATERIAL_SIDE,
	MaterialGemData,
	MaterialStandardData,
	SessionOutputData,
	sessions,
} from "@shapediver/viewer.session";
import {
	CAMERA_TYPE,
	ENVIRONMENT_MAP,
	EVENTTYPE_VIEWPORT,
	IPerspectiveCameraApi,
	IPostProcessingEffectDefinition,
	IViewportApi,
	IViewportEvent,
	viewports,
} from "@shapediver/viewer.viewport";
import {staticMaterialDatabase} from "./staticMaterialDatabase";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Definition = {[key: string]: any};

/** The map of the stones: our jewelry map. */
const ENV_MAP = ENVIRONMENT_MAP.JEWELRY_HIGH_CONTRAST;
/**
 * The map of the scene (metal): the iJewel scene's env_metal_010.exr, converted
 * to .hdr (1024 x 512) and shipped in public/jewelry, turned by the iJewel
 * scene's sceneEnvironmentRotation of 2.5519 rad around the vertical axis
 * (quaternion in the y-up convention of three.js, as iJewel uses).
 */
const SCENE_ENV_MAP = new URL("jewelry/env_metal_010.hdr", document.baseURI)
	.href;
const SCENE_ENV_ROTATION = 2.5519004438958452;

/**
 * The maps that can light the scene (metal), chosen with the drop-down at the
 * top left of the page or the URL parameter `envMap=<key>`. Our maps are the
 * built-in ones closest to iJewel's metal map (soft studios with large light
 * panels, by a comparison of blurred luminance, hardness and colour), plus
 * jewelry_high_contrast (the jewelry preset's map). Our maps are not rotated.
 */
const SCENE_ENV_OPTIONS: {
	key: string;
	label: string;
	map: string;
	rotation: number;
}[] = [
	{
		key: "ijewel",
		label: "iJewel: env_metal_010",
		map: SCENE_ENV_MAP,
		rotation: SCENE_ENV_ROTATION,
	},
	{
		key: "neutral",
		label: "Ours: neutral (closest)",
		map: "neutral",
		rotation: 0,
	},
	{
		key: "default_studio",
		label: "Ours: default_studio",
		map: ENVIRONMENT_MAP.DEFAULT_STUDIO,
		rotation: 0,
	},
	{
		key: "jewelry_studio",
		label: "Ours: jewelry_studio",
		map: ENVIRONMENT_MAP.JEWELRY_STUDIO,
		rotation: 0,
	},
	{
		key: "ours",
		label: "Ours: jewelry_high_contrast (preset)",
		map: ENV_MAP,
		rotation: 0,
	},
];
let sceneEnvChoice =
	SCENE_ENV_OPTIONS.find(
		(o) => o.key === new URLSearchParams(location.search).get("envMap"),
	) ?? SCENE_ENV_OPTIONS[0];

const applySceneEnvironmentMap = (viewport: IViewportApi) => {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const v = viewport as any;
	const angle = sceneEnvChoice.rotation;
	v.environmentMap = sceneEnvChoice.map;
	v.environmentMapRotation = [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
};

// #region Settings

// Every property the jewelry-ring example sends: the preset's values, and the
// example's own values for the properties the preset leaves out.
const EFFECTS = [
	{
		type: "ssao",
		properties: {
			mode: "shading",
			specularOcclusion: "physical",
			algorithm: "sao",
			intensity: 1,
			radius: 6,
			distance: 1,
			excludeGems: true,
		},
	},
	{
		type: "ssr",
		properties: {
			compositing: "specular",
			tracer: "screen",
			refineHits: false,
			distance: 5,
			thickness: 0.625,
			intensity: 1,
			maxRoughness: 0.3,
			steps: 16,
			enableOnMobile: false,
		},
	},
	{
		type: "bloom",
		properties: {
			intensity: 0.2,
			luminanceThreshold: 2,
			luminanceSmoothing: 0.5,
			highlightsOnly: true,
			backgroundBloom: false,
			filter: "dualFilter",
			highlightLimit: 8,
		},
	},
] as unknown as IPostProcessingEffectDefinition[];

/**
 * The camera of the jewelry-ring example, which matches the iJewel scene
 * (fov 25, rotateSpeed 2): field of view, rotation per mouse movement, and the
 * damping ends at 0.5 pixels per frame instead of coasting about a second.
 */
/**
 * How far zoomTo frames the model: the box is extended by this factor (1 is
 * the viewer default, tight at fov 25). URL parameter `zoomFactor`.
 */
const ZOOM_FACTOR = (() => {
	const value = Number(
		new URLSearchParams(location.search).get("zoomFactor"),
	);
	return Number.isFinite(value) && value > 0 ? value : 1.5;
})();

const applyJewelryCamera = (viewport: IViewportApi) => {
	const camera = viewport.camera;
	if (!camera) return false;
	camera.rotationSpeed = 2;
	camera.dampingStopPixels = 0.5;
	camera.zoomToFactor = ZOOM_FACTOR;
	if (camera.type === CAMERA_TYPE.PERSPECTIVE) {
		const perspective = camera as IPerspectiveCameraApi;
		if (perspective.fov !== 25) {
			perspective.fov = 25;
			return true;
		}
	}
	return false;
};

/** The jewelry settings of the Viewer's jewelry-ring example ("Reference matching"). */
const applyJewelrySettings = (viewport: IViewportApi) => {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const v = viewport as any;
	// environment: filtering before the map, so that the map is filtered once
	v.environmentMapFiltering = "gaussian";
	applySceneEnvironmentMap(viewport);
	// white background like the iJewel scene (it does not tone map the
	// background, and neither do we)
	v.clearColor = "#ffffff";
	v.clearAlpha = 1;
	v.environmentMapIntensity = 1;
	v.environmentMapAsBackground = false;
	v.environmentMapPbrMode = "modern";
	v.environmentMapOrientation = "threejs";
	v.environmentMapAnalyticDfg = true;
	v.environmentMapSquaredRoughnessBend = true;
	// gems
	v.gemTracing = "facets";
	v.gemNormalMapResolution = 512;
	v.gemExitRefraction = "physical";
	v.gemEnvironmentMapLookup = "mirrored";
	v.gemExitPointSearch = "reference";
	v.physicalGemDispersion = true;
	v.gemDispersionMode = "exit";
	v.physicalGemFresnel = true;
	v.gemInternalLight = "lossy";
	v.gemLighting = "environment";
	v.gemSceneRefraction = false;
	v.gemEnvironmentMapIntensity = 1.2;
	// rendering
	v.toneMapping = "aces_filmic";
	v.toneMappingExposure = 1;
	v.accumulationFrames = 32;
	v.accumulationFramesMobile = 8;
	v.accumulationMode = "hdr";
	v.renderScaleWhileMoving = 1;
	v.renderScaleFilter = "sharp";
	// the preset's 0.5 looked too soft while moving
	v.renderScaleWhileMovingMin = 0.75;
	v.settleReflectionsOverFrames = true;
	v.beautyRenderBlendingDuration = 0;
	v.maximumRenderingSize = {width: 3840, height: 2160};
	// ground and shadows
	v.groundPlaneVisibility = false;
	v.gridVisibility = false;
	// chosen by eye against the iJewel page (viewer 3.24.0-dev.333)
	v.contactShadowVisibility = true;
	v.contactShadowOpacity = 1;
	v.contactShadowBlur = 2.5;
	v.contactShadowDarkness = 10;
	v.contactShadowHeight = 0.15;
	// post-processing: replace the model's effects
	v.postProcessing.hdr = true;
	v.postProcessing.antiAliasingOnAccumulation = false;
	v.postProcessing.temporalAntiAliasing = true;
	v.postProcessing.antiAliasingTechnique = "smaa";
	v.postProcessing.antiAliasingTechniqueMobile = "smaa";
	const tokens = viewport.postProcessing.getEffectTokens();
	for (const token in tokens) viewport.postProcessing.removeEffect(token);
	for (const effect of EFFECTS) viewport.postProcessing.addEffect(effect);
	// a narrower field of view: frame the scene again
	if (applyJewelryCamera(viewport))
		void viewport.camera?.zoomTo(undefined, {duration: 0});
	viewport.render();
};

// #endregion Settings

// #region Materials

const hex = (value: unknown, fallback = "#ffffff"): string =>
	typeof value === "number"
		? `#${(value & 0xffffff).toString(16).padStart(6, "0")}`
		: typeof value === "string"
			? value
			: fallback;

const srgbToLinear = (c: number): number =>
	c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
const linearToSrgb = (c: number): number =>
	c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;

/**
 * The radius of a gem's bounding sphere in world units, as three.js
 * computeBoundingSphere computes it (box center, farthest vertex), which is
 * the radius webgi's gem shader divides the path length by.
 */
const gemRadius = (d: GeometryData, worldMatrix: number[]): number => {
	const position = d.primitive?.attributes?.POSITION;
	const array = position?.array;
	if (!position || !array || position.count === 0) return 1;
	const size = position.itemSize;
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	for (let i = 0; i < position.count; i++)
		for (let k = 0; k < 3; k++) {
			const v = array[i * size + k];
			if (v < min[k]) min[k] = v;
			if (v > max[k]) max[k] = v;
		}
	const center = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);
	let r2 = 0;
	for (let i = 0; i < position.count; i++) {
		let q = 0;
		for (let k = 0; k < 3; k++) {
			const v = array[i * size + k] - center[k];
			q += v * v;
		}
		if (q > r2) r2 = q;
	}
	// uniform scale of the node (cube root of the 3x3 determinant)
	const m = worldMatrix;
	const det =
		m[0] * (m[5] * m[10] - m[6] * m[9]) -
		m[4] * (m[1] * m[10] - m[2] * m[9]) +
		m[8] * (m[1] * m[6] - m[2] * m[5]);
	const radius = Math.sqrt(r2) * Math.cbrt(Math.abs(det) || 1);
	return radius > 0 ? radius : 1;
};

/**
 * webgi DiamondMaterial -> MaterialGemData
 * - refractiveIndex -> refractionIndex, rayBounces -> tracingDepth
 * - dispersion: webgi offsets the IOR by +-dispersion; our "exit" dispersion
 *   offsets it by +-0.25 * dispersion, so ours is 4x webgi's
 * - color/absorptionFactor: webgi's shader absorbs per segment inside the
 *   stone by exp(-length / gemRadius * absorptionFactor * (1 - color)), color
 *   in linear space. Ours absorbs by exp(-ln(attenuationColor) / distance *
 *   length). They are equal with distance = gem radius and
 *   attenuationColor = exp(-absorptionFactor * (1 - color)) per channel.
 * - gammaFactor: webgi raises to gammaFactor, ours to 1 / gamma
 * - not mapped: boostFactors, reflectivity, envMapIntensity, squashFactor and
 *   geometryFactor (webgi's sphere-based ray intersection)
 */
const convertDiamond = (def: Definition, radius: number) => {
	const color = hex(def.color);
	const absorption =
		typeof def.absorptionFactor === "number" ? def.absorptionFactor : 1;
	const tinted = color.toLowerCase() !== "#ffffff" && absorption > 0;
	const value = parseInt(color.slice(1), 16);
	const attenuationColor =
		"#" +
		[16, 8, 0]
			.map((shift) => {
				const linear = srgbToLinear(((value >> shift) & 255) / 255);
				const transmitted = Math.exp(-absorption * (1 - linear));
				return Math.round(
					Math.min(1, Math.max(0, linearToSrgb(transmitted))) * 255,
				)
					.toString(16)
					.padStart(2, "0");
			})
			.join("");
	return new MaterialGemData({
		envMap: ENV_MAP,
		refractionIndex: def.refractiveIndex ?? 2.42,
		dispersion: 4 * (def.dispersion ?? 0.011),
		tracingDepth: def.rayBounces ?? 5,
		tracingOpacity: 1,
		impurityScale: 0,
		colorTransferBegin: "#ffffff",
		colorTransferEnd: "#ffffff",
		contrast: 1,
		...(typeof def.gammaFactor === "number" && def.gammaFactor !== 1
			? {gamma: 1 / def.gammaFactor}
			: {}),
		...(tinted
			? {
					attenuationColor,
					attenuationDistance: radius,
				}
			: {}),
	});
};

/** webgi MeshStandardMaterial2 (three.js MeshPhysicalMaterial JSON) -> MaterialStandardData */
const convertStandard = (def: Definition) => {
	// three.js: ior = (1 + 0.4 r) / (1 - 0.4 r)
	const r = typeof def.reflectivity === "number" ? def.reflectivity : 0.5;
	const ior =
		typeof def.ior === "number" ? def.ior : (1 + 0.4 * r) / (1 - 0.4 * r);
	return new MaterialStandardData({
		color: hex(def.color),
		opacity: def.opacity ?? 1,
		transparent: def.transparent ?? false,
		roughness: def.roughness ?? 1,
		metalness: def.metalness ?? 0,
		emissiveness: hex(def.emissive, "#000000"),
		sheen: def.sheen ?? 0,
		sheenColor: hex(def.sheenColor, "#000000"),
		sheenRoughness: def.sheenRoughness ?? 1,
		specularIntensity: def.specularIntensity ?? 1,
		specularColor: hex(def.specularColor),
		clearcoat: def.clearcoat ?? 0,
		clearcoatRoughness: def.clearcoatRoughness ?? 0,
		transmission: def.transmission ?? 0,
		thickness: def.thickness ?? 0,
		ior,
		...(def.attenuationDistance > 0
			? {
					attenuationColor: hex(def.attenuationColor),
					attenuationDistance: def.attenuationDistance,
				}
			: {}),
		side:
			def.side === 2
				? MATERIAL_SIDE.DOUBLE
				: def.side === 1
					? MATERIAL_SIDE.BACK
					: MATERIAL_SIDE.FRONT,
	});
};

/** The model's own material database (output "MaterialDatabase"), as in AppBuilderIJewel3D. */
const dynamicDatabase = (session: ISessionApi): Definition => {
	for (const output of Object.values(session.outputs)) {
		if (
			output.name !== "MaterialDatabase" &&
			output.displayname !== "MaterialDatabase"
		)
			continue;
		const data = output.node?.data.find(
			(d) => d instanceof SessionOutputData,
		) as SessionOutputData | undefined;
		const content = data?.responseOutput.content;
		if (content && content.length > 0 && content[0].data)
			return content[0].data as Definition;
	}
	return {};
};

const lookup = (dynamic: Definition, name: string): Definition | undefined => {
	const def = name in dynamic ? dynamic[name] : staticMaterialDatabase[name];
	if (def === undefined) return undefined;
	return typeof def === "string" ? JSON.parse(def) : def;
};

/** Replaces the materials of a node; returns the number of replaced materials. */
const applyMaterials = (session: ISessionApi, node: ITreeNode): number => {
	const dynamic = dynamicDatabase(session);
	let count = 0;
	node.traverse((n) => {
		for (const d of n.data) {
			if (!(d instanceof GeometryData) || !d.material) continue;
			const name = d.material.name ?? "";
			const def = lookup(dynamic, name);
			if (!def) continue;
			let material;
			if (def.type === "DiamondMaterial")
				material = convertDiamond(
					def,
					gemRadius(d, Array.from(n.worldMatrix)),
				);
			else if (
				def.type === "MeshStandardMaterial2" ||
				def.type === "MeshPhysicalMaterial"
			)
				material = convertStandard(def);
			if (!material) continue;
			material.name = name;
			d.material = material;
			count++;
		}
	});
	if (count > 0)
		console.info(`[jewelry comparison] replaced ${count} materials`);
	return count;
};

/**
 * Replaces the materials of the session's current scene and redraws.
 * Called on creation and after every customization (the session's
 * updateCallback is replaced by App Builder, so it is not used here).
 */
const processSession = (session: ISessionApi) => {
	if (applyMaterials(session, session.node) > 0) {
		session.node.updateVersion();
		for (const viewport of Object.values(viewports)) viewport.update();
	}
};

// #endregion Materials

// #region Listeners

addListener(EVENTTYPE_VIEWPORT.VIEWPORT_CREATED, (e) => {
	const viewport = viewports[(e as IViewportEvent).viewportId];
	if (viewport) applyJewelrySettings(viewport);
});
addListener(EVENTTYPE_VIEWPORT.VIEWPORT_SETTINGS_LOADED, (e) => {
	const viewport = viewports[(e as IViewportEvent).viewportId];
	if (viewport) applyJewelrySettings(viewport);
});
for (const type of [
	EVENTTYPE_SESSION.SESSION_CREATED,
	EVENTTYPE_SESSION.SESSION_CUSTOMIZED,
]) {
	addListener(type, (e) => {
		const session = sessions[(e as ISessionEvent).sessionId];
		if (session) processSession(session);
	});
}
// fov 25 instead of the model's: frame the loaded model again
addListener(EVENTTYPE_SESSION.SESSION_CREATED, () => {
	for (const viewport of Object.values(viewports)) {
		applyJewelryCamera(viewport);
		void viewport.camera?.zoomTo(undefined, {duration: 0});
	}
});
for (const viewport of Object.values(viewports)) applyJewelrySettings(viewport);
for (const session of Object.values(sessions)) processSession(session);

// #endregion Listeners

// #region Environment map switch

/** A small switch at the top left of the page: which map lights the metal. */
const createEnvironmentMapSwitch = () => {
	const box = document.createElement("div");
	box.style.cssText =
		"position:fixed;top:8px;left:8px;z-index:100000;display:flex;gap:4px;" +
		"align-items:center;padding:4px 6px;border-radius:6px;" +
		"background:rgba(0,0,0,0.65);color:#fff;font:12px/1.2 sans-serif;";
	const label = document.createElement("span");
	label.textContent = "Metal env map:";
	box.appendChild(label);
	const select = document.createElement("select");
	select.style.cssText =
		"cursor:pointer;border:1px solid #fff;border-radius:4px;padding:2px 4px;" +
		"font:inherit;background:#fff;color:#000;";
	for (const option of SCENE_ENV_OPTIONS) {
		const element = document.createElement("option");
		element.value = option.key;
		element.textContent = option.label;
		select.appendChild(element);
	}
	select.value = sceneEnvChoice.key;
	select.onchange = () => {
		const choice = SCENE_ENV_OPTIONS.find((o) => o.key === select.value);
		if (!choice || choice === sceneEnvChoice) return;
		sceneEnvChoice = choice;
		const parameters = new URLSearchParams(location.search);
		parameters.set("envMap", choice.key);
		history.replaceState(null, "", `?${parameters}`);
		for (const viewport of Object.values(viewports)) {
			applySceneEnvironmentMap(viewport);
			viewport.render();
		}
	};
	box.appendChild(select);
	document.body.appendChild(box);
};
if (document.body) createEnvironmentMapSwitch();
else
	document.addEventListener("DOMContentLoaded", createEnvironmentMapSwitch, {
		once: true,
	});

// #endregion Environment map switch

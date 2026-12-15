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

/**
 * Contact shadow values, adjustable with the sliders at the top left of the
 * page and kept in the URL (parameter names below).
 *
 * The defaults are tuned against the iJewel page from its own camera (viewer
 * 3.24.0-dev.333): the darkening below the ring is within about 10 levels of
 * iJewel's baked shadow. Opacity above 1 is not clamped and is what makes it
 * dark enough; darkness above 4 changes little.
 */
type ContactShadowProperty =
	| "contactShadowOpacity"
	| "contactShadowBlur"
	| "contactShadowDarkness"
	| "contactShadowHeight";
const CONTACT_SHADOW_CONTROLS: {
	property: ContactShadowProperty;
	parameter: string;
	label: string;
	min: number;
	max: number;
	step: number;
	value: number;
}[] = [
	{
		property: "contactShadowOpacity",
		parameter: "csOpacity",
		label: "Shadow opacity",
		min: 0,
		max: 6,
		step: 0.1,
		value: 2.7,
	},
	{
		property: "contactShadowBlur",
		parameter: "csBlur",
		label: "Shadow blur",
		min: 0,
		max: 15,
		step: 0.5,
		value: 6.5,
	},
	{
		property: "contactShadowDarkness",
		parameter: "csDarkness",
		label: "Shadow darkness",
		min: 0,
		max: 10,
		step: 0.1,
		value: 4,
	},
	{
		property: "contactShadowHeight",
		parameter: "csHeight",
		label: "Shadow height",
		min: 0.05,
		max: 2,
		step: 0.05,
		value: 0.5,
	},
];
const CONTACT_SHADOW_DEFAULTS = CONTACT_SHADOW_CONTROLS.map((c) => c.value);
for (const control of CONTACT_SHADOW_CONTROLS) {
	const raw = new URLSearchParams(location.search).get(control.parameter);
	const value = raw === null ? NaN : Number(raw);
	if (Number.isFinite(value)) control.value = value;
}

const applyContactShadow = (viewport: IViewportApi) => {
	for (const control of CONTACT_SHADOW_CONTROLS)
		viewport[control.property] = control.value;
};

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
	v.contactShadowVisibility = true;
	applyContactShadow(viewport);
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

/** The size of the session's scene: webgi scales every model to a bounding sphere of radius 2. */
const sceneRadius = (node: ITreeNode): number => {
	const box = node.boundingBox;
	if (!box || box.isEmpty()) return 2;
	const d = [0, 1, 2].map((i) => box.max[i] - box.min[i]);
	return Math.max(Math.hypot(d[0], d[1], d[2]) / 2, 1e-6);
};

/**
 * webgi DiamondMaterial -> MaterialGemData
 * - refractiveIndex -> refractionIndex, rayBounces -> tracingDepth
 * - dispersion: webgi offsets the IOR by +-dispersion; our "exit" dispersion
 *   offsets it by +-0.25 * dispersion, so ours is 4x webgi's
 * - color/absorptionFactor -> attenuationColor/attenuationDistance (approximate:
 *   webgi absorbs per unit of its normalized scene of radius 2)
 */
const convertDiamond = (def: Definition, radius: number) => {
	const color = hex(def.color);
	const absorption =
		typeof def.absorptionFactor === "number" ? def.absorptionFactor : 1;
	const tinted = color.toLowerCase() !== "#ffffff" && absorption > 0;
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
			? {gamma: def.gammaFactor}
			: {}),
		...(tinted
			? {
					attenuationColor: color,
					attenuationDistance: radius / (2 * absorption),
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
	const radius = sceneRadius(node);
	let count = 0;
	node.traverseData((d) => {
		if (!(d instanceof GeometryData) || !d.material) return;
		const name = d.material.name ?? "";
		const def = lookup(dynamic, name);
		if (!def) return;
		let material;
		if (def.type === "DiamondMaterial")
			material = convertDiamond(def, radius);
		else if (
			def.type === "MeshStandardMaterial2" ||
			def.type === "MeshPhysicalMaterial"
		)
			material = convertStandard(def);
		if (!material) return;
		material.name = name;
		d.material = material;
		count++;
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

/**
 * A small panel at the top left of the page: which map lights the metal, and
 * sliders for the contact shadow.
 */
const createEnvironmentMapSwitch = () => {
	const box = document.createElement("div");
	box.style.cssText =
		"position:fixed;top:8px;left:8px;z-index:100000;display:flex;" +
		"flex-direction:column;gap:4px;padding:4px 6px;border-radius:6px;" +
		"background:rgba(0,0,0,0.65);color:#fff;font:12px/1.2 sans-serif;";
	const envRow = document.createElement("div");
	envRow.style.cssText = "display:flex;gap:4px;align-items:center;";
	box.appendChild(envRow);
	const label = document.createElement("span");
	label.textContent = "Metal env map:";
	envRow.appendChild(label);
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
	envRow.appendChild(select);

	// contact shadow sliders
	const applyShadowToAll = () => {
		const parameters = new URLSearchParams(location.search);
		for (const control of CONTACT_SHADOW_CONTROLS)
			parameters.set(control.parameter, String(control.value));
		history.replaceState(null, "", `?${parameters}`);
		for (const viewport of Object.values(viewports)) {
			applyContactShadow(viewport);
			viewport.render();
		}
	};
	const sliders: {input: HTMLInputElement; output: HTMLSpanElement}[] = [];
	for (const control of CONTACT_SHADOW_CONTROLS) {
		const row = document.createElement("label");
		row.style.cssText =
			"display:grid;grid-template-columns:110px 140px 36px;gap:6px;" +
			"align-items:center;";
		const name = document.createElement("span");
		name.textContent = control.label;
		const input = document.createElement("input");
		input.type = "range";
		input.min = String(control.min);
		input.max = String(control.max);
		input.step = String(control.step);
		input.value = String(control.value);
		const output = document.createElement("span");
		output.textContent = String(control.value);
		input.oninput = () => {
			control.value = Number(input.value);
			output.textContent = input.value;
			applyShadowToAll();
		};
		row.append(name, input, output);
		box.appendChild(row);
		sliders.push({input, output});
	}
	const reset = document.createElement("button");
	reset.textContent = "Reset shadow";
	reset.style.cssText =
		"align-self:flex-start;cursor:pointer;border:1px solid #fff;" +
		"border-radius:4px;padding:2px 6px;font:inherit;background:transparent;" +
		"color:#fff;";
	reset.onclick = () => {
		CONTACT_SHADOW_CONTROLS.forEach((control, i) => {
			control.value = CONTACT_SHADOW_DEFAULTS[i];
			sliders[i].input.value = String(control.value);
			sliders[i].output.textContent = String(control.value);
		});
		applyShadowToAll();
	};
	box.appendChild(reset);
	document.body.appendChild(box);
};
if (document.body) createEnvironmentMapSwitch();
else
	document.addEventListener("DOMContentLoaded", createEnvironmentMapSwitch, {
		once: true,
	});

// #endregion Environment map switch

/**
 * Debug-only viewer performance diagnostics (branch task/viewer-performance-debugging).
 *
 * Records the load timeline from page start (long tasks, frame gaps, viewer events),
 * then measures rotation frame rates and the cost of turning features off and on.
 * Results go to the console ([SD-DIAG] lines) and to a small panel with a copy button.
 *
 * URL parameters:
 * - sddiag=off: no diagnostics at all.
 * - sddiag=load: load timeline only, no feature toggles.
 * - sddiag-noinst=1: turn GPU instancing off as soon as the viewport exists (A/B load test).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import * as ShapeDiverViewerSession from "@shapediver/viewer.session";
import * as ShapeDiverViewerViewport from "@shapediver/viewer.viewport";

// not window.SDV: AppBuilderBase sets that in an effect, after the viewport and sessions exist
const SDV: any = Object.assign(
	{},
	ShapeDiverViewerSession,
	ShapeDiverViewerViewport,
);

const params = new URLSearchParams(window.location.search);
const mode = params.get("sddiag") ?? "full";
const noInstancing = params.get("sddiag-noinst") === "1";

const log: string[] = [];
let panelText: HTMLPreElement | undefined;
let panelStatus: HTMLDivElement | undefined;

function out(line: string) {
	log.push(line);
	console.log("[SD-DIAG] " + line);
	if (panelText) panelText.textContent = log.join("\n");
}

function status(text: string) {
	if (panelStatus) panelStatus.textContent = text;
}

function createPanel() {
	const panel = document.createElement("div");
	panel.style.cssText =
		"position:fixed;left:8px;bottom:8px;z-index:2147483647;width:520px;max-height:45vh;display:flex;flex-direction:column;gap:4px;padding:8px;background:rgba(255,255,255,0.95);border:1px solid #888;border-radius:6px;font:11px/1.35 monospace;color:#000;box-shadow:0 2px 8px rgba(0,0,0,0.3)";
	const header = document.createElement("div");
	header.style.cssText = "display:flex;gap:6px;align-items:center";
	panelStatus = document.createElement("div");
	panelStatus.style.cssText = "flex:1;font-weight:bold";
	const copy = document.createElement("button");
	copy.textContent = "Copy result";
	copy.onclick = async () => {
		const text = log.join("\n");
		try {
			await navigator.clipboard.writeText(text);
			copy.textContent = "Copied";
		} catch {
			const area = document.createElement("textarea");
			area.value = text;
			document.body.appendChild(area);
			area.select();
			document.execCommand("copy");
			area.remove();
			copy.textContent = "Copied";
		}
		setTimeout(() => (copy.textContent = "Copy result"), 2000);
	};
	const hide = document.createElement("button");
	hide.textContent = "Hide";
	hide.onclick = () => panel.remove();
	header.append(panelStatus, copy, hide);
	panelText = document.createElement("pre");
	panelText.style.cssText =
		"margin:0;overflow:auto;white-space:pre-wrap;user-select:text";
	panel.append(header, panelText);
	document.body.appendChild(panel);
	panelText.textContent = log.join("\n");
}

const frame = () => new Promise<number>((res) => requestAnimationFrame(res));
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));

// --- recorded from page start -------------------------------------------------

interface ITimelineEntry {
	time: number;
	text: string;
}
const timeline: ITimelineEntry[] = [];
const mark = (text: string) => timeline.push({time: performance.now(), text});

const longTasks: {start: number; duration: number}[] = [];
let lastLongTaskEnd = 0;
try {
	new PerformanceObserver((list) => {
		for (const e of list.getEntries()) {
			longTasks.push({start: e.startTime, duration: e.duration});
			lastLongTaskEnd = Math.max(
				lastLongTaskEnd,
				e.startTime + e.duration,
			);
		}
	}).observe({type: "longtask", buffered: true});
} catch {
	// long tasks are not supported in this browser
}

// frames that took longer than 250 ms (also catches GPU stalls that are not long tasks)
const frameGaps: {start: number; duration: number}[] = [];
let measuringGaps = true;
let lastFrame = performance.now();
function gapLoop(now: number) {
	if (now - lastFrame > 250)
		frameGaps.push({start: lastFrame, duration: now - lastFrame});
	lastFrame = now;
	if (measuringGaps) requestAnimationFrame(gapLoop);
}
requestAnimationFrame(gapLoop);

const sumMs = (list: {duration: number}[]) =>
	Math.round(list.reduce((s, e) => s + e.duration, 0));
const fmt = (list: {start: number; duration: number}[], min: number) =>
	list
		.filter((e) => e.duration >= min)
		.map(
			(e) =>
				`${(e.start / 1000).toFixed(1)}s+${(e.duration / 1000).toFixed(1)}s`,
		)
		.join(", ") || "none";

async function run() {
	mark("diagnostics started, viewer " + SDV.version);
	for (const type of [
		"viewport.created",
		"viewport.visible",
		"session.created",
		"session.initialOutputsLoaded",
		"session.customized",
	])
		SDV.addListener(type, (e: any) => {
			mark(
				type + (e && e.sessionId ? " " + e.sessionId.slice(0, 8) : ""),
			);
			if (type === "viewport.created" && noInstancing) {
				const vp: any = Object.values(SDV.viewports)[0];
				if (vp?.gpuInstancing) {
					vp.gpuInstancing.enabled = false;
					mark("gpu instancing turned off (sddiag-noinst=1)");
				}
			}
		});

	while (!document.body) await wait(50);
	createPanel();
	status("Waiting until the model has loaded. Please don't touch the page.");

	// wait until the scene is loaded: viewport visible, shaders done, 3 s without long tasks
	let vp: any;
	const started = performance.now();
	for (;;) {
		await wait(500);
		status(
			`Waiting until the model has loaded (${Math.round(performance.now() / 1000)} s). Please don't touch the page.`,
		);
		vp = Object.values(SDV.viewports || {})[0];
		if (!vp?.threeJsCoreObjects) continue;
		const r = vp.threeJsCoreObjects.renderer;
		// the visible event can fire before SDV is on window, so also check the viewport itself
		const visible =
			vp.show === true ||
			timeline.some((e) => e.text === "viewport.visible");
		if (visible && !timeline.some((e) => /^viewport[. ]/.test(e.text)))
			mark(
				"viewport shown (event fired before the diagnostics listened)",
			);
		const quiet = performance.now() - lastLongTaskEnd > 3000;
		if (
			visible &&
			r.info.programs.length >= 6 &&
			pendingPrograms(vp) === 0 &&
			quiet
		)
			break;
		if (performance.now() - started > 600000) {
			out("gave up waiting for the load after 10 minutes");
			break;
		}
	}
	measuringGaps = false;
	const loaded = performance.now();
	const r = vp.threeJsCoreObjects.renderer;
	const gl = r.getContext();
	const dbg = gl.getExtension("WEBGL_debug_renderer_info");

	out(
		`viewer ${SDV.version} | ${dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "?"} | ${navigator.userAgent.match(/(Mac OS X [\d_]+|Windows NT [\d.]+)/)?.[0] ?? ""} ${navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0] ?? ""}`,
	);
	out(
		`canvas ${r.domElement.width}x${r.domElement.height} | dpr ${devicePixelRatio} | parallel compile ${!!gl.getExtension("KHR_parallel_shader_compile")} | url ${location.pathname}${location.search}`,
	);
	out(`loaded after ${(loaded / 1000).toFixed(1)}s (incl. 3 s quiet wait)`);
	out(
		`long tasks: ${sumMs(longTasks)} ms in ${longTasks.length}; over 0.5 s: ${fmt(longTasks, 500)}`,
	);
	out(
		`frame gaps over 0.25 s: ${sumMs(frameGaps)} ms in ${frameGaps.length}; over 0.5 s: ${fmt(frameGaps, 500)}`,
	);
	out(
		"timeline: " +
			timeline
				.map((e) => `${(e.time / 1000).toFixed(1)}s ${e.text}`)
				.join(" | "),
	);
	out(sceneStats(vp));
	out(
		`programs (${r.info.programs.length}): ${r.info.programs.map((p: any) => p.name || "scene").join(", ")}`,
	);

	if (mode === "load") {
		status("Done. Click 'Copy result' and send it back.");
		out("done");
		return;
	}

	status("Measuring (about 1-2 minutes). Please don't touch the page.");
	await measureFeatures(vp);
	out(sceneStats(vp));
	out("done");
	status("Done. Click 'Copy result' and send it back.");
}

function pendingPrograms(vp: any): number {
	const r = vp.threeJsCoreObjects.renderer;
	const gl = r.getContext();
	const par = gl.getExtension("KHR_parallel_shader_compile");
	if (!par) return 0;
	return r.info.programs.filter(
		(p: any) =>
			p.program &&
			!gl.getProgramParameter(p.program, par.COMPLETION_STATUS_KHR),
	).length;
}

function sceneStats(vp: any): string {
	const scene = vp.threeJsCoreObjects.scene;
	let meshes = 0,
		visibleMeshes = 0,
		batched = 0,
		instanced = 0,
		lines = 0,
		points = 0,
		triangles = 0;
	const materials = new Set<string>();
	scene.traverse((o: any) => {
		if (o.isBatchedMesh) batched++;
		else if (o.isInstancedMesh) instanced++;
		else if (o.isMesh) meshes++;
		else if (o.isLine) lines++;
		else if (o.isPoints) points++;
		if (o.isMesh && o.visible) {
			visibleMeshes++;
			const g = o.geometry;
			if (g)
				triangles +=
					(g.index
						? g.index.count
						: (g.attributes.position?.count ?? 0)) / 3;
		}
		if (o.material)
			materials.add(
				Array.isArray(o.material)
					? o.material.map((m: any) => m.uuid).join()
					: o.material.uuid,
			);
	});
	let nodes = 0;
	const countNodes = (n: any) => {
		nodes++;
		for (const c of n.children || []) countNodes(c);
	};
	if (SDV?.sceneTree?.root) countNodes(SDV.sceneTree.root);
	const inst = vp.gpuInstancing?.stats;
	return `scene: ${nodes} tree nodes, ${Object.keys(SDV?.sessions || {}).length} sessions, three.js meshes ${meshes} (${visibleMeshes} visible), batched ${batched}, instanced ${instanced}, lines ${lines}, points ${points}, materials ${materials.size}, triangles ~${Math.round(triangles)}${inst ? `, instancing groups ${inst.groupCount} instances ${inst.instanceCount} draws ${inst.drawCallCount}` : ""} | ao ${(vp.postProcessing?.getPostProcessingEffectsArray?.() || []).map((e: any) => e.type).join("+") || "none"} | shadows ${vp.shadows} soft ${vp.softShadows} | env ${vp.environmentMap} ${vp.environmentMapResolution}`;
}

async function measureFeatures(vp: any) {
	const r = vp.threeJsCoreObjects.renderer;
	const cam = vp.camera;
	const p0 = [...cam.position];
	const t0 = [...cam.target];
	let longMs = 0;
	new PerformanceObserver((l) => {
		for (const e of l.getEntries()) longMs += e.duration;
	}).observe({type: "longtask"});

	async function orbit(label: string, ms = 4000) {
		await wait(1500);
		const dx = p0[0] - t0[0],
			dy = p0[1] - t0[1];
		const radius = Math.hypot(dx, dy),
			a0 = Math.atan2(dy, dx);
		longMs = 0;
		// count draw calls of all render passes, not just the last one
		r.info.autoReset = false;
		r.info.reset();
		const start = performance.now();
		let n = 0,
			worst = 0,
			last = start;
		while (performance.now() - start < ms) {
			const a = a0 + ((performance.now() - start) / ms) * (Math.PI / 3);
			cam.position = [
				t0[0] + radius * Math.cos(a),
				t0[1] + radius * Math.sin(a),
				p0[2],
			];
			const now = await frame();
			worst = Math.max(worst, now - last);
			last = now;
			n++;
		}
		const total = performance.now() - start;
		const calls = Math.round(r.info.render.calls / n);
		const tris = Math.round(r.info.render.triangles / n / 1000);
		r.info.autoReset = true;
		cam.position = p0;
		out(
			`${label.padEnd(26)} rotate: ${((n * 1000) / total).toFixed(1)} fps, worst frame ${Math.round(worst)} ms, blocked ${Math.round(longMs)} ms, per frame ${calls} draw calls ${tris}k triangles`,
		);
	}

	async function timed(label: string, fn: () => void) {
		await wait(1500);
		longMs = 0;
		const before = r.info.programs.length;
		const start = performance.now();
		fn();
		let ready = 0;
		while (performance.now() - start < 120000 && ready < 3) {
			await frame();
			ready = pendingPrograms(vp) === 0 ? ready + 1 : 0;
		}
		out(
			`${label.padEnd(26)} done after ${Math.round(performance.now() - start)} ms, blocked ${Math.round(longMs)} ms, new programs ${r.info.programs.length - before}`,
		);
	}

	await orbit("as loaded");

	const pp = vp.postProcessing;
	const tokens = pp?.getEffectTokens?.() || {};
	const aoToken = Object.keys(tokens).find((k) => /ao/i.test(tokens[k]));
	if (aoToken) {
		const def = pp
			.getPostProcessingEffectsArray()
			.find((e: any) => e.type === tokens[aoToken]);
		pp.removeEffect(aoToken);
		await orbit("without ambient occlusion");
		await timed("ambient occlusion back on", () =>
			pp.addEffect(def, aoToken),
		);
	} else out("no ambient occlusion effect");

	if (vp.softShadows) {
		vp.softShadows = false;
		await orbit("without soft shadows");
		await timed("soft shadows back on", () => (vp.softShadows = true));
	}

	if (vp.shadows) {
		vp.shadows = false;
		await orbit("without shadows");
		await timed("shadows back on", () => (vp.shadows = true));
	}

	if (vp.gpuInstancing) {
		const was = vp.gpuInstancing.enabled;
		await timed(
			`gpu instancing ${was ? "off" : "on"}`,
			() => (vp.gpuInstancing.enabled = !was),
		);
		await orbit(`with gpu instancing ${was ? "off" : "on"}`);
		await timed(
			`gpu instancing back ${was ? "on" : "off"}`,
			() => (vp.gpuInstancing.enabled = was),
		);
	}

	const map = vp.environmentMap;
	await timed(
		"environment map change",
		() => (vp.environmentMap = "default"),
	);
	await timed("environment map back", () => (vp.environmentMap = map));
	await orbit("as loaded, again");
}

if (mode !== "off") {
	run().catch((e) =>
		out("diagnostics failed: " + (e && e.stack ? e.stack : String(e))),
	);
}

export {};

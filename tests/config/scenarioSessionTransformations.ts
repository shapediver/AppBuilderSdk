import {expect, Page} from "@playwright/test";
import {sdvTarget} from "../helpers/crossWindowParent";
import {takeSnapshot} from "../helpers/takeSnapshot";
import {waitForModelRecomputed} from "../helpers/waitForModelRecomputed";

/**
 * E2E coverage for session transformations (SS-10247,
 * `public/example-session-transformations.json`): entries of the App output's
 * `sessions` array with `transformations` (and optionally `name`) show the
 * session's outputs once per matrix below a named node of the session root.
 */

interface SessionFacts {
	/** Names of the direct children of the session root. */
	rootChildren: string[];
	/** Source output children of the root (everything except the named node). */
	sources: {id: string; name: string; visible: boolean}[];
	/** The node(s) with the expected name. */
	named: {
		id: string;
		name: string;
		children: {
			name: string;
			x: number | undefined;
			y: number | undefined;
			visibleChildren: number;
			children: number;
		}[];
	}[];
}

type Facts = Record<string, SessionFacts | undefined>;

async function readFacts(page: Page, nodeNames: Record<string, string>) {
	return sdvTarget(page).evaluate((names): Facts => {
		const SDV = (window as any).SDV;
		const facts: Facts = {};
		for (const [sessionId, nodeName] of Object.entries(names)) {
			const root = SDV?.sessions?.[sessionId]?.node;
			if (!root) {
				facts[sessionId] = undefined;
				continue;
			}
			const children: any[] = root.children;
			facts[sessionId] = {
				rootChildren: children.map((c) => c.name),
				sources: children
					.filter((c) => c.name !== nodeName)
					.map((c) => ({
						id: c.id,
						name: c.name,
						visible: c.visible,
					})),
				named: children
					.filter((c) => c.name === nodeName)
					.map((c) => ({
						id: c.id,
						name: c.name,
						children: (c.children as any[]).map((t) => ({
							name: t.name,
							x: t.transformations?.[0]
								? Array.from<number>(
										t.transformations[0].matrix,
									)[12]
								: undefined,
							y: t.transformations?.[0]
								? Array.from<number>(
										t.transformations[0].matrix,
									)[13]
								: undefined,
							children: t.children.length,
							visibleChildren: (t.children as any[]).filter(
								(o) => o.visible,
							).length,
						})),
					})),
			};
		}
		return facts;
	}, nodeNames);
}

const spec: Record<string, number> = {simple: 2, "simple-named": 1};

/** All copies are built, complete and visible, all sources are hidden. */
function isComplete(s: SessionFacts, copyCount: number) {
	return (
		s.sources.length > 0 &&
		s.named.length === 1 &&
		s.named[0].children.length === copyCount &&
		s.named[0].children.every(
			(c) =>
				c.children === s.sources.length &&
				c.visibleChildren === s.sources.length,
		) &&
		s.sources.every((source) => !source.visible)
	);
}

export async function sessionTransformationsActions(page: Page, slug: string) {
	const names = {simple: "sessions[0]", "simple-named": "named-copy"};
	// Wait until the outputs are loaded and the copies are built.
	await expect
		.poll(
			async () => {
				const f = await readFacts(page, names);
				return Object.keys(names).every((id) => {
					const s = f[id];
					return !!s && isComplete(s, spec[id]);
				});
			},
			{timeout: 60000},
		)
		.toBe(true);

	const facts = await readFacts(page, names);

	const simple = facts["simple"]!;
	expect(simple.named).toHaveLength(1);
	expect(simple.named[0].children.map((c) => c.name)).toEqual([
		"transformations[0]",
		"transformations[1]",
	]);
	expect(simple.named[0].children.map((c) => c.x)).toEqual([-30, 30]);
	for (const c of simple.named[0].children) {
		expect(c.children).toBeGreaterThan(0);
		expect(c.children).toBe(simple.sources.length);
		expect(c.visibleChildren).toBe(simple.sources.length);
	}
	expect(simple.sources.length).toBeGreaterThan(0);
	for (const source of simple.sources) expect(source.visible).toBe(false);

	const named = facts["simple-named"]!;
	expect(named.rootChildren.filter((n) => n === "named-copy")).toHaveLength(
		1,
	);
	expect(named.rootChildren).not.toContain("sessions[1]");
	expect(named.named[0].children.map((c) => c.name)).toEqual([
		"transformations[0]",
	]);
	expect(named.sources.length).toBeGreaterThan(0);
	expect(named.named[0].children[0].visibleChildren).toBe(
		named.sources.length,
	);
	for (const source of named.sources) expect(source.visible).toBe(false);

	expect(named.named[0].children[0].y).toBe(30);

	// A customization of the session must rebuild the copies. The viewer builds
	// a new session node and keeps only the unchanged outputs.
	const before = {
		namedId: simple.named[0].id,
		sourceIds: simple.sources.map((source) => source.id),
	};
	const changed = await waitForModelRecomputedAfter(page, () =>
		customizeSession(page, "simple"),
	);
	expect(changed, "a parameter of session simple was changed").toBe(true);
	await expect
		.poll(
			async () => {
				const s = (await readFacts(page, names))["simple"];
				if (!s || s.named.length !== 1) return false;
				return (
					s.named[0].id !== before.namedId &&
					s.sources.some(
						(source) => !before.sourceIds.includes(source.id),
					) &&
					s.named[0].children.map((c) => c.x).join() === "-30,30" &&
					isComplete(s, 2)
				);
			},
			{timeout: 60000},
		)
		.toBe(true);
	const after = await readFacts(page, names);
	expect(
		after["simple"]!.rootChildren.filter((n) => n === "sessions[0]"),
	).toHaveLength(1);
	expect(after["simple-named"]!.named[0].children[0].y).toBe(30);

	await takeSnapshot(page, `${slug}-copies`);
}

/** Runs `action` and waits for the recomputation it triggers, returns its result. */
async function waitForModelRecomputedAfter(
	page: Page,
	action: () => Promise<boolean>,
): Promise<boolean> {
	let result = false;
	await waitForModelRecomputed(page, async () => {
		result = await action();
	});
	return result;
}

/** Set a different valid value on the first suitable parameter and customize. */
async function customizeSession(page: Page, sessionId: string) {
	return sdvTarget(page).evaluate(async (id): Promise<boolean> => {
		const session = (window as any).SDV?.sessions?.[id];
		if (!session) return false;
		for (const param of Object.values<any>(session.parameters ?? {})) {
			let candidates: unknown[] = [];
			if (["Float", "Int", "Even", "Odd"].includes(param.type))
				candidates = [param.min, param.max];
			else if (param.type === "Bool") candidates = [!param.value];
			else if (param.type === "StringList")
				candidates = param.choices ?? [];
			for (const candidate of candidates) {
				if (candidate === undefined || candidate === param.value)
					continue;
				try {
					if (param.isValid && !param.isValid(candidate, false))
						continue;
				} catch {
					continue;
				}
				param.value = candidate;
				await session.customize();
				return true;
			}
		}
		return false;
	}, sessionId);
}

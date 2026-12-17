/**
 * Per-slug interaction definitions for the AppBuilder E2E test suite.
 * See tests/README.md for the overall setup and workflow.
 *
 * ─── HOW TO ADD A TEST ───────────────────────────────────────────────────────
 * Add an entry to `scenarioActions` below. Every slug in this array gets:
 *   • smoke + visual — one test: page loads, canvas is visible, no JS
 *                      errors, full-page screenshot matches the baseline
 *   • interaction  — `actions` (one test) or each `namedActions` entry
 *
 * Slugs NOT listed here still receive smoke + visual tests automatically.
 *
 * ─── QUICK VS FULL SUITE ─────────────────────────────────────────────────────
 * Deploys to development, staging and task branches run the quick suite
 * (`pnpm test-e2e-quick`, tag `@quick`): smoke + visual for every slug and
 * the interactions of the entries with `quickSuite: true`. All other
 * interactions, including those from dedicated scenario files and the
 * e-commerce / tools API specs, run only in the full suite (nightly and on
 * release). Keep the quick suite to short, core interactions.
 *
 * ─── COMMON PATTERNS ─────────────────────────────────────────────────────────
 *
 * SLIDER PARAMETER
 *   Sliders have no aria-label of their own; scope to the parameter container
 *   first. The companion number textbox also works (fill + Enter).
 *
 *     await waitForModelRecomputed(page, async () => {
 *       await getParameterElement(page, "Count").getByRole("slider").fill("4");
 *     });
 *
 * TEXT INPUT PARAMETER
 *   Single-line Mantine TextInput — fill the textbox and press Enter to commit.
 *
 *     await waitForModelRecomputed(page, async () => {
 *       const input = getParameterElement(page, "Label").getByRole("textbox");
 *       await input.fill("hello");
 *       await input.press("Enter");
 *     });
 *
 * MULTILINE TEXT INPUT PARAMETER
 *   Mantine Textarea — use \n for newlines; press Tab to blur and trigger
 *   the Grasshopper recompute.
 *
 *     await waitForModelRecomputed(page, async () => {
 *       const ta = getParameterElement(page, "Notes").getByRole("textbox");
 *       await ta.fill("line1\nline2\nline3");
 *       await ta.press("Tab");
 *     });
 *
 * SELECT / DROPDOWN PARAMETER
 *   Mantine Select renders the input as a combobox (role="combobox").
 *   Click it to open the dropdown portal, then click the option.
 *   Options render outside the parameter container, so use page.getByRole.
 *
 *     await waitForModelRecomputed(page, async () => {
 *       await getParameterElement(page, "Material").getByRole("combobox").click();
 *       await page.getByRole("option", { name: "Wood" }).click();
 *     });
 *
 * FILE INPUT PARAMETER
 *   Mantine FileInput hides the native <input type="file"> inside a button.
 *   setInputFiles() targets the DOM element directly — no file dialog opens.
 *   Use as a `setup` callback when the model requires the file before loading.
 *
 *     await getParameterElement(page, "Floor Plan")
 *       .locator('input[type="file"]')
 *       .setInputFiles(path.resolve("tests/config/files/plan.3dm"));
 *
 * ACTIVATION BUTTON (selection / gumball / points input)
 *   These controls expose a plain "activate" button with no specific label.
 *
 *     await getParameterElement(page, "SelectBox").getByRole("button").click();
 *
 * ACTION BUTTON (fires a Grasshopper script immediately)
 *
 *     await waitForModelRecomputed(page, async () => {
 *       await page.getByRole("button", { name: "Run Script" }).click();
 *     });
 *
 * EXPORT / DOWNLOAD
 *   Register the download listener BEFORE clicking so the event is never missed.
 *
 *     const dl = page.waitForEvent("download");
 *     await page.getByRole("button", { name: "Download File" }).click();
 *     const download = await dl;
 *     expect(download.suggestedFilename()).toMatch(/\.(3dm|obj|stl)$/i);
 *
 * CANVAS MOUSE INTERACTION
 *   viewportCoords() converts normalised (0–1) positions to absolute pixels.
 *
 *     const pos = await viewportCoords(page, 0.5, 0.5); // centre
 *     await page.mouse.click(pos.x, pos.y);
 *
 * ACCORDION / STACK NAVIGATION
 *
 *     await page.getByRole("button", { name: "Section" }).click();
 *     await page.getByRole("region", { name: "Section" }).waitFor({ state: "visible" });
 *
 * E-COMMERCE / TOOLS API
 *   Dedicated specs, not this file. Each API method is a named `actions[]`
 *   entry (one Playwright test per action):
 *     tests/specs/ecommerceApi.spec.ts  + tests/config/scenarioECommerceApi.ts
 *     tests/specs/toolsApi.spec.ts      + tests/config/scenarioToolsApi.ts
 *   Helpers: tests/helpers/eCommerceApi.ts, tests/helpers/toolsApi.ts.
 *
 * NAMED ACTIONS (several Playwright tests for one slug)
 *   Use `namedActions` instead of `actions` when the example needs isolated
 *   cases (viewport sizes, independent assertions). Each entry becomes
 *   `interaction: <name>` in appbuilder.spec.ts. Smoke + visual still run.
 *
 *     namedActions: [
 *       {
 *         name: "desktop keeps original slots",
 *         run: async (page, slug) => { ... },
 *       },
 *     ],
 *
 * ─────────────────────────────────────────────────────────────────────────────
 */

import {expect, Page, test} from "@playwright/test";
import * as path from "path";
import {getStandardContainer} from "../helpers/appBuilderContainers";
import {getParameterElement} from "../helpers/getParameterElement";
import {routeSettingsHrefsToAppBase} from "../helpers/routeSettingsHrefsToAppBase";
import {nodeScreenPoint} from "../helpers/sceneCoords";
import {takeSnapshot} from "../helpers/takeSnapshot";
import {viewportCoords} from "../helpers/viewportCoords";
import {waitForModelRecomputed} from "../helpers/waitForModelRecomputed";
import {interactionExampleScenarios} from "./interactionExampleScenarios";
import {
	actionSlotsActions,
	actionSlotsParameterNamedActions,
	actionSlotsSelectionActions,
} from "./scenarioActionSlots";
import {scenarioCameraAssignNamedActions} from "./scenarioCameraAssign";
import {decimalplacesSettingActions} from "./scenarioDecimalplaces";
import {failedComputationShowsMessageOnce} from "./scenarioFailedComputation";
import {scenarioFilterableDatabaseNamedActions} from "./scenarioFilterableDatabase";
import {scenarioFilterableDatabaseAllTypesNamedActions} from "./scenarioFilterableDatabaseAllTypes";
import {scenarioFilterableDatabasePersistenceNamedActions} from "./scenarioFilterableDatabasePersistence";
import {
	exampleMobileFallbackAnchorsNamedActions,
	exampleMobileFallbackGridNamedActions,
	exampleMobileFallbackImagesNamedActions,
	exampleMobileFallbackKeepBottomNamedActions,
	exampleMobileFallbackNamedActions,
	exampleMobileFallbackTabsNamedActions,
} from "./scenarioMobileFallback";
import {
	selectionInputResetValueActions,
	textInputResetValueActions,
} from "./scenarioResetValue";
import {scenarioSelectionActionNamedActions} from "./scenarioSelectionAction";
import {scenarioSelectWidgetsNamedActions} from "./scenarioSelectWidgets";
import {sessionTransformationsActions} from "./scenarioSessionTransformations";
import {scenarioStringSelectNamedActions} from "./scenarioStringSelect";

/** Count all SELECT_ON / SELECT_OFF events (UI and programmatic) from now on. */
async function countSelectEvents(page: Page) {
	await page.evaluate(() => {
		const w = window as any;
		const SDV = w.SDV;
		w.__selectOn = 0;
		w.__selectOff = 0;
		SDV.addListener(
			SDV.EVENTTYPE_INTERACTION.SELECT_ON,
			() => w.__selectOn++,
		);
		SDV.addListener(
			SDV.EVENTTYPE_INTERACTION.SELECT_OFF,
			() => w.__selectOff++,
		);
	});
	return () =>
		page.evaluate(() => {
			const w = window as any;
			return {on: w.__selectOn as number, off: w.__selectOff as number};
		});
}

/** Requests to OpenAI hosts the stub of the agent scenario does not cover. */
const unexpectedOpenAiRequests = new WeakMap<Page, string[]>();

const AGENT_MARKDOWN_OVERFLOW_REPLY = [
	"### Exports",
	"",
	"| Name | UID | Path |",
	"| --- | --- | --- |",
	"| Export definition | 0123456789abcdef0123456789abcdef | C:/Users/someone/AppData/Local/Exports/very/long/folder/structure/export-definition.zip |",
	"",
	"- Saved to `C:/Users/someone/AppData/Local/Exports/very/long/folder/structure/export-definition-0123456789abcdef.zip` for later",
	// long unbroken inline-code token: no `/` or `-` to break at
	`- Hash \`${"0123456789abcdef".repeat(10)}\` end`,
	"",
	"```",
	`const longLine = "${"a".repeat(200)}";`,
	"```",
].join("\n");

export interface ScenarioNamedAction {
	name: string;
	run: (page: Page, slug: string) => Promise<void>;
	/**
	 * Optional test timeout in ms for this action (default: the global test
	 * timeout). Multi-step flows with several model computations and gizmo
	 * drags need more on CI runners with software rendering.
	 */
	timeout?: number;
}

export interface ScenarioActionConfig {
	slug: string;
	/**
	 * Optional pre-load setup steps executed after navigation but BEFORE
	 * waitForAppReady. Use this for anything the model needs to start
	 * loading at all — e.g. uploading a required input file.
	 * Runs in every test (smoke, visual, and interaction).
	 */
	setup?: (page: Page) => Promise<void>;
	/**
	 * Optional steps executed BEFORE navigation, e.g. `page.route` handlers
	 * that must be in place when the app fetches its settings.
	 * Runs in every test (smoke, visual, and interaction).
	 */
	beforeGoto?: (page: Page) => Promise<void>;
	/**
	 * Additional URL query parameters such as modelStateId or g (theme).
	 * These are appended to the test URL after the branch rewrite.
	 */
	params?: Record<string, string>;
	/**
	 * Per-example interaction steps executed after the model has fully loaded.
	 * When defined, an interaction test is generated in addition to the smoke
	 * and visual tests. When undefined, only smoke + visual tests run.
	 * Ignored when `namedActions` is set.
	 * @param page - Playwright Page
	 * @param slug - Use it to name snapshots: `${slug}-state-name`
	 */
	actions?: (page: Page, slug: string) => Promise<void>;
	/**
	 * Isolated interaction cases for this slug. Each entry is its own
	 * Playwright test (`interaction: <name>`). Prefer this over `actions`
	 * when cases need a fresh page (viewport sizes, independent asserts).
	 */
	namedActions?: ScenarioNamedAction[];
	/**
	 * Also run the interaction tests in the quick suite on deploys. Without
	 * it they run only in the full suite (nightly and on release). Smoke +
	 * visual of every slug run in the quick suite regardless.
	 */
	quickSuite?: boolean;
	/**
	 * Every load of this scene freezes the page for ~1.5 min on CI runners
	 * with software rendering (model sdr8euc1). Triples the test timeout and
	 * the waitForAppReady timeout for all tests of this slug.
	 */
	slowScene?: boolean;
}

/** Fields needed to open a scenario URL (smoke/visual or a dedicated API spec). */
export type ScenarioOpenConfig = Pick<
	ScenarioActionConfig,
	"slug" | "params" | "setup"
>;

export interface ScenarioApiActionConfig extends ScenarioOpenConfig {
	actions: ScenarioNamedAction[];
}

/**
 * SS-10922: settings agents are only honored on localhost or with a platform
 * login, so these scenarios mean nothing against a local dev server.
 */
function skipWhenSettingsAgentsAllowed() {
	const hostname = new URL(
		process.env.APPBUILDER_BASE_URL?.trim() ||
			"https://appbuilder.shapediver.com",
	).hostname;
	test.skip(
		hostname === "localhost" || hostname === "127.0.0.1",
		"settings agents are allowed on localhost, scenario needs a deployed, logged-out host",
	);
}

/**
 * SS-10922: no agent button at all. The default toolbar shows a disabled
 * placeholder "Agent" until the agent snapshot is taken, then removes it (no
 * agent) or renames it (agent). A count of 0 passes on the first poll, so wait
 * a moment first; after the wait, the counts must be 0.
 */
async function expectNoAgentButtons(page: Page, names: string[]) {
	// Give the agent toolbar time to settle (placeholder "Agent" removed or
	// renamed) before the zero-count checks below.
	await page.waitForTimeout(2000);
	const placeholder = page.getByRole("button", {name: "Agent", exact: true});
	await expect(placeholder).toHaveCount(0);
	for (const name of ["E2E Override", "E2E Override Only", ...names])
		await expect(page.getByRole("button", {name})).toHaveCount(0);
}

export const scenarioActions: ScenarioActionConfig[] = [
	...interactionExampleScenarios,
	{
		// The "Floor Plan" file parameter must be set before the model can load,
		// so it belongs in `setup` rather than `actions`.
		slug: "appbuilder-tutorial2-contextualui",
		quickSuite: true,
		setup: async (page) => {
			await getParameterElement(page, "Floor Plan")
				.locator('input[type="file"]')
				.setInputFiles(
					path.resolve(
						"tests/config/files/11B-AppBuilder_Tutorial2_ExampleInput.3dm",
					),
				);
		},
	},

	{
		// Image upload: FILE INPUT PARAMETER pattern.
		slug: "appbuilder-tutorial3-imagewidget",
		quickSuite: true,
		actions: async (page, slug) => {
			await waitForModelRecomputed(page, async () => {
				await getParameterElement(page, "Upload Your Image")
					.locator('input[type="file"]')
					.setInputFiles(path.resolve("tests/config/files/logo.png"));
			});
			await takeSnapshot(page, `${slug}-after-upload`);
		},
	},

	{
		// Slider parameter: the slider has no accessible label, so we target
		// the companion number textbox (TEXT INPUT PARAMETER pattern).
		slug: "appbuilder-tutorial4-charts",
		quickSuite: true,
		namedActions: [
			{
				name: "user actions complete successfully",
				run: async (page, slug) => {
					const input = getParameterElement(
						page,
						"Block to Edit",
					).getByRole("textbox");
					await waitForModelRecomputed(page, async () => {
						await input.fill("2");
						await input.press("Enter");
					});
					await takeSnapshot(page, `${slug}-block2`);
				},
			},
			{
				name: "failed computation shows its message once",
				run: failedComputationShowsMessageOnce,
			},
		],
	},

	{
		// EXPORT / DOWNLOAD pattern: assert that a file download is offered.
		slug: "11e-parameterandexportcontrols",
		quickSuite: true,
		actions: async (page, _slug) => {
			const downloadPromise = page.waitForEvent("download");
			await page.getByRole("button", {name: "Download File"}).click();
			const download = await downloadPromise;
			expect(download.suggestedFilename()).toMatch(
				/\.(3dm|obj|stl|step|iges)$/i,
			);
		},
	},

	{
		// ACTION BUTTON pattern: two buttons, each triggering a recompute.
		slug: "11f-actioncontrol",
		quickSuite: true,
		actions: async (page, slug) => {
			await waitForModelRecomputed(page, async () => {
				await page
					.getByRole("button", {name: "Small and blue"})
					.click();
			});
			await takeSnapshot(page, `${slug}-small-blue`);

			await waitForModelRecomputed(page, async () => {
				await page
					.getByRole("button", {name: "Tall and green"})
					.click();
			});
			await takeSnapshot(page, `${slug}-tall-green`);
		},
	},

	{
		// ACCORDION / STACK NAVIGATION pattern.
		slug: "11g-accordionandstackwidgets",
		quickSuite: true,
		actions: async (page, slug) => {
			await page.getByRole("button", {name: "Accordion"}).click();
			await page
				.getByRole("region", {name: "Accordion"})
				.waitFor({state: "visible"});
			await takeSnapshot(page, `${slug}-accordion`);

			await page.getByRole("button", {name: "Stack"}).click();
			await page
				.getByRole("button", {name: "Back"})
				.waitFor({state: "visible"});
			await takeSnapshot(page, `${slug}-stack`);
		},
	},

	{
		// ACTIVATION BUTTON + canvas click: activate the selection input,
		// then click a point in the viewport to make a selection.
		slug: "2d-selectioninput-tutorial1",
		quickSuite: true,
		actions: async (page, slug) => {
			await getParameterElement(page, "SelectBox")
				.getByRole("button")
				.click();

			const pos = await viewportCoords(page, 0.35, 0.5);
			await waitForModelRecomputed(page, async () => {
				await page.mouse.click(pos.x, pos.y);
			});
			await takeSnapshot(page, `${slug}-selection`);
		},
	},

	{
		// Click the rightmost box. The updated model sits higher in the view,
		// so a fixed canvas fraction lands in the empty space below the boxes.
		slug: "2e-selectioninput-tutorial2",
		quickSuite: true,
		actions: async (page, slug) => {
			await getParameterElement(page, "SelectBox")
				.getByRole("button")
				.click();

			const pos = await nodeScreenPoint(page, "box_3", [0.5, 0.5, 0.5]);
			await waitForModelRecomputed(page, async () => {
				await page.mouse.click(pos.x, pos.y);
			});
			await takeSnapshot(page, `${slug}-selection`);
		},
	},

	{
		// Minimal gumball example — just activate and snapshot.
		slug: "2f-minimalgumballexample",
		quickSuite: true,
		actions: async (page, slug) => {
			await getParameterElement(page, "GumballInput")
				.getByRole("button")
				.click();
			await takeSnapshot(page, `${slug}-activation`);
		},
	},

	{
		// Full gumball workflow: activate → drag geometry → confirm.
		slug: "2g-gumballinput-tutorial1",
		quickSuite: true,
		actions: async (page, slug) => {
			await getParameterElement(page, "GumballInput")
				.getByRole("button")
				.click();
			await takeSnapshot(page, `${slug}-activation`);

			// Drag from canvas centre slightly left
			const from = await viewportCoords(page, 0.5, 0.5);
			const to = await viewportCoords(page, 0.3, 0.5);
			await page.mouse.move(from.x, from.y);
			await page.mouse.down();
			await page.mouse.move(to.x, to.y, {steps: 10});
			await page.mouse.up();

			await waitForModelRecomputed(page, async () => {
				await getParameterElement(page, "GumballInput")
					.getByRole("button", {name: "Confirm"})
					.click();
			});
			await takeSnapshot(page, `${slug}-move`);
		},
	},

	{
		// Points input — activate only; no geometry interaction needed.
		slug: "2i-pointsinputsimpleexample",
		quickSuite: true,
		actions: async (page, slug) => {
			await getParameterElement(page, "Boundary")
				.getByRole("button")
				.click();
			await takeSnapshot(page, `${slug}-activation`);
		},
	},

	{
		// Points input with geometry constraints — navigate to the group first.
		slug: "2j-pointsinputgeometryconstraints",
		quickSuite: true,
		actions: async (page, slug) => {
			await page.getByRole("button", {name: "Group"}).click();
			await getParameterElement(page, "PointsInput")
				.getByRole("button")
				.click();
			await takeSnapshot(page, `${slug}-activation`);
		},
	},

	{
		// SLIDER PARAMETER pattern.
		slug: "beta-dynamicsliderstutorial",
		quickSuite: true,
		actions: async (page, slug) => {
			const input = getParameterElement(page, "SphereCount").getByRole(
				"textbox",
			);
			await waitForModelRecomputed(page, async () => {
				await input.fill("6");
				await input.press("Enter");
			});
			await takeSnapshot(page, `${slug}-count6`);
		},
	},

	{
		// SELECT / DROPDOWN PARAMETER pattern (Mantine Select).
		// The select trigger is exposed as a combobox, and the dropdown portal
		// renders outside the parameter container, so options must be queried
		// on `page`, not on the container.
		slug: "beta-dynamicvalueliststutorial",
		quickSuite: true,
		actions: async (page, slug) => {
			const input = getParameterElement(page, "FoodType").getByRole(
				"combobox",
			);
			await waitForModelRecomputed(page, async () => {
				await input.click();
				await page.getByRole("option", {name: "Vegetables"}).click();
			});
			await takeSnapshot(page, `${slug}-vegetables`);
		},
	},

	{
		// MULTILINE TEXT INPUT PARAMETER pattern.
		// Tab-blur triggers the Mantine onChange and the Grasshopper recompute.
		slug: "beta-multilinetextinput",
		quickSuite: true,
		actions: async (page, slug) => {
			const textarea = getParameterElement(
				page,
				"MultilineText",
			).getByRole("textbox");
			await waitForModelRecomputed(page, async () => {
				await textarea.fill("Default\nExample\nTest");
				await textarea.press("Tab");
			});
			await takeSnapshot(page, `${slug}-multiline`);
		},
	},

	{
		// SLIDER PARAMETER pattern — dynamic instances controller.
		slug: "beta-instancestutorial1-controller",
		quickSuite: true,
		actions: async (page, slug) => {
			const input = getParameterElement(page, "Count").getByRole(
				"textbox",
			);
			await waitForModelRecomputed(page, async () => {
				await input.fill("4");
				await input.press("Enter");
			});
			await takeSnapshot(page, `${slug}-count4`);
		},
	},

	{
		// 3D anchor: click the canvas centre to open the anchor overlay.
		// An empty click closes it again: the anchor is removed from the scene
		// and added back with only its preview icon. The anchor changes only
		// the root's data, so the rest of the scene keeps its versions and is
		// not converted again.
		slug: "beta-anchor3d",
		quickSuite: true,
		actions: async (page, slug) => {
			const childVersions = () =>
				page.evaluate(() =>
					(
						(window as any).SDV.sceneTree.root.children as {
							version: string;
						}[]
					).map((c) => c.version),
				);
			const before = await childVersions();
			expect(before.length).toBeGreaterThan(0);
			const pos = await viewportCoords(page, 0.5, 0.5);
			await page.mouse.click(pos.x, pos.y);
			await takeSnapshot(page, `${slug}-open`);
			const empty = await viewportCoords(page, 0.95, 0.95);
			await page.mouse.click(empty.x, empty.y);
			await takeSnapshot(page, `${slug}-closed`);
			expect(await childVersions()).toEqual(before);
		},
	},

	{
		// Camera action button: the button is disabled for the animation duration
		// (default 2500 ms) and re-enables when the movement completes.
		slug: "beta-cameraaction",
		quickSuite: true,
		actions: async (page, slug) => {
			const button = page.getByRole("button", {name: "Set Camera"});
			await button.click();

			await expect(button).toBeDisabled();
			await takeSnapshot(page, `${slug}-animating`);

			await expect(button).toBeEnabled();
			await takeSnapshot(page, `${slug}-done`);
		},
	},

	{
		// The app has three unlabeled tabs; Playwright indices are zero-based.
		slug: "7a-attributevisualization-3-2",
		quickSuite: true,
		actions: async (page, slug) => {
			// open the attributes tab (fourth tab in this model)
			const fourthTab = page.getByRole("tab").nth(3);
			await fourthTab.click();
			await expect(fourthTab).toHaveAttribute("aria-selected", "true");
			// the default attribute of the model is applied shortly after the
			// tab opens: wait for it, the snapshot shows the visualized attribute
			await expect(
				page.getByPlaceholder("Select an attribute"),
			).not.toHaveValue("");

			await takeSnapshot(page, `${slug}-attributes-visible`);

			// click on one of the attributes: the center of sphere "68", projected
			// at runtime (Viewer 3.24 frames this scene farther away)
			const pos = await nodeScreenPoint(page, "68", [0.5, 0.5, 0.5]);
			const selectCounts = await countSelectEvents(page);
			await page.mouse.click(pos.x, pos.y);
			await expect
				.poll(async () => (await selectCounts()).on)
				.toBeGreaterThan(0);
			await takeSnapshot(page, `${slug}-attribute-clicked`);
			// let late re-applied selections (React effects) arrive before counting
			await page.waitForTimeout(1000);
			// SS-10884: one click must lead to exactly one SELECT_ON (no re-applied selection)
			expect(await selectCounts()).toEqual({on: 1, off: 0});
		},
	},
	{
		slug: "textinput-resetvalue-3",
		actions: textInputResetValueActions,
	},
	{
		slug: "selectioninput-resetvalue-6",
		// Plain selection colors: the pulsing default effect never gives two
		// equal screenshots in a row.
		params: {g: "example-simple-interaction-colors.json"},
		actions: selectionInputResetValueActions,
	},
	{
		slug: "selectioninput-resetvalue-dynamic-3",
		params: {g: "example-simple-interaction-colors.json"},
		actions: selectionInputResetValueActions,
	},

	{
		// Modular cabinets (testing account). The "Edit Cabinets" selection is
		// driven by reset values: adding a cabinet via the "+" of the "Add
		// Cabinets" selection selects the new cabinet (reset value defined by the
		// overrides of the reference), changing a dimension keeps the selection
		// (the model stops sending the reset value), and adding another cabinet
		// selects the new one again.
		slug: "modularcabinets-test",
		quickSuite: true,
		// Settings file (served from public/) replacing the pulsing interaction
		// effects by plain colors, so that the snapshots are deterministic.
		params: {g: "example-simple-interaction-colors.json"},
		actions: async (page, slug) => {
			// Coordinates refer to the 1280x720 viewport of the "Desktop Chrome"
			// device used by the test project.
			// right "+" of the initial cabinet: the new cabinet gets selected
			let pos = await viewportCoords(page, 0.591, 0.464);
			await waitForModelRecomputed(page, async () => {
				await page.mouse.click(pos.x, pos.y);
			});
			await takeSnapshot(page, `${slug}-added`);

			// change the height of the selected cabinet: it stays selected
			await waitForModelRecomputed(page, async () => {
				const height = getParameterElement(page, "Height").getByRole(
					"textbox",
				);
				await height.fill("600");
				await height.press("Enter");
			});
			await takeSnapshot(page, `${slug}-height`);

			// right "+" of the selected cabinet: the third cabinet gets selected
			pos = await viewportCoords(page, 0.613, 0.169);
			await waitForModelRecomputed(page, async () => {
				await page.mouse.click(pos.x, pos.y);
			});
			await takeSnapshot(page, `${slug}-added-second`);
		},
	},
	{
		// Self-contained settings JSON (`g`); session is in the file, so the
		// spec must not also pass `?slug=` (that would create a second session).
		slug: "example-executeActions",
		quickSuite: true,
		params: {g: "example-executeActions.json"},
		actions: async (page, slug) => {
			const toolbar = page.getByLabel("execute-actions-toolbar");
			const buttons = toolbar.getByRole("button");
			const clickToolbar = async (oneBasedIndex: number) => {
				const button = buttons.nth(oneBasedIndex - 1);
				await waitForModelRecomputed(page, async () => {
					await button.click();
					await expect(button).toBeEnabled();
				});
				await takeSnapshot(page, `${slug}-toolbar-${oneBasedIndex}`);
			};

			await clickToolbar(2);
			await clickToolbar(1);
			await clickToolbar(3);
			await clickToolbar(4);
		},
	},
	{
		// Self-contained settings JSON (`g`); session is in the file, so the
		// spec must not also pass `?slug=` (that would create a second session).
		// SS-10342: the "assign" camera action fits cameras with `initialAutoAdjust`.
		slug: "example-cameraAssign",
		params: {g: "example-cameraAssign.json"},
		namedActions: scenarioCameraAssignNamedActions,
	},
	{
		// SS-10922: without a ShapeDiver login (the deployed e2e app is logged
		// out) settings agents (`agentOverride`, `appBuilderOverride.agents`) are
		// ignored. The model defines no agent in its App Builder output, so no
		// agent button appears.
		slug: "example-agent-override-logged-out",
		params: {g: "example-agent-override-logged-out.json"},
		actions: async (page) => {
			skipWhenSettingsAgentsAllowed();
			// the layout must be rendered, or the checks below pass trivially
			await expect(
				page.getByLabel("execute-actions-toolbar"),
			).toBeVisible();
			await expect(
				page.getByText("Use the bottom toolbar.", {exact: false}),
			).toBeVisible();
			await expectNoAgentButtons(page, ["E2E Layout Agent"]);
		},
	},
	{
		// SS-10922: `agentOverride` alone (no `appBuilderOverride`, no agent in
		// the model) must not create an agent button when logged out. The old
		// code synthesized an App Builder skeleton for this case.
		slug: "example-agent-override-only-logged-out",
		params: {g: "example-agent-override-only-logged-out.json"},
		actions: async (page) => {
			skipWhenSettingsAgentsAllowed();
			// positive control: the fallback parameter UI rendered (its
			// "Geometry" accordion is collapsed, so check the header)
			await expect(
				page.getByRole("button", {name: "Geometry"}),
			).toBeVisible();
			await expectNoAgentButtons(page, []);
		},
	},
	{
		// SS-10367: hostedAgent iframe uses the same Paper chrome as other
		// standard widgets (rounded corners, border, no shadow). Point the
		// frame at a public page so no agent server is required; the chrome
		// is on the parent Paper around it.
		slug: "example-agent-iframe",
		params: {
			g: "example-agent-iframe.json",
			agentUrl: "https://example.com/",
		},
		actions: async (page) => {
			const frame = page.getByTitle("Bookshelf agent");
			await expect(frame).toBeVisible();
			const paper = frame.locator("xpath=..");
			await expect(paper).toHaveClass(/mantine-Paper-root/);
			const radius = await paper.evaluate(
				(el) => getComputedStyle(el).borderRadius,
			);
			const shadow = await paper.evaluate(
				(el) => getComputedStyle(el).boxShadow,
			);
			const borderStyle = await paper.evaluate(
				(el) => getComputedStyle(el).borderTopStyle,
			);
			expect(radius).not.toBe("0px");
			expect(borderStyle).toBe("solid");
			expect(shadow).toBe("none");
		},
	},
	{
		// Self-contained settings JSON (`g`); session is in the file, so the
		// spec must not also pass `?slug=` (that would create a second session).
		// SS-10797: wide markdown (table, long inline code / URL, code block)
		// stays inside the text widget: tables and `pre` scroll inside it,
		// inline content wraps, nothing widens the widget or its container.
		slug: "example-markdown-overflow",
		params: {g: "example-markdown-overflow.json"},
		actions: async (page) => {
			const container = getStandardContainer(page, "right");
			const scrollContainers = container.locator(
				".mantine-TableScrollContainer-scrollContainer",
			);
			await expect(scrollContainers).toHaveCount(3);
			const widget = scrollContainers
				.first()
				.locator(
					"xpath=ancestor::*[contains(@class,'mantine-Paper-root')][1]",
				);
			await expect(widget).toBeVisible();

			const m = await widget.evaluate((paper) => {
				const right = (el: Element) => el.getBoundingClientRect().right;
				const scrollSelector =
					".mantine-TableScrollContainer-scrollContainer";
				const topLevel = (el: Element) => !el.closest("li");
				const scrollers = [
					...paper.querySelectorAll(scrollSelector),
				].filter(topLevel);
				const nestedScroller = paper.querySelector(
					`li ${scrollSelector}`,
				);
				const nestedPre = paper.querySelector("li pre");
				// a block's right edge doesn't move when content spills out
				const liOverflows = [...paper.querySelectorAll("li")].map(
					(li) => li.scrollWidth - li.clientWidth,
				);
				const info = (el: Element) => ({
					scrollWidth: el.scrollWidth,
					clientWidth: el.clientWidth,
					right: right(el),
				});
				const smallScroller = scrollers[1];
				const smallTable = smallScroller.querySelector("table")!;
				const code = paper.querySelector("li code:not(pre code)");
				const link = paper.querySelector(
					'a[href^="https://example.com"]',
				);
				const pre = [...paper.querySelectorAll("pre")].find(topLevel);
				const paragraphCode = [
					...paper.querySelectorAll("p > code"),
				].find(topLevel);
				const paragraphWord = [...paper.querySelectorAll("p")].find(
					(p) => p.textContent?.includes("wwwwwwwwww"),
				);
				return {
					paragraphCode: paragraphCode ? info(paragraphCode) : null,
					paragraphWord: paragraphWord ? info(paragraphWord) : null,
					preOverflowX: pre ? getComputedStyle(pre).overflowX : null,
					nestedPreOverflowX: nestedPre
						? getComputedStyle(nestedPre).overflowX
						: null,
					liOverflows,
					nestedScroller: nestedScroller
						? info(nestedScroller)
						: null,
					nestedPre: nestedPre ? info(nestedPre) : null,
					widgetRight: right(paper),
					widget: info(paper),
					markdownRoot: info(paper.firstElementChild!),
					wideTable: info(scrollers[0]),
					smallTable: info(smallScroller),
					smallTableWidth: smallTable.getBoundingClientRect().width,
					smallScrollerWidth:
						smallScroller.getBoundingClientRect().width,
					code: code ? info(code) : null,
					link: link ? info(link) : null,
					pre: pre ? info(pre) : null,
				};
			});
			const containerMetrics = await container.evaluate((el) => ({
				scrollWidth: el.scrollWidth,
				clientWidth: el.clientWidth,
			}));
			const tolerance = 1;

			// wide table scrolls inside the widget
			expect(m.wideTable.scrollWidth).toBeGreaterThan(
				m.wideTable.clientWidth,
			);
			expect(m.wideTable.right).toBeLessThanOrEqual(
				m.widgetRight + tolerance,
			);

			// small table fits and fills its container
			expect(m.smallTable.scrollWidth).toBeLessThanOrEqual(
				m.smallTable.clientWidth + tolerance,
			);
			expect(
				Math.abs(m.smallTableWidth - m.smallScrollerWidth),
			).toBeLessThanOrEqual(2);
			expect(
				Math.abs(m.smallTableWidth - m.markdownRoot.clientWidth),
			).toBeLessThanOrEqual(2);

			// long inline code and a long word in plain paragraphs wrap
			expect(m.paragraphCode).not.toBeNull();
			expect(m.paragraphCode!.right).toBeLessThanOrEqual(
				m.widgetRight + tolerance,
			);
			expect(m.paragraphWord).not.toBeNull();
			expect(m.paragraphWord!.scrollWidth).toBeLessThanOrEqual(
				m.paragraphWord!.clientWidth + tolerance,
			);

			// code blocks scroll rather than clip or grow
			expect(m.preOverflowX).toBe("auto");
			expect(m.nestedPreOverflowX).toBe("auto");

			// long inline code and URL wrap inside the widget
			expect(m.code).not.toBeNull();
			expect(m.code!.right).toBeLessThanOrEqual(
				m.widgetRight + tolerance,
			);
			expect(m.link).not.toBeNull();
			expect(m.link!.right).toBeLessThanOrEqual(
				m.widgetRight + tolerance,
			);

			// code block scrolls inside the widget
			expect(m.pre).not.toBeNull();
			expect(m.pre!.scrollWidth).toBeGreaterThan(m.pre!.clientWidth);
			expect(m.pre!.right).toBeLessThanOrEqual(m.widgetRight + tolerance);

			// code block and table nested in list items scroll inside the widget
			expect(m.nestedPre).not.toBeNull();
			expect(m.nestedPre!.scrollWidth).toBeGreaterThan(
				m.nestedPre!.clientWidth,
			);
			expect(m.nestedPre!.right).toBeLessThanOrEqual(
				m.widgetRight + tolerance,
			);
			expect(m.nestedScroller).not.toBeNull();
			expect(m.nestedScroller!.scrollWidth).toBeGreaterThan(
				m.nestedScroller!.clientWidth,
			);
			expect(m.nestedScroller!.right).toBeLessThanOrEqual(
				m.widgetRight + tolerance,
			);
			expect(m.liOverflows.length).toBeGreaterThan(0);
			for (const liOverflow of m.liOverflows) {
				expect(liOverflow).toBeLessThanOrEqual(tolerance);
			}

			// nothing widens the widget or the container
			expect(m.markdownRoot.scrollWidth).toBeLessThanOrEqual(
				m.markdownRoot.clientWidth + tolerance,
			);
			expect(m.widget.scrollWidth).toBeLessThanOrEqual(
				m.widget.clientWidth + tolerance,
			);
			expect(containerMetrics.scrollWidth).toBeLessThanOrEqual(
				containerMetrics.clientWidth + tolerance,
			);
		},
	},
	{
		// SS-10797: a wide table / long code line in an assistant reply of the
		// agent widget must not widen the chat bubble. The LLM is stubbed with
		// a Chat Completions response, so no OpenAI call and no real key.
		slug: "example-agent-markdown-overflow",
		params: {
			g: "example-agent-markdown-overflow.json",
			openaiApiKey: "e2e-fake-key",
			// empty is not nullish: skips the VITE_LANGFUSE_* env fallback
			langfusePublicKey: "",
			langfuseSecretKey: "",
		},
		beforeGoto: async (page) => {
			const unexpected: string[] = [];
			unexpectedOpenAiRequests.set(page, unexpected);
			// host only: the app's own langfuse module URLs must still load
			await page.route(/^https?:\/\/[^/]*langfuse[^/]*\//i, (route) => {
				unexpected.push(
					`${route.request().method()} ${route.request().url()}`,
				);
				return route.abort();
			});
			await page.route(/^https:\/\/([^/]+\.)?openai\.com\//, (route) => {
				const request = route.request();
				const url = new URL(request.url());
				const cors = {
					"access-control-allow-origin": "*",
					"access-control-allow-headers": "*",
					"access-control-allow-methods": "POST, OPTIONS",
				};
				if (request.method() === "OPTIONS") {
					return route.fulfill({status: 204, headers: cors});
				}
				if (
					url.hostname !== "api.openai.com" ||
					url.pathname !== "/v1/chat/completions"
				) {
					unexpected.push(`${request.method()} ${request.url()}`);
					return route.abort();
				}
				return route.fulfill({
					status: 200,
					headers: cors,
					contentType: "application/json",
					body: JSON.stringify({
						id: "chatcmpl-e2e",
						object: "chat.completion",
						created: 1700000000,
						model: "gpt-4o-mini",
						choices: [
							{
								index: 0,
								finish_reason: "stop",
								message: {
									role: "assistant",
									content: JSON.stringify({
										summaryAndReasoning:
											AGENT_MARKDOWN_OVERFLOW_REPLY,
										parameterUpdates: [],
									}),
									refusal: null,
								},
							},
						],
						usage: {
							prompt_tokens: 1,
							completion_tokens: 1,
							total_tokens: 2,
						},
					}),
				});
			});
		},
		actions: async (page) => {
			const container = getStandardContainer(page, "right");
			await container
				.getByPlaceholder("Ask a question")
				.fill("Show me the exports");
			await container.getByRole("button", {name: "Go"}).click();

			const scroller = container
				.locator(".mantine-TableScrollContainer-scrollContainer")
				.first();
			await expect(scroller).toBeVisible({timeout: 30_000});
			// the Paper around the markdown of the assistant message
			const bubble = scroller.locator(
				"xpath=ancestor::*[contains(@class,'mantine-Paper-root')][1]",
			);

			const m = await bubble.evaluate((paper) => {
				const right = (el: Element) => el.getBoundingClientRect().right;
				// the message area: the ScrollArea viewport clips the
				// messages, so it is the real boundary (the widget card
				// adds ~16px padding around it that overflow would hide in)
				const area = paper.closest(".mantine-ScrollArea-viewport");
				const scroller = paper.querySelector(
					".mantine-TableScrollContainer-scrollContainer",
				)!;
				const pre = paper.querySelector("pre");
				const codes = [
					...paper.querySelectorAll("li code:not(pre code)"),
				];
				return {
					areaFound: !!area,
					widgetRight: area ? right(area) : 0,
					codeCount: codes.length,
					codeRights: codes.map(right),
					bubbleRight: right(paper),
					bubbleScrollWidth: paper.scrollWidth,
					bubbleClientWidth: paper.clientWidth,
					tableScrollWidth: scroller.scrollWidth,
					tableClientWidth: scroller.clientWidth,
					tableRight: right(scroller),
					preOverflowX: pre ? getComputedStyle(pre).overflowX : null,
					preRight: pre ? right(pre) : null,
					preScrollWidth: pre?.scrollWidth ?? 0,
					preClientWidth: pre?.clientWidth ?? 0,
				};
			});
			const tolerance = 1;
			// fail instead of silently passing against a missing boundary
			expect(m.areaFound, "ScrollArea viewport around the bubble").toBe(
				true,
			);
			// the boundary itself stays on the page, so it can't widen along
			expect(m.widgetRight).toBeLessThanOrEqual(
				page.viewportSize()!.width + tolerance,
			);

			// The message Paper is a flex item whose min-width is "auto"
			// without `miw={0}`: it grows to the widest markdown content, so
			// its right edge ends up past the widget (fails without the fix).
			expect(m.bubbleRight).toBeLessThanOrEqual(
				m.widgetRight + tolerance,
			);
			// Soft check: the Paper's own content doesn't overflow it. Without
			// the fix the Paper is already widened, so this alone would pass.
			expect(m.bubbleScrollWidth).toBeLessThanOrEqual(
				m.bubbleClientWidth + tolerance,
			);
			// The table scrolls inside the Paper. Without the fix the scroll
			// container grows with the table, so it would not overflow at all.
			expect(m.tableScrollWidth).toBeGreaterThan(m.tableClientWidth);
			expect(m.tableRight).toBeLessThanOrEqual(m.widgetRight + tolerance);
			// Fenced code scrolls: same reasoning, the `pre` would grow with
			// its longest line instead of scrolling.
			expect(m.preOverflowX).toBe("auto");
			expect(m.preScrollWidth).toBeGreaterThan(m.preClientWidth);
			expect(m.preRight).not.toBeNull();
			expect(m.preRight!).toBeLessThanOrEqual(m.widgetRight + tolerance);
			// Long inline code (a path with break points and a 160-char
			// unbroken token) is an inline box: its right edge grows with the
			// text unless the Paper is constrained and the code wraps.
			expect(m.codeCount).toBe(2);
			for (const codeRight of m.codeRights) {
				expect(codeRight).toBeLessThanOrEqual(
					m.widgetRight + tolerance,
				);
			}

			expect(
				unexpectedOpenAiRequests.get(page),
				"requests to OpenAI or Langfuse that the stub does not cover",
			).toEqual([]);
		},
	},
	{
		// Self-contained settings JSON (`g`); session is in the file, so the
		// spec must not also pass `?slug=` (that would create a second session).
		slug: "example-actionSlots-selection",
		params: {g: "example-actionSlots-selection.json"},
		actions: actionSlotsSelectionActions,
	},
	{
		// Self-contained settings JSON (`g`); session is in the file, so the
		// spec must not also pass `?slug=` (that would create a second session).
		slug: "example-actionSlots",
		params: {g: "example-actionSlots.json"},
		actions: actionSlotsActions,
	},
	{
		// Self-contained settings JSON (`g`); sessions are in the file, so the
		// spec must not also pass `?slug=` (that would create another session).
		// SS-10247: `transformations` and `name` of App output sessions.
		slug: "example-session-transformations",
		params: {g: "example-session-transformations.json"},
		actions: sessionTransformationsActions,
	},
	{
		// Self-contained settings JSON (`g`); session is in the file, so the
		// spec must not also pass `?slug=` (that would create a second session).
		slug: "example-actionSlots-parameter",
		params: {g: "example-actionSlots-parameter.json"},
		namedActions: actionSlotsParameterNamedActions,
	},
	{
		// Self-contained settings JSON (`g`); session is in the file, so the
		// spec must not also pass `?slug=` (that would create a second session).
		// SS-10216: `overrides.decimalplaces` of parameter refs and controls.
		slug: "example-decimalplaces",
		params: {g: "example-decimalplaces.json"},
		actions: decimalplacesSettingActions,
	},
	{
		slug: "selection-parameter-variations",
		quickSuite: true,
		// Settings file (served from public/) replacing the pulsing interaction
		// effects by plain colors, so that the snapshots are deterministic.
		params: {g: "example-simple-interaction-colors.json"},
		actions: async (page, slug) => {
			// Coordinates refer to the 1280x720 viewport of the "Desktop Chrome"
			// device used by the test project. Window rows from top to bottom:
			// Floor_3 (y 0.181), Floor_1 (y 0.560), Floor_0 (y 0.751).
			const toolbar = page.getByLabel("Interaction toolbar");
			const menuButton = toolbar.getByRole("button", {
				name: "Selection",
				exact: true,
			});
			const confirmButton = toolbar.getByRole("button", {
				name: "Confirm",
			});
			const menu = page.locator(".mantine-Popover-dropdown", {
				hasText: /Selection \(/,
			});
			// Activates a selection parameter via the "Selection" menu of the
			// interaction toolbar. While a selection is active, the menu can only
			// be closed by clicking the canvas.
			const activateSelection = async (name: string) => {
				await menuButton.click();
				await menu.getByText(new RegExp(`^${name}`)).click();
				const canvas = await viewportCoords(page, 0.521, 0.417);
				await page.mouse.click(canvas.x, canvas.y);
				await menu.waitFor({state: "hidden"});
			};

			// Confirm/Cancel are not offered while no selection is being edited
			await expect(confirmButton).toHaveCount(0);

			// always-active "Window Selection" (max 1): the click is committed
			// immediately
			let pos = await viewportCoords(page, 0.395, 0.181);
			await waitForModelRecomputed(page, async () => {
				await page.mouse.click(pos.x, pos.y);
			});
			await takeSnapshot(page, `${slug}-window`);

			// "Ground Floor Selection" (min 2, max 4) via the toolbar menu: two
			// windows, confirmed explicitly
			await activateSelection("Ground Floor Selection");
			await expect(confirmButton).toBeDisabled();
			pos = await viewportCoords(page, 0.395, 0.751);
			await page.mouse.click(pos.x, pos.y);
			pos = await viewportCoords(page, 0.603, 0.751);
			await page.mouse.click(pos.x, pos.y);
			await expect(confirmButton).toBeEnabled();
			await waitForModelRecomputed(page, async () => {
				await confirmButton.click();
			});
			// the selection is deactivated after the confirmation
			await expect(confirmButton).toHaveCount(0);
			await takeSnapshot(page, `${slug}-ground-floor`);

			// "First Floor Selection" (min 1, max 1) via the toolbar menu: the
			// click is committed immediately
			await activateSelection("First Floor Selection");
			pos = await viewportCoords(page, 0.395, 0.56);
			await waitForModelRecomputed(page, async () => {
				await page.mouse.click(pos.x, pos.y);
			});
			await takeSnapshot(page, `${slug}-first-floor`);
		},
	},
	{
		// Self-contained settings JSON (`g`); session is in the file, so the
		// spec must not also pass `?slug=` (that would create a second session).
		slug: "example-mobileFallback",
		params: {g: "example-mobileFallback.json"},
		namedActions: exampleMobileFallbackNamedActions,
	},
	{
		// Same remapping as example-mobileFallback; Grid has no burger.
		slug: "example-mobileFallback-grid",
		params: {g: "example-mobileFallback-grid.json"},
		namedActions: exampleMobileFallbackGridNamedActions,
	},
	{
		slug: "example-mobileFallback-tabs",
		params: {g: "example-mobileFallback-tabs.json"},
		namedActions: exampleMobileFallbackTabsNamedActions,
	},
	{
		slug: "example-mobileFallback-anchors",
		params: {g: "example-mobileFallback-anchors.json"},
		namedActions: exampleMobileFallbackAnchorsNamedActions,
	},
	{
		// Anchor image widgets falling back into top (horizontal) and right.
		slug: "example-mobileFallback-images",
		params: {g: "example-mobileFallback-images.json"},
		namedActions: exampleMobileFallbackImagesNamedActions,
	},
	{
		slug: "example-mobileFallback-keepBottom",
		params: {g: "example-mobileFallback-keepBottom.json"},
		namedActions: exampleMobileFallbackKeepBottomNamedActions,
	},
	{
		// Self-contained settings JSON (`g`); session is in the file, so the
		// spec must not also pass `?slug=` (that would create a second session).
		// Database-backed selects over fake CSV/JSON databases from public/,
		// plus one `source` parameter on the built-in dummy scrolling API.
		// Root-relative database hrefs are resolved against the branch deploy.
		slug: "example-filterableDatabase-selects",
		slowScene: true,
		params: {g: "example-filterableDatabase-selects.json"},
		beforeGoto: (page) =>
			routeSettingsHrefsToAppBase(
				page,
				"example-filterableDatabase-selects.json",
			),
		namedActions: scenarioFilterableDatabaseNamedActions,
	},
	{
		// Same model, plain-items select widgets (no database, no scrolling
		// API): display names, colors, tooltips, hidden items, commits.
		slug: "example-select-widgets",
		slowScene: true,
		params: {g: "example-select-widgets.json"},
		namedActions: scenarioSelectWidgetsNamedActions,
	},
	{
		// Same model, SS-10264: a database behind every select type, no
		// filters, itemData patches over database rows.
		slug: "example-filterableDatabase-all-types",
		slowScene: true,
		params: {g: "example-filterableDatabase-all-types.json"},
		beforeGoto: (page) =>
			routeSettingsHrefsToAppBase(
				page,
				"example-filterableDatabase-all-types.json",
			),
		namedActions: scenarioFilterableDatabaseAllTypesNamedActions,
	},
	{
		// Same model, SS-10229: database selects keep filters, search, loaded
		// pages, and scroll offset when their container closes, their tab
		// switches, their toolbar popover closes, or the navbar collapses.
		slug: "example-filterableDatabase-persistence",
		slowScene: true,
		params: {g: "example-filterableDatabase-persistence.json"},
		beforeGoto: (page) =>
			routeSettingsHrefsToAppBase(
				page,
				"example-filterableDatabase-persistence.json",
			),
		namedActions: scenarioFilterableDatabasePersistenceNamedActions,
	},
	{
		// SS-10192: selection actions. Without `parameter`, toolbar buttons
		// change the root selecton/selectoff selection. With `parameter`,
		// they change the SelectBox selection parameter.
		slug: "example-selectionAction",
		params: {g: "example-selectionAction.json"},
		namedActions: scenarioSelectionActionNamedActions,
	},
	{
		// String parameters as selects; Grasshopper sends the select
		// settings (echoes the "Settings" parameter into TextInput overrides).
		slug: "stringselect-10",
		namedActions: scenarioStringSelectNamedActions,
	},
];

/** Fast lookup by slug */
export const scenarioActionById = new Map<string, ScenarioActionConfig>(
	scenarioActions.map((c) => [c.slug, c]),
);

# App Builder 1.13

This release makes interaction parameters work without a confirm step, adds a `selection` action and computation action slots on parameter controls, connects App Builder to locally served Grasshopper documents, extends the agent tools, and fixes many issues around interactions, value sources, and containers.

New features:

- Add the `automaticSceneUpdate` setting for always-active interaction parameters (rectangle transform, gumball, drawing, and dragging): changes are sent automatically instead of waiting for Confirm. Parameter changes are now queued by a global scheduler, so interactions, accept/reject mode, and imports apply them in a consistent order.
- Dragging parameters support `alwaysActive`. An always-active dragging parameter without a presentation is shown in the toolbar, pauses while another interaction runs, and Clear resets it to the default value. The dragging toolbar follows the gumball rules: no menu that cannot be toggled, and one Confirm, Cancel, and Clear button for all dragging parameters.
- Exclusive rectangle transforms: hovering an object shows a preview, and an object can be selected and moved in a single gesture. Each viewport keeps its own selection.
- Add the `selection` action to select and deselect nodes, either in the root scene selection or in a specific interaction parameter (selection, gumball, or rectangle transform). A selection action in a slot follows the click that triggered it.
- Parameter controls can define the `computationstart`, `computationend`, and `computationerror` action slots. They run only for computations that change that parameter, and `computationend` runs once the resulting scene, including its instances, exists.
- Override `decimalplaces` of slider parameters through `overrides`, to show fewer decimal places than the model defines.
- Filterable databases work with every select component type, can be combined with regular items, and keep their active filters and opened folders when the control unmounts or goes idle.
- Containers that render nothing are hidden.
- Local Grasshopper development: App Builder reloads when the local Grasshopper document is saved (also through a Cloudflare quick tunnel), and instance and session slugs are resolved on the local Grasshopper server first, so other local documents can be used as instances and sessions.
- Agent tools: add a generic `get_output` tool (replacing `get_metric`), support selection parameters in the parameter tools, report how a value was snapped or adjusted when setting parameter values, and refresh the agent's JWT token. `ask_user_question` can be allowed or blocked in the agent settings; the tool itself is run by the agent.

Improvements:

- A camera action skips `direction` on perspective cameras and `fov` on orthographic cameras with a warning, and the action schema rejects explicit type conflicts.
- Fit the assigned camera when `initialAutoAdjust` is set.
- The `iframe` and `hostedAgent` widgets use the same styles as other widgets, without a shadow.
- Anchor images fill mobile fallback containers.
- Update the WebMCP types to the new `Tool` interface.
- Update the ShapeDiver viewer to version 3.23.0, Mantine to 9.7, Sentry to 11, and other dependencies, and upgrade ESLint to version 10.
- Override `minimatch` with version 11 to fix CVE-2026-118764.
- New documentation for sessions and instances, value sources, and the load, computation, and export flows.

Bug fixes:

- Fix `resetValue` not being registered.
- Fix the viewer getting slow when moving objects with the gumball, and re-selection issues.
- Fix a toolbar closing, and a points input crashing in a toolbar, when using interaction parameters.
- A click on a draggable object no longer moves it, and objects that are App Builder instances can be dragged.
- Always-active transforms pause their hover, preview, and gizmo while another interaction runs, and ignore rounding errors while at rest.
- Do not select a group whose maximum is below 1.
- Interaction parameter colors set to `null` no longer show the default effect, and invalid interaction effects are ignored instead of crashing the configurator.
- Resolve one shared value source per target session, and upload a single sdTF when sources select different chunks.
- Show each failed computation message once.
- Fix the camera used for screenshots in the set parameter values action.
- Fix hidden containers in the app shell template, item search in select components, and artwork reloads in the filterable database.
- Ignore `genericTools` and `specificTools` in the agent configuration when they are not arrays, instead of crashing.

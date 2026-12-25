# Ask panel capabilities and entity panel patterns

## Delivered in this pass

- Ordinary panel opens while Ask is active resolve against a docked workspace panel when one exists. When Ask is the only open panel, a normal panel uses the layout mode's ordinary docked placement instead of becoming another floating group.
- Ask refresh now requires a live body refresh callback and reports an unsupported refresh honestly. Schema chart and direct entity bodies register their existing queued refresh functions, preserving coalescing and status behavior. MVC master and edit panels retain their immediate refresh path.
- `openFirstRecord` reads the first rendered MVC master row and opens it through the normal edit-panel opener, so the selected record matches the displayed order.
- MVC edit form Ask saves still pass through the configured confirmation gate and submit the live form. The form's validation errors return to Ask, and a missing form is reported as a failed save.
- Active MVC/direct tabs deepen their existing blue/green tint. Ask's floating size and text are slightly smaller.
- Dashboard Template patterns reused in View Template include schema-backed query conditions, dynamic fields, refresh/export toolbars, list/chart toggles, and persisted per-panel settings. Predefined chart panels retain their numeric value picker, including alternatives such as amount and forecast.
- Entity Diagram now embeds a read-only data view for its selected entity. It reuses the direct entity body's schema-backed filters, query builder, field/group selectors, list/chart display, and queued refresh.
- Direct entity panels now expose the Dashboard-style View / Lookup / Graph / Search mode bar. Lookup targets one schema-declared field, Search spans the entity's fields, Graph opens the existing grouped chart, and View retains the current form plus list/chart preference. Mode and lookup field selection persist with the current panel; switching modes does not open another panel or refetch its rows.

## Remaining integration

- MVC master/edit panels remain on their controller-provided View surface. Lookup, Graph, and Search are available in direct entity panels and the Entity Diagram's selected-entity data surface, while the MVC forms keep their existing Ask and submit behavior.
- Named contact updates keep the existing exact-name preference, unique substring resolution (including first-name-only requests), ambiguity clarification, and confirmation gate. No server resolver changes were needed in this pass.

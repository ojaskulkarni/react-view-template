// --------------------------------------------- related entities
// The schema-driven related-entities selection (Dec 24, 2026,
// Phase 3): given the ACTIVE entity (the one an open MVC master
// or direct panel hosts) and the canonical schema document, the
// compact group of entities related to it — one entry per
// relation in EITHER direction:
//
//   - outgoing: this entity's field references the other entity
//     ("Users → Contacts via contact_id");
//   - incoming: the other entity's field references this one
//     ("Periods → Businesses via business_id", seen from
//     Businesses).
//
// Each entry carries everything an opener needs: the target
// entity's key/title, the relation field, and the target's
// mvcEntity link (non-null → the entry opens the target's MVC
// master panel; null → the direct entity panel). This is the
// SCHEMA graph's view; the launcher's older Related block
// (mvc-core's launcherRelatedEntries) is the MANIFEST graph's
// view of the same idea — the two coexist because the manifest
// only knows hosted entities, while the schema knows all of
// them. Pure; the Launcher and the schema panels render it.
//
// NEW file (Dec 24, 2026).

import {
  entityByKey,
  relatedEntities,
  schemaEntityForPanelKey,
  type EntitySchemaDoc,
} from "./entity-schema";

/** One related-entity entry: the target entity plus how the
 * active entity reaches it. */
export interface RelatedEntityEntry {
  /** The target's schema entity key. */
  entityKey: string;
  /** The target's display title. */
  title: string;
  /** The relation field (on the source entity of the relation). */
  field: string;
  /** "outgoing" — the active entity holds the field;
   * "incoming" — the target entity holds it. */
  direction: "outgoing" | "incoming";
  /** The target's manifest key when the MVC app hosts it. */
  mvcEntity: string | null;
  /** The compact label a list renders: "Contacts via contact_id". */
  viaLabel: string;
}

/** The related-entity entries for an active entity key (a
 * SCHEMA key). Unknown key → no entries. Order: outgoing first
 * (schema relation order), then incoming (document order). */
export function relatedEntityEntries(doc: EntitySchemaDoc, activeEntityKey: string): RelatedEntityEntry[] {
  const active = entityByKey(doc, activeEntityKey);
  if (!active) return [];
  const { outgoing, incoming } = relatedEntities(doc, active);
  const entries: RelatedEntityEntry[] = [];
  for (const { relation, target } of outgoing) {
    if (!target) continue;
    entries.push({
      entityKey: target.key,
      title: target.title,
      field: relation.field,
      direction: "outgoing",
      mvcEntity: target.mvcEntity,
      viaLabel: `${target.title} via ${relation.field}`,
    });
  }
  for (const { from, relation } of incoming) {
    entries.push({
      entityKey: from.key,
      title: from.title,
      field: relation.field,
      direction: "incoming",
      mvcEntity: from.mvcEntity,
      viaLabel: `${from.title} via ${relation.field}`,
    });
  }
  return entries;
}

/** The related entries for an active PANEL key (a descriptor's
 * recordKind — a manifest key like "entries", or a schema key):
 * resolved to its schema entity first (schemaEntityForPanelKey),
 * so the launcher can ask with whatever key the active panel
 * carries. */
export function relatedEntriesForPanelKey(doc: EntitySchemaDoc, panelKey: string | undefined): RelatedEntityEntry[] {
  if (!panelKey) return [];
  const entity = schemaEntityForPanelKey(doc, panelKey);
  return entity ? relatedEntityEntries(doc, entity.key) : [];
}

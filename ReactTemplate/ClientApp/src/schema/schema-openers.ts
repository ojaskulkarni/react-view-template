// ---------------------------------------------- schema openers
// The open paths for the schema-driven panels (Dec 24, 2026,
// Phase 3): every "open this entity" gesture — the ER diagram's
// node click, a related-entities entry, the direct panel's own
// related chips — resolves through openSchemaEntity, which
// applies the category rule:
//
//   - the entity has an MVC pair (mvcEntity set) → its MVC
//     MASTER panel, through the existing openers/mvc-core
//     focus-or-create path (openMvcMaster);
//   - otherwise → the DIRECT entity panel (category 3), through
//     the facade with the full descriptor direct-entity-core
//     builds (recordKind carries the entity, like mvc bodies).
//
// NEW file (Dec 24, 2026).

import { facadeRef } from "../panels/facade";
import { openMvcMaster, openRegisteredPanel } from "../panels/openers";
import { entityByKey, type EntitySchemaDoc, type SchemaEntity } from "./entity-schema";
import { directEntityDescriptor, type MasterRef } from "./direct-entity-core";

/** Open (or focus) the ER diagram panel. */
export function openErDiagram(): void {
  openRegisteredPanel("er-diagram");
}

/** Open (or focus) an entity's direct panel, optionally as the
 * detail of a master record. */
export function openDirectEntity(entity: SchemaEntity, master: MasterRef | null = null): void {
  facadeRef.current?.openPanel(directEntityDescriptor(entity, master));
}

/** Open an entity by schema key, applying the category rule
 * (MVC master when hosted, direct panel otherwise). Unknown
 * keys open nothing. */
export function openSchemaEntity(doc: EntitySchemaDoc, entityKey: string): void {
  const entity = entityByKey(doc, entityKey);
  if (!entity) return;
  if (entity.mvcEntity) openMvcMaster(entity.mvcEntity);
  else openDirectEntity(entity);
}

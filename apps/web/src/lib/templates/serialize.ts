import {
  MVP_TEMPLATE_VARIABLES,
  type TemplateBinding,
  type TemplateVariable,
  type TemplateVariableValues,
} from "@video-studio/core";
import { safeJsonParse } from "@video-studio/core";

export type TemplateRow = {
  id: string;
  name: string;
  origin: string;
  snapshotJson: string;
  variablesJson: string;
  bindingsJson: string;
  assetIdsJson: string;
  createdAt: Date;
  updatedAt: Date;
};

export function parseTemplateVariables(raw: string): TemplateVariable[] {
  const parsed = safeJsonParse<TemplateVariable[]>(raw);
  return parsed.ok ? parsed.value : [...MVP_TEMPLATE_VARIABLES];
}

export function parseTemplateBindings(raw: string): TemplateBinding[] {
  const parsed = safeJsonParse<TemplateBinding[]>(raw);
  return parsed.ok ? parsed.value : [];
}

export function parseTemplateAssetIds(raw: string): string[] {
  const parsed = safeJsonParse<string[]>(raw);
  return parsed.ok ? parsed.value : [];
}

export function parseVariableValues(raw: string): TemplateVariableValues {
  const parsed = safeJsonParse<TemplateVariableValues>(raw);
  return parsed.ok ? parsed.value : {};
}

export function templateListItem(row: TemplateRow) {
  return {
    id: row.id,
    name: row.name,
    origin: row.origin,
    variables: parseTemplateVariables(row.variablesJson),
    updatedAt: row.updatedAt,
  };
}

export function templateDetail(row: TemplateRow) {
  return {
    ...templateListItem(row),
    bindings: parseTemplateBindings(row.bindingsJson),
    assetIds: parseTemplateAssetIds(row.assetIdsJson),
    snapshotJson: row.snapshotJson,
    createdAt: row.createdAt,
  };
}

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
  posterPath?: string | null;
  posterAtSec?: number | null;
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
  const parsed = safeJsonParse<TemplateVariableValues & { _bindings?: unknown }>(
    raw,
  );
  if (!parsed.ok) return {};
  const { _bindings: _ignored, ...values } = parsed.value;
  void _ignored;
  return values;
}

export function parseStoredBindings(raw: string): TemplateBinding[] {
  const parsed = safeJsonParse<{ _bindings?: TemplateBinding[] }>(raw);
  if (!parsed.ok || !parsed.value._bindings) return [];
  return parsed.value._bindings;
}

export function templateListItem(row: TemplateRow) {
  const bust = row.posterAtSec ?? row.updatedAt.getTime();
  return {
    id: row.id,
    name: row.name,
    origin: row.origin,
    variables: parseTemplateVariables(row.variablesJson),
    updatedAt: row.updatedAt,
    posterAtSec: row.posterAtSec ?? null,
    posterUrl: `/api/templates/${row.id}/poster?v=${encodeURIComponent(String(bust))}`,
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

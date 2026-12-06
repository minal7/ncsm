"use client";

import { useEffect, useId, useState } from "react";

export type VehicleSelection = {
  year: number | null | undefined;
  make: string;
  model: string;
};

type VehiclePickerProps = {
  value: VehicleSelection;
  onChange: (value: VehicleSelection) => void;
  onValidityChange?: (valid: boolean) => void;
  allowUnknownYear?: boolean;
  existingValue?: VehicleSelection;
};

type CatalogOptions<T> = {
  results: T[];
  popular?: string[];
  yearMatches?: string[];
};

type RequestState<T> =
  | { key: string; options: CatalogOptions<T> }
  | { key: string; error: string };

function useCatalogOptions<T extends number | string>(params: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [request, setRequest] = useState<RequestState<T>>();
  const key = `${params}:${attempt}`;
  const current = request?.key === key ? request : undefined;

  useEffect(() => {
    if (!params) return;
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(`/api/vehicles?${params}&catalog=expanded`, { signal: controller.signal });
        const options = await response.json() as CatalogOptions<T>;
        if (!response.ok || !Array.isArray(options.results)) throw new Error("Could not load vehicle options.");
        if (!controller.signal.aborted) setRequest({ key, options });
      } catch {
        if (!controller.signal.aborted) setRequest({ key, error: "Could not load vehicle options." });
      }
    }

    void load();
    return () => controller.abort();
  }, [key, params]);

  return {
    options: current && "options" in current ? current.options : undefined,
    error: current && "error" in current ? current.error : undefined,
    loading: Boolean(params && !current),
    retry: () => setAttempt((count) => count + 1),
  };
}

function findOption(options: string[] | undefined, value: string) {
  return options?.find((name) => name.toLowerCase() === value.trim().toLowerCase());
}

const fieldClass = "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text-primary disabled:text-text-muted disabled:opacity-65";
const labelClass = "mb-1.5 block text-xs font-medium text-text-secondary";

export function VehiclePicker({
  value,
  onChange,
  onValidityChange,
  allowUnknownYear = false,
  existingValue,
}: VehiclePickerProps) {
  const fieldId = useId();
  const { year, make, model } = value;
  const keepExisting =
    typeof year === "number" &&
    year === existingValue?.year &&
    make === existingValue.make &&
    model === existingValue.model &&
    Boolean(make.trim() && model.trim());

  const years = useCatalogOptions<number>("kind=years");
  const supportedYear = typeof year === "number" && years.options?.results.includes(year);
  const yearParam = year === null && allowUnknownYear ? "unknown" : supportedYear ? String(year) : "";
  const yearValue = yearParam || (keepExisting ? String(year) : "");

  const makes = useCatalogOptions<string>(yearParam ? "kind=makes&year=unknown" : null);
  const catalogMake = findOption(makes.options?.results, make);
  const modelParams = catalogMake
    ? new URLSearchParams({ kind: "models", year: yearParam, make: catalogMake }).toString()
    : null;
  const models = useCatalogOptions<string>(modelParams);
  const catalogModel = findOption(models.options?.results, model);
  const valid = keepExisting || Boolean(yearParam && catalogMake && catalogModel);

  useEffect(() => {
    onValidityChange?.(valid);
  }, [valid, year, make, model, onValidityChange]);

  const update = (next: VehicleSelection) => {
    onValidityChange?.(false);
    onChange(next);
  };

  const availableMakes = makes.options?.results ?? [];
  const popular = new Set(makes.options?.popular ?? []);
  const popularMakes = availableMakes.filter((name) => popular.has(name));
  const otherMakes = availableMakes.filter((name) => !popular.has(name));
  const availableModels = models.options?.results ?? [];
  const matchedModels = models.options?.yearMatches ?? [];
  const confirmed = new Set(matchedModels);
  const otherModelOptions = availableModels
    .filter((name) => !confirmed.has(name))
    .map((name) => <option key={name} value={name}>{name}</option>);
  const makesPlaceholder = !yearValue ? "Select year first" : makes.loading ? "Loading makes…" : "Select make";
  const modelsPlaceholder = !catalogMake ? "Select make first" : models.loading ? "Loading models…" : "Select model";
  const failedRequest = [years, makes, models].find((request) => request.error);
  const unavailableYear = Boolean(years.options && year !== undefined && !yearValue);
  const noMakes = makes.options?.results.length === 0;
  const noModels = models.options?.results.length === 0;
  const unverifiedModelYear = Boolean(
    typeof year === "number" && catalogModel && models.options?.yearMatches && !confirmed.has(catalogModel),
  );

  return (
    <fieldset className="@container min-w-0 space-y-2">
      <legend className="sr-only">Vehicle details</legend>
      <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2 @xl:grid-cols-[minmax(10rem,0.8fr)_minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="min-w-0">
          <label htmlFor={`${fieldId}-year`} className={labelClass}>Year</label>
          <select
            id={`${fieldId}-year`}
            value={yearValue}
            onChange={({ target }) => update({
              year: target.value === "unknown" ? null : target.value ? Number(target.value) : undefined,
              make: "",
              model: "",
            })}
            disabled={!years.options && !keepExisting}
            required
            className={fieldClass}
          >
            <option value="">{years.loading ? "Loading years…" : "Select year"}</option>
            {allowUnknownYear && <option value="unknown">Year unknown</option>}
            {keepExisting && !supportedYear && <option value={String(year)}>{year} (saved)</option>}
            {years.options?.results.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </div>

        <div className="min-w-0">
          <label htmlFor={`${fieldId}-make`} className={labelClass}>Make</label>
          <select
            id={`${fieldId}-make`}
            value={catalogMake ?? (keepExisting ? make : "")}
            onChange={({ target }) => update({ year, make: target.value, model: "" })}
            disabled={!yearValue || (!availableMakes.length && !keepExisting)}
            required
            className={fieldClass}
          >
            <option value="">{makesPlaceholder}</option>
            {keepExisting && !catalogMake && <option value={make}>{make} (saved)</option>}
            {popularMakes.length > 0 && (
              <optgroup label="Popular makes">
                {popularMakes.map((name) => <option key={name} value={name}>{name}</option>)}
              </optgroup>
            )}
            {otherMakes.length > 0 && (
              <optgroup label={popularMakes.length ? "All other makes" : "Makes"}>
                {otherMakes.map((name) => <option key={name} value={name}>{name}</option>)}
              </optgroup>
            )}
          </select>
        </div>

        <div className="min-w-0 @sm:col-span-2 @xl:col-span-1">
          <label htmlFor={`${fieldId}-model`} className={labelClass}>Model</label>
          <select
            id={`${fieldId}-model`}
            value={catalogModel ?? (keepExisting ? model : "")}
            onChange={({ target }) => update({ year, make: catalogMake ?? make, model: target.value })}
            disabled={!availableModels.length && !keepExisting}
            required
            className={fieldClass}
          >
            <option value="">{modelsPlaceholder}</option>
            {keepExisting && !catalogModel && <option value={model}>{model} (saved)</option>}
            {matchedModels.length > 0 && (
              <optgroup label={`Listed for ${year}`}>
                {matchedModels.map((name) => <option key={name} value={name}>{name}</option>)}
              </optgroup>
            )}
            {matchedModels.length > 0 && otherModelOptions.length > 0
              ? <optgroup label="Other catalog models">{otherModelOptions}</optgroup>
              : otherModelOptions}
          </select>
        </div>
      </div>

      {failedRequest ? (
        <div role="alert" className="flex items-center justify-between gap-3 text-xs text-text-secondary">
          <span>{failedRequest.error}</span>
          <button type="button" onClick={failedRequest.retry} className="min-h-9 px-2 font-semibold text-primary underline">Retry</button>
        </div>
      ) : (
        <p aria-live="polite" className="text-xs text-text-muted">
          {unavailableYear ? "That year is outside the catalog. Choose from the available years."
            : noMakes ? "No makes available."
            : noModels ? "No car or truck models found for this make."
            : unverifiedModelYear ? "Model year is unverified for this choice."
            : null}
        </p>
      )}
    </fieldset>
  );
}

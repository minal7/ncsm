"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import {
  modelYearOptions,
  VPIC_YEAR_FILTER_MIN,
  type VehicleCatalogOption,
} from "@/lib/vehicle-catalog";

type VehiclePickerProps = {
  make: string;
  model: string;
  year?: number;
  onMakeChange: (value: string) => void;
  onModelChange: (value: string) => void;
  onYearChange: (value: number | undefined) => void;
  onValidityChange?: (valid: boolean) => void;
};

type CatalogResponse = {
  results?: VehicleCatalogOption[];
  error?: string;
};

const fieldClass =
  "min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-text-primary disabled:opacity-60";
const labelClass = "mb-1.5 block text-xs font-medium text-text-secondary";

async function getCatalog(url: string, signal: AbortSignal): Promise<VehicleCatalogOption[]> {
  const response = await fetch(url, { signal });
  const data = (await response.json()) as CatalogResponse;
  if (!response.ok || !Array.isArray(data.results)) {
    throw new Error(data.error || "The vehicle catalog is temporarily unavailable.");
  }
  return data.results;
}

export function VehiclePicker({
  make,
  model,
  year,
  onMakeChange,
  onModelChange,
  onYearChange,
  onValidityChange,
}: VehiclePickerProps) {
  const [makes, setMakes] = useState<VehicleCatalogOption[]>([]);
  const [models, setModels] = useState<VehicleCatalogOption[]>([]);
  const [makesLoading, setMakesLoading] = useState(true);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [error, setError] = useState("");
  const [errorKind, setErrorKind] = useState<"makes" | "models" | "">("");
  const [modelRetry, setModelRetry] = useState(0);
  const makeRequestRef = useRef(0);
  const modelRequestRef = useRef(0);
  const years = useMemo(() => modelYearOptions(), []);

  const loadMakes = () => {
    const requestId = ++makeRequestRef.current;
    const controller = new AbortController();
    setMakesLoading(true);
    setError("");
    setErrorKind("");
    getCatalog("/api/vehicles?kind=makes", controller.signal)
      .then((options) => {
        if (requestId === makeRequestRef.current) setMakes(options);
      })
      .catch((err: unknown) => {
        if (requestId === makeRequestRef.current && (err as Error)?.name !== "AbortError") {
          setMakes([]);
          setError(err instanceof Error ? err.message : "Could not load vehicle makes.");
          setErrorKind("makes");
        }
      })
      .finally(() => {
        if (requestId === makeRequestRef.current) setMakesLoading(false);
      });
    return () => controller.abort();
  };

  useEffect(() => {
    let cancelRequest: (() => void) | undefined;
    const timer = window.setTimeout(() => {
      cancelRequest = loadMakes();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      cancelRequest?.();
    };
  }, []);

  useEffect(() => {
    if (!make) {
      ++modelRequestRef.current;
      const timer = window.setTimeout(() => {
        setModels([]);
        setModelsLoading(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }
    const selectedMake = makes.find((option) => option.name === make);
    if (!selectedMake) return;

    const requestId = ++modelRequestRef.current;
    const controller = new AbortController();
    const loadingTimer = window.setTimeout(() => {
      setModelsLoading(true);
      setError("");
      setErrorKind("");
    }, 0);
    const yearQuery = year != null && year >= VPIC_YEAR_FILTER_MIN ? `&year=${year}` : "";
    getCatalog(`/api/vehicles?kind=models&makeId=${selectedMake.id}${yearQuery}`, controller.signal)
      .then((options) => {
        if (requestId !== modelRequestRef.current) return;
        setModels(options);
        if (options.length === 0 && year != null && year >= VPIC_YEAR_FILTER_MIN) {
          setError("No models are reported for this make and year. Choose ‘Year not listed’ to use the full model catalog.");
          setErrorKind("models");
        }
      })
      .catch((err: unknown) => {
        if (requestId === modelRequestRef.current && (err as Error)?.name !== "AbortError") {
          setModels([]);
          setError(err instanceof Error ? err.message : "Could not load vehicle models.");
          setErrorKind("models");
        }
      })
      .finally(() => {
        if (requestId === modelRequestRef.current) setModelsLoading(false);
      });
    return () => {
      window.clearTimeout(loadingTimer);
      controller.abort();
    };
  }, [make, makes, year, modelRetry]);

  useEffect(() => {
    if (!makes.length || !make) return;
    const selected = makes.find((option) => option.name.toLocaleLowerCase() === make.toLocaleLowerCase());
    if (!selected) {
      onMakeChange("");
      onModelChange("");
      onYearChange(undefined);
    } else if (selected.name !== make) {
      onMakeChange(selected.name);
    }
  }, [makes, make, onMakeChange, onModelChange, onYearChange]);

  useEffect(() => {
    if (!models.length || !model) return;
    const selected = models.find((option) => option.name.toLocaleLowerCase() === model.toLocaleLowerCase());
    if (!selected) onModelChange("");
    else if (selected.name !== model) onModelChange(selected.name);
  }, [models, model, onModelChange]);

  useEffect(() => {
    if (year != null && !years.includes(year)) onYearChange(undefined);
  }, [year, years, onYearChange]);

  useEffect(() => {
    const valid = Boolean(
      make &&
      !makesLoading &&
      !modelsLoading &&
      makes.some((option) => option.name === make) &&
      model &&
      models.some((option) => option.name === model) &&
      (year == null || years.includes(year))
    );
    onValidityChange?.(valid);
  }, [make, model, year, makes, models, years, makesLoading, modelsLoading, onValidityChange]);

  const handleMakeChange = (value: string) => {
    onMakeChange(value);
    onModelChange("");
    onYearChange(undefined);
  };

  const handleYearChange = (value: number | undefined) => {
    onYearChange(value);
  };

  const handleRetry = () => {
    if (errorKind === "models") {
      setModelRetry((retry) => retry + 1);
      return;
    }
    loadMakes();
  };

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="spotted-make" className={labelClass}>Make</label>
          <select
            id="spotted-make"
            value={make}
            onChange={(event) => handleMakeChange(event.target.value)}
            disabled={makesLoading}
            className={fieldClass}
          >
            <option value="">{makesLoading ? "Loading makes…" : makes.length ? "Select make" : "No makes available"}</option>
            {makes.map((option) => <option key={option.id} value={option.name}>{option.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="spotted-model" className={labelClass}>Model</label>
          <select
            id="spotted-model"
            value={model}
            onChange={(event) => onModelChange(event.target.value)}
            disabled={!make || modelsLoading || makesLoading}
            className={fieldClass}
          >
            <option value="">{modelsLoading ? "Loading models…" : !make ? "Select make first" : models.length ? "Select model" : "No models available"}</option>
            {models.map((option) => <option key={option.id} value={option.name}>{option.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="spotted-year" className={labelClass}>Year <span className="font-normal">(optional)</span></label>
          <select
            id="spotted-year"
            value={year ?? ""}
            onChange={(event) => handleYearChange(event.target.value ? Number(event.target.value) : undefined)}
            className={fieldClass}
          >
            <option value="">Year not listed</option>
            {years.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-text-muted">NHTSA vPIC vehicle data. Model year matching starts in {VPIC_YEAR_FILTER_MIN}.</p>
      {error && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-lg border border-danger/20 bg-danger/5 px-3 py-2 text-[11px] text-danger">
          <span>{error}</span>
          <button type="button" onClick={handleRetry} className="inline-flex shrink-0 items-center gap-1 font-semibold hover:underline">
            {makesLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

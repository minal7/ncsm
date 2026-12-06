"use client";

import { useEffect, useState } from "react";
import type { Car } from "@/types";
import { X, Plus, Trash2, Loader2 } from "lucide-react";

export interface EditCarData {
  make: string;
  model: string;
  year: string;
  color: string;
  description: string;
  engine: string;
  horsepower: string;
  transmission: string;
  drivetrain: string;
  mileage: string;
  mods: string[];
}

interface EditCarModalProps {
  isOpen: boolean;
  car: Car;
  saving: boolean;
  onClose: () => void;
  onSave: (data: EditCarData) => Promise<void>;
}

function toEditForm(car: Car): EditCarData {
  return {
    make: car.make || "",
    model: car.model || "",
    year: String(car.year || ""),
    color: car.color || "",
    description: car.description || "",
    engine: car.specs?.engine || "",
    horsepower:
      typeof car.specs?.horsepower === "number" ? String(car.specs.horsepower) : "",
    transmission: car.specs?.transmission || "",
    drivetrain: car.specs?.drivetrain || "",
    mileage: typeof car.specs?.mileage === "number" ? String(car.specs.mileage) : "",
    mods: Array.isArray(car.mods) ? car.mods : [],
  };
}

export function EditCarModal({
  isOpen,
  car,
  saving,
  onClose,
  onSave,
}: EditCarModalProps) {
  const [formData, setFormData] = useState<EditCarData>(() => toEditForm(car));
  const [newMod, setNewMod] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const timeoutId = setTimeout(() => {
      setFormData(toEditForm(car));
      setNewMod("");
    }, 0);
    return () => clearTimeout(timeoutId);
  }, [car, isOpen]);

  if (!isOpen) return null;

  const update = (field: keyof EditCarData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const addMod = () => {
    const normalized = newMod.trim();
    if (!normalized) return;
    setFormData((prev) => ({ ...prev, mods: [...prev.mods, normalized] }));
    setNewMod("");
  };

  const removeMod = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      mods: prev.mods.filter((_, idx) => idx !== index),
    }));
  };

  const isValid =
    !!formData.make.trim() &&
    !!formData.model.trim() &&
    !!formData.year.trim() &&
    !!formData.color.trim() &&
    !!formData.description.trim();

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="bg-surface shadow-float rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-[17px] font-bold text-text-primary">Edit Car</h2>
            <p className="text-[11px] text-text-muted">
              {car.year} {car.make} {car.model}
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={saving}
            className="p-1 rounded-lg hover:bg-surface-hover transition-colors disabled:opacity-40"
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-text-muted mb-1 block">Make *</label>
              <input
                type="text"
                value={formData.make}
                onChange={(e) => update("make", e.target.value)}
                className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-[11px] text-text-muted mb-1 block">Model *</label>
              <input
                type="text"
                value={formData.model}
                onChange={(e) => update("model", e.target.value)}
                className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-[11px] text-text-muted mb-1 block">Year *</label>
              <input
                type="number"
                value={formData.year}
                onChange={(e) => update("year", e.target.value)}
                className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-[11px] text-text-muted mb-1 block">Color *</label>
              <input
                type="text"
                value={formData.color}
                onChange={(e) => update("color", e.target.value)}
                className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] text-text-muted mb-1 block">Description *</label>
            <textarea
              value={formData.description}
              onChange={(e) => update("description", e.target.value)}
              rows={4}
              className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-text-muted mb-1 block">Engine</label>
              <input
                type="text"
                value={formData.engine}
                onChange={(e) => update("engine", e.target.value)}
                className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-[11px] text-text-muted mb-1 block">Horsepower</label>
              <input
                type="number"
                value={formData.horsepower}
                onChange={(e) => update("horsepower", e.target.value)}
                className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-[11px] text-text-muted mb-1 block">Transmission</label>
              <input
                type="text"
                value={formData.transmission}
                onChange={(e) => update("transmission", e.target.value)}
                className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-[11px] text-text-muted mb-1 block">Drivetrain</label>
              <input
                type="text"
                value={formData.drivetrain}
                onChange={(e) => update("drivetrain", e.target.value)}
                className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] text-text-muted mb-1 block">Mileage</label>
            <input
              type="number"
              value={formData.mileage}
              onChange={(e) => update("mileage", e.target.value)}
              className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          <div>
            <label className="text-[11px] text-text-muted mb-1 block">Modifications</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newMod}
                onChange={(e) => setNewMod(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addMod()}
                placeholder="Add a mod"
                className="flex-1 bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <button
                onClick={addMod}
                disabled={!newMod.trim()}
                className="p-2.5 bg-primary text-white rounded-full hover:bg-primary-hover disabled:opacity-40 transition-all"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            {formData.mods.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {formData.mods.map((mod, index) => (
                  <span
                    key={`${mod}-${index}`}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-primary/10 text-primary text-[13px] rounded-full font-medium"
                  >
                    {mod}
                    <button
                      onClick={() => removeMod(index)}
                      className="hover:text-danger transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="p-5 border-t border-border flex gap-2">
          <button
            onClick={onClose}
            disabled={saving}
            className="flex-1 py-2.5 bg-surface-hover border-none rounded-full text-[13px] font-medium text-text-secondary hover:bg-border transition-colors disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            onClick={() => onSave(formData)}
            disabled={!isValid || saving}
            className="flex-1 py-2.5 bg-primary text-white rounded-full text-[13px] font-semibold hover:bg-primary-hover disabled:opacity-40 transition-colors flex items-center justify-center gap-2"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

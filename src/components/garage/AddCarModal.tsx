"use client";

import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useImageUpload } from "@/hooks/useImageUpload";
import { X, Upload, Plus, Trash2, Sparkles, Loader2 } from "lucide-react";

interface AddCarModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (car: NewCarData) => void | Promise<void>;
}

export interface NewCarData {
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
  images: string[];
}

export function AddCarModal({ isOpen, onClose, onAdd }: AddCarModalProps) {
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState<NewCarData>({
    make: "", model: "", year: "", color: "", description: "",
    engine: "", horsepower: "", transmission: "", drivetrain: "", mileage: "",
    mods: [], images: [],
  });
  const [newMod, setNewMod] = useState("");
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [generatingDesc, setGeneratingDesc] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user } = useAuth();
  const userId = user?.uid || "anon";
  const { upload, uploading } = useImageUpload();

  // Revoke all object URLs on unmount to prevent memory leaks
  const imagePreviewsRef = useRef(imagePreviews);
  imagePreviewsRef.current = imagePreviews;
  useEffect(() => {
    return () => {
      imagePreviewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    if (isOpen) return;
    imagePreviewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    setStep(1);
    setFormData({
      make: "", model: "", year: "", color: "", description: "",
      engine: "", horsepower: "", transmission: "", drivetrain: "", mileage: "",
      mods: [], images: [],
    });
    setNewMod("");
    setImageFiles([]);
    setImagePreviews([]);
    setSubmitError("");
  }, [isOpen]);

  if (!isOpen) return null;

  const update = (field: keyof NewCarData, value: string) =>
    setFormData({ ...formData, [field]: value });

  const addMod = () => {
    if (!newMod.trim()) return;
    setFormData({ ...formData, mods: [...formData.mods, newMod.trim()] });
    setNewMod("");
  };

  const removeMod = (index: number) => {
    setFormData({ ...formData, mods: formData.mods.filter((_, i) => i !== index) });
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const newFiles = [...imageFiles, ...files].slice(0, 6);
    // Revoke old object URLs before creating new ones
    imagePreviews.forEach((url) => URL.revokeObjectURL(url));
    setImageFiles(newFiles);
    setImagePreviews(newFiles.map((f) => URL.createObjectURL(f)));
  };

  const removeImage = (index: number) => {
    URL.revokeObjectURL(imagePreviews[index]);
    setImageFiles((prev) => prev.filter((_, i) => i !== index));
    setImagePreviews((prev) => prev.filter((_, i) => i !== index));
  };

  const generateDescription = async () => {
    if (!formData.make || !formData.model) return;
    setGeneratingDesc(true);
    try {
      const token = user ? await user.getIdToken() : undefined;
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message: `Write a short, enthusiastic 2-3 sentence description for a ${formData.year || ""} ${formData.make} ${formData.model}${formData.color ? ` in ${formData.color}` : ""}${formData.engine ? ` with a ${formData.engine} engine` : ""}${formData.horsepower ? ` making ${formData.horsepower} HP` : ""}. Make it sound like a proud car owner showing off their ride on social media. Keep it concise.`,
        }),
      });
      const data = await res.json();
      if (data.response) {
        update("description", data.response);
      }
    } catch (err) {
      console.error("AI generation failed:", err);
    } finally {
      setGeneratingDesc(false);
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setSubmitError("");
    try {
      let imageUrls: string[] = [];
      if (imageFiles.length > 0) {
        imageUrls = await Promise.all(
          imageFiles.map((f) => upload(f, `cars/${userId}`))
        );
      }
      await onAdd({ ...formData, images: imageUrls });
      imagePreviewsRef.current.forEach((url) => URL.revokeObjectURL(url));
      setFormData({ make: "", model: "", year: "", color: "", description: "", engine: "", horsepower: "", transmission: "", drivetrain: "", mileage: "", mods: [], images: [] });
      setImageFiles([]);
      setImagePreviews([]);
      setStep(1);
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to upload car photos.";
      setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const isStep1Valid = formData.make && formData.model && formData.year;
  const isStep2Valid = formData.description;

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-surface shadow-float rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto animate-slide-up" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-[17px] font-bold text-text-primary">Add a Car</h2>
            <p className="text-[11px] text-text-muted">Step {step} of 3</p>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-surface-hover transition-colors">
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="flex gap-1">
            {[1, 2, 3].map((s) => (
              <div key={s} className={`flex-1 h-1 rounded-full transition-colors ${s <= step ? "bg-primary" : "bg-border"}`} />
            ))}
          </div>
        </div>

        <div className="p-5 space-y-4">
          {step === 1 && (
            <>
              <h3 className="text-[13px] font-semibold text-text-primary">Basic Information</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-text-muted mb-1 block">Make *</label>
                  <input type="text" value={formData.make} onChange={(e) => update("make", e.target.value)} placeholder="e.g. Toyota" className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30" />
                </div>
                <div>
                  <label className="text-[11px] text-text-muted mb-1 block">Model *</label>
                  <input type="text" value={formData.model} onChange={(e) => update("model", e.target.value)} placeholder="e.g. Supra" className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30" />
                </div>
                <div>
                  <label className="text-[11px] text-text-muted mb-1 block">Year *</label>
                  <input type="number" min="1885" max={new Date().getFullYear() + 2} value={formData.year} onChange={(e) => update("year", e.target.value)} placeholder="e.g. 1994" className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30" />
                </div>
                <div>
                  <label className="text-[11px] text-text-muted mb-1 block">Color</label>
                  <input type="text" value={formData.color} onChange={(e) => update("color", e.target.value)} placeholder="e.g. Red" className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30" />
                </div>
              </div>
              <div>
                <label className="text-[11px] text-text-muted mb-1 block">Photos</label>
                <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={handleImageSelect} className="hidden" />
                {imagePreviews.length > 0 ? (
                  <div className="flex gap-2 flex-wrap">
                    {imagePreviews.map((src, i) => (
                      <div key={i} className="relative group">
                        <img src={src} alt={`Car ${i + 1}`} className="w-20 h-20 rounded-xl object-cover shadow-subtle" />
                        <button onClick={() => removeImage(i)}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-danger text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {imagePreviews.length < 6 && (
                      <button onClick={() => fileInputRef.current?.click()} className="w-20 h-20 rounded-xl border-2 border-dashed border-border flex items-center justify-center hover:border-primary/50 transition-colors">
                        <Plus className="w-5 h-5 text-text-muted" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div onClick={() => fileInputRef.current?.click()} className="border-2 border-dashed border-border rounded-xl p-6 text-center hover:border-primary/50 transition-colors cursor-pointer">
                    <Upload className="w-8 h-8 text-text-muted mx-auto mb-2" />
                    <p className="text-[13px] text-text-muted">Click to upload photos</p>
                    <p className="text-[11px] text-text-muted mt-1">JPG, PNG up to 10MB (max 6)</p>
                  </div>
                )}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h3 className="text-[13px] font-semibold text-text-primary">Specs & Description</h3>
              <div>
                <label className="text-[11px] text-text-muted mb-1 block">Description *</label>
                <textarea value={formData.description} onChange={(e) => update("description", e.target.value)} placeholder="Tell the community about your car..." className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none" rows={3} />
                <button onClick={generateDescription} disabled={generatingDesc || !formData.make || !formData.model}
                  className="flex items-center gap-1.5 mt-1 text-[11px] text-secondary hover:text-secondary/80 transition-colors disabled:opacity-40">
                  {generatingDesc ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                  {generatingDesc ? "Generating..." : "Generate with AI"}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-text-muted mb-1 block">Engine</label>
                  <input type="text" value={formData.engine} onChange={(e) => update("engine", e.target.value)} placeholder="e.g. 2JZ-GTE" className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30" />
                </div>
                <div>
                  <label className="text-[11px] text-text-muted mb-1 block">Horsepower</label>
                  <input type="number" min="0" max="10000" value={formData.horsepower} onChange={(e) => update("horsepower", e.target.value)} placeholder="e.g. 320" className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30" />
                </div>
                <div>
                  <label className="text-[11px] text-text-muted mb-1 block">Transmission</label>
                  <select value={formData.transmission} onChange={(e) => update("transmission", e.target.value)} className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30">
                    <option value="">Select...</option>
                    <option>Manual</option>
                    <option>Automatic</option>
                    <option>DCT</option>
                    <option>CVT</option>
                    <option>Sequential</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-text-muted mb-1 block">Drivetrain</label>
                  <select value={formData.drivetrain} onChange={(e) => update("drivetrain", e.target.value)} className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30">
                    <option value="">Select...</option>
                    <option>FWD</option>
                    <option>RWD</option>
                    <option>AWD</option>
                    <option>4WD</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-[11px] text-text-muted mb-1 block">Mileage</label>
                <input type="number" min="0" value={formData.mileage} onChange={(e) => update("mileage", e.target.value)} placeholder="e.g. 85000" className="w-full bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30" />
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h3 className="text-[13px] font-semibold text-text-primary">Modifications</h3>
              <p className="text-[11px] text-text-muted">List any mods on your car (optional)</p>
              <div className="flex gap-2">
                <input type="text" value={newMod} onChange={(e) => setNewMod(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addMod()} placeholder="e.g. Cold air intake" className="flex-1 bg-surface-hover border-none rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30" />
                <button onClick={addMod} disabled={!newMod.trim()} className="p-2.5 bg-primary text-white rounded-full hover:bg-primary-hover disabled:opacity-40 transition-all">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {formData.mods.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {formData.mods.map((mod, i) => (
                    <span key={i} className="flex items-center gap-1.5 px-3 py-1.5 bg-primary/10 text-primary text-[13px] rounded-full font-medium">
                      {mod}
                      <button onClick={() => removeMod(i)} className="hover:text-danger transition-colors"><Trash2 className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>
              )}
              <div className="bg-surface-hover border-none rounded-xl p-4 mt-2">
                <h4 className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-2">Preview</h4>
                {imagePreviews.length > 0 && (
                  <div className="flex gap-1 mb-2 overflow-x-auto">
                    {imagePreviews.map((src, i) => (
                      <img key={i} src={src} alt={`Preview ${i}`} className="w-16 h-12 rounded-lg object-cover shrink-0" />
                    ))}
                  </div>
                )}
                <p className="text-[13px] font-bold text-text-primary">{formData.year} {formData.make} {formData.model}</p>
                {formData.color && <p className="text-[11px] text-text-muted">{formData.color}</p>}
                {formData.description && <p className="text-[11px] text-text-secondary mt-1 line-clamp-2">{formData.description}</p>}
                <div className="flex gap-4 mt-2 text-[11px] text-text-muted">
                  {formData.horsepower && <span>{formData.horsepower} HP</span>}
                  {formData.transmission && <span>{formData.transmission}</span>}
                  {formData.drivetrain && <span>{formData.drivetrain}</span>}
                </div>
              </div>
            </>
          )}
        </div>

        {submitError && (
          <div className="px-5 pb-1 text-[11px] text-danger">{submitError}</div>
        )}

        <div className="p-5 border-t border-border flex gap-2">
          {step > 1 && (
            <button onClick={() => setStep(step - 1)} className="flex-1 py-2.5 bg-surface-hover border-none rounded-full text-[13px] font-medium text-text-secondary hover:bg-border transition-colors">Back</button>
          )}
          {step < 3 ? (
            <button onClick={() => setStep(step + 1)} disabled={step === 1 ? !isStep1Valid : !isStep2Valid} className="flex-1 py-2.5 bg-primary text-white rounded-full text-[13px] font-semibold hover:bg-primary-hover disabled:opacity-40 transition-colors">Next</button>
          ) : (
            <button onClick={handleSubmit} disabled={submitting || uploading} className="flex-1 py-2.5 bg-primary text-white rounded-full text-[13px] font-semibold hover:bg-primary-hover disabled:opacity-40 transition-colors flex items-center justify-center gap-2">
              {(submitting || uploading) && <Loader2 className="w-4 h-4 animate-spin" />}
              {uploading ? "Uploading photos..." : submitting ? "Adding..." : "Add Car to Garage"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

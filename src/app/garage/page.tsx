"use client";

import { Suspense, useState, useMemo, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { CarCard } from "@/components/garage/CarCard";
import { AddCarModal, type NewCarData } from "@/components/garage/AddCarModal";
import { useCars } from "@/hooks/useCars";
import { useAuth } from "@/contexts/AuthContext";
import { DiscoveryPreview } from "@/components/home/DiscoveryPreview";
import { PageHeading } from "@/components/layout/PageHeading";
import { mockCars } from "@/lib/mock-data";
import { Search, SlidersHorizontal, Car, Grid3X3, LayoutList, Plus, Loader2 } from "lucide-react";

type SortOption = "latest" | "popular" | "hp-high" | "hp-low" | "year-new" | "year-old";

const makes = ["All", "Toyota", "Nissan", "BMW", "Ford", "Dodge", "Chevrolet", "Subaru", "Porsche"];

function GarageContent() {
  const searchParams = useSearchParams();
  const { cars: allCars, loading, addCar } = useCars();
  const { user, isDemoMode } = useAuth();
  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || "");
  const [selectedMake, setSelectedMake] = useState("All");
  const [sortBy, setSortBy] = useState<SortOption>("popular");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showFilters, setShowFilters] = useState(false);
  const [showAddCar, setShowAddCar] = useState(false);
  useEffect(() => {
    const q = searchParams.get("q");
    if (!q) return;
    const timeoutId = setTimeout(() => {
      setSearchQuery(q);
    }, 0);
    return () => clearTimeout(timeoutId);
  }, [searchParams]);

  const handleAddCar = async (data: NewCarData) => {
    const specs: Record<string, unknown> = {};
    if (data.engine) specs.engine = data.engine;
    if (data.horsepower) specs.horsepower = parseInt(data.horsepower);
    if (data.transmission) specs.transmission = data.transmission;
    if (data.drivetrain) specs.drivetrain = data.drivetrain;
    if (data.mileage) specs.mileage = parseInt(data.mileage);

    await addCar({
      make: data.make, model: data.model, year: parseInt(data.year) || new Date().getFullYear(),
      color: data.color, description: data.description, images: data.images || [],
      ...(Object.keys(specs).length > 0 && { specs }),
      ...(data.mods.length > 0 && { mods: data.mods }),
    });
  };

  const filteredCars = useMemo(() => {
    let cars = [...allCars];

    if (searchQuery) {
      const terms = searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
      cars = cars.filter((car) => {
        const searchable = `${car.year} ${car.make} ${car.model} ${car.ownerName} ${car.description} ${car.color}`.toLowerCase();
        return terms.every((term) => searchable.includes(term));
      });
    }

    if (selectedMake !== "All") {
      cars = cars.filter((car) => car.make.toLowerCase() === selectedMake.toLowerCase());
    }

    const safeCarTime = (car: { createdAt: unknown }) => {
      const t = car.createdAt;
      if (t instanceof Date) return t.getTime();
      if (t && typeof t === "object" && "seconds" in t && typeof (t as { seconds: number }).seconds === "number") {
        return (t as { seconds: number }).seconds * 1000;
      }
      return 0;
    };

    switch (sortBy) {
      case "latest":
        cars.sort((a, b) => safeCarTime(b) - safeCarTime(a));
        break;
      case "popular":
        cars.sort((a, b) => b.likes - a.likes);
        break;
      case "hp-high":
        cars.sort((a, b) => (b.specs?.horsepower || 0) - (a.specs?.horsepower || 0));
        break;
      case "hp-low":
        cars.sort((a, b) => {
          const aHp = a.specs?.horsepower || 0;
          const bHp = b.specs?.horsepower || 0;
          // Push cars with no HP data to the end
          if (aHp === 0 && bHp === 0) return 0;
          if (aHp === 0) return 1;
          if (bHp === 0) return -1;
          return aHp - bHp;
        });
        break;
      case "year-new":
        cars.sort((a, b) => b.year - a.year);
        break;
      case "year-old":
        cars.sort((a, b) => a.year - b.year);
        break;
    }

    return cars;
  }, [allCars, searchQuery, selectedMake, sortBy]);

  if (!user && !isDemoMode) {
    const samples = mockCars.filter((car) => car.images[0]?.startsWith("/demo/")).slice(0, 3);
    return (
      <>
        <PageHeading title="Garage" description="Get to know the cars and the people who build them." />
        <DiscoveryPreview
          title="Sample builds"
          description="Browse these examples, or open the demo to try the full garage."
          fallbackImage="/redesign/garage.webp"
          items={samples.map((car) => ({
            id: car.id,
            title: `${car.year} ${car.make} ${car.model}`,
            meta: car.ownerName,
            image: car.images[0],
          }))}
        />
      </>
    );
  }

  return (
    <div>
      <PageHeading
        title="Garage"
        description="Get to know the cars and the people who build them."
        actions={<button type="button" onClick={() => setShowAddCar(true)} className="action-primary px-4 text-sm"><Plus className="size-4" aria-hidden="true" /> Add car</button>}
      />

      <AddCarModal isOpen={showAddCar} onClose={() => setShowAddCar(false)} onAdd={handleAddCar} />

      <div className="space-y-4 mb-8">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input
              type="text"
              placeholder="Search by make, model, or owner..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 bg-surface border-none rounded-xl text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 shadow-subtle transition-all"
            />
          </div>
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`p-2.5 rounded-xl transition-all ${showFilters
              ? "bg-primary/10 text-primary"
              : "bg-surface text-text-muted hover:bg-surface-hover shadow-subtle"
              }`}
          >
            <SlidersHorizontal className="w-5 h-5" />
          </button>
          <div className="hidden sm:flex items-center gap-0.5 bg-surface rounded-xl p-1 shadow-subtle">
            <button
              onClick={() => setViewMode("grid")}
              className={`p-1.5 rounded-lg transition-colors ${viewMode === "grid"
                ? "bg-surface-hover text-primary"
                : "text-text-muted hover:text-text-secondary"
                }`}
            >
              <Grid3X3 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={`p-1.5 rounded-lg transition-colors ${viewMode === "list"
                ? "bg-surface-hover text-primary"
                : "text-text-muted hover:text-text-secondary"
                }`}
            >
              <LayoutList className="w-4 h-4" />
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="bg-surface rounded-2xl p-5 space-y-5 shadow-subtle animate-fade-in">
            <div>
              <label className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-2.5 block">
                Make
              </label>
              <div className="flex flex-wrap gap-2">
                {makes.map((make) => (
                  <button
                    key={make}
                    onClick={() => setSelectedMake(make)}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-medium transition-all ${selectedMake === make
                      ? "bg-text-primary text-surface"
                      : "bg-surface-hover text-text-secondary hover:bg-border"
                      }`}
                  >
                    {make}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mb-2.5 block">
                Sort By
              </label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="w-full sm:w-auto px-3 py-2 bg-surface-hover border-none rounded-xl text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="popular">Most Popular</option>
                <option value="latest">Recently Added</option>
                <option value="hp-high">Highest HP</option>
                <option value="hp-low">Lowest HP</option>
                <option value="year-new">Newest Year</option>
                <option value="year-old">Oldest Year</option>
              </select>
            </div>
          </div>
        )}
      </div>

      <div className="mb-5 text-[13px] text-text-muted">
        {loading ? (
          "Loading cars..."
        ) : (
          <>
            Showing {filteredCars.length} cars
            {selectedMake !== "All" && ` by ${selectedMake}`}
            {searchQuery && ` matching "${searchQuery}"`}
          </>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-5 h-5 text-text-muted animate-spin" />
        </div>
      ) : filteredCars.length > 0 ? (
        <div
          className={
            viewMode === "grid"
              ? "grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5"
              : "space-y-4"
          }
        >
          {filteredCars.map((car) => (
            <CarCard key={car.id} car={car} />
          ))}
        </div>
      ) : (
        <div className="text-center py-20">
          <Car className="w-12 h-12 text-text-muted mx-auto mb-4 opacity-20" />
          <h3 className="text-[17px] font-semibold text-text-primary mb-1">
            No cars found
          </h3>
          <p className="text-[13px] text-text-muted">
            Try adjusting your search or filters
          </p>
        </div>
      )}
    </div>
  );
}

export default function GaragePage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Loader2 className="w-5 h-5 text-text-muted animate-spin" />
        </div>
      }
    >
      <GarageContent />
    </Suspense>
  );
}

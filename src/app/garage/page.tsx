"use client";

import { Suspense, useState, useMemo, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { CarCard } from "@/components/garage/CarCard";
import { AddCarModal, type NewCarData } from "@/components/garage/AddCarModal";
import { useCars } from "@/hooks/useCars";
import { Search, SlidersHorizontal, Car, Grid3X3, LayoutList, Plus, Loader2 } from "lucide-react";

type SortOption = "latest" | "popular" | "hp-high" | "hp-low" | "year-new" | "year-old";

const makes = ["All", "Toyota", "Nissan", "BMW", "Ford", "Dodge", "Chevrolet", "Subaru", "Porsche"];

function GarageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { cars: allCars, loading, addCar } = useCars();
  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || searchParams.get("car") || "");
  const [selectedMake, setSelectedMake] = useState("All");
  const [sortBy, setSortBy] = useState<SortOption>("popular");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showFilters, setShowFilters] = useState(false);
  const [showAddCar, setShowAddCar] = useState(false);
  const [redirected, setRedirected] = useState(false);

  useEffect(() => {
    const q = searchParams.get("q") || searchParams.get("car");
    if (q) setSearchQuery(q);
  }, [searchParams]);

  useEffect(() => {
    const carQuery = searchParams.get("car");
    if (!carQuery || loading || redirected || allCars.length === 0) return;
    const terms = carQuery.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = allCars.filter((car) => {
      const searchable = `${car.year} ${car.make} ${car.model}`.toLowerCase();
      return terms.every((term) => searchable.includes(term));
    });
    if (matches.length === 1) {
      setRedirected(true);
      router.replace(`/garage/${matches[0].id}`);
    }
  }, [searchParams, allCars, loading, redirected, router]);

  const handleAddCar = async (data: NewCarData) => {
    const specs: Record<string, unknown> = {};
    if (data.engine) specs.engine = data.engine;
    if (data.horsepower) specs.horsepower = parseInt(data.horsepower);
    if (data.transmission) specs.transmission = data.transmission;
    if (data.drivetrain) specs.drivetrain = data.drivetrain;
    if (data.mileage) specs.mileage = parseInt(data.mileage);

    await addCar({
      make: data.make, model: data.model, year: parseInt(data.year) || 2024,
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
      cars = cars.filter((car) => car.make === selectedMake);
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
        cars.sort((a, b) => (a.specs?.horsepower || 0) - (b.specs?.horsepower || 0));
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

  return (
    <div>
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-1">
          <div className="p-2 bg-primary/10 rounded-xl">
            <Car className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-text-primary">Garage</h1>
            <p className="text-sm text-text-muted">
              Browse {allCars.length} cars from the community
            </p>
          </div>
        </div>
        <button
          onClick={() => setShowAddCar(true)}
          className="flex items-center gap-1.5 px-4 py-2.5 bg-primary text-white rounded-xl text-sm font-semibold hover:bg-primary-hover transition-colors"
        >
          <Plus className="w-4 h-4" /> Add Car
        </button>
      </div>

      <AddCarModal isOpen={showAddCar} onClose={() => setShowAddCar(false)} onAdd={handleAddCar} />

      <div className="space-y-4 mb-6">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input
              type="text"
              placeholder="Search by make, model, or owner..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-surface border border-border rounded-xl text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all"
            />
          </div>
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`p-2.5 rounded-xl border transition-colors ${
              showFilters
                ? "bg-primary/10 border-primary text-primary"
                : "bg-surface border-border text-text-muted hover:bg-surface-hover"
            }`}
          >
            <SlidersHorizontal className="w-5 h-5" />
          </button>
          <div className="hidden sm:flex items-center gap-1 bg-surface border border-border rounded-xl p-1">
            <button
              onClick={() => setViewMode("grid")}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === "grid"
                  ? "bg-primary/10 text-primary"
                  : "text-text-muted hover:text-text-secondary"
              }`}
            >
              <Grid3X3 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === "list"
                  ? "bg-primary/10 text-primary"
                  : "text-text-muted hover:text-text-secondary"
              }`}
            >
              <LayoutList className="w-4 h-4" />
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="bg-surface border border-border rounded-xl p-4 space-y-4 animate-fade-in">
            <div>
              <label className="text-xs font-semibold text-text-primary uppercase tracking-wider mb-2 block">
                Make
              </label>
              <div className="flex flex-wrap gap-2">
                {makes.map((make) => (
                  <button
                    key={make}
                    onClick={() => setSelectedMake(make)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      selectedMake === make
                        ? "bg-primary text-white"
                        : "bg-surface-hover text-text-secondary hover:bg-border"
                    }`}
                  >
                    {make}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-text-primary uppercase tracking-wider mb-2 block">
                Sort By
              </label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="w-full sm:w-auto px-3 py-2 bg-surface-hover border border-border rounded-lg text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50"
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

      <div className="mb-4 text-sm text-text-muted">
        Showing {filteredCars.length} cars
        {selectedMake !== "All" && ` by ${selectedMake}`}
        {searchQuery && ` matching "${searchQuery}"`}
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 text-primary animate-spin" />
        </div>
      ) : filteredCars.length > 0 ? (
        <div
          className={
            viewMode === "grid"
              ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-4"
              : "space-y-4"
          }
        >
          {filteredCars.map((car) => (
            <CarCard key={car.id} car={car} />
          ))}
        </div>
      ) : (
        <div className="text-center py-16">
          <Car className="w-16 h-16 text-text-muted mx-auto mb-4 opacity-30" />
          <h3 className="text-lg font-semibold text-text-primary mb-1">
            No cars found
          </h3>
          <p className="text-sm text-text-muted">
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
          <Loader2 className="w-6 h-6 text-primary animate-spin" />
        </div>
      }
    >
      <GarageContent />
    </Suspense>
  );
}

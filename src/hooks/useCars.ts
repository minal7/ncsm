"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import {
  subscribeCars,
  createCar,
  updateCar as updateCarRemote,
  toggleLike,
  getCar as firestoreGetCar,
  getUser,
  createOrUpdateUser,
  clearUserDisplayCar,
  syncUserProfileReferences,
  subscribeUsers,
  deleteCar as deleteCarRemote,
} from "@/lib/firestore";
import { mockCars } from "@/lib/mock-data";
import { DEMO_USER_ID, readDemoCars, readDemoIds, writeDemoCars, writeDemoId } from "@/lib/demo-state";
import type { Car, User as ProfileUser } from "@/types";

type CarUpdateInput = {
  make?: string;
  model?: string;
  year?: number;
  color?: string;
  description?: string;
  images?: string[];
  specs?: Car["specs"] | null;
  mods?: string[] | null;
};

function applyCarUpdate(base: Car, patch: CarUpdateInput): Car {
  const next: Car = { ...base };

  if (typeof patch.make === "string") next.make = patch.make;
  if (typeof patch.model === "string") next.model = patch.model;
  if (typeof patch.year === "number") next.year = patch.year;
  if (typeof patch.color === "string") next.color = patch.color;
  if (typeof patch.description === "string") next.description = patch.description;
  if (Array.isArray(patch.images)) next.images = patch.images;

  if ("specs" in patch) {
    next.specs = patch.specs || undefined;
  }
  if ("mods" in patch) {
    next.mods = patch.mods ?? [];
  }

  return next;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, errorMessage: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(errorMessage)), timeoutMs);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export function useCars() {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [cars, setCars] = useState<Car[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileUser>>({});
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return;
    }

    if (useMockData) {
      const timer = setTimeout(() => {
        setCars([...readDemoCars(), ...mockCars]);
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }

    if (!user) {
      const timer = setTimeout(() => {
        setCars([]);
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }

    const unsub = subscribeCars((newCars) => {
      setCars(newCars);
      setLoading(false);
    });
    return () => unsub();
  }, [authLoading, isFirebaseConfigured, isDemoMode, useMockData, user, useFirebase]);

  useEffect(() => {
    if (!useFirebase) return;
    const unsub = subscribeUsers((users) => {
      const next: Record<string, ProfileUser> = {};
      for (const profile of users) {
        next[profile.uid] = profile;
      }
      setProfilesById(next);
    });
    return () => unsub();
  }, [useFirebase]);

  const enrichedCars = useMemo(() => {
    return cars.map((car) => {
      const owner = profilesById[car.ownerId];
      if (!owner) return car;
      return {
        ...car,
        ownerName: owner.displayName || car.ownerName,
        ownerPhoto: owner.photoURL || car.ownerPhoto,
      };
    });
  }, [cars, profilesById]);

  const addCar = useCallback(
    async (data: {
      make: string;
      model: string;
      year: number;
      color: string;
      description: string;
      images: string[];
      specs?: Record<string, unknown>;
      mods?: string[];
    }) => {
      if (!useFirebase || !user) {
        if (!isDemoMode) throw new Error("Sign in or enter Demo mode to add a car.");
        const newCar: Car = {
          id: `local_${Date.now()}`,
          ownerId: DEMO_USER_ID,
          ownerName: "You",
          ownerPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=You",
          ...data,
          likes: 0,
          createdAt: new Date(),
        };
        setCars((prev) => [newCar, ...prev]);
        writeDemoCars([newCar, ...readDemoCars()]);
        return;
      }
      const createdRef = await withTimeout(
        createCar({
          ownerId: user.uid,
          ownerName: user.displayName || "User",
          ownerPhoto: user.photoURL || "",
          ...data,
        }),
        20000,
        "Car submission timed out. Check network and Firestore rules."
      );
      setCars((prev) => [
        {
          id: createdRef.id,
          ownerId: user.uid,
          ownerName: user.displayName || "User",
          ownerPhoto: user.photoURL || "",
          make: data.make,
          model: data.model,
          year: data.year,
          color: data.color,
          description: data.description,
          images: data.images,
          specs: data.specs as Car["specs"],
          mods: data.mods,
          likes: 0,
          createdAt: new Date(),
        },
        ...prev,
      ]);
      try {
        const profile = await getUser(user.uid);
        if (!profile?.displayCar) {
          const displayCar = {
            make: data.make,
            model: data.model,
            year: data.year,
            carId: createdRef.id,
          };
          await createOrUpdateUser(user.uid, {
            displayCar,
          });
          await syncUserProfileReferences(user.uid, { displayCar });
        }
      } catch {
        // Flair auto-selection is best effort.
      }
    },
    [isDemoMode, useFirebase, user]
  );

  const likeCar = useCallback(
    async (carId: string): Promise<boolean> => {
      if (!useFirebase || !user) {
        if (!isDemoMode) throw new Error("Sign in or enter Demo mode to like cars.");
        setCars((prev) =>
          prev.map((c) =>
            c.id === carId ? { ...c, likes: c.likes + 1 } : c
          )
        );
        const nextLiked = !readDemoIds("likedCars").has(carId);
        writeDemoId("likedCars", carId, nextLiked);
        return nextLiked;
      }
      return toggleLike("cars", carId, user.uid, {
        userName: user.displayName || "User",
        userPhoto: user.photoURL || "",
      });
    },
    [isDemoMode, useFirebase, user]
  );

  const getCarById = useCallback(
    async (carId: string): Promise<Car | null> => {
      if (!useFirebase) {
        return mockCars.find((c) => c.id === carId) || null;
      }
      return firestoreGetCar(carId);
    },
    [useFirebase]
  );

  const removeCar = useCallback(
    async (carId: string) => {
      if (!useFirebase || !user) {
        if (!isDemoMode) throw new Error("Sign in to delete cars.");
        setCars((prev) => prev.filter((c) => c.id !== carId));
        writeDemoCars(readDemoCars().filter((c) => c.id !== carId));
        return;
      }
      try {
        const profile = await getUser(user.uid);
        if (profile?.displayCar?.carId === carId) {
          await clearUserDisplayCar(user.uid);
          await syncUserProfileReferences(user.uid, { displayCar: null });
        }
      } catch {
        // Ignore profile cleanup failures; still proceed with delete.
      }
      await deleteCarRemote(carId);
      setCars((prev) => prev.filter((c) => c.id !== carId));
    },
    [isDemoMode, useFirebase, user]
  );

  const updateCar = useCallback(
    async (carId: string, data: CarUpdateInput) => {
      const currentCar = cars.find((c) => c.id === carId);
      if (!currentCar) return;
      const nextCar = applyCarUpdate(currentCar, data);

      if (!useFirebase || !user) {
        if (!isDemoMode) throw new Error("Sign in or enter Demo mode to edit cars.");
        setCars((prev) => prev.map((c) => (c.id === carId ? applyCarUpdate(c, data) : c)));
        writeDemoCars(readDemoCars().map((c) => (c.id === carId ? applyCarUpdate(c, data) : c)));
        return;
      }
      await updateCarRemote(carId, {
        ...(data.make !== undefined ? { make: data.make } : {}),
        ...(data.model !== undefined ? { model: data.model } : {}),
        ...(data.year !== undefined ? { year: data.year } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.images !== undefined ? { images: data.images } : {}),
        ...("specs" in data ? { specs: data.specs as Record<string, unknown> | null } : {}),
        ...("mods" in data ? { mods: data.mods ?? null } : {}),
      });

      // Keep flair in sync if this edited car is currently selected as display car.
      if (currentCar.ownerId === user.uid) {
        try {
          const profile = await getUser(user.uid);
          const selectedFlair = profile?.displayCar;
          const matchesById = selectedFlair?.carId === carId;
          const matchesLegacyTag =
            !!selectedFlair &&
            !selectedFlair.carId &&
            selectedFlair.year === currentCar.year &&
            selectedFlair.make === currentCar.make &&
            selectedFlair.model === currentCar.model;

          if (matchesById || matchesLegacyTag) {
            const nextDisplayCar = {
              make: nextCar.make,
              model: nextCar.model,
              year: nextCar.year,
              carId,
            };
            await createOrUpdateUser(user.uid, { displayCar: nextDisplayCar });
            await syncUserProfileReferences(user.uid, { displayCar: nextDisplayCar });
          }
        } catch {
          // Keep car update success even if flair sync fails.
        }
      }

      setCars((prev) => prev.map((c) => (c.id === carId ? applyCarUpdate(c, data) : c)));
    },
    [isDemoMode, useFirebase, user, cars]
  );

  return { cars: enrichedCars, loading, addCar, likeCar, getCarById, removeCar, updateCar };
}

"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { useEvents } from "@/hooks/useEvents";
import { useCars } from "@/hooks/useCars";
import { checkRsvp, subscribeEventAttendees } from "@/lib/firestore";
import type { EventAttendee } from "@/types";
import {
  ArrowLeft,
  CalendarDays,
  MapPin,
  Clock,
  Users,
  Share2,
  CheckCircle2,
  Plus,
  ExternalLink,
  Star,
  X,
  Loader2,
} from "lucide-react";
import { eventDate, eventDateRange, eventEnded, eventMapLocation, eventTime, sourceUrl } from "@/lib/event-directory";
import { EventSources } from "@/components/events/EventSources";

const categoryLabels: Record<string, string> = {
  "car-show": "Car Show", "cars-and-coffee": "Cars & Coffee", "track-day": "Track Day",
  cruise: "Cruise", auction: "Auction", "swap-meet": "Swap Meet", drift: "Drift",
  "drag-race": "Drag Race", rally: "Rally", meetup: "Meetup",
};

async function copyLink(url: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fall through to the legacy clipboard API for non-secure contexts.
  }

  const textarea = document.createElement("textarea");
  textarea.value = url;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } finally {
    document.body.removeChild(textarea);
  }
}

export default function EventDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isDemoMode } = useAuth();
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const { events, loading: eventsLoading, rsvp: rsvpAction, error: eventsError } = useEvents(String(params.id));
  const { cars: allCars, loading: carsLoading } = useCars();
  const event = events.find((e) => e.id === params.id || e.redirectedFrom === params.id);
  const eventId = event?.id;
  useEffect(() => {
    if (event?.redirectedFrom && event.redirectedFrom === params.id) router.replace("/events/" + event.id);
  }, [event, params.id, router]);

  const [attending, setAttending] = useState(false);
  const [attendeeCount, setAttendeeCount] = useState(event?.attendees || 0);
  const [rsvpResolved, setRsvpResolved] = useState(!useFirebase || !user);
  const [showRSVP, setShowRSVP] = useState(false);
  const [submittingRsvp, setSubmittingRsvp] = useState(false);
  const [rsvpStatus, setRsvpStatus] = useState<"going" | "interested" | "not-going">("not-going");
  const [guestCount, setGuestCount] = useState(0);
  const [selectedCars, setSelectedCars] = useState<string[]>([]);
  const [rsvpNote, setRsvpNote] = useState("");
  const [showShareToast, setShowShareToast] = useState(false);
  const [rsvpError, setRsvpError] = useState("");
  const [attendees, setAttendees] = useState<EventAttendee[]>([]);
  const [attendeesLoading, setAttendeesLoading] = useState(useFirebase);

  useEffect(() => {
    if (!event) return;
    setAttendeeCount(event.attendees);
  }, [event]);

  useEffect(() => {
    if (!event) return;

    if (!useFirebase || !user) {
      const localAttending = Boolean(event.isAttending);
      setAttending(localAttending);
      setRsvpStatus(localAttending ? "going" : "not-going");
      setGuestCount(0);
      setSelectedCars([]);
      setRsvpNote("");
      setRsvpResolved(true);
      return;
    }

    let isActive = true;
    setRsvpResolved(false);

    checkRsvp(event.id, user.uid)
      .then((result) => {
        if (!isActive) return;
        if (result.attending) {
          setAttending(true);
          const data = result.data;
          if (data?.status === "going" || data?.status === "interested") {
            setRsvpStatus(data.status as "going" | "interested");
          } else {
            setRsvpStatus("going");
          }
          if (typeof data?.guestCount === "number") setGuestCount(data.guestCount);
          else setGuestCount(0);
          if (Array.isArray(data?.carsToDisplay)) setSelectedCars(data.carsToDisplay as string[]);
          else setSelectedCars([]);
          if (typeof data?.note === "string") setRsvpNote(data.note);
          else setRsvpNote("");
          return;
        }

        setAttending(false);
        setRsvpStatus("not-going");
        setGuestCount(0);
        setSelectedCars([]);
        setRsvpNote("");
      })
      .catch(() => {})
      .finally(() => {
        if (!isActive) return;
        setRsvpResolved(true);
      });

    return () => {
      isActive = false;
    };
  }, [useFirebase, user, event]);

  useEffect(() => {
    if (!eventId) return;
    if (!useFirebase) {
      setAttendees([]);
      setAttendeesLoading(false);
      return;
    }

    let isActive = true;
    setAttendeesLoading(true);
    const unsub = subscribeEventAttendees(eventId, (next) => {
      if (!isActive) return;
      setAttendees(next);
      setAttendeesLoading(false);
    });
    return () => {
      isActive = false;
      unsub();
    };
  }, [useFirebase, eventId]);

  if (eventsLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="w-6 h-6 text-primary animate-spin" />
      </div>
    );
  }

  if (!event) {
    return (
      <div className="text-center py-20">
        <CalendarDays className="w-16 h-16 text-text-muted mx-auto mb-4 opacity-30" />
        <h2 className="text-[20px] font-bold text-text-primary mb-2">{eventsError || "Event Not Found"}</h2>
        <p className="text-text-muted mb-4">This event doesn&apos;t exist or has been removed.</p>
        <button onClick={() => router.push("/events")} className="px-4 py-2 bg-primary text-white rounded-full text-[13px] font-medium hover:bg-primary-hover transition-colors">Back to Events</button>
      </div>
    );
  }

  const unavailable = event.listingStatus === "withdrawn" || event.listingStatus === "cancelled";
  const fullImage = event.image?.startsWith("/api/events/") ? event.image : sourceUrl(event.image);
  const isPast = eventEnded(event) || unavailable;
  const mapLocation = eventMapLocation(event);
  const mapQuery = encodeURIComponent(mapLocation.query);
  const displayedAttendeeCount = useFirebase
    ? attendeesLoading
      ? event.attendees
      : attendees.length
    : attendeeCount;
  const spotsLeft = event.maxAttendees ? event.maxAttendees - displayedAttendeeCount : null;
  const currentUid = user?.uid || "";
  const myCars = allCars.filter((c) => c.ownerId === currentUid);

  const openRsvp = () => {
    if (isConfigured && !user && !isDemoMode) { router.push("/signin"); return; }
    if (!attending) setRsvpStatus("going");
    setRsvpError("");
    setShowRSVP(true);
  };

  const handleRSVPSubmit = async () => {
    if (submittingRsvp || !rsvpResolved) return;
    setSubmittingRsvp(true);
    setRsvpError("");
    try {
      await rsvpAction(event.id, {
        status: rsvpStatus,
        guestCount,
        carsToDisplay: selectedCars,
        note: rsvpNote || undefined,
      });

      if (rsvpStatus === "going" || rsvpStatus === "interested") {
        if (!useFirebase && !attending) setAttendeeCount((c) => c + 1);
        setAttending(true);
      } else {
        if (!useFirebase && attending) setAttendeeCount((c) => Math.max(0, c - 1));
        setAttending(false);
      }
      setShowRSVP(false);
    } catch {
      setRsvpError("Could not update your RSVP. Please try again.");
    } finally {
      setSubmittingRsvp(false);
    }
  };

  const handleQuickAttend = async () => {
    if (isConfigured && !user && !isDemoMode) { router.push("/signin"); return; }
    if (!rsvpResolved || submittingRsvp) return;
    if (attending) {
      setSubmittingRsvp(true);
      setRsvpError("");
      try {
        await rsvpAction(event.id, {
          status: "not-going",
          guestCount: 0,
          carsToDisplay: [],
        });
        setAttending(false);
        if (!useFirebase) setAttendeeCount((c) => Math.max(0, c - 1));
        setRsvpStatus("not-going");
      } catch {
        setRsvpError("Could not update your RSVP. Please try again.");
      } finally {
        setSubmittingRsvp(false);
      }
    } else {
      openRsvp();
    }
  };

  const handleShare = async () => {
    if (!(await copyLink(window.location.href))) return;
    setShowShareToast(true);
    window.setTimeout(() => setShowShareToast(false), 2000);
  };

  const toggleCar = (carId: string) => {
    setSelectedCars((prev) =>
      prev.includes(carId) ? prev.filter((id) => id !== carId) : [...prev, carId]
    );
  };

  return (
    <div className="max-w-4xl mx-auto">
      <button onClick={() => router.back()} className="flex items-center gap-2 text-[13px] text-text-muted hover:text-text-primary mb-4 transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back
      </button>

      <div className="rounded-2xl overflow-hidden mb-6 border border-border bg-surface">
        {event.image && <div className="relative bg-black/90">
          <img src={event.image} alt={event.title} className="w-full h-64 sm:h-80 object-contain" />
          {fullImage && <a href={fullImage} target="_blank" rel="noopener noreferrer" className="absolute top-3 right-3 rounded-lg bg-black/80 px-3 py-2 text-xs font-semibold text-white">View full image</a>}
        </div>}
        <div className="p-4 sm:p-6">
          <span className="inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold bg-primary/10 text-primary mb-2">
            {categoryLabels[event.category] || event.category}
          </span>
          <h1 className="text-[28px] sm:text-3xl font-bold text-text-primary">{event.title}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-2 text-text-secondary text-[13px]">
            <div className="flex items-center gap-1"><MapPin className="w-4 h-4" /> {event.location}</div>
            <div className="flex items-center gap-1"><CalendarDays className="w-4 h-4" /> {eventDate(event, { month: "short", day: "numeric", year: "numeric" })}</div>
            <div className="flex items-center gap-1"><Clock className="w-4 h-4" /> {eventTime(event)}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <EventSources sources={event.sources} />
          {unavailable && <p className="text-sm text-danger">This event is no longer scheduled.</p>}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleQuickAttend}
              disabled={isPast || !rsvpResolved || submittingRsvp}
              className={`flex items-center gap-1.5 px-5 py-2.5 rounded-full text-[13px] font-semibold transition-all ${
                isPast
                  ? "bg-surface-hover text-text-muted cursor-not-allowed"
                  : !rsvpResolved || submittingRsvp
                  ? "bg-surface-hover border border-border text-text-muted cursor-wait"
                  : attending
                  ? "bg-success/10 text-success border border-success/20 hover:bg-success/20"
                  : "bg-primary text-white hover:bg-primary-hover"
              }`}
            >
              {isPast ? (
                "Event Ended"
              ) : !rsvpResolved ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Checking RSVP...
                </>
              ) : attending ? (
                <>
                  <CheckCircle2 className="w-4 h-4" /> Attending
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" /> RSVP
                </>
              )}
            </button>
            {rsvpResolved && attending && !isPast && (
              <button onClick={openRsvp} className="px-4 py-2.5 rounded-full text-[13px] font-medium bg-surface border border-border text-text-secondary hover:bg-surface-hover transition-colors">
                Edit RSVP
              </button>
            )}
            <button onClick={handleShare} className="flex items-center gap-1.5 px-4 py-2.5 rounded-full text-[13px] font-medium bg-surface border border-border text-text-secondary hover:bg-surface-hover transition-colors">
              <Share2 className="w-4 h-4" /> Share
            </button>
          </div>

          {rsvpError && (
            <p role="alert" className="text-[12px] text-danger mt-2">
              {rsvpError}
            </p>
          )}

          {showShareToast && (
            <div className="fixed bottom-24 left-1/2 -translate-x-1/2 px-4 py-2 bg-surface-elevated border border-border rounded-2xl text-[13px] text-text-primary shadow-lg z-50 animate-fade-in">
              Link copied to clipboard!
            </div>
          )}

          {event.description && <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h2 className="text-[17px] font-semibold text-text-primary mb-3">About This Event</h2>
            <p className="text-[13px] text-text-secondary leading-relaxed">{event.description}</p>
          </div>}

          <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h2 className="text-[17px] font-semibold text-text-primary mb-4">Event Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                <CalendarDays className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                <div>
                  <div className="text-[11px] text-text-muted">Date</div>
                  <div className="text-[13px] font-medium text-text-primary">{eventDateRange(event)}</div>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                <Clock className="w-5 h-5 text-accent mt-0.5 shrink-0" />
                <div>
                  <div className="text-[11px] text-text-muted">Time</div>
                  <div className="text-[13px] font-medium text-text-primary">
                    {eventTime(event)}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                <MapPin className="w-5 h-5 text-danger mt-0.5 shrink-0" />
                <div>
                  <div className="text-[11px] text-text-muted">Location</div>
                  <div className="text-[13px] font-medium text-text-primary">{mapLocation.label || "Location to be announced"}</div>
                  {mapQuery && (
                    <a href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline mt-1">
                      Open in Maps <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 bg-surface-hover rounded-xl">
                <Users className="w-5 h-5 text-secondary mt-0.5 shrink-0" />
                <div>
                  <div className="text-[11px] text-text-muted">Attendees</div>
                  <div className="text-[13px] font-medium text-text-primary">
                    {displayedAttendeeCount.toLocaleString()}{event.maxAttendees ? ` / ${event.maxAttendees.toLocaleString()}` : ""} attending
                  </div>
                  {spotsLeft !== null && spotsLeft > 0 && spotsLeft < 50 && (
                    <div className="text-[11px] text-warning mt-0.5">Only {spotsLeft} spots left!</div>
                  )}
                </div>
              </div>
            </div>
            {mapQuery && (
              <figure className="mt-4">
                <iframe
                  title={`Location map for ${event.title}`}
                  src={`https://www.google.com/maps?q=${mapQuery}&z=${mapLocation.areaOnly ? 11 : 15}&output=embed`}
                  className="block h-64 w-full rounded-xl border border-border bg-surface-hover sm:h-72"
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
                {mapLocation.areaOnly && (
                  <figcaption className="mt-2 text-xs text-text-secondary">Approximate event area. The exact venue hasn’t been listed.</figcaption>
                )}
              </figure>
            )}
          </div>

          {event.organizer && <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h2 className="text-[17px] font-semibold text-text-primary mb-3">Organized By</h2>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-accent to-warning flex items-center justify-center">
                <Star className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="font-semibold text-[13px] text-text-primary">{event.organizer}</div>
                <div className="text-[11px] text-text-muted">Event Organizer</div>
              </div>
            </div>
          </div>}

          {event.tags.length > 0 && (
            <div className="bg-surface rounded-2xl shadow-subtle p-5">
              <h2 className="text-[17px] font-semibold text-text-primary mb-3">Tags</h2>
              <div className="flex flex-wrap gap-2">
                {event.tags.map((tag) => (
                  <Link key={tag} href={`/search?q=${encodeURIComponent(tag)}`} className="px-3 py-1.5 bg-surface-hover text-text-secondary text-[13px] rounded-full hover:bg-primary/10 hover:text-primary transition-colors">#{tag}</Link>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h3 className="text-[13px] font-semibold text-text-muted uppercase tracking-wider mb-3">Your RSVP</h3>
            {!rsvpResolved ? (
              <div className="flex items-center gap-2 text-[13px] text-text-muted">
                <Loader2 className="w-4 h-4 text-text-muted animate-spin" />
                Checking your RSVP...
              </div>
            ) : attending ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-success text-[13px] font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  {rsvpStatus === "interested" ? "Interested" : "Going"}
                </div>
                {guestCount > 0 && <div className="text-[11px] text-text-muted">+{guestCount} guest{guestCount > 1 ? "s" : ""}</div>}
                {selectedCars.length > 0 && <div className="text-[11px] text-text-muted">{selectedCars.length} car{selectedCars.length > 1 ? "s" : ""} registered to display</div>}
                <button onClick={openRsvp} className="w-full py-2 mt-2 bg-surface-hover border border-border rounded-full text-[11px] font-medium text-text-secondary hover:bg-border transition-colors">Edit RSVP</button>
              </div>
            ) : (
              <div>
                <p className="text-[13px] text-text-muted mb-3">You haven&apos;t RSVP&apos;d yet</p>
                <button onClick={openRsvp} disabled={isPast || !rsvpResolved} className="w-full py-2.5 bg-primary text-white rounded-full text-[13px] font-semibold hover:bg-primary-hover disabled:opacity-40 transition-colors">
                  RSVP Now
                </button>
              </div>
            )}
          </div>

          <div className="bg-surface rounded-2xl shadow-subtle p-5">
            <h3 className="text-[13px] font-semibold text-text-muted uppercase tracking-wider mb-3">Event Info</h3>
            <div className="space-y-3 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="text-text-muted">Attendees</span>
                <span className="font-medium text-text-primary">{displayedAttendeeCount.toLocaleString()}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-text-muted">Category</span>
                <span className="font-medium text-text-primary">{categoryLabels[event.category] || event.category}</span>
              </div>
              {event.maxAttendees && (
                <div className="flex items-center justify-between">
                  <span className="text-text-muted">Capacity</span>
                  <span className="font-medium text-text-primary">{event.maxAttendees.toLocaleString()}</span>
                </div>
              )}
            </div>
          </div>

          {useFirebase && (
            <div className="bg-surface rounded-2xl shadow-subtle p-5">
              <h3 className="text-[13px] font-semibold text-text-muted uppercase tracking-wider mb-3">People Going</h3>
              {attendeesLoading ? (
                <div className="flex items-center gap-2 text-[13px] text-text-muted">
                  <Loader2 className="w-4 h-4 text-text-muted animate-spin" />
                  Loading attendees...
                </div>
              ) : attendees.length > 0 ? (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {attendees.slice(0, 30).map((attendee) => (
                    <div key={attendee.userId} className="flex items-center gap-2.5">
                      <img
                        src={attendee.userPhoto || `https://api.dicebear.com/9.x/avataaars/svg?seed=${encodeURIComponent(attendee.userId)}`}
                        alt={attendee.userName}
                        className="w-8 h-8 rounded-full object-cover"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] text-text-primary truncate">{attendee.userName}</div>
                        <div className="text-[11px] text-text-muted capitalize">{attendee.status}</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[13px] text-text-muted">No attendees yet.</div>
              )}
            </div>
          )}
        </div>
      </div>

      {showRSVP && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setShowRSVP(false)}>
          <div className="bg-surface rounded-2xl shadow-subtle w-full max-w-lg max-h-[90vh] overflow-y-auto animate-slide-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h2 className="text-[17px] font-bold text-text-primary">RSVP to Event</h2>
              <button onClick={() => setShowRSVP(false)} className="p-1 rounded-lg hover:bg-surface-hover transition-colors"><X className="w-5 h-5 text-text-muted" /></button>
            </div>

            <div className="p-5 space-y-5">
              <div>
                <label className="text-[13px] font-medium text-text-primary mb-2 block">Are you going?</label>
                <div className="flex gap-2">
                  {(["going", "interested", "not-going"] as const).map((status) => (
                    <button key={status} onClick={() => setRsvpStatus(status)} className={`flex-1 py-2.5 rounded-full text-[13px] font-medium transition-all ${rsvpStatus === status ? status === "going" ? "bg-success/10 text-success border border-success/20" : status === "interested" ? "bg-accent/10 text-accent border border-accent/20" : "bg-danger/10 text-danger border border-danger/20" : "bg-surface-hover border border-border text-text-secondary hover:bg-border"}`}>
                      {status === "going" ? "Going" : status === "interested" ? "Interested" : "Can't Go"}
                    </button>
                  ))}
                </div>
              </div>

              {(rsvpStatus === "going" || rsvpStatus === "interested") && (
                <>
                  <div>
                    <label className="text-[13px] font-medium text-text-primary mb-2 block">Additional Guests</label>
                    <div className="flex items-center gap-3">
                      <button onClick={() => setGuestCount(Math.max(0, guestCount - 1))} className="w-8 h-8 rounded-lg bg-surface-hover border border-border text-text-primary flex items-center justify-center hover:bg-border transition-colors">−</button>
                      <span className="text-[13px] font-medium text-text-primary w-8 text-center">{guestCount}</span>
                      <button onClick={() => setGuestCount(Math.min(10, guestCount + 1))} className="w-8 h-8 rounded-lg bg-surface-hover border border-border text-text-primary flex items-center justify-center hover:bg-border transition-colors disabled:opacity-40" disabled={guestCount >= 10}>+</button>
                    </div>
                  </div>

                  {carsLoading ? (
                    <div className="flex items-center gap-2 text-[13px] text-text-muted">
                      <Loader2 className="w-4 h-4 text-text-muted animate-spin" />
                      Loading your cars...
                    </div>
                  ) : myCars.length > 0 ? (
                    <div>
                      <label className="text-[13px] font-medium text-text-primary mb-2 block">Cars You&apos;re Bringing</label>
                      <div className="space-y-2">
                        {myCars.map((car) => (
                          <button key={car.id} onClick={() => toggleCar(car.id)} className={`flex items-center gap-3 w-full p-3 rounded-xl text-left transition-all ${selectedCars.includes(car.id) ? "bg-primary/10 border border-primary/30" : "bg-surface-hover border border-border hover:bg-border"}`}>
                            {car.images[0] && <img src={car.images[0]} alt={car.model} className="w-12 h-9 rounded-lg object-cover" />}
                            <div className="flex-1">
                              <div className="text-[13px] font-medium text-text-primary">{car.year} {car.make} {car.model}</div>
                              {car.specs?.horsepower && <div className="text-[11px] text-text-muted">{car.specs.horsepower} HP</div>}
                            </div>
                            {selectedCars.includes(car.id) && <CheckCircle2 className="w-5 h-5 text-primary" />}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div>
                    <label className="text-[13px] font-medium text-text-primary mb-2 block">Note (optional)</label>
                    <textarea value={rsvpNote} onChange={(e) => setRsvpNote(e.target.value)} placeholder="Anything the organizer should know..." className="w-full bg-surface-hover border-none shadow-subtle rounded-xl px-3 py-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none" rows={2} />
                  </div>
                </>
              )}
            </div>

            <div className="p-5 border-t border-border flex gap-2">
              <button
                onClick={() => setShowRSVP(false)}
                disabled={submittingRsvp}
                className="flex-1 py-2.5 bg-surface-hover border border-border rounded-full text-[13px] font-medium text-text-secondary hover:bg-border disabled:opacity-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleRSVPSubmit}
                disabled={submittingRsvp || !rsvpResolved}
                className="flex-1 py-2.5 bg-primary text-white rounded-full text-[13px] font-semibold hover:bg-primary-hover disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
              >
                {submittingRsvp && <Loader2 className="w-4 h-4 animate-spin" />}
                {submittingRsvp
                  ? "Saving..."
                  : rsvpStatus === "not-going"
                  ? "Update RSVP"
                  : "Confirm RSVP"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

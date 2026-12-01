"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { detectAndEmbedFaces } from "@/lib/ai/face-engine";
import QRCode from "qrcode";
import {
  Plus,
  RefreshCw,
  Play,
  Pause,
  RotateCcw,
  Users,
  QrCode,
  Check,
  X,
  ExternalLink,
  Sparkles,
} from "lucide-react";

interface EventItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  requireApproval: boolean;
  stats: {
    total: number;
    indexed: number;
    failed: number;
    faces: number;
  };
  pendingRequests: number;
}

interface GuestRequest {
  id: string;
  guestName: string;
  guestContact: string | null;
  guestToken: string;
  status: "pending" | "approved" | "rejected";
  accessLevel: "full_and_selfie" | "selfie_only";
  createdAt: string;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  // Create form
  const [name, setName] = useState("");
  const [driveFolderUrl, setDriveFolderUrl] = useState("");
  const [description, setDescription] = useState("");
  const [requireApproval, setRequireApproval] = useState(true);
  const [creating, setCreating] = useState(false);

  // Indexing state
  const [indexingEventId, setIndexingEventId] = useState<string | null>(null);
  const [indexProgress, setIndexProgress] = useState({ done: 0, total: 0 });
  const pauseRef = useRef(false);

  // Guest requests modal
  const [activeRequestsEvent, setActiveRequestsEvent] =
    useState<EventItem | null>(null);
  const [requests, setRequests] = useState<GuestRequest[]>([]);

  // QR modal
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrEvent, setQrEvent] = useState<EventItem | null>(null);

  const loadEvents = useCallback(async () => {
    const res = await fetch("/api/admin/events");
    if (res.status === 401) {
      router.push("/admin/login");
      return;
    }
    const data = await res.json();
    setEvents(data.events || []);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    void (async () => {
      await loadEvents();
    })();
  }, [loadEvents]);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    const res = await fetch("/api/admin/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        driveFolderUrl,
        description,
        requireApproval,
      }),
    });
    setCreating(false);
    if (res.ok) {
      setShowCreate(false);
      setName("");
      setDriveFolderUrl("");
      setDescription("");
      await loadEvents();
    } else {
      const err = await res.json();
      alert(err.error || "Failed to create event");
    }
  };

  const handleSync = async (eventId: string) => {
    const res = await fetch(`/api/admin/events/${eventId}/sync`, {
      method: "POST",
    });
    const data = await res.json();
    if (res.ok) {
      alert(
        `Synced! Added: ${data.addedCount}, Updated: ${data.updatedCount}, Deleted: ${data.deletedCount}`
      );
      await loadEvents();
    } else {
      alert(data.error || "Sync failed");
    }
  };

  const startIndexing = async (eventId: string, retryFailed = false) => {
    pauseRef.current = false;
    setIndexingEventId(eventId);

    const res = await fetch(
      `/api/admin/events/${eventId}/photos?retryFailed=${retryFailed}`
    );
    const { queue } = (await res.json()) as {
      queue: Array<{ id: string; fileName: string }>;
    };

    if (!queue || queue.length === 0) {
      alert("No pending photos to index!");
      setIndexingEventId(null);
      return;
    }

    setIndexProgress({ done: 0, total: queue.length });

    for (let i = 0; i < queue.length; i++) {
      if (pauseRef.current) break;
      const item = queue[i];
      try {
        const img = new Image();
        img.crossOrigin = "anonymous";
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("Image load failed"));
          img.src = `/api/admin/drive/image/${item.id}`;
        });

        const { faces } = await detectAndEmbedFaces(img);

        await fetch(`/api/admin/events/${eventId}/photos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            photoId: item.id,
            status: "indexed",
            faces,
          }),
        });
      } catch (err) {
        await fetch(`/api/admin/events/${eventId}/photos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            photoId: item.id,
            status: "failed",
            error: err instanceof Error ? err.message : "Indexing error",
          }),
        });
      }

      setIndexProgress({ done: i + 1, total: queue.length });
    }

    setIndexingEventId(null);
    await loadEvents();
  };

  const openRequests = async (ev: EventItem) => {
    setActiveRequestsEvent(ev);
    const res = await fetch(`/api/admin/events/${ev.id}/requests`);
    const data = await res.json();
    setRequests(data.requests || []);
  };

  const updateRequest = async (
    requestId: string,
    status: "approved" | "rejected",
    accessLevel: "full_and_selfie" | "selfie_only"
  ) => {
    if (!activeRequestsEvent) return;
    await fetch(`/api/admin/events/${activeRequestsEvent.id}/requests`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId, status, accessLevel }),
    });
    await openRequests(activeRequestsEvent);
    await loadEvents();
  };

  const openQr = async (ev: EventItem) => {
    const url = `${window.location.origin}/event/${ev.slug}`;
    const dataUrl = await QRCode.toDataURL(url, { width: 320, margin: 2 });
    setQrDataUrl(dataUrl);
    setQrEvent(ev);
  };

  return (
    <div className="min-h-screen bg-[#050816] text-slate-100 p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-purple-400" />
              Admin Dashboard
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              Manage events, sync Google Drive folders, run browser AI indexing,
              and approve guests.
            </p>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 hover:opacity-90 font-medium text-sm inline-flex items-center gap-2 transition"
          >
            <Plus className="w-4 h-4" />
            New Event
          </button>
        </div>

        {showCreate && (
          <form
            onSubmit={handleCreateEvent}
            className="rounded-2xl bg-white/[0.03] border border-white/10 p-6 space-y-4"
          >
            <h2 className="text-lg font-semibold">Create New Event</h2>
            <div className="grid md:grid-cols-2 gap-4">
              <input
                required
                placeholder="Event Name (e.g. Aunt's Wedding)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm outline-none focus:border-purple-500"
              />
              <input
                required
                placeholder="Google Drive Folder URL or ID"
                value={driveFolderUrl}
                onChange={(e) => setDriveFolderUrl(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm outline-none focus:border-purple-500"
              />
            </div>
            <input
              placeholder="Short description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm outline-none focus:border-purple-500"
            />
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
                className="rounded"
              />
              Require Admin Approval before guests can view/search photos
            </label>
            <div className="flex gap-3">
              <button
                type="submit"
                disabled={creating}
                className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-medium"
              >
                {creating ? "Creating..." : "Create Event"}
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="text-slate-400 text-sm">Loading events...</div>
        ) : events.length === 0 ? (
          <div className="rounded-2xl bg-white/[0.02] border border-white/10 p-12 text-center text-slate-400">
            No events yet. Click <strong>New Event</strong> to link a Google
            Drive folder.
          </div>
        ) : (
          <div className="grid gap-6">
            {events.map((ev) => {
              const isIndexing = indexingEventId === ev.id;
              return (
                <div
                  key={ev.id}
                  className="rounded-2xl bg-white/[0.03] border border-white/10 p-6 space-y-5"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-xl font-bold">{ev.name}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Guest Link: <code>/event/{ev.slug}</code>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => handleSync(ev.id)}
                        className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Sync Drive
                      </button>
                      {!isIndexing ? (
                        <button
                          onClick={() => startIndexing(ev.id, false)}
                          className="px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Index Faces
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            pauseRef.current = true;
                          }}
                          className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          Pause ({indexProgress.done}/{indexProgress.total})
                        </button>
                      )}
                      {ev.stats.failed > 0 && !isIndexing && (
                        <button
                          onClick={() => startIndexing(ev.id, true)}
                          className="px-3 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 text-red-200 text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Retry Failed ({ev.stats.failed})
                        </button>
                      )}
                      <button
                        onClick={() => openRequests(ev)}
                        className="px-3 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-200 text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Users className="w-3.5 h-3.5" />
                        Guest Requests ({ev.pendingRequests} pending)
                      </button>
                      <button
                        onClick={() => openQr(ev)}
                        className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        QR Code
                      </button>
                      <a
                        href={`/event/${ev.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open
                      </a>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
                    <div className="p-3 rounded-xl bg-black/30 border border-white/5">
                      <div className="text-2xl font-bold">{ev.stats.total}</div>
                      <div className="text-xs text-slate-400">Total Photos</div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/30 border border-white/5">
                      <div className="text-2xl font-bold text-emerald-400">
                        {ev.stats.indexed}
                      </div>
                      <div className="text-xs text-slate-400">Indexed</div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/30 border border-white/5">
                      <div className="text-2xl font-bold text-purple-400">
                        {ev.stats.faces}
                      </div>
                      <div className="text-xs text-slate-400">
                        Detected Faces
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-black/30 border border-white/5">
                      <div className="text-2xl font-bold text-amber-400">
                        {ev.pendingRequests}
                      </div>
                      <div className="text-xs text-slate-400">
                        Pending Guests
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Guest Requests Modal */}
        {activeRequestsEvent && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-[#0b1026] border border-white/10 rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">
                  Guest Access Requests — {activeRequestsEvent.name}
                </h2>
                <button
                  onClick={() => setActiveRequestsEvent(null)}
                  className="p-1.5 rounded-lg hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {requests.length === 0 ? (
                <p className="text-sm text-slate-400 py-6 text-center">
                  No guest requests yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {requests.map((r) => (
                    <div
                      key={r.id}
                      className="p-4 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-semibold">{r.guestName}</div>
                        <div className="text-xs text-slate-400">
                          ID: {r.guestToken.slice(0, 10)}... • Status:{" "}
                          <span className="uppercase font-medium text-slate-200">
                            {r.status}
                          </span>
                          {r.status === "approved" && (
                            <> • Mode: {r.accessLevel}</>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() =>
                            updateRequest(r.id, "approved", "full_and_selfie")
                          }
                          className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-200 text-xs font-medium inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Allow All + My Photos
                        </button>
                        <button
                          onClick={() =>
                            updateRequest(r.id, "approved", "selfie_only")
                          }
                          className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-200 text-xs font-medium inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Allow Only My Photos
                        </button>
                        <button
                          onClick={() =>
                            updateRequest(r.id, "rejected", "selfie_only")
                          }
                          className="px-3 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/30 border border-red-500/30 text-red-200 text-xs font-medium"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* QR Code Modal */}
        {qrEvent && qrDataUrl && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-[#0b1026] border border-white/10 rounded-2xl max-w-sm w-full p-6 space-y-4 text-center">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">{qrEvent.name}</h2>
                <button
                  onClick={() => setQrEvent(null)}
                  className="p-1.5 rounded-lg hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <img
                src={qrDataUrl}
                alt="Event QR Code"
                className="mx-auto rounded-xl bg-white p-2"
              />
              <p className="text-xs text-slate-400 break-all">
                {typeof window !== "undefined" &&
                  `${window.location.origin}/event/${qrEvent.slug}`}
              </p>
              <a
                href={qrDataUrl}
                download={`${qrEvent.slug}-qr.png`}
                className="block w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-medium"
              >
                Download QR Code
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

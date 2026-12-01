"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { detectAndEmbedFaces } from "@/lib/ai/face-engine";
import JSZip from "jszip";
import {
  Camera,
  Download,
  Lock,
  Sparkles,
  Clock,
  X,
  FolderArchive,
  RefreshCw,
} from "lucide-react";

interface EventInfo {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  requireApproval: boolean;
}

interface GuestAccess {
  status: "pending" | "approved" | "rejected";
  accessLevel: "full_and_selfie" | "selfie_only";
  guestName: string;
}

interface PhotoItem {
  id: string;
  fileName: string;
  token: string;
  similarity?: number;
}

function GuestEventContent() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [guestToken, setGuestToken] = useState<string | null>(null);
  const [guestAccess, setGuestAccess] = useState<GuestAccess | null>(null);
  const [guestName, setGuestName] = useState("");
  const [loading, setLoading] = useState(true);

  // Tabs & Photos
  const [tab, setTab] = useState<"selfie" | "all">("selfie");
  const [matches, setMatches] = useState<PhotoItem[]>([]);
  const [allPhotos, setAllPhotos] = useState<PhotoItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<PhotoItem | null>(null);
  const [zipping, setZipping] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);

  const storageKey = `snapshare_guest_${slug}`;

  const fetchStatus = useCallback(async (token?: string | null) => {
    const t = token ?? localStorage.getItem(storageKey);
    if (t) setGuestToken(t);
    const res = await fetch(
      `/api/guest/event/${slug}${t ? `?guestToken=${encodeURIComponent(t)}` : ""}`
    );
    if (!res.ok) {
      setLoading(false);
      return;
    }
    const data = await res.json();
    setEvent(data.event);
    setGuestAccess(data.guestAccess);
    setLoading(false);
  }, [slug, storageKey]);

  useEffect(() => {
    void (async () => {
      await fetchStatus();
    })();
  }, [fetchStatus]);

  const handleRequestAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/guest/event/${slug}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guestName }),
    });
    const data = await res.json();
    if (res.ok) {
      localStorage.setItem(storageKey, data.guestToken);
      setGuestToken(data.guestToken);
      await fetchStatus(data.guestToken);
    } else {
      alert(data.error || "Failed to send request");
    }
  };

  const handleSelfieUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelfiePreview(URL.createObjectURL(file));
    setMatches([]);
    setSearchedOnce(false);
  };

  const runSelfieSearch = async () => {
    if (!imgRef.current) return;
    setSearching(true);
    try {
      const { faces } = await detectAndEmbedFaces(imgRef.current);
      if (faces.length === 0) {
        alert("No face detected in your selfie. Please try a clearer photo.");
        setSearching(false);
        return;
      }

      const res = await fetch(`/api/guest/event/${slug}/search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestToken,
          embedding: faces[0].embedding,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMatches(data.matches || []);
        setSearchedOnce(true);
      } else {
        alert(data.error || "Search failed");
      }
    } finally {
      setSearching(false);
    }
  };

  const loadAllPhotos = useCallback(async () => {
    const res = await fetch(
      `/api/guest/event/${slug}/search?guestToken=${encodeURIComponent(
        guestToken || ""
      )}`
    );
    if (res.ok) {
      const data = await res.json();
      setAllPhotos(data.photos || []);
    }
  }, [slug, guestToken]);

  useEffect(() => {
    if (tab === "all" && allPhotos.length === 0) {
      void (async () => {
        await loadAllPhotos();
      })();
    }
  }, [tab, allPhotos.length, loadAllPhotos]);

  const downloadZip = async (items: PhotoItem[]) => {
    if (items.length === 0) return;
    setZipping(true);
    try {
      const zip = new JSZip();
      for (const item of items.slice(0, 50)) {
        const res = await fetch(`/api/guest/photo/${item.token}`);
        const blob = await res.blob();
        zip.file(item.fileName, blob);
      }
      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug}-photos.zip`;
      a.click();
    } finally {
      setZipping(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050816] text-slate-300 flex items-center justify-center">
        Loading event...
      </div>
    );
  }

  if (!event) {
    return (
      <div className="min-h-screen bg-[#050816] text-slate-300 flex items-center justify-center">
        Event not found.
      </div>
    );
  }

  const isApproved =
    !event.requireApproval || guestAccess?.status === "approved";

  return (
    <div className="min-h-screen bg-[#050816] text-slate-100 p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="text-center space-y-2 py-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 text-xs">
            <Sparkles className="w-3.5 h-3.5" />
            SnapShare AI
          </div>
          <h1 className="text-3xl font-bold">{event.name}</h1>
          {event.description && (
            <p className="text-sm text-slate-400">{event.description}</p>
          )}
        </div>

        {!isApproved ? (
          <div className="max-w-md mx-auto rounded-2xl bg-white/[0.03] border border-white/10 p-6 space-y-4 text-center">
            {!guestAccess ? (
              <form onSubmit={handleRequestAccess} className="space-y-4">
                <Lock className="w-8 h-8 text-purple-400 mx-auto" />
                <h2 className="text-lg font-semibold">Request Event Access</h2>
                <p className="text-xs text-slate-400">
                  Enter your name to request access from the event organizer.
                </p>
                <input
                  required
                  placeholder="Your Full Name"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm outline-none focus:border-purple-500"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 font-medium text-sm"
                >
                  Send Access Request
                </button>
              </form>
            ) : guestAccess.status === "pending" ? (
              <div className="space-y-4">
                <Clock className="w-8 h-8 text-amber-400 mx-auto" />
                <h2 className="text-lg font-semibold">
                  Waiting for Admin Approval
                </h2>
                <p className="text-xs text-slate-400">
                  Hi <strong>{guestAccess.guestName}</strong>, your request has
                  been sent. Your unique ID:{" "}
                  <code>{guestToken?.slice(0, 10)}...</code>
                </p>
                <button
                  onClick={() => fetchStatus()}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Check Approval Status
                </button>
              </div>
            ) : (
              <div className="text-red-300 text-sm">
                Your access request was not approved by the organizer.
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {guestAccess?.accessLevel === "full_and_selfie" && (
              <div className="flex justify-center gap-2">
                <button
                  onClick={() => setTab("selfie")}
                  className={`px-4 py-2 rounded-xl text-sm font-medium transition ${
                    tab === "selfie"
                      ? "bg-purple-600 text-white"
                      : "bg-white/5 text-slate-300"
                  }`}
                >
                  My Photos (Selfie)
                </button>
                <button
                  onClick={() => setTab("all")}
                  className={`px-4 py-2 rounded-xl text-sm font-medium transition ${
                    tab === "all"
                      ? "bg-purple-600 text-white"
                      : "bg-white/5 text-slate-300"
                  }`}
                >
                  Complete Photos
                </button>
              </div>
            )}

            {tab === "selfie" ? (
              <div className="space-y-6">
                <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-6 text-center space-y-4">
                  <p className="text-xs text-slate-400">
                    Privacy Notice: Your selfie is processed locally in your
                    browser and is never stored on our servers.
                  </p>
                  <label className="cursor-pointer inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 font-medium text-sm">
                    <Camera className="w-4 h-4" />
                    Take or Upload Selfie
                    <input
                      type="file"
                      accept="image/*"
                      capture="user"
                      className="hidden"
                      onChange={handleSelfieUpload}
                    />
                  </label>

                  {selfiePreview && (
                    <div className="space-y-3 pt-2">
                      <img
                        ref={imgRef}
                        src={selfiePreview}
                        alt="Selfie preview"
                        className="w-32 h-32 object-cover rounded-full mx-auto border-2 border-purple-500"
                      />
                      <button
                        onClick={runSelfieSearch}
                        disabled={searching}
                        className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-medium text-sm disabled:opacity-50"
                      >
                        {searching ? "Searching Photos..." : "Find My Photos"}
                      </button>
                    </div>
                  )}
                </div>

                {searchedOnce && matches.length === 0 && (
                  <div className="text-center text-slate-400 text-sm py-8">
                    No matching photos found. Try another selfie with good
                    lighting!
                  </div>
                )}

                {matches.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-semibold">
                        Found {matches.length} Photo(s)
                      </h2>
                      <button
                        onClick={() => downloadZip(matches)}
                        disabled={zipping}
                        className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <FolderArchive className="w-3.5 h-3.5" />
                        {zipping ? "Creating ZIP..." : "Download All (ZIP)"}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {matches.map((m) => (
                        <div
                          key={m.id}
                          onClick={() => setLightbox(m)}
                          className="cursor-pointer rounded-xl overflow-hidden bg-black/40 border border-white/10 aspect-square relative group"
                        >
                          <img
                            src={`/api/guest/photo/${m.token}`}
                            alt={m.fileName}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {allPhotos.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => setLightbox(p)}
                    className="cursor-pointer rounded-xl overflow-hidden bg-black/40 border border-white/10 aspect-square"
                  >
                    <img
                      src={`/api/guest/photo/${p.token}`}
                      alt={p.fileName}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {lightbox && (
          <div className="fixed inset-0 bg-black/90 flex flex-col items-center justify-center p-4 z-50">
            <button
              onClick={() => setLightbox(null)}
              className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={`/api/guest/photo/${lightbox.token}`}
              alt={lightbox.fileName}
              className="max-h-[80vh] max-w-full rounded-xl"
            />
            <a
              href={`/api/guest/photo/${lightbox.token}?download=1`}
              className="mt-4 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-sm font-medium inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              Download Photo
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

export default function GuestEventPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#050816] text-slate-300 flex items-center justify-center">
          Loading event...
        </div>
      }
    >
      <GuestEventContent />
    </Suspense>
  );
}

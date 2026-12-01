"use client";

import React, { useRef, useState } from "react";
import {
  detectAndEmbedFaces,
  cosineSimilarity,
  type DetectedFace,
} from "@/lib/ai/face-engine";
import { Upload, Sparkles, CheckCircle2, AlertCircle, Cpu } from "lucide-react";

export default function PocPage() {
  const [photoA, setPhotoA] = useState<string | null>(null);
  const [photoB, setPhotoB] = useState<string | null>(null);
  const [facesA, setFacesA] = useState<DetectedFace[]>([]);
  const [facesB, setFacesB] = useState<DetectedFace[]>([]);
  const [timeA, setTimeA] = useState<number | null>(null);
  const [timeB, setTimeB] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dbStatus, setDbStatus] = useState<string | null>(null);

  const imgARef = useRef<HTMLImageElement | null>(null);
  const imgBRef = useRef<HTMLImageElement | null>(null);

  const handleFile = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "A" | "B"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (target === "A") {
      setPhotoA(url);
      setFacesA([]);
      setTimeA(null);
    } else {
      setPhotoB(url);
      setFacesB([]);
      setTimeB(null);
    }
  };

  const runDetection = async (target: "A" | "B") => {
    setError(null);
    setLoading(true);
    try {
      const img = target === "A" ? imgARef.current : imgBRef.current;
      if (!img) throw new Error("Image not loaded");
      const { faces, inferenceMs } = await detectAndEmbedFaces(img);
      if (target === "A") {
        setFacesA(faces);
        setTimeA(inferenceMs);
      } else {
        setFacesB(faces);
        setTimeB(inferenceMs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inference failed");
    } finally {
      setLoading(false);
    }
  };

  const checkNeon = async () => {
    const res = await fetch("/api/poc/vector");
    const data = await res.json();
    setDbStatus(
      data.connected
        ? `Connected to Neon! pgvector: ${data.pgvector ? `v${data.version}` : "NOT ENABLED"}`
        : data.message
    );
  };

  const bestSimilarity =
    facesA.length > 0 && facesB.length > 0
      ? Math.max(
          ...facesA.flatMap((fa) =>
            facesB.map((fb) => cosineSimilarity(fa.embedding, fb.embedding))
          )
        )
      : null;

  return (
    <div className="min-h-screen bg-[#050816] text-slate-100 p-6 md:p-10">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 text-xs mb-3">
              <Cpu className="w-3.5 h-3.5" />
              Phase 3: Browser AI Proof of Concept
            </div>
            <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-white via-purple-200 to-blue-300 bg-clip-text text-transparent">
              SnapShare AI — Face Recognition PoC
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              100% browser-based UltraFace + ArcFace (512-dim) via ONNX Runtime Web.
            </p>
          </div>
          <button
            onClick={checkNeon}
            className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-medium transition"
          >
            Test Neon pgvector Connection
          </button>
        </div>

        {dbStatus && (
          <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-200 text-sm">
            {dbStatus}
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-6">
          {/* Photo A */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-lg">1. Event Photo (Group/Single)</h2>
              <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-medium inline-flex items-center gap-1.5 transition">
                <Upload className="w-3.5 h-3.5" />
                Upload Photo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFile(e, "A")}
                />
              </label>
            </div>

            {photoA && (
              <div className="relative rounded-xl overflow-hidden bg-black/40 border border-white/10">
                <img
                  ref={imgARef}
                  src={photoA}
                  alt="Event photo"
                  className="w-full h-auto block"
                />
                {facesA.map((f, idx) => (
                  <div
                    key={idx}
                    style={{
                      left: `${f.box.x * 100}%`,
                      top: `${f.box.y * 100}%`,
                      width: `${f.box.width * 100}%`,
                      height: `${f.box.height * 100}%`,
                    }}
                    className="absolute border-2 border-emerald-400 rounded-md shadow-[0_0_12px_rgba(52,211,153,0.5)]"
                  >
                    <span className="absolute -top-5 left-0 bg-emerald-500 text-black text-[10px] font-bold px-1.5 py-0.5 rounded">
                      #{idx + 1} ({(f.box.score * 100).toFixed(0)}%)
                    </span>
                  </div>
                ))}
              </div>
            )}

            {photoA && (
              <button
                onClick={() => runDetection("A")}
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 hover:opacity-90 font-medium text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition"
              >
                <Sparkles className="w-4 h-4" />
                {loading ? "Running ONNX in Browser..." : "Detect Faces & Embed"}
              </button>
            )}

            {timeA !== null && (
              <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Found {facesA.length} face(s) in {timeA} ms (512-dim embeddings)
              </p>
            )}
          </div>

          {/* Photo B */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-lg">2. Guest Selfie</h2>
              <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium inline-flex items-center gap-1.5 transition">
                <Upload className="w-3.5 h-3.5" />
                Upload Selfie
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFile(e, "B")}
                />
              </label>
            </div>

            {photoB && (
              <div className="relative rounded-xl overflow-hidden bg-black/40 border border-white/10">
                <img
                  ref={imgBRef}
                  src={photoB}
                  alt="Guest selfie"
                  className="w-full h-auto block"
                />
                {facesB.map((f, idx) => (
                  <div
                    key={idx}
                    style={{
                      left: `${f.box.x * 100}%`,
                      top: `${f.box.y * 100}%`,
                      width: `${f.box.width * 100}%`,
                      height: `${f.box.height * 100}%`,
                    }}
                    className="absolute border-2 border-blue-400 rounded-md"
                  />
                ))}
              </div>
            )}

            {photoB && (
              <button
                onClick={() => runDetection("B")}
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:opacity-90 font-medium text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition"
              >
                <Sparkles className="w-4 h-4" />
                {loading ? "Running ONNX in Browser..." : "Detect Selfie & Embed"}
              </button>
            )}

            {timeB !== null && (
              <p className="text-xs text-blue-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Found {facesB.length} face(s) in {timeB} ms
              </p>
            )}
          </div>
        </div>

        {bestSimilarity !== null && (
          <div className="p-6 rounded-2xl bg-gradient-to-r from-purple-500/10 to-blue-500/10 border border-purple-500/30 text-center space-y-2">
            <div className="text-xs uppercase tracking-wider text-slate-400">
              Cosine Similarity Score
            </div>
            <div className="text-4xl font-bold text-white">
              {(bestSimilarity * 100).toFixed(1)}%
            </div>
            <div className="text-sm text-slate-300">
              {bestSimilarity >= 0.45
                ? "✅ Match! (Above 0.45 threshold)"
                : "❌ Different person (Below 0.45 threshold)"}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

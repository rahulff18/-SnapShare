import Link from "next/link";
import { BRANDING } from "@/config/branding";
import { Sparkles, ShieldCheck, Camera, Cpu, ArrowRight } from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#050816] text-slate-100 flex flex-col">
      <header className="border-b border-white/10 backdrop-blur-md bg-[#050816]/80 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-lg tracking-tight">
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-blue-600 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-white" />
            </span>
            {BRANDING.name}
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/poc"
              className="text-sm text-slate-300 hover:text-white px-3 py-1.5 transition"
            >
              AI PoC
            </Link>
            <Link
              href="/admin"
              className="text-sm font-medium px-4 py-2 rounded-lg bg-gradient-to-r from-purple-600 to-blue-600 hover:opacity-90 transition"
            >
              Admin Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-purple-900/20 via-transparent to-transparent pointer-events-none" />
        <div className="max-w-3xl space-y-6 relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 text-xs font-medium">
            <Cpu className="w-3.5 h-3.5" />
            100% Browser-Based AI • Zero Paid APIs • Google Drive Powered
          </div>
          <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight bg-gradient-to-r from-white via-purple-200 to-blue-300 bg-clip-text text-transparent leading-tight">
            {BRANDING.tagline}
          </h1>
          <p className="text-slate-400 text-lg max-w-2xl mx-auto">
            {BRANDING.shortDescription}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
            <Link
              href="/admin"
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 hover:opacity-90 font-semibold text-sm inline-flex items-center gap-2 shadow-lg shadow-purple-500/20 transition"
            >
              Open Admin Dashboard
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/poc"
              className="px-6 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 font-semibold text-sm transition"
            >
              Try Face Recognition PoC
            </Link>
          </div>
        </div>

        <div className="max-w-5xl w-full grid md:grid-cols-3 gap-6 mt-20 text-left">
          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
            <Camera className="w-6 h-6 text-purple-400" />
            <h3 className="font-semibold text-lg">Google Drive Native</h3>
            <p className="text-sm text-slate-400">
              Keep your original high-res wedding photos in Google Drive. Sync
              new photos anytime without re-indexing everything.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
            <Cpu className="w-6 h-6 text-blue-400" />
            <h3 className="font-semibold text-lg">Private Browser AI</h3>
            <p className="text-sm text-slate-400">
              Face detection and 512-dim embeddings run directly in your browser
              using ONNX Runtime Web — zero GPU server costs.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            <h3 className="font-semibold text-lg">Guest Approval Gate</h3>
            <p className="text-sm text-slate-400">
              Approve guests individually and choose whether they see the
              complete gallery + their photos, or only their own photos.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

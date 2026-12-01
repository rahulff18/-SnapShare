import { signIn } from "@/auth";
import { BRANDING } from "@/config/branding";
import { Sparkles } from "lucide-react";

export default function AdminLoginPage() {
  return (
    <div className="min-h-screen bg-[#050816] text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl bg-white/[0.03] border border-white/10 p-8 space-y-6 text-center backdrop-blur-xl">
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-purple-500 to-blue-600 flex items-center justify-center mx-auto">
          <Sparkles className="w-6 h-6 text-white" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold">{BRANDING.name} Admin</h1>
          <p className="text-sm text-slate-400">
            Sign in with Google to connect your Google Drive event folders and
            manage guest access.
          </p>
        </div>
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/admin" });
          }}
        >
          <button
            type="submit"
            className="w-full py-3 px-4 rounded-xl bg-white text-slate-950 font-semibold text-sm hover:bg-slate-200 transition flex items-center justify-center gap-2"
          >
            Continue with Google
          </button>
        </form>
      </div>
    </div>
  );
}

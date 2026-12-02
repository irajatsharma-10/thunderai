import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

/**
 * Pathless authenticated layout. ssr:false because the session lives in
 * browser storage; the gate runs client-side before any child renders.
 */
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    try {
      const { data } = await supabase.auth.getUser();
      if (data.user) return;
    } catch {
      // Treat failed auth checks as signed-out and redirect to login.
    }
    const next = location.pathname + (location.searchStr || "");
    throw redirect({ to: "/login", search: { next: next && next !== "/" ? next : undefined } });
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  return <Outlet />;
}

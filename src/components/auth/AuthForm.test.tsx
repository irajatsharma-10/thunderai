import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AuthForm } from "./AuthForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      signInWithOAuth: vi.fn().mockResolvedValue({ data: {}, error: null }),
      signInAnonymously: vi.fn().mockResolvedValue({ data: {}, error: null }),
    },
  },
}));

describe("AuthForm", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  const mount = (ui: React.ReactElement) => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root!.render(ui);
    });
    return container;
  };

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("renders Google and Guest buttons with no GitHub or email/password auth", () => {
    const el = mount(<AuthForm idPrefix="test-auth" />);
    expect(el.textContent).toContain("Continue with Google");
    expect(el.textContent).toContain("Continue as Guest");
    expect(el.textContent).not.toContain("Continue with GitHub");
    expect(el.querySelector("#test-auth-github")).toBeNull();
    expect(el.querySelector('input[type="email"]')).toBeNull();
    expect(el.querySelector('input[type="password"]')).toBeNull();
  });

  it("triggers Google OAuth sign-in when clicked and provider is enabled", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ external: { google: true } }),
      }),
    );
    const { supabase } = await import("@/integrations/supabase/client");
    const el = mount(<AuthForm idPrefix="test-auth" next="/builder?prompt=hi" />);
    const googleBtn = el.querySelector("#test-auth-google") as HTMLButtonElement;

    await act(async () => {
      googleBtn.click();
    });

    expect(supabase.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: expect.objectContaining({
        redirectTo: expect.stringContaining("/login"),
        queryParams: { access_type: "offline", prompt: "select_account" },
      }),
    });
  });

  it("shows an inline error without redirecting when Google OAuth is disabled in Supabase", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ external: { google: false } }),
      }),
    );
    const { supabase } = await import("@/integrations/supabase/client");
    const el = mount(<AuthForm idPrefix="test-auth" next="/builder?prompt=hi" />);
    const googleBtn = el.querySelector("#test-auth-google") as HTMLButtonElement;

    await act(async () => {
      googleBtn.click();
    });

    expect(supabase.auth.signInWithOAuth).not.toHaveBeenCalled();
    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Google OAuth is not enabled in your Supabase project yet");
  });

  it("triggers anonymous Guest sign-in when clicked", async () => {
    const { supabase } = await import("@/integrations/supabase/client");
    const el = mount(<AuthForm idPrefix="test-auth" next="/builder?prompt=hi" />);
    const guestBtn = el.querySelector("#test-auth-guest") as HTMLButtonElement;

    await act(async () => {
      guestBtn.click();
    });

    expect(supabase.auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });
});

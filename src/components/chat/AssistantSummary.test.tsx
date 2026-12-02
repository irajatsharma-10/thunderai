import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AssistantSummary } from "./AssistantSummary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("AssistantSummary", () => {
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
  });

  it("formats markdown bold, inline code, and numbered lists into structured UI", () => {
    const sample = `You can now test the page:
1. **Calendar Strip**: Filter classes and save in \`localStorage\`.
2. **Booking Flow**: Book a mat instantly.`;

    const el = mount(<AssistantSummary text={sample} hasChanges />);

    expect(el.textContent).toContain("Ready to preview");
    expect(el.textContent).not.toContain("**");
    expect(el.textContent).not.toContain("`");
    expect(el.querySelectorAll("strong").length).toBe(2);
    expect(el.querySelector("code")?.textContent).toBe("localStorage");
    expect(el.querySelectorAll("ol > li").length).toBe(2);
  });
});

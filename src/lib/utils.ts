import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Auto-sizes a textarea up to `maxHeightPx` before handing off to vertical scroll. */
export function resizeTextarea(el: HTMLTextAreaElement | null, maxHeightPx = 120): void {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, maxHeightPx)}px`;
}

/**
 * src/components/landing/AuthModal.tsx
 *
 * Stormpaper-styled authentication modal powered by Supabase Auth
 * (Google OAuth and Guest sign-in).
 */
import * as Dialog from "@radix-ui/react-dialog";
import { X, Zap } from "lucide-react";
import { AuthForm } from "@/components/auth/AuthForm";

interface AuthModalProps {
  dialogOpen: boolean;
  setDialogOpen: (open: boolean) => void;
}

export function AuthModal({ dialogOpen, setDialogOpen }: AuthModalProps) {
  return (
    <Dialog.Root open={dialogOpen} onOpenChange={setDialogOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content font-geist">
          <Dialog.Close asChild>
            <button
              type="button"
              className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-st-ink-soft hover:text-st-ink hover:bg-st-paper-2 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </Dialog.Close>

          <div className="mb-6">
            <div className="inline-flex items-center gap-2 px-3 h-7 rounded-full border border-st-ink bg-st-volt text-[11px] font-medium text-st-ink mb-4">
              <Zap className="w-3 h-3 fill-current" />
              <span>Thunder AI</span>
            </div>
            <Dialog.Title className="text-2xl font-medium tracking-[-0.03em] text-st-ink leading-tight">
              Sign in to <span className="font-serif italic font-normal st-highlight">start building.</span>
            </Dialog.Title>
            <Dialog.Description className="text-[13px] text-st-ink-soft mt-1.5 leading-relaxed">
              Continue with Google or as a guest to save your projects and open the live builder.
            </Dialog.Description>
          </div>

          <AuthForm idPrefix="modal-auth" />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

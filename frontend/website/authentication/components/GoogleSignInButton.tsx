import { Button, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";

export interface GoogleSignInButtonProps {
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  label?: string;
  className?: string;
}

/** Branded Google OAuth trigger button with inline loading indicator. */
export function GoogleSignInButton({
  onClick,
  disabled = false,
  loading = false,
  label = "Continue with Google",
  className,
}: GoogleSignInButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      disabled={disabled || loading}
      onClick={onClick}
      className={cn(
        "h-10 w-full gap-2.5 rounded-xl border-white/15 bg-[#0e1512]/80 text-[#F5F3EF] transition-all hover:border-[#F5F3EF]/35 hover:bg-[#14201b] hover:text-[#F5F3EF]",
        className,
      )}
    >
      {loading ? (
        <SpeederLoader variant="inline" label="Connecting with Google" className="text-[#F5F3EF]" />
      ) : (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path
            fill="#EA4335"
            d="M12 10.2v3.9h5.4c-.24 1.26-.96 2.32-2.04 3.04l3.3 2.56c1.92-1.78 3.04-4.4 3.04-7.5 0-.72-.06-1.42-.18-2.1H12z"
          />
          <path
            fill="#4285F4"
            d="M21.7 12.2c0-.72-.06-1.42-.18-2.1H12v3.9h5.4c-.24 1.26-.96 2.32-2.04 3.04l3.3 2.56c1.92-1.78 3.04-4.4 3.04-7.5z"
          />
          <path
            fill="#FBBC05"
            d="M6.56 14.32a5.88 5.88 0 0 1 0-3.74L3.16 7.94a9.92 9.92 0 0 0 0 8.98l3.4-2.6z"
          />
          <path
            fill="#34A853"
            d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.3-2.56c-.9.6-2.06.98-3.32.98-2.56 0-4.74-1.72-5.52-4.04l-3.4 2.62C4.76 19.9 8.12 22 12 22z"
          />
          <path
            fill="#EA4335"
            d="M12 6c1.46 0 2.78.5 3.82 1.5l2.86-2.86C16.96 3.02 14.7 2 12 2 8.12 2 4.76 4.1 3.16 7.42l3.4 2.62C7.26 7.72 9.44 6 12 6z"
          />
        </svg>
      )}
      <span>{loading ? "Connecting to Google…" : label}</span>
    </Button>
  );
}

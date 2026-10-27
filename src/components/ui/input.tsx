import * as React from "react";

import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    const [passwordVisible, setPasswordVisible] = React.useState(false);
    const baseClassName = cn(
      "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
      className,
    );

    if (type === "password") {
      return (
        <div className="relative w-full">
          <input
            type={passwordVisible ? "text" : "password"}
            className={cn(baseClassName, "pr-11")}
            ref={ref}
            {...props}
          />
          <button
            type="button"
            onClick={() => setPasswordVisible((visible) => !visible)}
            disabled={props.disabled}
            aria-label={passwordVisible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            aria-pressed={passwordVisible}
            title={passwordVisible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            className="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            {passwordVisible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      );
    }

    return <input type={type} className={baseClassName} ref={ref} {...props} />;
  },
);
Input.displayName = "Input";

export { Input };

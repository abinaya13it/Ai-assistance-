"use client";

export function evaluatePasswordChecks(password: string) {
  return [
    { label: "8+ characters", ok: password.length >= 8 },
    { label: "Uppercase (A-Z)", ok: /[A-Z]/.test(password) },
    { label: "Lowercase (a-z)", ok: /[a-z]/.test(password) },
    { label: "Number (0-9)", ok: /[0-9]/.test(password) },
    { label: "Special char (!@#...)", ok: /[^A-Za-z0-9]/.test(password) },
  ];
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  const checks = evaluatePasswordChecks(password);
  const passed = checks.filter((c) => c.ok).length;
  const pct = Math.round((passed / checks.length) * 100);
  const barColor =
    passed <= 2
      ? "bg-destructive"
      : passed <= 4
        ? "bg-orange-500"
        : "bg-green-500";
  const label = passed <= 2 ? "Weak" : passed <= 4 ? "Moderate" : "Strong";

  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Password Strength</span>
        <span className="font-semibold text-foreground">{label}</span>
      </div>
      <div className="h-1.5 w-full bg-border rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {checks.map((c) => (
          <span
            key={c.label}
            className={`text-[10px] px-2 py-0.5 rounded-full border ${
              c.ok
                ? "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/25"
                : "bg-muted text-muted-foreground border-border/60"
            }`}
          >
            {c.ok ? "✓" : "○"} {c.label}
          </span>
        ))}
      </div>
    </div>
  );
}

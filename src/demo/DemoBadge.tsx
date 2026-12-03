import { useT } from '@/i18n';
import { useDemoStore } from './demoStore';
import { exitDemo } from './demoEngine';

export function DemoBadge() {
  const ui = useT("shared");
  const isDemoActive = useDemoStore((s) => s.isDemoActive);

  if (!isDemoActive) return null;

  return (
    <button
      onClick={exitDemo}
      className="fixed bottom-4 right-4 z-[100] rounded-full bg-background border border-destructive/40 px-3 py-1.5 cursor-pointer transition-colors duration-150 hover:border-destructive/70"
      style={{ backgroundImage: "linear-gradient(hsl(var(--destructive) / 0.14), hsl(var(--destructive) / 0.14))" }}
      title={ui("Exit demo mode (Ctrl+Shift+D)")}
      aria-label={ui("Exit demo mode")}
    >
      <span className="text-[10px] font-bold text-destructive tracking-wider uppercase select-none">
        {ui("EXIT DEMO")}
      </span>
    </button>
  );
}

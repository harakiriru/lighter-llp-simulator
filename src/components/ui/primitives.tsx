import React from 'react';
import * as SliderPrimitive from '@radix-ui/react-slider';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import * as CollapsiblePrimitive from '@radix-ui/react-collapsible';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { cn } from '../../lib/cn';

/**
 * Clean Morpho/Linear hairline surface container
 */
export const Surface: React.FC<
  React.HTMLAttributes<HTMLDivElement> & { padded?: boolean }
> = ({ className, padded = true, ...props }) => (
  <div
    className={cn(
      'rounded-xl border border-white/[0.075] bg-[#111113]',
      padded && 'p-5',
      className
    )}
    {...props}
  />
);

/**
 * Radix UI Slider — crisp thin rail, monochrome track, tactile circular handle
 */
export const Slider: React.FC<{
  value: number;
  min: number;
  max: number;
  step?: number;
  onValueChange: (value: number) => void;
  className?: string;
  accent?: 'neutral' | 'blue' | 'emerald' | 'rose';
}> = ({ value, min, max, step = 1, onValueChange, className, accent = 'blue' }) => {
  const rangeColor =
    accent === 'emerald'
      ? 'bg-[#34D399]'
      : accent === 'rose'
        ? 'bg-[#F87171]'
        : accent === 'neutral'
          ? 'bg-white/70'
          : 'bg-[#3B82F6]';

  return (
    <SliderPrimitive.Root
      value={[Math.min(max, Math.max(min, value))]}
      min={min}
      max={max}
      step={step}
      onValueChange={([v]) => {
        if (typeof v === 'number' && Number.isFinite(v)) onValueChange(v);
      }}
      className={cn(
        'relative flex h-5 w-full touch-none select-none items-center',
        className
      )}
    >
      <SliderPrimitive.Track className="relative h-[3px] w-full grow overflow-hidden rounded-full bg-white/[0.10]">
        <SliderPrimitive.Range className={cn('absolute h-full rounded-full', rangeColor)} />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="block h-3.5 w-3.5 rounded-full border border-white/25 bg-[#FAFAFA] shadow-[0_1px_4px_rgba(0,0,0,0.6)] transition-transform duration-100 hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60" />
    </SliderPrimitive.Root>
  );
};

/**
 * Radix UI Switch — sleek monochrome toggle
 */
export const Switch: React.FC<{
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  ariaLabel?: string;
}> = ({ checked, onCheckedChange, ariaLabel }) => (
  <SwitchPrimitive.Root
    checked={checked}
    onCheckedChange={onCheckedChange}
    aria-label={ariaLabel}
    className={cn(
      'peer inline-flex h-[20px] w-[36px] shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/50',
      checked ? 'bg-[#3B82F6]' : 'bg-white/[0.12]'
    )}
  >
    <SwitchPrimitive.Thumb
      className={cn(
        'pointer-events-none block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform',
        checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
      )}
    />
  </SwitchPrimitive.Root>
);

/**
 * Radix UI Tooltip — subtle research info popover
 */
export const TooltipProvider = TooltipPrimitive.Provider;

export const InfoTooltip: React.FC<{ content: string }> = ({ content }) => (
  <TooltipPrimitive.Root delayDuration={180}>
    <TooltipPrimitive.Trigger asChild>
      <button
        type="button"
        className="inline-flex items-center justify-center text-[#63636E] transition-colors hover:text-[#A1A1AA] focus:outline-none"
        aria-label="Info"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
    </TooltipPrimitive.Trigger>
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={6}
        className="z-50 max-w-[260px] rounded-lg border border-white/[0.12] bg-[#18181B] px-3 py-2 text-[11px] leading-relaxed text-[#E4E4E7] shadow-xl"
      >
        {content}
        <TooltipPrimitive.Arrow className="fill-[#18181B]" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  </TooltipPrimitive.Root>
);

/**
 * Segmented Control (Morpho / Linear quiet pill switcher)
 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'inline-flex w-full items-center rounded-lg border border-white/[0.075] bg-[#0A0A0B] p-0.5',
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              'flex-1 rounded-[6px] px-2.5 py-1.5 text-[11px] font-medium transition-all',
              active
                ? 'bg-[#1D1D21] text-[#FAFAFA] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                : 'text-[#71717A] hover:text-[#D4D4D8]'
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Radix Collapsible Section
 */
export const CollapsibleSection: React.FC<{
  title: string;
  meta?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}> = ({ title, meta, open, onOpenChange, children }) => (
  <CollapsiblePrimitive.Root open={open} onOpenChange={onOpenChange}>
    <CollapsiblePrimitive.Trigger asChild>
      <button
        type="button"
        className="flex w-full items-center justify-between py-2 text-left text-xs font-medium text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
      >
        <span className="flex items-center gap-2">
          <span>{title}</span>
          {meta && <span className="font-mono-num text-[11px] text-[#63636E]">{meta}</span>}
        </span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 text-[#63636E] transition-transform duration-150',
            open && 'rotate-180 text-[#A1A1AA]'
          )}
        />
      </button>
    </CollapsiblePrimitive.Trigger>
    <CollapsiblePrimitive.Content className="pt-2.5">{children}</CollapsiblePrimitive.Content>
  </CollapsiblePrimitive.Root>
);

/**
 * Restrained status badge (only semantic tints when truly meaningful)
 */
export const StatusPill: React.FC<{
  tone: 'neutral' | 'positive' | 'warning' | 'negative' | 'accent';
  children: React.ReactNode;
  className?: string;
}> = ({ tone, children, className }) => {
  const styles = {
    neutral: 'border-white/[0.09] bg-white/[0.04] text-[#A1A1AA]',
    accent: 'border-[#3B82F6]/30 bg-[#3B82F6]/10 text-[#93C5FD]',
    positive: 'border-[#34D399]/25 bg-[#34D399]/10 text-[#6EE7B7]',
    warning: 'border-[#FBBF24]/25 bg-[#FBBF24]/10 text-[#FCD34D]',
    negative: 'border-[#F87171]/30 bg-[#F87171]/10 text-[#FCA5A5]',
  };
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium tracking-wide uppercase font-mono-num',
        styles[tone],
        className
      )}
    >
      {children}
    </span>
  );
};

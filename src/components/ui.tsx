/**
 * Shared primitives, built on the design's token names. Nothing here hardcodes
 * a colour, so re-valuing --accent in Settings repaints all of it.
 */
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react'

type Variant = 'primary' | 'ghost' | 'quiet' | 'danger' | 'flow-in' | 'flow-out'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink',
  ghost: 'border border-hairline bg-surface text-ink',
  quiet: 'bg-sunken text-ink-2',
  danger: 'bg-bad text-white',
  'flow-in': 'bg-flow-in text-white',
  'flow-out': 'bg-flow-out text-white',
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-[15px] font-medium transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  )
}

export function Input({
  label,
  hint,
  error,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label?: string
  hint?: string
  error?: string
}) {
  return (
    <label className="block">
      {label && (
        <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{label}</span>
      )}
      <input
        className={`w-full rounded-lg border bg-surface px-3.5 py-3 text-ink outline-none placeholder:text-ink-3 focus:border-accent ${
          error ? 'border-bad' : 'border-hairline'
        } ${className}`}
        {...props}
      />
      {error ? (
        <span className="mt-1.5 block text-[13px] text-bad">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-[13px] text-ink-3">{hint}</span>
      ) : null}
    </label>
  )
}

export function Select({
  label,
  children,
  className = '',
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return (
    <label className="block">
      {label && (
        <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{label}</span>
      )}
      <select
        className={`w-full rounded-lg border border-hairline bg-surface px-3.5 py-3 text-ink outline-none focus:border-accent ${className}`}
        {...props}
      >
        {children}
      </select>
    </label>
  )
}

export function Card({
  children,
  className = '',
  onClick,
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
}) {
  return (
    <div className={`card p-4 ${onClick ? 'cursor-pointer' : ''} ${className}`} onClick={onClick}>
      {children}
    </div>
  )
}

export function Empty({
  title,
  hint,
  action,
}: {
  title: string
  hint?: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-xl border border-dashed border-hairline p-8 text-center">
      <p className="font-medium text-ink">{title}</p>
      {hint && <p className="mx-auto mt-1.5 max-w-xs text-[14px] text-ink-2">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/** Segmented control. Used for every either/or the app exposes. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className = '',
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; hint?: string }[]
  className?: string
}) {
  return (
    <div className={`flex gap-1 rounded-lg bg-sunken p-1 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-md px-2 py-2 text-[13px] font-medium transition ${
            value === o.value
              ? 'bg-surface text-ink shadow-sm'
              : 'text-ink-2'
          }`}
          title={o.hint}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  hint?: string
}) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 py-3 text-left"
    >
      <span className="min-w-0">
        <span className="block text-[15px] text-ink">{label}</span>
        {hint && <span className="block text-[13px] text-ink-3">{hint}</span>}
      </span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${
          checked ? 'bg-accent' : 'bg-sunken border border-hairline'
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
            checked ? 'left-[22px]' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  )
}

export function Row({
  title,
  sub,
  right,
  rightSub,
  edge,
  onClick,
}: {
  title: ReactNode
  sub?: ReactNode
  right?: ReactNode
  rightSub?: ReactNode
  /** Left edge bar colour token -- carries state without a badge to read. */
  edge?: string
  onClick?: () => void
}) {
  return (
    <div
      onClick={onClick}
      className={`relative flex items-start justify-between gap-3 border-b border-hairline bg-surface px-4 py-3.5 ${
        onClick ? 'cursor-pointer active:bg-sunken' : ''
      }`}
    >
      {edge && (
        <span
          className="absolute top-0 bottom-0 left-0 w-1"
          style={{ background: edge }}
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium text-ink">{title}</div>
        {sub && <div className="truncate text-[13px] text-ink-2">{sub}</div>}
      </div>
      {(right || rightSub) && (
        <div className="shrink-0 text-right">
          <div className="tabular text-[15px] font-medium text-ink">{right}</div>
          {rightSub && <div className="tabular text-[13px] text-ink-2">{rightSub}</div>}
        </div>
      )}
    </div>
  )
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-4 pt-5 pb-2 text-[12px] font-medium tracking-wide text-ink-3 uppercase">
      {children}
    </div>
  )
}

export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/40" onClick={onClose}>
      <div
        className="max-h-[88%] overflow-y-auto rounded-t-2xl bg-app pb-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-hairline bg-app px-4 py-3.5">
          <h2 className="cond text-[17px] font-bold text-ink">{title}</h2>
          <button onClick={onClose} className="px-2 text-[15px] text-ink-2">
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

import { cx } from "@/lib/utils"

/** A question with its answers side by side, one of them picked. */
export function Choices<T extends string>({ label, name, value, onChange, options }: {
  label: string
  name: string
  value: T
  onChange: (value: T) => void
  options: { value: T; title: string; hint: string }[]
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] leading-[18px] font-medium text-(--fg)">{label}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={cx(
              "flex cursor-pointer gap-2.5 rounded-[11px] px-3 py-[11px] outline-blue-500 has-focus-visible:outline-2 has-focus-visible:outline-offset-1",
              option.value === value
                ? "bg-(--sel-bg) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent)]"
                : "shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_8%,transparent)] hover:bg-(--ink)/[0.025]",
            )}
          >
            <input type="radio" name={name} value={option.value} checked={option.value === value} onChange={() => onChange(option.value)} className="sr-only" />
            <span
              aria-hidden
              className={cx(
                "mt-px size-4 shrink-0 rounded-full",
                option.value === value
                  ? "bg-(--on-accent) shadow-[inset_0_0_0_5px_var(--accent)]"
                  : "shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--ink)_28%,transparent)]",
              )}
            />
            <span>
              <span className="block text-sm leading-[18px] font-medium text-(--fg)">{option.title}</span>
              <span className="mt-0.5 block text-[12.5px] leading-[17px] text-(--muted)">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

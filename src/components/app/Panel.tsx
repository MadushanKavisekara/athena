import { cx } from "@/lib/utils"

/**
 * The app's two-layer card. The title, description, buttons and footer sit
 * on the outer shell; the content sits on the brighter inner panel.
 */
export function Panel({
  title,
  description,
  actions,
  footer,
  children,
  className,
  bodyClassName,
}: {
  title?: string
  description?: string
  actions?: React.ReactNode
  /** A short line under the content, such as a count or a link onward. */
  footer?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section className={cx("shell flex flex-col", className)}>
      {(title || actions) && (
        <div
          className={cx(
            "flex flex-wrap justify-between gap-2 px-3 pt-2.5 pb-3",
            // A lone title lines up with the middle of its buttons.
            description ? "items-start" : "items-center",
          )}
        >
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-semibold leading-[17px] text-(--fg)">
                {title}
              </h2>
            )}
            {description && (
              <p className="mt-0.5 text-[12.5px] leading-[15px] text-(--dim)">
                {description}
              </p>
            )}
          </div>
          {actions && <div className="flex max-w-full shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cx("panel min-w-0 flex-1 p-4", bodyClassName)}>
        {children}
      </div>
      {footer && (
        <div className="flex items-center gap-1.5 px-3 pt-2.5 pb-2 text-[13px] leading-4 text-(--muted)">
          {footer}
        </div>
      )}
    </section>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <p className="text-sm font-medium text-(--fg) dark:text-(--fg)">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-xs text-(--muted-2) dark:text-(--fg-3)">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

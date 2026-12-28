/**
 * The sidebar's line icons, drawn to match the approved mockup: 16px, a
 * 1.6 stroke with round ends, in the text colour. Remix icons are heavier and
 * read as a different set next to the rest of the app.
 */
type IconProps = { className?: string }

function Icon({ className, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  )
}

export const ChartIcon = (p: IconProps) => <Icon {...p}><path d="M3 13.5V8M8 13.5V3M13 13.5V6" /></Icon>
export const SearchIcon = (p: IconProps) => <Icon {...p}><circle cx="7" cy="7" r="4.5" /><path d="m13.5 13.5-3.2-3.2" /></Icon>
export const SparkIcon = (p: IconProps) => <Icon {...p}><path d="M8 2.5 9.3 6.7 13.5 8 9.3 9.3 8 13.5 6.7 9.3 2.5 8l4.2-1.3z" /></Icon>
export const DocIcon = (p: IconProps) => <Icon {...p}><rect x="3" y="2.5" width="10" height="11" rx="1.5" /><path d="M5.5 6h5M5.5 8.5h5M5.5 11h3" /></Icon>
export const AuditIcon = (p: IconProps) => <Icon {...p}><path d="M4 2.5v4a3 3 0 0 0 6 0v-4M7 9.5v1.5a3 3 0 0 0 6 0V9" /><circle cx="13" cy="7.5" r="1.5" /></Icon>
export const GoogleIcon = (p: IconProps) => <Icon {...p}><path d="M13 8.2H8.2M13 8.2A5 5 0 1 1 11.5 4.5" /></Icon>
export const KeyIcon = (p: IconProps) => <Icon {...p}><circle cx="5.5" cy="10.5" r="3" /><path d="m7.6 8.4 5.4-5.4M11 4.5l1.5 1.5" /></Icon>
export const SwordIcon = (p: IconProps) => <Icon {...p}><path d="m3 13 3-3M2.5 10.5l3 3M5 11 13.5 2.5v2L7 11" /></Icon>
export const LinkIcon = (p: IconProps) => <Icon {...p}><path d="M7 9a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.7.7M9 7a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.7-.7" /></Icon>
export const CalendarIcon = (p: IconProps) => <Icon {...p}><rect x="2.5" y="3.5" width="11" height="10" rx="2" /><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" /></Icon>
export const ResultsIcon = (p: IconProps) => <Icon {...p}><path d="M2.5 4h7M2.5 7.5h5M2.5 11h4" /><circle cx="11.5" cy="10" r="2" /><path d="m13 11.5 1.2 1.2" /></Icon>
export const PeopleIcon = (p: IconProps) => <Icon {...p}><circle cx="6" cy="5.5" r="2.5" /><path d="M1.8 13.2a4.3 4.3 0 0 1 8.4 0M10.6 3.3a2.5 2.5 0 0 1 0 4.4M12.2 9.8a4.3 4.3 0 0 1 2 3.4" /></Icon>
export const RouteIcon = (p: IconProps) => <Icon {...p}><circle cx="3.8" cy="12.2" r="1.6" /><circle cx="12.2" cy="3.8" r="1.6" /><path d="M5.4 12.2h5.1a2.1 2.1 0 0 0 0-4.2h-5a2.1 2.1 0 0 1 0-4.2h5.1" /></Icon>
export const BookingIcon = (p: IconProps) => <Icon {...p}><rect x="2.5" y="3.5" width="11" height="10" rx="2" /><path d="M5.5 2v3M10.5 2v3M5.8 9.3l1.6 1.6 3-3.2" /></Icon>
export const PlayIcon = (p: IconProps) => <Icon {...p}><rect x="2" y="3" width="12" height="10" rx="2" /><path d="M6.8 6v4l3.2-2z" /></Icon>
export const BookmarkIcon = (p: IconProps) => <Icon {...p}><path d="M4.5 2.5h7v11L8 11l-3.5 2.5z" /></Icon>
export const GearIcon = ({ className }: IconProps) => (
  // A real cog: drawn on a 24-unit grid, so its stroke is set to match the
  // 1.6 of the 16-unit icons once both render at 16px.
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
)
export const UpDownIcon = (p: IconProps) => <Icon {...p}><path d="m5 6 3-3 3 3M5 10l3 3 3-3" /></Icon>

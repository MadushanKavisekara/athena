/** Named colours (theme variables) for annotations, sparklines and labelled states. */
export const PALETTE = {
  blue: "var(--accent)",
  violet: "var(--chart-2)",
  emerald: "var(--chart-5)",
  amber: "var(--chart-6)",
  cyan: "var(--chart-3)",
  pink: "var(--chart-4)",
  lime: "#84cc16",
  fuchsia: "#d946ef",
  gray: "#7f7f7f",
  red: "var(--bad)",
} as const

export type PaletteKey = keyof typeof PALETTE

export const GRAPH_COLOR = "var(--chart-1)"

// Theme colours (see styles.css): the brand blue first, then violet (AI
// search, next to organic), then vibrant hues that stay apart from each other.
// CSS variables work in SVG attributes, so every chart follows the theme.
const GRAPH_SERIES_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
] as const

export function graphSeriesColor(index: number) {
  return GRAPH_SERIES_COLORS[index % GRAPH_SERIES_COLORS.length]
}

export const ANNOTATION_COLORS: Record<string, string> = {
  algo_update: PALETTE.red,
  content_publish: PALETTE.emerald,
  migration: PALETTE.amber,
  campaign: PALETTE.blue,
  technical: PALETTE.violet,
  other: PALETTE.gray,
}

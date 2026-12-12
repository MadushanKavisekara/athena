export type GoogleTokens = {
  access_token?: string | null
  refresh_token?: string | null
  scope?: string
  token_type?: string | null
  expiry_date?: number | null
  id_token?: string | null
}

export type GooglePropertyLists = {
  /** Whether Google has given Athena permission to read Analytics. */
  analyticsGranted: boolean
  searchConsole: Array<{
    id: string
    name: string
    permissionLevel: string
  }>
  analytics: Array<{
    id: string
    name: string
    accountName: string
  }>
}

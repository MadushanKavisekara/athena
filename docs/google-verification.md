# Google approval for Analytics access

[Back to the README](../README.md)

Your installation needs Google's approval before more than 100 people can
connect Google Analytics, and until then they see an "unverified app" warning.

- **Search Console access** (`webmasters.readonly`) is non-sensitive and needs
  no review.
- **Google Analytics access** (`analytics.readonly`) is sensitive. Athena asks
  for it only when someone presses **Connect Google Analytics** in Settings,
  Integrations, so signing in and Search Console never show the warning.

This page is what to send Google for your own OAuth project. Verify your
branding (app name and logo) in Google Auth Platform first.

## What to send Google

Open Google Cloud > Google Auth Platform > Data access, fill in the two
fields below the Analytics scope, press Save, then go to Verification centre
and press **Submit for verification**.

### "How will the scopes be used?" (paste as is, under 1,000 characters)

> Athena is an SEO dashboard for website owners. After a user connects Google
> Analytics for their own website, Athena reads that property's daily reports
> (sessions, engaged sessions, conversions, landing pages and session sources)
> with analytics.readonly. It uses them to show how many visits came from organic search and from AI
> assistants such as ChatGPT and Perplexity, on the Overview and AI Search
> pages. Athena never changes Analytics settings or data. Read-only access is
> the narrowest scope that allows reading reports through the Analytics Data
> API and listing the user's properties so they can pick one; there is no
> narrower scope for report data. Data is shown only to the user who connected
> it, is not sold or used for advertising or AI training, and is deleted when
> the user deletes the website or their account in Athena.

### The demo video (YouTube, can be "Unlisted")

Google wants one unbroken screen recording in English. About two minutes is
plenty. Record it in Chrome on your app's address with a test Google account
that can see an Analytics property.

1. Show the address bar on your app's address and sign in with Google.
2. Open Settings, Integrations and press **Connect Google Analytics**.
3. On Google's screen, click the app name to show the developer details,
   then show the address bar so the OAuth **client ID** is visible
   (`client_id=...` in the address).
4. Show the permission list, including "See and download your Google
   Analytics data", and press **Continue**. If the unverified-app warning
   appears, show it, press Advanced, then continue.
5. Back in Athena, pick the Analytics property and press **Save properties**.
6. Open **AI Search** and the **Overview** and point at the numbers that come
   from Analytics (AI sessions, sessions by assistant, landing pages).
7. Open Settings > Profile and show **Delete my account**, which removes the
   data.

Upload it to YouTube as Unlisted and paste the link into the "YouTube link"
field.

### After submitting

Google usually replies by email within a few days to a few weeks, sometimes
with questions. Reply from the same Google account. Nothing in the app needs
to change when the approval arrives: the warning and the 100-person limit
simply go away.

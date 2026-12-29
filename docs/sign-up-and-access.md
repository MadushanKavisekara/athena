# Sign-up and access

Each person signs in with their own Google account and creates private
workspaces. All workspaces in an installation share one database,
but other users cannot open or change them unless the owner shares one.

## Share a workspace

In **Settings > Sharing**, press **Invite someone** and enter their Google
email. Choose what they can do (view, or also edit) and what they can see (every
page, or only the ones you turn on). Athena does not send emails, so copy the
link and send it yourself; it works only for that Google account.

- **Preview** shows your website exactly as that person sees it.
- People who can edit may run paid checks and research, which are charged to
  your DataForSEO balance and count against your daily limit.
- Settings, connections and the list of people stay with you.
- Changing or removing access takes effect at once. What they added stays.

An invite lets someone create an account even while sign-up is closed, when the
installation's owner sends it.

## Open sign-up (the default)

Anyone with a Google account can create an account: signing in for the first
time creates it. The website's **Get started** buttons go straight to the
app's sign-in page, and old waitlist links redirect there too.

The owner can switch this in **Settings > People and sign-up**:

- **Open:** anyone can create an account.
- **Closed:** only people on the People list can sign in. Everyone else is
  pointed to the waitlist form, and the owner approves them one by one.

Sign-up is stored in the `settings` table under `signup:open`.

## Waitlist

When sign-up is closed, the public `/waitlist` form records requests in
`beta_waitlist`. Joining does not grant access. Approving a request in
Settings, People and sign-up lets that email sign in. Athena does not send emails, so
tell people yourself.

## Remove or restore a person

Removing a person immediately disables sign-in on subsequent requests and
keeps their workspaces and data. A removed person cannot get back in through
open sign-up. Approving the same email again restores their access.

## Deleting an account

People delete their own account in **Settings > Profile > Delete my account**.
It removes every workspace they own with all of its data, their settings,
notes and photo, then the account. The owner account cannot be deleted there.

## Google permissions

Signing in asks only for the email address and name. Connecting a website asks
for read-only Search Console access. Analytics is a separate, optional step,
because Google still has to approve that permission. See
[Google approval](google-verification.md).

/**
 * What a website wants people to do. It depends on the business, so nothing
 * counts until its owner picks one, and the page takes the name of the choice.
 */
export const GOALS = {
  bookings: { page: "Bookings", one: "booking", many: "bookings", did: "Booked", choice: "Book something", count: "Guests" },
  orders: { page: "Orders", one: "order", many: "orders", did: "Ordered", choice: "Order from a shop", count: "Items" },
  sales: { page: "Sales", one: "sale", many: "sales", did: "Bought", choice: "Buy one thing", count: "Quantity" },
  calls: { page: "Calls", one: "call", many: "calls", did: "Booked a call", choice: "Book a call", count: "People" },
  signups: { page: "Sign-ups", one: "sign-up", many: "sign-ups", did: "Signed up", choice: "Sign up", count: "Seats" },
  leads: { page: "Leads", one: "lead", many: "leads", did: "Got in touch", choice: "Ask for a quote or a reply", count: "People" },
} as const

export type GoalKind = keyof typeof GOALS
export const GOAL_KINDS = Object.keys(GOALS) as GoalKind[]

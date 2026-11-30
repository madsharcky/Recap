# Research — Does Stripe Connect work with international customers per tenant?

Date: 2026-11-30. Method: primary sources (Stripe official docs via `stripe docs` and
web fetch of docs.stripe.com / support.stripe.com / stripe.com/global), plus
secondary sources for Kenya-specific availability.

## Question

Does Stripe Connect work with international customers per tenant — i.e. each tenant
in a platform (one connected account per tenant) accepting payments from end customers
in other countries? Specifically: will Judith's Kenyan tenant(s) and/or a Kenyan
platform work with Connect for international buyers?

## Findings

### 1. Kenya is NOT a Stripe-supported country

Stripe's own global availability page (stripe.com/global) lists Kenya under
"Erweitertes Netzwerk" (extended network) via **Paystack**, not under directly-supported
countries. Kenya is where Stripe funnels Kenyan businesses through Paystack
(Stripe's Africa subsidiary), even though Paystack was acquired by Stripe.

- stripe.com/global — Kenya (KE) flag with "Erweitertes Netzwerk" → paystack.com/stripe/kenya
- persuasion-nation.com/is-stripe-available-in-kenya/ — "Stripe is currently supported in 46
  countries, but Kenya is not one of them. To open a Stripe account in Kenya, you must have
  a business in any Stripe-supported country."
- academy.mctaba.com/blog/how-to-use-stripe-in-kenya-and-alternatives — "Stripe does not
  directly support Kenyan businesses."
- infohub.co.ke/how-to-open-a-stripe-account-in-kenya/ — "In practice this means a Kenyan
  business opens a Paystack account, not a Stripe account."
- easybrise.com/formation/stripe-account-from-kenya — "Stripe serves Kenya through Paystack…
  when a US LLC with its own Stripe account is better, US banking, fees and KRA tax."

Implication: a Kenyan-based tenant cannot open a Stripe account directly, and therefore
cannot be a connected account in a Stripe Connect platform.

### 2. Stripe Connect with connected accounts in OTHER countries (than the platform) is supported

Connected accounts do NOT have to be in the platform's country. Evidence:

- Stripe support — Stripe Terminal use by connected accounts in different countries:
  "Platforms can deploy Stripe Terminal readers to their connected accounts that are based
  in a different country. The connected accounts must have the card_payments capability,
  and the platform must create charges using one of the following: Direct charges; Destination
  charges with the on_behalf_of parameter set to the Connect Account."
  (support.stripe.com/questions/stripe-terminal-use-by-connected-accounts-in-different-countries)
- Stripe employee on r/stripe: destination charges + on_behalf_of "is the equivalent of
  instructing Stripe to create a charge on the connected account"; "we are working to
  remove these cross-border oddities" (r/stripe, 6y ago). Note the "oddities" framing —
  cross-border Connect flows are treated as an edge case, not a first-class pattern.

So, in principle, a platform in a Stripe-supported country CAN onboard connected accounts
in other countries. The supported SaaS configuration is direct charges on connected accounts.

### 3. Cross-border payouts (platform → connected account, different regions) are limited

- Connect cross-border payouts docs: only platforms based in **US, UK, EEA, Canada, or
  Switzerland** can transfer funds to connected accounts in those regions. Kenya is NOT in
  that list. ("Stripe doesn't support self-serve cross-border payouts to countries outside
  the listed regions. Contact sales to discuss alternatives, or use Global Payouts.")
- Global Payouts: sends to recipients in 160+ markets, but only from platforms in **US and
  UK** (senders). Kenya (KES) IS a supported Global Payouts recipient country — but this
  is Treasury/payouts-only, not a SaaS payments pattern, and requires Treasury activation.
- Cross-border destination charges with on_behalf_of: required when platform and connected
  account are not in the same region (docs: "With certain exceptions… you must specify the
  connected account as the settlement merchant using the on_behalf_of parameter").

### 4. International end customers (the actual question) — no hard country restriction in Stripe docs

Stripe's own documentation does NOT flatly prohibit a connected account (in supported
country X) from accepting payments from customers in other countries. The practical
constraints come from:
- The connected account must have the card_payments capability and be in a Stripe-supported
  country (Kenya fails this — see finding 1).
- Funds settle in the connected account's country.
- FX: presentment currency differs from settlement currency — Stripe charges an FX
  conversion fee; fees depend on the connected account's country.

The Stripe planner, however, explicitly marks SaaS direct charges with end customers not
in the same country as the connected account as **"Not supported. End of tree."** — this is a
planner verdict, not a Stripe docs verdict. The docs themselves do not say that.

### 5. Kenya-specific path: Paystack (Stripe subsidiary) — supports international payments

- support.paystack.com ("Enabling international payments for your business"): "With Paystack,
  you can receive payments from customers anywhere in the world using a Mastercard, Visa, or
  Verve card. For Nigeria, Kenya, and South Africa-based businesses, we also support
  international payments through American Express cards."
- Paystack in Kenya: 1.5% M-PESA (no fixed amount), 2.9% local card, 3.8% international cards
  (onlinejobsreveiws.co.ke). T+2 settlement. Settles to M-PESA/bank.
- Kenyan businesses can use Paystack directly; M-PESA + international card payments.
- A US LLC with its own Stripe account is an alternative — more setup, more US tax/fees
  (KRA/US filing).

## Conclusion / recommendation for RECAP

The Stripe Connect per-tenant architecture is **not viable as-is** for the Kenyan business:

- Kenya is not a Stripe-supported country; a Kenyan business cannot open a Stripe account
  directly (Stripe funnels Kenya through Paystack). Therefore a Kenyan tenant cannot be a
  connected account, and "platform + connected-account-in-Kenya + international customers"
  has no supported Connect path.
- The planner's "not supported" verdict for international end customers is honest about the
  pattern; but the deeper blocker is Kenya itself, not the end-customer geography.

Recommended paths:
- **Paystack** (Stripe subsidiary) per tenant for local + international card payments.
  Direct fit for a Kenya-based tenant; international payments supported (Visa/Mastercard/
  Verve/Amex). M-PSA payments are local, which also covers the M-Pesa question that was
  open from the start.
- **US LLC + Stripe** (or another Stripe-supported country) per tenant, with global Stripe
  payments — supported, but adds entity + tax/regulatory overhead, not appropriate for a
  solo tour guide without a second tenant and real volume.
- **Re-evaluate after Stripe expands to Kenya** — the planner verdict disappears the moment
  Kenya becomes a supported country; the plain per-tenant Stripe account path would then
  work. Track Stripe's Kenyan rollout (paystack.com/stripe/kenya).

Sources:
- https://stripe.com/global (Kenya = paystack, extended network)
- https://docs.stripe.com/connect/connect-cross-border-payouts
- https://support.stripe.com/questions/stripe-terminal-use-by-connected-accounts-in-different-countries
- https://support.stripe.com/questions/pay-out-to-connected-accounts-in-other-countries
- https://docs.stripe.com/global-payouts
- https://docs.stripe.com/global-payouts/recipient-countries (Kenya/KE/KES listed)
- https://docs.stripe.com/connect/direct-charges
- https://docs.stripe.com/connect/saas
- https://support.paystack.com/en/articles/2130690 (international payments for Kenya)
- https://www.reddit.com/r/stripe/comments/mut6f2 (Stripe employee: OBO vs direct)

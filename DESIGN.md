# Rotaract Certify — Design System

## Public

- No floating public navbar — brand lives in the centered masthead only
- Catalog list first; soft rounded search
- Similar tools as quiet cards (not a table)
- Typography: Newsreader + Source Sans 3
- Activity pages may show quiet trust meta (`N recipients · M downloaded`) — no homepage totals strip
- Descriptions may include allowlisted rich text (bold/italic/lists/sizes); no cards in the hero

## Admin workflow (binding)

1. **Details** — title, description, status, SEO share fields  
2. **Design** — upload PNG artwork (keys for recipient assignment)  
3. **Recipients** — certificate fields, CSV/Sheet import, webhooks API, add recipients, assign designs  
4. **Placement** — place certificate fields on each design  
5. **Managers** — view roster; platform admins invite / cancel / remove  

Create activity lands on **Design**. Spreadsheet import prefers **CSV file upload**, with Google Sheet as an option.

## Voice & copy (binding)

- Speak to certificate seekers and organizers — never to engineers.
- Ban in UI: R2, Firestore, RTDB, canvas, browser generation, callable, database, Platform/Management jargon.
- Public CTA language: find → confirm → **download your certificate**.
- Admin CTA language: upload design → add recipients → place text → publish.
- Prefer “recipients”, “design”, “placement”, “organizer” over “participants”, “templates”, “layout”, “platform admin” in UI copy (internal keys may still say `participants` / `templates` / `layout`).

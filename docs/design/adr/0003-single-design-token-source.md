# ADR-0003 · Single Design-Token Source

| Status | Accepted |
| Date | 2026-05-14 |
| Owner | Frontend Lead + Design Lead |
| Reviewers | Eng team |
| Supersedes | — |
| Superseded by | — |
| Affects | `frontend/apps/web/src/styles/**`, `docs/design/10-design-tokens.md`, `docs/design/01-brand.md` |

## 1. Context

Shared components and product pages need the same color, radius, shadow,
typography, and motion values. Independent token definitions
would let those consumers drift.

## 2. Decision

There is **exactly one source of design tokens**: CSS variables defined in
`frontend/apps/web/src/styles/carbon-copy.css`. The `@theme inline` block in
`frontend/apps/web/src/styles/globals.css` maps those variables to Tailwind
utilities. Product pages consume these shared tokens instead of defining a
second palette or token system.

## 3. Rationale

- **Drift is the root cause.** A second token source becomes a target for
  improvisation. The only durable answer is one source.
- **CSS variables are the right primitive.** They cross the
  RSC / Client boundary cleanly.
- **Tailwind aliases keep DX fast.** Devs write `bg-paper`, not
  `bg-[hsl(var(--paper))]`.
- **Shared aliases stay inspectable.** Utility classes resolve to the same
  CSS variables that inline styles and third-party component adapters consume.

## 4. Alternatives Considered

| Alternative                                   | Pros                                   | Cons                              | Why not chosen                        |
| --------------------------------------------- | -------------------------------------- | --------------------------------- | ------------------------------------- |
| Independent component token systems           | Local customization                    | Drift and conflicting definitions | Rejected                              |
| Style Dictionary multi-platform tokens        | Vendor-neutral, multi-output           | Adds a build step for a web UI    | Unnecessary for the current consumers |
| CSS variables + Tailwind `@theme inline`      | One token source with native utilities | Requires explicit aliases         | Adopted                               |
| CSS-in-JS theming (Vanilla Extract, Stitches) | Type-safe, scoped                      | Adds bundle, breaks RSC boundary  | Rejected                              |

## 5. Consequences

Positive:

- Single mental model for color / radius / shadow / typography.
- RSC and Client agree.
- CI grep rules become trivial.

Negative:

- Some plugins (charts) need a small adapter to consume HSL.

Neutral:

- Hot reload behavior identical to existing setup.

## 6. Implementation Rules

1. Define token values in `carbon-copy.css`.
2. Keep Tailwind color, radius, shadow, and animation aliases in the shared
   `@theme inline` block; aliases reference the source variables.
3. The web app imports `styles/globals.css`, its one stylesheet.
4. Components use the shared utilities or CSS variables. Include contrast checks
   for new token values. A share card, drawn without our CSS, repeats the values
   it needs in `app/og/palette.ts`.

## 7. SSOT Documents Affected

- `docs/design/10-design-tokens.md` — full token spec.
- `docs/design/01-brand.md` — references the new token names.
- `docs/design/11-component-library.md` — primitives import only token-based
  classes.
- `frontend/CLAUDE.md` — Hard rule 1 + Hard rule 4.

## 8. Acceptance Criteria

- [ ] Product UI does not introduce independent color-token definitions.
- [ ] All Tailwind utilities consuming colors resolve to CSS variables.

## 9. References

- Frontend audit `docs/design/north-star.md §1`.
- Charter `docs/design/00-charter.md §7-N1, N5`.
- `docs/design/10-design-tokens.md` (canonical spec).
- [Tokens](../../../frontend/apps/web/src/styles/carbon-copy.css)
- [Stylesheet entry](../../../frontend/apps/web/src/styles/globals.css)

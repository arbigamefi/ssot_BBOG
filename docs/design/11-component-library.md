# 11 · Component Library

| Owner | Frontend Lead |
| Status | Active |
| Last Updated | 2026-12-07 |
| Depends on | `01-brand.md`, `10-design-tokens.md`, `../architecture/overview.md` |
| Supersedes | Draft v1 component platform spec |

The component library exists to keep product UI consistent. It is not a
standalone platform goal.

There is no component package. Shared components live in `frontend/apps/web/src/components`, the
frame in `app-shell`, and everything else with its feature.

## 1. Where A Component Lives

| Place                | Examples                                                        | Rule                                  |
| -------------------- | --------------------------------------------------------------- | ------------------------------------- |
| `components`         | `SlipDialog`, `StatePage`, `FactList`, toasts, `page-styles.ts` | No product data; at least two users   |
| `app-shell`          | `AppShell`, header, footer, wallet, compliance                  | One of each                           |
| `features/<name>`    | a room's table and slip, the receipt, the portfolio             | The default: local until it is shared |
| `styles/globals.css` | `print-*` and `table-*` materials                               | How an object looks, never what it is |

## 2. Printed Objects

Carbon copy (`01-brand.md` §6) boxes only printed objects. They are shared because the home
page, the game rooms and the receipt page all print them:

| Component  | What it is                                                                                     | Consumers                                |
| ---------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Receipt    | The settled record of a bet (`04-page-blueprints.md` §1): leaders, tear line, stamp, torn edge | home, every room, receipt page, activity |
| Slip       | The quote that prints into a receipt; owns the main action                                     | every room                               |
| TicketStub | A game's name, multiplier range and link, with a perforation                                   | home, portfolio                          |
| Stamp      | A 2px ring with a word or a number: settled, step numbers, 18+                                 | receipt, home steps, footer              |
| Scale      | The dice table: a printed strip with a dashed cut and punched rolls                            | dice room                                |

Rules:

- Printed figures use `font-print`; everything else uses `font-text`.
- Ink appears only on paper. On carbon, a printed object sits on its own paper sheet.
- No other component draws a box, a card background or a shadow.
- A printed object takes its content as data and never computes money: amounts arrive as
  exact values from the SDK or the bet index.

## 3. Import Rules

- Pages compose feature components.
- `components` must not import app routes or product data hooks.
- Wallet- and RPC-aware components stay in the approved wallet, action and data boundaries.

## 4. Amount Inputs

Asset amounts must use bigint-safe input behavior:

- no native `<input type="number">`;
- no `parseFloat` or `Number(...)` on user-entered amounts;
- no scientific notation;
- decimals come from release metadata;
- max/min validation happens before simulation.

## 5. Component Quality

Any shared component should have:

- accessible label/name behavior;
- focus-visible state;
- disabled/loading state where relevant;
- Carbon copy utilities only;
- a focused test when logic exists.

## 6. Do Not Do

- Do not reintroduce `cyber-*` primitives.
- Do not create a second shell.
- Do not create one-off shared components for a single feature.
- Do not add arbitrary hex, radius, or shadow values.
- Do not add new visual variants because one page wants a different mood.

## 7. Verification

```bash
rg -nE "cyber-|visual-system|--ag-" frontend/apps/web/src
rg -nE "bg-\\[#|text-\\[#|border-\\[#|shadow-\\[" frontend/apps/web/src
rg -nE "from ['\\\"]wagmi|from ['\\\"]viem|from ['\\\"]@rainbow" frontend/apps/web/src/app
```

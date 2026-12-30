# Agent instructions

Before changing live-map, map-data, or WebSocket code, read:

- [`docs/live-map-updates.md`](docs/live-map-updates.md) for the live-map architecture, DTOs, and update flow.
- [`docs/security-findings.md`](docs/security-findings.md) for reviewed risks, mitigation status, and remaining privacy decisions.

Treat player names and precise map coordinates as public data in the current shareable-map design. Keep browser DTOs free of `privateid` and raw Steam IDs, and update the relevant docs and tests when changing these guarantees.

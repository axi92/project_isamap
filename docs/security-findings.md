# Security Findings

Review scope: the staged and untracked live-map/WebSocket changes and the API/UI code those changes use. This is a focused code review, not a full application or dependency audit. The popup HTML sink and unauthenticated HTTP map-data route predate the live-broadcast changes; live broadcasts also deliver the same server-supplied values to that sink.

## 1. Stored XSS through map marker popups — High

**Affected code:** `ui/src/_custom/service/map/mapService.ts` (popup construction in `updateMarkers()` and `bindPopup()` in `updateMarkersGeneric()`).

Before mitigation, player and tribe names were interpolated into strings which Leaflet rendered as HTML. The API validated these fields as strings but did not sanitize HTML. A party able to publish map data (normally someone holding the server's `privateid`, and potentially a player able to control an in-game name) could submit markup, which could execute when a map viewer opened the affected marker. The popup mitigation is recorded below.

**Mitigation:** Construct popup DOM and assign untrusted values using `textContent`; do not pass interpolated untrusted strings as HTML. Add a regression test for markup-like names and constrain field lengths.

**Status:** Mitigated in the UI by constructing popup DOM and writing each line as a text node. API string lengths are also bounded. The UI package has no unit-test script, so the popup safety currently relies on the DOM-text implementation and build verification rather than an automated UI regression test.

## 2. Unbounded WebSocket room subscriptions — Medium

**Affected code:** `api/src/event/event.gateway.ts`, `onMapDataRequest()`.

The unauthenticated `mapdata` handler joins `server:${publicId}` before checking whether the requested server exists. It does not validate the message, cap a socket's subscriptions, or limit request frequency. A client can request many arbitrary IDs and accumulate room memberships for the lifetime of its connection, consuming server memory. The gateway also enables permissive Socket.IO CORS; CORS is not a substitute for message validation or resource limits.

**Mitigation:** Validate the ID and its length, look up data before joining, and cap per-socket room memberships. Add request throttling if the application has an appropriate rate-limit mechanism. Preserve public map access if that is the product intent.

**Status:** Mitigated in the gateway: IDs are validated, unknown maps are not joined, each socket is kept in at most one map room, and mapdata requests are limited to five per second per socket. This is per-process protection; deployment-level connection limits are still recommended.

## 3. Publisher data volume can amplify into broadcasts — Medium

**Affected code:** `api/src/server/dto/server.dto.ts` (`LiveMapDTO` nested arrays and strings), `api/src/server/server.service.ts` (`processData()`).

The ingestion DTO validates basic types and nested objects, but does not bound array sizes or string lengths. A party with a server's `privateid` can submit large or frequent updates; each accepted update is sent to every subscriber in that server's room. The default HTTP body-size limit provides some protection per request, but does not limit request frequency or broadcast fan-out.

**Mitigation:** Bound array sizes and user-controlled string lengths, and apply per-server ingestion/broadcast rate limits or coalescing that match the legitimate game-server update cadence.

**Status:** Partially mitigated: API DTOs cap strings and arrays, and the service accepts at most five updates per second per server. This in-memory limit is per process and validation still runs before it; configure an upstream request-rate limit as defense in depth, especially for multi-instance deployments.

## 4. Public map data includes player identifiers and live locations — Context-dependent

**Affected code:** `shared/map.dto.ts`, `api/src/server/server.service.ts`, `api/src/event/event.gateway.ts`.

The public map response and WebSocket broadcast expose player names, tribe data, and precise coordinates without authentication. Raw Steam IDs are not included in the current client DTO. A `publicId` is an identifier, not an authorization control; the unauthenticated HTTP endpoint already exposed map data before live broadcasts were added.

**Mitigation / decision:** Confirm that server owners and players consent to public exposure. If maps are not intended to be public, authorize both HTTP and WebSocket access. Otherwise, minimize identifiers and location precision.

**Status:** Raw Steam IDs are replaced in HTTP and WebSocket client DTOs with stable HMAC pseudonyms keyed by the server's private ID; marker identity remains stable without disclosing the Steam ID. Player names and precise coordinates remain public to support the current shareable-map behavior, so the product's consent/sharing decision still applies.

## 5. Map subscriptions and event listeners survive page unmount — Low

**Affected code:** `ui/src/_custom/views/pages/Map.vue`, `ui/src/_custom/event/event.service.ts`, `api/src/event/event.gateway.ts`.

The map page registers a mitt listener without removing it on unmount, and the socket has no unsubscribe/room-leave flow. Navigating between maps can retain old handlers and room memberships, causing unnecessary browser work, memory use, and delivery of updates for maps no longer being viewed.

**Mitigation:** Remove the mitt listener on unmount and add a validated unsubscribe flow (or otherwise cap subscriptions) so the socket leaves rooms when maps are no longer active.

**Status:** Mitigated: the map page unregisters its handler and emits `unmapdata` on unmount; the gateway validates the ID and leaves that room.

## Positive checks

- The backend derives the broadcast `publicId` from the server record matched by `privateid`; it does not trust a caller-supplied public ID for routing.
- The new map-data and broadcast paths explicitly project fields and omit `privateid`.
- Fixture IDs return cloned calibration data with `privateid` removed; arbitrary fixture suffixes do not expose live server data.

# EventHive AI Intelligence — Deterministic Trend Foundation v2

## Purpose

This stage strengthens the deterministic EventHive trend engine before adding additional AI complexity. Quantitative trend truth remains derived from Firestore application data and is independent of Gemini or embeddings.

## Data sources

- `events`: event creation activity, lifecycle/status, category, city, scheduled time, and persisted RSVP count.
- `eventRSVPs`: actual RSVP records and RSVP creation timestamps.
- `eventRequests`: community demand and request lifecycle, including collecting demand, threshold reached, confirmed, and declined states.

The trend service reads these sources through repositories. It does not query Firestore directly.

## Metrics

The deterministic response now includes:

- Event creation velocity: first-half versus second-half activity rate and percentage change.
- RSVP velocity: first-half versus second-half RSVP creation rate and percentage change.
- Category and city activity.
- Category and city RSVP totals.
- RSVP engagement: percentage of events in the analysis window that have at least one RSVP.
- Event lifecycle status counts for the analyzed event cohort.
- Community-request lifecycle status counts.
- Community demand total and threshold-reached requests.
- Request fulfillment: confirmed requests, resolved requests, and confirmation rate.
- Category momentum: category-level velocity calculated from event creation timestamps.
- Supply-versus-demand evidence combining event creation and community requests.

## Interpretation rules

The engine reports measured signals. It does not infer causation.

A category with rising event creation is an activity signal, not proof of increased user preference. A high RSVP count is engagement evidence, not proof that an event is successful. Community demand is separate from published event supply and must not be silently merged with RSVP activity.

The response is versioned as `phase2-deterministic-trends-v2` so downstream explanation layers can identify the exact evidence contract.

## Query behavior

The endpoint remains:

`GET /api/chatbot/tools/trend-analysis`

The existing `days`, `category`, and `city` filters remain supported.

RSVP filtering is attributed to matching events independently of event creation-window filtering. This prevents RSVP activity from disappearing merely because the RSVP belongs to an older event.

Community request analytics include the full request lifecycle rather than only active requests.

## Next stage

Gemini should remain an explanation layer only. It receives the structured deterministic evidence and converts it into concise natural language. It must not calculate metrics or query Firestore.

Vertex AI embeddings should be introduced only after the deterministic contract is stable and tested. Embeddings are appropriate for semantic event similarity, similar-event discovery, semantic conflict evidence, and semantic trend clustering. They should supplement—not replace—the deterministic scheduling and trend rules.

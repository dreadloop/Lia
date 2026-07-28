# Repository guidance

## Atomic initial render is intentional

Lia deliberately waits for the active profile's icons and background to be
restored before its first grid render. The resulting atomic page load is a
product decision: the complete grid should appear at once instead of tiles or
icons popping in individually.

Do not report this startup barrier as a performance problem or recommend
progressive/per-icon rendering based only on general best practices. Revisit
the decision only when profiling or user-visible measurements demonstrate a
real startup regression. Changes that deliberately alter this behavior should
include that evidence and update this guidance.

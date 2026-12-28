---
tags:
  - sentinel-guard
---

# Architecture

```mermaid
graph LR
    D[Dashboard] --> A[FastAPI]
    X[Chrome extension] --> A
    L[Live sender] --> A
    A --> C{Checks: size, type, key, rate, format}
    C --> N[Normalise]
    N --> G[Language detector]
    N --> T[Text model]
    N --> U[URL model]
    T --> S[Weighted score]
    U --> S
    G --> S
    S --> V[Verdict]
    V --> P[(Supabase)]
    P --> R[Realtime feed]
    R --> D
```

- The text and URL models run at the same time. Each has 5 seconds.
- If either one fails, the answer is 503 and there is **no verdict**.
- The dashboard never holds the API key. Its own server adds it.

Training is separate and offline: see [[Pipeline]].

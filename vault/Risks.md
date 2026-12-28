---
tags:
  - sentinel-guard
---

# Risks

| Risk | What we do |
|---|---|
| Urdu, Arabic and Roman Urdu training text is translated or converted by machine | Report each language alone, and say so in Model Lab |
| Spam is not the same as phishing | State it. English phishing mail stays the main positive class |
| The model learns where a message came from, not what it says | Several legitimate sources, headers removed, top words checked by eye |
| Safe links in the data are mostly plain homepages | Shortcut check before any URL score is trusted |
| Internet fails at the venue | Phone hotspot and a recorded backup video |
| Free Supabase projects pause when unused | Open the project on the morning of the demo |

Related: [[Models]], [[Demo script]]

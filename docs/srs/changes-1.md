| Item | Version 1.3 | Version 1.4 | Reason |
|---|---|---|---|
| Whole document | A plan; "nothing in this document reports an implemented feature or a measured result" | Describes the built system, with a status for each requirement and measured values | The system exists |
| Section 1.2, languages | English only; other languages out of scope | English, Urdu, Roman Urdu and Arabic; other languages are marked low confidence | The tool should help people in Pakistan |
| Section 1.2, quarantine | Automatic blocking or quarantining out of scope | Mail Guard moves dangerous mail in one connected mailbox; blocking for a whole organisation stays out of scope | Answers what happens to a dangerous or changed mail (C-3) |
| Section 1.2, users | Multi-user authentication out of scope | Sign-up and sign-in exist; an account sees data only after the team links it; roles stay out of scope | Needed before the system goes online |
| Table 1.2 | Modules M1 to M10 | M11, Mail Guard, added; Model Lab belongs to M10, the language detector to M6 | New functions |
| Figure 2.1, Table 2.2 | Operator, API Consumer, Supabase | Mailbox, visitor and account without access added | New functions |
| Table 2.3 | Planned versions, some of them "TBD" | Versions in use on 29 December 2026 | The system exists |
| CON-1 | Next.js 14.x, Framer Motion 10.x | Next.js 15.5.29 or later (15.5.31 in use), React 19, Framer Motion 12.x | Next.js 14 has critical security notices without a fix |
| CON-5, TBD-19 | Netlify; host of the API open | Vercel for the website, Render for the API, Supabase for the data; not deployed yet | Netlify Functions do not document a Python runtime |
| CON-9, AS-2 | English | Four languages | As above |
| CON-14, AS-8, DE-6 | None | Mail Guard only on the own computer; machine-translated training text; Gmail | New functions |
| Section 2.5 | Interviews and questionnaire planned | Not done, and stated as such | No user took part yet |
| Appendix A | UC-01 to UC-11 | UC-12 and UC-13 added | Mail Guard |
| Appendix B | 25 open items | Decisions recorded; TBD-12, -13, -20, -22, -24 and -25 still open; TBD-26 and TBD-27 added | Decided while building |
| Appendix C | Handling of a failed database write open | 503 without a verdict; events of Mail Guard and of the nightly clean-up added | TBD-09 |
| Appendix D | UML symbols, some of them not used | Notation of the figures in this version | Figures were drawn again |
| References | [1] to [47] | [48] to [57] added | Mail standards and the datasets that are used |

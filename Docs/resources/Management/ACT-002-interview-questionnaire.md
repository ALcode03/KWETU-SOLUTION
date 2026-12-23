# ACT-002 — Interview Questionnaire for Owners and Seekers

**Status:** Draft ready for field interviews (no interviews conducted yet; no results claimed)
**Source:** `Docs/Project Definition.pdf` v1.1, Section 1.6 (Business validation plan) and Section 3.2 (Pending decisions D-01…D-12)
**Issue:** #15 (ACT-002), Sprint 04
**Audience:** Property owners and landlords in Goma; resident seekers; visiting tourists

## 1. Purpose and protocol

The market description in the Project Definition rests on the author's knowledge of Goma (A-12). Each hypothesis **H01–H08** must be checked with real people before requirements and pending decisions are frozen in version 1.2.

- **Sample:** **more than 5 respondents per group** — at least **6 owners/landlords**, **6 resident seekers**, and **6 visiting tourists** (≥18 interviews total). This exceeds the PDF §1.6 proposed minimum of 5 owners and 5 seekers/tourists combined.
- **Duration:** 20–30 minutes per interview.
- **Language:** conduct in the respondent's preferred language (French, Swahili, or English); record answers in English (A-08).
- **Consent:** explain the purpose, ask permission before taking notes, collect no phone numbers or emails in the interview log (NFR-06 minimal data).
- **Neutrality:** ask open questions first; do not describe Kwetu Solution before the respondent answers the problem questions, so answers are not led.
- **Recording:** note the answer per hypothesis and any quote that confirms or contradicts the assumption. Record a contradiction as a **finding**, not an error.
- **Follow-up:** after all interviews, update the requirements, assumptions (A-xx), and pending decisions (D-xx) in v1.2 using the findings log in Section 4.

### Interview header (fill per respondent)

| Field | Value |
|---|---|
| Respondent ID | `OWN-01`…`OWN-06+` / `SEEK-01`…`SEEK-06+` / `TOUR-01`…`TOUR-06+` |
| Group | Owner/Landlord / Resident seeker / Visiting tourist |
| Date | |
| Location / channel | |
| Consent to note answers | Yes / No |

---

## 2. Part A — Property owners and landlords

Use this part for both owners who manage their own property and landlords/agents who rent out units. Record the sub-role in the respondent header.

### Warm-up (no hypothesis)
1. Tell me about the property or room you rent out — what type is it and in which neighborhood?
2. How long have you been renting it out?

### H01 — Finding a rental is slow and relies on word of mouth
*Decision informed: whether the problem justifies the product.*

3. How did you find your last tenant, or how did you advertise the place? *(Probe: word of mouth, phone, Facebook/WhatsApp groups, signage, agency?)*
4. How long did it take from advertising to agreement? What was the hardest part?
5. What did you wish had been easier?

### H03 — Owners accept different stay lengths with their own conditions
*Decision informed: rental categories, pricing model (D-07 minimum stay, D-08 long-stay pricing).*

6. Which stay lengths do you accept — one night, a week, a month, longer? Is there a minimum stay?
7. How do you set your price for one night, a week, a month, or longer? Do you negotiate?
8. Do you ever change the price or conditions depending on the season or the guest? *(Probe: why is long-stay pricing not simply nights × nightly price?)*

### H04 — A messaging inbox is preferred to phone calls or WhatsApp
*Decision informed: messaging scope and notifications (D-06).*

9. How do tenants contact you today — phone calls, WhatsApp, SMS, in person? What works and what does not?
10. If an app had an in-app inbox for questions about your listing, would you use it instead of or alongside WhatsApp/phone? Why?
11. How quickly do you usually reply, and would you want an email or SMS alert when a message arrives?

### H05 — Rents are quoted in US dollars
*Decision informed: currency display (A-02).*

12. In which currency do you quote and collect rent? Do you ever quote in CDF and convert?
13. Would showing prices in USD on a listing match how you advertise today?

### H06 — Preference for French or Swahili interface
*Decision informed: interface languages (D-02).*

14. Which language do you prefer to use in an app? In which language do you usually write to tenants?

### H07 — Phone-based signup is easier than email
*Decision informed: authentication (D-05).*

15. Do you use email regularly? Which do you check more often — email or phone messages?
16. Would you rather create an account with an email and password or with a phone verification code? Why?

### Closing (owner)
17. What would make you trust a new rental platform enough to publish your place on it?
18. Is there anything about publishing photos, availability, or prices that would worry you?

---

## 3. Part B — Seekers (residents) and visiting tourists

Use this part for both groups; record whether the respondent is a **resident seeker** or a **visiting tourist** in the header. Questions marked *(tourist)* are especially important for tourists.

### Warm-up (no hypothesis)
1. Are you looking for a place in Goma for yourself, with family, or as a visitor? For roughly how long? *(Tourist: how did you plan to find a place before arriving?)*
2. In which neighborhoods are you looking, and what type of place?

### H01 — Finding a rental is slow and relies on word of mouth
*Decision informed: whether the problem justifies the product.*

3. How did you find or hear about your last rental? *(Probe: friends, phone calls, social media, walking around, agency?)*
4. How long did it take, and what slowed you down?
5. How many places did you have to check before deciding?

### H02 — Seekers want to compare many places in one view
*Decision informed: card content and filters (FR-14, FR-15).*

6. What do you need to know about a place **before** contacting the owner? *(Probe: price, neighborhood, type, photos, availability, minimum stay, long-stay terms?)*
7. If you could filter a list of places, which filters would you use first? Would you combine them?
8. Would a label like "Taken" on a place that is no longer available be useful, or annoying?
8b. *(Tourist)* When searching from abroad, what would you need to see on a card before contacting an owner (e.g. photos, exact neighborhood, nightly price, minimum stay)?

### H04 — A messaging inbox is preferred to phone calls or WhatsApp
*Decision informed: messaging scope and notifications (D-06).*

9. How do you contact owners today — phone, WhatsApp, in person? What do you dislike about it?
10. Would you prefer to message an owner inside an app? Why or why not?
11. How do you feel about sharing your phone number with an owner before you have agreed on anything? *(BR-12: contact details stay private)*

### H05 — Rents are quoted in US dollars
*Decision informed: currency display (A-02).*

12. In which currency do owners quote you rents? Which currency do you actually pay?
13. Do you expect to see "from $X per night" or "Long stay: ask the owner" on a listing card?

### H06 — Preference for French or Swahili interface
*Decision informed: interface languages (D-02).*

14. Which language do you prefer to use in an app?

### H07 — Phone-based signup is easier than email
*Decision informed: authentication (D-05).*

15. Do you use email regularly, and do you have an email address you check on your phone?
16. Would you sign up with email + password or with a phone verification code? Why?

### H08 — Fake or outdated listings reduce trust
*Decision informed: moderation model (D-03), reporting (FR-32/FR-35).*

17. Have you ever arrived at a place that did not match the ad, or found an offer that was already taken? What happened?
18. What would help you trust a listing — recent photos, owner responses, ability to report an incorrect listing, admin review before publishing?
19. If a listing is removed because it was reported, would you want to know the reason? *(BR-13)*

### Closing (seeker/tourist)
20. What would stop you from using a new rental website?
21. Is there any feature you would need before trusting it with your stay?

---

## 4. Hypothesis coverage matrix

| Hypothesis | Owner questions | Seeker / tourist questions | Decision informed |
|---|---|---|---|
| **H01** — Slow, word-of-mouth rental search | A3–A5 | B3–B5 | Problem validity / product justification |
| **H-02** — Compare many places in one view | — | B6–B8 | Card content and filters (FR-14, FR-15) |
| **H-03** — Different stay lengths and conditions | A6–A8 | — | Rental categories, D-07, D-08 |
| **H-04** — Inbox preferred over phone/WhatsApp | A9–A11 | B9–B11 | Messaging scope, D-06 |
| **H-05** — Rents quoted in USD | A12–A13 | B12–B13 | Currency display (A-02) |
| **H-06** — French or Swahili preferred | A14 | B14 | Interface languages (D-02) |
| **H-07** — Phone signup easier than email | A15–A16 | B15–B16 | Authentication (D-05) |
| **H-08** — Fake/outdated listings reduce trust | A17–A18 (trust) | B17–B19 | Moderation model (D-03), BR-13 |

---

## 5. Findings log template (complete after interviews)

Do not fill this in before conducting interviews. For each hypothesis, summarise the evidence from all respondents and mark whether the assumption is **confirmed**, **partially confirmed**, or **contradicted**.

| ID | Assumption | Evidence (respondent IDs + quotes) | Verdict | Change to requirements / A-xx / D-xx for v1.2 |
|---|---|---|---|---|
| H01 | Finding a rental in Goma is slow and relies on word of mouth | | | |
| H-02 | Seekers want to compare many places in one view | | | |
| H-03 | Owners accept different stay lengths with their own conditions | | | |
| H-04 | A messaging inbox is preferred to phone calls or WhatsApp | | | |
| H-05 | Rents are quoted in US dollars | | | |
| H-06 | Users prefer an interface in French or Swahili | | | |
| H-07 | Phone-based signup is easier than email | | | |
| H-08 | Fake or outdated listings reduce trust | | | |

**Sample size achieved:** owners/landlords `___ / ≥6`, resident seekers `___ / ≥6`, visiting tourists `___ / ≥6`
**Date of synthesis:** `___` · **Version updated to 1.2:** `yes / no`

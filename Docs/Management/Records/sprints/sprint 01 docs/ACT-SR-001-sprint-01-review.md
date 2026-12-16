# Sprint Review Meeting Minutes – Sprint 01

**Document Code:** ACT-SR-001
**Project:** Kwetu Solution
**Sprint:** 01
**Review Date:** 2026-12-16 (retrospective review; no review meeting was recorded at the time)
**Sprint Start Date:** 2026-11-16
**Sprint End Date:** 2026-11-20
**Scrum Master:** Alexandra (GitHub: ALcode03)
**Product Owner:** Alexandra (GitHub: ALcode03)
**Repository:** https://github.com/ALcode03/KWETU-SOLUTION
**GitHub Project:** https://github.com/users/ALcode03/projects/3
**GitHub Milestone:** Sprint 01 - November 16 to November 20, 2026

> **Retrospective record.** No sprint milestone, issues, or sprint documents were created during Sprint 01. This review was written on 2026-12-16 from the work that was actually done in that sprint. The Story Points were assigned retrospectively. The review does not claim a meeting that was not recorded.

---

## 1. Participants

| Name | Role | Attendance |
|---|---|---|
| Alexandra (ALcode03) | Product Owner, Scrum Master, Developer | In Person (individual session) |

**Additional Stakeholders:**

- Cristian Camilo Cortes Ortiz – Instructor and Project Reviewer. He did not attend this session. He reviewed the Requirements Specification, and he asked for the Sprint 01 documents to be added to the repository.

Kwetu Solution is an individual capstone project. The author holds the Product Owner, Scrum Master, and Developer roles.

---

## 2. Sprint Goal Evaluation

**Original Sprint Goal:**

Choose the capstone project and define it, by producing the project definition (Requirements Specification, version 1.1) that serves as the baseline for the analysis and design of the following sprint.

**General Outcome:**

Both backlog items of Sprint 01 were completed. The capstone project was chosen, and its definition was written as the Requirements Specification and System Analysis document, version 1.1, dated 20 November 2026. The Sprint Goal is **achieved**.

**Sprint Performance Summary:**

- Planned Story Points: 10 (assigned retrospectively)
- Completed Story Points: 10
- Incomplete Story Points: 0
- Number of Planned Backlog Items: 2
- Number of Completed Backlog Items: 2

**Sprint Goal Achievement:**

The delivered increment is a documentation increment. It defines Kwetu Solution before any development: the vision, the problem, the scope divided into an MVP and two later phases, the actors, the requirements, the business rules, and thirty user stories. It is the source from which the analysis and design models of Sprint 02 were derived.

---

## 3. Sprint Backlog Review

| ID | Backlog Item | Status | Planned SP | Completed SP |
|---|---|---|---|---|
| DEF-01 | Choose the capstone project (#16) | Done | 2 | 2 |
| DEF-02 | Write the project definition, Requirements Specification v1.1 (#17) | Done | 8 | 8 |
| **Total** | | | **10** | **10** |

**Status Definitions:**

- **Done:** The item satisfies its acceptance criteria and the Definition of Done.
- **In Progress:** Implementation has started, but the item does not satisfy all completion requirements.
- **Not Started:** Implementation has not started.
- **Blocked:** Work cannot continue due to an identified impediment or dependency.

---

## 4. Product Increment Demonstration

| ID | Increment / Functionality | Description | Evidence |
|---|---|---|---|
| INC-001 | Capstone project chosen | Kwetu Solution, a web application that helps residents and tourists of Goma find apartments and houses to rent, and lets owners reach tenants directly. | Issue #16; Section 1 of the specification |
| INC-002 | Requirements Specification and System Analysis, version 1.1 | A 26-page document dated 20 November 2026: introduction and vision, problem statement, scope and release plan, glossary, business validation plan, actors, assumptions and pending decisions, functional requirements (FR-01 to FR-38), non-functional requirements (NFR-01 to NFR-14), business rules (BR-01 to BR-17), user stories (US01 to US30), gaps, and risks. | Issue #17; the specification in the repository |

**Demonstration Environment:**

- Application URL: Not applicable (no application in this sprint)
- API Documentation: Not applicable
- Repository: https://github.com/ALcode03/KWETU-SOLUTION
- Deployment Environment: Development (local)
- Demonstration Date: 2026-12-16 (retrospective review)

**Demonstration Notes:**

The review checked the specification against the acceptance criteria of the two backlog items. The document states what is unclear as assumptions (A-01 to A-13) and pending decisions (D-01 to D-12), instead of presenting it as requirements. No interview with owners or seekers had been conducted, and the document says so.

**Technical Evidence:**

- Requirements Specification and System Analysis, version 1.1, dated 20 November 2026.
- Issues #16 and #17 and the Sprint 01 milestone, created retrospectively.
- Pull Request links: not applicable or not verified at the time of writing.
- Automated test results: not applicable, since no executable code was delivered.

---

## 5. Acceptance Criteria Validation

| Backlog Item | Acceptance Criteria | Result | Observations |
|---|---|---|---|
| DEF-01 | One project is chosen, and its purpose and users are stated in writing. | Accepted | Kwetu Solution is defined in Sections 1.2 and 1.3 of the specification. |
| DEF-02 | The document contains the vision, scope, actors, assumptions and decisions, requirements, business rules, user stories, gaps, and risks, with unique identifiers and a stated version and date. | Accepted | Version 1.1, 20 November 2026. Reviewed and approved by the instructor. |

**Validation Results:**

- **Accepted:** The functionality satisfies the agreed acceptance criteria and Definition of Done.
- **Pending:** The functionality requires additional work or verification.
- **Rejected:** The demonstrated functionality does not satisfy the agreed requirements.

**Product Owner Feedback:**

Acting as Product Owner, the author accepted both items. The specification is complete enough to start the analysis and design, with its open points recorded.

---

## 6. Product Owner and Stakeholder Feedback

**Positive Feedback:**

- The instructor approved the Requirements Specification v1.1.
- The assumptions and pending decisions are explicit, so the document does not invent requirements.

**Observations and Recommendations:**

- The market description comes from the author's own knowledge. It has to be validated with interviews with owners and seekers (hypotheses H01 to H08).
- Several technical decisions are open (D-01 to D-12), starting with the backend technology.
- The release plan is a proposal that is to be confirmed after the interviews.

**New Requirements and Feature Requests:**

- None identified during this review.

**Priority Assessment:**

The next priority was the analysis and design of the system from the specification (Sprint 02). The validation interviews remain pending.

---

## 7. Pending Items and Unfinished Work

No sprint backlog item remained unfinished. The following items are pending at the sprint boundary.

| ID | Pending Item | Reason | Proposed Action |
|---|---|---|---|
| PEND-001 | Validation of hypotheses H01 to H08 through interviews with owners and seekers | No interview had been conducted | Technical investigation: prepare a questionnaire and run the interviews |
| PEND-002 | Confirmation of pending decisions D-01 to D-12 | The decisions depend on the technical design and on the interview results | Reassess priority during the design and technical stages |
| PEND-003 | Confirmation of the release plan (MVP, Phase 2, Phase 3) | The plan is a proposal | Move to Product Backlog; confirm after the interviews in version 1.2 |

---

## 8. Product Backlog Updates

| ID | Backlog Change | Type | Priority | GitHub Issue |
|---|---|---|---|---|
| PB-001 | Analysis and design models and wireframes from the specification | New Requirement | High | Sprint 02 issues #1 to #9 |
| PB-002 | Interviews with owners and seekers (H01 to H08) | Pending Work | High | #15 (questionnaire) |
| PB-003 | Version 1.2 of the specification with the interview findings and the confirmed decisions | Pending Work | Medium | Not yet created |

Sprint Review feedback may change the Product Backlog, but it does not authorize changes to a sprint already in progress.

---

## 9. Agreements and Decisions

This section reconstructs the decisions that followed the sprint, as they appear in the later sprints.

| ID | Agreement / Decision | Responsible | Expected Date |
|---|---|---|---|
| DEC-001 | The next sprint produces the analysis and design models and wireframes from the specification | Alexandra | 2026-11-23 |
| DEC-002 | Unclear points stay recorded as assumptions and pending decisions until they are confirmed | Alexandra | Ongoing |
| DEC-003 | Validate the hypotheses with real owners and seekers | Alexandra | Not scheduled |

**General Agreements:**

- Pending items are handled as described in Section 7.
- The next sprint is Sprint 02 (23 to 27 November 2026), documented in ACT-SR-002.

---

## 10. Release and Delivery Assessment

**Release Status:** Not Ready (no software increment was delivered in this sprint)

**Version:** Requirements Specification v1.1 (documentation only)

**Release Notes:**

Sprint 01 delivered the choice of the capstone project and its definition in the Requirements Specification and System Analysis, version 1.1.

**Deployment Information:**

- Deployment Environment: Development (local)
- Deployment URL: Not applicable
- Release Date: Not applicable
- Related Pull Requests: Not applicable or not verified
- Known Issues: None reported

**Release Decisions:**

No release was planned. The Product Owner decided that the analysis and design start in the next sprint.

---

## 11. Sprint Review Summary

**Delivered Value:**

A chosen project and a documented definition that every later activity can trace back to.

**Main Achievements:**

- Capstone project chosen: Kwetu Solution.
- Requirements Specification v1.1 completed on 20 November 2026, with 38 functional requirements, 14 non-functional requirements, 17 business rules, and 30 user stories.
- Open points recorded as assumptions and pending decisions.

**Outstanding Items:**

- Validation with real owners and seekers.
- Confirmation of the pending decisions D-01 to D-12.

**Priority for the Next Sprint:**

Produce the analysis and design models and the wireframes (Sprint 02).

**Product Owner Final Assessment:**

The definition is a sound baseline for the design. Its main weakness is that it has not yet been validated with real users, which the author recognizes and has planned.

---

## 12. Approval and Attendance Confirmation

| Participant | Role | Approval / Confirmation | Date |
|---|---|---|---|
| Alexandra | Product Owner, Scrum Master, Developer | Confirmed (retrospective record) | 2026-12-16 |

---

## Document Control

| Field | Description |
|---|---|
| Document Title | Sprint Review Meeting Minutes |
| Document Code | ACT-SR-001 |
| Version | 1.0 |
| Project | Kwetu Solution |
| Organization | PrimeTek Africa - Codecamp Academy |
| Program | Advanced Full-Stack Software Development |
| Prepared By | Alexandra (Scrum Master) |
| Last Updated | 2026-12-16 |

**End of Document**

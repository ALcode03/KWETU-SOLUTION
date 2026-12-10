# Sprint Review Meeting Minutes – Sprint 02

**Document Code:** ACT-SR-002
**Project:** Kwetu Solution
**Sprint:** 02
**Review Date:** 2026-12-10
**Sprint Start Date:** 2026-11-23
**Sprint End Date:** 2026-11-27
**Scrum Master:** Alexandra (GitHub: ALcode03)
**Product Owner:** Alexandra (GitHub: ALcode03)
**Repository:** https://github.com/ALcode03/KWETU-SOLUTION
**GitHub Project:** https://github.com/users/ALcode03/projects/[PROJECT-NUMBER]
**GitHub Milestone:** Sprint 02 - November 23 to November 27, 2026

---

## 1. Participants

| Name | Role | Attendance |
|---|---|---|
| Alexandra (ALcode03) | Product Owner, Scrum Master, Developer | In Person (individual session) |

**Additional Stakeholders:**

- Cristian Camilo Cortes Ortiz – Instructor and Project Reviewer. He did not attend this session. He reviewed the Sprint 02 deliverables in writing, and his feedback is recorded in Section 6.

Kwetu Solution is an individual capstone project. The author holds the Product Owner, Scrum Master, and Developer roles.

---

## 2. Sprint Goal Evaluation

**Original Sprint Goal:**

Produce the complete system analysis and design baseline of Kwetu Solution (UML models and wireframes) from the approved Requirements Specification v1.1, and submit it to the instructor for review, so that implementation can start in the next sprint on a validated design.

**General Outcome:**

All nine backlog items selected for Sprint 02 were completed according to the Definition of Done. The design baseline covers every module of the specification (accounts, listings, browsing, favorites, messaging, moderation, and informational content). The instructor reviewed the diagrams and found that they align closely with the UML standard. The Sprint Goal is **achieved**.

**Sprint Performance Summary:**

- Planned Story Points: 20
- Completed Story Points: 20
- Incomplete Story Points: 0
- Number of Planned Backlog Items: 9
- Number of Completed Backlog Items: 9

**Sprint Goal Achievement:**

The delivered increment is a documentation increment, not a software increment. It translates the approved requirements (FR, NFR, BR, and user stories US01 to US30) into diagrams and wireframes that guide the implementation. The author now has a validated design for the MVP loop defined in Section 1.4 of the specification: an owner publishes a listing, and a seeker finds it and contacts the owner.

---

## 3. Sprint Backlog Review

| ID | Backlog Item | Status | Planned SP | Completed SP |
|---|---|---|---|---|
| DES-01 | Use case diagrams per module (#1) | Done | 3 | 3 |
| DES-02 | Relational database diagram (#2) | Done | 3 | 3 |
| DES-03 | Class diagram, single and complete (#3) | Done | 2 | 2 |
| DES-04 | Sequence diagrams with boundary, control, entity, and actor symbols (#4) | Done | 3 | 3 |
| DES-05 | State diagrams (#5) | Done | 1 | 1 |
| DES-06 | Activity diagrams (#6) | Done | 2 | 2 |
| DES-07 | Robustness diagrams (#7) | Done | 2 | 2 |
| DES-08 | Wireframes, mobile first (#8) | Done | 3 | 3 |
| DES-09 | Organization of diagram assets in the repository and submission to the instructor (#9) | Done | 1 | 1 |
| **Total** | | | **20** | **20** |

**Status Definitions:**

- **Done:** The item satisfies its acceptance criteria and the Definition of Done.
- **In Progress:** Implementation has started, but the item does not satisfy all completion requirements.
- **Not Started:** Implementation has not started.
- **Blocked:** Work cannot continue due to an identified impediment or dependency.

---

## 4. Product Increment Demonstration

| ID | Increment / Functionality | Description | Evidence |
|---|---|---|---|
| INC-001 | Use case diagrams | One diagram per module of Section 4 of the specification, with at least five use cases per module. | Issue #1; diagram assets in the repository |
| INC-002 | Relational database diagram | Tables, keys, and relationships supporting the MVP, including the uniqueness rules of BR-08 and NFR-08. | Issue #2; diagram assets in the repository |
| INC-003 | Class diagram | A single class diagram containing all classes, derived from the relational database diagram. | Issue #3; diagram assets in the repository |
| INC-004 | Sequence diagrams | Main interactions modeled with boundary, control, entity, and actor symbols. | Issue #4; diagram assets in the repository |
| INC-005 | State diagrams | Lifecycles of listings (publication and availability statuses, BR-06) and conversations (open and closed, BR-15). | Issue #5; diagram assets in the repository |
| INC-006 | Activity diagrams | Main workflows of the MVP, replacing the workflow section removed from the specification. | Issue #6; diagram assets in the repository |
| INC-007 | Robustness diagrams | Boundary, control, and entity analysis of the MVP use cases. | Issue #7; diagram assets in the repository |
| INC-008 | Wireframes | Mobile-first screens (360 px) for the welcome page, listings, details, messaging, owner area, and administration. | Issue #8; wireframe assets in the repository |
| INC-009 | Repository organization and submission | Diagrams stored as assets (images and draw.io sources) and sent to the instructor for review. | Issue #9; repository structure |

**Demonstration Environment:**

- Application URL: Not applicable (no deployed application in this sprint)
- API Documentation: Not applicable
- Repository: https://github.com/ALcode03/KWETU-SOLUTION
- Deployment Environment: Development (local)
- Demonstration Date: 2026-12-10

**Demonstration Notes:**

The author checked each diagram against the approved specification v1.1, confirming that every MVP requirement and business rule is represented in at least one model. The complete set was submitted to the instructor, whose written feedback is recorded in Section 6.

**Technical Evidence:**

- Sprint 02 issues and milestone in the repository.
- Diagram sources (draw.io) and exported images stored as repository assets.
- Instructor feedback on the diagrams (Section 6).
- Pull Request links: not verified at the time of writing.
- Automated test results: not applicable, since no executable code was delivered.
- Deployment evidence: not applicable.
- Technical documentation: Requirements Specification v1.1 (approved by the instructor).

---

## 5. Acceptance Criteria Validation

| Backlog Item | Acceptance Criteria | Result | Observations |
|---|---|---|---|
| DES-01 | Every module of the specification has a use case diagram with at least five use cases, and each use case traces to a functional requirement. | Accepted | Covered by the instructor's feedback. |
| DES-02 | The relational model covers the entities required by the MVP and supports BR-08 and NFR-08 (unique conversation per seeker and listing, unique favorites). | Accepted | Covered by the instructor's feedback. |
| DES-03 | One class diagram contains all classes and is consistent with the relational database diagram, which it follows. | Accepted | Covered by the instructor's feedback. |
| DES-04 | Sequence diagrams use boundary, control, entity, and actor symbols and cover the main MVP interactions. | Accepted | Covered by the instructor's feedback. |
| DES-05 | State diagrams show valid states and transitions for listings and conversations according to BR-06, BR-07, and BR-15. | Accepted | Covered by the instructor's feedback. |
| DES-06 | Activity diagrams describe the main MVP workflows consistently with the user stories. | Accepted | Covered by the instructor's feedback. |
| DES-07 | Robustness diagrams identify boundary, control, and entity objects for the MVP use cases. | Accepted | Covered by the instructor's feedback. |
| DES-08 | Wireframes cover the MVP screens, are usable at 360 px, and match FR-14 to FR-19 and FR-36 to FR-37. | Accepted | Covered by the instructor's feedback. |
| DES-09 | Diagrams are stored as assets in the repository and delivered to the instructor. | Accepted | Delivery confirmed; the instructor replied in writing. |

**Validation Results:**

- **Accepted:** The functionality satisfies the agreed acceptance criteria and Definition of Done.
- **Pending:** The functionality requires additional work or verification.
- **Rejected:** The demonstrated functionality does not satisfy the agreed requirements.

**Product Owner Feedback:**

Acting as Product Owner, the author accepted all nine items as consistent with the approved specification. The instructor's feedback confirms this acceptance and reports no corrections.

---

## 6. Product Owner and Stakeholder Feedback

**Positive Feedback:**

- The instructor stated that the diagrams align closely with the UML standard.
- The instructor had previously approved the Requirements Specification v1.1, the baseline for all Sprint 02 deliverables.

**Observations and Recommendations:**

- The instructor recommended starting the current sprint priorities with the project setup, because only a few weeks remain until the end of the program. He had also advised starting with the backend and leaving the frontend for later.
- The models must be revised if the pending decisions D-01 to D-12 of the specification change the technical choices (backend, authentication, moderation).
- The wireframes assume an English interface (A-08) and a mobile-first design (A-01). Both assumptions remain to be validated through the planned interviews.

**New Requirements and Feature Requests:**

- None identified. The feedback changes the order of the work, not the requirements.

**Priority Assessment:**

The project setup and the backend take priority in Sprint 03. The frontend pages follow in a later sprint. This replaces the build order of risk R-05 in the specification (pages, backend, accounts, inbox).

---

## 7. Pending Items and Unfinished Work

No sprint backlog item remained unfinished, and the instructor's feedback requested no corrections. The following items are pending at the sprint boundary.

| ID | Pending Item | Reason | Proposed Action |
|---|---|---|---|
| PEND-001 | Validation of hypotheses H01 to H08 through interviews with owners and seekers | No interview has been conducted yet | Technical investigation: prepare the questionnaire in Sprint 03 and conduct the interviews afterwards |
| PEND-002 | Confirmation of pending decisions D-01 to D-12, starting with the backend technology | Decisions depend on technical design and interview results | Reassess priority: adopt the backend stack for Sprint 03 and record it in version 1.2 of the specification |
| PEND-003 | Update of the build order in risk R-05 of the specification | The instructor recommended starting with the backend | Move to Product Backlog; update in version 1.2 |

---

## 8. Product Backlog Updates

| ID | Backlog Change | Type | Priority | GitHub Issue |
|---|---|---|---|---|
| PB-001 | Project setup, database, and listings API (backend first) | Modification | High | #10 to #14 |
| PB-002 | Prepare the interview questionnaire for H01 to H08 | Pending Work | High | #15 |
| PB-003 | Frontend pages (US28, US29, and the interface of US10 to US12) | Modification | Medium | To be created in the Sprint 04 planning |

Sprint Review feedback may change the Product Backlog, but it does not authorize changes to a sprint already in progress.

---

## 9. Agreements and Decisions

| ID | Agreement / Decision | Responsible | Expected Date |
|---|---|---|---|
| DEC-001 | Start the implementation with the project setup and the backend; the frontend follows in a later sprint | Alexandra | 2026-12-14 |
| DEC-002 | Use Node.js, Express, and PostgreSQL for the backend (pending decision D-01), to be recorded in specification v1.2 | Alexandra | 2026-12-14 |
| DEC-003 | Prepare the interview questionnaire for owners and seekers | Alexandra | 2026-12-16 |

**General Agreements:**

- Pending items are handled as described in Section 7.
- No new requirements were identified in this review.
- A checklist of the instructor's conventions will be used before each new deliverable.
- No release is planned until a working increment exists.
- The next sprint is planned in ACT-SP-003.

---

## 10. Release and Delivery Assessment

**Release Status:** Not Ready (no software increment was delivered in this sprint)

**Version:** Not applicable (documentation increment only)

**Release Notes:**

Sprint 02 delivered the analysis and design baseline of Kwetu Solution: use case, relational database, class, sequence, state, activity, and robustness diagrams, together with mobile-first wireframes.

**Deployment Information:**

- Deployment Environment: Development (local)
- Deployment URL: Not applicable
- Release Date: Not applicable
- Related Pull Requests: To be completed from the repository history
- Known Issues: None reported in the instructor's feedback.

**Release Decisions:**

No release was planned for this sprint. The Product Owner decided, following the instructor's recommendation, that implementation starts in Sprint 03 with the project setup and the backend.

---

## 11. Sprint Review Summary

**Delivered Value:**

A complete design baseline for the MVP, reviewed by the instructor and ready to guide the implementation.

**Main Achievements:**

- All nine planned backlog items completed (20 of 20 Story Points).
- Every module of Requirements Specification v1.1 is covered by at least one design model.
- The instructor found the diagrams to align closely with the UML standard.

**Outstanding Items:**

- Real-user validation of the specification (H01 to H08).
- Confirmation of the pending technical decisions, starting with D-01.

**Priority for the Next Sprint:**

Set up the project, the backend, and the database, and build the first listings API. The frontend pages follow later.

**Product Owner Final Assessment:**

The design baseline is consistent with the approved specification and has been confirmed by the instructor. It is sufficient to begin the implementation, with the backend first.

---

## 12. Approval and Attendance Confirmation

| Participant | Role | Approval / Confirmation | Date |
|---|---|---|---|
| Alexandra | Product Owner, Scrum Master, Developer | Confirmed | 2026-12-10 |

---

## Document Control

| Field | Description |
|---|---|
| Document Title | Sprint Review Meeting Minutes |
| Document Code | ACT-SR-002 |
| Version | 1.1 |
| Project | Kwetu Solution |
| Organization | PrimeTek Africa - Codecamp Academy |
| Program | Advanced Full-Stack Software Development |
| Prepared By | Alexandra (Scrum Master) |
| Last Updated | 2026-12-10 |

**End of Document**

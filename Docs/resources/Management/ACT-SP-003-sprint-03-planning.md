# Sprint Planning Meeting Minutes – Sprint 03

**Document Code:** ACT-SP-003
**Project:** Kwetu Solution
**Sprint:** 03
**Planning Date:** 2026-12-14
**Sprint Start Date:** 2026-12-14
**Sprint End Date:** 2026-12-18
**Sprint Duration:** 1 week (5 working days, Monday to Friday)
**Scrum Master:** Alexandra (GitHub: ALcode03)
**Product Owner:** Alexandra (GitHub: ALcode03)
**Development Team:** Alexandra (individual project)
**Repository:** https://github.com/ALcode03/KWETU-SOLUTION
**GitHub Project:** https://github.com/users/ALcode03/projects/[PROJECT-NUMBER]
**GitHub Milestone:** Sprint 03 - December 14 to December 18, 2026

---

## 1. Sprint Goal

**Sprint Goal:**

Set up the project and its backend, create the PostgreSQL database from the validated relational diagram, load the sample apartments, and deliver the first backend capability: an API that returns the listings with their filters. In parallel, prepare the interview questionnaire needed to validate the specification with real owners and seekers.

The order of work follows the instructor's recommendation to begin with the project setup, with the backend first and the frontend later, because only a few weeks remain until the end of the program. The goal is achievable within one week because it covers read-only listing data and needs no accounts or messaging. The frontend pages (US28, US29, and the interface of US10 to US12) follow in a later sprint.

**Expected Outcome:**

At the end of the sprint, the repository has a clear structure and a README. The backend runs locally and is connected to a PostgreSQL database whose tables follow the relational diagram. The sample apartments are stored in the database, and an API returns the listings with filters by property type, availability, neighborhood, and offer. The interview questionnaire for owners and seekers is ready.

---

## 2. Selected Product Backlog Items

Sprint 02 was a design sprint, and Sprint 03 is the first implementation sprint. Its capacity is therefore set conservatively at 75% of the Sprint 02 total (20 SP), to allow for learning new tools.

| ID | User Story / Backlog Item | GitHub Issue | Priority | SP |
|---|---|---|---|---|
| TECH-01 | Project setup: repository structure, backend server, configuration, and README | #10 | High | 3 |
| TECH-02 | PostgreSQL database and migrations from the relational diagram, with integrity constraints | #11 | High | 5 |
| TECH-03 | Seed script that loads the sample apartments into the database | #12 | High | 1 |
| US10, US11 (backend) | Listings API: list published listings and filter them | #13 | High | 3 |
| ACT-002 | Interview questionnaire for owners and seekers (retrospective action) | #15 | Medium | 1 |
| **Total (committed)** | | | | **13** |
| US12 (backend, stretch) | Listing details API: one listing with its photos | #14 | High | 2 |

**Story Points Summary:**

- Total Story Points: 13 committed, plus 2 for the stretch item
- Number of Selected Issues: 5 committed, plus 1 stretch issue
- Sprint Capacity: 15 Story Points (about 25 working hours)
- The stretch item uses the remaining capacity. It is dropped first if the setup or the database takes longer than planned.

**Important Considerations:**

- All selected items belong to the Product Backlog (Requirements Specification v1.1, user stories US01 to US30), apart from the technical items TECH-01 to TECH-03, which the implementation needs before any user story can be built.
- US10, US11, and US12 are implemented here on the backend side only. Their interface is completed when the frontend is built.
- Accounts, messaging, and administration (US01, US02, US17 to US19, US22 to US24) are not part of this sprint.
- Story Points use the Fibonacci scale (1, 2, 3, 5, 8) and measure relative effort and uncertainty.

---

## 3. Task Breakdown and Assignments

| ID | Task Description | Related Issue | Assignee | Estimate |
|---|---|---|---|---|
| TASK-001 | Define the folder structure (backend, frontend, docs), initialize the backend project, and install the dependencies | TECH-01 | Alexandra | 2 h |
| TASK-002 | Create the Express server with a health-check route and environment-based configuration (real values kept out of Git, example file committed) | TECH-01 | Alexandra | 2 h |
| TASK-003 | Write the README (how to install and run) and set the Git conventions and the ignore rules | TECH-01 | Alexandra | 1 h |
| TASK-004 | Install PostgreSQL locally, create the database, and connect the backend to it | TECH-02 | Alexandra | 2 h |
| TASK-005 | Write the migrations for the tables of the validated relational diagram | TECH-02 | Alexandra | 4 h |
| TASK-006 | Add the integrity constraints: unique conversation per seeker and listing (BR-08), unique favorites, and a single availability status per listing (NFR-08) | TECH-02 | Alexandra | 2 h |
| TASK-007 | Write the seed script from the sample apartments, with the neighborhood as a separate field | TECH-03 | Alexandra | 1.5 h |
| TASK-008 | Build the listings endpoint with combinable filters: property type, availability, neighborhood, offer | US10, US11 | Alexandra | 4 h |
| TASK-009 | Test the endpoints with a checklist of sample requests, including invalid filters | US10, US11 | Alexandra | 2 h |
| TASK-010 | Commit, push, open Pull Requests per issue, and keep the GitHub Project board updated | All | Alexandra | 1 h |
| TASK-011 | Draft the interview questionnaire for owners and seekers from Section 1.6 of the specification | ACT-002 | Alexandra | 1 h |
| **Total Estimated Effort (committed)** | | | | **22.5 h** |
| TASK-012 (stretch) | Build the listing details endpoint with its photos and error responses | US12 | Alexandra | 2.5 h |

**Dependencies between tasks:** TASK-001 to TASK-003 come first. TASK-004 must be finished before TASK-005 to TASK-007. TASK-008 needs the tables and the seed data.

**Note:** Story Points measure relative effort, complexity, and uncertainty. Hours estimate working time. The two are not converted into each other.

---

## 4. Acceptance Criteria

### TECH-01 – Project setup (#10)

**Description:**

Prepare the repository and the backend so that every later feature has a consistent place and a documented way to run.

**Acceptance Criteria:**

- [ ] The repository separates the backend, the frontend, and the documentation.
- [ ] The backend starts locally and answers a health-check route.
- [ ] Configuration values (port, database connection) come from environment variables. The file with real values is not committed, and an example file is.
- [ ] If a required variable is missing, the server stops with a clear message.
- [ ] The README explains how to install and run the project.
- [ ] Dependencies and environment files are excluded from Git.

**Technical Considerations:**

- Node.js with Express, as the backend stack adopted for this sprint (pending decision D-01, to be recorded in specification v1.2).
- Cross-origin settings are prepared for the future frontend.

### TECH-02 – Database and migrations (#11)

**Description:**

Create the PostgreSQL database from the relational diagram validated by the instructor.

**Acceptance Criteria:**

- [ ] The backend connects to the local database.
- [ ] The migrations create the tables of the relational diagram, with their keys and relationships.
- [ ] The neighborhood is a separate field, the property type follows the fixed list of BR-02, and the publication and availability statuses are separate (BR-06).
- [ ] A listing can have several photos (BR-02).
- [ ] The database rejects a second conversation for the same seeker and listing (BR-08) and a duplicate favorite (NFR-08).
- [ ] The migrations can be run from an empty database, and rolled back.

**Technical Considerations:**

- Queries are written with parameters to prevent injection (NFR-07).
- Passwords are not stored in this sprint; their hashing belongs to the accounts work (NFR-04).

### TECH-03 – Seed data (#12)

**Description:**

Load the sample apartments into the database so that the API can be tested with realistic data.

**Acceptance Criteria:**

- [ ] The seed script loads the sample apartments with neighborhood, property type, daily price, long-stay flag, availability, and photo.
- [ ] Running the script twice does not create duplicates.
- [ ] Every property type belongs to the fixed list of BR-02.

**Technical Considerations:**

- The favorite flag of the sample data is not loaded; favorites belong to each user (gap 1 of Section 8).

### US10, US11 (backend) – Listings API (#13)

**Description:**

An endpoint returns the published listings so that a future page can display them as cards and filter them.

**Acceptance Criteria:**

- [ ] The response contains what a card needs: photo, neighborhood, property type, daily price, long-stay flag, and availability (BR-05).
- [ ] Only published listings are returned (BR-06).
- [ ] The listings can be filtered by property type, availability, neighborhood, and offer, and the filters can be combined.
- [ ] A filter without matches returns an empty list, not an error (FR-18).
- [ ] An invalid filter value returns a clear error message.

**Technical Considerations:**

- The offer is derived from the daily price and the long-stay flag according to BR-03.
- Filter values are validated on the server (NFR-07).

### US12 (backend, stretch) – Listing details API (#14)

**Description:**

An endpoint returns one listing with all its information and photos.

**Acceptance Criteria:**

- [ ] The response contains all listing information and its photos.
- [ ] A taken listing shows its availability status (BR-07).
- [ ] An unknown listing identifier returns a "not found" response with a clear message.
- [ ] An invalid identifier returns a clear error message.

**Technical Considerations:**

- The contact action of US12 depends on accounts and is completed in a later sprint.

### ACT-002 – Interview questionnaire (#15)

**Description:**

Prepare the questions needed to validate hypotheses H01 to H08 with real owners and seekers.

**Acceptance Criteria:**

- [ ] The questionnaire covers hypotheses H01 to H08 of Section 1.6.
- [ ] It has one part for owners and one part for seekers or tourists.
- [ ] It is stored in the repository documentation and is ready by 2026-12-16.

**Technical Considerations:**

- Documentation only; no code is required.

---

## 5. Definition of Done (DoD)

- [ ] All acceptance criteria have been satisfied.
- [ ] The implementation follows the agreed coding standards.
- [ ] Input validation and error handling are implemented where the item requires them.
- [ ] Relevant tests have been created, or a checklist of sample requests has been executed and recorded in the Pull Request.
- [ ] All relevant tests pass successfully.
- [ ] No critical or unresolved defects remain.
- [ ] Code has been committed and pushed to GitHub.
- [ ] A Pull Request has been created for each issue.
- [ ] The code has been reviewed using the self-review checklist (the project has no second developer), and the instructor reviews it at the Sprint Review.
- [ ] Required documentation has been updated.
- [ ] Changes have been integrated into the target branch.
- [ ] The corresponding GitHub Issue has been moved to Done, with its actual hours recorded.
- [ ] The Product Owner has accepted the completed functionality.

**Additional Project-Specific Requirements:**

- [ ] No secret, password, or environment file is committed.
- [ ] The migrations and the seed script run from an empty database with the README instructions.

---

## 6. Sprint Schedule and Work Plan

| Date / Period | Planned Activities | Responsible |
|---|---|---|
| 2026-12-14 | Sprint planning, milestone and issues, checklist of conventions (ACT-001), project setup (TASK-001 to TASK-003) | Alexandra |
| 2026-12-15 | Local PostgreSQL and connection (TASK-004), start of the migrations (TASK-005) | Alexandra |
| 2026-12-16 | Migrations and constraints (TASK-005, TASK-006), interview questionnaire (TASK-011) | Alexandra |
| 2026-12-17 | Seed script (TASK-007), start of the listings endpoint (TASK-008) | Alexandra |
| 2026-12-18 | End of the listings endpoint, testing (TASK-009), documentation; stretch item US12 if capacity remains; sprint review and retrospective | Alexandra |

**Sprint Events:**

| Event | Planned Date | Participants |
|---|---|---|
| Sprint Planning | 2026-12-14 | Alexandra |
| Daily Scrum | Monday to Friday, 08:30 (Goma time), 15 minutes. It answers three questions: what was done yesterday, what is planned today, and what blocks progress. It is recorded as a short comment on the active issue. | Alexandra |
| Sprint Review | 2026-12-18 | Alexandra; the instructor is invited to review the repository |
| Sprint Retrospective | 2026-12-18 | Alexandra |

**Note:** The schedule represents the work plan. Adjustments may be made during the sprint without losing focus on the Sprint Goal.

---

## 7. Risks and Mitigation Strategies

| ID | Risk Description | Impact | Probability | Mitigation Strategy |
|---|---|---|---|---|
| RISK-001 | The backend and database tools (Express, PostgreSQL migrations) take longer than estimated because they are new topics. | High | Medium | Build in small steps and test each step. Time-box each blocking problem and ask the instructor when it persists. Drop the stretch item first. |
| RISK-002 | A mistake in the database design appears during the migrations and forces changes to the diagrams. | Medium | Low | Build the tables directly from the validated relational and class diagrams. Keep the migrations small and reversible. |
| RISK-003 | The local installation or configuration of PostgreSQL fails or takes too long. | Medium | Medium | Time-box the installation to 2 hours and ask for help early. Consider a free-tier hosted database if it persists (pending decision D-12). |
| RISK-004 | Unstable connection or power interruptions delay work and pushes to GitHub. | Medium | Medium | Commit small changes frequently, push at least once a day, and keep a local copy of the work. |
| RISK-005 | Only a few weeks remain, so the scope of the sprint may be too ambitious. | High | Medium | Limit the committed scope to read-only listing data. Accounts and messaging move to a later sprint. |

---

## 8. Dependencies and Constraints

**Dependencies:**

- The relational and class diagrams validated by the instructor.
- The sample apartments data and its photos, already in the repository.
- Third-party software: Node.js, Express, PostgreSQL, and a database client library.
- Requirements Specification v1.1 as the source of the requirements and business rules.
- The instructor's confirmation of the sprint scope (ACT-004 of the Sprint 02 retrospective).

**Constraints:**

- One working week, Monday to Friday.
- One person is responsible for planning, development, and documentation.
- Only a few weeks remain until the end of the program (instructor).
- The authentication method (D-05) and the hosting (D-12) are not decided, so no feature that depends on them is planned.
- The academic requirement to document the sprint following the course templates and naming conventions.

---

## 9. Team Agreements and Working Rules

**Git and Version Control:**

- Follow the agreed Git branching strategy.
- Create a dedicated branch for each issue.
- Use descriptive and consistent commit messages.
- Submit Pull Requests for code integration.
- Review each Pull Request with the self-review checklist before merging.
- Avoid committing secrets, credentials, or environment files.

**GitHub Projects Management:**

- Keep all sprint-related issues updated.
- Assign a responsible team member to each issue.
- Update issue statuses as work progresses.
- Track progress using the agreed GitHub Projects views.
- Communicate blockers as soon as they are identified.

**Communication and Collaboration:**

- Communicate progress and technical blockers regularly, including to the instructor when needed.
- Ask for assistance when facing difficulties.
- Document important technical decisions.
- Convert the instructor's feedback into GitHub issues as soon as it is received.

**Scope Management:**

- Do not introduce additional scope without discussion.
- Evaluate the impact of any proposed change on the Sprint Goal.
- Update the backlog when new requirements are identified.
- Do not start accounts, messaging, or frontend work before the committed items are finished.

---

## 10. Sprint Planning Summary

| Metric | Value |
|---|---|
| Sprint Number | 03 |
| Sprint Duration | 1 week (5 working days) |
| Selected Backlog Items | 5 committed, plus 1 stretch |
| Selected GitHub Issues | 5 committed (#10, #11, #12, #13, and #15), plus 1 stretch (#14) |
| Total Story Points | 13 committed, plus 2 stretch (capacity: 15) |
| Estimated Working Hours | 22.5 committed, plus 2.5 stretch (capacity: about 25) |
| Team Members | 1 |
| Sprint Start Date | 2026-12-14 |
| Sprint End Date | 2026-12-18 |

**Sprint Commitment:**

The author commits to delivering the project setup, the PostgreSQL database built from the validated relational diagram, the seeded sample data, a listings API with filters, and the interview questionnaire. Together they form the foundation on which the accounts, the messaging, and the frontend will be built. The listing details API is a stretch item, started only if the committed work is finished.

---

## 11. Approval and Attendance

| Participant | Role | Approval / Confirmation | Date |
|---|---|---|---|
| Alexandra | Product Owner, Scrum Master, Developer | Confirmed | 2026-12-14 |

---

## Document Control

| Field | Description |
|---|---|
| Document Title | Sprint Planning Meeting Minutes |
| Document Code | ACT-SP-003 |
| Version | 1.1 |
| Project | Kwetu Solution |
| Organization | PrimeTek Africa - Codecamp Academy |
| Program | Advanced Full-Stack Software Development |
| Prepared By | Alexandra (Scrum Master) |
| Last Updated | 2026-12-10 |

**End of Document**

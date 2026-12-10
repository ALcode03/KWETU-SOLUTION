# Sprint Retrospective Meeting Minutes – Sprint 02

**Document Code:** ACT-RET-002
**Project:** Kwetu Solution
**Sprint:** 02
**Retrospective Date:** 2026-12-10
**Sprint Start Date:** 2026-11-23
**Sprint End Date:** 2026-11-27
**Scrum Master:** Alexandra (GitHub: ALcode03)
**Repository:** https://github.com/ALcode03/KWETU-SOLUTION
**GitHub Project:** https://github.com/users/ALcode03/projects/[PROJECT-NUMBER]

---

## 1. Participants

| Name | Role | Attendance |
|---|---|---|
| Alexandra (ALcode03) | Scrum Master, Product Owner, Developer | Present |

**Meeting Notes:**

Kwetu Solution is an individual capstone project, so the retrospective is a personal and professional reflection by the author. The instructor, Cristian Camilo Cortes Ortiz, did not take part. His written feedback on the Sprint 02 deliverables was received before this retrospective and is taken into account below.

---

## 2. Overall Sprint Evaluation

**Sprint Goal:**

Produce the complete system analysis and design baseline of Kwetu Solution (UML models and wireframes) from the approved Requirements Specification v1.1, and submit it to the instructor for review, so that implementation can start in the next sprint on a validated design.

**General Assessment:**

The sprint went well overall. All nine planned design deliverables were completed and submitted to the instructor: use case, relational database, class, sequence, state, activity, and robustness diagrams, and mobile-first wireframes. Nothing remained unfinished. The instructor found that the diagrams align closely with the UML standard. One point remains open: the specification has not yet been validated with real owners and seekers.

**Sprint Completion Rate:**

- Planned Story Points: 20
- Completed Story Points: 20
- Incomplete Story Points: 0
- Completion Rate: 100%

**Completion Rate Calculation:**

Completion Rate = (Completed Story Points / Planned Story Points) * 100 = (20 / 20) * 100 = 100%

**Sprint Goal Achievement:**

The Sprint Goal was **achieved**. The design baseline exists, covers every module of the specification, and was confirmed by the instructor's feedback.

**Important Accomplishments:**

- Complete design baseline for the MVP, traceable to Requirements Specification v1.1.
- Diagrams stored as repository assets (draw.io sources and exported images), following the instructor's conventions.
- Full set reviewed by the instructor before any implementation work began.

**Pending Work:**

- Validation of hypotheses H01 to H08 through interviews with owners and seekers.
- Confirmation of pending decisions D-01 to D-12 of the specification, starting with the backend technology.
- Update of the build order in risk R-05 of the specification (version 1.2).

---

## 3. What Went Well?

| ID | Positive Aspect | Impact | Explanation |
|---|---|---|---|
| POS-001 | The approved Requirements Specification v1.1 served as a stable baseline | High | Every diagram could be traced to existing requirements, business rules, and user stories, so no new scope had to be invented during design. |
| POS-002 | The complete diagram set was submitted before coding started | High | The instructor could confirm the design before implementation, which is cheaper than correcting it in code. |
| POS-003 | A small MVP with later phases kept the design bounded | Medium | The models focus on one loop, an owner publishing and a seeker finding and contacting. This reduces the risk of an unfinished system (R-05). |
| POS-004 | The instructor's reference examples were used as the model for the documents | Medium | Using the reference repository as the pattern gave the documents a consistent structure. |

---

## 4. What Challenges Did We Face?

| ID | Challenge / Difficulty | Root Cause | Impact |
|---|---|---|---|
| IMP-001 | Several diagram conventions were clarified through instructor feedback after the first drafts. Examples: diagrams delivered as image assets rather than as text, a single class diagram made after the database diagram, and boundary, control, entity, and actor symbols in sequence diagrams. | The conventions of the reference repository were not checked in full before each deliverable was started. | Medium |
| IMP-002 | The problem and the solution have not yet been validated with real owners and seekers. | Validation was sequenced after the documentation and has no scheduled dates yet. | High |
| IMP-003 | The instructor's feedback arrived after the end of the sprint, so the final acceptance could only be recorded afterwards, in the Sprint Review. | Acceptance depends on an external review whose timing the author does not control. | Low |
| IMP-004 | The first draft of the Sprint 03 plan started with the frontend and had to be rewritten when the instructor advised starting with the project setup and the backend. | The order of work was taken from the build order of the specification (R-05) instead of being confirmed with the instructor first. | Low |

**Important:** The causes above concern the process, not individuals.

---

## 5. What Can We Improve?

| ID | Improvement Opportunity | Expected Benefit | Priority |
|---|---|---|---|
| MEJ-001 | Check the instructor's conventions (reference repository and earlier feedback) with a short checklist before starting each deliverable. | Less rework and fewer corrections after submission. | High |
| MEJ-002 | Prepare the interview questionnaire and schedule the first interviews with owners and seekers. | Evidence to confirm or replace the assumptions of the specification (A-12, Section 1.6). | High |
| MEJ-003 | Record the actual hours spent on each task in its GitHub issue. | Estimates can be compared with real effort in the next retrospective. | Medium |
| MEJ-004 | Confirm the priority order of the next sprint with the instructor before the planning meeting. | The plan is not rewritten after it is made, and it matches the expectations for the remaining weeks of the program. | Medium |

---

## 6. Improvement Action Items

| ID | Action Item | Related Improvement | Responsible | Due Date |
|---|---|---|---|---|
| ACT-001 | Create a one-page checklist of the instructor's conventions (documents, diagrams, repository structure, commits) and use it before starting each issue. | MEJ-001 | Alexandra | 2026-12-14 |
| ACT-002 | Draft the interview questionnaire for owners and seekers from Section 1.6 of the specification (issue #15). | MEJ-002 | Alexandra | 2026-12-16 |
| ACT-003 | Add an "actual hours" line to the issue template and fill it in when each issue is closed. | MEJ-003 | Alexandra | 2026-12-14 |
| ACT-004 | Send the instructor the Sprint 03 scope (project setup, database, and listings API first) and record his confirmation before the sprint starts. | MEJ-004 | Alexandra | 2026-12-11 |

**Action Item Requirements:**

- Every action is specific and achievable within Sprint 03.
- Each action has an assigned responsible person.
- Actions are prioritized according to expected impact.
- GitHub Issues are created where applicable (ACT-002 is issue #15).
- Progress will be reviewed in the next retrospective.

**Success Criteria:**

The improvement actions are successful if, by the end of Sprint 03, the checklist exists and was applied to every sprint issue, the questionnaire is ready, every closed issue carries its actual hours, and the instructor confirmed the Sprint 03 scope before it started.

---

## 7. Team Agreements and Commitments

**Technical Agreements:**

- Work on one branch per issue and merge through a Pull Request, even though the project is individual.
- Use a self-review checklist in every Pull Request, because there is no second developer. The instructor reviews at the end of each sprint.
- Keep diagrams, wireframes, and code consistent. When a requirement changes, update the affected documents in the same sprint.
- Build the backend from the validated relational database and class diagrams.

**Collaboration Agreements:**

- Read the instructor's feedback as soon as it is received and convert each correction into a GitHub issue.
- Ask the instructor early when a convention or a priority is unclear, instead of deciding alone.
- Keep the specification, the pending decisions, and the diagrams aligned.

**Process Improvements:**

- Create the sprint milestone and its issues on the first day of the sprint, with priority, assignee, and estimate.
- Record actual hours per issue and review them in each retrospective.
- Confirm the priority order of each sprint with the instructor before planning it.

**Follow-up:**

- Improvement actions will be tracked through GitHub Projects.
- Each action has an assigned responsible person.
- Progress will be reviewed during the next sprint.
- Unresolved actions will be reassessed in the next retrospective.

---

## 8. Retrospective Summary

**Key Takeaways:**

- Submitting the full design before coding was the right order, and the instructor confirmed it. The conventions must still be checked before the work, not after it.
- The most important improvement opportunity is validating the specification with real owners and seekers.
- The most important team commitment is to follow the instructor's advice and start the implementation with the project setup and the backend.

**Main Improvement Priority:**

Prevent rework by checking conventions and priorities before each deliverable (ACT-001 and ACT-004), and begin real-user validation by preparing the interview questionnaire (ACT-002).

**Expected Outcome for the Next Sprint:**

Sprint 03 should start the implementation with a confirmed scope and fewer corrections, because each issue is checked against the instructor's conventions. It should also have more realistic estimates, because actual hours are recorded. The first interviews can then be scheduled in the following sprint.

---

## Document Control

| Field | Description |
|---|---|
| Document Title | Sprint Retrospective Meeting Minutes |
| Document Code | ACT-RET-002 |
| Version | 1.1 |
| Project | Kwetu Solution |
| Organization | PrimeTek Africa - Codecamp Academy |
| Program | Advanced Full-Stack Software Development |
| Prepared By | Alexandra (Scrum Master) |
| Last Updated | 2026-12-10 |

**End of Document**

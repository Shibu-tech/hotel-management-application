# Instructions for repository agents

Keep the [Low-Level Design](docs/low-level-design.md) and [Implemented Features](docs/implemented-features.md) current with the application. Review both documents before every commit. For implementation changes, update the affected sections and include those documentation changes in the same commit as the implementation.

## Record implemented changes by category

Review the full diff and account for every behavior change, including additions, modifications, removals, and fixes. Use the existing section that best matches each change. Add a section when an implemented area has no suitable home.

| Category | Update the Low-Level Design | Update Implemented Features |
| --- | --- | --- |
| Frontend routes and user experience | Record changed routes, guards, components, state ownership, and API connections. | Describe what users can do, where they do it, and which roles can access it. |
| Backend APIs and business logic | Record method and path, request and response models, validation, error behavior, and affected services. | Describe the capability or behavior that the API supports. |
| Data and persistence | Record schema, migrations, constraints, relationships, and where state is stored. Cover compatibility with existing data when relevant. | Describe user-visible changes to saved data, availability, or record lifecycle. |
| Authentication, authorization, and tenant isolation | Record role permissions, tenant boundaries, session rules, and access checks. | Update the affected role or account capability and its access conditions. |
| Hotel workflows and business rules | Record changed state transitions, actor responsibilities, handoffs, limits, and failure paths. | Update the relevant booking, stay, guest, front-desk, dispatch, fulfillment, or management section. |
| Integrations, configuration, and operations | Record configuration names, dependencies, data flow, fallback behavior, and verification where relevant. | Identify which capabilities are API-backed, browser-local, hybrid, or simulated. Describe any delivery limits. |

Update existing entries for changed behavior and remove or revise entries for retired behavior. Describe the behavior visible in the source and supported by the checks you performed. If a capability spans multiple categories, document its primary behavior once and cross-reference related sections. Link to relevant repository files where that helps readers verify the implementation.

## Before committing

1. **Review the implementation diff.** Identify every affected category, including behavior exposed through existing routes, roles, or workflows.
2. **Review and update both Markdown documents.** Keep the design and feature inventory consistent about permissions, data ownership, workflow status, and integration limits. Update the source snapshot information when the documented scope changes. For a change with no effect on a document, verify that its current text remains accurate and record the reason in the handoff or pull request summary.
3. **Verify the claims.** Check routes, API contracts, schema, role restrictions, and other affected details against the code. Run the relevant available checks and report any verification limits.
4. **Stage and inspect the same commit.** Stage the implementation and its affected documentation together. Review the staged diff and run `git diff --cached --check`. Resolve missing or outdated documentation before committing.

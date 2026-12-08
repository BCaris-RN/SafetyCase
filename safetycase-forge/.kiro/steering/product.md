---
inclusion: always
---
# Product: SafetyCase

- **Purpose:** Jira-native clinical safety case and DCB0129 hazard log for health-software teams, with a Rovo agent that screens user stories for clinical hazards.
- **Users:** Clinical Safety Officers (CSOs), product managers and engineers at digital-health suppliers.
- **Data sensitivity:** no patient data, by design.
  - Never add patient fields, store patient records, or put real clinical data in tests, fixtures or logs. Synthetic data only.
  - Only a named CSO can approve hazards, accept residual risk or sign a safety case. The Rovo agent can only create Draft hazards.
- **Non-goals:** not a medical-device QMS (ISO 13485 / ISO 14971 file), not certification, not a CSO replacement.
- **Full brief:** `brief/PROJECT_BRIEF.md`. Pull it in with `#brief` when planning a spec or when a requirement is unclear.

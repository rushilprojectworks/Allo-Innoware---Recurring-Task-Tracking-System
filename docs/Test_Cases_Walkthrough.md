# End-to-End Verification & Test Cases Walkthrough (Tests 1–8)

This document details how to execute and verify all eight required test cases using the custom **Allo Innoware** menu in the Google Sheet and the uploaded proof screenshots in `docs/screenshots/`.

---

## Test 1: Recurring Cycle Generation & Post-Completion Rescheduling
* **Setup:** `Task_Master` defines `T-002` (7-day interval), `T-003` (15-day interval), and `T-004` (30-day interval) as `INTERVAL_AFTER_COMPLETION`.
* **Action:** Complete `T-002-C0001` in `Employee_Dashboard` with Ticket ID `TCK-1001`.
* **Observed Result:**
  * `T-002-C0001` is marked `COMPLETED` in `Task_Log` with `Completed_By` and `Completed_At`.
  * `Task_Master` automatically updates `Next_Due_Date` for `T-002` to `Completion_Date + 7 days` (`2026-12-13`).
  * No duplicate open cycle is generated until the new due date arrives.
* **Evidence:** `docs/screenshots/00c_task_master_dynamic_next_due_dates.png`

---

## Test 2: Single-Point Employee Update & Validation Guardrail
* **Action (Negative Guardrail):** Attempt to tick `Mark_Complete` (**Column J**) in `Employee_Dashboard` while `Completion_Proof` (**Column I**) is empty.
* **Observed Result:** The checkbox automatically resets to `FALSE` and displays the toast warning: *"Enter the Ticket ID or completion proof in Column I before marking complete."*
* **Action (Valid Submission):** Enter `TCK-1001` in **Column I** and tick **Column J**.
* **Observed Result:** Cycle closes immediately, disappears from `Employee_Dashboard`, and updates `Task_Log` without requiring edits in any other tab.
* **Evidence:** `docs/screenshots/02_employee_dashboard_portal_queue.png`, `docs/screenshots/03_task_log_portal_and_gmail_completions.png`

---

## Test 3: Zero-Friction Daily Task Completion via Gmail (`T-001`)
* **Action:** Send an email from the assigned employee email (`ch.rushil1106@gmail.com`) with:
  * **Subject:** `[ALLO UPDATE] T-001`
  * **Body:** `COMPLETED` on line 1, followed by `"Daily operations update completed and shared with the team."`
* **Execution:** Run **Allo Innoware → 3. Run Scheduled Check Now** (or wait for the 15-minute trigger).
* **Observed Result:**
  * `T-001-C0001` transitions from `PENDING` to `COMPLETED` in `Task_Log`.
  * Full email text is saved in `Completion_Proof`.
  * Gmail thread is tagged **`ALLO_PROCESSED`** and `EMPLOYEE_GMAIL_COMPLETION` is recorded in `Alert_Log`.
* **Evidence:** `docs/screenshots/01_gmail_daily_task_completion.png`, `docs/screenshots/00e_task_log_post_gmail_completion.png`

---

## Test 4: Same-Day Manager SLA Alert
* **Setup:** Set `Due_At` on an incomplete cycle (`T-003-C0001` / `T-004-C0001`) to more than 15 minutes in the past.
* **Execution:** Run `scheduledCheck()`.
* **Observed Result:**
  * Cycle status updates to `OVERDUE`.
  * Manager receives a single email: `Pending task: Portal Task B - Employee C` containing task, employee, due time, and cycle ID details.
  * `Manager_Alert_Sent_At` is stamped in `Task_Log` and logged under `MANAGER` in `Alert_Log`.
* **Evidence:** `docs/screenshots/05_manager_sla_alert_task_b.png`, `docs/screenshots/06_manager_sla_alert_task_c.png`

---

## Test 5: Manager Action & Acknowledgement Tracking
* **Action:** Open `Manager_Dashboard`, enter follow-up notes in **Column G**, and tick `Manager_Acknowledged` (**Column F**) for `T-003-C0001`.
* **Observed Result:**
  * Live toast confirms `Acknowledged T-003-C0001.`
  * `Task_Log` stamps `Manager_Acknowledged = TRUE` and `Manager_Acknowledged_At` timestamp.
  * The 2-hour unacknowledged escalation rule is suppressed for `T-003-C0001`, while the cycle remains visible on dashboards until resolved.
* **Evidence:** `docs/screenshots/04_manager_dashboard_acknowledgement.png`, `docs/screenshots/09_task_log_sla_and_escalation_timestamps.png`

---

## Test 6 & Test 7: Leadership Escalation & SLA Timing Enforcement
* **Setup:** Leave `T-004-C0001` unacknowledged and unresolved beyond the SLA threshold (`Due_At` backdated >24 hours).
* **Execution:** Run `scheduledCheck()`.
* **Observed Result:**
  * Leadership (`rushilon2k4@gmail.com`) receives `ESCALATION: unresolved task - Portal Task C` showing `Manager acknowledged: No`.
  * `Task_Log` transitions `T-004-C0001` to `ESCALATED` and stamps `Leadership_Escalated_At`.
  * `Alert_Log` records `LEADERSHIP_ESCALATION`.
* **Evidence:** `docs/screenshots/07_leadership_24hr_escalation_email.png`, `docs/screenshots/08_task_log_escalated_status.png`

---

## Test 8: Idempotency & No Duplicate Alerts or Cycles
* **Action:** Run **Allo Innoware → 3. Run Scheduled Check Now** multiple times consecutively.
* **Observed Result:**
  * No duplicate `Cycle_ID` rows are created in `Task_Log`.
  * Previously processed Gmail threads are skipped via `PROCESSED_MSG_IDS`.
  * Previously alerted/escalated cycles are skipped because `Manager_Alert_Sent_At` and `Leadership_Escalated_At` are already populated—zero duplicate emails are sent.
* **Evidence:** `docs/screenshots/10_alert_log_complete_audit_trail.png`

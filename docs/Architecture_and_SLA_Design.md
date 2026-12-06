# System Architecture, Daily Task Design & SLA Escalation Logic

**Author:** Rushil Lingaiah Cherukupally  
**Project:** Allo Innoware – Recurring Task Tracking, Pending Reports & Escalation Automation

---

## 1. Google Sheets Data Architecture (6-Tab Separation of Concerns)

To eliminate duplicate employee updates while preserving a strict audit trail, the system separates master configuration, role-based views, and immutable logs across six tabs:

| Sheet Name | Role / Purpose | Key Columns & Behavior |
| :--- | :--- | :--- |
| **`Task_Master`** | Admin rule engine | Defines `Task_ID`, `Frequency_Days`, `Schedule_Type` (`DAILY_WORKING_DAY` vs. `INTERVAL_AFTER_COMPLETION`), `Due_Time` (`17:00`), `Proof_Type`, `Next_Due_Date`, and `Manager_Email`. |
| **`Employee_Dashboard`** | Single-point employee workspace | Displays only active (`PENDING` / `OVERDUE`) cycles. Enforces `Completion_Proof` entry in **Column I** before **Column J** (`Mark_Complete`) can close the cycle. |
| **`Task_Log`** | Central immutable cycle ledger | Stores every deterministic cycle (`T-001-YYYYMMDD`, `T-002-C0001`), completion proof, actor email, completion timestamp, and SLA state stamps. |
| **`Manager_Dashboard`** | Manager exception console | Aggregates all incomplete tasks across team members with a one-click `Manager_Acknowledged` checkbox (**Column F**) and `Manager_Notes` (**Column G**). |
| **`Alert_Log`** | Compliance & telemetry log | Records every manager alert, leadership escalation, Gmail completion event, and rejected/invalid employee submission. |
| **`Settings`** | Global runtime parameters | Centralizes `Leadership_Email`, `Manager_Email`, `Timezone` (`Asia/Kolkata`), and `Daily_Task_Due_Time`. |

---

## 2. Daily Working-Day Completion Design (`T-001`)

### Operational Challenge
Daily operational tasks (such as posting a daily summary in a WhatsApp group) do not generate an external portal Ticket ID. Requiring employees to open a spreadsheet every evening solely to tick a box creates friction and missed updates.

### Proposed Zero-Friction Gmail Workflow
1. **Employee Action:** After sharing the daily update, the employee sends a short email from their registered address with:
   * **Subject:** `[ALLO UPDATE] T-001`
   * **Line 1 of Body:** `COMPLETED` (followed by optional summary notes)
2. **Automated Ingestion (`processEmployeeGmailUpdates_`):**
   * Runs every 15 minutes via `scheduledCheck()`.
   * Searches Gmail for `subject:"ALLO UPDATE"` within the lookback window.
   * Verifies that the sender's email matches `Employee_Email` for `T-001` in `Task_Master` and that `Schedule_Type === 'DAILY_WORKING_DAY'`.
   * Captures the full email body as `Completion_Proof` in `Task_Log`, marks the cycle `COMPLETED`, logs `EMPLOYEE_GMAIL_COMPLETION` in `Alert_Log`, and applies the **`ALLO_PROCESSED`** label to the Gmail thread.

---

## 3. Tiered SLA & Escalation Timing Logic (Test 7)

All evaluations run in **`Asia/Kolkata` (IST)** on a **15-minute cron cadence**:

| Stage | Timing Rule | System Action | Operational Reasoning |
| :--- | :--- | :--- | :--- |
| **1. Due Cutoff** | `17:00 IST` (`T + 0m`) | Cycle transitions from `PENDING` to `OVERDUE`. | Establishes a clear end-of-day operational cutoff without firing premature emails at 17:00:01. |
| **2. Manager Alert** | `17:15 IST` (`T + 15m` grace) | Sends one email: `Pending task: [Task] - [Employee]` and stamps `Manager_Alert_Sent_At`. | Gives employees a 15-minute buffer to log last-minute portal Ticket IDs before notifying their manager on the same working day. |
| **3. Manager Ack SLA** | `Alert + 2 Hours` (`19:15 IST`) | Escalates to Leadership if `Manager_Acknowledged` (**Col F**) is still unchecked. | Ensures the manager actively reviews same-day operational misses; ticking **Col F** pauses the 2-hour escalation while the manager follows up. |
| **4. Unresolved Cap** | `Due + 24 Hours` | Escalates to Leadership (`ESCALATION: unresolved task`) regardless of acknowledgement. | Prevents acknowledged tasks from stalling indefinitely; leadership is informed if an issue remains unresolved for a full business day. |

---

## 4. Four-Layer Idempotency & Duplicate Prevention (Test 8)

1. **Concurrency Lock:** `LockService.getScriptLock().tryLock(20000)` prevents overlapping trigger executions.
2. **Deterministic Cycle Keys:** Daily cycles use `T-001-YYYYMMDD` and interval cycles use `T-002-C0001`; `ensureDueCycles_()` skips creation if an ID exists or an open cycle is already active.
3. **Gmail Message Deduplication:** `PropertiesService` stores processed Gmail message IDs (`PROCESSED_MSG_IDS`) alongside the `ALLO_PROCESSED` thread label.
4. **State-Stamped Timestamps:** `Manager_Alert_Sent_At` (Col M) and `Leadership_Escalated_At` (Col P) are checked before sending any email, guaranteeing at-most-one alert and at-most-one escalation per cycle.

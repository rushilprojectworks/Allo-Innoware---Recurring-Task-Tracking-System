# Allo Innoware — Recurring Task Tracking & Escalation Automation

An automated recurring task tracking, SLA alerting, and leadership escalation system built natively on **Google Sheets**, **Google Apps Script**, and **Gmail** for the Allo Innoware AI Operations / Founder's Office workflow.

[![Live Prototype](https://img.shields.io/badge/Google%20Sheets-Live%20Prototype-34A853?style=flat-square&logo=googlesheets&logoColor=white)](https://docs.google.com/spreadsheets/d/1aKC-86jgoBjvC1DZYsH0VZ3-mV0FREbTJoqNQeiB2HI/edit?usp=sharing)
[![Apps Script](https://img.shields.io/badge/Google%20Apps%20Script-V8%20Engine-4285F4?style=flat-square&logo=google&logoColor=white)](src/Code.gs)
[![Timezone](https://img.shields.io/badge/Timezone-Asia%2FKolkata%20(IST)-0F172A?style=flat-square)](#3-sla--escalation-timing-logic)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=flat-square)](LICENSE)

* **Live Google Sheet Prototype:** [Open Interactive Spreadsheet](https://docs.google.com/spreadsheets/d/1aKC-86jgoBjvC1DZYsH0VZ3-mV0FREbTJoqNQeiB2HI/edit?usp=sharing)
* **Executive Presentation Deck:** [View Slide Walkthrough (PDF)](docs/Allo%20Innoware%20%E2%80%94%20AI%20Operations%20%26%20Recurring%20Task%20Automation%20Engine%20Presentation.pdf)
* **Technical Documentation:** [System Architecture & SLA Design](docs/Architecture_and_SLA_Design.md) | [Tests 1–8 Walkthrough](docs/Test_Cases_Walkthrough.md)

---

## 1. Overview & Problem Solved

Recurring operational tasks across daily, 7-day, 15-day, and 30-day cycles often break down due to manual date calculations, scattered updates across multiple sheets, and missed follow-ups. This system provides a single-source-of-truth workflow inside Google Workspace:

* **Zero Manual Date Math:** Completing an interval task automatically schedules the next cycle (`Completion_Date + Frequency_Days`).
* **Single-Point Employee Action:** Employees see only their pending items and submit completion proof once without updating multiple tabs.
* **Frictionless Daily Task Capture:** Daily tasks that do not generate a portal Ticket ID (such as sharing a daily update in WhatsApp) are closed via a lightweight Gmail reply (`[ALLO UPDATE] T-001`).
* **Automated SLA Alerts & Escalations:** Overdue tasks notify the manager on the same day after a 15-minute grace window and escalate to leadership if unacknowledged for 2 hours or unresolved after 24 hours.

---

## 2. System Architecture & 6-Tab Data Model

```mermaid
flowchart LR
    TM[(Task_Master)] -->|15-Min Trigger| TL[(Task_Log)]
    GM[Employee Gmail<br/>ALLO UPDATE T-001] -->|Auto-Ingest & Label| TL
    ED[Employee_Dashboard<br/>Ticket ID + Checkbox] -->|onEdit Guardrail| TL
    TL --> MD[Manager_Dashboard<br/>Acknowledge Checkbox]
    TL -->|17:15 IST Grace| MA[Manager Email Alert]
    TL -->|+2h No Ack / +24h Open| LE[Leadership Escalation]
    TL --> AL[(Alert_Log Audit)]
    TL --> AL[(Alert_Log Audit)]

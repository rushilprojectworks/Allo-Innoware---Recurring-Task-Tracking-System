/**
 * ALLO INNOWARE - Recurring Task Tracking & Gmail Update Prototype
 * Google Sheets + Google Apps Script + Gmail
 *
 * Sheets created automatically:
 * Task_Master, Employee_Dashboard, Task_Log,
 * Manager_Dashboard, Alert_Log, Settings
 *
 * IMPORTANT:
 * 1. Create a NEW Google Sheet and bind this script to it (or paste into existing).
 * 2. Leadership, Manager, and Employee email addresses are preconfigured below.
 * 3. Run setupPrototype() once on a new sheet (or resetAndRebuildCycles() to clean 1970 dates).
 * 4. Employees complete portal tasks in Employee_Dashboard (columns I and J).
 * 5. Daily task completion is submitted by NEW Gmail email:
 *    Subject: [ALLO UPDATE] T-001
 *    First line of body: COMPLETED
 * 6. Managers acknowledge alerts by ticking Manager_Dashboard column F.
 */

const CFG = {
  SHEETS: {
    MASTER: 'Task_Master',
    EMPLOYEE: 'Employee_Dashboard',
    LOG: 'Task_Log',
    MANAGER: 'Manager_Dashboard',
    ALERTS: 'Alert_Log',
    SETTINGS: 'Settings'
  },
  HEADERS: {
    MASTER: [
      'Task_ID','Task_Name','Assigned_To','Employee_Email',
      'Frequency_Days','Schedule_Type','Due_Time','Proof_Type',
      'Active','Next_Due_Date','Manager_Email'
    ],
    EMPLOYEE: [
      'Cycle_ID','Task_ID','Task','Assigned_To','Due_Date','Due_At',
      'Status','Proof_Required','Completion_Proof (employee input)',
      'Mark_Complete'
    ],
    LOG: [
      'Cycle_ID','Task_ID','Task_Name','Assigned_To','Employee_Email',
      'Cycle_Number','Due_Date','Due_At','Status','Completion_Proof',
      'Completed_By','Completed_At','Manager_Alert_Sent_At',
      'Manager_Acknowledged','Manager_Acknowledged_At',
      'Leadership_Escalated_At','Created_At'
    ],
    MANAGER: [
      'Cycle_ID','Task','Employee','Due_At','Status',
      'Manager_Acknowledged','Manager_Notes'
    ],
    ALERTS: [
      'Timestamp','Alert_Type','Cycle_ID','Recipient','Subject','Details'
    ],
    SETTINGS: ['Key','Value']
  },

  EMAILS: {
    LEADERSHIP: 'rushilon2k4@gmail.com',
    MANAGER: 'ch.rushil1106@gmail.com',
    EMPLOYEES: {
      'T-001': 'ch.rushil1106@gmail.com',
      'T-002': 'ch.rushil1106@gmail.com',
      'T-003': 'ch.rushil1106@gmail.com',
      'T-004': 'ch.rushil1106@gmail.com'
    }
  },

  TIMEZONE: 'Asia/Kolkata',
  MANAGER_ALERT_GRACE_MIN: 15,
  MANAGER_ACK_SLA_HOURS: 2,
  LEADERSHIP_ESCALATION_HOURS: 24,
  DAILY_DUE_TIME: '17:00',
  GMAIL_LOOKBACK_DAYS: 14,
  GMAIL_MAX_THREADS: 100
};

/* ADDS A CUSTOM MENU TO THE GOOGLE SHEET WHEN OPENED (SAFE IN ALL CONTEXTS). */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('Allo Innoware')
      .addItem('1. Run Initial Setup', 'setupPrototype')
      .addItem('2. Update Email Configuration', 'applyEmailConfiguration')
      .addItem('3. Run Scheduled Check Now', 'scheduledCheck')
      .addItem('4. Reset & Rebuild Cycles (Fix Dates)', 'resetAndRebuildCycles')
      .addToUi();
  } catch (e) {
    Logger.log('onOpen skipped UI menu creation in headless/editor context: ' + e.message);
  }
}

/* SAFE NOTIFICATION: WORKS IN BOTH APPS SCRIPT EDITOR AND SHEET UI. */
function notifyUser_(message) {
  Logger.log(message);
  try {
    SpreadsheetApp.getUi().alert(message);
  } catch (e) {
    // Ignored when run directly from the Apps Script editor without an active UI
  }
}

/* RUN THIS FUNCTION ONCE AFTER PASTING THE SCRIPT ON A NEW SHEET. */
function setupPrototype() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(CFG.TIMEZONE);

  Object.keys(CFG.SHEETS).forEach(key => {
    const name = CFG.SHEETS[key];
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    const headers = CFG.HEADERS[key];
    sh.getRange(1, 1, 1, headers.length)
      .setValues([headers])
      .setFontWeight('bold')
      .setBackground('#d9eaf7');
    sh.setFrozenRows(1);
    sh.autoResizeColumns(1, headers.length);
  });

  seedSettings_();
  seedTasks_();
  applyEmailConfiguration_();
  ensureDueCycles_();
  refreshDashboards_();

  // Remove old copies of this project's triggers before recreating them.
  ScriptApp.getProjectTriggers().forEach(trigger => {
    if (['scheduledCheck', 'handleEdit'].includes(trigger.getHandlerFunction())) {
      ScriptApp.deleteTrigger(trigger);
    }
  });

  ScriptApp.newTrigger('scheduledCheck')
    .timeBased()
    .everyMinutes(15)
    .create();

  ScriptApp.newTrigger('handleEdit')
    .forSpreadsheet(ss)
    .onEdit()
    .create();

  onOpen();

  notifyUser_(
    'Setup completed. Leadership, Manager, and Employee emails are configured across all sheets.'
  );
}

/**
 * CLEARS CORRUPTED/TEST LOG ROWS AND REBUILDS CLEAN CYCLES WITH VALID DATES.
 * Run this once to replace any 1/1/1970 5:30:00 rows in Task_Log, Alert_Log, and dashboards.
 */
function resetAndRebuildCycles() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(CFG.TIMEZONE);

  clearBody_(sheet_(CFG.SHEETS.LOG), CFG.HEADERS.LOG.length);
  clearBody_(sheet_(CFG.SHEETS.ALERTS), CFG.HEADERS.ALERTS.length);
  clearBody_(sheet_(CFG.SHEETS.EMPLOYEE), CFG.HEADERS.EMPLOYEE.length);
  clearBody_(sheet_(CFG.SHEETS.MANAGER), CFG.HEADERS.MANAGER.length);

  PropertiesService.getScriptProperties().deleteProperty('PROCESSED_MSG_IDS');

  // Reset Next_Due_Date in Task_Master to today
  const master = sheet_(CFG.SHEETS.MASTER);
  if (master.getLastRow() >= 2) {
    const today = dateOnly_(new Date());
    const count = master.getLastRow() - 1;
    const dates = Array.from({ length: count }, () => [today]);
    const times = Array.from({ length: count }, () => [CFG.DAILY_DUE_TIME]);

    master.getRange(2, 7, count, 1)
      .setNumberFormat('@')
      .setValues(times);

    master.getRange(2, 10, count, 1)
      .setValues(dates)
      .setNumberFormat('yyyy-mm-dd');
  }

  applyEmailConfiguration_();
  ensureDueCycles_();
  refreshDashboards_();
  SpreadsheetApp.flush();

  notifyUser_(
    'Task_Log, Alert_Log, and Dashboards have been rebuilt with valid dates and configured emails.'
  );
}

/**
 * UPDATES EMAIL CONFIGURATION ACROSS EXISTING SHEETS WITHOUT DELETING LOGS.
 */
function applyEmailConfiguration() {
  applyEmailConfiguration_();
  ensureDueCycles_();
  refreshDashboards_();
  SpreadsheetApp.flush();
  notifyUser_(
    'Updated Leadership, Manager, and Employee email addresses across all existing sheets.'
  );
}

function applyEmailConfiguration_() {
  const leadershipEmail = CFG.EMAILS.LEADERSHIP;
  const managerEmail = CFG.EMAILS.MANAGER;
  const employeeMap = CFG.EMAILS.EMPLOYEES;

  // 1. Update Settings sheet
  const settings = sheet_(CFG.SHEETS.SETTINGS);
  const settingsRows = settings.getDataRange().getValues();
  let leadershipFound = false;
  let managerFound = false;
  let timezoneFound = false;

  settingsRows.forEach((row, index) => {
    const key = String(row[0] || '').trim().toLowerCase();
    const rowNumber = index + 1;

    if (key === 'leadership_email') {
      settings.getRange(rowNumber, 2).setValue(leadershipEmail);
      leadershipFound = true;
    } else if (key === 'manager_email') {
      settings.getRange(rowNumber, 2).setValue(managerEmail);
      managerFound = true;
    } else if (key === 'timezone') {
      settings.getRange(rowNumber, 2).setValue(CFG.TIMEZONE);
      timezoneFound = true;
    } else if (key === 'daily_task_due_time') {
      settings.getRange(rowNumber, 2).setNumberFormat('@').setValue(CFG.DAILY_DUE_TIME);
    }
  });

  if (!leadershipFound) settings.appendRow(['Leadership_Email', leadershipEmail]);
  if (!managerFound) settings.appendRow(['Manager_Email', managerEmail]);
  if (!timezoneFound) settings.appendRow(['Timezone', CFG.TIMEZONE]);

  // 2. Update Task_Master sheet (Employee_Email in col 4, Due_Time in col 7, Manager_Email in col 11)
  const master = sheet_(CFG.SHEETS.MASTER);
  const masterLastRow = master.getLastRow();
  if (masterLastRow >= 2) {
    const masterRange = master.getRange(2, 1, masterLastRow - 1, CFG.HEADERS.MASTER.length);
    const masterValues = masterRange.getValues();

    masterValues.forEach(row => {
      const taskId = String(row[0] || '').trim().toUpperCase();
      if (employeeMap[taskId]) {
        row[3] = employeeMap[taskId];
      }
      row[6] = formatTimeAsText_(row[6]);
      row[10] = managerEmail;
    });

    master.getRange(2, 7, masterLastRow - 1, 1).setNumberFormat('@');
    masterRange.setValues(masterValues);
    master.getRange(2, 10, masterLastRow - 1, 1).setNumberFormat('yyyy-mm-dd');
  }

  // 3. Update Task_Log sheet (Employee_Email in col 5, Completed_By in col 11 if placeholder)
  const log = sheet_(CFG.SHEETS.LOG);
  const logLastRow = log.getLastRow();
  if (logLastRow >= 2) {
    const logRange = log.getRange(2, 1, logLastRow - 1, CFG.HEADERS.LOG.length);
    const logValues = logRange.getValues();

    logValues.forEach(row => {
      const taskId = String(row[1] || '').trim().toUpperCase();
      if (employeeMap[taskId]) {
        row[4] = employeeMap[taskId];
        if (String(row[10] || '').includes('@example.com') || String(row[10] || '').includes('+emp')) {
          row[10] = employeeMap[taskId];
        }
      }
    });

    logRange.setValues(logValues);
  }
}

/* SAMPLE SETTINGS ARE ADDED ONLY IF THE SETTINGS SHEET IS EMPTY. */
function seedSettings_() {
  const sh = sheet_(CFG.SHEETS.SETTINGS);
  if (sh.getLastRow() > 1) return;

  sh.getRange(2, 1, 4, 2).setValues([
    ['Leadership_Email', CFG.EMAILS.LEADERSHIP],
    ['Manager_Email', CFG.EMAILS.MANAGER],
    ['Timezone', CFG.TIMEZONE],
    ['Daily_Task_Due_Time', CFG.DAILY_DUE_TIME]
  ]);
  sh.getRange(5, 2).setNumberFormat('@').setValue(CFG.DAILY_DUE_TIME);
}

/* FOUR SAMPLE TASKS REQUIRED BY THE ASSIGNMENT. */
function seedTasks_() {
  const sh = sheet_(CFG.SHEETS.MASTER);
  if (sh.getLastRow() > 1) return;

  const today = dateOnly_(new Date());
  const rows = [
    [
      'T-001','Daily Operations Update','Employee A',
      CFG.EMAILS.EMPLOYEES['T-001'],1,'DAILY_WORKING_DAY','17:00',
      'Gmail completion email with operational update',
      true,today,CFG.EMAILS.MANAGER
    ],
    [
      'T-002','Portal Task A','Employee B',
      CFG.EMAILS.EMPLOYEES['T-002'],7,'INTERVAL_AFTER_COMPLETION','17:00',
      'Ticket ID',true,today,CFG.EMAILS.MANAGER
    ],
    [
      'T-003','Portal Task B','Employee C',
      CFG.EMAILS.EMPLOYEES['T-003'],15,'INTERVAL_AFTER_COMPLETION','17:00',
      'Ticket ID',true,today,CFG.EMAILS.MANAGER
    ],
    [
      'T-004','Portal Task C','Employee D',
      CFG.EMAILS.EMPLOYEES['T-004'],30,'INTERVAL_AFTER_COMPLETION','17:00',
      'Ticket ID',true,today,CFG.EMAILS.MANAGER
    ]
  ];

  sh.getRange(2, 7, rows.length, 1).setNumberFormat('@');
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  sh.getRange(2, 10, rows.length, 1).setNumberFormat('yyyy-mm-dd');
}

/* MAIN AUTOMATION: RUNS EVERY 15 MINUTES AND CAN ALSO BE RUN MANUALLY. */
function scheduledCheck() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;

  try {
    ensureDueCycles_();
    processEmployeeGmailUpdates_();
    evaluateAlerts_();
    refreshDashboards_();
  } finally {
    lock.releaseLock();
  }
}

/* CREATE DAILY WORKING-DAY CYCLES AND DUE INTERVAL CYCLES. */
function ensureDueCycles_() {
  const master = sheet_(CFG.SHEETS.MASTER);
  if (master.getLastRow() < 2) return;

  const tasks = master.getRange(
    2, 1, master.getLastRow() - 1, CFG.HEADERS.MASTER.length
  ).getValues();

  const logs = getLogRows_();
  const existingIds = new Set(logs.map(row => String(row[0])));
  const today = dateOnly_(new Date());

  tasks.forEach(task => {
    const [
      taskId, taskName, assignee, employeeEmail, frequency,
      scheduleType, dueTime, proofType, active, nextDue
    ] = task;

    if (!taskId || active !== true) return;

    if (scheduleType === 'DAILY_WORKING_DAY') {
      if (!isWeekday_(today)) return;

      const cycleId = String(taskId) + '-' + dateKey_(today);
      if (!existingIds.has(cycleId)) {
        appendCycle_(
          taskId, taskName, assignee, employeeEmail,
          today, dueTime || CFG.DAILY_DUE_TIME, proofType, logs
        );
        existingIds.add(cycleId);
      }
      return;
    }

    const dueDate = nextDue ? dateOnly_(nextDue) : today;
    const openCycleExists = logs.some(row =>
      String(row[1]) === String(taskId) && row[8] !== 'COMPLETED'
    );

    if (!openCycleExists && dueDate.getTime() <= today.getTime()) {
      const cycleNumber = logs.filter(
        row => String(row[1]) === String(taskId)
      ).length + 1;

      const cycleId = String(taskId) + '-C' +
        String(cycleNumber).padStart(4, '0');

      if (!existingIds.has(cycleId)) {
        appendCycle_(
          taskId, taskName, assignee, employeeEmail,
          dueDate, dueTime || CFG.DAILY_DUE_TIME,
          proofType, logs, cycleNumber
        );
        existingIds.add(cycleId);
      }
    }
  });
}

/* ADD ONE CYCLE TO THE CENTRAL TASK LOG. */
function appendCycle_(
  taskId, taskName, assignee, employeeEmail,
  dueDate, dueTime, proofType, logs, cycleNumber
) {
  const master = sheet_(CFG.SHEETS.MASTER);
  const log = sheet_(CFG.SHEETS.LOG);
  const masterRows = master.getRange(
    2, 1, master.getLastRow() - 1, CFG.HEADERS.MASTER.length
  ).getValues();

  const task = masterRows.find(row => String(row[0]) === String(taskId));
  if (!task) return;

  const n = cycleNumber ||
    (logs.filter(row => String(row[1]) === String(taskId)).length + 1);

  const isDaily = String(task[5]) === 'DAILY_WORKING_DAY';
  const cleanDueDate = dateOnly_(dueDate);
  const cycleId = isDaily
    ? String(taskId) + '-' + dateKey_(cleanDueDate)
    : String(taskId) + '-C' + String(n).padStart(4, '0');

  // Final duplicate guard.
  if (getLogRows_().some(row => String(row[0]) === cycleId)) return;

  const dueAt = combineDateTime_(cleanDueDate, dueTime);
  log.appendRow([
    cycleId, taskId, taskName, assignee, employeeEmail, n,
    cleanDueDate, dueAt, 'PENDING', '', '', '', '',
    false, '', '', new Date()
  ]);

  const lastRow = log.getLastRow();
  log.getRange(lastRow, 7).setNumberFormat('yyyy-mm-dd');
  log.getRange(lastRow, 8).setNumberFormat('yyyy-mm-dd hh:mm');
  log.getRange(lastRow, 17).setNumberFormat('yyyy-mm-dd hh:mm:ss');
}

/* EDIT HANDLER: EMPLOYEE COMPLETION AND MANAGER ACKNOWLEDGEMENT. */
function handleEdit(e) {
  if (!e || !e.range) return;

  const sh = e.range.getSheet();
  const row = e.range.getRow();
  const col = e.range.getColumn();
  if (row < 2) return;

  const isChecked = String(e.value).toUpperCase() === 'TRUE' || e.range.getValue() === true;

  if (
    sh.getName() === CFG.SHEETS.EMPLOYEE &&
    col === 10 &&
    isChecked
  ) {
    const cycleId = String(sh.getRange(row, 1).getValue());
    const proof = String(sh.getRange(row, 9).getValue() || '').trim();

    if (!proof) {
      sh.getRange(row, 10).setValue(false);
      SpreadsheetApp.getActive().toast(
        'Enter the Ticket ID or completion proof in Column I before marking complete.'
      );
      return;
    }

    if (completeCycle_(cycleId, proof, '')) {
      SpreadsheetApp.getActive().toast('Task ' + cycleId + ' marked COMPLETED.');
    }
    refreshDashboards_();
  }

  if (
    sh.getName() === CFG.SHEETS.MANAGER &&
    col === 6 &&
    isChecked
  ) {
    const cycleId = String(sh.getRange(row, 1).getValue());
    acknowledgeCycle_(cycleId);
    SpreadsheetApp.getActive().toast('Acknowledged ' + cycleId + '.');
    refreshDashboards_();
  }
}

/* COMPLETE A CYCLE ONCE AND STORE PROOF, EMPLOYEE AND TIMESTAMP. */
function completeCycle_(cycleId, proof, actorEmail) {
  const log = sheet_(CFG.SHEETS.LOG);
  const rows = getLogRows_();
  const index = rows.findIndex(row => String(row[0]) === String(cycleId));
  if (index < 0) return false;

  const current = rows[index];
  if (current[8] === 'COMPLETED') return false;

  const logRow = index + 2;
  const now = new Date();
  const actor = actorEmail || current[4];

  log.getRange(logRow, 9, 1, 4).setValues([[
    'COMPLETED', proof, actor, now
  ]]);
  log.getRange(logRow, 12).setNumberFormat('yyyy-mm-dd hh:mm');

  // Schedule the next interval cycle frequency days after completion.
  const master = sheet_(CFG.SHEETS.MASTER);
  const masterRows = master.getRange(
    2, 1, master.getLastRow() - 1, CFG.HEADERS.MASTER.length
  ).getValues();

  const taskIndex = masterRows.findIndex(
    row => String(row[0]) === String(current[1])
  );

  if (taskIndex >= 0 && masterRows[taskIndex][5] === 'INTERVAL_AFTER_COMPLETION') {
    const frequency = Number(masterRows[taskIndex][4]) || 7;
    const nextDate = dateOnly_(
      new Date(now.getTime() + frequency * 24 * 60 * 60 * 1000)
    );
    master.getRange(taskIndex + 2, 10)
      .setValue(nextDate)
      .setNumberFormat('yyyy-mm-dd');
  }

  return true;
}

/* PROCESS NEW EMPLOYEE GMAIL UPDATES. */
function processEmployeeGmailUpdates_() {
  const labelName = 'ALLO_PROCESSED';
  let processedLabel = GmailApp.getUserLabelByName(labelName);

  if (!processedLabel) {
    processedLabel = GmailApp.createLabel(labelName);
  }

  const props = PropertiesService.getScriptProperties();
  const seenRaw = props.getProperty('PROCESSED_MSG_IDS') || '[]';
  const seenIds = new Set(JSON.parse(seenRaw));

  const query =
    'in:anywhere newer_than:' + CFG.GMAIL_LOOKBACK_DAYS +
    'd subject:"ALLO UPDATE"';

  const threads = GmailApp.search(
    query, 0, CFG.GMAIL_MAX_THREADS
  );

  let updatedSeen = false;

  threads.forEach(thread => {
    const messages = thread.getMessages();

    messages.forEach(message => {
      const msgId = message.getId();
      if (seenIds.has(msgId)) return;

      const subject = message.getSubject().trim();
      if (!/^\[ALLO UPDATE\]\s*T-\d+$/i.test(subject)) return;

      seenIds.add(msgId);
      updatedSeen = true;

      const sender = extractEmail_(message.getFrom());
      const body = message.getPlainBody().trim();
      const taskMatch = subject.match(/T-\d+/i);
      const taskId = taskMatch ? taskMatch[0].toUpperCase() : '';

      if (!/^COMPLETED\b/im.test(body)) {
        logAlert_(
          'INVALID_EMPLOYEE_UPDATE', '', sender,
          'Invalid Gmail completion update',
          'The first line of the message must begin with COMPLETED.'
        );
        return;
      }

      const master = sheet_(CFG.SHEETS.MASTER);
      if (master.getLastRow() < 2) return;

      const masterRows = master.getRange(
        2, 1, master.getLastRow() - 1, CFG.HEADERS.MASTER.length
      ).getValues();

      const task = masterRows.find(row =>
        String(row[0]).toUpperCase() === taskId &&
        String(row[3]).trim().toLowerCase() === sender &&
        row[8] === true
      );

      if (!task) {
        logAlert_(
          'UNAUTHORIZED_OR_UNKNOWN_UPDATE', '', sender,
          'Employee/task verification failed',
          'No active task matched this sender email and Task ID.'
        );
        return;
      }

      // Only daily tasks use the Gmail update channel.
      if (task[5] !== 'DAILY_WORKING_DAY') {
        logAlert_(
          'WRONG_UPDATE_CHANNEL', '', sender,
          'Use the employee dashboard for this task',
          'Portal tasks must be completed with their Ticket ID in Employee_Dashboard.'
        );
        return;
      }

      const logRows = getLogRows_();
      const cycleIndex = logRows.findIndex(row =>
        String(row[1]).toUpperCase() === taskId &&
        String(row[4]).trim().toLowerCase() === sender &&
        row[8] !== 'COMPLETED'
      );

      if (cycleIndex < 0) {
        logAlert_(
          'NO_OPEN_TASK_CYCLE', '', sender,
          'No open task cycle found',
          'The update was not matched to an open task cycle.'
        );
        return;
      }

      const cycleId = String(logRows[cycleIndex][0]);
      const completed = completeCycle_(cycleId, body, sender);

      if (completed) {
        logAlert_(
          'EMPLOYEE_GMAIL_COMPLETION', cycleId, sender,
          'Daily task completed through Gmail', body
        );
      }
    });

    processedLabel.addToThread(thread);
  });

  if (updatedSeen) {
    const trimmed = Array.from(seenIds).slice(-500);
    props.setProperty('PROCESSED_MSG_IDS', JSON.stringify(trimmed));
  }
}

/* EXTRACT A SENDER ADDRESS FROM "Name <email>" OR A PLAIN ADDRESS. */
function extractEmail_(fromText) {
  const match = String(fromText).match(/<([^>]+)>/);
  return String(match ? match[1] : fromText).trim().toLowerCase();
}

/* RECORD MANAGER ACKNOWLEDGEMENT. */
function acknowledgeCycle_(cycleId) {
  const log = sheet_(CFG.SHEETS.LOG);
  const rows = getLogRows_();
  const index = rows.findIndex(row => String(row[0]) === String(cycleId));
  if (index < 0 || rows[index][13] === true) return;

  log.getRange(index + 2, 14, 1, 2).setValues([[true, new Date()]]);
  log.getRange(index + 2, 15).setNumberFormat('yyyy-mm-dd hh:mm');
}

/* SEND MANAGER ALERTS AND ONE-TIME LEADERSHIP ESCALATIONS. */
function evaluateAlerts_() {
  const log = sheet_(CFG.SHEETS.LOG);
  const rows = getLogRows_();
  const now = new Date();

  const master = sheet_(CFG.SHEETS.MASTER);
  const taskRows = master.getLastRow() < 2 ? [] : master.getRange(
    2, 1, master.getLastRow() - 1, CFG.HEADERS.MASTER.length
  ).getValues();

  rows.forEach((row, index) => {
    const [
      cycleId, taskId, taskName, assignee, employeeEmail,
      cycleNo, dueDate, dueAt, status, proof, completedBy,
      completedAt, managerAlertAt, managerAck, managerAckAt,
      leadershipAt
    ] = row;

    if (status === 'COMPLETED') return;

    const due = dueAt instanceof Date ? dueAt : new Date(dueAt);
    if (isNaN(due.getTime()) || due.getFullYear() < 2020) return;

    const task = taskRows.find(
      item => String(item[0]) === String(taskId)
    );

    const managerEmail =
      (task && task[10]) || setting_('Manager_Email');
    const leadershipEmail = setting_('Leadership_Email');
    const sheetRow = index + 2;

    if (now.getTime() > due.getTime() && status === 'PENDING') {
      log.getRange(sheetRow, 9).setValue('OVERDUE');
    }

    const graceReached =
      now.getTime() >= due.getTime() +
      CFG.MANAGER_ALERT_GRACE_MIN * 60 * 1000;

    if (graceReached && !managerAlertAt && managerEmail) {
      const subject = 'Pending task: ' + taskName + ' - ' + assignee;
      const body =
        'A recurring task is still incomplete.\n\n' +
        'Task: ' + taskName + '\n' +
        'Employee: ' + assignee + '\n' +
        'Employee email: ' + employeeEmail + '\n' +
        'Due: ' + Utilities.formatDate(due, CFG.TIMEZONE, 'yyyy-MM-dd HH:mm') + '\n' +
        'Cycle: ' + cycleId + '\n\n' +
        'Please review Manager_Dashboard and acknowledge the issue.';

      MailApp.sendEmail(managerEmail, subject, body);
      log.getRange(sheetRow, 13).setValue(now).setNumberFormat('yyyy-mm-dd hh:mm');
      logAlert_('MANAGER', cycleId, managerEmail, subject, body);
    }

    const alertTime = managerAlertAt instanceof Date
      ? managerAlertAt
      : (managerAlertAt ? new Date(managerAlertAt) : null);

    const ackDeadlineMissed = alertTime &&
      !managerAck &&
      now.getTime() >= alertTime.getTime() +
      CFG.MANAGER_ACK_SLA_HOURS * 60 * 60 * 1000;

    const unresolvedTooLong =
      now.getTime() >= due.getTime() +
      CFG.LEADERSHIP_ESCALATION_HOURS * 60 * 60 * 1000;

    if (!leadershipAt && (ackDeadlineMissed || unresolvedTooLong) && leadershipEmail) {
      const subject = 'ESCALATION: unresolved task - ' + taskName;
      const body =
        'A recurring task requires leadership attention.\n\n' +
        'Task: ' + taskName + '\n' +
        'Employee: ' + assignee + '\n' +
        'Due: ' + Utilities.formatDate(due, CFG.TIMEZONE, 'yyyy-MM-dd HH:mm') + '\n' +
        'Cycle: ' + cycleId + '\n' +
        'Manager acknowledged: ' + (managerAck ? 'Yes' : 'No') + '\n\n' +
        'Please review the issue with the manager and employee.';

      MailApp.sendEmail(leadershipEmail, subject, body);
      log.getRange(sheetRow, 16).setValue(now).setNumberFormat('yyyy-mm-dd hh:mm');
      log.getRange(sheetRow, 9).setValue('ESCALATED');
      logAlert_(
        'LEADERSHIP_ESCALATION',
        cycleId, leadershipEmail, subject, body
      );
    }
  });
}

/* REFRESH BOTH DASHBOARDS FROM THE CENTRAL TASK LOG. */
function refreshDashboards_() {
  refreshEmployeeDashboard_();
  refreshManagerDashboard_();
}

function refreshEmployeeDashboard_() {
  const sh = sheet_(CFG.SHEETS.EMPLOYEE);
  const oldRows = sh.getLastRow() > 1
    ? sh.getRange(2, 1, sh.getLastRow() - 1, 10).getValues()
    : [];

  const proofByCycle = new Map(
    oldRows.map(row => [String(row[0]), row[8]])
  );

  const rows = getLogRows_()
    .filter(row => row[8] !== 'COMPLETED')
    .map(row => [
      row[0], row[1], row[2], row[3], dateOnly_(row[6]), row[7],
      row[8], proofRequired_(row[1]),
      proofByCycle.get(String(row[0])) || row[9] || '',
      false
    ]);

  clearBody_(sh, 10);

  if (rows.length) {
    sh.getRange(2, 1, rows.length, 10).setValues(rows);
    sh.getRange(2, 10, rows.length, 1).insertCheckboxes();
    sh.getRange(2, 5, rows.length, 1).setNumberFormat('yyyy-mm-dd');
    sh.getRange(2, 6, rows.length, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  }
}

function refreshManagerDashboard_() {
  const sh = sheet_(CFG.SHEETS.MANAGER);
  const oldRows = sh.getLastRow() > 1
    ? sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues()
    : [];

  const notesByCycle = new Map(
    oldRows.map(row => [String(row[0]), row[6]])
  );

  const rows = getLogRows_()
    .filter(row => row[8] !== 'COMPLETED')
    .map(row => [
      row[0], row[2], row[3], row[7], row[8],
      row[13] === true, notesByCycle.get(String(row[0])) || ''
    ]);

  clearBody_(sh, 7);

  if (rows.length) {
    sh.getRange(2, 1, rows.length, 7).setValues(rows);
    sh.getRange(2, 6, rows.length, 1).insertCheckboxes();
    sh.getRange(2, 4, rows.length, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  }
}

/* LOOK UP REQUIRED PROOF FOR A TASK. */
function proofRequired_(taskId) {
  const sh = sheet_(CFG.SHEETS.MASTER);
  if (sh.getLastRow() < 2) return '';

  const rows = sh.getRange(
    2, 1, sh.getLastRow() - 1, CFG.HEADERS.MASTER.length
  ).getValues();

  const task = rows.find(row => String(row[0]) === String(taskId));
  return task ? task[7] : '';
}

/* APPEND AN AUDIT ENTRY TO ALERT_LOG. */
function logAlert_(type, cycleId, recipient, subject, details) {
  sheet_(CFG.SHEETS.ALERTS).appendRow([
    new Date(), type, cycleId, recipient, subject, details
  ]);
  const lastRow = sheet_(CFG.SHEETS.ALERTS).getLastRow();
  sheet_(CFG.SHEETS.ALERTS).getRange(lastRow, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
}

/* READ A VALUE FROM SETTINGS. */
function setting_(key) {
  const sh = sheet_(CFG.SHEETS.SETTINGS);
  if (sh.getLastRow() < 2) return '';

  const rows = sh.getRange(
    2, 1, sh.getLastRow() - 1, 2
  ).getValues();

  const found = rows.find(row => String(row[0]) === key);
  return found ? String(found[1]) : '';
}

/* CENTRAL TASK LOG DATA. */
function getLogRows_() {
  const sh = sheet_(CFG.SHEETS.LOG);
  return sh.getLastRow() < 2
    ? []
    : sh.getRange(
        2, 1, sh.getLastRow() - 1, CFG.HEADERS.LOG.length
      ).getValues();
}

/* GET A REQUIRED SHEET OR SHOW A CLEAR ERROR. */
function sheet_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) {
    throw new Error(
      'Missing sheet: ' + name + '. Run setupPrototype() first.'
    );
  }
  return sh;
}

/* CLEAR DATA ROWS BUT KEEP THE HEADER. */
function clearBody_(sh, width) {
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, width)
      .clearContent()
      .clearDataValidations();
  }
}

/* NORMALIZE DUE_TIME VALUE TO "HH:MM" STRING. */
function formatTimeAsText_(timeValue) {
  if (timeValue instanceof Date && !isNaN(timeValue.getTime())) {
    const hh = String(timeValue.getHours()).padStart(2, '0');
    const mm = String(timeValue.getMinutes()).padStart(2, '0');
    return hh + ':' + mm;
  }
  if (typeof timeValue === 'number' && !isNaN(timeValue)) {
    const totalMinutes = Math.round(timeValue * 24 * 60);
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    return hh + ':' + mm;
  }
  const str = String(timeValue || CFG.DAILY_DUE_TIME).trim();
  const match = str.match(/^(\d{1,2}):(\d{2})/);
  if (match) {
    return String(match[1]).padStart(2, '0') + ':' + match[2];
  }
  return CFG.DAILY_DUE_TIME;
}

/* DATE/TIME HELPERS (HANDLES BOTH DATE OBJECTS AND TEXT STRINGS SAFELY). */
function combineDateTime_(date, timeValue) {
  const d = dateOnly_(date);

  if (timeValue instanceof Date && !isNaN(timeValue.getTime())) {
    d.setHours(timeValue.getHours(), timeValue.getMinutes(), 0, 0);
    return d;
  }

  if (typeof timeValue === 'number' && !isNaN(timeValue)) {
    const totalMinutes = Math.round(timeValue * 24 * 60);
    d.setHours(Math.floor(totalMinutes / 60), totalMinutes % 60, 0, 0);
    return d;
  }

  const parts = String(timeValue || CFG.DAILY_DUE_TIME).trim().split(':');
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  d.setHours(
    isNaN(hours) ? 17 : hours,
    isNaN(minutes) ? 0 : minutes,
    0,
    0
  );
  return d;
}

function dateOnly_(value) {
  const d = value instanceof Date ? new Date(value.getTime()) : new Date(value || Date.now());
  if (isNaN(d.getTime()) || d.getFullYear() < 2020) {
    const fallback = new Date();
    fallback.setHours(0, 0, 0, 0);
    return fallback;
  }
  d.setHours(0, 0, 0, 0);
  return d;
}

function dateKey_(date) {
  return Utilities.formatDate(
    dateOnly_(date), CFG.TIMEZONE, 'yyyyMMdd'
  );
}

function isWeekday_(date) {
  const day = dateOnly_(date).getDay();
  return day !== 0 && day !== 6;
}

/* OPTIONAL MANUAL TEST: run this after setup to check the script can access Gmail. */
function testGmailAccess() {
  const account = Session.getActiveUser().getEmail();
  Logger.log('Script is running under: ' + account);
  Logger.log('Gmail labels available: ' + GmailApp.getUserLabels().length);
}

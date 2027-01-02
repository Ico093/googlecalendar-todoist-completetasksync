const TODOIST_API = 'https://api.todoist.com/api/v1/';
const TASK_LINK = /todoist\.com\/(?:[\w-]+\/)*task\/(?:[^\s"'<>?#\/]*-)?([A-Za-z0-9]+)|todoist\.com\/showTask\?id=([A-Za-z0-9]+)|todoist:\/\/task\?id=([A-Za-z0-9]+)/;
const TODOIST_CALENDAR = 'Todoist';
const DONE_CALENDAR = 'Todoist - Completed tasks';
const DONE_PREFIX = '✓ ';
const DONE_COLOR = '8'; // Graphite
const DAY = 24 * 60 * 60 * 1000;
const EVENT_DAYS_BACK = 30;
const LOG_DAYS_BACK = 2;

function syncCompletions() {
  const lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    const { id: calendarId, timeZone } = findCalendar(TODOIST_CALENDAR);
    const context = { calendarId, timeZone, doneCalendarId: findCalendar(DONE_CALENDAR).id };
    const allEvents = listEvents(calendarId);
    moveCompletedTasks(context, allEvents.filter(isMarkedDone));
    const events = allEvents.filter(event => !isMarkedDone(event));
    events
      .filter(event => event.colorId === DONE_COLOR)
      .forEach(event => completeColouredEvent(context, event));
    recordTodoistCompletions(context, events);
  } finally {
    lock.releaseLock();
  }
}

// Todoist marks only non-recurring tasks with a ✔. Older ones stay, so installing this does not move past events.
function moveCompletedTasks(context, doneEvents) {
  const startedAt = new Date(getSetting('STARTED_AT'));
  doneEvents
    .filter(event => !event.recurrence && !event.recurringEventId && findTaskId(event) && new Date(event.updated) >= startedAt)
    .forEach(event => {
      Calendar.Events.move(context.calendarId, event.id, context.doneCalendarId);
      const summary = event.summary.replace(/^[✔✓]\s*/, DONE_PREFIX);
      Calendar.Events.patch({ summary }, context.doneCalendarId, event.id);
    });
}

function completeColouredEvent(context, event) {
  const taskId = findTaskId(event);
  if (!taskId) {
    return;
  }
  const task = callTodoist('get', `tasks/${taskId}`);

  // The colour is a one-time request. Unless it is gone first, the next run would complete a recurring task again.
  // If-Match stops this from acting on an event that changed since it was read.
  const updated = Calendar.Events.patch({ colorId: null }, context.calendarId, event.id, {}, { 'If-Match': event.etag });
  if (updated.colorId === DONE_COLOR) {
    throw new Error(`Could not reset the colour of "${event.summary}", so its task was not completed.`);
  }

  if (task.due && task.due.is_recurring && event.recurringEventId) {
    completeOccurrence(context, event, taskId, toLocalDay(task.due.date, context.timeZone));
  } else {
    callTodoist('post', `tasks/${taskId}/close`); // Todoist's log then leads to the ✓, if the task is recurring.
  }
}

function completeOccurrence(context, occurrence, taskId, dueDay) {
  const day = startDay(occurrence.originalStartTime);
  const today = toLocalDay(new Date().toISOString(), context.timeZone);
  if (day > dueDay && day > today) {
    console.log(`"${occurrence.summary}" on ${day} was skipped: the task is still due on ${dueDay}.`);
    return;
  }
  if (day >= dueDay) {
    callTodoist('post', `tasks/${taskId}/close`);
    const nextDay = toLocalDay(callTodoist('get', `tasks/${taskId}`).due.date, context.timeZone);
    if (nextDay <= day) {
      return; // The task is due on this day again, so the occurrence stays and Todoist's log leads to the ✓.
    }
  }
  addDoneEvent(context, occurrence, occurrence);
  if (day >= dueDay) {
    replaceRecorded(null, `${taskId}|${dueDay}`);
  }
  Calendar.Events.remove(context.calendarId, occurrence.id);
}

function recordTodoistCompletions(context, events) {
  for (const entry of listCompletions()) {
    const { object_id: taskId, extra_data: details } = entry;
    if (!details.is_recurring) {
      continue; // Todoist adds the ✔ itself, and moveCompletedTasks moves the event.
    }
    const dueDay = details.completed_due_date_local.slice(0, 10);
    const taskEvents = events.filter(event => !event.recurringEventId && findTaskId(event) === taskId);
    if (!taskEvents.length || isRecorded(entry.id)) {
      continue;
    }
    // A Graphite completion is recorded before its log entry exists, so its first matching entry is skipped.
    if (isRecorded(`${taskId}|${dueDay}`)) {
      replaceRecorded(`${taskId}|${dueDay}`, entry.id);
      continue;
    }

    const series = taskEvents.filter(event => event.recurrence);
    const completedDay = toLocalDay(entry.event_date, context.timeZone);
    const nextDay = details.due_date ? toLocalDay(details.due_date, context.timeZone) : '9999-12-31';
    // Completing every! early can make it due on the same day again, and that occurrence must stay.
    const occurrence = (details.was_overdue ? [completedDay, dueDay] : [dueDay])
      .filter(day => day < nextDay)
      .map(day => findOccurrence(context, series, day))
      .find(Boolean);

    // Repeats such as every! have already been moved to the next date, so the completed day has no event.
    const isMoved = taskEvents.every(event => startDay(event.start) > dueDay);
    const day = isMoved || dueDay >= nextDay ? completedDay : dueDay;

    addDoneEvent(context, taskEvents[0], occurrence || timesOn(context, taskEvents[0], day, details));
    replaceRecorded(null, entry.id);
    if (occurrence) {
      Calendar.Events.remove(context.calendarId, occurrence.id);
    }
  }
}

function findOccurrence(context, series, day) {
  const time = new Date(day).getTime();
  return series
    .flatMap(event => Calendar.Events.instances(context.calendarId, event.id, {
      timeMin: new Date(time - DAY).toISOString(),
      timeMax: new Date(time + 2 * DAY).toISOString(),
    }).items)
    .find(item => startDay(item.originalStartTime) === day);
}

function timesOn(context, event, day, details) {
  if (event.start.date) {
    return { start: { date: day }, end: { date: new Date(new Date(day).getTime() + DAY).toISOString().slice(0, 10) } };
  }
  const local = day + details.completed_due_date_local.slice(10);
  const duration = new Date(event.end.dateTime) - new Date(event.start.dateTime);
  const end = new Date(new Date(`${local}Z`).getTime() + duration).toISOString().slice(0, 19);
  return {
    start: { dateTime: local, timeZone: context.timeZone },
    end: { dateTime: end, timeZone: context.timeZone },
  };
}

// Todoist overwrites single occurrences when a task is edited, but leaves deleted ones and other calendars alone.
function addDoneEvent(context, event, { start, end }) {
  Calendar.Events.insert({
    summary: DONE_PREFIX + event.summary,
    description: event.description,
    start,
    end,
    reminders: { useDefault: false },
  }, context.doneCalendarId);
}

function listCompletions() {
  const startedAt = new Date(getSetting('STARTED_AT')).getTime();
  const query = {
    object_event_types: '["item:completed"]',
    date_from: new Date(Math.max(startedAt, Date.now() - LOG_DAYS_BACK * DAY)).toISOString(),
    limit: 200,
  };
  const completions = [];
  do {
    const queryString = Object.entries(query).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&');
    const page = callTodoist('get', `activities?${queryString}`);
    completions.push(...page.results);
    query.cursor = page.next_cursor;
  } while (query.cursor);
  return completions;
}

function isRecorded(key) {
  return key in readRecorded();
}

function replaceRecorded(oldKey, newKey) {
  const recorded = Object.entries(readRecorded())
    .filter(([key, time]) => key !== oldKey && time > Date.now() - (LOG_DAYS_BACK + 1) * DAY);
  recorded.push([newKey, Date.now()]);
  PropertiesService.getScriptProperties().setProperty('RECORDED', JSON.stringify(Object.fromEntries(recorded)));
}

function readRecorded() {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty('RECORDED') || '{}');
}

function listEvents(calendarId) {
  const timeMin = new Date(Date.now() - EVENT_DAYS_BACK * DAY).toISOString();
  const events = [];
  let page;
  do {
    page = Calendar.Events.list(calendarId, { timeMin, singleEvents: false, maxResults: 250, pageToken: page && page.nextPageToken });
    events.push(...page.items.filter(event => event.status !== 'cancelled'));
  } while (page.nextPageToken);
  return events;
}

function callTodoist(method, path) {
  const response = UrlFetchApp.fetch(TODOIST_API + path, {
    method,
    headers: { Authorization: `Bearer ${getSetting('TODOIST_TOKEN')}` },
  });
  return method === 'get' ? JSON.parse(response.getContentText()) : null;
}

function findTaskId(event) {
  const match = (event.description || '').match(TASK_LINK);
  return match && (match[1] || match[2] || match[3]);
}

function toLocalDay(date, timeZone) {
  return date.endsWith('Z') ? Utilities.formatDate(new Date(date), timeZone, 'yyyy-MM-dd') : date.slice(0, 10);
}

function isMarkedDone(event) {
  return /^[✔✓]/.test(event.summary || '');
}

function startDay(start) {
  return (start.dateTime || start.date).slice(0, 10);
}

function listCalendars() {
  return Calendar.CalendarList.list({ maxResults: 250 }).items;
}

function findCalendar(name) {
  const calendar = listCalendars().find(item => item.summary === name);
  if (!calendar) {
    throw new Error(`No calendar named "${name}" was found.`);
  }
  return calendar;
}

function getSetting(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value) {
    throw new Error(`Add ${name} under Project Settings > Script Properties.`);
  }
  return value.trim();
}

const TODOIST_API = 'https://api.todoist.com/api/v1/tasks/';
const TASK_LINK = /todoist\.com\/(?:[\w-]+\/)*task\/(?:[^\s"'<>?#\/]*-)?([A-Za-z0-9]+)|todoist\.com\/showTask\?id=([A-Za-z0-9]+)|todoist:\/\/task\?id=([A-Za-z0-9]+)/;
const OLD_COMPLETE_LINK = /<a [^>]*script\.google\.com\/[^>]*>[^<]*<\/a>(?:\s|<br\s*\/?>)*/g;
const DAYS_BACK = 30;
const DONE_PREFIX = '✔ ';
const DONE_COLOR = '8'; // Graphite

function setup() {
  getSetting('TODOIST_TOKEN');
  const calendarId = findTodoistCalendarId();

  ScriptApp.getProjectTriggers().forEach(trigger => ScriptApp.deleteTrigger(trigger));
  removeOldCompleteLinks(calendarId);
  ScriptApp.newTrigger('completeColouredEvents').forUserCalendar(calendarId).onEventUpdated().create();
  console.log('Ready: give an event the Graphite colour to complete its task.');
}

function completeColouredEvents() {
  const lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    const calendarId = findTodoistCalendarId();
    const { events, timeZone } = listEvents(calendarId);
    events
      .filter(event => event.colorId === DONE_COLOR && !isMarkedDone(event))
      .forEach(event => completeEvent(calendarId, event, timeZone));
  } finally {
    lock.releaseLock();
  }
}

function completeEvent(calendarId, event, timeZone) {
  const taskId = findTaskId(event.description || '');
  if (!taskId) {
    return;
  }
  const task = JSON.parse(callTodoist('get', taskId, '').getContentText());

  // The colour is a one-time request. Unless it is gone first, the next run would complete a recurring task again.
  // If-Match stops this from acting on an event that changed since it was read.
  const updated = Calendar.Events.patch({ colorId: null }, calendarId, event.id, {}, { 'If-Match': event.etag });
  if (updated.colorId === DONE_COLOR) {
    throw new Error(`Could not reset the colour of "${event.summary}", so its task was not completed.`);
  }

  if (!task.due || !task.due.is_recurring) {
    callTodoist('post', taskId, '/close'); // Todoist adds the ✔ itself.
    return;
  }

  const dueDay = toLocalDay(task.due.date, timeZone);
  if (event.recurringEventId) {
    completeOccurrence(calendarId, event, taskId, dueDay, timeZone);
    return;
  }

  callTodoist('post', taskId, '/close');
  if (event.recurrence) {
    const occurrence = findOccurrence(calendarId, event.id, dueDay);
    if (occurrence) {
      markDone(calendarId, occurrence);
    }
  } else {
    addDoneCopy(calendarId, event);
  }
}

function completeOccurrence(calendarId, occurrence, taskId, dueDay, timeZone) {
  const day = startDay(occurrence.originalStartTime);
  const today = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
  if (day > dueDay && day > today) {
    console.log(`"${occurrence.summary}" on ${day} was skipped: the task is still due on ${dueDay}.`);
    return;
  }
  if (day >= dueDay) {
    callTodoist('post', taskId, '/close');
  }
  markDone(calendarId, occurrence);
}

function findOccurrence(calendarId, seriesId, day) {
  const dayLength = 24 * 60 * 60 * 1000;
  const time = new Date(day).getTime();
  return Calendar.Events.instances(calendarId, seriesId, {
    timeMin: new Date(time - dayLength).toISOString(),
    timeMax: new Date(time + 2 * dayLength).toISOString(),
  }).items.find(item => startDay(item.originalStartTime) === day && !isMarkedDone(item));
}

function markDone(calendarId, occurrence) {
  Calendar.Events.patch({ summary: DONE_PREFIX + occurrence.summary }, calendarId, occurrence.id);
}

// Todoist moves these events to the next date, and renaming them would rename the task.
function addDoneCopy(calendarId, event) {
  Calendar.Events.insert({
    summary: DONE_PREFIX + event.summary,
    description: event.description,
    start: event.start,
    end: event.end,
    reminders: { useDefault: false },
  }, calendarId);
}

function removeOldCompleteLinks(calendarId) {
  listEvents(calendarId).events
    .filter(event => (event.description || '').search(OLD_COMPLETE_LINK) >= 0)
    .forEach(event => Calendar.Events.patch({ description: event.description.replace(OLD_COMPLETE_LINK, '') }, calendarId, event.id));
}

function listEvents(calendarId) {
  const timeMin = new Date(Date.now() - DAYS_BACK * 24 * 60 * 60 * 1000).toISOString();
  const events = [];
  let page;
  do {
    page = Calendar.Events.list(calendarId, { timeMin, singleEvents: false, maxResults: 250, pageToken: page && page.nextPageToken });
    events.push(...page.items.filter(event => event.status !== 'cancelled'));
  } while (page.nextPageToken);
  return { events, timeZone: page.timeZone };
}

function callTodoist(method, taskId, action) {
  return UrlFetchApp.fetch(TODOIST_API + taskId + action, {
    method,
    headers: { Authorization: `Bearer ${getSetting('TODOIST_TOKEN')}` },
  });
}

function findTaskId(description) {
  const match = description.match(TASK_LINK);
  return match && (match[1] || match[2] || match[3]);
}

function toLocalDay(date, timeZone) {
  return date.endsWith('Z') ? Utilities.formatDate(new Date(date), timeZone, 'yyyy-MM-dd') : date.slice(0, 10);
}

function startDay(start) {
  return (start.dateTime || start.date).slice(0, 10);
}

function isMarkedDone(event) {
  return /^[✔✓]/.test(event.summary || '');
}

function findTodoistCalendarId() {
  const calendar = Calendar.CalendarList.list({ maxResults: 250 }).items.find(item => item.summary === 'Todoist');
  if (!calendar) {
    throw new Error('No calendar named "Todoist" was found.');
  }
  return calendar.id;
}

function getSetting(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value) {
    throw new Error(`Add ${name} under Project Settings > Script Properties.`);
  }
  return value.trim();
}

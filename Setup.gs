const DONE_CALENDAR_COLOR = '19'; // Graphite in the separate palette for calendars

function setup() {
  getSetting('TODOIST_TOKEN');
  const todoistCalendar = findCalendar(TODOIST_CALENDAR);
  if (!listCalendars().some(calendar => calendar.summary === DONE_CALENDAR)) {
    const created = Calendar.Calendars.insert({ summary: DONE_CALENDAR, timeZone: todoistCalendar.timeZone });
    Calendar.CalendarList.patch({ colorId: DONE_CALENDAR_COLOR }, created.id);
  }

  const properties = PropertiesService.getScriptProperties();
  if (!properties.getProperty('STARTED_AT')) {
    properties.setProperty('STARTED_AT', new Date().toISOString());
  }

  ScriptApp.getProjectTriggers().forEach(trigger => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger('syncCompletions').forUserCalendar(todoistCalendar.id).onEventUpdated().create();
  ScriptApp.newTrigger('syncCompletions').timeBased().everyMinutes(5).create();
  console.log('Ready.');
}

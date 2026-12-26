const TODOIST_API = 'https://api.todoist.com/api/v1/tasks/';
const TASK_LINK = /todoist\.com\/(?:[\w-]+\/)*task\/(?:[^\s"'<>?#\/]*-)?([A-Za-z0-9]+)|todoist\.com\/showTask\?id=([A-Za-z0-9]+)|todoist:\/\/task\?id=([A-Za-z0-9]+)/;
const DAYS_BACK = 30;

function setup() {
  getSetting('TODOIST_TOKEN');
  getSetting('WEB_APP_URL');
  const calendarId = findTodoistCalendarId();

  ScriptApp.getProjectTriggers().forEach(trigger => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger('addCompleteLinks').forUserCalendar(calendarId).onEventUpdated().create();
  addCompleteLinks();
}

function addCompleteLinks() {
  const lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    const calendarId = findTodoistCalendarId();
    const webAppUrl = getSetting('WEB_APP_URL');
    const timeMin = new Date(Date.now() - DAYS_BACK * 24 * 60 * 60 * 1000).toISOString();
    let pageToken;
    let added = 0;
    let unrecognised = 0;

    do {
      // singleEvents: false returns the recurring series itself, so its occurrences are not split off as exceptions.
      const page = Calendar.Events.list(calendarId, { timeMin, singleEvents: false, maxResults: 250, pageToken });
      for (const event of page.items) {
        const description = event.description || '';
        if (event.status === 'cancelled' || /^[✔✓]/.test(event.summary || '') || description.includes(webAppUrl)) {
          continue;
        }
        const taskId = findTaskId(description);
        if (!taskId) {
          unrecognised++;
          continue;
        }
        const link = `<a href="${webAppUrl}?task=${taskId}">✅ Complete</a>`;
        // If-Match stops this from overwriting a change Todoist made since the list call.
        Calendar.Events.patch({ description: `${link}\n\n${description}` }, calendarId, event.id, {}, { 'If-Match': event.etag });
        added++;
      }
      pageToken = page.nextPageToken;
    } while (pageToken);

    console.log(`Links added: ${added}. Events without a recognised Todoist link: ${unrecognised}.`);
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  const taskId = e.parameter.task;
  const task = JSON.parse(callTodoist('get', taskId, '').getContentText());

  // Completing a recurring task moves it to its next date, so a reloaded browser tab must not complete it again.
  const needsButton = Boolean(task.due && task.due.is_recurring);
  if (!needsButton) {
    completeTask(taskId);
  }

  const page = HtmlService.createTemplate(PAGE);
  page.taskId = taskId;
  page.title = task.content;
  page.due = needsButton ? task.due.date.slice(0, 10) : '';
  page.needsButton = needsButton;
  return page.evaluate()
    .setTitle('Complete task')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function completeTask(taskId) {
  callTodoist('post', taskId, '/close');
}

function callTodoist(method, taskId, action) {
  if (!/^[A-Za-z0-9]+$/.test(taskId || '')) {
    throw new Error('The link has no valid task ID.');
  }
  return UrlFetchApp.fetch(TODOIST_API + taskId + action, {
    method,
    headers: { Authorization: `Bearer ${getSetting('TODOIST_TOKEN')}` },
  });
}

function findTaskId(description) {
  const match = description.match(TASK_LINK);
  return match && (match[1] || match[2] || match[3]);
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

const PAGE = `
<body style="font: 18px sans-serif; text-align: center; padding: 48px 16px">
  <h2><?= title ?></h2>
  <? if (needsButton) { ?>
    <p>Recurring, currently due <?= due ?></p>
    <button id="complete" data-task="<?= taskId ?>" style="font-size: 20px; padding: 12px 24px">Complete</button>
    <p id="status"></p>
    <script>
      const button = document.getElementById('complete');
      const status = document.getElementById('status');
      button.onclick = () => {
        button.disabled = true;
        google.script.run
          .withSuccessHandler(() => { button.remove(); status.textContent = '✅ Completed'; })
          .withFailureHandler(error => { button.disabled = false; status.textContent = error.message; })
          .completeTask(button.dataset.task);
      };
    </script>
  <? } else { ?>
    <p>✅ Completed</p>
  <? } ?>
</body>`;

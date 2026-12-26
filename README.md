# Google Calendar – Todoist complete task sync

A Google Apps Script that adds a **✅ Complete** link to the events Todoist syncs to Google Calendar, so tasks can be completed from Google Calendar on phone and desktop.

## Setup

1. Create a project at [script.google.com](https://script.google.com) with the Google account that has the Todoist calendar, and replace its code with [Code.gs](Code.gs).
2. Next to **Services**, click **+** and add **Google Calendar API**, keeping the name `Calendar`.
3. Choose **Deploy > New deployment > Web app**, with *Execute as* set to **Me** and *Who has access* set to **Only myself**. Copy the URL ending in `/exec`.
4. Under **Project Settings > Script Properties**, add:
   - `WEB_APP_URL`: the copied URL
   - `TODOIST_TOKEN`: the API token from Todoist's **Settings > Integrations > Developer**. Never put it in the code.
5. Select `setup` in the editor, click **Run** and approve the permissions.

After changing the code, use **Deploy > Manage deployments > Edit > New version** so the URL stays the same.

## Behaviour

- Links are added when the Todoist calendar changes, to upcoming events and those from the last 30 days.
- Todoist overwrites the description when a task changes; the script then adds the link again.
- Non-recurring tasks are completed as soon as the link opens.
- Recurring tasks show a button first, so that a reloaded browser tab cannot complete the next occurrence. The link always completes the current occurrence.

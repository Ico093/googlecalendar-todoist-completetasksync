# Google Calendar – Todoist complete task sync

## What it does

Completes Todoist tasks from Google Calendar. Right-click an event in the calendar that Todoist syncs to, pick the **Graphite** colour, and its task is completed in Todoist. For a recurring event, choose **This event** if asked.

It is a Google Apps Script: it runs for free in your own Google account, with nothing to install or host.

## How it works

1. A change in the Todoist calendar triggers the script, usually within a minute.
2. The script looks for Graphite events and finds each task through the Todoist link in the event description.
3. It resets the colour, so that the same request cannot complete a recurring task twice.
4. It completes the task through the Todoist API.
5. The event gets a ✔:

| Task | ✔ |
|---|---|
| Not recurring | Todoist adds it to the event |
| Recurring, as a series | The script adds it to that occurrence |
| Recurring, as a single event (`every!`, `every other`) | The script adds a separate ✔ event on that date, because Todoist moves the original to the next one |

Good to know:

- Events from the last 30 days and all upcoming ones are covered.
- Colouring a later occurrence while an earlier one is still due only resets the colour.
- Recurring tasks completed in Todoist itself get no ✔ from the script.

## How to set it up

You need Todoist's Google Calendar integration with task sync turned on, which creates a calendar named `Todoist`.

1. **Create the project.** Open [script.google.com](https://script.google.com) with the Google account that has the Todoist calendar, click **New project**, and replace the code with [Code.gs](Code.gs). Save.
2. **Add the calendar service.** Next to **Services**, click **+**, select **Google Calendar API**, keep the name `Calendar` and click **Add**.
3. **Add your Todoist token.** Copy the API token from Todoist's **Settings > Integrations > Developer**. In Apps Script, open **Project Settings > Script Properties** and add it as `TODOIST_TOKEN`. Never put it in the code.
4. **Run `setup`.** Back in the editor, select `setup`, click **Run** and approve the permissions. If Google warns that the app is not verified, continue through **Advanced**.
5. **Try it.** Create a test task with a time in Todoist, wait for its event to appear, and colour it Graphite.

To use another colour, change `DONE_COLOR` in the code to its Google Calendar colour ID.

### Troubleshooting

| Message | Fix |
|---|---|
| `Calendar is not defined` | Repeat step 2 |
| `Add TODOIST_TOKEN under Project Settings` | Repeat step 3 and check the property name |
| `No calendar named "Todoist" was found` | Check that you use the right Google account and that task sync is on |
